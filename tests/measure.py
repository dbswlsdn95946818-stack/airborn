#!/usr/bin/env python3
"""AiRBorN 효율 측정 — 같은 스크립트로 개선 전/후를 잰다.
python tests/measure.py <저장소 루트> <결과.json>

- 공개 페이지: 360·390·430 모바일 / PC 화면에서 첫 화면(스크롤 없이)에 완전히 보이는 링크 수, 대표 콘텐츠·이름·소개 표시 여부,
  요청 수·전송 용량, Firestore 읽기 수, 느린 4G(지연 150ms·1.6Mbps·CPU 4배 느림)에서 첫 링크가 보일 때까지 시간
- 편집기: 초대 링크로 들어와 링크 3개를 넣고 공개할 때까지 필요한 조작 수(클릭·입력), 모바일 편집 화면 길이
- 미리보기 = 실제 공개 화면 일치: 같은 데이터를 미리보기 틀과 공개 페이지로 그려 구조·글·스타일 비교
※ 크롬 에뮬레이션 측정. 실제 기기·실제 통신망 수치가 아님.
"""
import base64, functools, hashlib, http.server, io, json, os, re, shutil, socketserver, subprocess, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = os.path.abspath(sys.argv[1]); OUTF = sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
CHROME = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None

def photo(color, size):
    im = Image.new("RGB", size, color)
    for x in range(0, size[0], 7):  # 압축이 너무 잘 되지 않도록 무늬
        for y in range(0, size[1], 11):
            im.putpixel((x, y), ((x * 3) % 255, (y * 5) % 255, (x + y) % 255))
    b = io.BytesIO(); im.save(b, "WEBP", quality=80)
    return "data:image/webp;base64," + base64.b64encode(b.getvalue()).decode()
def mid(du):
    return hashlib.sha256(du.encode()).hexdigest()[:12] + ".webp"

seed = json.load(open(os.path.join(ROOT, "site", "seed", "silvrki.json"), encoding="utf-8"))
AV, CV = seed["profile"]["avatar"], seed["featured"]["image"]
AV2, CV2 = photo((40, 60, 70), (320, 320)), photo((90, 40, 60), (1200, 900))
STYLE = {"bg": "#060807", "bg2": "#060807", "text": "#d6dedb", "accent": "#3fe0a8", "button": "glass", "shape": "rounded", "glow": True, "overlay": 60}
L = lambda n: [{"id": f"l{i}", "title": t, "url": u, "enabled": True, "order": i + 1} for i, (t, u) in enumerate([
    ("Instagram", "https://instagram.com/x"), ("SoundCloud", "https://soundcloud.com/x"), ("YouTube", "https://youtube.com/@x"),
    ("Spotify", "https://open.spotify.com/artist/x"), ("TikTok", "https://tiktok.com/@x"), ("Discord", "https://discord.gg/x"),
    ("Bandcamp", "https://x.bandcamp.com"), ("Website", "https://example.com")][:n])]
PAGES = {
    "silvrki": {"owner": "op", "published": True, "active": True, "profile": {"name": "SILVER LAKE", "bio": seed["profile"]["bio"]},
                "featured": {k: v for k, v in seed["featured"].items() if k != "image"}, "links": seed["links"], "style": STYLE,
                "media": {"avatar": mid(AV), "cover": mid(CV), "bg": ""}},
    "artist8": {"owner": "u1", "published": True, "active": True, "profile": {"name": "Mina Park", "bio": "Producer · DJ based in Seoul.\nNew single out now."},
                "featured": {"enabled": True, "title": "New single — Halfway", "subtitle": "Out now on all platforms", "url": "https://open.spotify.com/track/x"},
                "links": L(8), "style": STYLE, "media": {"avatar": mid(AV2), "cover": mid(CV2), "bg": ""}},
}
MEDIA = {"silvrki": {"avatar": AV, "cover": CV, "bg": ""}, "artist8": {"avatar": AV2, "cover": CV2, "bg": ""}}
# 빌드가 정적 이미지를 만들 수 있도록 빌드 캐시에 원본을 넣어 둠
work = tempfile.mkdtemp()
for d in ("site", "tools"): shutil.copytree(os.path.join(ROOT, d), os.path.join(work, d))
cache = os.path.join(work, ".cache", "media"); os.makedirs(cache)
for h, m in MEDIA.items():
    for k, du in m.items():
        if du: open(os.path.join(cache, mid(du) if h == "artist8" else PAGES[h]["media"][k]), "wb").write(base64.b64decode(du.split(",", 1)[1]))
fix = os.path.join(work, "pages.json"); json.dump(PAGES, open(fix, "w"))
r = subprocess.run([sys.executable, os.path.join(work, "tools", "build_site.py"), "--fixture", fix], cwd=work,
                   env=dict(os.environ, AB_SITE_URL="https://example.github.io/airborn/"), capture_output=True, text=True)
assert r.returncode == 0, r.stdout + r.stderr
SITE = os.path.join(work, "_site")

def enc(v):
    if isinstance(v, bool): return {"booleanValue": v}
    if isinstance(v, int): return {"integerValue": str(v)}
    if isinstance(v, str): return {"stringValue": v}
    if isinstance(v, list): return {"arrayValue": {"values": [enc(x) for x in v]}}
    if isinstance(v, dict): return {"mapValue": {"fields": {k: enc(x) for k, x in v.items()}}}
    return {"nullValue": None}

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header("Cache-Control", "max-age=600"); super().end_headers()
    def translate_path(self, path):
        p = path.split("?", 1)[0]
        if p.startswith("/airborn/"): p = p[len("/airborn"):]
        return super().translate_path(p)
httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), functools.partial(H, directory=SITE))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{httpd.server_address[1]}/airborn/"
MOCK = open(os.path.join(HERE, "mock-store.js"), encoding="utf-8").read()

def fs_route(route):
    time.sleep(0.25)  # Firestore 응답 지연(실측 평균에 가까운 값)
    url = route.request.url.split("?")[0]
    m = re.search(r"/documents/(pages|media)/([^/?]+)$", url)
    col, h = (m.group(1), m.group(2)) if m else ("", "")
    p = PAGES.get(h)
    if not p: return route.fulfill(status=403, body="{}", content_type="application/json")
    doc = p if col == "pages" else MEDIA.get(h, {})
    route.fulfill(status=200, content_type="application/json", body=json.dumps({"fields": {k: enc(v) for k, v in doc.items()}}))

VIEWS = {"360": (360, 640), "390": (390, 844), "430": (430, 932), "pc": (1280, 800)}
UA_M = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
out = {"repo": subprocess.run(["git", "-C", ROOT, "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip(), "public": {}, "editor": {}, "match": {}}

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()
    for h in PAGES:
        for vn, (w, hh) in VIEWS.items():
            mobile = vn != "pc"
            ctx = b.new_context(viewport={"width": w, "height": hh}, device_scale_factor=2, is_mobile=mobile, has_touch=mobile, user_agent=UA_M if mobile else None)
            ctx.add_init_script("try{localStorage.setItem('ab-lang','en')}catch(e){}")
            # 첫 링크가 화면 DOM 에 생긴 시각(페이지 안 시계, 이동 시작 기준)
            ctx.add_init_script("new MutationObserver((m, o) => { if (document.querySelector('a.btn')) { window.__firstLink = performance.now(); o.disconnect(); } }).observe(document, {childList: true, subtree: true});")
            ctx.route("https://firestore.googleapis.com/**", fs_route)
            pg = ctx.new_page()
            reqs, size, fs = [], [0], [0]
            pg.on("request", lambda q: reqs.append(q.url))
            def on_resp(resp):
                try: size[0] += len(resp.body())
                except Exception: pass
                if "firestore.googleapis.com" in resp.url: fs[0] += 1
            pg.on("response", on_resp)
            cdp = ctx.new_cdp_session(pg)
            if mobile:
                cdp.send("Network.enable"); cdp.send("Network.emulateNetworkConditions", {"offline": False, "latency": 150, "downloadThroughput": 1.6e6 / 8, "uploadThroughput": 750e3 / 8})
                cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
            t0 = time.time()
            pg.goto(BASE + h + "/", wait_until="commit")
            pg.wait_for_selector("a.btn", state="visible", timeout=30000)
            t_link = time.time() - t0
            pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(1200)  # 등장 애니메이션 끝까지
            t_all = time.time() - t0
            info = pg.evaluate("""() => { const H = innerHeight, vis = e => { if (!e) return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= H; };
              const btns = [...document.querySelectorAll('a.btn')];
              const card = document.querySelector('.card, .feat');
              return { linksTotal: btns.length, linksAboveFold: btns.filter(vis).length,
                featuredVisible: !!card && card.getBoundingClientRect().top < H && card.getBoundingClientRect().bottom > 0,
                featuredFully: vis(card), nameVisible: vis(document.querySelector('.name')), bioVisible: vis(document.querySelector('.bio')),
                firstLinkTop: btns[0] ? Math.round(btns[0].getBoundingClientRect().top) : null,
                heroHeight: Math.round((document.querySelector('.hero') || {getBoundingClientRect: () => ({height: 0})}).getBoundingClientRect().height),
                featuredHeight: card ? Math.round(card.getBoundingClientRect().height) : 0,
                btnHeights: [...new Set(btns.map(b => Math.round(b.getBoundingClientRect().height)))],
                docHeight: document.documentElement.scrollHeight, hScroll: document.documentElement.scrollWidth > innerWidth + 1,
                imgsLazy: [...document.querySelectorAll('img')].map(i => i.loading || 'eager') } }""")
            pt = pg.evaluate("() => ({ firstLinkMs: Math.round(window.__firstLink || 0), fcpMs: Math.round((performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0) })")
            info.update(pt)
            info.update({"requests": len(reqs), "bytes": size[0], "firestoreReads": fs[0], "timeToFirstLinkSec": round(t_link, 2), "timeToIdleSec": round(t_all, 2)})
            # 원하는 링크(마지막 링크)까지: 첫 화면에 있으면 탭 1번, 아니면 스크롤+탭
            info["tapsToLastLink"] = 1 if info["linksAboveFold"] >= info["linksTotal"] else 2
            pg.screenshot(path=os.path.join(os.path.dirname(OUTF), f"shot-{os.path.basename(OUTF).split('.')[0]}-{h}-{vn}.png"))
            out["public"][f"{h}@{vn}"] = info
            ctx.close()

    # ---- 편집기: 초대 → 링크 3개 → 공개까지 조작 수 ----
    ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent=UA_M)
    ctx.add_init_script("try{localStorage.setItem('ab-lang','en')}catch(e){}")
    ctx.route(re.compile(r".*/store\.js(\?.*)?$"), lambda route: route.fulfill(status=200, content_type="text/javascript", body=MOCK))
    pg = ctx.new_page()
    st = {"users": {}, "pages": {}, "media": {}, "invites": {"welcome01": {"active": True, "expiresAt": int(time.time() * 1000) + 864e5}},
          "auth": None, "nextAuth": {"uid": "n1", "email": "n@example.com", "name": "Newbie"}, "operator": False, "calls": []}
    pg.add_init_script("if(!sessionStorage.getItem('s')){localStorage.setItem('ab-mock'," + json.dumps(json.dumps(st)) + ");sessionStorage.setItem('s','1')}")
    acts = {"click": 0, "type": 0}
    def click(loc): acts["click"] += 1; loc.click(); pg.wait_for_timeout(250)
    def type_(loc, v): acts["type"] += 1; loc.fill(v); pg.wait_for_timeout(60)
    t0 = time.time()
    pg.goto(BASE + "edit/?invite=welcome01", wait_until="networkidle")
    click(pg.locator("#btn-login"))
    type_(pg.locator("input").nth(1), "newbie")
    click(pg.locator("#btn-request")); pg.wait_for_timeout(600)
    ed_height = pg.evaluate("document.documentElement.scrollHeight")
    # 소개 한 줄
    type_(pg.locator("textarea").first, "Producer from Seoul")
    for i, (t, u) in enumerate([("Instagram", "https://instagram.com/n"), ("SoundCloud", "https://soundcloud.com/n"), ("YouTube", "https://youtube.com/@n")]):
        add = pg.locator("#btn-add-link") if pg.locator("#btn-add-link").count() else pg.get_by_role("button", name="+ Add link")
        click(add)
        row = pg.locator(".ed-link").nth(i)
        type_(row.locator("input[type=text]").first, t); type_(row.locator("input[type=url]").first, u)
    # 공개
    if pg.locator("#btn-publish").count():
        click(pg.locator("#btn-publish"))
    else:
        click(pg.locator(".ed-toggle.big input")); click(pg.locator("#btn-save"))
    pg.wait_for_timeout(700)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    pub = s["pages"].get("newbie", {})
    out["editor"] = {"clicks": acts["click"], "inputs": acts["type"], "total": acts["click"] + acts["type"],
                     "published": bool(pub.get("published")) and len(pub.get("links", [])) == 3,
                     "editorScrollHeightMobile": ed_height, "scriptedSeconds": round(time.time() - t0, 1)}
    # ---- 미리보기 = 공개 화면 ----
    sig_js = """() => { const r = document.querySelector('main.wrap'); if (!r) return null;
      return [...r.querySelectorAll('*')].filter(e => e.children.length === 0 || e.matches('a,img,section,header')).map(e => {
        const c = getComputedStyle(e); return [e.tagName, (e.className && e.className.baseVal === undefined ? e.className : '').replace(/\\bfade\\b/g,'').trim(),
        (e.textContent || '').trim().slice(0, 40), c.color, c.fontSize, c.borderRadius]; }); }"""
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(900)
    pv = pg.frame_locator(".ed-frame").locator("body"); pg.wait_for_timeout(500)
    frame = [f for f in pg.frames if f.url.endswith("preview.html") or "preview.html?" in f.url][0]
    a = frame.evaluate(sig_js)
    pg2 = ctx.new_page()
    ctx.route("https://firestore.googleapis.com/**", fs_route)
    PAGES["newbie"] = {**pub, "published": True, "active": True}
    pg2.goto(BASE + "?u=newbie", wait_until="networkidle"); pg2.wait_for_timeout(1200)
    bsig = pg2.evaluate(sig_js)
    same = a == bsig
    diff = [] if same else [(x, y) for x, y in zip(a or [], bsig or []) if x != y][:5]
    out["match"] = {"sameStructureTextStyle": same, "previewNodes": len(a or []), "publicNodes": len(bsig or []), "firstDiffs": diff}
    b.close()
json.dump(out, open(OUTF, "w"), indent=1, ensure_ascii=False)
print(json.dumps(out, indent=1, ensure_ascii=False)[:4000])
