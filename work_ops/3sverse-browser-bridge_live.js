--5c969da2396f2eba784dbbdbb40aa9a1224548696d1b80b050741ecb89fc
Content-Disposition: form-data; name="worker.js"

/**
 * 3S Verse Browser Bridge — Cloudflare Worker relay (KV-based) v4.
 *
 * v4 (2026-10-07, "smooth like Claude/ChatGPT ext" upgrade):
 *   1. QUEUE, not single slot. Every batch is its own KV key
 *      (cmd/<padded seq>) — a new POST can never overwrite an
 *      unconsumed batch. Kills the whole class of "lost command /
 *      lost reply / kill watch2.sh first" failures. TTL 900s.
 *   2. NO KV LIST anywhere. LIVE LESSON: KV list lags seconds behind
 *      writes (eventual consistency), but GET-by-key is instantly
 *      consistent. Queue membership rides in the `cmdq` index key
 *      (written by POST) and is self-healed on read via a bounded
 *      walk down from `cmd_head`. Idle long-poll check = 1 GET.
 *   3. Monotonic seqs: seq = max(cmd_head, epoch_seconds) + 1. Fixes
 *      the v3 same-second POST collision (shared seq = silent skip).
 *   4. LONG-POLL: GET /cmd?after=N&wait=S (S<=20s) holds the request
 *      and checks the queue on an adaptive schedule, returning the
 *      instant a batch lands. With ext v2.6's chained long-poll the
 *      MV3 service worker stays permanently alive: command latency
 *      drops from up-to-60s (cold alarm) to ~1-5s.
 *   5. HEARTBEAT: ext POSTs /hb every 15 min; /ping reports
 *      ext_online / ext_last_seen / ext_ua — no more "is the ext even
 *      alive" guessing (res_seq=0 stuck).
 *   6. FULL v3 COMPAT: ext v2.5.0 and bridge3.py work UNCHANGED.
 *      GET /res returns the v3 single-slot shape (newest batch under
 *      `res`) PLUS resq[] — ALL batches newer than ?after, oldest
 *      first — so a slow operator can never miss replies that v3
 *      used to overwrite.
 *
 * Budget (free tier): WRITES 2/cmd-POST + 2/res-POST + ~96 hb/day;
 * READS idle long-poll ~9/20s ≈ 39k/day + operator polling — inside
 * the 1,000 writes / 100,000 reads caps.
 *
 * Endpoints (auth: ?key= or X-Bridge-Key header, must equal SECRET):
 *   GET  /ping
 *   POST /cmd   {actions:[{id,cmd,...}],note?}   -> {ok,seq}
 *   GET  /cmd?after=N[&wait=S]                   -> {ok,seq,cmd:{seq,actions}|null}
 *   POST /res   {seq,ok,results:[...]}           -> {ok,seq}
 *   GET  /res?after=N                            -> {ok,seq,res_seq,res,resq:[...]}
 *   POST /hb    {ua?,ver?}                       -> {ok}
 */

const TTL = 900;            // seconds — stale payloads self-destruct
const MAX_ACTIONS = 100;    // per batch (v3 contract)
const MAX_WAIT_MS = 20000;  // long-poll ceiling
const HB_STALE_MS = 360000; // /ping ext_online if heartbeat newer than 6 min
const RES_FETCH_CAP = 20;   // max res batches returned per GET /res
const RESQ_CAP = 12;        // rolling res index window
const CMDQ_CAP = 24;        // pending-cmd index cap
const WALK = 6;             // bounded heal-walk down from cmd_head
const PAD = 12;             // zero-padded key width: lexicographic == numeric

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type,x-bridge-key",
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "cache-control": "no-store",
    },
  });

const pad = (n) => String(n).padStart(PAD, "0");

// --- T189 KV-CAP FIX: isolate-local read cache for hot index keys ---
// Chained 20s long-polls were doing ~9 KV GETs per poll (43k+/day).
// 3s TTL cache + thinned schedule cuts reads to ~2/poll (~8k/day).
const RCACHE = new Map();
const RTTL_MS = 3000;
function rcGet(k) {
  const e = RCACHE.get(k);
  if (e && Date.now() - e.t < RTTL_MS) return e.v;
  RCACHE.delete(k);
  return null;
}
function rcSet(k, v) { RCACHE.set(k, { v, t: Date.now() }); }
function rcBust(k) { RCACHE.delete(k); RCACHE.delete("n:" + k); RCACHE.delete("a:" + k); }

async function getNum(env, key) {
  const c = rcGet("n:" + key);
  if (c !== null) return c;
  const raw = await env.BRIDGE_KV.get(key);
  const n = parseInt(raw || "0", 10);
  const v = Number.isFinite(n) && n > 0 ? n : 0;
  rcSet("n:" + key, v);
  return v;
}

async function getArr(env, key) {
  const c = rcGet("a:" + key);
  if (c !== null) return c;
  try {
    const raw = await env.BRIDGE_KV.get(key);
    const a = raw ? JSON.parse(raw) : [];
    const v = Array.isArray(a) ? a.filter((x) => Number.isFinite(x)) : [];
    rcSet("a:" + key, v);
    return v;
  } catch {
    return [];
  }
}

async function readBatch(env, prefix, seq) {
  if (!(seq > 0)) return null;
  const raw = await env.BRIDGE_KV.get(prefix + pad(seq));
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    return data && +data.seq ? data : null;
  } catch {
    return null;
  }
}

/**
 * One instant queue check (all GET-by-key — no KV list, no lag).
 * Returns the OLDEST pending batch with seq > after, or null.
 * Self-heals `cmdq` (prune consumed/expired, walk-recover missed).
 */
async function checkCmd(env, after) {
  let cmdq = await getArr(env, "cmdq");
  const fresh = cmdq.filter((s) => s > after).sort((a, b) => a - b);

  // Fast path: oldest indexed batch still exists.
  while (fresh.length) {
    const batch = await readBatch(env, "cmd/", fresh[0]);
    if (batch) {
      if (batch.seq !== fresh[0]) break; // paranoid: payload mismatch
      return batch;
    }
    // expired or ghost index entry — prune and try the next one
    cmdq = cmdq.filter((s) => s !== fresh[0]);
    fresh.shift();
    await env.BRIDGE_KV.put("cmdq", JSON.stringify(cmdq.slice(-CMDQ_CAP)));
    rcBust("cmdq");
  }

  // Heal path: index missed something — bounded walk down from head.
  const head = await getNum(env, "cmd_head");
  if (head <= after) return null;
  const found = [];
  for (let s = head; s > after && s > head - WALK; s--) {
    const b = await readBatch(env, "cmd/", s);
    if (b) found.push(b.seq);
  }
  if (!found.length) return null;
  const healed = [...new Set([...cmdq.filter((s) => s > after), ...found])]
    .sort((a, b) => a - b)
    .slice(-CMDQ_CAP);
  await env.BRIDGE_KV.put("cmdq", JSON.stringify(healed));
  rcBust("cmdq");
  return readBatch(env, "cmd/", found[0]); // oldest of the walked window
}

const SCHEDULE_MS = [0, 2000, 6000, 12000, 20000];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") return json({ ok: true });

    const key = url.searchParams.get("key") || request.headers.get("x-bridge-key") || "";
    if (!env.SECRET || key.length < 16 || key !== env.SECRET) {
      return json({ ok: false, error: "bad key" }, 403);
    }
    if (!env.BRIDGE_KV) return json({ ok: false, error: "BRIDGE_KV binding missing" }, 500);

    const path = url.pathname.replace(/\/+$/, "");

    if (path === "/ping" && request.method === "GET") {
      const cmdHead = await getNum(env, "cmd_head");
      const resq = await getArr(env, "resq");
      let ext = null;
      try {
        const raw = await env.BRIDGE_KV.get("ext_seen");
        if (raw) ext = JSON.parse(raw);
      } catch {}
      const lastSeen = ext && +ext.ts ? +ext.ts : 0;
      return json({
        ok: true,
        cmd_seq: cmdHead,
        res_seq: resq.length ? Math.max(...resq) : 0,
        ext_online: lastSeen > 0 && Date.now() - lastSeen < HB_STALE_MS,
        ext_last_seen: lastSeen || undefined,
        ext_ua: ext ? String(ext.ua || "").slice(0, 140) : undefined,
        ext_ver: ext ? String(ext.ver || "").slice(0, 24) : undefined,
        v: 4,
        ts: Date.now(),
      });
    }

    // operator posts a command batch (3 writes: payload + head + index)
    if (path === "/cmd" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "bad json" }, 400);
      }
      if (!body || !Array.isArray(body.actions) || !body.actions.length) {
        return json({ ok: false, error: "actions[] required" }, 400);
      }
      if (body.actions.length > MAX_ACTIONS)
        return json({ ok: false, error: "max " + MAX_ACTIONS + " actions" }, 400);
      const head = await getNum(env, "cmd_head");
      const seq = Math.max(head, Math.floor(Date.now() / 1000)) + 1; // monotonic, collision-free
      await env.BRIDGE_KV.put(
        "cmd/" + pad(seq),
        JSON.stringify({ seq, actions: body.actions, note: body.note || "", ts: Date.now() }),
        { expirationTtl: TTL }
      );
      await env.BRIDGE_KV.put("cmd_head", String(seq));
    rcBust("cmd_head");
    const cmdq = await getArr(env, "cmdq");
    cmdq.push(seq);
    await env.BRIDGE_KV.put(
      "cmdq",
      JSON.stringify([...new Set(cmdq)].sort((a, b) => a - b).slice(-CMDQ_CAP))
    );
    rcBust("cmdq");
    return json({ ok: true, seq });
    }

    // extension fetches commands — optionally long-poll (wait=S seconds)
    if (path === "/cmd" && request.method === "GET") {
      const after = +(url.searchParams.get("after") || 0);
      const waitS = Math.min(Math.max(+(url.searchParams.get("wait") || 0), 0), MAX_WAIT_MS / 1000);
      const deadline = Date.now() + waitS * 1000;
      for (let i = 0; ; i++) {
        const batch = await checkCmd(env, after);
        if (batch) return json({ ok: true, seq: batch.seq, cmd: batch });
        if (Date.now() >= deadline || waitS === 0) {
          const head = await getNum(env, "cmd_head");
          return json({ ok: true, seq: head, cmd: null });
        }
        const next = SCHEDULE_MS[Math.min(i + 1, SCHEDULE_MS.length - 1)];
        const waitMs = Math.min(next, Math.max(deadline - Date.now(), 0));
        if (waitMs > 0) await sleep(waitMs);
        if (Date.now() >= deadline) {
          const head = await getNum(env, "cmd_head");
          return json({ ok: true, seq: head, cmd: null });
        }
      }
    }

    // extension posts results (2 writes: payload + rolling index)
    if (path === "/res" && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "bad json" }, 400);
      }
      if (!body || typeof body !== "object") body = {};
      if (!body.seq) body.seq = Math.floor(Date.now() / 1000);
      await env.BRIDGE_KV.put("res/" + pad(+body.seq), JSON.stringify(body).slice(0, 8 * 1024 * 1024), {
        expirationTtl: TTL,
      });
      const resq = await getArr(env, "resq");
      resq.push(+body.seq);
      await env.BRIDGE_KV.put(
        "resq",
        JSON.stringify([...new Set(resq)].sort((a, b) => a - b).slice(-RESQ_CAP))
      );
      rcBust("resq");
      return json({ ok: true, seq: +body.seq });
    }

    // operator polls results — v3 shape + resq[] (ALL batches > after, oldest first)
    if (path === "/res" && request.method === "GET") {
      const after = +(url.searchParams.get("after") || 0);
      const resq = await getArr(env, "resq");
      const want = resq.filter((s) => s > after).sort((a, b) => a - b).slice(0, RES_FETCH_CAP);
      const batches = [];
      for (const s of want) {
        const b = await readBatch(env, "res/", s);
        if (b) batches.push(b);
      }
      const resSeq = resq.length ? Math.max(...resq) : 0;
      const newest = batches.length ? batches[batches.length - 1] : null;
      return json({
        ok: true,
        seq: newest ? newest.seq : resSeq,
        res_seq: resSeq,
        res: newest,
        resq: batches,
      });
    }

    // extension heartbeat (1 write / 15 min)
    if (path === "/hb" && request.method === "POST") {
      let body = {};
      try {
        body = await request.json();
      } catch {}
      await env.BRIDGE_KV.put(
        "ext_seen",
        JSON.stringify({ ts: Date.now(), ua: String(body.ua || "").slice(0, 200), ver: String(body.ver || "").slice(0, 24) }),
        { expirationTtl: 7200 }
      );
      return json({ ok: true });
    }

    return json({ ok: false, error: "not found" }, 404);
  },
};

--5c969da2396f2eba784dbbdbb40aa9a1224548696d1b80b050741ecb89fc--
