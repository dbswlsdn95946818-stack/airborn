/* AiRBorN template renderer — shared by public pages and the editor preview.
 * Users control CONTENT only (profile, featured image, links, accent preset).
 * The AiRBorN badge and footer are created here, from code, with fixed styling:
 * nothing in user data can change, hide or replace them.
 */
(function () {
  "use strict";

  var BRAND = "AiRBorN"; // fixed — not read from data

  var ACCENTS = {
    emerald: "#3fe0a8", silver: "#d6dedb", ice: "#8fd3ff", violet: "#b9a4ff",
    rose: "#ff9ec7", amber: "#ffc46b", mint: "#9ff0d4", white: "#f2f4f3"
  };

  var ICONS = {
    wave: '<path d="M2 12h2M6 8v8M10 5v14M14 8v8M18 10v4M22 12h-2"/>',
    disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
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
    try { var h = new URL(url).hostname.replace(/^www\./, ""); }
    catch (e) { return "link"; }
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

  function applyStyle(style) {
    style = style || {};
    var hex = ACCENTS[style.accent] || ACCENTS.emerald;
    var r = document.documentElement.style;
    r.setProperty("--emerald", hex);
    r.setProperty("--em-rgb", [1, 3, 5].map(function (i) { return parseInt(hex.substr(i, 2), 16); }).join(", "));
    document.body.classList.toggle("no-glow", style.glow === false);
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
    f.appendChild(document.createTextNode("powered by "));
    f.appendChild(el("b", null, BRAND));
    return f;
  }

  /**
   * render(root, page, opts)
   *  page: { profile:{name,bio,avatar}, featured:{title,subtitle,url,image,enabled}, links:[{id,title,url,enabled,order}], style:{accent,glow} }
   *  opts.preview: show links without URL as dashed placeholders (editor only)
   */
  function render(root, page, opts) {
    opts = opts || {};
    page = page || {};
    var p = page.profile || {};
    applyStyle(page.style);
    root.innerHTML = "";

    var lake = el("div", "lake"); lake.setAttribute("aria-hidden", "true");
    var main = el("main", "wrap");
    main.appendChild(brandBadge());

    var hero = el("header", "hero");
    var av = el("img", "mark");
    av.alt = ""; av.width = 72; av.height = 72;
    av.src = safeImg(p.avatar) || (opts.base || "") + "assets/default-avatar.svg";
    hero.appendChild(av);
    hero.appendChild(el("h1", "name", clip(p.name, 40) || "Untitled"));
    if (p.bio) hero.appendChild(el("p", "bio", clip(p.bio, 200)));
    main.appendChild(hero);

    var f = page.featured || {};
    var fImg = safeImg(f.image), fUrl = safeUrl(f.url);
    if (f.enabled !== false && (fImg || f.title)) {
      var card = el(fUrl ? "a" : "div", "card" + (fUrl ? "" : " no-link"));
      if (fUrl) { card.href = fUrl; card.target = "_blank"; card.rel = "noopener noreferrer"; card.dataset.id = "featured"; }
      if (fImg) { var im = el("img", "art"); im.src = fImg; im.alt = ""; im.loading = "lazy"; card.appendChild(im); }
      else card.appendChild(el("div", "art gen"));
      var meta = el("div", "meta");
      if (f.title) meta.appendChild(el("div", "title", clip(f.title, 60)));
      if (f.subtitle) meta.appendChild(el("div", "sub", clip(f.subtitle, 80)));
      card.appendChild(meta);
      var fs = el("section", "featured"); fs.appendChild(card);
      main.appendChild(fs);
    }

    var links = (Array.isArray(page.links) ? page.links : []).slice(0, 30)
      .filter(function (l) { return l && l.enabled !== false && (safeUrl(l.url) || opts.preview); })
      .sort(function (a, b) { return (a.order || 0) - (b.order || 0); });
    if (links.length) {
      var sec = el("section", "sec"); var list = el("div", "links");
      links.forEach(function (l) {
        var href = safeUrl(l.url);
        var a = el("a", "btn" + (href ? "" : " pending"));
        if (href) { a.href = href; a.target = "_blank"; a.rel = "noopener noreferrer"; }
        a.dataset.id = clip(String(l.id || ""), 40);
        a.innerHTML = svg(ICONS[iconFor(href)], "ic");
        var lab = el("span", "label", clip(l.title, 60) || (href ? new URL(href).hostname : "Link"));
        if (!href) lab.appendChild(el("small", null, "URL 필요"));
        a.appendChild(lab);
        a.insertAdjacentHTML("beforeend", '<svg class="arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>');
        list.appendChild(a);
      });
      sec.appendChild(list); main.appendChild(sec);
    } else if (opts.preview) {
      main.appendChild(el("p", "empty-page", "링크를 추가하면 여기에 표시됩니다"));
    }

    main.appendChild(brandFooter());
    root.appendChild(lake);
    root.appendChild(main);

    // entrance animation (respects reduced motion via CSS)
    var i = 0;
    main.querySelectorAll(".ab-badge, .hero, .card, .btn, .ab-foot").forEach(function (n) {
      n.classList.add("fade"); n.style.setProperty("--i", i++);
    });
    return main;
  }

  window.AiRBorN = { render: render, ACCENTS: ACCENTS, safeUrl: safeUrl, safeImg: safeImg, iconFor: iconFor, BRAND: BRAND };
})();
