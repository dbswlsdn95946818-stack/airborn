/* AiRBorN public page: resolve handle → read published page (Firestore REST, read-only) → render template.
 * Images load from the static copy on GitHub Pages first (built every 15 min); only if missing
 * is the separate media document read from Firestore (keeps Firestore egress inside the free tier). */
(function () {
  "use strict";
  var cfg = window.AB_CONFIG || {};
  var pid = (cfg.firebase || {}).projectId;
  var ROOT_PATH = cfg.base || "/airborn/";
  var root = document.getElementById("root");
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
    return fetch(DOCS + path, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (d) { return decFields(d.fields || {}); });
  }

  function message(title, text, withCta) {
    var main = window.AiRBorN.render(root, { profile: { name: title, bio: text }, links: [], style: {} }, { base: base });
    if (withCta) {
      var a = document.createElement("a");
      a.className = "btn"; a.href = base + "edit/";
      var l = document.createElement("span"); l.className = "label"; l.textContent = "내 페이지 만들기 · 로그인";
      a.appendChild(l);
      var wrap = document.createElement("div"); wrap.className = "links"; wrap.appendChild(a);
      main.insertBefore(wrap, main.querySelector(".ab-foot"));
    }
  }

  var handle = handleFromLocation();
  if (!handle) { message("AiRBorN", "dark · minimal · link pages", true); document.title = "AiRBorN"; return; }
  if (!HANDLE_RE.test(handle) || !pid) { message("페이지를 찾을 수 없습니다", "주소를 다시 확인해 주세요."); return; }

  var mediaPromise = null;
  function onMissing(kind, cb) {
    if (!mediaPromise) mediaPromise = getDoc("media/" + encodeURIComponent(handle)).catch(function () { return {}; });
    mediaPromise.then(function (m) { cb(window.AiRBorN.safeImg(m[kind]) || ""); });
  }

  getDoc("pages/" + encodeURIComponent(handle))
    .then(function (page) {
      if (!page.published || page.active === false) throw new Error("unpublished");
      window.AiRBorN.render(root, page, { base: base, handle: handle, root: ROOT_PATH, onMissing: onMissing });
      document.title = ((page.profile && page.profile.name) || handle) + " · AiRBorN";
    })
    .catch(function () { message("페이지를 찾을 수 없습니다", "비공개이거나 없는 페이지입니다."); document.title = "AiRBorN"; });
})();
