/* AiRBorN UI language (English default, Korean optional). 공개 페이지용 작은 사전만 여기 — 편집기·운영자 사전은 i18n-app.js
 * - 사용자가 직접 쓴 이름·소개·링크 제목은 번역하지 않음: t()는 화면 문구(아래 사전의 키)에만 쓴다.
 * - 선택한 언어는 localStorage "ab-lang" 에 저장. 주소에 ?lang=ko|en 이 있으면 그 값을 우선하고 저장.
 * - 사전의 키 = 한국어 원문. 영어 화면에서 키가 사전에 없으면 원문이 그대로 보인다(검사로 잡음). */
(function () {
  "use strict";
  var KEY = "ab-lang";
  var EN = {
    "내 페이지 만들기 · 로그인": "Create your page · Sign in",
    "페이지를 찾을 수 없습니다": "Page not found",
    "주소를 다시 확인해 주세요.": "Please check the address and try again.",
    "URL 필요": "URL needed",
    "링크를 추가하면 여기에 표시됩니다": "Your links will appear here",
    "dark · minimal · link pages": "dark · minimal · link pages",
    "언어": "Language",
    "JavaScript가 필요합니다.": "JavaScript is required.",
    "이동 중…": "Redirecting…",
    "불러오는 중…": "Loading…",
    "인터넷 연결을 확인한 뒤 다시 시도해 주세요.": "Check your internet connection and try again.",
    "아직 공개되지 않았거나 없는 주소입니다. 내 페이지라면 편집 화면에서 Publish를 누르세요.": "This page isn't published yet, or the address doesn't exist. If it's yours, open the editor and tap Publish.",
    "다시 시도": "Try again"

  };

  function readLang() {
    var q = null;
    try { q = new URLSearchParams(location.search).get("lang"); } catch (e) {}
    if (q === "ko" || q === "en") { try { localStorage.setItem(KEY, q); } catch (e) {} return q; }
    try { var s = localStorage.getItem(KEY); if (s === "ko" || s === "en") return s; } catch (e) {}
    return "en";
  }
  var lang = readLang();
  document.documentElement.lang = lang;

  function t(key, vars) {
    var s = lang === "en" && Object.prototype.hasOwnProperty.call(EN, key) ? EN[key] : key;
    if (vars) s = s.replace(/\{(\w+)\}/g, function (m, n) { return vars[n] != null ? String(vars[n]) : m; });
    return s;
  }
  function setLang(l) {
    try { localStorage.setItem(KEY, l); } catch (e) {}
    var u = new URL(location.href); u.searchParams.delete("lang");
    location.replace(u.toString());
  }
  /** 언어 전환 버튼 (현재가 영어면 "한국어", 한국어면 "English") */
  function toggle(className) {
    var b = document.createElement("button");
    b.type = "button"; b.className = className || "ab-lang"; b.id = "ab-lang";
    b.textContent = lang === "en" ? "한국어" : "English";
    b.setAttribute("aria-label", lang === "en" ? "한국어로 보기" : "View in English");
    b.addEventListener("click", function () {
      if (typeof window.ABbeforeLang === "function" && !window.ABbeforeLang()) return;
      setLang(lang === "en" ? "ko" : "en");
    });
    return b;
  }
  /** 정적 HTML: data-i18n 이 붙은 요소의 원문을 번역 */
  function applyStatic(rootEl) {
    var els = (rootEl || document).querySelectorAll("[data-i18n]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i], k = el.getAttribute("data-i18n") || el.textContent.trim();
      el.setAttribute("data-i18n", k); el.textContent = t(k);
    }
    if (document.title && EN[document.title]) document.title = t(document.title);
  }
  function add(d) { for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) EN[k] = d[k]; applyStatic(); }
  window.ABi18n = { add: add, t: t, lang: function () { return lang; }, setLang: setLang, toggle: toggle, applyStatic: applyStatic, _dict: EN };
  // 스크립트는 body 끝에서 불리므로 머리글 등은 이미 있음 → 바로 번역 (앱 안 브라우저가 바깥 브라우저로 넘기며
  // 문서 로딩을 끊어 DOMContentLoaded 가 안 오는 경우에도 번역되도록), 이후 생긴 요소는 DOMContentLoaded 때 한 번 더
  applyStatic();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { applyStatic(); });
})();
