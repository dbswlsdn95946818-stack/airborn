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
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("이미지를 읽을 수 없음")); };
    img.src = url;
  });
}
async function compress(file, { w, h, square, maxBytes }) {
  if (!/^image\//.test(file.type)) throw new Error("이미지 파일만 가능");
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
  throw new Error("이미지가 너무 큽니다. 더 작은 사진을 써 주세요");
}
async function mediaId(dataUrl) {
  if (!dataUrl) return "";
  const ext = dataUrl.startsWith("data:image/webp") ? "webp" : dataUrl.startsWith("data:image/png") ? "png" : "jpg";
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(dataUrl));
  return Array.from(new Uint8Array(h).slice(0, 6), b => b.toString(16).padStart(2, "0")).join("") + "." + ext;
}

// ---------- 미리보기 ----------
let frame = null;
function push() {
  if (frame && ready) frame.contentWindow.postMessage({ type: "ab-preview", page: clone(page), media: clone(media), work: true }, location.origin);
}
window.addEventListener("message", e => {
  if (frame && e.source === frame.contentWindow && e.origin === location.origin && e.data?.type === "ab-ready") { ready = true; push(); }
});
function changed() {
  const dirty = snapshot() !== saved;
  $("btn-save") && ($("btn-save").disabled = !dirty);
  status(dirty ? "저장 안 된 변경" : "저장됨", dirty ? "dirty" : "ok");
  push();
}

// ---------- 화면 ----------
// 카카오톡·인스타그램 등 앱 안 브라우저에서는 구글이 로그인을 막음(403 disallowed_useragent) → 외부 브라우저로 안내
function inAppBrowser(ua) {
  ua = ua || navigator.userAgent || "";
  if (/KAKAOTALK/i.test(ua)) return "kakao";
  if (/ Line\//.test(ua)) return "line";
  if (/Instagram|FBAN|FBAV|FB_IAB|Line\/|NAVER\(inapp|DaumApps|everytimeApp|Whale\/.*inapp|; wv\)|TikTok|musical_ly|Bytedance/i.test(ua)) return "other";
  return "";
}
function screenInApp(kind) {
  const url = location.href, android = /Android/i.test(navigator.userAgent), msg = el("p", { class: "ed-muted ed-ok" });
  const open = () => {
    if (kind === "kakao") location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(url);
    else if (android) location.href = "intent://" + url.replace(/^https?:\/\//, "") + "#Intent;scheme=https;package=com.android.chrome;end";
  };
  const copy = async () => { try { await navigator.clipboard.writeText(url); msg.textContent = "주소를 복사했습니다. Safari나 Chrome 주소창에 붙여넣으세요."; } catch (e) { prompt("이 주소를 복사해 Safari·Chrome에 붙여넣으세요", url); } };
  return el("section", { class: "ed-card ed-narrow", id: "ed-inapp" }, [
    el("h2", { text: "브라우저에서 열어 주세요" }),
    el("p", { class: "ed-muted", text: "카카오톡·인스타그램 같은 앱 안의 화면에서는 구글이 로그인을 막습니다. Safari(아이폰)나 Chrome(안드로이드·PC)으로 열면 됩니다." }),
    kind === "kakao" || android ? el("button", { type: "button", class: "ed-primary ed-wide", text: kind === "kakao" ? "기본 브라우저로 열기" : "Chrome으로 열기", on: { click: open } }) : null,
    el("button", { type: "button", class: "ed-ghost ed-wide", text: "주소 복사", on: { click: copy } }),
    el("p", { class: "ed-hint", text: "아이폰: 오른쪽 아래(또는 위) ··· 또는 공유 버튼 → 'Safari로 열기'" }), msg]);
}
function screenLogin(err) {
  app.innerHTML = "";
  const inv = Q.get("invite"), iab = inAppBrowser();
  if (iab) {
    app.append(screenInApp(iab));
    // 한 번만 자동으로 바깥 브라우저 열기 시도 (실패하면 화면의 버튼·주소 복사 사용)
    let tried = false; try { tried = sessionStorage.getItem("ab-ext") === "1"; sessionStorage.setItem("ab-ext", "1"); } catch (e) {}
    if (!tried) {
      if (iab === "kakao") location.href = "kakaotalk://web/openExternal?url=" + encodeURIComponent(location.href);
      else if (iab === "line" && !/openExternalBrowser=1/.test(location.search)) location.replace(location.href + (location.search ? "&" : "?") + "openExternalBrowser=1");
    }
    return;
  }
  app.append(el("section", { class: "ed-card ed-narrow" }, [
    el("h2", { text: inv ? "AiRBorN 초대" : "AiRBorN 링크 페이지" }),
    el("p", { class: "ed-muted", text: "구글 계정으로 로그인하면 내 페이지를 만들고 휴대폰·PC에서 바로 수정할 수 있습니다." }),
    el("button", { type: "button", class: "ed-primary ed-wide", text: "Google로 로그인", on: { click: () => S.signIn().catch(e => screenLogin(e.message)) } }),
    err ? el("p", { class: "ed-err", text: "로그인 실패: " + err }) : null
  ]));
}

async function screenRequest() {
  app.innerHTML = "";
  let inviteCode = "";
  const inv = (Q.get("invite") || "").toLowerCase();
  if (/^[a-z0-9]{6,24}$/.test(inv)) {
    try { const i = await S.getInvite(inv); if (i && i.active && (!i.expiresAt || i.expiresAt.toMillis() > Date.now())) inviteCode = inv; } catch (e) {}
  }
  const badInvite = !!inv && !inviteCode;
  const name = el("input", { type: "text", maxlength: "40", value: user.name || "", autocomplete: "nickname" });
  const h = el("input", { type: "text", maxlength: "24", placeholder: "예: silvrki", autocapitalize: "none", spellcheck: "false" });
  const msg = el("p", { class: "ed-err" });
  const url = el("p", { class: "ed-muted" });
  h.addEventListener("input", () => { h.value = h.value.toLowerCase(); url.textContent = location.origin + BASE + (h.value || "이름") + "/"; });
  h.dispatchEvent(new Event("input"));
  app.append(el("section", { class: "ed-card ed-narrow" }, [
    el("h2", { text: inviteCode ? "내 페이지 만들기" : "페이지 신청" }),
    badInvite ? el("p", { class: "ed-err", id: "ed-bad-invite", text: "이 초대 링크는 이미 사용됐거나 만료됐습니다. 아래로 신청하면 운영자 승인 후 페이지가 만들어집니다. 새 초대 링크가 필요하면 운영자에게 요청하세요." }) : null,
    el("p", { class: "ed-muted", text: inviteCode ? "초대 링크가 확인됐습니다. 이름과 주소를 정하면 바로 내 페이지가 만들어집니다. (이 초대 링크는 한 번만 쓸 수 있습니다)" : "운영자가 승인하면 페이지가 만들어집니다." }),
    el("label", { class: "ed-f" }, ["표시 이름", name]),
    el("label", { class: "ed-f" }, ["원하는 주소 (영문 소문자·숫자·-)", h]), url,
    el("button", { type: "button", class: "ed-primary ed-wide", text: inviteCode ? "페이지 만들기" : "신청하기", on: { click: async e => {
      if (!HANDLE_RE.test(h.value)) { msg.textContent = "주소는 영문 소문자·숫자·- 로 1~24자, 처음과 끝은 -가 아니어야 합니다"; return; }
      if (RESERVED.includes(h.value)) { msg.textContent = "이 주소는 시스템에서 쓰고 있어 고를 수 없습니다"; return; }
      if (!name.value.trim()) { msg.textContent = "표시 이름을 입력하세요"; return; }
      e.target.disabled = true;
      try {
        if (inviteCode) await S.joinWithInvite(user.uid, user.email, name.value.trim(), h.value, inviteCode);
        else await S.requestAccess(user.uid, user.email, name.value.trim(), h.value);
        boot();
      } catch (x) {
        e.target.disabled = false;
        msg.textContent = inviteCode && /permission/.test(x.code || x.message)
          ? "이 주소는 이미 쓰고 있습니다. 다른 주소로 해 보세요. (계속 안 되면 초대 링크가 이미 사용됐거나 만료된 것입니다)"
          : "실패: " + (x.code || x.message);
      }
    } } }),
    msg
  ]));
}

function screenPending() {
  app.innerHTML = "";
  app.append(el("section", { class: "ed-card ed-narrow" }, [
    el("h2", { text: me.status === "suspended" ? "이용이 중지된 계정입니다" : "승인 대기 중" }),
    el("p", { class: "ed-muted", text: me.status === "suspended" ? "운영자에게 문의하세요." :
      `신청한 주소: ${me.requestedHandle || "-"} · 운영자가 승인하면 이 화면에서 바로 편집할 수 있습니다.` }),
    el("button", { type: "button", class: "ed-ghost ed-wide", text: "새로고침", on: { click: boot } })
  ]));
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
  const check = v => { warn.className = "ed-hint" + (v && !isHttps(v) ? " ed-err" : ""); warn.textContent = v && !isHttps(v) ? "https:// 로 시작하는 주소만 표시됩니다" : ""; };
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
    msg.className = "ed-hint"; msg.textContent = "압축 중…";
    try { await setImg(await compress(f, opts)); msg.textContent = `${Math.round(media[kind].length / 1024)}KB`; }
    catch (e) { msg.textContent = e.message; msg.className = "ed-hint ed-err"; }
  });
  show();
  return el("div", { class: "ed-img" }, [img, el("div", { class: "ed-img-actions" }, [
    el("button", { type: "button", class: "ed-ghost", text: "사진 선택", on: { click: () => file.click() } }),
    el("button", { type: "button", class: "ed-ghost ed-danger", text: "삭제", on: { click: () => { msg.textContent = ""; setImg(""); } } }),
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
      el("label", { class: "ed-toggle" }, [on, "공개"]),
      el("button", { type: "button", class: "ed-icon", "aria-label": "위로", text: "↑", on: { click: () => move(-1) } }),
      el("button", { type: "button", class: "ed-icon", "aria-label": "아래로", text: "↓", on: { click: () => move(1) } }),
      el("button", { type: "button", class: "ed-icon ed-danger", "aria-label": "삭제", text: "✕", on: { click: () => {
        if (confirm(`'${l.title || "링크"}' 를 삭제할까요?`)) { list.splice(i, 1); list.forEach((x, k) => x.order = k + 1); renderEditor(); }
      } } })
    ]),
    field("제목", textIn(l, "title", 60, { ph: "예: Instagram" })),
    field("URL", u), warn
  ]);
}

function colorField(key, label) {
  const st = page.style;
  const hex = el("input", { type: "text", value: st[key], maxlength: "7", spellcheck: "false", autocapitalize: "none", "aria-label": label + " 코드" });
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

function designCard() {
  const st = page.style;
  const presets = el("div", { class: "ed-presets" }, Object.entries(AB.PRESETS).map(([name, p]) => {
    const b = el("button", { type: "button", class: "ed-preset", title: name, text: name, on: { click: () => { Object.assign(st, p); renderEditor(); } } });
    b.style.setProperty("--p1", p.bg); b.style.setProperty("--p2", p.bg2); b.style.setProperty("--p3", p.accent); b.style.setProperty("--p4", p.text);
    return b;
  }));
  const glow = el("input", { type: "checkbox" }); glow.checked = st.glow !== false;
  glow.addEventListener("change", () => { st.glow = glow.checked; changed(); });
  const overlay = el("input", { type: "range", min: "0", max: "90", step: "5", value: String(st.overlay), "aria-label": "배경 이미지 어둡게" });
  const ovv = el("span", { class: "ed-hint", text: st.overlay + "%" });
  overlay.addEventListener("input", () => { st.overlay = Number(overlay.value); ovv.textContent = st.overlay + "%"; changed(); });
  return el("section", { class: "ed-card" }, [
    el("h2", { text: "디자인" }),
    el("p", { class: "ed-muted", text: "색·배경·버튼은 자유롭게 바꿀 수 있습니다. 배치와 AiRBorN 표시는 템플릿으로 고정됩니다." }),
    el("div", { class: "ed-f" }, ["빠른 테마", presets]),
    el("div", { class: "ed-grid2" }, [colorField("bg", "배경 위"), colorField("bg2", "배경 아래"), colorField("text", "글자"), colorField("accent", "포인트")]),
    choice("button", [["glass", "유리"], ["solid", "채움"], ["outline", "테두리"]], "버튼 모양"),
    choice("shape", [["rounded", "둥근"], ["pill", "알약"], ["square", "각진"]], "버튼 모서리"),
    el("label", { class: "ed-toggle" }, [glow, "배경 빛 번짐"]),
    el("div", { class: "ed-f" }, ["배경 이미지 (선택)"]),
    imagePicker("bg", { w: 1400, h: 1400, maxBytes: 300000 }),
    el("label", { class: "ed-f" }, ["배경 이미지 어둡게 ", ovv, overlay])
  ]);
}

function renderEditor() {
  const scroll = window.scrollY;
  app.innerHTML = "";
  page.links.sort((a, b) => (a.order || 0) - (b.order || 0));
  const pageUrl = location.origin + BASE + handle + "/";
  const pub = el("input", { type: "checkbox" }); pub.checked = !!page.published;
  pub.addEventListener("change", () => { page.published = pub.checked; changed(); });
  const feOn = el("input", { type: "checkbox" }); feOn.checked = page.featured.enabled !== false;
  feOn.addEventListener("change", () => { page.featured.enabled = feOn.checked; changed(); });
  const [feUrl, feWarn] = urlIn(page.featured, "url");

  const form = el("div", { class: "ed-form" }, [
    opMode ? el("p", { class: "ed-card ed-op", text: `운영자 편집 모드 · @${handle}` }) : null,
    el("section", { class: "ed-card" }, [
      el("div", { class: "ed-row" }, [el("label", { class: "ed-toggle big" }, [pub, "페이지 공개"]),
        el("a", { class: "ed-ghost", href: pageUrl, target: "_blank", rel: "noopener", text: "열기 ↗" }),
        el("button", { type: "button", class: "ed-ghost", text: "주소 복사", on: { click: () => navigator.clipboard?.writeText(pageUrl).then(() => status("주소 복사됨", "ok")) } })]),
      el("p", { class: "ed-muted ed-url", text: pageUrl })
    ]),
    !lastPublished && !page.links.length && !opMode ? el("section", { class: "ed-guide", id: "ed-guide" }, [
      el("h2", { text: "처음이라면 3단계" }),
      el("ol", {}, [el("li", { text: "프로필 사진·이름·소개를 채웁니다" }), el("li", { text: "+ 링크 추가로 SNS·음원 주소(https)를 넣습니다" }),
        el("li", { text: "맨 위 '페이지 공개'를 켜고 아래 저장을 누릅니다" })]),
      el("p", { class: "ed-hint", text: "오른쪽(휴대폰은 위 '미리보기' 탭)에 바로 보입니다. 색·버튼 모양은 아래 디자인에서 바꿉니다." })]) : null,
    el("section", { class: "ed-card" }, [
      el("h2", { text: "프로필" }),
      imagePicker("avatar", { w: 320, h: 320, square: true, maxBytes: 110000 }),
      field("이름", textIn(page.profile, "name", 40)),
      field("소개", textIn(page.profile, "bio", 200, { area: true, ph: "한두 줄 소개" }), "최대 200자")
    ]),
    el("section", { class: "ed-card" }, [
      el("div", { class: "ed-row" }, [el("h2", { text: "대표 이미지" }), el("label", { class: "ed-toggle" }, [feOn, "표시"])]),
      imagePicker("cover", { w: 1200, h: 900, maxBytes: 420000 }),
      field("제목", textIn(page.featured, "title", 60, { ph: "예: 최신 음원" })),
      field("부제", textIn(page.featured, "subtitle", 80)),
      field("눌렀을 때 이동할 주소 (선택)", feUrl), feWarn
    ]),
    el("section", { class: "ed-card" }, [
      el("h2", { text: `링크 (${page.links.length}/30)` }),
      ...page.links.map((l, i) => linkRow(l, i, page.links)),
      el("button", { type: "button", class: "ed-ghost ed-wide", text: "+ 링크 추가", disabled: page.links.length >= 30, on: { click: () => {
        page.links.push({ id: uid(), title: "", url: "", enabled: true, order: page.links.length + 1 }); renderEditor();
        const last = app.querySelector(".ed-link:last-of-type input[type=text]"); last && last.focus();
      } } })
    ]),
    designCard(),
    el("details", { class: "ed-card ed-notice" }, [el("summary", { text: "페이지 삭제·개인정보 안내" }),
      el("p", { text: "비공개로 돌리면 글·링크는 즉시 숨겨지고, 사진과 공유 미리보기 카드는 몇 분 안에 공개 주소에서 지워집니다. 페이지·계정 삭제는 운영자에게 요청하세요." }),
      el("p", { text: "삭제해도 지울 수 없는 곳: 이미 페이지를 본 사람의 브라우저 캐시, 카카오톡·검색엔진에 저장된 미리보기, 운영자가 보관한 암호화 백업 파일(복구용). 공개 저장소의 과거 기록에는 사용자 사진이 남지 않습니다." })])
  ]);

  frame = el("iframe", { class: "ed-frame", title: "미리보기", src: "../preview.html" });
  ready = false;
  const preview = el("div", { class: "ed-preview" }, [el("div", { class: "ed-phone" }, [frame])]);
  const tabs = el("div", { class: "ed-tabs", role: "tablist" }, [["edit", "편집"], ["preview", "미리보기"]].map(([v, t]) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(view === v), text: t, on: { click: () => {
      view = v; app.dataset.view = v; tabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(b.textContent === t)));
    } } })));
  app.dataset.view = view;
  const save = el("div", { class: "ed-savebar" }, [el("button", { type: "button", class: "ed-primary", id: "btn-save", text: "저장 · 바로 공개 반영", on: { click: doSave } })]);
  app.append(tabs, el("div", { class: "ed-grid" }, [form, preview]), save);
  window.scrollTo(0, scroll);
  changed();
}

function normalize(p, m) {
  const legacyAvatar = AB.safeImg(p.profile?.avatar || ""), legacyCover = AB.safeImg(p.featured?.image || "");
  return {
    page: {
      published: !!p.published,
      profile: { name: p.profile?.name || "", bio: p.profile?.bio || "" },
      featured: { enabled: p.featured?.enabled !== false, title: p.featured?.title || "", subtitle: p.featured?.subtitle || "", url: p.featured?.url || "" },
      links: (p.links || []).map((l, i) => ({ id: String(l.id || uid()), title: l.title || "", url: l.url || "", enabled: l.enabled !== false, order: l.order || i + 1 })),
      style: AB.normStyle(p.style),
      media: { avatar: p.media?.avatar || "", cover: p.media?.cover || "", bg: p.media?.bg || "" }
    },
    media: { avatar: m?.avatar || legacyAvatar, cover: m?.cover || legacyCover, bg: m?.bg || "" },
    legacy: !!(legacyAvatar || legacyCover)
  };
}

async function doSave() {
  const bad = [page.featured.url, ...page.links.map(l => l.url)].filter(u => u && !isHttps(u));
  if (bad.length && !confirm(`https 가 아닌 주소 ${bad.length}개는 페이지에 표시되지 않습니다. 그래도 저장할까요?`)) return;
  $("btn-save").disabled = true; status("저장 중…");
  try {
    await S.savePage(handle, page, mediaDirty ? media : null, lastPublished);
    lastPublished = page.published; mediaDirty = false; saved = snapshot(); changed(); status(page.published ? "저장됨 · 공개 페이지에 바로 반영" : "저장됨 · 비공개 상태", "ok");
  } catch (e) { $("btn-save").disabled = false; status("저장 실패: " + (e.code || e.message), "err"); }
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
    if (!p) { if (opMode) throw new Error("페이지 없음"); me.status = "pending"; return screenPending(); }
    let m = null; try { m = await S.getMedia(handle); } catch (e) {}
    const n = normalize(p, m);
    page = n.page; media = n.media; lastPublished = page.published;
    // v1 데이터(이미지가 페이지 안에 있던 형식)는 다음 저장 때 자동으로 media 로 분리
    mediaDirty = n.legacy;
    if (n.legacy) for (const k of ["avatar", "cover"]) page.media[k] = await mediaId(media[k]);
    saved = snapshot();
    if (n.legacy) saved = JSON.stringify([page, false]);
    $("ed-title").textContent = "@" + handle;
    renderEditor();
  } catch (e) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: "불러오기 실패: " + (e.code || e.message) })); }
}

window.addEventListener("beforeunload", e => { if (page && snapshot() !== saved) { e.preventDefault(); e.returnValue = ""; } });

(async () => {
  if (!C.firebase?.projectId) { app.innerHTML = '<p class="ed-center ed-err">아직 설정되지 않았습니다 (Firebase 연결 전)</p>'; return; }
  try { S = await import(new URL("../store.js", import.meta.url).href); }
  catch (e) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: "로그인 모듈을 불러오지 못했습니다: " + e.message })); return; }
  $("btn-out").addEventListener("click", () => S.signOut());
  S.onAuth(u => {
    user = u; $("btn-out").hidden = !u;
    if (!u) { page = null; return screenLogin(); }
    boot();
  });
})();
