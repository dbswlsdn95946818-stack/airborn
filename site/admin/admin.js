/* AiRBorN operator console (v2). Operator rights are enforced by firestore.rules (verified-email allow-list), not by this page. */
const C = window.AB_CONFIG || {};
const AB = window.AiRBorN;
const $ = id => document.getElementById(id);
const app = $("app");
const BASE = C.base || "/airborn/";
const RESERVED = ["edit", "admin", "assets", "seed", "u", "api", "www", "airborn", "index", "404"];
const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/;
let S = null, user = null, tab = null, pages = {};
const I = window.ABi18n || { t: (k, v) => v ? k.replace(/\{(\w+)\}/g, (m, n) => v[n] != null ? String(v[n]) : m) : k, lang: () => "ko", toggle: () => document.createTextNode("") };
const T = I.t;
const VQ = new URL(import.meta.url).search;
const ACTIONS_URL = `https://github.com/${location.hostname.split(".")[0]}/${BASE.replace(/\//g, "")}/actions/workflows/pages.yml`;
const SYNC_NOTE = T("남은 이미지·공유 카드는 자동 반영 때 정리");

function el(tag, attrs, kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "on") for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k === "text") e.textContent = v;
    else if (v === true) e.setAttribute(k, "");
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const c of kids || []) if (c) e.append(c);
  return e;
}
function status(t, cls) { const s = $("status"); s.textContent = t || ""; s.className = "ed-status " + (cls || ""); }
const errText = e => e && (e.code || e.message) || T("오류");
async function mediaId(dataUrl) {
  if (!dataUrl) return "";
  const ext = dataUrl.startsWith("data:image/webp") ? "webp" : dataUrl.startsWith("data:image/png") ? "png" : "jpg";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dataUrl));
  return Array.from(new Uint8Array(h).slice(0, 6), b => b.toString(16).padStart(2, "0")).join("") + "." + ext;
}
// ---- 백업 암호화: AES-256-GCM, 키는 운영자 암호에서 PBKDF2-SHA256 60만 회로 만듦 (암호는 저장하지 않음) ----
let backupPass = "";
const ITER = 600000;  // OWASP 2023 권장 (PBKDF2-SHA256)
const toB64 = buf => { const u = new Uint8Array(buf); let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
async function backupKey(pass, salt, iter) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function encryptBackup(obj, pass) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await backupKey(pass, salt, ITER), new TextEncoder().encode(JSON.stringify(obj)));
  return { app: "airborn-backup", v: 1, cipher: "AES-256-GCM", kdf: "PBKDF2-SHA256", iter: ITER, salt: toB64(salt), iv: toB64(iv), exportedAt: obj.exportedAt, data: toB64(ct) };
}
export async function decryptBackup(file, pass) {
  if (!(file.iter >= 100000 && file.iter <= 5000000)) throw new Error(T("백업 파일 형식이 올바르지 않습니다"));
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(file.iv) }, await backupKey(pass, fromB64(file.salt), file.iter), fromB64(file.data));
    return JSON.parse(new TextDecoder().decode(pt));
  } catch (e) { throw new Error(T("백업 암호가 틀렸거나 파일이 손상됐습니다")); }
}
function ensurePass() {
  if (backupPass) return backupPass;
  const p = prompt(T("백업 암호를 정하세요 (8자 이상). 백업 파일은 이 암호로 잠깁니다. 잊으면 복구할 수 없습니다."));
  if (!p || p.length < 8) throw new Error(T("백업 암호(8자 이상)가 필요합니다 — 백업·복구 탭에서 정할 수 있습니다"));
  if (prompt(T("확인을 위해 같은 암호를 한 번 더 입력하세요")) !== p) throw new Error(T("두 암호가 다릅니다"));
  backupPass = p; return p;
}
function download(name, obj) {
  const a = el("a", { href: URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: "application/json" })), download: name });
  document.body.append(a); a.click(); a.remove();
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "");
async function backupNow(label) {
  const pass = ensurePass();
  const data = await S.exportAll();
  download(`airborn-backup-${stamp()}${label ? "-" + label : ""}-locked.json`, await encryptBackup(data, pass));
  return data;
}

async function render() {
  app.innerHTML = "";
  let users;
  try { users = await S.listUsers(); pages = Object.fromEntries((await S.listPages()).map(p => [p.id, p])); }
  catch (e) { app.append(el("section", { class: "ed-card ed-narrow" }, [el("h2", { text: T("운영자 권한이 없습니다") }), el("p", { class: "ed-muted", text: T("{email} 계정은 운영자 목록에 없습니다.", { email: user.email }) })])); return; }
  const by = s => users.filter(u => (u.status || "pending") === s);
  if (!tab) tab = by("pending").length ? "pending" : "overview";
  const tabs = [["overview", T("현황")], ["pending", T("대기 {n}", { n: by("pending").length })], ["approved", T("승인됨 {n}", { n: by("approved").length })], ["suspended", T("중지 {n}", { n: by("suspended").length })], ["invites", T("초대")], ["data", T("백업·복구")]];
  app.append(el("div", { class: "ed-row ad-tabs" }, tabs.map(([k, t]) =>
    el("button", { type: "button", class: "ed-ghost" + (tab === k ? " on" : ""), text: t, on: { click: () => { tab = k; render(); } } }))));
  if (tab === "overview") return renderOverview(users);
  if (tab === "invites") return renderInvites();
  if (tab === "data") return renderData(users);
  const list = by(tab);
  if (!list.length) app.append(el("p", { class: "ed-muted ed-center", text: T("해당하는 사용자가 없습니다.") }));
  list.forEach(u => app.append(userCard(u)));
}

let usedLabel = uid => uid;
const STATUS_KO = { pending: T("대기"), approved: T("승인됨"), suspended: T("중지") };
function when(ts) {
  const d = ts && (ts.toDate ? ts.toDate() : ts.seconds ? new Date(ts.seconds * 1000) : null);
  return d ? `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : "-";
}
async function syncCard() {
  const box = el("section", { class: "ed-card", id: "ad-sync" }, [el("h2", { text: T("자동 반영") }), el("p", { class: "ed-muted", text: T("확인 중…") })]);
  (async () => {
    const [build, changes, runs] = await Promise.all([
      fetch(BASE + "build.json?t=" + Date.now(), { cache: "no-store" }).then(r => r.ok ? r.json() : null).catch(() => null),
      S.getChanges().catch(() => null),
      fetch(`https://api.github.com/repos/${location.hostname.split(".")[0]}/${BASE.replace(/\//g, "")}/actions/runs?per_page=6`, { cache: "no-store" })
        .then(r => r.ok ? r.json() : null).catch(() => null)]);
    const fmt = ms => { if (!ms) return "-"; const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
    const changeMs = changes && changes.at ? (changes.at.toMillis ? changes.at.toMillis() : 0) : 0;
    const builtMs = build && build.builtAt ? Date.parse(build.builtAt) : 0;
    const seenMs = build ? build.changeAtMs || 0 : 0;
    const pendingMin = changeMs > seenMs + 1000 ? Math.max(0, Math.round((Date.now() - changeMs) / 60000)) : -1;
    const rows = (runs && runs.workflow_runs || []).slice(0, 5).map(r => {
      const ok = r.conclusion === "success", run = r.status !== "completed";
      const ev = { push: T("코드 변경"), schedule: T("예약"), workflow_dispatch: T("자동/수동 반영") }[r.event] || r.event;
      return el("div", { class: "ad-run" }, [el("span", { class: "ad-st " + (run ? "ad-st-pending" : ok ? "ad-st-approved" : "ad-st-suspended"), text: run ? T("진행 중") : ok ? T("성공") : T("실패") }),
        el("span", { text: fmt(Date.parse(r.created_at)) }), el("span", { class: "ed-muted", text: ev }),
        el("a", { href: r.html_url, target: "_blank", rel: "noopener", text: T("기록 ↗") })]);
    });
    const failed = (runs && runs.workflow_runs || []).slice(0, 3).some(r => r.status === "completed" && r.conclusion && r.conclusion !== "success" && r.conclusion !== "skipped" && r.conclusion !== "cancelled");
    box.innerHTML = "";
    box.append(...[el("h2", { text: T("자동 반영") }),
      el("p", { class: pendingMin >= 30 || failed ? "ed-err" : "ed-muted" + (pendingMin < 0 ? " ed-ok" : ""), id: "ad-sync-state",
        text: pendingMin < 0 ? T("반영 완료 · 마지막 반영 {t}", { t: fmt(builtMs) }) :
          pendingMin >= 30 ? T("미반영 변경 {n}분째 — 자동 반영이 멈췄을 수 있습니다 (감시기·토큰 확인, 급하면 아래 지금 반영)", { n: pendingMin }) :
          T("미반영 변경 있음 ({n}분 전 변경) · 보통 5~10분 안에 자동 반영 · 마지막 반영 {t}", { n: pendingMin, t: fmt(builtMs) }) }),
      failed ? el("p", { class: "ed-err", text: T("최근 빌드 실패가 있습니다. 직전 배포는 그대로 유지됩니다. 기록을 눌러 원인을 확인하세요.") }) : null,
      build && build.oversize && build.oversize.length ? el("p", { class: "ed-err", text: T("데이터가 비정상적으로 큰 페이지: ") + build.oversize.map(h => "@" + h).join(", ") + T(" — 확인 후 필요하면 이용 중지") }) : null,
      build && build.invalid ? el("p", { class: "ed-err", text: T("이미지로 열리지 않아 공개하지 않은 파일 {n}개", { n: build.invalid }) }) : null,
      rows.length ? el("div", { class: "ad-runs" }, rows) : el("p", { class: "ed-hint", text: T("빌드 기록을 불러오지 못했습니다 (GitHub 조회 한도 또는 연결 문제)") })].filter(Boolean));
  })();
  return box;
}
function renderOverview(users) {
  const pub = users.filter(u => pages[u.handle] && pages[u.handle].published && pages[u.handle].active !== false).length;
  const count = s => users.filter(u => (u.status || "pending") === s).length;
  app.append(el("p", { class: "ed-muted", text: T("전체 {total}명 · 대기 {p} · 승인됨 {a} (공개 {pub}) · 중지 {s}", { total: users.length, p: count("pending"), a: count("approved"), pub, s: count("suspended") }) }));
  const order = { pending: 0, approved: 1, suspended: 2 };
  const rows = users.slice().sort((a, b) => (order[a.status || "pending"] - order[b.status || "pending"]) || String(a.handle || "").localeCompare(String(b.handle || "")));
  const table = el("div", { class: "ad-table" }, [el("div", { class: "ad-tr ad-th" }, [T("이름 · 이메일"), T("상태"), T("주소"), T("공개"), T("마지막 수정"), ""].map(t => el("span", { text: t })))]);
  for (const u of rows) {
    const st = u.status || "pending", pg = pages[u.handle];
    const url = u.handle ? location.origin + BASE + u.handle + "/" : "";
    const copy = url ? el("button", { type: "button", class: "ed-ghost ad-mini", text: T("주소 복사"), on: { click: async e => {
      try { await navigator.clipboard.writeText(url); e.target.textContent = T("복사됨"); } catch (x) { prompt(T("주소"), url); } } } }) : el("span");
    table.append(el("div", { class: "ad-tr" + (st === "pending" ? " ad-hl" : "") }, [
      el("span", {}, [el("b", { text: u.name || T("(이름 없음)") }), el("small", { text: u.email || "" })]),
      el("span", { class: "ad-st ad-st-" + st, text: STATUS_KO[st] || st }),
      u.handle ? el("a", { href: url, target: "_blank", rel: "noopener", text: "@" + u.handle }) : el("span", { class: "ed-muted", text: st === "pending" ? T("희망: {h}", { h: u.requestedHandle || "-" }) : "-" }),
      el("span", { text: pg ? (pg.active === false ? T("내려감") : pg.published ? T("공개") : T("비공개")) : "-" }),
      el("span", { text: pg ? when(pg.updatedAt) : when(u.createdAt) }),
      copy]));
  }
  app.append(el("section", { class: "ed-card" }, [table]));
  syncCard().then(c => app.insertBefore(c, app.children[2] || null));
  app.append(el("section", { class: "ed-card" }, [el("h2", { text: T("지금 반영") }),
    el("p", { class: "ed-muted", text: T("페이지 내용(링크·글·공개 여부)은 저장 즉시 반영됩니다. 사진·공유 미리보기 카드는 변경을 감지하면 자동으로 다시 만듭니다(보통 5~10분). 자동 반영이 멈췄거나 바로 지워야 할 때만 아래에서 Run workflow 를 누르세요 (GitHub 로그인 필요, 1~2분).") }),
    el("a", { class: "ed-ghost ed-wide", href: ACTIONS_URL, target: "_blank", rel: "noopener", text: T("GitHub Actions 열기 ↗") })]));
}

function userCard(u) {
  const card = el("section", { class: "ed-card" }, [
    el("div", { class: "ed-row" }, [el("h2", { text: u.name || T("(이름 없음)") }),
      u.inviteCode ? el("span", { class: "ad-tag", text: T("초대") }) : null,
      el("span", { class: "ed-hint", text: u.email || "" })])]);
  const msg = el("p", { class: "ed-err" });
  const st = u.status || "pending";
  if (st === "pending") {
    const h = el("input", { type: "text", maxlength: "24", value: u.requestedHandle || "", autocapitalize: "none", spellcheck: "false" });
    card.append(el("label", { class: "ed-f" }, [T("승인할 주소"), h]),
      el("button", { type: "button", class: "ed-primary ed-wide", text: T("승인 → 페이지 생성"), on: { click: async () => {
        const v = h.value.trim().toLowerCase();
        if (!HANDLE_RE.test(v)) { msg.textContent = T("주소 형식 오류"); return; }
        if (RESERVED.includes(v)) { msg.textContent = T("시스템 예약 주소입니다 (다른 주소로)"); return; }
        if (await S.pageExists(v)) { msg.textContent = T("이미 쓰이는 주소입니다"); return; }
        try { await S.approve(u.id, v, u.name); status(T("@{h} 승인", { h: v }), "ok"); render(); } catch (e) { msg.textContent = T("실패: ") + errText(e); }
      } } }),
      el("button", { type: "button", class: "ed-ghost ed-wide ed-danger", text: T("거절 (중지 목록으로)"), on: { click: async () => { await S.setStatus(u.id, null, "suspended"); render(); } } }), msg);
    return card;
  }
  const pg = pages[u.handle];
  const url = location.origin + BASE + (u.handle || "") + "/";
  card.append(el("p", { class: "ed-muted ed-url", text: u.handle ? `${url} · ${pg ? (pg.published ? T("공개") : T("비공개")) : T("페이지 없음")}${pg && pg.active === false ? T(" · 중지됨") : ""}` : "-" }));
  const row = el("div", { class: "ed-row" });
  if (u.handle && pg) {
    row.append(el("a", { class: "ed-ghost", href: url, target: "_blank", rel: "noopener", text: T("페이지 ↗") }),
      el("a", { class: "ed-ghost", href: `../edit/?h=${u.handle}`, text: T("대리 편집") }),
      el("button", { type: "button", class: "ed-ghost", text: pg.published ? T("비공개로") : T("공개로"), on: { click: async () => { await S.setPublished(u.handle, !pg.published); if (pg.published) status(SYNC_NOTE, "ok"); render(); } } }));
  }
  if (st === "approved")
    row.append(el("button", { type: "button", class: "ed-ghost ed-danger", text: T("이용 중지"), on: { click: async () => {
      if (confirm(T("@{h} 를 중지할까요? 공개 페이지가 내려가고 편집이 막힙니다.", { h: u.handle }))) { await S.setStatus(u.id, u.handle, "suspended"); status(SYNC_NOTE, "ok"); render(); } } } }));
  else
    row.append(el("button", { type: "button", class: "ed-ghost", text: u.handle ? T("다시 허용") : T("대기로 되돌리기"), on: { click: async () => { await S.setStatus(u.id, u.handle, u.handle ? "approved" : "pending"); render(); } } }));
  row.append(el("button", { type: "button", class: "ed-ghost ed-danger", text: T("삭제"), on: { click: async () => {
    if (!confirm(T("{name} 계정 정보와 @{h} 페이지를 삭제합니다. 되돌리려면 백업 파일이 필요합니다. 먼저 백업을 내려받고 진행할까요?", { name: u.name, h: u.handle || "-" }))) return;
    try { await backupNow("before-delete"); await S.removeUser(u.id, u.handle); status(T("삭제됨 · 백업 저장 · ") + SYNC_NOTE, "ok"); render(); } catch (e) { msg.textContent = T("실패: ") + errText(e); }
  } } }));
  card.append(row, msg);
  return card;
}

async function renderInvites() {
  const note = el("input", { type: "text", maxlength: "60", placeholder: T("누구에게 (메모)") });
  const days = el("input", { type: "number", min: "1", max: "90", value: "14" });
  const out = el("div");
  app.append(el("section", { class: "ed-card" }, [
    el("h2", { text: T("동료 초대") }),
    el("p", { class: "ed-muted", text: T("초대 링크는 1회용 사전 승인입니다. 받은 사람이 구글로 로그인해 주소를 정하면 운영자 승인 없이 바로 페이지가 만들어집니다. 먼저 연 사람이 쓰게 되니 한 사람에게만 보내고, 사용 후 아래 목록에서 누가 썼는지 확인하세요.") }),
    el("div", { class: "ed-grid2" }, [el("label", { class: "ed-f" }, [T("메모"), note]), el("label", { class: "ed-f" }, [T("유효 기간(일)"), days])]),
    el("button", { type: "button", class: "ed-primary ed-wide", text: T("초대 링크 만들기"), on: { click: async () => {
      const code = await S.createInvite(note.value.trim(), Math.min(90, Math.max(1, Number(days.value) || 14)));
      const link = `${location.origin}${BASE}edit/?invite=${code}`;
      out.innerHTML = ""; out.append(el("p", { class: "ed-muted ed-url", text: link }),
        el("button", { type: "button", class: "ed-ghost ed-wide", text: T("링크 복사"), on: { click: () => navigator.clipboard?.writeText(link).then(() => status(T("초대 링크 복사됨"), "ok")) } }));
      setTimeout(render, 2500);
    } } }), out]));
  const list = await S.listInvites();
  const emails = Object.fromEntries((await S.listUsers()).map(u => [u.id, u.email + (u.handle ? " · @" + u.handle : "")]));
  usedLabel = uid => emails[uid] || T("삭제된 계정");
  list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0)).forEach(i => {
    const expired = i.expiresAt && i.expiresAt.toMillis() < Date.now();
    app.append(el("section", { class: "ed-card" }, [el("div", { class: "ed-row" }, [
      el("h2", { text: i.note || i.id }),
      el("span", { class: "ed-hint", text: i.usedBy ? T("사용됨 · ") + usedLabel(i.usedBy) : !i.active ? T("취소됨") : expired ? T("만료") : T("유효 · {d}까지 · 1회용", { d: i.expiresAt.toDate().toLocaleDateString(I.lang() === "ko" ? "ko-KR" : "en-US") }) }),
      i.active && !expired ? el("button", { type: "button", class: "ed-ghost ed-danger", text: T("취소"), on: { click: async () => { await S.revokeInvite(i.id); render(); } } }) : null
    ])]));
  });
}

function renderData(users) {
  const msg = el("p", { class: "ed-muted" });
  const file = el("input", { type: "file", accept: "application/json,.json", class: "ed-sr" });
  file.addEventListener("change", async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    try {
      let data = JSON.parse(await f.text());
      if (data && data.app === "airborn-backup") {
        let pass = backupPass;
        if (!pass) pass = prompt(T("이 백업 파일의 암호를 입력하세요")) || "";
        data = await decryptBackup(data, pass);
        backupPass = backupPass || pass;
      }
      const n = ["users", "pages", "media", "invites"].reduce((a, c) => a + (data[c] || []).length, 0);
      if (!confirm(T("{file} ({at}) 에서 문서 {n}개를 복구합니다. 같은 ID의 현재 데이터는 덮어씁니다. 복구 직전 현재 상태를 백업 파일로 먼저 내려받습니다. 계속할까요?", { file: f.name, at: data.exportedAt || "?", n }))) return;
      await backupNow("before-restore");
      const done = await S.restoreAll(data);
      msg.textContent = T("복구 완료 — 문서 {n}개", { n: done }); msg.className = "ed-muted ed-ok";
    } catch (e) { msg.textContent = T("복구 실패: ") + errText(e); msg.className = "ed-err"; }
  });
  const legacy = Object.values(pages).filter(p => (p.profile && p.profile.avatar) || (p.featured && p.featured.image) || typeof (p.style || {}).bg !== "string");
  app.append(
    passCard(),
    el("section", { class: "ed-card" }, [el("h2", { text: T("백업") }),
      el("p", { class: "ed-muted", text: T("사용자 {u}명 · 페이지 {p}개 · 이메일·사진·초대 코드를 포함한 전체를 백업 암호로 잠근 파일 하나로 내려받습니다. 계정 삭제·복구·변환 직전에도 자동으로 같은 방식으로 받습니다.", { u: users.length, p: Object.keys(pages).length }) }),
      el("button", { type: "button", class: "ed-primary ed-wide", text: T("지금 백업 내려받기"), on: { click: async () => { try { await backupNow(); msg.textContent = T("백업 파일 저장됨"); msg.className = "ed-muted ed-ok"; } catch (e) { msg.textContent = T("실패: ") + errText(e); msg.className = "ed-err"; } } } })]),
    el("section", { class: "ed-card" }, [el("h2", { text: T("복구") }),
      el("p", { class: "ed-muted", text: T("백업 파일을 고르면 그 시점의 데이터로 되돌립니다. 백업 이후에 새로 생긴 문서는 지우지 않습니다.") }),
      el("button", { type: "button", class: "ed-ghost ed-wide", text: T("백업 파일로 복구"), on: { click: () => file.click() } }), file]),
    el("section", { class: "ed-card" }, [el("h2", { text: T("데이터 구조 v2 변환") }),
      el("p", { class: "ed-muted", text: legacy.length ? T("이미지를 페이지 안에 저장한 예전 형식 {n}개 ({list}). 변환하면 이미지가 따로 저장돼 무료 전송량을 아낍니다. 변환 전 자동 백업합니다.", { n: legacy.length, list: legacy.map(p => "@" + p.id).join(", ") }) : T("모든 페이지가 최신 형식입니다.") }),
      legacy.length ? el("button", { type: "button", class: "ed-ghost ed-wide", text: T("v2 로 변환"), on: { click: async () => {
        try {
          await backupNow("before-v2");
          for (const p of legacy) {
            const images = { avatar: AB.safeImg(p.profile?.avatar || ""), cover: AB.safeImg(p.featured?.image || ""), bg: "" };
            const ids = { avatar: await mediaId(images.avatar), cover: await mediaId(images.cover), bg: "" };
            await S.migrateToV2(p.id, ids, images, AB.normStyle(p.style));
          }
          msg.textContent = T("변환 완료 — {n}개", { n: legacy.length }); msg.className = "ed-muted ed-ok"; setTimeout(render, 800);
        } catch (e) { msg.textContent = T("변환 실패: ") + errText(e); msg.className = "ed-err"; }
      } } }) : null]),
    importCard(), msg);
}

function passCard() {
  const a = el("input", { type: "password", autocomplete: "new-password", placeholder: T("8자 이상"), "aria-label": T("백업 암호") });
  const b = el("input", { type: "password", autocomplete: "new-password", placeholder: T("한 번 더"), "aria-label": T("백업 암호 확인") });
  const m = el("p", { class: backupPass ? "ed-muted ed-ok" : "ed-muted", text: backupPass ? T("이번 접속 동안 백업 암호 사용 중") : T("아직 정하지 않음 (백업할 때 물어봅니다)") });
  return el("section", { class: "ed-card", id: "ad-pass" }, [el("h2", { text: T("백업 암호") }),
    el("p", { class: "ed-muted", text: T("백업 파일 안의 이메일·사진·초대 코드를 이 암호로 잠급니다 (AES-256). 암호는 어디에도 저장되지 않습니다. 잊으면 그 백업은 복구할 수 없으니 따로 적어 두세요.") }),
    el("div", { class: "ed-grid2" }, [el("label", { class: "ed-f" }, [T("백업 암호"), a]), el("label", { class: "ed-f" }, [T("확인"), b])]),
    el("button", { type: "button", class: "ed-ghost ed-wide", text: T("이 암호로 설정"), on: { click: () => {
      if (a.value.length < 8) { m.textContent = T("8자 이상으로 정하세요"); m.className = "ed-err"; return; }
      if (a.value !== b.value) { m.textContent = T("두 암호가 다릅니다"); m.className = "ed-err"; return; }
      backupPass = a.value; a.value = b.value = ""; m.textContent = T("설정됨 · 이번 접속 동안 사용"); m.className = "ed-muted ed-ok";
    } } }), m]);
}

function importCard() {
  const msg = el("p", { class: "ed-muted" });
  if (pages.silvrki) return el("section", { class: "ed-card" }, [el("h2", { text: "SILVER LAKE" }), el("p", { class: "ed-muted", text: T("@silvrki 이전 완료. 기존 SILVER LAKE 주소는 그대로 유지됩니다.") })]);
  return el("section", { class: "ed-card" }, [
    el("h2", { text: T("SILVER LAKE 가져오기") }),
    el("p", { class: "ed-muted", text: T("기존 SILVER LAKE 링크 페이지를 내 계정 소유의 @silvrki 페이지로 만듭니다.") }),
    el("button", { type: "button", class: "ed-ghost ed-wide", text: T("@silvrki 만들기"), on: { click: async () => {
      try {
        const seed = await fetch("../seed/silvrki.json", { cache: "no-store" }).then(r => r.json());
        const images = { avatar: seed.profile.avatar || "", cover: seed.featured.image || "", bg: "" };
        const ids = { avatar: await mediaId(images.avatar), cover: await mediaId(images.cover), bg: "" };
        const { avatar, ...profile } = seed.profile; const { image, ...featured } = seed.featured;
        await S.ensureOperatorUser(user);
        await S.approve(user.uid, "silvrki", profile.name, { published: true, profile, featured, links: seed.links, style: AB.normStyle(seed.style), media: ids }, images);
        msg.textContent = T("완료"); msg.className = "ed-muted ed-ok"; setTimeout(render, 800);
      } catch (e) { msg.textContent = T("실패: ") + errText(e); msg.className = "ed-err"; }
    } } }), msg
  ]);
}

(async () => {
  $("ed-top-lang")?.append(I.toggle("ed-ghost ed-lang"));
  if (!C.firebase?.projectId) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: T("아직 설정되지 않았습니다 (Firebase 연결 전)") })); return; }
  try { S = await import(new URL("../store.js" + VQ, import.meta.url).href); }
  catch (e) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: T("모듈을 불러오지 못했습니다: ") + e.message })); return; }
  $("btn-out").addEventListener("click", () => S.signOut());
  S.onAuth(u => {
    user = u; $("btn-out").hidden = !u;
    if (!u) {
      app.innerHTML = "";
      app.append(el("section", { class: "ed-card ed-narrow" }, [el("h2", { text: T("운영자 로그인") }),
        el("button", { type: "button", class: "ed-primary ed-wide", text: T("Google로 로그인"), on: { click: () => S.signIn() } })]));
      return;
    }
    render();
  });
})();
