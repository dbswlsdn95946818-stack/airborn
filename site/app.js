/* AiRBorN public page: resolve handle → read published page (Firestore REST, read-only) → render template */
(function () {
  "use strict";
  var cfg = window.AB_CONFIG || {};
  var pid = (cfg.firebase || {}).projectId;
  var root = document.getElementById("root");
  var ds = document.body.dataset;
  var base = ds.base || "";                    // per-user static shells set "../"
  var HANDLE_RE = /^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$/;

  function handleFromLocation() {
    if (ds.handle) return ds.handle;
    var q = new URLSearchParams(location.search).get("u");
    return q ? q.toLowerCase() : "";
  }

  // Firestore REST typed value → plain JS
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

  function message(title, text, withCta) {
    root.innerHTML = "";
    var main = window.AiRBorN.render(root, { profile: { name: title, bio: text }, links: [], style: { accent: "silver" } }, { base: base });
    if (withCta) {
      var a = document.createElement("a");
      a.className = "btn"; a.href = base + "edit/";
      a.innerHTML = '<span class="label"></span>';
      a.firstChild.textContent = "내 페이지 만들기 · 로그인";
      var wrap = document.createElement("div"); wrap.className = "links"; wrap.appendChild(a);
      main.insertBefore(wrap, main.querySelector(".ab-foot"));
    }
  }

  var handle = handleFromLocation();
  if (!handle) { message("AiRBorN", "dark · minimal · link pages", true); document.title = "AiRBorN"; return; }
  if (!HANDLE_RE.test(handle) || !pid) { message("페이지를 찾을 수 없습니다", "주소를 다시 확인해 주세요."); return; }

  var url = "https://firestore.googleapis.com/v1/projects/" + encodeURIComponent(pid) +
            "/databases/(default)/documents/pages/" + encodeURIComponent(handle);
  fetch(url, { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (doc) {
      var page = decFields(doc.fields || {});
      if (!page.published || page.active === false) throw new Error("unpublished");
      window.AiRBorN.render(root, page, { base: base });
      var name = (page.profile && page.profile.name) || handle;
      document.title = name + " · AiRBorN";
    })
    .catch(function () { message("페이지를 찾을 수 없습니다", "비공개이거나 없는 페이지입니다."); });
})();
