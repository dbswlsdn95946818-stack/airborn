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

export const ready = true;
export function onAuth(cb) {
  A.getRedirectResult(auth).catch(() => {});
  return A.onAuthStateChanged(auth, u => cb(u ? { uid: u.uid, email: u.email, name: u.displayName || "" } : null));
}
export async function signIn() {
  try { await A.signInWithPopup(auth, provider); }
  catch (e) {
    if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(e.code))
      return A.signInWithRedirect(auth, provider);
    throw e;
  }
}
export const signOut = () => A.signOut(auth);

const snap = s => (s.exists() ? { id: s.id, ...s.data() } : null);
export const getUser = async uid => snap(await F.getDoc(F.doc(db, "users", uid)));
export const requestAccess = (uid, email, name, requestedHandle) =>
  F.setDoc(F.doc(db, "users", uid), { email, name, requestedHandle, status: "pending", handle: null, createdAt: F.serverTimestamp() });
export const updateRequest = (uid, name, requestedHandle) => F.updateDoc(F.doc(db, "users", uid), { name, requestedHandle });

export const getPage = async handle => snap(await F.getDoc(F.doc(db, "pages", handle)));
export function savePage(handle, d) {
  // 허용된 필드만 보냄 (owner·active·브랜드 관련 필드는 보낼 수 없음)
  return F.updateDoc(F.doc(db, "pages", handle), {
    published: d.published, profile: d.profile, featured: d.featured, links: d.links, style: d.style,
    updatedAt: F.serverTimestamp()
  });
}

// ---- operator ----
export async function listUsers() {
  const qs = await F.getDocs(F.query(F.collection(db, "users"), F.orderBy("createdAt", "desc"), F.limit(200)));
  return qs.docs.map(snap);
}
export const pageExists = async h => (await F.getDoc(F.doc(db, "pages", h))).exists();
export function newPageDoc(owner, name) {
  return { owner, published: false, active: true, profile: { name: name || "", bio: "", avatar: "" },
           featured: { enabled: true, title: "", subtitle: "", url: "", image: "" }, links: [],
           style: { accent: "emerald", glow: true }, createdAt: F.serverTimestamp(), updatedAt: F.serverTimestamp() };
}
export async function approve(uid, handle, name, pageData) {
  const b = F.writeBatch(db);
  b.set(F.doc(db, "pages", handle), pageData ? { ...newPageDoc(uid, name), ...pageData, owner: uid, active: true } : newPageDoc(uid, name));
  b.set(F.doc(db, "users", uid), { status: "approved", handle }, { merge: true });
  return b.commit();
}
export async function setStatus(uid, handle, status) {
  const b = F.writeBatch(db);
  b.set(F.doc(db, "users", uid), { status }, { merge: true });
  if (handle) b.update(F.doc(db, "pages", handle), { active: status === "approved" });
  return b.commit();
}
export async function ensureOperatorUser(u) {
  const ref = F.doc(db, "users", u.uid);
  const cur = await F.getDoc(ref);
  if (!cur.exists()) await F.setDoc(ref, { email: u.email, name: u.name, requestedHandle: "", status: "pending", handle: null, createdAt: F.serverTimestamp() });
}
export async function isOperator() {
  try { await F.getDocs(F.query(F.collection(db, "users"), F.limit(1))); return true; } catch (e) { return false; }
}
