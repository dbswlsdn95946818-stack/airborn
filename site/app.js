/* AiRBorN public page: resolve handle → read published page (Firestore REST, read-only) → render template.
 * Images load from the static copy on GitHub Pages first (rebuilt automatically after changes); only if missing
 * is the separate media document read from Firestore (keeps Firestore egress inside the free tier). */
(function () {
  "use strict";
  var cfg = window.AB_CONFIG || {};
  var pid = (cfg.firebase || {}).projectId;
  var ROOT_PATH = cfg.base || "/airborn/";
  var root = document.getElementById("root");
  var T = window.ABi18n ? window.ABi18n.t : function (k) { return k; };
  var ds = document.body.dataset;
  var base = ds.base || "";
  var HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/;
  var DOCS = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(pid || "") + "/databases/(default)/documents/";

  function handleFromLocation() {
    if (ds.handle) return ds.handle;
    var q = new URLSearchParams(location.search).get("u");
    return q ? q.toLowerCase() : "";
  }
  function dec(v) {
    if (!v || typeof v !== "object") return null;
    if ("stringValue" in v) return v.stringValue;
    if ("booleanValue" in v) return v.booleanValue;
    if ("integerValue" in v) return Number(v.integerValue);
    if ("doubleValue" in v) return v.doubleValue;
    if ("timestampValue" in v) return v.timestampValue;
    if ("nullValue" in v) return null;
    if ("arrayValue" in v) return (v.arrayValue.values || []).map(dec);
    if ("mapValue" in v) return decFields(v.mapValue.fields || {});
    return null;
  }
  function decFields(f) { var o = {}; Object.keys(f).forEach(function (k) { o[k] = dec(f[k]); }); return o; }
  function getDoc(path) {
    // 응답이 8초 안에 없으면 네트워크 오류로 보고 '다시 시도' 화면 (무한 로딩 방지)
    var timeout = new Promise(function (_, rej) { setTimeout(function () { var e = new Error("timeout"); e.network = true; rej(e); }, 8000); });
    return Promise.race([timeout, fetchDoc(path)]);
  }
  function fetchDoc(path) {
    return fetch(DOCS + path, { cache: "no-store" }).catch(function () { var e = new Error("network"); e.network = true; throw e; }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { return decFields(d.fields || {}); });
  }

  function message(title, text, withCta) {
    var main = window.AiRBorN.render(root, { profile: { name: title, bio: text }, links: [], style: {} }, { base: base, full: true });
    if (withCta) {
      var a = document.createElement("a");
      a.className = "btn"; a.href = base + "edit/";
      var l = document.createElement("span"); l.className = "label"; l.textContent = T("내 페이지 만들기 · 로그인");
      a.appendChild(l);
      var wrap = document.createElement("div"); wrap.className = "links"; wrap.appendChild(a);
      main.insertBefore(wrap, main.querySelector(".ab-foot"));
    }
    // 안내 화면(첫 화면·없는 주소)에만 언어 전환 표시 — 사용자 페이지 디자인은 건드리지 않음
    if (window.ABi18n) { var lw = document.createElement("div"); lw.className = "ab-langbar"; lw.appendChild(window.ABi18n.toggle("ab-lang")); main.appendChild(lw); }
    return main;
  }

  var handle = handleFromLocation();
  if (!handle) { message("AiRBorN", T("dark · minimal · link pages"), true); document.title = "AiRBorN"; return; }
  if (!HANDLE_RE.test(handle) || !pid) { message(T("페이지를 찾을 수 없습니다"), T("주소를 다시 확인해 주세요."), true); return; }

  var mediaPromise = null;
  function onMissing(kind, cb) {
    if (!mediaPromise) mediaPromise = getDoc("media/" + encodeURIComponent(handle)).catch(function () { return {}; });
    mediaPromise.then(function (m) { cb(window.AiRBorN.safeImg(m[kind]) || ""); });
  }

  // 느린 연결: 0.6초가 지나도 응답이 없으면 불러오는 중 표시 (빈 화면 방지)
  var loadingTimer = setTimeout(function () { if (!root.firstChild) { var lp = document.createElement("p"); lp.className = "empty-page"; lp.id = "ab-loading"; lp.textContent = T("불러오는 중…"); root.appendChild(lp); } }, 600);
  getDoc("pages/" + encodeURIComponent(handle))
    .then(function (page) {
      clearTimeout(loadingTimer);
      if (!page.published || page.active === false) throw new Error("unpublished");
      root.setAttribute("translate", "no"); root.setAttribute("lang", "");  // 사용자 글: 자동 번역·잘못된 언어 표시 방지
      window.AiRBorN.render(root, page, { base: base, handle: handle, root: ROOT_PATH, onMissing: onMissing });
      document.title = ((page.profile && page.profile.name) || handle) + " · AiRBorN";
    })
    .catch(function (err) {
      clearTimeout(loadingTimer);
      // 네트워크 오류(오프라인·차단)와 '없는/비공개 페이지'를 구분해 안내
      if (err && err.network) {
        var main = message("AiRBorN", T("인터넷 연결을 확인한 뒤 다시 시도해 주세요."), false);
        var again = document.createElement("button"); again.type = "button"; again.className = "btn"; again.id = "ab-retry";
        var al = document.createElement("span"); al.className = "label"; al.textContent = T("다시 시도"); again.appendChild(al);
        again.addEventListener("click", function () { location.reload(); });
        var w = document.createElement("div"); w.className = "links"; w.appendChild(again);
        main.insertBefore(w, main.querySelector(".ab-foot"));
      }
      else message(T("페이지를 찾을 수 없습니다"), T("아직 공개되지 않았거나 없는 주소입니다. 내 페이지라면 편집 화면에서 Publish를 누르세요."), true);
      document.title = "AiRBorN";
    });
})();
