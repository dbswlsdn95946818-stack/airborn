/* AiRBorN data layer (Firebase Auth + Firestore). 권한은 firestore.rules 가 강제하고, 여기서는 호출만 함. */
const C = window.AB_CONFIG;
const V = C.sdkVersion;
const { initializeApp } = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
const A = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`);
const F = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`);

const app = initializeApp(C.firebase);
const auth = A.getAuth(app);
const db = F.getFirestore(app);
const provider = new A.GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });
const d = (...p) => F.doc(db, ...p);
const tr = k => (window.ABi18n ? window.ABi18n.t(k) : k);

export const ready = true;
export function onAuth(cb) {
  return A.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email, name: u.displayName || "" } : null));
}
/** 팝업 로그인만 사용. (signInWithRedirect 는 authDomain 이 github.io 와 달라 Safari·제3자 저장소 차단 환경에서
 *  로그인 후 다시 로그인 화면으로 돌아오는 반복을 만들 수 있어 쓰지 않음) — 실패 코드는 화면에서 안내 */
export function signIn() { return A.signInWithPopup(auth, provider); }
export const signOut = () => A.signOut(auth);

const snap = s => (s.exists() ? { id: s.id, ...s.data() } : null);
/** 공개 화면에 영향이 있는 변경 시각 → 자동 반영 감시기가 이 값을 보고 빌드를 부름 */
const bump = b => b.set(d("meta", "changes"), { at: F.serverTimestamp() });
export const getChanges = async () => snap(await F.getDoc(d("meta", "changes")));

// ---------- 사용자 ----------
export const getUser = async uid => snap(await F.getDoc(d("users", uid)));
/** 승인 대기 화면: 내 계정 문서가 바뀌면(승인·중지) 바로 알림. 반환값 = 구독 해제 함수 */
export const watchUser = (uid, cb) => F.onSnapshot(d("users", uid), s => cb(snap(s)), () => {});
export const getInvite = async code => snap(await F.getDoc(d("invites", code)));
export function requestAccess(uid, email, name, requestedHandle, inviteCode) {
  const data = { email, name, requestedHandle, status: "pending", handle: null, createdAt: F.serverTimestamp() };
  if (inviteCode) data.inviteCode = inviteCode;
  return F.setDoc(d("users", uid), data);
}
/** 유효한 초대 = 사전 승인: 계정 승인 + 빈 페이지 생성 + 초대 사용 처리를 한 번에 (규칙이 서로를 확인) */
export function joinWithInvite(uid, email, name, handle, inviteCode) {
  const b = F.writeBatch(db);
  b.set(d("users", uid), { email, name, requestedHandle: handle, status: "approved", handle, inviteCode, createdAt: F.serverTimestamp() });
  b.set(d("pages", handle), newPageDoc(uid, name));
  b.update(d("invites", inviteCode), { active: false, usedBy: uid, usedAt: F.serverTimestamp() });
  return b.commit();
}
export const getPage = async h => snap(await F.getDoc(d("pages", h)));
export const getMedia = async h => snap(await F.getDoc(d("media", h)));

/** 페이지 저장: 내용·스타일(pages) + 바뀐 이미지(media) 를 한 번에 */
export function savePage(h, p, media, wasPublished) {
  const b = F.writeBatch(db);
  if (p.published || wasPublished) bump(b);
  b.update(d("pages", h), {
    published: p.published, profile: p.profile, featured: p.featured, links: p.links, style: p.style, media: p.media,
    updatedAt: F.serverTimestamp()
  });
  if (media) b.set(d("media", h), { avatar: media.avatar || "", cover: media.cover || "", bg: media.bg || "", updatedAt: F.serverTimestamp() });
  return b.commit();
}

// ---------- 운영자 ----------
export async function listUsers() {
  const qs = await F.getDocs(F.query(F.collection(db, "users"), F.limit(500)));
  return qs.docs.map(snap).sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
}
export async function listPages() { return (await F.getDocs(F.query(F.collection(db, "pages"), F.limit(500)))).docs.map(snap); }
export async function listInvites() { return (await F.getDocs(F.query(F.collection(db, "invites"), F.limit(200)))).docs.map(snap); }
export const pageExists = async h => (await F.getDoc(d("pages", h))).exists();
export function newPageDoc(owner, name) {
  return { owner, published: false, active: true, profile: { name: name || "", bio: "" },
           featured: { enabled: true, title: "", subtitle: "", url: "" }, links: [],
           style: { bg: "#060807", bg2: "#060807", text: "#d6dedb", accent: "#3fe0a8", button: "glass", shape: "rounded", glow: true, overlay: 60 },
           media: { avatar: "", cover: "", bg: "" }, createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() };
}
export async function approve(uid, handle, name, pageData, mediaData) {
  const b = F.writeBatch(db);
  b.set(d("pages", handle), { ...newPageDoc(uid, name), ...(pageData || {}), owner: uid, active: true });
  if (mediaData) b.set(d("media", handle), { ...mediaData, updatedAt: F.serverTimestamp() });
  b.set(d("users", uid), { status: "approved", handle }, { merge: true });
  if (pageData && pageData.published) bump(b);
  return b.commit();
}
export async function setStatus(uid, handle, status) {
  const b = F.writeBatch(db);
  b.set(d("users", uid), { status }, { merge: true });
  if (handle) { b.update(d("pages", handle), { active: status === "approved" }); bump(b); }
  return b.commit();
}
export function setPublished(h, v) {
  const b = F.writeBatch(db);
  b.update(d("pages", h), { published: !!v }); bump(b);
  return b.commit();
}
export async function removeUser(uid, handle) {
  const b = F.writeBatch(db);
  if (handle) { b.delete(d("pages", handle)); b.delete(d("media", handle)); bump(b); }
  b.delete(d("users", uid));
  return b.commit();
}
export async function ensureOperatorUser(u) {
  const ref = d("users", u.uid);
  if (!(await F.getDoc(ref)).exists()) await F.setDoc(ref, { email: u.email, name: u.name, requestedHandle: "", status: "pending", handle: null, createdAt: F.serverTimestamp() });
}
export async function isOperator() {
  try { await F.getDocs(F.query(F.collection(db, "users"), F.limit(1))); return true; } catch (e) { return false; }
}
export async function createInvite(note, days) {
  const code = Array.from(crypto.getRandomValues(new Uint8Array(9)), x => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join("");
  await F.setDoc(d("invites", code), { note: note || "", active: true, createdAt: F.serverTimestamp(),
    expiresAt: F.Timestamp.fromMillis(Date.now() + (days || 14) * 864e5) });
  return code;
}
export const revokeInvite = code => F.updateDoc(d("invites", code), { active: false });

// ---------- 백업 / 복구 (운영자) ----------
const enc = v => v instanceof F.Timestamp ? { __ts: v.toMillis() } : Array.isArray(v) ? v.map(enc)
  : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v;
const decTs = v => v && typeof v === "object" && "__ts" in v && Object.keys(v).length === 1 ? F.Timestamp.fromMillis(v.__ts)
  : Array.isArray(v) ? v.map(decTs) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decTs(x)])) : v;
const COLS = ["users", "pages", "media", "invites"];
export async function exportAll() {
  const out = { app: "airborn", version: 2, exportedAt: new Date().toISOString() };
  for (const c of COLS) out[c] = (await F.getDocs(F.query(F.collection(db, c), F.limit(1000)))).docs.map(s => ({ id: s.id, data: enc(s.data()) }));
  return out;
}
export async function restoreAll(data) {
  if (!data || data.app !== "airborn") throw new Error(tr("AiRBorN 백업 파일이 아닙니다"));
  const ops = [];
  for (const c of COLS) for (const r of data[c] || []) ops.push([c, r.id, decTs(r.data)]);
  for (let i = 0; i < ops.length; i += 400) {
    const b = F.writeBatch(db);
    ops.slice(i, i + 400).forEach(([c, id, v]) => b.set(d(c, id), v));
    bump(b);
    await b.commit();
  }
  return ops.length;
}
/** v1 → v2: 페이지 안의 이미지를 media 문서로 분리하고 스타일을 직접 색 방식으로 변환 */
export async function migrateToV2(h, ids, images, style) {
  const b = F.writeBatch(db);
  b.set(d("media", h), { ...images, updatedAt: F.serverTimestamp() });
  b.update(d("pages", h), { "profile.avatar": F.deleteField(), "featured.image": F.deleteField(), media: ids, style, updatedAt: F.serverTimestamp() });
  bump(b);
  return b.commit();
}
