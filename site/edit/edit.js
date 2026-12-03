/* AiRBorN editor (v2) — users edit CONTENT and STYLE VALUES. Brand and template structure are not exposed. */
const C = window.AB_CONFIG || {};
const AB = window.AiRBorN;
const $ = id => document.getElementById(id);
const app = $("app");
const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const BASE = C.base || "/airborn/";
const Q = new URLSearchParams(location.search);
let S = null;
// i18n.js 가 없는 옛 HTML(배포 직후 캐시)과 섞여도 멈추지 않도록 대체 구현
const I = window.ABi18n || { t: (k, v) => v ? k.replace(/\{(\w+)\}/g, (m, n) => v[n] != null ? String(v[n]) : m) : k, lang: () => "ko", toggle: () => document.createTextNode("") };
const T = I.t;
const VQ = new URL(import.meta.url).search;  // 배포 버전(?v=)을 store.js 에도 붙여 옛 캐시와 섞이지 않게
let lastPublished = false;
let user = null, me = null, handle = "", page = null, media = null, mediaDirty = false, saved = "", ready = false, view = "edit", opMode = false;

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
const isHttps = u => !!AB.safeUrl(u);
const clone = o => JSON.parse(JSON.stringify(o));
const uid = () => Math.random().toString(36).slice(2, 10);
const RESERVED = ["edit", "admin", "assets", "seed", "u", "api", "www", "airborn", "index", "404"];
const snapshot = () => JSON.stringify([page, mediaDirty]);

// ---------- 이미지: 브라우저에서 줄이고 압축 ----------
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); res(img); };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error(T("이미지를 읽을 수 없음"))); };
    img.src = url;
  });
}
async function compress(file, { w, h, square, maxBytes }) {
  if (!/^image\//.test(file.type)) throw new Error(T("이미지 파일만 가능"));
  const img = await loadImage(file);
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
  if (square) { const m = Math.min(sw, sh); sx = (sw - m) / 2; sy = (sh - m) / 2; sw = sh = m; }
  const scale = Math.min(1, w / sw, h / sh);
  const c = document.createElement("canvas");
  c.width = Math.round(sw * scale); c.height = Math.round(sh * scale);
  c.getContext("2d").drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
  for (const q of [0.82, 0.72, 0.6, 0.5, 0.4]) {
    let du = c.toDataURL("image/webp", q);
    if (!du.startsWith("data:image/webp")) du = c.toDataURL("image/jpeg", q);
    if (du.length <= maxBytes) return du;
  }
  throw new Error(T("이미지가 너무 큽니다. 더 작은 사진을 써 주세요"));
}
async function mediaId(dataUrl) {
  if (!dataUrl) return "";
  const ext = dataUrl.startsWith("data:image/webp") ? "webp" : dataUrl.startsWith("data:image/png") ? "png" : "jpg";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dataUrl));
  return Array.from(new Uint8Array(h).slice(0, 6), b => b.toString(16).padStart(2, "0")).join("") + "." + ext;
}

// ---------- 미리보기 ----------
let frame = null;
const frames = new Set();  // 옆 미리보기 + 크게 보기(데스크톱·전체) 창
function push() {
  for (const f of frames) if (f.isConnected && f.dataset.ready === "1") f.contentWindow.postMessage({ type: "ab-preview", page: clone(page), media: clone(media), work: f.dataset.work === "1" }, location.origin);
}
window.addEventListener("message", e => {
  if (e.origin !== location.origin || e.data?.type !== "ab-ready") return;
  for (const f of frames) if (f.contentWindow === e.source) { f.dataset.ready = "1"; ready = true; push(); }
});
let pubPage = null, pubMedia = null, pubPublished = false, hasDraft = false;
function state() {  // dirty | draft | live | hidden
  if (snapshot() !== saved) return "dirty";
  if (hasDraft) return "draft";
  return pubPublished ? "live" : "hidden";
}
const STATE_TEXT = () => ({ dirty: T("저장 안 된 변경"), draft: T("임시 저장됨 · 아직 공개 안 됨"), live: T("공개 중"), hidden: T("아직 공개 안 됨") });
function changed() {
  const st = state();
  $("btn-draft") && ($("btn-draft").disabled = st !== "dirty");
  $("btn-publish") && ($("btn-publish").disabled = st === "live");
  $("btn-discard") && ($("btn-discard").hidden = !(st === "dirty" || st === "draft") || !pubPage);
  $("ed-state") && ($("ed-state").textContent = STATE_TEXT()[st], $("ed-state").dataset.state = st);
  status(STATE_TEXT()[st], st === "live" ? "ok" : st === "dirty" ? "dirty" : "");
  push();
}

// ---------- 화면 ----------
// 카카오톡·인스타그램·틱톡 등 앱 안 브라우저: 구글이 보안 정책상 로그인을 막음(403 disallowed_useragent).
// → Firebase 를 불러오기 전에 먼저 판별해 바깥 브라우저 안내를 바로 보여 줌 (앱 안에서 SDK 초기화가 멈춰도 화면이 남도록)
export function inAppBrowser(ua) {
  ua = ua || navigator.userAgent || "";
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/ Line\//.test(ua)) return "line";
  if (/Instagram|FBAN|FBAV|FB_IAB|NAVER\(inapp|DaumApps|everytimeApp|Whale\/.*inapp|; wv\)|TikTok|musical_ly|Bytedance|BytedanceWebview|trill/i.test(ua)) return "other";
  return "";
}
function externalUrl() {  // 초대 코드 등 주소의 모든 정보를 그대로 넘김 (# 조각은 버림)
  const u = new URL(location.href); u.searchParams.delete("openExternalBrowser"); u.hash = ""; return u.toString();
}
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
function openExternal(kind, fallback) {
  const url = externalUrl(), ua = navigator.userAgent;
  if (kind === "kakao") location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(url);
  else if (kind === "line") { const u = new URL(url); u.searchParams.set("openExternalBrowser", "1"); location.href = u.toString(); }
  else if (/Android/i.test(ua)) location.href = "intent://" + url.replace(/^https?:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;end";
  else if (isIOS()) location.href = "x-safari-" + url;  // iOS 17+ 에서 Safari 로 열림
  // 이동이 안 되면(구형 iOS·알 수 없는 앱) 잠시 뒤 링크 복사로 대신함
  if (fallback) setTimeout(() => { if (document.visibilityState === "visible") fallback(); }, 1500);
}
function screenInApp(kind) {
  app.innerHTML = "";
  const url = externalUrl(), msg = el("p", { class: "ed-muted ed-ok", id: "ed-inapp-msg" });
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); msg.textContent = T("링크를 복사했습니다. Safari나 Chrome 주소창에 붙여넣으세요."); }
    catch (e) { prompt(T("이 링크를 복사해 Safari나 Chrome에 붙여넣으세요"), url); }
  };
  app.append(el("section", { class: "ed-card ed-narrow", id: "ed-inapp", "data-kind": kind }, [
    el("h2", { text: T("브라우저에서 열어 주세요") }),
    el("p", { class: "ed-muted", text: T("카카오톡·인스타그램·틱톡 같은 앱 안의 화면에서는 Google이 보안 정책상 로그인을 허용하지 않습니다. Safari(아이폰)나 Chrome(안드로이드·PC)에서 이어서 진행하세요. 초대 정보는 주소에 담겨 있어 그대로 이어집니다.") }),
    el("button", { type: "button", class: "ed-primary ed-wide", id: "btn-ext", text: T("브라우저로 열기"), on: { click: () => openExternal(kind, copy) } }),
    el("button", { type: "button", class: "ed-ghost ed-wide", id: "btn-copy", text: T("링크 복사"), on: { click: copy } }),
    el("p", { class: "ed-url ed-muted", text: url }),
    el("p", { class: "ed-hint", text: T("자동으로 열리지 않으면 '링크 복사'를 누른 뒤 Safari나 Chrome에 붙여넣으세요.") }),
    el("p", { class: "ed-hint", text: T("아이폰: 화면의 ··· 또는 공유 버튼 → 'Safari로 열기'") }),
    el("p", { class: "ed-hint", text: T("안드로이드: 오른쪽 위 ⋮ → '다른 브라우저로 열기'") }), msg]));
  // 카카오톡·라인은 세션당 한 번 자동으로 바깥 브라우저 열기 시도 (실패해도 이 화면이 남음)
  let tried = false; try { tried = sessionStorage.getItem("ab-ext") === "1"; sessionStorage.setItem("ab-ext", "1"); } catch (e) {}
  if (!tried && (kind === "kakao" || (kind === "line" && !/openExternalBrowser=1/.test(location.search)))) openExternal(kind);
}
function loginError(e) {
  const c = (e && e.code) || "";
  if (c === "auth/popup-blocked") return T("로그인 창이 차단됐습니다. 버튼을 다시 누르거나 이 사이트의 팝업을 허용해 주세요.");
  if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request" || c === "auth/user-cancelled") return T("로그인 창이 닫혔습니다. 다시 시도해 주세요.");
  if (c === "auth/network-request-failed") return T("인터넷 연결을 확인한 뒤 다시 시도해 주세요.");
  if (c === "auth/operation-not-supported-in-this-environment" || c === "auth/web-storage-unsupported" || c === "auth/disallowed-useragent") return T("이 화면에서는 로그인할 수 없습니다. Safari나 Chrome에서 열어 주세요.");
  return T("로그인하지 못했습니다 ({code}). 다시 시도해 주세요.", { code: c || (e && e.message) || "?" });
}
function screenLogin(err) {
  app.innerHTML = "";
  const inv = Q.get("invite");
  const btn = el("button", { type: "button", class: "ed-primary ed-wide", id: "btn-login", text: T("Google로 로그인"), on: { click: () => {
    btn.disabled = true;  // 팝업은 클릭 안에서 바로 열어야 차단되지 않음 (await 없이 호출)
    S.signIn().catch(e => screenLogin(loginError(e))).finally(() => { btn.disabled = false; });
  } } });
  app.append(el("section", { class: "ed-card ed-narrow" }, [
    el("h2", { text: inv ? T("AiRBorN 초대") : T("AiRBorN 링크 페이지") }),
    el("p", { class: "ed-muted", text: T("구글 계정으로 로그인하면 내 페이지를 만들고 휴대폰·PC에서 바로 수정할 수 있습니다.") }),
    btn,
    err ? el("p", { class: "ed-err", id: "ed-login-err", role: "alert", text: err }) : null
  ]));
}

/** 초대 상태: valid | used | expired | revoked | missing | none */
export function inviteState(inv, code, now) {
  if (!code) return "none";
  if (!inv) return "missing";
  if (inv.usedBy) return "used";
  const exp = inv.expiresAt && inv.expiresAt.toMillis ? inv.expiresAt.toMillis() : 0;
  if (exp && exp <= (now || Date.now())) return "expired";
  if (!inv.active) return "revoked";
  return "valid";
}
const INVITE_MSG = () => ({ used: T("이 초대 링크는 이미 사용됐습니다."), revoked: T("이 초대 링크는 더 이상 사용할 수 없습니다."), expired: T("이 초대 링크는 만료됐습니다."), missing: T("초대 링크를 확인할 수 없습니다. 주소가 잘리지 않았는지 확인해 주세요."), error: T("초대 링크를 확인하지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.") });

async function screenRequest() {
  app.innerHTML = "";
  const inv = (Q.get("invite") || "").toLowerCase();
  let state = inv ? "missing" : "none";
  if (/^[a-z0-9]{6,24}$/.test(inv)) { try { state = inviteState(await S.getInvite(inv), inv); } catch (e) { state = /permission/.test(e.code || "") ? "missing" : "error"; } }
  const inviteCode = state === "valid" ? inv : "";
  const name = el("input", { type: "text", maxlength: "40", value: user.name || "", autocomplete: "nickname" });
  const h = el("input", { type: "text", maxlength: "24", placeholder: T("예: silvrki"), autocapitalize: "none", spellcheck: "false" });
  const msg = el("p", { class: "ed-err", id: "ed-req-err", role: "alert" });
  const url = el("p", { class: "ed-muted" });
  h.addEventListener("input", () => { h.value = h.value.toLowerCase(); url.textContent = location.origin + BASE + (h.value || "name") + "/"; });
  h.dispatchEvent(new Event("input"));
  const go = el("button", { type: "button", class: "ed-primary ed-wide", id: "btn-request", text: inviteCode ? T("페이지 만들기") : T("신청하기"), on: { click: async () => {
    msg.textContent = "";
    if (!HANDLE_RE.test(h.value)) { msg.textContent = T("주소는 영문 소문자·숫자·- 로 1~24자, 처음과 끝은 -가 아니어야 합니다"); return; }
    if (RESERVED.includes(h.value)) { msg.textContent = T("이 주소는 시스템에서 쓰고 있어 고를 수 없습니다"); return; }
    if (!name.value.trim()) { msg.textContent = T("표시 이름을 입력하세요"); return; }
    go.disabled = true;
    try {
      // 초대는 이 한 번의 일괄 저장(계정+페이지+초대 사용)이 성공할 때만 '사용됨'이 됨 — 실패하면 아무것도 바뀌지 않음
      if (inviteCode) await S.joinWithInvite(user.uid, user.email, name.value.trim(), h.value, inviteCode);
      else await S.requestAccess(user.uid, user.email, name.value.trim(), h.value);
      boot();
    } catch (x) {
      // 저장은 됐는데 응답만 끊긴 경우: 계정이 이미 있으면 그대로 진행
      try { if (await S.getUser(user.uid)) return boot(); } catch (e) {}
      go.disabled = false;
      const code = x.code || x.message;
      if (inviteCode && /permission/.test(code)) {
        let st = "valid"; try { st = inviteState(await S.getInvite(inviteCode), inviteCode); } catch (e) {}
        msg.textContent = st === "valid" ? T("페이지를 만들지 못했습니다. 이 주소는 이미 쓰고 있습니다. 다른 주소로 다시 시도하세요.")
          : T("페이지를 만들지 못했습니다. 초대 링크가 방금 사용됐거나 만료됐습니다.");
      } else msg.textContent = inviteCode ? T("페이지를 만들지 못했습니다. 잠시 후 다시 시도하세요 ({code}).", { code }) : T("신청하지 못했습니다. 잠시 후 다시 시도하세요 ({code}).", { code });
    }
  } } });
  app.append(el("section", { class: "ed-card ed-narrow" }, [
    el("h2", { text: inviteCode ? T("내 페이지 만들기") : T("페이지 신청") }),
    INVITE_MSG()[state] ? el("p", { class: "ed-err", id: "ed-bad-invite", "data-state": state, text: INVITE_MSG()[state] + " " + T("아래로 신청하면 운영자 승인 후 페이지가 만들어집니다. 새 초대 링크가 필요하면 운영자에게 요청하세요.") }) : null,
    el("p", { class: "ed-muted", text: inviteCode ? T("초대 링크가 확인됐습니다. 이름과 주소를 정하면 바로 내 페이지가 만들어집니다. (이 초대 링크는 한 번만 쓸 수 있습니다)") : T("운영자가 승인하면 페이지가 만들어집니다.") }),
    el("label", { class: "ed-f" }, [T("표시 이름"), name]),
    el("label", { class: "ed-f" }, [T("원하는 주소 (영문 소문자·숫자·-)"), h]), url,
    go, msg,
    el("p", { class: "ed-hint", text: T("로그인한 계정: {email}", { email: user.email || "" }) })
  ]));
}

function screenNoPage() {  // 승인됐는데 페이지 문서가 없음(운영자 수동 삭제 등): 감시 없이 안내만 — 반복 읽기 방지
  app.innerHTML = "";
  app.append(el("section", { class: "ed-card ed-narrow", id: "ed-pending", "data-state": "nopage" }, [
    el("h2", { text: T("페이지를 찾을 수 없습니다") }),
    el("p", { class: "ed-muted", text: T("계정은 승인됐지만 페이지가 없습니다. 운영자에게 문의하세요.") }),
    el("button", { type: "button", class: "ed-ghost ed-wide", text: T("새로고침"), on: { click: boot } })]));
}
let unwatch = null;
function screenPending() {
  app.innerHTML = "";
  const suspended = me.status === "suspended";
  app.append(el("section", { class: "ed-card ed-narrow", id: "ed-pending", "data-state": suspended ? "suspended" : "pending" }, [
    el("h2", { text: suspended ? T("이용이 제한된 계정입니다") : T("승인 대기 중") }),
    el("p", { class: "ed-muted", text: suspended ? T("페이지가 비공개 처리됐고 편집할 수 없습니다. 운영자에게 문의하세요.")
      : T("신청한 주소: {h}", { h: me.requestedHandle || "-" }) + " · " + T("운영자가 승인하면 이 화면이 자동으로 편집 화면으로 바뀝니다. 창을 닫았다가 나중에 같은 계정으로 다시 로그인해도 됩니다.") }),
    el("button", { type: "button", class: "ed-ghost ed-wide", text: T("새로고침"), on: { click: boot } }),
    el("p", { class: "ed-hint", text: T("로그인한 계정: {email}", { email: user.email || "" }) })
  ]));
  // 승인되면 자동으로 편집 화면으로 (문서가 바뀔 때만 읽기 1회 — 무료 한도 영향 없음)
  if (unwatch) unwatch();
  if (S.watchUser) unwatch = S.watchUser(user.uid, u => {
    // me.status 는 서버의 대기·중지 상태 → 승인으로 바뀐 경우에만 다시 불러옴 (onSnapshot 첫 알림이 같은 상태면 무시)
    if (u && u.status === "approved" && u.handle && me.status !== "approved") {
      unwatch && unwatch(); unwatch = null;
      const n = el("p", { class: "ed-muted ed-ok", id: "ed-approved", text: T("승인됐습니다! 이제 페이지를 꾸밀 수 있습니다.") });
      app.querySelector("#ed-pending")?.append(n);
      setTimeout(boot, 900);
    } else if (u && u.status !== me.status) { me = u; screenPending(); }
  });
}

function field(label, input, hint) { return el("label", { class: "ed-f" }, [label, input, hint ? el("span", { class: "ed-hint", text: hint }) : null]); }
function textIn(obj, key, max, opts = {}) {
  const i = el(opts.area ? "textarea" : "input", { type: opts.area ? null : (opts.type || "text"), maxlength: String(max), placeholder: opts.ph || "", rows: opts.area ? "3" : null, spellcheck: opts.type === "url" ? "false" : null, autocapitalize: opts.type === "url" ? "none" : null });
  i.value = obj[key] || "";
  i.addEventListener("input", () => { obj[key] = i.value; if (opts.onInput) opts.onInput(i.value); changed(); });
  return i;
}
function urlIn(obj, key, ph) {
  const warn = el("span", { class: "ed-hint" });
  const check = v => { warn.className = "ed-hint" + (v && !isHttps(v) ? " ed-err" : ""); warn.textContent = v && !isHttps(v) ? T("https:// 로 시작하는 주소만 표시됩니다") : ""; };
  const i = textIn(obj, key, 500, { type: "url", ph: ph || "https://", onInput: check });
  check(obj[key]);
  return [i, warn];
}
function imagePicker(kind, opts) {
  const img = el("img", { class: "ed-thumb" + (opts.square ? " sq" : ""), alt: "" });
  const file = el("input", { type: "file", accept: "image/*", class: "ed-sr" });
  const msg = el("span", { class: "ed-hint" });
  const show = () => { img.src = AB.safeImg(media[kind]) || "../assets/default-avatar.svg"; img.style.opacity = media[kind] ? 1 : .35; };
  const setImg = async v => { media[kind] = v; page.media[kind] = await mediaId(v); mediaDirty = true; show(); changed(); };
  file.addEventListener("change", async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    msg.className = "ed-hint"; msg.textContent = T("압축 중…");
    try { await setImg(await compress(f, opts)); msg.textContent = `${Math.round(media[kind].length / 1024)}KB`; }
    catch (e) { msg.textContent = e.message; msg.className = "ed-hint ed-err"; }
  });
  show();
  return el("div", { class: "ed-img" }, [img, el("div", { class: "ed-img-actions" }, [
    el("button", { type: "button", class: "ed-ghost", text: T("사진 선택"), on: { click: () => file.click() } }),
    el("button", { type: "button", class: "ed-ghost ed-danger", text: T("삭제"), on: { click: () => { msg.textContent = ""; setImg(""); } } }),
    msg, file])]);
}

function linkRow(l, i, list) {
  const on = el("input", { type: "checkbox" }); on.checked = l.enabled !== false;
  on.addEventListener("change", () => { l.enabled = on.checked; changed(); });
  const move = d => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; list.forEach((x, k) => x.order = k + 1); renderEditor(); };
  const [u, warn] = urlIn(l, "url");
  return el("div", { class: "ed-link" + (l.enabled === false ? " off" : "") }, [
    el("div", { class: "ed-link-head" }, [
      el("span", { class: "ed-num", text: String(i + 1) }),
      el("label", { class: "ed-toggle" }, [on, T("공개")]),
      el("button", { type: "button", class: "ed-icon ed-star" + (l.highlight ? " on" : ""), "aria-pressed": String(!!l.highlight), title: T("강조"), "aria-label": T("강조"), text: l.highlight ? "★" : "☆",
        on: { click: () => { l.highlight = !l.highlight; if (!l.highlight) delete l.highlight; renderEditor(); } } }),
      el("button", { type: "button", class: "ed-icon", "aria-label": T("위로"), text: "↑", on: { click: () => move(-1) } }),
      el("button", { type: "button", class: "ed-icon", "aria-label": T("아래로"), text: "↓", on: { click: () => move(1) } }),
      el("button", { type: "button", class: "ed-icon ed-danger", "aria-label": T("삭제"), text: "✕", on: { click: () => {
        if (confirm(T("'{title}' 를 삭제할까요?", { title: l.title || T("링크") }))) { list.splice(i, 1); list.forEach((x, k) => x.order = k + 1); renderEditor(); }
      } } })
    ]),
    field(T("제목"), textIn(l, "title", 60, { ph: T("예: Instagram") })),
    field("URL", u), warn
  ]);
}

function colorField(key, label) {
  const st = page.style;
  const hex = el("input", { type: "text", value: st[key], maxlength: "7", spellcheck: "false", autocapitalize: "none", "aria-label": label + T(" 코드") });
  const pick = el("input", { type: "color", value: st[key], "aria-label": label });
  const set = (v, from) => { if (!HEX.test(v)) { hex.classList.add("bad"); return; } hex.classList.remove("bad"); st[key] = v.toLowerCase(); if (from !== pick) pick.value = st[key]; if (from !== hex) hex.value = st[key]; changed(); };
  hex.addEventListener("input", () => set(hex.value.trim(), hex));
  pick.addEventListener("input", () => set(pick.value, pick));
  return el("label", { class: "ed-f ed-color" }, [label, el("div", { class: "ed-color-row" }, [pick, hex])]);
}
function choice(key, options, label) {
  return el("div", { class: "ed-f" }, [label, el("div", { class: "ed-seg", role: "radiogroup" }, options.map(([v, t]) =>
    el("button", { type: "button", role: "radio", "aria-checked": String(page.style[key] === v), class: page.style[key] === v ? "on" : "", text: t,
      on: { click: () => { page.style[key] = v; renderEditor(); } } })))]);
}

function templateCard() {
  const st = page.style;
  const tpl = el("div", { class: "ed-tpls", role: "radiogroup", "aria-label": T("템플릿") }, Object.entries(AB.TEMPLATES).map(([k, t]) => {
    const on = (st.template || "minimal") === k;
    const b = el("button", { type: "button", role: "radio", "aria-checked": String(on), class: "ed-tpl" + (on ? " on" : ""), "data-tpl": k, on: { click: () => {
      const same = ["bg", "bg2", "text", "accent", "button", "shape", "glow"].every(x => st[x] === t.style[x]);
      if (!same && !confirm(T("템플릿을 고르면 지금 색·버튼 모양이 템플릿 값으로 바뀝니다. 계속할까요? (공개 전이면 '변경 취소'로 되돌릴 수 있습니다)"))) return;
      Object.assign(st, t.style, { template: k }); page.featured.layout = t.featured; renderEditor();
    } } }, [el("span", { class: "ed-tpl-sw" }), el("b", { text: { minimal: "Minimal", artist: "Artist", clean: "Clean" }[k] }),
      el("small", { text: ({ minimal: T("어둡고 차분한 기본 (SILVER LAKE)"), artist: T("대표 이미지·포인트 색 강조"), clean: T("밝은 배경·또렷한 버튼") })[k] })]);
    b.style.setProperty("--p1", t.style.bg); b.style.setProperty("--p2", t.style.bg2); b.style.setProperty("--p3", t.style.accent); b.style.setProperty("--p4", t.style.text);
    return b;
  }));
  return tpl;
}

function designCard() {
  const st = page.style;
  const presets = el("div", { class: "ed-presets" }, Object.entries(AB.PRESETS).map(([name, p]) => {
    const b = el("button", { type: "button", class: "ed-preset", title: name, text: name, on: { click: () => { Object.assign(st, p); renderEditor(); } } });
    b.style.setProperty("--p1", p.bg); b.style.setProperty("--p2", p.bg2); b.style.setProperty("--p3", p.accent); b.style.setProperty("--p4", p.text);
    return b;
  }));
  const glow = el("input", { type: "checkbox" }); glow.checked = st.glow !== false;
  glow.addEventListener("change", () => { st.glow = glow.checked; changed(); });
  const overlay = el("input", { type: "range", min: "0", max: "90", step: "5", value: String(st.overlay), "aria-label": T("배경 이미지 어둡게") });
  const ovv = el("span", { class: "ed-hint", text: st.overlay + "%" });
  overlay.addEventListener("input", () => { st.overlay = Number(overlay.value); ovv.textContent = st.overlay + "%"; changed(); });
  const low = Math.min(AB.contrast(st.text, st.bg), AB.contrast(st.text, st.bg2)) < 4.5 && !(media.bg && st.overlay >= 40);
  const custom = el("details", { class: "ed-more", open: low ? true : null }, [el("summary", { text: T("색·배경 직접 정하기") }),
    el("div", { class: "ed-f" }, [T("빠른 테마"), presets]),
    el("div", { class: "ed-grid2" }, [colorField("bg", T("배경 위")), colorField("bg2", T("배경 아래")), colorField("text", T("글자")), colorField("accent", T("포인트"))]),
    el("label", { class: "ed-toggle" }, [glow, T("배경 빛 번짐")]),
    el("div", { class: "ed-f" }, [T("배경 이미지 (선택)")]),
    imagePicker("bg", { w: 1400, h: 1400, maxBytes: 300000 }),
    el("label", { class: "ed-f" }, [T("배경 이미지 어둡게") + " ", ovv, overlay])]);
  return el("section", { class: "ed-card", id: "sec-appearance" }, [
    el("h2", { text: T("디자인") }),
    templateCard(),
    choice("button", [["glass", T("유리")], ["solid", T("채움")], ["outline", T("테두리")]], T("버튼 모양")),
    choice("shape", [["rounded", T("둥근")], ["pill", T("알약")], ["square", T("각진")]], T("버튼 모서리")),
    low ? el("p", { class: "ed-warn", id: "ed-contrast", text: T("글자색이 배경과 비슷해 읽기 어렵습니다. 방문자에게는 읽히는 색으로 바꿔 보여 줍니다.") }) : null,
    custom,
    el("p", { class: "ed-hint", text: T("색·배경·버튼은 자유롭게 바꿀 수 있습니다. 배치와 AiRBorN 표시는 템플릿으로 고정됩니다.") })
  ]);
}

function featuredCard() {
  const feOn = el("input", { type: "checkbox" }); feOn.checked = page.featured.enabled !== false;
  feOn.addEventListener("change", () => { page.featured.enabled = feOn.checked; changed(); });
  const [feUrl, feWarn] = urlIn(page.featured, "url");
  const lay = page.featured.layout || (AB.TEMPLATES[page.style.template] || AB.TEMPLATES.minimal).featured;
  return el("section", { class: "ed-card", id: "sec-featured" }, [
    el("div", { class: "ed-row" }, [el("h2", { text: T("대표 콘텐츠") }), el("label", { class: "ed-toggle" }, [feOn, T("표시")])]),
    el("div", { class: "ed-f" }, [T("보여 주는 방식"), el("div", { class: "ed-seg", role: "radiogroup" }, [["large", T("큰 이미지")], ["card", T("작은 카드")], ["button", T("버튼")]].map(([v, t]) =>
      el("button", { type: "button", role: "radio", "aria-checked": String(lay === v), class: lay === v ? "on" : "", "data-layout": v, text: t,
        on: { click: () => { page.featured.layout = v; renderEditor(); } } })))]),
    lay !== "button" ? imagePicker("cover", { w: 1200, h: 900, maxBytes: 420000 }) : el("p", { class: "ed-hint", text: T("버튼 방식은 아래 '눌렀을 때 이동할 주소'가 있어야 버튼으로 보입니다. 없으면 카드로 보입니다.") }),
    field(T("제목"), textIn(page.featured, "title", 60, { ph: T("예: 최신 음원") })),
    field(T("부제"), textIn(page.featured, "subtitle", 80)),
    field(T("눌렀을 때 이동할 주소 (선택)"), feUrl), feWarn
  ]);
}

function publishCard() {
  const pageUrl = location.origin + BASE + handle + "/";
  const msg = el("p", { class: "ed-muted", id: "ed-pub-msg" });
  const versions = el("div", { class: "ed-versions", id: "ed-versions" });
  return el("section", { class: "ed-card", id: "sec-publish" }, [
    el("h2", { text: T("공개하기") }),
    el("p", { class: "ed-state", id: "ed-state" }),
    el("p", { class: "ed-muted ed-url", text: pageUrl }),
    el("div", { class: "ed-row ed-wrap" }, [
      el("a", { class: "ed-ghost", id: "btn-view", href: pageUrl, target: "_blank", rel: "noopener", text: T("내 페이지 보기 ↗") }),
      el("button", { type: "button", class: "ed-ghost", id: "btn-copy-link", text: T("링크 복사"), on: { click: () => navigator.clipboard?.writeText(pageUrl).then(() => status(T("주소 복사됨"), "ok")) } }),
      el("button", { type: "button", class: "ed-ghost", id: "btn-discard", text: T("변경 취소"), on: { click: discard } }),
      el("button", { type: "button", class: "ed-ghost", id: "btn-versions", text: T("이전 버전"), on: { click: () => showVersions(versions, msg) } }),
      pubPublished ? el("button", { type: "button", class: "ed-ghost ed-danger", id: "btn-hide", text: T("페이지 숨기기"), on: { click: hidePage } }) : null
    ]),
    versions, msg,
    el("details", { class: "ed-notice" }, [el("summary", { text: T("페이지 삭제·개인정보 안내") }),
      el("p", { text: T("임시 저장한 내용과 사진은 나와 운영자만 볼 수 있고, Publish 를 눌러야 공개됩니다.") }),
      el("p", { text: T("비공개로 돌리면 글·링크는 즉시 숨겨지고, 사진과 공유 미리보기 카드는 몇 분 안에 공개 주소에서 지워집니다. 페이지·계정 삭제는 운영자에게 요청하세요.") }),
      el("p", { text: T("삭제해도 지울 수 없는 곳: 이미 페이지를 본 사람의 브라우저 캐시, 카카오톡·검색엔진에 저장된 미리보기, 운영자가 보관한 암호화 백업 파일(복구용). 공개 저장소의 과거 기록에는 사용자 사진이 남지 않습니다.") })])
  ]);
}

function previewPane() {
  frame = el("iframe", { class: "ed-frame", title: T("미리보기"), src: "../preview.html" });
  frame.dataset.work = "1"; frames.clear(); frames.add(frame); ready = false;
  const modes = el("div", { class: "ed-pmodes", role: "group", "aria-label": T("미리보기") }, [
    el("button", { type: "button", class: "on", "aria-pressed": "true", text: T("모바일") }),
    el("button", { type: "button", id: "btn-pv-desktop", "aria-pressed": "false", text: T("데스크톱"), on: { click: () => bigPreview("desktop") } }),
    el("button", { type: "button", id: "btn-pv-full", "aria-pressed": "false", text: T("전체 화면"), on: { click: () => bigPreview("full") } })]);
  return el("div", { class: "ed-preview" }, [modes, el("div", { class: "ed-phone" }, [frame])]);
}
function bigPreview(kind) {
  const f = el("iframe", { class: "ed-bigframe", title: T("미리보기"), src: "../preview.html" });
  f.dataset.work = "0";  // 공개 화면과 똑같이 (주소 없는 링크는 숨김)
  frames.add(f);
  const box = el("div", { class: "ed-bigbox " + kind }, [f]);
  let fit = null;
  const prevFocus = document.activeElement;
  const close = () => { frames.delete(f); ov.remove(); document.removeEventListener("keydown", esc); if (fit) removeEventListener("resize", fit); prevFocus && prevFocus.focus && prevFocus.focus(); };
  const esc = e => { if (e.key === "Escape") close(); else if (e.key === "Tab") { e.preventDefault(); $("btn-pv-close")?.focus(); } };
  f.addEventListener("load", () => { try { f.contentWindow.addEventListener("keydown", esc); } catch (x) {} });
  const ov = el("div", { class: "ed-overlay", id: "ed-overlay", role: "dialog", "aria-modal": "true", "aria-label": T("미리보기") }, [
    el("div", { class: "ed-ovbar" }, [el("span", { text: kind === "desktop" ? T("데스크톱 미리보기") : T("전체 화면 미리보기") }),
      el("button", { type: "button", class: "ed-ghost", id: "btn-pv-close", text: T("닫기"), on: { click: close } })]), box]);
  if (kind === "desktop") {  // 1280px 화면을 창 크기에 맞춰 축소
    fit = () => { const sc = Math.min(1, (innerWidth - 32) / 1280, (innerHeight - 80) / 800); f.style.transform = `scale(${sc})`; box.style.width = 1280 * sc + "px"; box.style.height = 800 * sc + "px"; };
    fit(); addEventListener("resize", fit);
  }
  document.addEventListener("keydown", esc);
  document.body.append(ov);
  $("btn-pv-close").focus();
}

function renderEditor() {
  const scroll = window.scrollY;
  app.innerHTML = "";
  page.links.sort((a, b) => (a.order || 0) - (b.order || 0));
  const nav = el("nav", { class: "ed-secnav", "aria-label": T("구역") }, [["sec-profile", T("프로필")], ["sec-links", T("링크 목록")], ["sec-appearance", T("디자인")], ["sec-publish", T("공개하기")]].map(([id, t]) =>
    el("a", { href: "#" + id, text: t, on: { click: e => { e.preventDefault(); const tgt = $(id); if (view !== "edit") $("tab-edit")?.click(); tgt && tgt.scrollIntoView({ behavior: "smooth", block: "start" }); } } })));
  const form = el("div", { class: "ed-form" }, [
    opMode ? el("p", { class: "ed-card ed-op", text: T("운영자 편집 모드 · @{h}", { h: handle }) }) : null,
    nav,
    !pubPublished && !page.links.length && !opMode ? el("section", { class: "ed-guide", id: "ed-guide" }, [
      el("h2", { text: T("처음이라면 3단계") }),
      el("ol", {}, [el("li", { text: T("프로필 사진·이름·소개를 채웁니다") }), el("li", { text: T("+ 링크 추가로 SNS·음원 주소(https)를 넣습니다") }),
        el("li", { text: T("아래 Publish 를 누르면 바로 공개됩니다") })]),
      el("p", { class: "ed-hint", text: T("오른쪽(휴대폰은 위 '미리보기' 탭)에 바로 보입니다. 색·버튼 모양은 아래 디자인에서 바꿉니다.") })]) : null,
    el("section", { class: "ed-card", id: "sec-profile" }, [
      el("h2", { text: T("프로필") }),
      imagePicker("avatar", { w: 320, h: 320, square: true, maxBytes: 110000 }),
      field(T("이름"), textIn(page.profile, "name", 40)),
      field(T("소개"), textIn(page.profile, "bio", 200, { area: true, ph: T("한두 줄 소개") }), T("최대 200자"))
    ]),
    featuredCard(),
    el("section", { class: "ed-card", id: "sec-links" }, [
      el("h2", { text: T("링크 ({n}/30)", { n: page.links.length }) }),
      el("p", { class: "ed-hint", text: T("☆ 를 누르면 강조됩니다. 중요한 링크는 ↑ 로 맨 위에 두세요.") }),
      ...page.links.map((l, i) => linkRow(l, i, page.links)),
      el("button", { type: "button", class: "ed-ghost ed-wide", id: "btn-add-link", text: T("+ 링크 추가"), disabled: page.links.length >= 30, on: { click: () => {
        page.links.push({ id: uid(), title: "", url: "", enabled: true, order: page.links.length + 1 }); renderEditor();
        const last = app.querySelector(".ed-link:last-of-type input[type=text]"); last && last.focus();
      } } })
    ]),
    designCard(),
    publishCard()
  ]);
  const tabs = el("div", { class: "ed-tabs", role: "tablist" }, [["edit", T("편집")], ["preview", T("미리보기")]].map(([v, t]) =>
    el("button", { type: "button", role: "tab", id: "tab-" + v, "aria-selected": String(view === v), text: t, on: { click: () => {
      view = v; app.dataset.view = v; tabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(b.id === "tab-" + v)));
    } } })));
  app.dataset.view = view;
  const bar = el("div", { class: "ed-savebar" }, [
    el("button", { type: "button", class: "ed-ghost", id: "btn-draft", text: T("임시 저장"), on: { click: doDraft } }),
    el("button", { type: "button", class: "ed-primary", id: "btn-publish", text: T("Publish · 공개"), on: { click: doPublish } })]);
  app.append(tabs, el("div", { class: "ed-grid" }, [form, previewPane()]), bar);
  window.scrollTo(0, scroll);
  changed();
}

function normalize(p, m) {
  const legacyAvatar = AB.safeImg(p.profile?.avatar || ""), legacyCover = AB.safeImg(p.featured?.image || "");
  const f = p.featured || {};
  const featured = { enabled: f.enabled !== false, title: f.title || "", subtitle: f.subtitle || "", url: f.url || "" };
  if (AB.FEATURED_LAYOUTS.includes(f.layout)) featured.layout = f.layout;
  return {
    page: {
      published: !!p.published,
      profile: { name: p.profile?.name || "", bio: p.profile?.bio || "" },
      featured,
      links: (p.links || []).map((l, i) => { const o = { id: String(l.id || uid()), title: l.title || "", url: l.url || "", enabled: l.enabled !== false, order: l.order || i + 1 }; if (l.highlight === true) o.highlight = true; return o; }),
      style: AB.normStyle(p.style),
      media: { avatar: p.media?.avatar || "", cover: p.media?.cover || "", bg: p.media?.bg || "" }
    },
    media: { avatar: m?.avatar || legacyAvatar, cover: m?.cover || legacyCover, bg: m?.bg || "" },
    legacy: !!(legacyAvatar || legacyCover)
  };
}

function checkUrls() {
  const bad = [page.featured.url, ...page.links.map(l => l.url)].filter(u => u && !isHttps(u));
  return !bad.length || confirm(T("https 가 아닌 주소 {n}개는 페이지에 표시되지 않습니다. 그래도 저장할까요?", { n: bad.length }));
}
async function doDraft() {
  if (!checkUrls()) return;
  $("btn-draft").disabled = true; status(T("저장 중…"));
  try {
    await S.saveDraft(handle, page, mediaDirty ? media : null);
    hasDraft = true; saved = snapshot(); changed(); status(T("임시 저장됨 · 아직 공개 안 됨"), "ok");
  } catch (e) { changed(); status(T("저장 실패: ") + (e.code || e.message), "err"); }
}
async function doPublish() {
  if (!checkUrls()) return;
  $("btn-publish").disabled = true; status(T("공개하는 중…"));
  try {
    const hadContent = pubPage && (pubPublished || pubPage.links.length || pubPage.profile.bio || pubPage.featured.title);
    await S.publish(handle, page, mediaDirty ? media : null, hadContent ? pubPage : null);
    pubPage = clone(page); pubMedia = clone(media); pubPublished = true; page.published = true; lastPublished = true; hasDraft = false; mediaDirty = false;
    saved = snapshot(); renderEditor(); status(T("공개됨 · 내 페이지에 바로 반영"), "ok");
  } catch (e) { changed(); status(T("공개 실패: ") + (e.code || e.message), "err"); }
}
async function discard() {
  if (!confirm(T("마지막으로 공개한 상태로 되돌릴까요? 임시 저장한 내용도 지워집니다."))) return;
  try { if (hasDraft) await S.deleteDraft(handle); } catch (e) { status(T("실패: ") + (e.code || e.message), "err"); return; }
  page = clone(pubPage); page.published = pubPublished; media = clone(pubMedia); mediaDirty = false; hasDraft = false;
  saved = snapshot(); renderEditor(); status(T("되돌렸습니다"), "ok");
}
async function hidePage() {
  if (!confirm(T("페이지를 숨길까요? 방문자는 '페이지를 찾을 수 없습니다'를 보게 됩니다. 다시 Publish 하면 공개됩니다."))) return;
  try { await S.unpublish(handle); pubPublished = false; page.published = false; lastPublished = false; pubPage.published = false;
    { const sv = JSON.parse(saved); sv[0].published = false; saved = JSON.stringify(sv); }  // 저장 안 한 편집은 그대로 '변경 있음'
    renderEditor(); status(T("숨김 · 비공개 상태"), "ok"); }
  catch (e) { status(T("실패: ") + (e.code || e.message), "err"); }
}
async function showVersions(box, msg) {
  box.innerHTML = ""; msg.textContent = T("불러오는 중…");
  let h = null; try { h = await S.getHistory(handle); } catch (e) { msg.textContent = T("불러오기 실패: ") + (e.code || e.message); return; }
  const vs = (h && h.versions) || [];
  msg.textContent = vs.length ? T("Publish 할 때마다 직전 공개본이 최근 5개까지 보관됩니다.") : T("아직 이전 버전이 없습니다. Publish 할 때마다 직전 공개본이 보관됩니다.");
  vs.forEach((v, i) => {
    const at = v.at && v.at.toDate ? v.at.toDate() : new Date(v.at || 0);
    const vp = v.page || {};
    box.append(el("div", { class: "ed-version" }, [
      el("span", { text: at.toLocaleString(I.lang() === "ko" ? "ko-KR" : "en-US", { dateStyle: "medium", timeStyle: "short" }) }),
      el("span", { class: "ed-muted", text: T("링크 {n}개", { n: (vp.links || []).length }) }),
      el("button", { type: "button", class: "ed-ghost", "data-version": String(i), text: T("불러오기"), on: { click: () => {
        const n = normalize({ ...vp, published: pubPublished }, null).page;
        let kept = 0;
        for (const k of ["avatar", "cover", "bg"]) if (n.media[k] !== (pubPage || page).media[k]) { n.media[k] = (pubPage || page).media[k]; kept++; }
        page = n; media = clone(pubMedia || media); mediaDirty = false; renderEditor();
        status(kept ? T("이전 버전을 불러왔습니다 (사진은 현재 것 유지) · Publish 하면 공개") : T("이전 버전을 불러왔습니다 · Publish 하면 공개"), "dirty");
      } } })]));
  });
}

async function boot() {
  try {
    const target = (Q.get("h") || "").toLowerCase();
    if (target && HANDLE_RE.test(target) && await S.isOperator()) { opMode = true; handle = target; }
    else {
      me = await S.getUser(user.uid);
      if (!me) return screenRequest();
      if (me.status !== "approved" || !me.handle) return screenPending();
      handle = me.handle;
    }
    const p = await S.getPage(handle);
    if (!p) { if (opMode) throw new Error(T("페이지 없음")); return screenNoPage(); }
    const [m, dr] = await Promise.all([S.getMedia(handle).catch(() => null), S.getDraft ? S.getDraft(handle).catch(() => null) : null]);
    const n = normalize(p, m);
    pubPage = clone(n.page); pubMedia = clone(n.media); pubPublished = n.page.published;
    page = n.page; media = n.media; lastPublished = page.published;
    // v1 데이터(이미지가 페이지 안에 있던 형식)는 다음 공개 때 자동으로 media 로 분리
    mediaDirty = n.legacy;
    if (n.legacy) { for (const k of ["avatar", "cover"]) page.media[k] = await mediaId(media[k]); pubPage = clone(page); }
    hasDraft = !!(dr && dr.page);
    if (hasDraft) {  // 임시 저장본이 있으면 이어서 편집
      const dn = normalize({ ...dr.page, published: pubPublished }, dr.media || m);
      page = dn.page; if (dr.media) { media = dn.media; mediaDirty = true; }
    }
    saved = snapshot();
    if (n.legacy && !hasDraft) saved = JSON.stringify([page, false]);  // 예전 형식: 공개 1번으로 이미지 분리하도록 '변경 있음'
    $("ed-title").textContent = "@" + handle;
    renderEditor();
    if (hasDraft) status(T("임시 저장본을 불러왔습니다 · 아직 공개 안 됨"), "");
  } catch (e) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: T("불러오기 실패: ") + (e.code || e.message) })); }
}
let leaving = false;
window.addEventListener("beforeunload", e => { if (!leaving && page && snapshot() !== saved) { e.preventDefault(); e.returnValue = ""; } });

(async () => {
  $("ed-top-lang")?.append(I.toggle("ed-ghost ed-lang"));
  window.ABbeforeLang = () => { if (page && snapshot() !== saved && !confirm(T("언어를 바꾸면 저장하지 않은 변경이 사라집니다. 계속할까요?"))) return false; leaving = true; return true; };
  const iab = inAppBrowser();
  if (iab) return screenInApp(iab);  // Firebase 를 불러오지 않음: 앱 안에서는 어차피 로그인 불가
  if (!C.firebase?.projectId) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: T("아직 설정되지 않았습니다 (Firebase 연결 전)") })); return; }
  try { S = await import(new URL("../store.js" + VQ, import.meta.url).href); }
  catch (e) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: T("로그인 모듈을 불러오지 못했습니다: ") + e.message }), el("button", { type: "button", class: "ed-ghost", text: T("새로고침"), on: { click: () => location.reload() } })); return; }
  $("btn-out").addEventListener("click", () => { unwatch && unwatch(); unwatch = null; S.signOut(); });
  S.onAuth(u => {
    user = u; $("btn-out").hidden = !u;
    if (!u) { page = null; unwatch && unwatch(); unwatch = null; return screenLogin(); }
    boot();
  });
})();
