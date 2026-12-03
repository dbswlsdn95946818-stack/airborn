/* TEST ONLY — replaces site/store.js via Playwright routing. Never deployed (build copies site/ only). */
const KEY = "ab-mock";
const load = () => JSON.parse(localStorage.getItem(KEY) || '{"users":{},"pages":{},"media":{},"invites":{},"auth":null,"operator":false,"calls":[]}');
const save = s => { s.media = s.media || {}; s.invites = s.invites || {}; localStorage.setItem(KEY, JSON.stringify(s)); };
const log = (fn, args) => { const s = load(); s.calls.push({ fn, args }); save(s); };
const denied = () => Object.assign(new Error("denied"), { code: "permission-denied" });
const ts = ms => ({ toMillis: () => ms, toDate: () => new Date(ms) });
let cb = null;
export const ready = true;
export function onAuth(f) { cb = f; setTimeout(() => f(load().auth), 0); return () => {}; }
export async function signIn() { const s = load(); if (s.signInError) { const e = new Error(s.signInError); e.code = s.signInError; delete s.signInError; save(s); throw e; } s.auth = s.nextAuth || { uid: "u1", email: "user@example.com", name: "Tester" }; save(s); cb && cb(s.auth); }
export async function signOut() { const s = load(); s.auth = null; save(s); cb && cb(null); }
export function watchUser(uid, f) { let last = JSON.stringify(load().users[uid] || null); setTimeout(() => { const u = load().users[uid]; f(u ? { id: uid, ...u } : null); }, 0); const t = setInterval(() => { const u = load().users[uid]; const j = JSON.stringify(u || null); if (j !== last) { last = j; f(u ? { id: uid, ...u } : null); } }, 200); return () => clearInterval(t); }
export async function getUser(uid) { const u = load().users[uid]; return u ? { id: uid, ...u } : null; }
export async function getInvite(code) { const i = (load().invites || {})[code]; return i ? { id: code, ...i, expiresAt: ts(i.expiresAt) } : null; }
export async function requestAccess(uid, email, name, requestedHandle, inviteCode) {
  log("requestAccess", [uid, email, name, requestedHandle, inviteCode || ""]);
  const s = load(); if (s.failRequest) { delete s.failRequest; save(s); throw Object.assign(new Error("unavailable"), { code: "unavailable" }); } s.users[uid] = { email, name, requestedHandle, status: "pending", handle: null, createdAt: Date.now(), ...(inviteCode ? { inviteCode } : {}) }; save(s);
}
export async function getChanges() { const c = load().changes; return c ? { id: "changes", at: ts(c) } : null; }
const bumpM = s => { s.changes = Date.now(); };
export async function joinWithInvite(uid, email, name, handle, inviteCode) {
  log("joinWithInvite", [uid, email, name, handle, inviteCode]);
  const s = load(); const inv = (s.invites || {})[inviteCode];
  if (!inv || !inv.active || inv.expiresAt < Date.now() || s.users[uid] || s.pages[handle]) throw denied();
  s.users[uid] = { email, name, requestedHandle: handle, status: "approved", handle, inviteCode, createdAt: Date.now() };
  s.pages[handle] = { owner: uid, published: false, active: true, profile: { name: name || "", bio: "" }, featured: { enabled: true, title: "", subtitle: "", url: "" }, links: [],
    style: { bg: "#060807", bg2: "#060807", text: "#d6dedb", accent: "#3fe0a8", button: "glass", shape: "rounded", glow: true, overlay: 60 }, media: { avatar: "", cover: "", bg: "" } };
  inv.active = false; inv.usedBy = uid; inv.usedAt = Date.now(); save(s);
}
export async function getPage(h) { const p = load().pages[h]; return p ? { id: h, ...p } : null; }
export async function getMedia(h) { const m = (load().media || {})[h]; return m ? { id: h, ...m } : null; }
export async function savePage(h, p, media, wasPublished) {
  log("savePage", [h, Object.keys(p), p, media ? Object.keys(media) : null, media, !!wasPublished]);
  const s = load(); if (p.published || wasPublished) bumpM(s);
  s.pages[h] = { ...s.pages[h], published: p.published, profile: p.profile, featured: p.featured, links: p.links, style: p.style, media: p.media };
  if (media) s.media[h] = { avatar: media.avatar || "", cover: media.cover || "", bg: media.bg || "" };
  save(s);
}
const op = () => { if (!load().operator) throw denied(); };
export async function listUsers() { op(); return Object.entries(load().users).map(([id, u]) => ({ id, ...u })); }
export async function listPages() { op(); return Object.entries(load().pages).map(([id, p]) => ({ id, ...p })); }
export async function listInvites() { op(); return Object.entries(load().invites || {}).map(([id, i]) => ({ id, ...i, createdAt: ts(i.createdAt), expiresAt: ts(i.expiresAt) })); }
export async function pageExists(h) { return !!load().pages[h]; }
export async function approve(uid, handle, name, pageData, mediaData) {
  op(); log("approve", [uid, handle]);
  const s = load();
  s.pages[handle] = { owner: uid, published: false, active: true, profile: { name: name || "", bio: "" }, featured: { enabled: true, title: "", subtitle: "", url: "" }, links: [],
    style: { bg: "#060807", bg2: "#060807", text: "#d6dedb", accent: "#3fe0a8", button: "glass", shape: "rounded", glow: true, overlay: 60 }, media: { avatar: "", cover: "", bg: "" }, ...(pageData || {}), active: true };
  if (mediaData) s.media[handle] = mediaData;
  s.users[uid] = { ...(s.users[uid] || {}), status: "approved", handle };
  save(s);
}
export async function setStatus(uid, handle, status) { op(); log("setStatus", [uid, handle, status]); const s = load(); s.users[uid].status = status; if (handle && s.pages[handle]) { s.pages[handle].active = status === "approved"; bumpM(s); } save(s); }
export async function setPublished(h, v) { op(); const s = load(); s.pages[h].published = !!v; bumpM(s); save(s); }
export async function removeUser(uid, h) { op(); log("removeUser", [uid, h]); const s = load(); delete s.users[uid]; if (h) { delete s.pages[h]; delete s.media[h]; bumpM(s); } save(s); }
export async function ensureOperatorUser(u) { const s = load(); s.users[u.uid] = s.users[u.uid] || { email: u.email, name: u.name, status: "pending", handle: null }; save(s); }
export async function isOperator() { return load().operator; }
export async function createInvite(note, days) { op(); const code = "inv" + Math.random().toString(36).slice(2, 10); const s = load(); s.invites[code] = { note, active: true, createdAt: Date.now(), expiresAt: Date.now() + days * 864e5 }; save(s); return code; }
export async function revokeInvite(code) { op(); const s = load(); s.invites[code].active = false; save(s); }
export async function exportAll() { op(); const s = load(); log("exportAll", []); const m = o => Object.entries(o || {}).map(([id, data]) => ({ id, data }));
  return { app: "airborn", version: 2, exportedAt: new Date().toISOString(), users: m(s.users), pages: m(s.pages), media: m(s.media), invites: m(s.invites), drafts: m(s.drafts), history: m(s.history) }; }
export async function restoreAll(data) { op(); if (!data || data.app !== "airborn") throw new Error("AiRBorN 백업 파일이 아닙니다"); const s = load(); let n = 0;
  for (const c of ["users", "pages", "media", "invites", "drafts", "history"]) for (const r of data[c] || []) { s[c] = s[c] || {}; s[c][r.id] = r.data; n++; } save(s); log("restoreAll", [n]); return n; }
export async function migrateToV2(h, ids, images, style) { op(); const s = load(); s.media[h] = images; const p = s.pages[h];
  if (p.profile) delete p.profile.avatar; if (p.featured) delete p.featured.image; p.media = ids; p.style = style; save(s); }
// ---- 임시 저장 · 공개 · 버전 (실제 store.js 와 같은 동작) ----
const content = p => JSON.parse(JSON.stringify({ profile: p.profile, featured: p.featured, links: p.links, style: p.style, media: p.media }));
export async function getDraft(h) { const x = (load().drafts || {})[h]; return x ? { id: h, ...x } : null; }
export async function getHistory(h) { const x = (load().history || {})[h]; return x ? { id: h, versions: x.versions.map(v => ({ ...v, at: ts(v.at) })) } : null; }
export async function saveDraft(h, p, media) {
  log("saveDraft", [h, content(p), media ? Object.keys(media) : null]);
  const s = load(); s.drafts = s.drafts || {}; s.drafts[h] = { page: content(p), ...(media ? { media: { avatar: media.avatar || "", cover: media.cover || "", bg: media.bg || "" } } : {}), updatedAt: Date.now() }; save(s);
}
export async function deleteDraft(h) { log("deleteDraft", [h]); const s = load(); if (s.drafts) delete s.drafts[h]; save(s); }
export async function publish(h, p, media, prev) {
  log("publish", [h, content(p), media ? Object.keys(media) : null, media, !!prev]);
  const s = load(); if (s.failPublish) { delete s.failPublish; save(s); throw Object.assign(new Error("unavailable"), { code: "unavailable" }); }
  s.history = s.history || {}; s.drafts = s.drafts || {};
  if (prev && JSON.stringify(content(prev)) !== JSON.stringify(content(p))) {
    const old = (s.history[h] || {}).versions || [];
    s.history[h] = { versions: [{ at: Date.now(), page: content(prev) }, ...old].slice(0, 5) };
  }
  s.pages[h] = { ...s.pages[h], published: true, ...content(p) };
  if (media) s.media[h] = { avatar: media.avatar || "", cover: media.cover || "", bg: media.bg || "" };
  delete s.drafts[h]; bumpM(s); save(s);
}
export async function unpublish(h) { log("unpublish", [h]); const s = load(); s.pages[h].published = false; bumpM(s); save(s); }
