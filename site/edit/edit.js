/* AiRBorN editor — users edit CONTENT only. Brand and template structure are not exposed here. */
const C = window.AB_CONFIG || {};
const AB = window.AiRBorN;
const $ = id => document.getElementById(id);
const app = $("app");
const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/;
const BASE = C.base || "/airborn/";
let S = null;            // store module
let user = null, me = null, handle = "", page = null, saved = "", ready = false, view = "edit";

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

// ---------- images: resize + compress in the browser ----------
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
    let d = c.toDataURL("image/webp", q);
    if (!d.startsWith("data:image/webp")) d = c.toDataURL("image/jpeg", q); // Safari 구버전
    if (d.length <= maxBytes) return d;
  }
  throw new Error("이미지가 너무 큽니다. 더 작은 사진을 써 주세요");
}

// ---------- preview ----------
let frame = null;
function push() {
  if (frame && ready) frame.contentWindow.postMessage({ type: "ab-preview", page: clone(page), work: true }, location.origin);
}
window.addEventListener("message", e => {
  if (frame && e.source === frame.contentWindow && e.origin === location.origin && e.data?.type === "ab-ready") { ready = true; push(); }
});
function changed() {
  const dirty = JSON.stringify(page) !== saved;
  $("btn-save") && ($("btn-save").disabled = !dirty);
  status(dirty ? "저장 안 된 변경" : "저장됨", dirty ? "dirty" : "ok");
  push();
}

// ---------- screens ----------
function screenLogin(err) {
  app.innerHTML = "";
  app.append(el("section", { class: "ed-card ed-narrow" }, [
    el("h2", { text: "AiRBorN 링크 페이지" }),
    el("p", { class: "ed-muted", text: "구글 계정으로 로그인하면 내 페이지를 만들고 휴대폰에서도 바로 수정할 수 있습니다." }),
    el("button", { type: "button", class: "ed-primary ed-wide", text: "Google로 로그인", on: { click: () => S.signIn().catch(e => screenLogin(e.message)) } }),
    err ? el("p", { class: "ed-err", text: "로그인 실패: " + err }) : null
  ]));
}

function screenRequest() {
  app.innerHTML = "";
  const name = el("input", { type: "text", maxlength: "40", value: user.name || "", autocomplete: "nickname" });
  const h = el("input", { type: "text", maxlength: "24", placeholder: "예: silvrki", autocapitalize: "none", spellcheck: "false" });
  const msg = el("p", { class: "ed-err" });
  const url = el("p", { class: "ed-muted" });
  h.addEventListener("input", () => { h.value = h.value.toLowerCase(); url.textContent = location.origin + BASE + (h.value || "이름") + "/"; });
  h.dispatchEvent(new Event("input"));
  app.append(el("section", { class: "ed-card ed-narrow" }, [
    el("h2", { text: "페이지 신청" }),
    el("p", { class: "ed-muted", text: "운영자가 승인하면 페이지가 만들어집니다." }),
    el("label", { class: "ed-f" }, ["표시 이름", name]),
    el("label", { class: "ed-f" }, ["원하는 주소 (영문 소문자·숫자·-)", h]), url,
    el("button", { type: "button", class: "ed-primary ed-wide", text: "신청하기", on: { click: async () => {
      if (!HANDLE_RE.test(h.value)) { msg.textContent = "주소는 영문 소문자·숫자·- 로 1~24자, 처음과 끝은 -가 아니어야 합니다"; return; }
      if (!name.value.trim()) { msg.textContent = "표시 이름을 입력하세요"; return; }
      try { await S.requestAccess(user.uid, user.email, name.value.trim(), h.value); boot(); }
      catch (e) { msg.textContent = "신청 실패: " + e.message; }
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
  const i = textIn(obj, key, 500, { type: "url", ph: "https://", onInput: check });
  check(obj[key]);
  return [i, warn];
}
function imagePicker(obj, key, opts) {
  const img = el("img", { class: "ed-thumb" + (opts.square ? " sq" : ""), alt: "" });
  const file = el("input", { type: "file", accept: "image/*", class: "ed-sr" });
  const msg = el("span", { class: "ed-hint" });
  const show = () => { img.src = AB.safeImg(obj[key]) || "../assets/default-avatar.svg"; img.style.opacity = obj[key] ? 1 : .35; };
  file.addEventListener("change", async () => {
    const f = file.files[0]; file.value = "";
    if (!f) return;
    msg.textContent = "압축 중…";
    try { obj[key] = await compress(f, opts); msg.textContent = `${Math.round(obj[key].length / 1024)}KB`; show(); changed(); }
    catch (e) { msg.textContent = e.message; msg.className = "ed-hint ed-err"; }
  });
  show();
  return el("div", { class: "ed-img" }, [img, el("div", { class: "ed-img-actions" }, [
    el("button", { type: "button", class: "ed-ghost", text: "사진 선택", on: { click: () => file.click() } }),
    el("button", { type: "button", class: "ed-ghost ed-danger", text: "삭제", on: { click: () => { obj[key] = ""; show(); changed(); } } }),
    msg, file])]);
}

function linkRow(l, i, list) {
  const on = el("input", { type: "checkbox" }); on.checked = l.enabled !== false;
  on.addEventListener("change", () => { l.enabled = on.checked; changed(); });
  const move = d => { const j = i + d; if (j < 0 || j >= list.length) return; [list[i], list[j]] = [list[j], list[i]]; list.forEach((x, k) => x.order = k + 1); renderEditor(); };
  const [u, warn] = urlIn(l, "url", "https://");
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

function renderEditor() {
  const scroll = window.scrollY;
  app.innerHTML = "";
  page.links.sort((a, b) => (a.order || 0) - (b.order || 0));
  const pageUrl = location.origin + BASE + handle + "/";

  const pub = el("input", { type: "checkbox" }); pub.checked = !!page.published;
  pub.addEventListener("change", () => { page.published = pub.checked; changed(); });

  const swatches = el("div", { class: "ed-swatches", role: "radiogroup", "aria-label": "포인트 색" },
    Object.entries(AB.ACCENTS).map(([k, hex]) => {
      const b = el("button", { type: "button", class: "ed-swatch" + (page.style.accent === k ? " on" : ""), role: "radio", "aria-checked": String(page.style.accent === k), "aria-label": k, title: k });
      b.style.setProperty("--c", hex);
      b.addEventListener("click", () => { page.style.accent = k; renderEditor(); });
      return b;
    }));
  const glow = el("input", { type: "checkbox" }); glow.checked = page.style.glow !== false;
  glow.addEventListener("change", () => { page.style.glow = glow.checked; changed(); });
  const feOn = el("input", { type: "checkbox" }); feOn.checked = page.featured.enabled !== false;
  feOn.addEventListener("change", () => { page.featured.enabled = feOn.checked; changed(); });
  const [feUrl, feWarn] = urlIn(page.featured, "url");

  const form = el("div", { class: "ed-form" }, [
    el("section", { class: "ed-card" }, [
      el("div", { class: "ed-row" }, [el("label", { class: "ed-toggle big" }, [pub, "페이지 공개"]),
        el("a", { class: "ed-ghost", href: pageUrl, target: "_blank", rel: "noopener", text: "열기 ↗" }),
        el("button", { type: "button", class: "ed-ghost", text: "주소 복사", on: { click: () => navigator.clipboard?.writeText(pageUrl).then(() => status("주소 복사됨", "ok")) } })]),
      el("p", { class: "ed-muted ed-url", text: pageUrl })
    ]),
    el("section", { class: "ed-card" }, [
      el("h2", { text: "프로필" }),
      imagePicker(page.profile, "avatar", { w: 320, h: 320, square: true, maxBytes: 110000 }),
      field("이름", textIn(page.profile, "name", 40)),
      field("소개", textIn(page.profile, "bio", 200, { area: true, ph: "한두 줄 소개" }), "최대 200자")
    ]),
    el("section", { class: "ed-card" }, [
      el("div", { class: "ed-row" }, [el("h2", { text: "대표 이미지" }), el("label", { class: "ed-toggle" }, [feOn, "표시"])]),
      imagePicker(page.featured, "image", { w: 1200, h: 900, maxBytes: 420000 }),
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
    el("section", { class: "ed-card" }, [
      el("h2", { text: "스타일" }),
      el("p", { class: "ed-muted", text: "배경·글꼴·배치는 AiRBorN 템플릿으로 고정되고, 포인트 색과 빛 효과만 바꿀 수 있습니다." }),
      swatches,
      el("label", { class: "ed-toggle" }, [glow, "배경 빛 번짐"])
    ])
  ]);

  frame = el("iframe", { class: "ed-frame", title: "미리보기", src: "../preview.html" });
  ready = false;
  const preview = el("div", { class: "ed-preview" }, [el("div", { class: "ed-phone" }, [frame])]);
  const tabs = el("div", { class: "ed-tabs", role: "tablist" }, ["edit", "preview"].map(v =>
    el("button", { type: "button", role: "tab", "aria-selected": String(view === v), text: v === "edit" ? "편집" : "미리보기", on: { click: () => { view = v; app.dataset.view = v; tabs.querySelectorAll("button").forEach(b => b.setAttribute("aria-selected", String(b.textContent === (v === "edit" ? "편집" : "미리보기")))); } } })));
  app.dataset.view = view;
  const save = el("div", { class: "ed-savebar" }, [
    el("button", { type: "button", class: "ed-primary", id: "btn-save", text: "저장", on: { click: doSave } })
  ]);
  app.append(tabs, el("div", { class: "ed-grid" }, [form, preview]), save);
  window.scrollTo(0, scroll);
  changed();
}

function normalize(p) {
  const n = {
    published: !!p.published,
    profile: { name: p.profile?.name || "", bio: p.profile?.bio || "", avatar: p.profile?.avatar || "" },
    featured: { enabled: p.featured?.enabled !== false, title: p.featured?.title || "", subtitle: p.featured?.subtitle || "", url: p.featured?.url || "", image: p.featured?.image || "" },
    links: (p.links || []).map((l, i) => ({ id: String(l.id || uid()), title: l.title || "", url: l.url || "", enabled: l.enabled !== false, order: l.order || i + 1 })),
    style: { accent: AB.ACCENTS[p.style?.accent] ? p.style.accent : "emerald", glow: p.style?.glow !== false }
  };
  return n;
}

async function doSave() {
  const bad = [page.featured.url, ...page.links.map(l => l.url)].filter(u => u && !isHttps(u));
  if (bad.length && !confirm(`https 가 아닌 주소 ${bad.length}개는 페이지에 표시되지 않습니다. 그래도 저장할까요?`)) return;
  $("btn-save").disabled = true; status("저장 중…");
  try { await S.savePage(handle, page); saved = JSON.stringify(page); changed(); status("저장됨 · 바로 반영", "ok"); }
  catch (e) { $("btn-save").disabled = false; status("저장 실패: " + (e.code || e.message), "err"); }
}

async function boot() {
  try {
    me = await S.getUser(user.uid);
    if (!me) return screenRequest();
    if (me.status !== "approved" || !me.handle) return screenPending();
    handle = me.handle;
    const p = await S.getPage(handle);
    if (!p) { me.status = "pending"; return screenPending(); }
    page = normalize(p); saved = JSON.stringify(page);
    $("ed-title").textContent = "@" + handle;
    renderEditor();
  } catch (e) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: "불러오기 실패: " + (e.code || e.message) })); }
}

window.addEventListener("beforeunload", e => { if (page && JSON.stringify(page) !== saved) { e.preventDefault(); e.returnValue = ""; } });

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
