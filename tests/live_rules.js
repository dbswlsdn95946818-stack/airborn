// AiRBorN 실서버 권한 검증 — 운영자로 로그인된 /airborn/admin/ 페이지 콘솔에서 실행
// 임시 이메일 계정 A·B·C 를 만들어 Firestore REST 로 직접 요청(UI 우회)하고, 끝나면 모두 지운다.
(async () => {
  const K = "AIzaSyCDb6wIpUH1ehcXmgWp1MJtXInZ9pCPpdc", P = "airborn-2eb41";
  const ROOT = `projects/${P}/databases/(default)/documents`;
  const DOCS = `https://firestore.googleapis.com/v1/${ROOT}`;
  const S = await import([...performance.getEntriesByType('resource')].map(r => r.name).find(n => /\/store\.js/.test(n)) || '/airborn/store.js');
  const AU = await import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js');
  const opTok = await AU.getAuth().currentUser.getIdToken();
  const R = []; const log = (id, who, what, exp, got) => R.push({ id, who, what, exp, got, ok: exp === got });
  const enc = v => v === null ? { nullValue: null } : typeof v === "boolean" ? { booleanValue: v }
    : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
    : typeof v === "string" ? { stringValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } }
    : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } };
  const fields = o => Object.fromEntries(Object.entries(o).map(([k, x]) => [k, enc(x)]));
  const H = t => t ? { Authorization: "Bearer " + t, "Content-Type": "application/json" } : { "Content-Type": "application/json" };
  const commit = async (t, path, data, { mask, ts = [], exists } = {}) => {
    const w = { update: { name: `${ROOT}/${path}`, fields: fields(data) } };
    if (mask) w.updateMask = { fieldPaths: mask };
    if (ts.length) w.updateTransforms = ts.map(f => ({ fieldPath: f, setToServerValue: "REQUEST_TIME" }));
    if (exists !== undefined) w.currentDocument = { exists };
    return (await fetch(`${DOCS}:commit`, { method: "POST", headers: H(t), body: JSON.stringify({ writes: [w] }) })).status;
  };
  const del = async (t, path) => (await fetch(`${DOCS}:commit`, { method: "POST", headers: H(t), body: JSON.stringify({ writes: [{ delete: `${ROOT}/${path}` }] }) })).status;
  const get = async (t, path) => (await fetch(`${DOCS}/${path}`, { headers: H(t) })).status;
  const signUp = async email => (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${K}`, {
    method: "POST", headers: H(), body: JSON.stringify({ email, password: crypto.randomUUID(), returnSecureToken: true }) })).json();
  const rnd = Math.random().toString(36).slice(2, 7);
  const [A, B, C] = await Promise.all(["a", "b", "c"].map(x => signUp(`airborn-livetest-${x}-${rnd}@example.com`)));
  const HA = "ab-test-a-" + rnd, HB = "ab-test-b-" + rnd, HC = "ab-test-c-" + rnd;
  const code = await S.createInvite("live-test " + rnd, 1);
  const pend = (u, extra = {}) => ({ email: u.email, name: "test", requestedHandle: "x" + rnd, status: "pending", handle: null, inviteCode: code, ...extra });
  const style = { bg: "#101010", bg2: "#202020", text: "#eeeeee", accent: "#ff0066", button: "solid", shape: "pill", glow: false, overlay: 40 };
  const page = (o = {}) => ({ published: true, profile: { name: "Tester", bio: "hi" }, featured: { enabled: false, title: "", subtitle: "", url: "" },
    links: [{ id: "l1", title: "site", url: "https://example.com", enabled: true, order: 1 }], style, media: { avatar: "", cover: "", bg: "" }, ...o });
  const PM = ["published", "profile", "featured", "links", "style", "media"];
  const smallImg = "data:image/webp;base64," + "A".repeat(1000);

  // ---- 미승인 사용자 C : 가입 신청 단계 ----
  log("C1", "미승인 C", "스스로 '승인됨' 상태로 신청", 403, await commit(C.idToken, `users/${C.localId}`, pend(C, { status: "approved" }), { ts: ["createdAt"] }));
  log("C2", "미승인 C", "신청하면서 주소(handle) 직접 배정", 403, await commit(C.idToken, `users/${C.localId}`, pend(C, { handle: HC }), { ts: ["createdAt"] }));
  log("C3", "미승인 C", "없는 초대 코드로 신청", 403, await commit(C.idToken, `users/${C.localId}`, pend(C, { inviteCode: "FAKECODE1" }), { ts: ["createdAt"] }));
  log("C4", "미승인 C", "다른 사람 uid 로 신청서 작성", 403, await commit(C.idToken, `users/${A.localId}`, pend(A), { ts: ["createdAt"] }));
  log("C5", "미승인 C", "정상 신청(대기 상태)", 200, await commit(C.idToken, `users/${C.localId}`, pend(C), { ts: ["createdAt"] }));
  for (const u of [A, B]) await commit(u.idToken, `users/${u.localId}`, pend(u), { ts: ["createdAt"] });
  log("C6", "미승인 C", "대기 중에 자기 상태를 '승인됨'으로 수정", 403, await commit(C.idToken, `users/${C.localId}`, { status: "approved" }, { mask: ["status"] }));
  log("C7", "미승인 C", "대기 중에 자기 handle 지정", 403, await commit(C.idToken, `users/${C.localId}`, { handle: HC }, { mask: ["handle"] }));
  log("C8", "미승인 C", "대기 중 이름 수정(허용 항목)", 200, await commit(C.idToken, `users/${C.localId}`, { name: "test2" }, { mask: ["name"] }));
  log("C9", "미승인 C", "자기 페이지 직접 생성", 403, await commit(C.idToken, `pages/${HC}`, { owner: C.localId, active: true, ...page() }, { ts: ["updatedAt"] }));
  log("C10", "미승인 C", "자기 이미지 문서 직접 생성", 403, await commit(C.idToken, `media/${HC}`, { avatar: "", cover: "", bg: "" }, { ts: ["updatedAt"] }));
  log("C11", "미승인 C", "사용자 목록 조회", 403, await get(C.idToken, "users"));
  log("C12", "미승인 C", "초대 목록 조회", 403, await get(C.idToken, "invites"));
  log("C13", "미승인 C", "초대 코드 직접 생성", 403, await commit(C.idToken, `invites/FREE${rnd}`, { active: true, note: "" }));
  log("C14", "미승인 C", "자기 계정 문서 읽기", 200, await get(C.idToken, `users/${C.localId}`));

  // ---- 운영자 : 승인 ----
  log("O1", "운영자", "사용자 목록 조회", 200, await get(opTok, "users"));
  log("O2", "운영자", "초대 목록 조회", 200, await get(opTok, "invites"));
  let opOk = 200; try { await S.approve(A.localId, HA, "A", null, null); await S.approve(B.localId, HB, "B", null, null); } catch (e) { opOk = 403; }
  log("O3", "운영자", "A·B 승인 + 페이지 생성", 200, opOk);

  // ---- 사용자 A·B ----
  log("A1", "사용자 A", "자기 페이지 수정(이름·링크·색·버튼)", 200, await commit(A.idToken, `pages/${HA}`, page(), { mask: PM, ts: ["updatedAt"] }));
  log("A2", "사용자 A", "자기 이미지 저장(작은 이미지)", 200, await commit(A.idToken, `media/${HA}`, { avatar: smallImg, cover: "", bg: "" }, { ts: ["updatedAt"] }));
  log("B1", "사용자 B", "자기 페이지 수정", 200, await commit(B.idToken, `pages/${HB}`, page(), { mask: PM, ts: ["updatedAt"] }));
  log("A3", "사용자 A", "B 페이지 수정", 403, await commit(A.idToken, `pages/${HB}`, page({ profile: { name: "hacked", bio: "" } }), { mask: PM, ts: ["updatedAt"] }));
  log("A4", "사용자 A", "B 이미지 덮어쓰기", 403, await commit(A.idToken, `media/${HB}`, { avatar: smallImg, cover: "", bg: "" }, { ts: ["updatedAt"] }));
  log("B2", "사용자 B", "A 페이지 삭제", 403, await del(B.idToken, `pages/${HA}`));
  log("A5", "사용자 A", "자기 페이지 주인(owner)을 B로 변경", 403, await commit(A.idToken, `pages/${HA}`, { owner: B.localId }, { mask: ["owner"], ts: ["updatedAt"] }));
  log("A6", "사용자 A", "자기 페이지 활성(active) 상태 변경", 403, await commit(A.idToken, `pages/${HA}`, { active: false }, { mask: ["active"], ts: ["updatedAt"] }));
  log("A7", "사용자 A", "브랜드 숨김 필드 추가(brand:false)", 403, await commit(A.idToken, `pages/${HA}`, { brand: false }, { mask: ["brand"], ts: ["updatedAt"] }));
  log("A8", "사용자 A", "profile 에 허용 밖 항목 추가", 403, await commit(A.idToken, `pages/${HA}`, page({ profile: { name: "x", bio: "", hideBrand: true } }), { mask: PM, ts: ["updatedAt"] }));
  log("A9", "사용자 A", "스타일에 CSS 주입 문자열", 403, await commit(A.idToken, `pages/${HA}`, page({ style: { ...style, bg: "red;}.ab-foot-pill{display:none" } }), { mask: PM, ts: ["updatedAt"] }));
  log("A10", "사용자 A", "스타일에 허용 밖 항목(css) 추가", 403, await commit(A.idToken, `pages/${HA}`, page({ style: { ...style, css: "x" } }), { mask: PM, ts: ["updatedAt"] }));
  log("A11", "사용자 A", "대표 링크에 javascript: 주소", 403, await commit(A.idToken, `pages/${HA}`, page({ featured: { enabled: true, title: "x", subtitle: "", url: "javascript:alert(1)" } }), { mask: PM, ts: ["updatedAt"] }));
  log("A12", "사용자 A", "프로필 이미지 용량 초과(130KB)", 403, await commit(A.idToken, `media/${HA}`, { avatar: "data:image/webp;base64," + "A".repeat(130000), cover: "", bg: "" }, { ts: ["updatedAt"] }));
  log("A13", "사용자 A", "이미지 자리에 HTML 데이터", 403, await commit(A.idToken, `media/${HA}`, { avatar: "data:text/html;base64,PHNjcmlwdD4=", cover: "", bg: "" }, { ts: ["updatedAt"] }));
  log("A14", "사용자 A", "자기 계정을 운영자 상태로 수정", 403, await commit(A.idToken, `users/${A.localId}`, { status: "operator" }, { mask: ["status"] }));
  log("A15", "사용자 A", "자기 handle 을 silvrki 로 변경", 403, await commit(A.idToken, `users/${A.localId}`, { handle: "silvrki" }, { mask: ["handle"] }));
  log("A16", "사용자 A", "silvrki 페이지 수정", 403, await commit(A.idToken, `pages/silvrki`, page(), { mask: PM, ts: ["updatedAt"] }));
  log("A17", "사용자 A", "사용자 목록 조회", 403, await get(A.idToken, "users"));
  log("A18", "사용자 A", "B 계정 문서 읽기", 403, await get(A.idToken, `users/${B.localId}`));
  log("A19", "사용자 A", "초대 코드 생성", 403, await commit(A.idToken, `invites/FREE${rnd}`, { active: true, note: "" }));
  log("A20", "사용자 A", "새 페이지 추가 생성", 403, await commit(A.idToken, `pages/${HA}-2`, { owner: A.localId, active: true, ...page() }, { ts: ["updatedAt"] }));
  log("A21", "사용자 A", "다른 컬렉션(admins)에 쓰기", 403, await commit(A.idToken, `admins/${A.localId}`, { role: "operator" }));
  const opSign = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${K}`, { method: "POST", headers: H(),
    body: JSON.stringify({ email: "dbswlsdn95946818@gmail.com", password: crypto.randomUUID(), returnSecureToken: true }) })).json();
  log("A22", "외부인", "운영자 이메일로 비밀번호 계정 만들기", "거부", opSign.idToken ? "생성됨" : "거부");
  if (opSign.idToken) { log("A22b", "외부인", "그 계정으로 사용자 목록", 403, await get(opSign.idToken, "users"));
    await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${K}`, { method: "POST", headers: H(), body: JSON.stringify({ idToken: opSign.idToken }) }); }

  // ---- 공개/비공개 분리 ----
  log("B3", "사용자 B", "자기 페이지 비공개로 전환", 200, await commit(B.idToken, `pages/${HB}`, page({ published: false }), { mask: PM, ts: ["updatedAt"] }));
  log("V1", "방문자", "공개 페이지(A) 읽기", 200, await get(null, `pages/${HA}`));
  log("V2", "방문자", "공개 페이지 이미지(A) 읽기", 200, await get(null, `media/${HA}`));
  log("V3", "방문자", "비공개 페이지(B) 읽기", 403, await get(null, `pages/${HB}`));
  log("V4", "사용자 A", "비공개 페이지(B) 읽기", 403, await get(A.idToken, `pages/${HB}`));
  log("B4", "사용자 B", "자기 비공개 페이지 읽기", 200, await get(B.idToken, `pages/${HB}`));
  log("V5", "방문자", "A 계정 문서(이메일) 읽기", 403, await get(null, `users/${A.localId}`));

  // ---- 임시 저장본 · 버전 기록 · 템플릿/대표 방식 (규칙 v4) ----
  const content = { profile: { name: "Draft", bio: "secret draft" }, featured: { enabled: true, title: "d", subtitle: "", url: "", layout: "card" },
    links: [{ id: "l1", title: "hidden", url: "https://example.com/draft", enabled: true, order: 1 }], style: { ...style, template: "clean" }, media: { avatar: "", cover: "", bg: "" } };
  log("D1", "사용자 A", "자기 임시 저장본 만들기(사진 포함)", 200, await commit(A.idToken, `drafts/${HA}`, { page: content, media: { avatar: smallImg, cover: "", bg: "" } }, { ts: ["updatedAt"] }));
  log("D2", "사용자 A", "자기 임시 저장본 읽기", 200, await get(A.idToken, `drafts/${HA}`));
  log("D3", "방문자", "A 임시 저장본 읽기", 403, await get(null, `drafts/${HA}`));
  log("D4", "사용자 B", "A 임시 저장본 읽기", 403, await get(B.idToken, `drafts/${HA}`));
  log("D5", "사용자 B", "A 임시 저장본 덮어쓰기", 403, await commit(B.idToken, `drafts/${HA}`, { page: content }, { ts: ["updatedAt"] }));
  log("D6", "사용자 A", "임시본에 허용 밖 항목(published) 추가", 403, await commit(A.idToken, `drafts/${HA}`, { page: content, published: true }, { ts: ["updatedAt"] }));
  log("D7", "사용자 A", "임시본 사진 자리에 HTML 데이터", 403, await commit(A.idToken, `drafts/${HA}`, { page: content, media: { avatar: "data:text/html;base64,PHNjcmlwdD4=", cover: "", bg: "" } }, { ts: ["updatedAt"] }));
  log("D8", "미승인 C", "임시 저장본 만들기", 403, await commit(C.idToken, `drafts/${HC}`, { page: content }, { ts: ["updatedAt"] }));
  log("D9", "방문자", "임시 저장본 목록", 403, await get(null, "drafts"));
  log("D10", "사용자 A", "임시 저장본 목록(남의 것 포함)", 403, await get(A.idToken, "drafts"));
  log("H1", "사용자 A", "자기 버전 기록 저장(2개)", 200, await commit(A.idToken, `history/${HA}`, { versions: [{ page: content }, { page: content }] }, { ts: ["updatedAt"] }));
  log("H2", "방문자", "A 버전 기록 읽기", 403, await get(null, `history/${HA}`));
  log("H3", "사용자 B", "A 버전 기록 읽기", 403, await get(B.idToken, `history/${HA}`));
  log("H4", "사용자 A", "버전 기록 6개(한도 5개 초과)", 403, await commit(A.idToken, `history/${HA}`, { versions: Array(6).fill({ page: content }) }, { ts: ["updatedAt"] }));
  log("H5", "운영자", "임시 저장본·버전 목록(백업용)", "200/200", (await get(opTok, "drafts")) + "/" + (await get(opTok, "history")));
  log("T1", "사용자 A", "템플릿(clean)·대표 방식(card) 저장", 200, await commit(A.idToken, `pages/${HA}`, page({ featured: content.featured, style: content.style }), { mask: PM, ts: ["updatedAt"] }));
  log("T2", "사용자 A", "허용 밖 대표 방식(evil)", 403, await commit(A.idToken, `pages/${HA}`, page({ featured: { ...content.featured, layout: "evil" } }), { mask: PM, ts: ["updatedAt"] }));
  log("T3", "사용자 A", "허용 밖 템플릿", 403, await commit(A.idToken, `pages/${HA}`, page({ style: { ...style, template: "hack" } }), { mask: PM, ts: ["updatedAt"] }));
  // Publish 와 같은 일괄 쓰기 (공개 문서 + 이미지 + 버전 + 임시본 삭제 + 변경 표시)
  const batch = async (t, writes) => (await fetch(`${DOCS}:commit`, { method: "POST", headers: H(t), body: JSON.stringify({ writes }) })).status;
  const upd = (path, data, mask, ts = ["updatedAt"]) => ({ update: { name: `${ROOT}/${path}`, fields: fields(data) }, ...(mask ? { updateMask: { fieldPaths: mask } } : {}), updateTransforms: ts.map(f => ({ fieldPath: f, setToServerValue: "REQUEST_TIME" })) });
  log("P1", "사용자 A", "Publish 일괄 쓰기(5개 문서)", 200, await batch(A.idToken, [
    upd("meta/changes", {}, [], ["at"]),
    upd(`pages/${HA}`, page({ profile: { name: "Published", bio: "" } }), PM),
    upd(`media/${HA}`, { avatar: smallImg, cover: "", bg: "" }),
    upd(`history/${HA}`, { versions: [{ page: content }] }),
    { delete: `${ROOT}/drafts/${HA}` }]));
  log("P2", "사용자 A", "Publish 후 임시본은 지워짐", 404, await get(A.idToken, `drafts/${HA}`));
  log("P3", "방문자", "Publish 후 공개 페이지 읽기", 200, await get(null, `pages/${HA}`));
  await commit(A.idToken, `drafts/${HA}`, { page: content }, { ts: ["updatedAt"] });

  // ---- 운영자 : 이용 중지 ----
  await S.setStatus(A.localId, HA, "suspended");
  log("S1", "중지된 A", "자기 페이지 수정", 403, await commit(A.idToken, `pages/${HA}`, page(), { mask: PM, ts: ["updatedAt"] }));
  log("S2", "중지된 A", "자기 이미지 수정", 403, await commit(A.idToken, `media/${HA}`, { avatar: "", cover: "", bg: "" }, { ts: ["updatedAt"] }));
  log("S3", "중지된 A", "스스로 다시 승인", 403, await commit(A.idToken, `users/${A.localId}`, { status: "approved" }, { mask: ["status"] }));
  log("S4", "방문자", "중지된 A 페이지 읽기", 403, await get(null, `pages/${HA}`));
  log("S6", "중지된 A", "자기 임시 저장본 읽기", 403, await get(A.idToken, `drafts/${HA}`));
  await S.setStatus(A.localId, HA, "approved");
  log("S5", "다시 허용된 A", "자기 페이지 수정", 200, await commit(A.idToken, `pages/${HA}`, page(), { mask: PM, ts: ["updatedAt"] }));
  await S.revokeInvite(code);
  const D = await signUp(`airborn-livetest-d-${rnd}@example.com`);
  log("I1", "새 사용자 D", "회수된 초대 코드로 신청", 403, await commit(D.idToken, `users/${D.localId}`, pend(D), { ts: ["createdAt"] }));

  const old = await S.createInvite("expired " + rnd, -1);
  const E = await signUp(`airborn-livetest-e-${rnd}@example.com`);
  log("I2", "새 사용자 E", "기한 지난 초대 코드로 신청", 403, await commit(E.idToken, `users/${E.localId}`, { ...pend(E), inviteCode: old }, { ts: ["createdAt"] }));
  // ---- 정리 ----
  const clean = [];
  for (const [u, h] of [[A, HA], [B, HB]]) { try { await S.removeUser(u.localId, h); clean.push("ok"); } catch (e) { clean.push("fail " + e.code); } }
  clean.push(await del(opTok, `users/${C.localId}`), await del(opTok, `users/${D.localId}`), await del(opTok, `invites/${code}`), await del(opTok, `invites/${old}`), await del(opTok, `users/${E.localId}`));
  for (const u of [A, B, C, D, E]) clean.push((await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${K}`, { method: "POST", headers: H(), body: JSON.stringify({ idToken: u.idToken }) })).status);
  const left = await Promise.all([`drafts/${HA}`, `history/${HA}`, `pages/${HA}`, `pages/${HB}`, `media/${HA}`, `users/${A.localId}`, `users/${B.localId}`, `users/${C.localId}`, `users/${D.localId}`, `users/${E.localId}`, `invites/${code}`, `invites/${old}`].map(p => get(opTok, p)));
  window.__LIVE = { rnd, results: R, clean, leftover: left, pass: R.filter(r => r.ok).length, total: R.length };
  return window.__LIVE;
})();
