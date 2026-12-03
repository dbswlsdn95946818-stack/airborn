// AiRBorN 실서버 보안 검증 2 — 정적 파일 잔존·악성 입력·이미지 교체/삭제
// 운영자로 로그인한 /airborn/admin/ 콘솔에서 단계별로 실행 (단계 사이에 GitHub Actions 빌드 실행)
//   await ABSEC.phase1()  → (빌드) → await ABSEC.check("after-build-1")
//   await ABSEC.phase2()  → await ABSEC.check("right-after-change") → (빌드) → await ABSEC.check("after-build-2")
//   await ABSEC.cleanup() → (빌드)
// 상태는 localStorage "__abtest" 에 임시 보관하고 cleanup 에서 지움.
window.ABSEC = (() => {
  const K = "AIzaSyCDb6wIpUH1ehcXmgWp1MJtXInZ9pCPpdc", P = "airborn-2eb41";
  const ROOT = `projects/${P}/databases/(default)/documents`, DOCS = `https://firestore.googleapis.com/v1/${ROOT}`;
  const SITE = location.origin + "/airborn/";
  const enc = v => v === null ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v }
    : typeof v === "number" ? { integerValue: String(v) } : typeof v === "string" ? { stringValue: v }
    : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
  const fields = o => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, enc(x)]));
  const H = t => t ? { Authorization: "Bearer " + t, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
  const commit = async (t, path, data, { mask, ts = [] } = {}) => {
    const w = { update: { name: `${ROOT}/${path}`, fields: fields(data) } };
    if (mask) w.updateMask = { fieldPaths: mask };
    if (ts.length) w.updateTransforms = ts.map(f => ({ fieldPath: f, setToServerValue: "REQUEST_TIME" }));
    return (await fetch(`${DOCS}:commit`, { method: "POST", headers: H(t), body: JSON.stringify({ writes: [w] }) })).status;
  };
  const get = async (t, path) => (await fetch(`${DOCS}/${path}`, { headers: H(t) })).status;
  const signUp = async email => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${K}`, {
    method: "POST", headers: H(), body: JSON.stringify({ email, password: crypto.randomUUID(), returnSecureToken: true }) })).json();
  const store = () => import([...performance.getEntriesByType("resource")].map(r => r.name).find(n => /\/store\.js/.test(n)) || "/airborn/store.js");
  const load = () => JSON.parse(localStorage.getItem("__abtest") || "null");
  const save = st => localStorage.setItem("__abtest", JSON.stringify(st));
  async function img(color, label) {
    const c = document.createElement("canvas"); c.width = c.height = 96;
    const x = c.getContext("2d"); x.fillStyle = color; x.fillRect(0, 0, 96, 96); x.fillStyle = "#fff"; x.font = "14px sans-serif"; x.fillText(label, 6, 52);
    const d = c.toDataURL("image/webp", 0.8);
    const h = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(d))).slice(0, 6), b => b.toString(16).padStart(2, "0")).join("");
    return { d, id: h + ".webp" };
  }
  const STYLE = { bg: "#060807", bg2: "#060807", text: "#d6dedb", accent: "#3fe0a8", button: "glass", shape: "rounded", glow: true, overlay: 60 };
  const XSS = {
    profile: { name: '<img src=x onerror="__pwn=1">', bio: '</script><script>__pwn=2</script>"><svg onload=__pwn=3>' },
    featured: { enabled: true, title: "<i onclick=__pwn=9>feat</i>", subtitle: "", url: "https://example.com/feat" },
    links: [
      { id: "l1", title: "<b onmouseover=__pwn=4>bold</b>", url: "javascript:__pwn=5", enabled: true, order: 1 },
      { id: "l2", title: "data", url: "data:text/html,<script>__pwn=6</script>", enabled: true, order: 2 },
      { id: "l3", title: "plain http", url: "http://example.com/", enabled: true, order: 3 },
      { id: "l4", title: "quote break", url: 'https://example.com/"><img src=x onerror=__pwn=7>', enabled: true, order: 4 },
      { id: "l5", title: "upper js", url: " JAVASCRIPT:__pwn=8", enabled: true, order: 5 },
      { id: "l6", title: "ok", url: "https://example.com/ok", enabled: true, order: 6 }]
  };

  async function phase1() {
    const S = await store(), rnd = Math.random().toString(36).slice(2, 6);
    const code = await S.createInvite("sec-test " + rnd, 1);
    const st = { rnd, code, users: {} };
    for (const k of ["a", "b", "c", "d"]) {
      const u = await signUp(`airborn-sectest-${k}-${rnd}@example.com`);
      const h = `ab-sec-${k}-${rnd}`;
      await commit(u.idToken, `users/${u.localId}`, { email: u.email, name: "sec " + k, requestedHandle: h, status: "pending", handle: null, inviteCode: code }, { ts: ["createdAt"] });
      await S.approve(u.localId, h, "sec " + k, null, null);
      const im = await img({ a: "#335", b: "#353", c: "#533", d: "#553" }[k], k + rnd);
      const base = k === "a" ? XSS : { profile: { name: "sec " + k, bio: "test" }, featured: { enabled: false, title: "", subtitle: "", url: "" }, links: [{ id: "l1", title: "ok", url: "https://example.com", enabled: true, order: 1 }] };
      const m = await commit(u.idToken, `media/${h}`, { avatar: im.d, cover: "", bg: "" }, { ts: ["updatedAt"] });
      const p = await commit(u.idToken, `pages/${h}`, { published: true, ...base, style: STYLE, media: { avatar: im.id, cover: "", bg: "" } },
        { mask: ["published", "profile", "featured", "links", "style", "media"], ts: ["updatedAt"] });
      st.users[k] = { uid: u.localId, tok: u.idToken, email: u.email, h, img: im.id, saved: [m, p] };
    }
    save(st);
    return Object.fromEntries(Object.entries(st.users).map(([k, u]) => [k, { h: u.h, img: u.img, saved: u.saved }]));
  }

  async function phase2() {
    const S = await store(), st = load(), { a, b, c, d } = st.users;
    const im2 = await img("#a3a", "new" + st.rnd);
    const r = {};
    r.a_replace_media = await commit(a.tok, `media/${a.h}`, { avatar: im2.d, cover: "", bg: "" }, { ts: ["updatedAt"] });
    r.a_replace_page = await commit(a.tok, `pages/${a.h}`, { media: { avatar: im2.id, cover: "", bg: "" } }, { mask: ["media"], ts: ["updatedAt"] });
    a.oldImg = a.img; a.img = im2.id;
    r.b_unpublish = await commit(b.tok, `pages/${b.h}`, { published: false }, { mask: ["published"], ts: ["updatedAt"] });
    await S.setStatus(c.uid, c.h, "suspended"); r.c_suspend = "ok";
    await S.removeUser(d.uid, d.h); r.d_delete = "ok";
    st.changedAt = new Date().toISOString(); save(st);
    return r;
  }

  async function check(label) {
    const st = load(), out = { label, at: new Date().toISOString() };
    const code = async (u, bust) => (await fetch(u + (bust ? `?t=${Date.now()}` : ""), { cache: "no-store" })).status;
    for (const [k, u] of Object.entries(st.users)) {
      const base = SITE + u.h + "/";
      out[k] = {
        firestore_page: await get(null, `pages/${u.h}`), firestore_media: await get(null, `media/${u.h}`),
        shell: await code(base, true), shell_cdn: await code(base, false),
        img: await code(base + "m/" + u.img, true), img_cdn: await code(base + "m/" + u.img, false),
        og: await code(base + "og.jpg", true)
      };
      if (u.oldImg) { out[k].old_img = await code(base + "m/" + u.oldImg, true); out[k].old_img_cdn = await code(base + "m/" + u.oldImg, false); }
    }
    const a = st.users.a, html = await (await fetch(SITE + a.h + "/?t=" + Date.now(), { cache: "no-store" })).text();
    const head = html.split("<!--HEAD:END-->")[0];
    out.a_shell_escaped = !/<img src=x|<script>__pwn|<svg onload/i.test(head) && head.includes("&lt;img src=x");
    return out;
  }

  async function cleanup() {
    const S = await store(), st = load(), opTok = await (await import("https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js")).getAuth().currentUser.getIdToken();
    const res = [];
    for (const u of Object.values(st.users)) {
      try { await S.removeUser(u.uid, u.h); res.push("rm"); } catch (e) { res.push("rm-fail " + e.code); }
      res.push((await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${K}`, { method: "POST", headers: H(), body: JSON.stringify({ idToken: u.tok }) })).status);
    }
    res.push((await fetch(`${DOCS}:commit`, { method: "POST", headers: H(opTok), body: JSON.stringify({ writes: [{ delete: `${ROOT}/invites/${st.code}` }] }) })).status);
    const left = [];
    for (const u of Object.values(st.users)) left.push(await get(opTok, `pages/${u.h}`), await get(opTok, `media/${u.h}`), await get(opTok, `users/${u.uid}`));
    left.push(await get(opTok, `invites/${st.code}`));
    localStorage.removeItem("__abtest");
    return { res, left };
  }
  return { phase1, phase2, check, cleanup, load, XSS };
})();
