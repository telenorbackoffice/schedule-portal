import { getStore } from "@netlify/blobs";
import { timingSafeEqual } from "node:crypto";
import seed from "../lib/seed.mjs";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const BAD = new Set(["__proto__", "constructor", "prototype"]);
const clean = (n) => typeof n === "string" && n.trim() && n.length <= 80 && !BAD.has(n) && !/[\/\\~*\[\]?.]/.test(n);
const mk = (d) => "days-" + d.slice(0, 7);
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
class HttpErr extends Error { constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; } }
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

const readMonth = async (s, key) => (await s.get(key, { type: "json" })) || {};

async function getLists(s) {
  let l = await s.get("lists", { type: "json" });
  if (!l) {
    l = seed.lists;
    await s.setJSON("lists", l);
    const by = {};
    for (const [d, v] of Object.entries(seed.days)) (by[mk(d)] ??= {})[d] = v;
    for (const [k, v] of Object.entries(by)) await s.setJSON(k, v);
  }
  return l;
}

async function fullState(s) {
  const lists = await getLists(s);
  const { blobs } = await s.list({ prefix: "days-" });
  const out = {};
  await Promise.all(blobs.map(async (b) => Object.assign(out, await readMonth(s, b.key))));
  const days = Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
  return { lists, days };
}

function checkLists(x) {
  if (!x || ![x.emps, x.stores, x.former].every(Array.isArray)) return null;
  const emps = x.emps.map((v) => String(v).trim()), former = x.former.map((v) => String(v).trim()), stores = x.stores.map((v) => String(v).trim());
  const all = [...emps, ...former];
  if (emps.length > 500 || former.length > 500 || stores.length > 200) return null;
  if (![...all, ...stores].every(clean)) return null;
  const low = (a) => a.map((v) => v.toLowerCase());
  if (new Set(low(all)).size !== all.length || new Set(low(stores)).size !== stores.length || low(stores).includes("off")) return null;
  const info = {};
  for (const n of all) {
    const w = x.info && Object.hasOwn(x.info, n) && x.info[n] && Array.isArray(x.info[n].was) ? x.info[n].was.map(String).filter(clean).slice(0, 20) : [];
    if (w.length) info[n] = { was: w };
  }
  return { emps, stores, former, info };
}

// Every write goes through here. A day is a map of employee -> store, so one person can never hold two stores on a date.
async function applyChanges(s, lists, changes, mode) {
  if (!Array.isArray(changes) || changes.length > 3000) throw new HttpErr(400, "Invalid request.");
  const known = new Set([...lists.emps, ...lists.former]), stores = new Set(["Off", ...lists.stores]), by = {};
  for (const c of changes) {
    if (!c || !DATE.test(c.date) || isNaN(Date.parse(c.date)) || typeof c.emp !== "string" || typeof c.store !== "string" || c.emp.length > 80 || BAD.has(c.emp)) throw new HttpErr(400, "Invalid change.");
    if (c.store !== "" && (!known.has(c.emp) || !stores.has(c.store))) throw new HttpErr(400, `Unknown employee or store: ${c.emp} / ${c.store}`);
    (by[mk(c.date)] ??= []).push(c);
  }
  for (const [key, list] of Object.entries(by)) {
    const m = await readMonth(s, key);
    for (const c of list) {
      const day = (m[c.date] ??= {});
      const cur = day[c.emp] || "";
      if (mode === "add" && cur && cur !== "Off" && cur[0] !== "?" && cur !== c.store) throw new HttpErr(409, `${c.emp} is already at ${cur} on this date.`, { current: cur });
      if (c.store === "") delete day[c.emp]; else day[c.emp] = c.store;
      if (!Object.keys(day).length) delete m[c.date];
    }
    await s.setJSON(key, m);
  }
}

export default async (req) => {
  const pass = process.env.PORTAL_PASSCODE;
  if (!pass) return json({ error: "Set the PORTAL_PASSCODE environment variable in Netlify, then redeploy." }, 500);
  if (!same(req.headers.get("x-passcode") || "", pass)) return json({ error: "Wrong passcode." }, 401);
  try {
    const route = new URL(req.url).pathname.replace(/^\/api\/?/, "");
    const s = getStore({ name: "schedule", consistency: "strong" });
    if (req.method === "GET" && route === "state") return json(await fullState(s));
    if (req.method !== "POST") throw new HttpErr(405, "Not allowed.");
    let body; try { body = await req.json(); } catch { throw new HttpErr(400, "Invalid request."); }
    const lists = await getLists(s);
    if (route === "assign") await applyChanges(s, lists, [{ date: body.date, emp: body.emp, store: body.store }], body.mode === "add" ? "add" : "set");
    else if (route === "bulk") await applyChanges(s, lists, body.changes, "set");
    else if (route === "lists") {
      const nl = checkLists(body.lists);
      if (!nl) throw new HttpErr(400, "Invalid list. Names must be unique and cannot contain . / \\ ~ * [ ] ?");
      await s.setJSON("lists", nl);
    } else if (route === "rename") {
      const { old, newName } = body, all = [...lists.emps, ...lists.former];
      if (!all.includes(old) || !clean(newName) || all.some((e) => e !== old && e.toLowerCase() === newName.toLowerCase())) throw new HttpErr(400, "That name is invalid or already on the list.");
      const sw = (a) => a.map((e) => (e === old ? newName : e)), info = { ...lists.info };
      const was = [...((info[old] && info[old].was) || []), old]; delete info[old]; info[newName] = { was };
      await s.setJSON("lists", { emps: sw(lists.emps), stores: lists.stores, former: sw(lists.former), info });
      const { blobs } = await s.list({ prefix: "days-" });
      for (const b of blobs) {
        const m = await readMonth(s, b.key); let hit = false;
        for (const day of Object.values(m)) if (Object.hasOwn(day, old)) { day[newName] = day[old]; delete day[old]; hit = true; }
        if (hit) await s.setJSON(b.key, m);
      }
    } else throw new HttpErr(404, "Not found.");
    return json(await fullState(s));
  } catch (e) {
    if (e instanceof HttpErr) return json({ error: e.message, ...e.extra }, e.status);
    console.error(e);
    return json({ error: "Server error. Try again." }, 500);
  }
};

export const config = { path: "/api/*" };
