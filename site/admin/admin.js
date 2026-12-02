/* AiRBorN operator console — approve / suspend users. Operator rights are enforced by firestore.rules (email allow-list), not by this page. */
const C = window.AB_CONFIG || {};
const $ = id => document.getElementById(id);
const app = $("app");
const BASE = C.base || "/airborn/";
const HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/;
let S = null, user = null, tab = "pending";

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

async function render() {
  app.innerHTML = "";
  let users;
  try { users = await S.listUsers(); }
  catch (e) { app.append(el("section", { class: "ed-card ed-narrow" }, [el("h2", { text: "운영자 권한이 없습니다" }), el("p", { class: "ed-muted", text: `${user.email} 계정은 운영자 목록에 없습니다.` })])); return; }
  const by = s => users.filter(u => (u.status || "pending") === s);
  const tabs = el("div", { class: "ed-row ad-tabs" }, [["pending", "대기"], ["approved", "승인됨"], ["suspended", "중지"]].map(([k, t]) =>
    el("button", { type: "button", class: "ed-ghost" + (tab === k ? " on" : ""), text: `${t} ${by(k).length}`, on: { click: () => { tab = k; render(); } } })));
  app.append(tabs);
  const list = by(tab);
  if (!list.length) app.append(el("p", { class: "ed-muted ed-center", text: "해당하는 사용자가 없습니다." }));
  list.forEach(u => app.append(userCard(u)));
  app.append(importCard());
}

function userCard(u) {
  const card = el("section", { class: "ed-card" }, [
    el("div", { class: "ed-row" }, [el("h2", { text: u.name || "(이름 없음)" }), el("span", { class: "ed-hint", text: u.email || "" })]),
  ]);
  const msg = el("p", { class: "ed-err" });
  if ((u.status || "pending") === "pending") {
    const h = el("input", { type: "text", maxlength: "24", value: u.requestedHandle || "", autocapitalize: "none", spellcheck: "false" });
    card.append(el("label", { class: "ed-f" }, ["승인할 주소", h]),
      el("button", { type: "button", class: "ed-primary ed-wide", text: "승인 → 페이지 생성", on: { click: async () => {
        const v = h.value.trim().toLowerCase();
        if (!HANDLE_RE.test(v)) { msg.textContent = "주소 형식 오류"; return; }
        if (await S.pageExists(v)) { msg.textContent = "이미 쓰이는 주소입니다"; return; }
        try { await S.approve(u.id, v, u.name); status(`@${v} 승인`, "ok"); render(); } catch (e) { msg.textContent = "실패: " + (e.code || e.message); }
      } } }),
      el("button", { type: "button", class: "ed-ghost ed-wide ed-danger", text: "거절 (중지 목록으로)", on: { click: async () => { await S.setStatus(u.id, null, "suspended"); render(); } } }), msg);
  } else {
    const url = location.origin + BASE + (u.handle || "") + "/";
    card.append(el("p", { class: "ed-muted ed-url", text: u.handle ? url : "-" }),
      el("div", { class: "ed-row" }, [
        u.handle ? el("a", { class: "ed-ghost", href: url, target: "_blank", rel: "noopener", text: "페이지 열기 ↗" }) : null,
        u.status === "approved"
          ? el("button", { type: "button", class: "ed-ghost ed-danger", text: "이용 중지", on: { click: async () => { if (confirm(`@${u.handle} 페이지를 비공개로 돌리고 편집을 막을까요?`)) { await S.setStatus(u.id, u.handle, "suspended"); render(); } } } })
          : el("button", { type: "button", class: "ed-ghost", text: u.handle ? "다시 허용" : "대기로 되돌리기", on: { click: async () => { await S.setStatus(u.id, u.handle, u.handle ? "approved" : "pending"); render(); } } })
      ]));
  }
  return card;
}

// SILVER LAKE → AiRBorN 이전: 운영자 본인 계정 소유의 @silvrki 페이지 생성
function importCard() {
  const msg = el("p", { class: "ed-muted" });
  return el("section", { class: "ed-card" }, [
    el("h2", { text: "SILVER LAKE 가져오기" }),
    el("p", { class: "ed-muted", text: "기존 SILVER LAKE 링크 페이지를 내 계정 소유의 @silvrki 페이지로 만듭니다 (한 번만)." }),
    el("button", { type: "button", class: "ed-ghost ed-wide", text: "@silvrki 만들기", on: { click: async () => {
      try {
        if (await S.pageExists("silvrki")) { msg.textContent = "이미 있습니다."; return; }
        const seed = await fetch("../seed/silvrki.json", { cache: "no-store" }).then(r => r.json());
        await S.ensureOperatorUser(user);
        await S.approve(user.uid, "silvrki", seed.profile.name, seed);
        msg.textContent = "완료 — 이제 /edit/ 에서 편집할 수 있습니다."; msg.className = "ed-muted ed-ok";
      } catch (e) { msg.textContent = "실패: " + (e.code || e.message); msg.className = "ed-err"; }
    } } }), msg
  ]);
}

(async () => {
  if (!C.firebase?.projectId) { app.innerHTML = '<p class="ed-center ed-err">아직 설정되지 않았습니다 (Firebase 연결 전)</p>'; return; }
  try { S = await import(new URL("../store.js", import.meta.url).href); }
  catch (e) { app.innerHTML = ""; app.append(el("p", { class: "ed-center ed-err", text: "모듈을 불러오지 못했습니다: " + e.message })); return; }
  $("btn-out").addEventListener("click", () => S.signOut());
  S.onAuth(u => {
    user = u; $("btn-out").hidden = !u;
    if (!u) {
      app.innerHTML = "";
      app.append(el("section", { class: "ed-card ed-narrow" }, [el("h2", { text: "운영자 로그인" }),
        el("button", { type: "button", class: "ed-primary ed-wide", text: "Google로 로그인", on: { click: () => S.signIn() } })]));
      return;
    }
    render();
  });
})();
