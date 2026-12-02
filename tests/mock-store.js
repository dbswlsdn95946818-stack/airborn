/* TEST ONLY — replaces site/store.js via Playwright routing. Never deployed (build copies site/ only). */
const KEY = "ab-mock";
const load = () => JSON.parse(localStorage.getItem(KEY) || '{"users":{},"pages":{},"auth":null,"operator":false,"calls":[]}');
const save = s => localStorage.setItem(KEY, JSON.stringify(s));
const log = (fn, args) => { const s = load(); s.calls.push({ fn, args }); save(s); };
let cb = null;
export const ready = true;
export function onAuth(f) { cb = f; setTimeout(() => f(load().auth), 0); return () => {}; }
export async function signIn() { const s = load(); s.auth = s.nextAuth || { uid: "u1", email: "user@example.com", name: "Tester" }; save(s); cb && cb(s.auth); }
export async function signOut() { const s = load(); s.auth = null; save(s); cb && cb(null); }
export async function getUser(uid) { const u = load().users[uid]; return u ? { id: uid, ...u } : null; }
export async function requestAccess(uid, email, name, requestedHandle) { log("requestAccess", [uid, email, name, requestedHandle]); const s = load(); s.users[uid] = { email, name, requestedHandle, status: "pending", handle: null, createdAt: Date.now() }; save(s); }
export async function updateRequest() {}
export async function getPage(h) { const p = load().pages[h]; return p ? { id: h, ...p } : null; }
export async function savePage(h, d) {
  log("savePage", [h, Object.keys(d), d]);
  const s = load();
  s.pages[h] = { ...s.pages[h], published: d.published, profile: d.profile, featured: d.featured, links: d.links, style: d.style };
  save(s);
}
export async function listUsers() { const s = load(); if (!s.operator) throw Object.assign(new Error("denied"), { code: "permission-denied" }); return Object.entries(s.users).map(([id, u]) => ({ id, ...u })); }
export async function pageExists(h) { return !!load().pages[h]; }
export async function approve(uid, handle, name, pageData) {
  log("approve", [uid, handle]);
  const s = load();
  s.pages[handle] = { owner: uid, published: false, active: true, profile: { name: name || "", bio: "", avatar: "" }, featured: { enabled: true, title: "", subtitle: "", url: "", image: "" }, links: [], style: { accent: "emerald", glow: true }, ...(pageData || {}) };
  s.users[uid] = { ...(s.users[uid] || {}), status: "approved", handle };
  save(s);
}
export async function setStatus(uid, handle, status) { log("setStatus", [uid, handle, status]); const s = load(); s.users[uid].status = status; if (handle && s.pages[handle]) s.pages[handle].active = status === "approved"; save(s); }
export async function ensureOperatorUser(u) { const s = load(); s.users[u.uid] = s.users[u.uid] || { email: u.email, name: u.name, status: "pending", handle: null }; save(s); }
export async function isOperator() { return load().operator; }
