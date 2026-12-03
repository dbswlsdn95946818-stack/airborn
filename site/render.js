/* AiRBorN template renderer (v2) — shared by public pages and the editor preview.
 * Users control CONTENT and STYLE VALUES (colors, background, button look).
 * The template structure and the AiRBorN badge/footer are created here, from code:
 *  - brand text is a constant, never read from data
 *  - brand elements carry their own fixed background + colors (!important in CSS),
 *    so no user color/background can hide them
 */
(function () {
  "use strict";
  function tr(k) { return window.ABi18n ? window.ABi18n.t(k) : k; }  // 화면 문구만 번역 (사용자 글은 번역하지 않음)

  var BRAND = "AiRBorN";
  var HEX = /^#[0-9a-fA-F]{6}$/;
  var MEDIA_ID = /^[a-f0-9]{8,16}\.(webp|jpg|png)$/;
  var DEFAULT_STYLE = { bg: "#060807", bg2: "#060807", text: "#d6dedb", accent: "#3fe0a8", button: "glass", shape: "rounded", glow: true, overlay: 60, template: "minimal" };
  /** 템플릿 = 값 묶음 + 글꼴 처리 (구조·브랜드는 고정). Minimal = 기존 SILVER LAKE */
  var TEMPLATES = {
    minimal: { style: { bg: "#060807", bg2: "#060807", text: "#d6dedb", accent: "#3fe0a8", button: "glass", shape: "rounded", glow: true }, featured: "large" },
    artist:  { style: { bg: "#07060b", bg2: "#140c1f", text: "#ece6f5", accent: "#c3a6ff", button: "glass", shape: "pill", glow: true }, featured: "large" },
    clean:   { style: { bg: "#f5f6f5", bg2: "#e9ecea", text: "#151a19", accent: "#151a19", button: "solid", shape: "rounded", glow: false }, featured: "card" }
  };
  var FEATURED_LAYOUTS = ["large", "card", "button"];
  var ACCENTS = { emerald: "#3fe0a8", silver: "#d6dedb", ice: "#8fd3ff", violet: "#b9a4ff", rose: "#ff9ec7", amber: "#ffc46b", mint: "#9ff0d4", white: "#f2f4f3" };
  var PRESETS = {
    "silver lake": { bg: "#060807", bg2: "#060807", text: "#d6dedb", accent: "#3fe0a8" },
    "midnight":    { bg: "#05070d", bg2: "#0c1222", text: "#d8def0", accent: "#8fd3ff" },
    "violet haze": { bg: "#08060d", bg2: "#140c22", text: "#e2dcf2", accent: "#b9a4ff" },
    "ember":       { bg: "#0b0706", bg2: "#1a0e08", text: "#f0e2d6", accent: "#ffc46b" },
    "rose dusk":   { bg: "#0b0608", bg2: "#1c0c14", text: "#f2dce6", accent: "#ff9ec7" },
    "fog":         { bg: "#e9ecea", bg2: "#cfd5d2", text: "#1c2321", accent: "#0b6b4f" }
  };

  var ICONS = {
    wave: '<path d="M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h-2"/>',
    frame: '<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r=".6" fill="currentColor"/>',
    play: '<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9.2v5.6l4.6-2.8z" fill="currentColor" stroke="none"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01" stroke-width="2.4"/>',
    note: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
    pad: '<rect x="2.5" y="7" width="19" height="10" rx="5"/><path d="M7 10.5v3M5.5 12h3M16 11h.01M18 13h.01"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
  };
  var HOST_ICON = [
    [/soundcloud\.com$/, "wave"], [/(^|\.)instagram\.com$/, "frame"], [/tiktok\.com$/, "play"],
    [/(youtube\.com|youtu\.be)$/, "play"], [/(discord\.gg|discord\.com)$/, "chat"],
    [/(spotify\.com|music\.apple\.com|bandcamp\.com|melon\.com)$/, "note"], [/(twitch\.tv|steamcommunity\.com)$/, "pad"]
  ];

  function safeUrl(u) {
    if (typeof u !== "string" || !u) return "";
    try { var x = new URL(u); return x.protocol === "https:" ? x.href : ""; } catch (e) { return ""; }
  }
  function safeImg(u) {
    if (typeof u !== "string" || !u) return "";
    if (/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(u)) return u;
    return safeUrl(u);
  }
  function iconFor(url) {
    var h; try { h = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return "link"; }
    for (var i = 0; i < HOST_ICON.length; i++) if (HOST_ICON[i][0].test(h)) return HOST_ICON[i][1];
    return "link";
  }
  function svg(paths, cls) {
    return '<svg class="' + cls + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + "</svg>";
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function clip(s, n) { s = typeof s === "string" ? s : ""; return s.length > n ? s.slice(0, n) : s; }
  /** WCAG 대비 */
  function lum(hex) {
    return [1, 3, 5].map(function (i) { var c = parseInt(hex.substr(i, 2), 16) / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); })
      .reduce(function (a, c, i) { return a + c * [0.2126, 0.7152, 0.0722][i]; }, 0);
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function mix(a, b) { return "#" + [1, 3, 5].map(function (i) { return ("0" + Math.round((parseInt(a.substr(i, 2), 16) + parseInt(b.substr(i, 2), 16)) / 2).toString(16)).slice(-2); }).join(""); }
  /** 표시용 글자색: 저장값은 그대로 두고, 배경과 대비가 4.5:1 미만이면 읽히는 색으로 바꿔 보여 줌 */
  function readable(text, bg, bg2) {
    // 그라데이션은 위·아래 두 색 모두에서 읽혀야 함 → 가장 나쁜 쪽 대비로 판단
    var worst = function (c) { return Math.min(contrast(c, bg), contrast(c, bg2 || bg)); };
    if (worst(text) >= 4.5) return text;
    var best = text;
    ["#f2f4f3", "#111615"].forEach(function (c) { if (worst(c) > worst(best)) best = c; });
    return best;
  }
  function rgb(hex) { return [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }).join(", "); }

  /** v1(accent 이름) → v2(직접 색) 호환 */
  function normStyle(s) {
    s = s || {};
    var o = {};
    for (var k in DEFAULT_STYLE) o[k] = DEFAULT_STYLE[k];
    if (typeof s.accent === "string") o.accent = HEX.test(s.accent) ? s.accent : (ACCENTS[s.accent] || o.accent);
    ["bg", "bg2", "text"].forEach(function (k) { if (HEX.test(s[k] || "")) o[k] = s[k]; });
    if (["glass", "solid", "outline"].indexOf(s.button) > -1) o.button = s.button;
    if (["rounded", "pill", "square"].indexOf(s.shape) > -1) o.shape = s.shape;
    if (typeof s.glow === "boolean") o.glow = s.glow;
    if (typeof s.overlay === "number" && s.overlay >= 0 && s.overlay <= 90) o.overlay = Math.round(s.overlay);
    if (TEMPLATES[s.template]) o.template = s.template;
    return o;
  }

  function applyStyle(style, bgUrl) {
    var s = normStyle(style), r = document.documentElement.style, b = document.body;
    // 배경 사진이 있으면 어둡게 덮은 위에 글이 놓이므로 어두운 배경 기준으로 판단
    var dark = bgUrl && s.overlay >= 40, bgRef = dark ? "#0b0b0b" : mix(s.bg, s.bg2);
    var text = dark ? readable(s.text, bgRef) : readable(s.text, s.bg, s.bg2);
    r.setProperty("--bg", s.bg); r.setProperty("--bg2", s.bg2);
    r.setProperty("--silver", text); r.setProperty("--text-rgb", rgb(text));
    r.setProperty("--on-accent", contrast("#071510", s.accent) >= contrast("#f5f7f6", s.accent) ? "#071510" : "#f5f7f6");
    r.setProperty("--emerald", s.accent); r.setProperty("--em-rgb", rgb(s.accent));
    r.setProperty("--overlay", String(s.overlay / 100));
    ["btn-glass", "btn-solid", "btn-outline", "shape-rounded", "shape-pill", "shape-square", "tpl-minimal", "tpl-artist", "tpl-clean"].forEach(function (c) { b.classList.remove(c); });
    b.classList.add("btn-" + s.button, "shape-" + s.shape, "tpl-" + s.template, "ab-themed");
    b.classList.toggle("light-ui", lum(bgRef) > 0.4);
    b.classList.toggle("no-glow", !s.glow);
    b.classList.toggle("has-bg-image", !!bgUrl);
    if (bgUrl) b.style.setProperty("--bg-image", 'url("' + bgUrl.replace(/["\\]/g, "") + '")');
    else b.style.removeProperty("--bg-image");
    return s;
  }

  /** 이미지 주소 결정: ① 편집기 미리보기 데이터 ② v1 인라인 ③ 정적 캐시(/airborn/<h>/m/<id>) → 실패 시 opts.onMissing() */
  function imageSrc(kind, page, opts) {
    var m = opts.media || {};
    if (safeImg(m[kind])) return safeImg(m[kind]);
    var legacy = kind === "avatar" ? (page.profile || {}).avatar : kind === "cover" ? (page.featured || {}).image : "";
    if (safeImg(legacy)) return safeImg(legacy);
    var id = (page.media || {})[kind];
    if (opts.handle && MEDIA_ID.test(id || "")) return (opts.root || "/airborn/") + opts.handle + "/m/" + id;
    return "";
  }
  function withFallback(img, kind, opts) {
    img.addEventListener("error", function once() {
      img.removeEventListener("error", once);
      if (opts.onMissing) opts.onMissing(kind, function (url) { if (url) img.src = url; else img.removeAttribute("src"); });
    });
  }

  function brandBadge() {
    var wrap = el("div", "ab-badge");
    var s = el("span", null, BRAND);
    s.setAttribute("data-brand", "airborn");
    wrap.appendChild(s);
    return wrap;
  }
  function brandFooter() {
    var f = el("footer", "ab-foot");
    f.setAttribute("data-brand", "airborn");
    var pill = el("span", "ab-foot-pill");
    pill.appendChild(document.createTextNode("powered by "));
    pill.appendChild(el("b", null, BRAND));
    f.appendChild(pill);
    return f;
  }

  /**
   * render(root, page, opts)
   *  opts: preview(bool) · handle · root("/airborn/") · base(assets prefix) · media{avatar,cover,bg}(data URLs, editor) · onMissing(kind, cb)
   */
  function render(root, page, opts) {
    opts = opts || {};
    page = page || {};
    var p = page.profile || {};
    var bgUrl = imageSrc("bg", page, opts);
    if (bgUrl && !/^data:/.test(bgUrl) && opts.onMissing) {  // 정적 배경 이미지 존재 확인 → 없으면 원본 데이터
      var probe = new Image();
      probe.onerror = function () { opts.onMissing("bg", function (u) { if (u) applyStyle(page.style, u); }); };
      probe.src = bgUrl;
    }
    applyStyle(page.style, bgUrl);
    root.innerHTML = "";

    var lake = el("div", "lake"); lake.setAttribute("aria-hidden", "true");
    var main = el("main", "wrap");
    main.appendChild(brandBadge());

    var hero = el("header", "hero");
    var av = el("img", "mark");
    av.alt = ""; av.width = 64; av.height = 64; av.decoding = "async";
    try { av.setAttribute("fetchpriority", "high"); } catch (e) {}
    var avSrc = imageSrc("avatar", page, opts);
    if (avSrc) { withFallback(av, "avatar", opts); av.src = avSrc; }
    else av.src = (opts.base || "") + "assets/default-avatar.svg";
    hero.appendChild(av);
    hero.appendChild(el("h1", "name", clip(p.name, 40) || "Untitled"));
    if (p.bio) {
      var bio = el("p", "bio", clip(p.bio, 200));
      hero.appendChild(bio);
      // 3줄 넘으면 접어 두고 탭하면 펼침 (글은 바꾸지 않음)
      if (!opts.full) {
        // 화면에 보일 때(숨겨진 미리보기 탭 포함)·회전할 때마다 다시 재서 3줄 넘을 때만 '더 보기'
        var opened = false;
        var check = function () {
          if (opened || !bio.clientHeight) return;
          var over = bio.scrollHeight > bio.clientHeight + 2;
          bio.classList.toggle("more", over);
          if (over) { bio.tabIndex = 0; bio.setAttribute("role", "button"); bio.setAttribute("aria-expanded", "false"); }
          else { bio.removeAttribute("tabindex"); bio.removeAttribute("role"); bio.removeAttribute("aria-expanded"); }
        };
        var open = function () { if (!bio.classList.contains("more")) return; opened = true; bio.classList.remove("clamp", "more"); bio.removeAttribute("role"); bio.removeAttribute("tabindex"); bio.setAttribute("aria-expanded", "true"); };
        bio.addEventListener("click", open); bio.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
        if (window.ResizeObserver) new ResizeObserver(check).observe(bio); else setTimeout(check, 0);
      }
      if (!opts.full) bio.classList.add("clamp");
    }
    main.appendChild(hero);

    var f = page.featured || {};
    var fImg = imageSrc("cover", page, opts), fUrl = safeUrl(f.url);
    var layout = FEATURED_LAYOUTS.indexOf(f.layout) > -1 ? f.layout : (TEMPLATES[(page.style || {}).template] || TEMPLATES.minimal).featured;
    if (layout === "button" && !fUrl) layout = "card";  // 눌러도 아무 일 없는 버튼 모양은 만들지 않음
    if (f.enabled !== false && (fImg || f.title)) {
      var fs = el("section", "featured f-" + layout);
      if (layout === "button") {  // 일반 버튼: 링크 버튼과 같은 모양 + 강조
        var fb = el(fUrl ? "a" : "div", "btn hl feat" + (fUrl ? "" : " no-link"));
        if (fUrl) { fb.href = fUrl; fb.target = "_blank"; fb.rel = "noopener noreferrer"; fb.dataset.id = "featured"; }
        fb.innerHTML = svg(ICONS[fUrl ? iconFor(fUrl) : "note"], "ic");
        var fl = el("span", "label", clip(f.title, 60) || clip(f.subtitle, 80) || (function () { try { return new URL(fUrl).hostname; } catch (e) { return "Link"; } })());
        fb.appendChild(fl);
        fs.appendChild(fb);
      } else {
        var card = el(fUrl ? "a" : "div", "card feat" + (fUrl ? "" : " no-link") + (layout === "card" ? " small" : ""));
        if (fUrl) { card.href = fUrl; card.target = "_blank"; card.rel = "noopener noreferrer"; card.dataset.id = "featured"; }
        if (fImg) {
          var im = el("img", "art"); im.alt = ""; im.loading = "lazy"; im.decoding = "async";
          im.width = layout === "card" ? 64 : 800; im.height = layout === "card" ? 64 : 400;
          withFallback(im, "cover", opts); im.src = fImg; card.appendChild(im);
        } else card.appendChild(el("div", "art gen"));
        var meta = el("div", "meta");
        if (f.title) meta.appendChild(el("div", "title", clip(f.title, 60)));
        if (f.subtitle) meta.appendChild(el("div", "sub", clip(f.subtitle, 80)));
        card.appendChild(meta);
        fs.appendChild(card);
      }
      main.appendChild(fs);
    }

    var links = (Array.isArray(page.links) ? page.links : []).slice(0, 30)
      .filter(function (l) { return l && l.enabled !== false && (safeUrl(l.url) || opts.preview); })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    if (links.length) {
      var sec = el("section", "sec"); var list = el("div", "links");
      links.forEach(function (l) {
        var href = safeUrl(l.url);
        var a = el("a", "btn" + (href ? "" : " pending") + (l.highlight === true ? " hl" : ""));
        if (href) { a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; }
        a.dataset.id = clip(String(l.id || ""), 40);
        a.innerHTML = svg(ICONS[iconFor(href)], "ic");
        var lab = el("span", "label", clip(l.title, 60) || (href ? new URL(href).hostname : "Link"));
        if (!href) lab.appendChild(el("small", null, tr("URL 필요")));
        a.appendChild(lab);
        a.insertAdjacentHTML("beforeend", '<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>');
        list.appendChild(a);
      });
      sec.appendChild(list); main.appendChild(sec);
    } else if (opts.preview) {
      main.appendChild(el("p", "empty-page", tr("링크를 추가하면 여기에 표시됩니다")));
    }

    main.appendChild(brandFooter());
    root.appendChild(lake);
    root.appendChild(main);

    // 등장 효과는 짧게, 앞쪽 몇 개만 (링크가 늦게 보이지 않게)
    var i = 0;
    main.querySelectorAll(".ab-badge, .hero, .feat, .btn").forEach(function (n) {
      if (i < 6) { n.classList.add("fade"); n.style.setProperty("--i", i++); }
    });
    return main;
  }

  window.AiRBorN = { render: render, normStyle: normStyle, DEFAULT_STYLE: DEFAULT_STYLE, ACCENTS: ACCENTS, PRESETS: PRESETS,
    TEMPLATES: TEMPLATES, FEATURED_LAYOUTS: FEATURED_LAYOUTS, contrast: contrast, readable: readable, mix: mix,
    safeUrl: safeUrl, safeImg: safeImg, iconFor: iconFor, BRAND: BRAND, MEDIA_ID: MEDIA_ID };
})();
