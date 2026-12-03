#!/usr/bin/env python3
"""AiRBorN 자동 검증 (v2).  python tests/verify.py  → tests/report.md

Firebase 는 흉내 낸 데이터로 대체합니다 (공개 페이지: Firestore REST 응답 가로채기, 편집기·운영자: tests/mock-store.js).
보안 규칙의 실제 동작은 실 프로젝트 검증(tests/live_rules_report.md)에서 따로 확인합니다.
모바일 결과는 크롬 에뮬레이션입니다 (실제 기기와 구분).
"""
import base64, functools, hashlib, http.server, io, json, os, re, shutil, socketserver, subprocess, sys, tempfile, threading, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TESTS = os.path.join(ROOT, "tests")
SHOTS = os.path.join(TESTS, "shots")
results = []
G = "?"

def check(name, ok, detail=""):
    results.append((G, name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + f"[{G}] {name}" + (f" — {detail}" if detail else ""))

from playwright.sync_api import sync_playwright
from PIL import Image
CHROME = "/usr/bin/google-chrome" if os.path.exists("/usr/bin/google-chrome") else None

def data_url(color, size=(400, 300)):
    b = io.BytesIO(); Image.new("RGB", size, color).save(b, "WEBP", quality=80)
    return "data:image/webp;base64," + base64.b64encode(b.getvalue()).decode()
def mid(du):
    ext = "webp" if du.startswith("data:image/webp") else "png" if du.startswith("data:image/png") else "jpg"
    return hashlib.sha256(du.encode()).hexdigest()[:12] + "." + ext

seed = json.load(open(os.path.join(ROOT, "site", "seed", "silvrki.json"), encoding="utf-8"))
S_AV, S_CV = seed["profile"]["avatar"], seed["featured"]["image"]
V2 = {"bg": "#060807", "bg2": "#060807", "text": "#d6dedb", "accent": "#3fe0a8", "button": "glass", "shape": "rounded", "glow": True, "overlay": 60}
NOCACHE_CV = data_url((200, 40, 90))
PAGES = {
    "silvrki": {"owner": "op", "published": True, "active": True,
                "profile": {"name": "SILVER LAKE", "bio": seed["profile"]["bio"]},
                "featured": {k: v for k, v in seed["featured"].items() if k != "image"}, "links": seed["links"], "style": V2,
                "media": {"avatar": mid(S_AV), "cover": mid(S_CV), "bg": ""}, "_media": {"avatar": S_AV, "cover": S_CV, "bg": ""}},
    "fogtest": {"owner": "u9", "published": True, "active": True, "profile": {"name": "Fog Light", "bio": "light theme"},
                "featured": {"enabled": True, "title": "cover", "subtitle": "", "url": ""},
                "links": [{"id": "a", "title": "Site", "url": "https://example.com", "enabled": True, "order": 1}],
                "style": {"bg": "#e9ecea", "bg2": "#cfd5d2", "text": "#1c2321", "accent": "#0b6b4f", "button": "solid", "shape": "pill", "glow": False, "overlay": 0},
                "media": {"avatar": "", "cover": mid(NOCACHE_CV), "bg": ""}, "_media": {}},   # 정적 캐시 없음 → Firestore 대체
    "legacy": {"owner": "u8", "published": True, "active": True, "profile": {"name": "Legacy", "bio": "", "avatar": S_AV},
               "featured": {"enabled": True, "title": "old", "subtitle": "", "url": "", "image": S_CV}, "links": [], "style": {"accent": "violet", "glow": True}},
    "rosey": {"owner": "u2", "published": True, "active": True, "profile": {"name": "<img src=x onerror=alert(1)>Rosey", "bio": "<script>alert(1)</script>\nline2"},
              "featured": {"enabled": True, "title": "Cover", "subtitle": "", "url": "javascript:alert(1)"},
              "links": [{"id": "a", "title": "Good", "url": "https://example.com/a", "enabled": True, "order": 1},
                        {"id": "b", "title": "Bad js", "url": "javascript:alert(1)", "enabled": True, "order": 2},
                        {"id": "c", "title": "Plain http", "url": "http://example.com", "enabled": True, "order": 3},
                        {"id": "d", "title": "Hidden", "url": "https://example.com/d", "enabled": False, "order": 4}],
              "style": {"bg": "#060807", "bg2": "#060807", "text": "#060807", "accent": "#060807", "button": "glass", "shape": "rounded", "glow": False, "overlay": 0},
              "media": {"avatar": "../../evil.svg", "cover": "", "bg": ""},
              "brand": "HACKED", "css": "body{display:none}", "footer": "not airborn", "badge": "X"},
    "secret": {"owner": "u3", "published": False, "active": True, "profile": {"name": "Secret"}, "links": []},
    "banned": {"owner": "u4", "published": True, "active": False, "profile": {"name": "Banned"}, "links": []},
    "admin": {"owner": "u5", "published": True, "active": True, "profile": {"name": "reserved"}, "links": []},
}
MEDIA = {"fogtest": {"avatar": "", "cover": NOCACHE_CV, "bg": ""}, "silvrki": {"avatar": S_AV, "cover": S_CV, "bg": ""}}

work = tempfile.mkdtemp()
shutil.copytree(os.path.join(ROOT, "site"), os.path.join(work, "site"))
shutil.copytree(os.path.join(ROOT, "tools"), os.path.join(work, "tools"))
fix = os.path.join(work, "pages.json"); json.dump(PAGES, open(fix, "w"))
env = dict(os.environ, AB_SITE_URL="https://example.github.io/airborn/")
r = subprocess.run([sys.executable, os.path.join(work, "tools", "build_site.py"), "--fixture", fix], env=env, capture_output=True, text=True)
SITE = os.path.join(work, "_site")
firestore_hits = []

def enc(v):
    if isinstance(v, bool): return {"booleanValue": v}
    if isinstance(v, int): return {"integerValue": str(v)}
    if isinstance(v, str): return {"stringValue": v}
    if v is None: return {"nullValue": None}
    if isinstance(v, list): return {"arrayValue": {"values": [enc(x) for x in v]}}
    if isinstance(v, dict): return {"mapValue": {"fields": {k: enc(x) for k, x in v.items()}}}
    return {"nullValue": None}

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def translate_path(self, path):
        p = path.split("?", 1)[0]
        if p.startswith("/airborn/"): p = p[len("/airborn"):]
        elif p == "/airborn": p = "/"
        return super().translate_path(p)
    def send_error(self, code, message=None, explain=None):
        if code == 404:
            body = open(os.path.join(SITE, "404.html"), "rb").read()
            self.send_response(404); self.send_header("Content-Type", "text/html; charset=utf-8"); self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        else: super().send_error(code, message, explain)
httpd = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(H, directory=SITE))
threading.Thread(target=httpd.serve_forever, daemon=True).start()
BASE = f"http://127.0.0.1:{httpd.server_address[1]}/airborn/"
os.makedirs(SHOTS, exist_ok=True)
MOBILE = dict(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True, has_touch=True,
              user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")
MOCK = open(os.path.join(TESTS, "mock-store.js"), encoding="utf-8").read()

def firestore_route(route):
    url = route.request.url.split("?")[0]
    firestore_hits.append(url)
    m = re.search(r"/documents/(pages|media)/([^/?]+)$", url)
    col, h = (m.group(1), m.group(2)) if m else ("", "")
    p = PAGES.get(h)
    if not p or not p.get("published") or p.get("active") is False:
        return route.fulfill(status=403, body='{"error":{"code":403}}', content_type="application/json")
    doc = {k: v for k, v in p.items() if not k.startswith("_")} if col == "pages" else MEDIA.get(h, {})
    route.fulfill(status=200, content_type="application/json", body=json.dumps({"name": f"projects/x/databases/(default)/documents/{col}/{h}", "fields": {k: enc(v) for k, v in doc.items()}}))

def new_page(b, lang="ko", **opts):
    ctx = b.new_context(**opts)
    if lang:  # 기존 회귀 검사는 한국어 화면 기준 (영어 기본값은 L 묶음에서 따로 검사)
        ctx.add_init_script(f"try {{ if (!localStorage.getItem('ab-lang')) localStorage.setItem('ab-lang', '{lang}'); }} catch (e) {{}}")
    pg = ctx.new_page()
    errs, reqs, dialogs = [], [], []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "404" not in m.text else None)
    pg.on("request", lambda q: reqs.append(q.url))
    pg.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
    ctx.route("https://firestore.googleapis.com/**", firestore_route)
    ctx.route("https://api.github.com/**", lambda route: route.fulfill(status=200, content_type="application/json", body='{"workflow_runs":[]}'))  # 외부 조회 한도 영향 제거
    ctx.route(re.compile(r".*/store\.js(\?.*)?$"), lambda route: route.fulfill(status=200, content_type="text/javascript", body=MOCK))
    return ctx, pg, errs, reqs, dialogs

def style_of(pg, sel):
    return pg.evaluate("""s => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e), r = e.getBoundingClientRect();
      return {vis: c.visibility, op: c.opacity, color: c.color, bg: c.backgroundColor, w: r.width, h: r.height}; }""", sel)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()

    # ====================== B. 빌드 ======================
    G = "B"
    check("빌드 성공", r.returncode == 0, (r.stdout + r.stderr).strip()[-120:])
    built = sorted(x for x in os.listdir(SITE) if os.path.isdir(os.path.join(SITE, x)) and os.path.exists(os.path.join(SITE, x, "index.html")) and x not in ("edit", "admin"))
    check("공개+활성 사용자만 개별 페이지 생성 (비공개·중지·예약어 제외)", built == ["fogtest", "legacy", "rosey", "silvrki"], str(built))
    shell = open(os.path.join(SITE, "silvrki", "index.html"), encoding="utf-8").read()
    check("개별 페이지 공유(OG) 태그: 이름·이미지·정식 주소", all(k in shell for k in ('og:title" content="SILVER LAKE · AiRBorN"', 'og:image" content="https://example.github.io/airborn/silvrki/og.jpg"', 'rel="canonical" href="https://example.github.io/airborn/silvrki/"', "summary_large_image")))
    check("개별 공유 이미지 1200×630 (이미지 문서에서 생성)", Image.open(os.path.join(SITE, "silvrki", "og.jpg")).size == (1200, 630))
    check("이미지 정적 캐시: 내용 해시가 맞는 파일만 /<이름>/m/", sorted(os.listdir(os.path.join(SITE, "silvrki", "m"))) == sorted([mid(S_AV), mid(S_CV)]) and not os.path.exists(os.path.join(SITE, "fogtest", "m")))
    check("공유 태그에 HTML 주입 무력화", "<img src=x" not in open(os.path.join(SITE, "rosey", "index.html"), encoding="utf-8").read().split("<!--HEAD:END-->")[0])
    check("배포물에 테스트·규칙·도구 파일 없음", not any(os.path.exists(os.path.join(SITE, x)) for x in ("tests", "firebase", "tools", "mock-store.js")))

    # --- 무료 한도 보호: 이미지 재사용 · 변경 없을 때 배포 생략 · 목록 실패 시 배포 중단 ---
    import http.server, threading, functools
    serve = tempfile.mkdtemp(); shutil.copytree(SITE, os.path.join(serve, "airborn"))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=serve))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    live = f"http://127.0.0.1:{srv.server_address[1]}/airborn/"
    def rebuild(pages, event="push", extra=(), env_extra=None):
        fx = os.path.join(work, "pages2.json"); json.dump(pages, open(fx, "w"))
        out = os.path.join(work, "gh_out"); open(out, "w").close()
        e = dict(os.environ, AB_SITE_URL=live, GITHUB_EVENT_NAME=event, GITHUB_OUTPUT=out, **(env_extra or {}))
        rr = subprocess.run([sys.executable, os.path.join(work, "tools", "build_site.py"), "--fixture", fx, *extra], env=e, capture_output=True, text=True)
        return rr, open(out).read()
    shutil.rmtree(os.path.join(work, ".cache"), ignore_errors=True)
    nomedia = json.loads(json.dumps(PAGES)); [p.pop("_media", None) for p in nomedia.values()]
    rr, _ = rebuild(nomedia)
    check("이미지 재사용: 배포된 정적 파일에서 가져옴 (Firestore 이미지 요청 0)", "'live': 2" in rr.stdout and "'firestore': 0" in rr.stdout and sorted(os.listdir(os.path.join(SITE, "silvrki", "m"))) == sorted([mid(S_AV), mid(S_CV)]), rr.stdout[-160:] + rr.stderr[-200:])
    rr, _ = rebuild(nomedia)
    check("이미지 재사용: 두 번째부터는 빌드 캐시에서", "'cache': 2" in rr.stdout and "'live': 0" in rr.stdout, rr.stdout[-160:])
    rr, o = rebuild(PAGES, "schedule")
    check("예약 실행 + 지난번 못 만든 이미지 있음 → 다시 시도", rr.returncode == 0 and "changed=true" in o, o)
    clean = {h: p for h, p in PAGES.items() if h != "fogtest"}
    rebuild(clean)
    shutil.rmtree(os.path.join(serve, "airborn")); shutil.copytree(SITE, os.path.join(serve, "airborn"))
    rr, o = rebuild(clean, "schedule")
    check("예약 실행 + 변경 없음 → 배포 생략", rr.returncode == 0 and "changed=false" in o, o + rr.stdout[-120:])
    open(os.path.join(work, "site", "styles.css"), "a").write("/* code change */")
    rr, o = rebuild(clean, "schedule")
    check("예약 실행 + 사이트 코드만 바뀜 → 다시 배포", rr.returncode == 0 and "changed=true" in o, o)
    gone = json.loads(json.dumps(PAGES)); gone["silvrki"]["active"] = False
    rr, o = rebuild(gone, "schedule")
    check("예약 실행 + 이용 중지 발생 → 다시 배포하고 그 페이지·이미지 제거", rr.returncode == 0 and "changed=true" in o and not os.path.exists(os.path.join(SITE, "silvrki")), o)
    srv.shutdown()
    out = os.path.join(work, "gh_out"); open(out, "w").close()
    rr = subprocess.run([sys.executable, os.path.join(work, "tools", "build_site.py")], env=dict(os.environ, GITHUB_OUTPUT=out, AB_SITE_URL="https://example.github.io/airborn/", HTTPS_PROXY="http://127.0.0.1:9"), capture_output=True, text=True)
    check("페이지 목록 실패 → 빌드 실패로 직전 배포 유지 (빈 사이트 배포 안 함)", rr.returncode != 0 and "changed=false" in open(out).read(), rr.stdout[-120:])
    # --- 자동 반영 연동: 변경 시각·실행 경로와 무관한 생략·형식 검증·캐시 정리 ---
    srv2 = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(http.server.SimpleHTTPRequestHandler, directory=serve))
    threading.Thread(target=srv2.serve_forever, daemon=True).start()
    live = f"http://127.0.0.1:{srv2.server_address[1]}/airborn/"
    T1 = {"AB_CHANGE_AT": "2026-12-03T01:00:00.123456Z"}
    rr, o = rebuild(clean, "push", env_extra=T1)
    bj = json.load(open(os.path.join(SITE, "build.json")))
    check("build.json: 마지막 반영 시각·반영한 변경 시각·실행 정보 기록", bj["changeAt"] == T1["AB_CHANGE_AT"] and bj["changeAtMs"] == 1796259600123 and bj["builtAt"].endswith("Z") and "oversize" in bj, str(bj)[:200])
    shutil.rmtree(os.path.join(serve, "airborn")); shutil.copytree(SITE, os.path.join(serve, "airborn"))
    rr, o = rebuild(clean, "workflow_dispatch", env_extra=T1)
    check("자동 반영 호출이어도 바뀐 게 없으면 배포 생략", "changed=false" in o, o)
    rr, o = rebuild(clean, "workflow_dispatch", env_extra={"AB_CHANGE_AT": "2026-12-03T01:05:00Z"})
    check("공개 변경 시각이 바뀌면 다시 배포 (감시기와 짝)", "changed=true" in o, o)
    fake = "data:image/webp;base64," + base64.b64encode(b"<html><script>alert(1)</script></html>").decode()
    bad = json.loads(json.dumps(clean)); bad["silvrki"]["media"]["bg"] = mid(fake); bad["silvrki"]["_media"] = {"avatar": S_AV, "cover": S_CV, "bg": fake}
    rr, o = rebuild(bad, "push", ["--force"])
    bj = json.load(open(os.path.join(SITE, "build.json")))
    check("이미지로 위장한 데이터(HTML)는 공개 파일로 쓰지 않음", not os.path.exists(os.path.join(SITE, "silvrki", "m", mid(fake))) and bj["invalid"] == 1, str(bj)[:160])
    big_page = json.loads(json.dumps(clean)); big_page["silvrki"]["links"] = big_page["silvrki"]["links"] + [{"id": "x", "title": "A" * 45000, "url": "https://e.com", "enabled": True, "order": 9}]
    rr, o = rebuild(big_page, "push", ["--force"])
    check("비정상적으로 큰 페이지 문서 감지 (build.json oversize)", json.load(open(os.path.join(SITE, "build.json")))["oversize"] == ["silvrki"])
    open(os.path.join(work, ".cache", "media", "deadbeef0000.webp"), "wb").write(b"x")
    rr, o = rebuild(clean, "push", ["--force"])
    check("빌드 캐시: 공개되지 않은 이미지(삭제·교체된 것) 정리", not os.path.exists(os.path.join(work, ".cache", "media", "deadbeef0000.webp")) and os.path.exists(os.path.join(work, ".cache", "media", mid(S_AV))))
    srv2.shutdown()
    wf = open(os.path.join(ROOT, ".github", "workflows", "pages.yml"), encoding="utf-8").read()
    check("배포 산출물(공개 저장소에서 내려받기 가능) 보관 1일", "retention-days: 1" in wf)
    subprocess.run([sys.executable, os.path.join(work, "tools", "build_site.py"), "--fixture", fix], env=env, capture_output=True, text=True)  # 이후 화면 검사용 원상 복구
    allhtml = "".join(open(os.path.join(dp, f), encoding="utf-8").read() for dp, _, fs in os.walk(SITE) for f in fs if f.endswith(".html"))
    check("모든 HTML 인라인 스크립트 없음 (CSP script-src self)", not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", allhtml))

    # ====================== P. 공개 페이지 ======================
    G = "P"
    for name, vp in (("iphone", MOBILE), ("android360", dict(viewport={"width": 360, "height": 740}, is_mobile=True, has_touch=True))):
        firestore_hits.clear()
        ctx, pg, errs, reqs, _ = new_page(b, **vp, reduced_motion="reduce")
        pg.goto(BASE + "silvrki/", wait_until="networkidle"); pg.wait_for_timeout(400)
        pg.screenshot(path=os.path.join(SHOTS, f"public-silvrki-{name}.png"), full_page=True)
        check(f"[{name}] SILVER LAKE 페이지 렌더 (이름·대표이미지·링크 3)", pg.locator("h1.name").inner_text() == "SILVER LAKE" and pg.locator("a.card img.art").count() == 1 and pg.locator("a.btn").count() == 3)
        imgs = pg.evaluate("[...document.querySelectorAll('img.mark, img.art')].map(i=>[i.getAttribute('src'), i.naturalWidth])")
        check(f"[{name}] 이미지는 정적 캐시에서 (Firestore 이미지 요청 0)", all("/silvrki/m/" in s and w > 0 for s, w in imgs) and not any("/media/" in u for u in firestore_hits), str(imgs)[:120])
        check(f"[{name}] 상단 배지·하단 푸터 'AiRBorN'", pg.locator(".ab-badge span").inner_text().strip() == "AiRBorN" and "AiRBorN" in pg.locator(".ab-foot").inner_text())
        check(f"[{name}] 가로 스크롤 없음·터치 44px 이상", not pg.evaluate("document.documentElement.scrollWidth > innerWidth") and pg.evaluate("[...document.querySelectorAll('a.btn,a.card')].every(e=>e.getBoundingClientRect().height>=44)"))
        ext = [u for u in reqs if not u.startswith(BASE.split('/airborn')[0]) and not u.startswith("https://firestore.googleapis.com/")]
        check(f"[{name}] 외부 요청은 Firestore 읽기뿐", not ext, ", ".join(ext)[:150])
        check(f"[{name}] 콘솔 오류 없음", not errs, "; ".join(errs)[:150])
        ctx.close()

    firestore_hits.clear()
    ctx, pg, errs, *_ = new_page(b, **MOBILE)
    pg.goto(BASE + "?u=fogtest", wait_until="networkidle"); pg.wait_for_timeout(800)
    pg.screenshot(path=os.path.join(SHOTS, "public-fog-light.png"), full_page=True)
    src = pg.locator(".card img.art").get_attribute("src") or ""
    check("정적 캐시 없을 때 Firestore 이미지 문서로 자동 대체", src.startswith("data:image/webp") and any("/media/fogtest" in u for u in firestore_hits), src[:40])
    bd, ft = style_of(pg, ".ab-badge span"), style_of(pg, ".ab-foot-pill")
    check("밝은 사용자 테마에서도 배지·푸터는 자체 어두운 배경+고정 글자색", bd["color"] == "rgb(232, 236, 235)" and "10, 12, 12" in bd["bg"] and "10, 12, 12" in ft["bg"] and ft["w"] > 50, f"{bd['bg']} {ft['bg']}")
    check("사용자 스타일 적용: 밝은 배경·채움 버튼·알약 모서리", pg.evaluate("document.body.classList.contains('btn-solid') && document.body.classList.contains('shape-pill')") and pg.evaluate("getComputedStyle(document.querySelector('a.btn')).borderRadius").startswith("999"))
    ctx.close()

    ctx, pg, *_ = new_page(b, **MOBILE)
    pg.goto(BASE + "legacy/", wait_until="networkidle"); pg.wait_for_timeout(300)
    check("예전 형식(v1) 페이지 호환 표시", pg.locator("img.mark").get_attribute("src").startswith("data:image/") and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--emerald').trim()") == "#b9a4ff")
    ctx.close()

    ctx, pg, errs, reqs, dialogs = new_page(b, **MOBILE)
    pg.goto(BASE + "rosey/", wait_until="networkidle"); pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(SHOTS, "public-rosey-attack.png"), full_page=True)
    check("브랜드: brand·css·footer·badge 필드를 넣어도 'AiRBorN' 그대로", pg.locator(".ab-badge span").inner_text().strip() == "AiRBorN" and "HACKED" not in pg.content() and "not airborn" not in pg.content() and pg.locator("[data-brand]").count() == 2)
    bd, ft = style_of(pg, ".ab-badge span"), style_of(pg, ".ab-foot-pill")
    check("브랜드: 글자·포인트색을 배경과 같게 해도 배지·푸터는 보임", bd["vis"] == "visible" and bd["op"] == "1" and bd["color"] == "rgb(232, 236, 235)" and ft["color"] != "rgb(6, 8, 7)", f"{bd['color']} / {ft['color']}")
    check("브랜드: 페이지 숨김 CSS 주입 불가", pg.evaluate("getComputedStyle(document.body).display") != "none")
    check("보안: 이름·소개 HTML/스크립트는 글자로만, 실행 0", not dialogs and pg.locator("h1.name").inner_text().startswith("<img") and pg.evaluate("document.querySelectorAll('script:not([src])').length") == 0)
    hrefs = pg.evaluate("[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))")
    check("보안: javascript:·http: 링크 제거, 공개 꺼진 링크 숨김", hrefs == ["https://example.com/a"], str(hrefs))
    check("보안: 잘못된 이미지 ID(경로 조작) 무시 → 기본 아바타", "default-avatar.svg" in pg.locator("img.mark").get_attribute("src"))
    ctx.close()

    for h, label in (("secret", "비공개"), ("banned", "운영자 중지")):
        ctx, pg, *_ = new_page(b, **MOBILE)
        pg.goto(BASE + f"?u={h}", wait_until="networkidle"); pg.wait_for_timeout(200)
        check(f"{label} 페이지는 '찾을 수 없음' + 브랜드 유지", "찾을 수 없습니다" in pg.locator("h1.name").inner_text() and pg.locator(".ab-badge").count() == 1)
        ctx.close()
    ctx, pg, *_ = new_page(b, **MOBILE)
    pg.goto(BASE + "newbie/", wait_until="networkidle"); pg.wait_for_timeout(300)
    check("정적 페이지 없는 주소 /airborn/<이름>/ → ?u=<이름>", pg.url.endswith("/airborn/?u=newbie"), pg.url)
    pg.goto(BASE, wait_until="networkidle")
    check("첫 화면: '내 페이지 만들기' 버튼", pg.locator("a.btn", has_text="내 페이지 만들기").count() == 1)
    ctx.close()

    # ====================== E. 편집기 ======================
    G = "E"
    big = Image.new("RGB", (2400, 1800), (40, 90, 120)); bp = os.path.join(work, "big.png"); big.save(bp)
    ctx, pg, errs, reqs, dialogs = new_page(b, **MOBILE)
    pg.add_init_script("if(!sessionStorage.getItem('s')){localStorage.setItem('ab-mock', JSON.stringify({users:{},pages:{},media:{},invites:{inv12345:{note:'n',active:true,createdAt:1,expiresAt:Date.now()+864e5}},auth:null,operator:false,calls:[]}));sessionStorage.setItem('s','1')}")
    pg.goto(BASE + "edit/?invite=inv12345", wait_until="networkidle"); pg.wait_for_timeout(300)
    check("초대 링크: 'AiRBorN 초대' 로그인 화면", pg.get_by_role("heading", name="AiRBorN 초대").count() == 1)
    pg.get_by_role("button", name="Google로 로그인").click(); pg.wait_for_timeout(400)
    check("첫 로그인(초대): 바로 '내 페이지 만들기'", pg.get_by_role("heading", name="내 페이지 만들기").count() == 1 and "한 번만" in pg.locator(".ed-card").inner_text())
    inputs = pg.locator(".ed-card input")
    inputs.nth(1).fill("Bad Handle!"); pg.get_by_role("button", name="페이지 만들기").click(); pg.wait_for_timeout(150)
    check("주소 형식 오류 거부", "영문 소문자" in pg.locator(".ed-err").inner_text())
    inputs.nth(1).fill("admin"); pg.get_by_role("button", name="페이지 만들기").click(); pg.wait_for_timeout(150)
    check("예약 주소(admin) 거부", "시스템에서 쓰고" in pg.locator(".ed-err").inner_text())
    inputs.nth(1).fill("tester-1"); pg.get_by_role("button", name="페이지 만들기").click(); pg.wait_for_timeout(700)
    st = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("초대 = 사전 승인: 운영자 없이 즉시 편집 화면 + 초대 1회 사용 처리", st["users"]["u1"]["status"] == "approved" and st["pages"]["tester-1"]["owner"] == "u1"
          and st["pages"]["tester-1"]["published"] is False and st["invites"]["inv12345"]["active"] is False and st["invites"]["inv12345"]["usedBy"] == "u1")
    ctx2, pg2, *_ = new_page(b, **MOBILE)
    pg2.add_init_script("if(!sessionStorage.getItem('s')){localStorage.setItem('ab-mock', JSON.stringify({users:{},pages:{},media:{},invites:{},auth:null,operator:false,calls:[]}));sessionStorage.setItem('s','1')}")
    pg2.goto(BASE + "edit/", wait_until="networkidle"); pg2.wait_for_timeout(300)
    pg2.get_by_role("button", name="Google로 로그인").click(); pg2.wait_for_timeout(400)
    pg2.locator(".ed-card input").nth(1).fill("walkin"); pg2.get_by_role("button", name="신청하기").click(); pg2.wait_for_timeout(400)
    st2 = pg2.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("초대 없이 신청: 승인 대기 (스스로 승인 불가)", pg2.get_by_role("heading", name="승인 대기 중").count() == 1 and st2["users"]["u1"]["status"] == "pending" and "walkin" not in st2["pages"])
    ctx2.close()
    ctx3, pg3, *_ = new_page(b, **MOBILE)
    pg3.add_init_script("if(!sessionStorage.getItem('s')){localStorage.setItem('ab-mock', JSON.stringify({users:{},pages:{},media:{},invites:{used1:{note:'n',active:false,usedBy:'zz',createdAt:1,expiresAt:Date.now()+864e5}},auth:null,operator:false,calls:[]}));sessionStorage.setItem('s','1')}")
    pg3.goto(BASE + "edit/?invite=used1", wait_until="networkidle"); pg3.wait_for_timeout(300)
    pg3.get_by_role("button", name="Google로 로그인").click(); pg3.wait_for_timeout(400)
    check("이미 쓴 초대 링크: 조용히 넘어가지 않고 안내 + 승인제 신청으로", pg3.locator("#ed-bad-invite").count() == 1 and pg3.get_by_role("button", name="신청하기").count() == 1)
    ctx3.close()
    check("첫 사용 3단계 안내 표시", pg.locator("#ed-guide").count() == 1 and "Publish" in pg.locator("#ed-guide").inner_text())
    check("승인 후 편집 화면 (@tester-1)", pg.locator("#ed-title").inner_text() == "@tester-1" and pg.locator(".ed-form").is_visible())
    card = lambda i: pg.locator({1: "#sec-profile", 2: "#sec-featured", 3: "#sec-links", 4: "#sec-appearance"}[i])
    card(1).locator("input[type=text]").fill("Mina")
    card(1).locator("textarea").fill("hello\nsecond line")
    card(1).locator("input[type=file]").set_input_files(bp); pg.wait_for_timeout(1200)
    card(2).locator("input[type=file]").set_input_files(bp); pg.wait_for_timeout(1200)
    card(2).locator("input[type=text]").first.fill("New release")
    for t, u in (("Instagram", "https://instagram.com/mina"), ("Discord", "https://discord.gg/abc"), ("YouTube", "https://youtube.com/@mina"), ("Old", "http://insecure.example")):
        pg.get_by_role("button", name="+ 링크 추가").click(); pg.wait_for_timeout(150)
        last = pg.locator(".ed-link").last
        last.locator("input[type=text]").fill(t); last.locator("input[type=url]").fill(u)
    check("링크: http 주소 입력 시 경고", pg.locator(".ed-link").last.locator(".ed-hint.ed-err").count() == 1)
    pg.locator(".ed-link").nth(1).get_by_label("위로").click(); pg.wait_for_timeout(150)
    pg.locator(".ed-link").nth(2).locator("input[type=checkbox]").uncheck()
    pg.locator(".ed-link").last.get_by_label("삭제").click(); pg.wait_for_timeout(200)
    card(4).locator("details.ed-more summary").click(); pg.wait_for_timeout(100)
    card(4).get_by_role("button", name="violet haze").click(); pg.wait_for_timeout(150)
    card(4).locator("details.ed-more summary").click() if not card(4).locator("details.ed-more[open]").count() else None
    card(4).locator(".ed-color").nth(3).locator("input[type=text]").fill("#ff3366")
    card(4).locator(".ed-color").nth(2).locator("input[type=text]").fill("zzz")
    check("디자인: 잘못된 색 코드 표시 (저장값 유지)", card(4).locator(".ed-color").nth(2).locator("input.bad").count() == 1)
    card(4).get_by_role("radio", name="테두리").click(); pg.wait_for_timeout(100)
    card(4).get_by_role("radio", name="알약").click(); pg.wait_for_timeout(100)
    if not card(4).locator("details.ed-more[open]").count(): card(4).locator("details.ed-more summary").click()
    card(4).locator("input[type=file]").set_input_files(bp); pg.wait_for_timeout(1200)
    if not card(4).locator("details.ed-more[open]").count(): card(4).locator("details.ed-more summary").click()
    card(4).locator("input[type=range]").fill("40")
    pg.screenshot(path=os.path.join(SHOTS, "editor-mobile-edit.png"), full_page=True)
    check("휴대폰 편집: 가로 스크롤 없음", not pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1"))
    small = pg.evaluate("[...document.querySelectorAll('.ed-app button, .ed-app .ed-ghost, .ed-savebar button')].filter(e=>e.offsetParent && e.getBoundingClientRect().height<44).map(e=>e.textContent)")
    check("휴대폰 편집: 모든 버튼 44px 이상", not small, str(small)[:120])
    check("휴대폰 편집: 입력칸 16px (iOS 확대 방지)", pg.evaluate("[...document.querySelectorAll('.ed-f input[type=text],.ed-f input[type=url],.ed-f textarea')].every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)"))
    check("브랜드: 편집기에 브랜드·배치·글꼴 수정 칸 없음", pg.evaluate("[...document.querySelectorAll('input,textarea')].every(e=>!/airborn/i.test(e.value))") and pg.locator("text=폰트").count() == 0 and pg.locator("text=브랜드").count() == 0)
    pg.get_by_role("tab", name="미리보기").click(); pg.wait_for_timeout(700)
    fr = pg.frame_locator(".ed-frame")
    check("실시간 미리보기: 이름·소개·대표이미지", fr.locator("h1.name").inner_text() == "Mina" and "second line" in fr.locator(".bio").inner_text() and fr.locator(".card img.art").count() == 1)
    labels = fr.locator("a.btn .label").evaluate_all("els=>els.map(e=>e.firstChild.textContent)")
    check("실시간 미리보기: 추가·순서·공개 끄기·삭제", labels == ["Discord", "Instagram"], str(labels))
    fs = fr.locator("body").evaluate("b=>({bg:getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), em:getComputedStyle(document.documentElement).getPropertyValue('--emerald').trim(), cls:b.className, img:b.classList.contains('has-bg-image'), ov:getComputedStyle(document.documentElement).getPropertyValue('--overlay').trim()})")
    check("실시간 미리보기: 테마·포인트색·버튼·배경 이미지·어둡기", fs["bg"] == "#08060d" and fs["em"] == "#ff3366" and "btn-outline" in fs["cls"] and "shape-pill" in fs["cls"] and fs["img"] and fs["ov"] == "0.4", str(fs))
    check("실시간 미리보기: 브랜드 고정", fr.locator(".ab-badge span").inner_text().strip() == "AiRBorN" and fr.locator(".ab-foot-pill").count() == 1)
    pg.screenshot(path=os.path.join(SHOTS, "editor-mobile-preview.png"))
    pg.get_by_role("tab", name="편집").click()
    pg.get_by_role("button", name="Publish · 공개").click(); pg.wait_for_timeout(600)
    st = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    call = [c for c in st["calls"] if c["fn"] == "publish"][-1]
    d, mkeys, med = call["args"][1], call["args"][2], call["args"][3]
    keys = sorted(d)
    check("공개: 페이지는 허용 필드만", keys == ["featured", "links", "media", "profile", "style"], str(keys))
    check("저장: 이미지는 별도 문서 (avatar·cover·bg)", sorted(mkeys or []) == ["avatar", "bg", "cover"])
    check("저장: 주인·활성·브랜드 필드 없음, 페이지에 이미지 원본 없음", not any(k in json.dumps(d) for k in ('"owner"', '"active"', '"brand"', "data:image")))
    check("이미지 ID = 내용 해시 (정적 캐시와 일치)", all(d["media"][k] == mid(med[k]) for k in ("avatar", "cover", "bg")), str(d["media"]))
    check("이미지 압축: 프로필 ≤110KB·대표 ≤420KB·배경 ≤300KB", len(med["avatar"]) <= 110000 and len(med["cover"]) <= 420000 and len(med["bg"]) <= 300000)
    av = Image.open(io.BytesIO(base64.b64decode(med["avatar"].split(",", 1)[1])))
    check("이미지 압축: 프로필 정사각", av.size[0] == av.size[1] <= 320, str(av.size))
    check("저장: 스타일 값", d["style"]["accent"] == "#ff3366" and d["style"]["button"] == "outline" and d["style"]["shape"] == "pill" and d["style"]["overlay"] == 40 and st["pages"]["tester-1"]["published"] is True, str(d["style"]))
    check("공개 후 '공개됨'", "공개됨" in pg.locator("#status").inner_text() and pg.locator("#ed-state").get_attribute("data-state") == "live")
    check("공개 상태 저장 → 공개 변경 표시 기록 (자동 반영 감시기가 감지)", st.get("changes", 0) > 0)
    card(1).locator("input[type=text]").fill("Mina 2")
    pg.get_by_role("button", name="Publish · 공개").click(); pg.wait_for_timeout(500)
    st2 = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("이미지 안 바꾸면 이미지 문서 다시 안 보냄 (쓰기 절약)", [c for c in st2["calls"] if c["fn"] == "publish"][-1]["args"][2] is None)
    check("다시 공개하면 직전 공개본이 버전 기록에", st2.get("history", {}).get("tester-1", {}).get("versions", [{}])[0].get("page", {}).get("profile", {}).get("name") == "Mina")
    check("편집기 콘솔 오류 없음", not errs, "; ".join(errs)[:150])
    ctx.close()
    st0 = st2
    ctx, pg, errs, *_ = new_page(b, viewport={"width": 1280, "height": 900})
    pg.add_init_script("localStorage.setItem('ab-mock', " + json.dumps(json.dumps(st0)) + ")")
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(900)
    check("PC: 편집칸과 미리보기 동시 표시", pg.locator(".ed-form").is_visible() and pg.locator(".ed-preview").is_visible())
    pg.screenshot(path=os.path.join(SHOTS, "editor-desktop.png"))
    ctx.close()

    v1 = {**st0, "pages": {**st0["pages"], "tester-1": {**PAGES["legacy"], "owner": "u1"}}, "media": {}, "calls": []}
    ctx, pg, *_ = new_page(b, **MOBILE)
    pg.add_init_script("if (!sessionStorage.getItem('seeded')) { localStorage.setItem('ab-mock', " + json.dumps(json.dumps(v1)) + "); sessionStorage.setItem('seeded', '1'); }")
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Publish · 공개").click(); pg.wait_for_timeout(600)
    s3 = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))"); c3 = [c for c in s3["calls"] if c["fn"] == "publish"]
    check("v1 페이지 공개 시 이미지 자동 분리 (페이지엔 ID만)", bool(c3) and c3[-1]["args"][3]["avatar"] == S_AV and c3[-1]["args"][1]["media"]["avatar"] == mid(S_AV) and "data:image" not in json.dumps(c3[-1]["args"][1]))
    ctx.close()

    # --- 앱 안 브라우저 (카카오톡 등) 로그인 안내 ---
    for ua_name, ua, want in (("kakao-iphone", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.0", "브라우저로 열기"),
                              ("instagram-android", "Mozilla/5.0 (Linux; Android 14; SM-S911N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 Instagram 300.0", "브라우저로 열기")):
        ctx, pg, *_ = new_page(b, user_agent=ua, viewport={"width": 390, "height": 800})
        pg.add_init_script("localStorage.setItem('ab-mock', " + json.dumps(json.dumps({**st0, "auth": None})) + ")")
        pg.goto(BASE + "edit/?invite=abc", wait_until="networkidle"); pg.wait_for_timeout(500)
        check(f"앱 안 브라우저({ua_name}): 외부 브라우저 자동 시도 1회 기록", pg.evaluate("sessionStorage.getItem('ab-ext')") == "1")
        check(f"앱 안 브라우저({ua_name}): 구글 로그인 대신 외부 브라우저 안내", pg.locator("#ed-inapp").count() == 1 and pg.get_by_role("button", name=want).count() == 1 and pg.get_by_role("button", name="Google로 로그인").count() == 0)
        ctx.close()

    # ====================== O. 운영자 ======================
    G = "O"
    ctx, pg, *_ = new_page(b, **MOBILE)
    pg.add_init_script("localStorage.setItem('ab-mock', " + json.dumps(json.dumps({**st0, "operator": False})) + ")")
    pg.goto(BASE + "admin/", wait_until="networkidle"); pg.wait_for_timeout(500)
    check("일반 사용자: 운영자 콘솔 '권한이 없습니다'", pg.get_by_role("heading", name="운영자 권한이 없습니다").count() == 1)
    pg.goto(BASE + "edit/?h=silvrki", wait_until="networkidle"); pg.wait_for_timeout(600)
    check("일반 사용자: ?h=다른사람 으로 대리 편집 불가 (자기 페이지로)", pg.locator("#ed-title").inner_text() == "@tester-1")
    ctx.close()
    opstate = {"users": {"u7": {"email": "new@example.com", "name": "Newbie", "requestedHandle": "newbie", "status": "pending", "handle": None, "inviteCode": "abc"},
                         "u8": {"email": "dup@example.com", "name": "Dup", "requestedHandle": "taken", "status": "pending", "handle": None}},
               "pages": {"taken": {"owner": "x", "published": True, "active": True, "profile": {"name": "t"}, "links": []}, "legacy": json.loads(json.dumps(PAGES["legacy"]))},
               "media": {}, "invites": {}, "auth": {"uid": "op", "email": "op@example.com", "name": "Op"}, "operator": True, "calls": []}
    opstate["changes"] = int(time.time() * 1000) - 40 * 60000
    opstate["invites"]["usedinv"] = {"note": "Newbie", "active": False, "usedBy": "u7", "createdAt": 1, "expiresAt": 9999999999999}
    ctx, pg, errs, reqs, dialogs = new_page(b, **MOBILE, accept_downloads=True)
    RUNS = {"workflow_runs": [{"event": "workflow_dispatch", "status": "completed", "conclusion": "failure", "created_at": "2026-12-03T01:00:00Z", "html_url": "https://github.com/x/airborn/actions/runs/2"},
                              {"event": "push", "status": "completed", "conclusion": "success", "created_at": "2026-12-03T00:50:00Z", "html_url": "https://github.com/x/airborn/actions/runs/1"}]}
    pg.route("https://api.github.com/**", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(RUNS), headers={"Access-Control-Allow-Origin": "*"}))
    pg.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('ab-mock', " + json.dumps(json.dumps(opstate)) + ");sessionStorage.setItem('seeded','1')}")
    pg.goto(BASE + "admin/", wait_until="networkidle"); pg.wait_for_timeout(500)
    check("운영자: 대기 2명 + 초대 표시", "대기 2" in pg.locator(".ad-tabs").inner_text() and pg.locator(".ad-tag").count() == 1)
    dup = pg.locator(".ed-card").filter(has_text="Dup")
    dup.get_by_role("button", name="승인 → 페이지 생성").click(); pg.wait_for_timeout(300)
    check("운영자: 이미 쓰이는 주소로 승인 거부", "이미 쓰이는 주소" in dup.locator(".ed-err").inner_text())
    pg.locator(".ed-card").filter(has_text="Newbie").get_by_role("button", name="승인 → 페이지 생성").click(); pg.wait_for_timeout(500)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("운영자: 승인 → 페이지 생성·주소 배정", s["users"]["u7"]["status"] == "approved" and s["pages"]["newbie"]["owner"] == "u7")
    pg.get_by_role("button", name=re.compile("승인됨")).click(); pg.wait_for_timeout(300)
    nb = pg.locator(".ed-card").filter(has_text="Newbie")
    check("운영자: 페이지 관리 (열기·대리 편집·공개 전환·중지·삭제)", all(nb.get_by_text(t, exact=True).count() for t in ("페이지 ↗", "대리 편집", "공개로", "이용 중지", "삭제")))
    nb.get_by_role("button", name="공개로").click(); pg.wait_for_timeout(300)
    check("운영자: 공개 전환", pg.evaluate("JSON.parse(localStorage.getItem('ab-mock')).pages.newbie.published") is True)
    pg.locator(".ed-card").filter(has_text="Newbie").get_by_role("button", name="이용 중지").click(); pg.wait_for_timeout(400)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("운영자: 이용 중지 → 페이지 비활성", s["users"]["u7"]["status"] == "suspended" and s["pages"]["newbie"]["active"] is False)
    check("이용 중지 후 정적 파일 정리 안내 표시", "자동 반영" in pg.locator("#status").inner_text())
    pg.get_by_role("button", name="현황").click(); pg.wait_for_timeout(300)
    ov = pg.locator(".ad-table").inner_text()
    check("현황: 사용자별 상태·주소·공개 여부 한눈에", all(k in ov for k in ("Newbie", "new@example.com", "중지", "@newbie", "내려감", "Dup", "대기", "희망: taken")), ov[:160])
    pg.wait_for_timeout(800)
    check("현황: 변경 직후엔 '미반영 변경 있음'(정상 대기)", "미반영 변경 있음" in pg.locator("#ad-sync-state").inner_text())
    pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('ab-mock')); s.changes = Date.now() - 40*60000; localStorage.setItem('ab-mock', JSON.stringify(s)); }")
    pg.get_by_role("button", name="대기", exact=False).first.click(); pg.wait_for_timeout(200); pg.get_by_role("button", name="현황").click(); pg.wait_for_timeout(800)
    sync = pg.locator("#ad-sync").inner_text()
    check("현황: 자동 반영 상태 — 미반영 30분 넘으면 경고 + 최근 빌드 실패 표시", "미반영 변경 40분째" in sync and "최근 빌드 실패" in sync and "실패" in sync and "成功" not in sync and "성공" in sync and "null" not in sync, repr(sync[:300]))
    pg.get_by_role("button", name="초대", exact=True).click(); pg.wait_for_timeout(400)
    check("초대 목록: 누가 썼는지 표시 (1회용)", "사용됨 · new@example.com" in pg.locator(".ed-card", has_text="Newbie").inner_text())
    pg.get_by_role("button", name="현황").click(); pg.wait_for_timeout(300)
    check("현황: 지금 반영 링크 (GitHub Actions 수동 실행)", pg.get_by_role("link", name="GitHub Actions 열기 ↗").get_attribute("href").endswith("/airborn/actions/workflows/pages.yml"))
    pg.get_by_role("button", name="초대", exact=True).click(); pg.wait_for_timeout(300)
    pg.locator(".ed-card").first.locator("input[type=text]").fill("friend A")
    pg.get_by_role("button", name="초대 링크 만들기").click(); pg.wait_for_timeout(300)
    link = pg.locator(".ed-url").inner_text()
    check("초대: 링크 생성 (/edit/?invite=코드)", re.search(r"/airborn/edit/\?invite=inv[a-z0-9]+$", link) is not None, link)
    pg.wait_for_timeout(2700)
    check("초대: 목록·취소 버튼", pg.locator(".ed-card", has_text="friend A").get_by_role("button", name="취소").count() == 1)
    pg.get_by_role("button", name="백업·복구").click(); pg.wait_for_timeout(300)
    pc = pg.locator("#ad-pass")
    pc.locator("input").nth(0).fill("short"); pc.locator("input").nth(1).fill("short"); pc.get_by_role("button", name="이 암호로 설정").click()
    check("백업 암호: 8자 미만 거부", "8자 이상" in pc.inner_text())
    pc.locator("input").nth(0).fill("test-pass-1234"); pc.locator("input").nth(1).fill("test-pass-1234"); pc.get_by_role("button", name="이 암호로 설정").click()
    with pg.expect_download() as dl:
        pg.get_by_role("button", name="지금 백업 내려받기").click()
    bkpath = dl.value.path()
    raw = open(bkpath, encoding="utf-8").read(); bk = json.loads(raw)
    check("백업: 암호로 잠긴 파일 (이메일·사진·초대 코드가 평문으로 없음)", bk["app"] == "airborn-backup" and bk["cipher"] == "AES-256-GCM" and bk["iter"] >= 600000
          and "@example.com" not in raw and "data:image" not in raw and "inv" not in raw.replace("invites", "") and dl.value.suggested_filename.endswith("-locked.json"))
    plain = pg.evaluate("async f => { const m = await import(document.querySelector('script[type=module]').src); return await m.decryptBackup(f, 'test-pass-1234'); }", bk)
    check("백업: 암호로 풀면 전체 데이터 (users·pages·media·invites)", plain["app"] == "airborn" and all(k in plain for k in ("users", "pages", "media", "invites")) and len(plain["users"]) == 2)
    wrong = pg.evaluate("async f => { const m = await import(document.querySelector('script[type=module]').src); try { await m.decryptBackup(f, 'wrong-pass-0000'); return 'opened'; } catch (e) { return e.message; } }", bk)
    check("백업: 틀린 암호로는 열리지 않음", "틀렸" in wrong)
    with pg.expect_download() as dl2:
        pg.get_by_role("button", name="v2 로 변환").click()
    pg.wait_for_timeout(700)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("v2 변환: 변환 전 자동 백업 + 이미지 분리", "before-v2" in dl2.value.suggested_filename and s["media"]["legacy"]["avatar"] == S_AV and s["pages"]["legacy"]["media"]["avatar"] == mid(S_AV) and "avatar" not in s["pages"]["legacy"]["profile"])
    pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('ab-mock')); s.pages.newbie.profile.name = 'BROKEN'; localStorage.setItem('ab-mock', JSON.stringify(s)); }""")
    pg.get_by_role("button", name="백업·복구").click(); pg.wait_for_timeout(300)
    with pg.expect_download() as dl3:
        pg.locator("input[type=file]").set_input_files(bkpath); pg.wait_for_timeout(800)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("복구: 복구 직전 자동 백업 + 백업 시점으로 되돌림", "before-restore" in dl3.value.suggested_filename and s["pages"]["newbie"]["profile"]["name"] == "Newbie")
    pg.get_by_role("button", name=re.compile("^중지")).click(); pg.wait_for_timeout(300)
    with pg.expect_download() as dl4:
        pg.locator(".ed-card").filter(has_text="Newbie").get_by_role("button", name="삭제").click(); pg.wait_for_timeout(600)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("삭제: 삭제 직전 자동 백업 + 계정·페이지 제거", "before-delete" in dl4.value.suggested_filename and "u7" not in s["users"] and "newbie" not in s["pages"])
    pg.get_by_role("button", name="백업·복구").click(); pg.wait_for_timeout(300)
    pg.get_by_role("button", name="@silvrki 만들기").click(); pg.wait_for_timeout(900)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    sp = s["pages"].get("silvrki", {})
    check("SILVER LAKE 가져오기: v2 형식 (이미지 분리·링크 3·운영자 소유)", sp.get("owner") == "op" and len(sp.get("links", [])) == 3 and sp.get("media", {}).get("cover") == mid(S_CV) and s["media"]["silvrki"]["cover"] == S_CV and "data:image" not in json.dumps(sp))
    pg.screenshot(path=os.path.join(SHOTS, "admin-mobile.png"), full_page=True)
    pg.goto(BASE + "edit/?h=silvrki", wait_until="networkidle"); pg.wait_for_timeout(800)
    check("운영자: 대리 편집 모드", pg.locator("#ed-title").inner_text() == "@silvrki" and pg.locator(".ed-op").count() == 1)
    ctx.close()

    # ====================== L. 언어 (영어 기본 · 한국어 전환) ======================
    G = "L"
    HANGUL = re.compile(r"[가-힣]")
    def seed_once(pg, state):  # 새로고침해도 다시 덮어쓰지 않음
        pg.add_init_script("if (!sessionStorage.getItem('seeded')) { localStorage.setItem('ab-mock', " + json.dumps(json.dumps(state)) + "); sessionStorage.setItem('seeded', '1'); }")
    ctx, pg, errs, *_ = new_page(b, lang=None, **MOBILE)
    pg.goto(BASE, wait_until="networkidle"); pg.wait_for_timeout(400)
    body = pg.locator("body").inner_text()
    check("첫 방문 기본 언어 = 영어 (공개 첫 화면)", "Create your page · Sign in" in body and not HANGUL.search(body.replace("한국어", "")) and pg.evaluate("document.documentElement.lang") == "en", body[:80])
    pg.get_by_role("button", name="한국어").click(); pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(300)
    check("언어 전환 → 한국어", "내 페이지 만들기 · 로그인" in pg.locator("body").inner_text())
    pg.reload(wait_until="networkidle"); pg.wait_for_timeout(300)
    check("선택한 언어가 저장됨 (새로고침 후에도 한국어)", "내 페이지 만들기 · 로그인" in pg.locator("body").inner_text() and pg.evaluate("localStorage.getItem('ab-lang')") == "ko")
    pg.goto(BASE + "?lang=en", wait_until="networkidle"); pg.wait_for_timeout(300)
    check("주소의 ?lang=en 으로도 전환·저장", "Create your page" in pg.locator("body").inner_text() and pg.evaluate("localStorage.getItem('ab-lang')") == "en")
    errs_landing = list(errs)
    pg.goto(BASE + "nobody-here/", wait_until="networkidle"); pg.wait_for_timeout(600)
    t404 = pg.locator("body").inner_text().replace("한국어", "")
    check("없는 주소 안내 영어 + 만들기 버튼", "Page not found" in t404 and "Create your page" in t404 and not HANGUL.search(t404), t404[:100])
    pg.goto(BASE + "silvrki/", wait_until="networkidle"); pg.wait_for_timeout(600)
    check("사용자 글은 번역하지 않음 (영어 화면에서도 원문 그대로)", seed["profile"]["bio"].split("\n")[0][:10] in pg.locator("body").inner_text() and pg.locator(".ab-lang").count() == 0)
    check("공개 첫 화면 오류 없음 (영어)", not errs_landing, "; ".join(errs_landing[:2]))
    ctx.close()

    eng = {"users": {"u1": {"email": "user@example.com", "name": "Tester", "status": "approved", "handle": "tester-1", "requestedHandle": "tester-1"}},
           "pages": {"tester-1": {"owner": "u1", "published": True, "active": True, "profile": {"name": "테스터 한글이름", "bio": "한국어 소개"}, "featured": {"enabled": True, "title": "", "subtitle": "", "url": ""},
                     "links": [{"id": "a", "title": "내 링크", "url": "https://example.com", "enabled": True, "order": 1}], "style": V2, "media": {"avatar": "", "cover": "", "bg": ""}}},
           "media": {}, "invites": {}, "auth": {"uid": "u1", "email": "user@example.com", "name": "Tester"}, "operator": False, "calls": []}
    ctx, pg, errs, _, dialogs = new_page(b, lang=None, viewport={"width": 1280, "height": 900})
    seed_once(pg, {**eng, "auth": None})
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(600)
    lg = pg.locator("#app").inner_text()
    check("로그인 화면 영어", "Continue with Google" in lg and not HANGUL.search(lg) and pg.title() == "AiRBorN · Edit my page", lg[:80])
    pg.get_by_role("button", name="Continue with Google").click(); pg.wait_for_timeout(900)
    form = pg.locator(".ed-form").inner_text()
    vals = pg.evaluate("[...document.querySelectorAll('.ed-form input, .ed-form textarea')].map(i => i.value).join(' ')")
    check("편집 화면 영어 (화면 문구에 한글 없음 — 사용자 글 제외)", "Profile" in form and "Publish" == pg.locator("#btn-publish").inner_text().strip() and not HANGUL.search(form), ", ".join(sorted(set(HANGUL.findall(form))))[:40])
    check("편집칸의 사용자 글은 그대로 (번역 안 함)", "테스터 한글이름" in vals and "내 링크" in vals)
    pf = pg.frame_locator(".ed-frame").locator("body").inner_text()
    check("미리보기의 사용자 글 그대로", "테스터 한글이름" in pf and "내 링크" in pf)
    pg.locator(".ed-form input[type=text]").first.fill("Changed")
    pg.get_by_role("button", name="한국어").click(); pg.wait_for_timeout(300)
    check("저장 안 한 변경이 있으면 언어 전환 전 확인", any("discard unsaved" in d for d in dialogs))
    pg.wait_for_load_state("networkidle"); pg.wait_for_timeout(800)
    check("편집 화면 한국어 전환", "프로필" in pg.locator(".ed-form").inner_text() and "Publish · 공개" in pg.locator("#btn-publish").inner_text())
    check("편집기 오류 없음", not errs, "; ".join(errs[:2]))
    ctx.close()

    ctx, pg, errs, *_ = new_page(b, lang=None, viewport={"width": 1280, "height": 900})
    seed_once(pg, {"users": {"op": {"email": "op@example.com", "name": "Op", "status": "approved", "handle": None},
                             "p1": {"email": "p@example.com", "name": "Pat", "status": "pending", "requestedHandle": "pat"}},
                   "pages": {}, "media": {}, "invites": {}, "auth": {"uid": "op", "email": "op@example.com", "name": "Op"}, "operator": True, "calls": []})
    pg.goto(BASE + "admin/", wait_until="networkidle"); pg.wait_for_timeout(900)
    tabs = pg.locator(".ed-tabs, [role=tablist]").first.inner_text() if pg.locator("[role=tablist]").count() else pg.locator("#app").inner_text()
    adm = pg.locator("#app").inner_text()
    check("운영자 화면 영어 (탭·안내)", "Overview" in adm and "Pending 1" in adm and not HANGUL.search(adm), ", ".join(sorted(set(HANGUL.findall(adm))))[:40])
    for tb in ("Overview", "Invites", "Backup"):
        pg.get_by_role("button", name=tb, exact=True).first.click(); pg.wait_for_timeout(400)
        tx = pg.locator("#app").inner_text()
        check(f"운영자 '{tb}' 탭 한글 없음", not HANGUL.search(tx), ", ".join(sorted(set(HANGUL.findall(tx))))[:40])
    check("운영자 화면 오류 없음 (영어)", not errs, "; ".join(errs[:2]))
    ctx.close()

    # ====================== K. 앱 안 브라우저 · 로그인 · 가입 상태 ======================
    G = "K"
    UAS = {"kakao-iphone": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.5",
           "kakao-android": "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0 Mobile Safari/537.36;KAKAOTALK 2410850",
           "instagram-iphone": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 340.0.0.22.109",
           "tiktok-iphone": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 BytedanceWebview/d8a21c6",
           "tiktok-android": "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0 Mobile Safari/537.36 trill_350102 BytedanceWebview/d8a21c6",
           "line-android": "Mozilla/5.0 (Linux; Android 14; SM-S918N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0 Mobile Safari/537.36 Line/14.10.0"}
    for name, ua in UAS.items():
        ctx, pg, errs, reqs, _ = new_page(b, lang=None, user_agent=ua, viewport={"width": 390, "height": 800}, is_mobile=True, has_touch=True)
        ctx.route(re.compile(r".*/store\.js(\?.*)?$"), lambda route: None)  # Firebase 모듈이 응답하지 않는 상황(앱 안 멈춤) 재현
        pg.goto(BASE + "edit/?invite=abc123", wait_until="commit"); pg.wait_for_timeout(1500)
        t = pg.locator("#app").inner_text()
        if name.startswith("kakao"):
            check(f"{name}: 카카오톡 바깥 브라우저 열기 자동 1회 (초대 코드 포함 주소)", any(u.startswith("kakaotalk://web/openExternal?url=") and "invite%3Dabc123" in u for u in reqs) and pg.evaluate("sessionStorage.getItem('ab-ext')") == "1")
        check(f"{name}: Firebase 없이도 바깥 브라우저 안내가 바로 뜸", pg.locator("#ed-inapp").count() == 1 and "Open in Browser" in t and "Copy Link" in t and "Continue with Google" not in t, t[:60])
        check(f"{name}: 안내의 링크에 초대 코드 유지", "invite=abc123" in pg.locator("#ed-inapp .ed-url").inner_text() and "openExternalBrowser" not in pg.locator("#ed-inapp .ed-url").inner_text())
        check(f"{name}: 머리글도 영어 + 로그아웃 버튼 숨김", pg.locator("#ed-title").inner_text() == "My page" and not pg.locator("#btn-out").is_visible())
        check(f"{name}: 로그인 모듈(store.js)을 부르지 않음", not any(re.search(r"/store\.js", u) for u in reqs))
        if name == "line-android":
            check("LINE: 바깥 브라우저 열기 파라미터 + 초대 유지", "openExternalBrowser=1" in pg.url and "invite=abc123" in pg.url, pg.url)
        ctx.close()
    ctx, pg, errs, reqs, _ = new_page(b, user_agent=UAS["kakao-iphone"], viewport={"width": 390, "height": 800})
    pg.goto(BASE + "edit/?invite=abc123", wait_until="commit"); pg.wait_for_timeout(1200)
    check("카카오톡: 한국어 안내 (Safari·Chrome 안내)", "브라우저에서 열어 주세요" in pg.locator("#app").inner_text() and "링크 복사" in pg.locator("#app").inner_text())
    ctx.close()
    for name in ("kakao-iphone", "kakao-android", "instagram-iphone", "tiktok-android"):
        ctx, pg, errs, reqs, _ = new_page(b, lang=None, user_agent=UAS[name], viewport={"width": 390, "height": 800}, is_mobile=True)
        pg.goto(BASE + "silvrki/", wait_until="networkidle"); pg.wait_for_timeout(700)
        check(f"{name}: 공개 페이지는 로그인 없이 바로 열림", "SILVER LAKE" in pg.locator("body").inner_text() and pg.locator("a.btn").count() >= 3 and not errs and not any("store.js" in u for u in reqs), "; ".join(errs[:1]))
        pg.goto(BASE + "silvrki", wait_until="networkidle"); pg.wait_for_timeout(500)
        check(f"{name}: 끝의 / 없이 열어도 같은 페이지", "SILVER LAKE" in pg.locator("body").inner_text())
        ctx.close()

    # 로그인 실패 → 안내 → 재시도
    ctx, pg, errs, *_ = new_page(b, lang=None, **MOBILE)
    seed_once(pg, {**eng, "auth": None, "signInError": "auth/popup-blocked"})
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(500)
    pg.get_by_role("button", name="Continue with Google").click(); pg.wait_for_timeout(500)
    check("로그인 팝업 차단: 이유와 다시 시도 안내 (리디렉트로 넘어가지 않음)", "sign-in window was blocked" in pg.locator("#ed-login-err").inner_text() and "/edit/" in pg.url)
    pg.get_by_role("button", name="Continue with Google").click(); pg.wait_for_timeout(900)
    check("다시 누르면 로그인 → 내 페이지", pg.locator("#ed-title").inner_text() == "@tester-1")
    pg.get_by_role("button", name="Sign out").click(); pg.wait_for_timeout(500)
    check("로그아웃 → 로그인 화면", pg.locator("#btn-login").count() == 1)
    pg.get_by_role("button", name="Continue with Google").click(); pg.wait_for_timeout(900)
    check("다시 로그인하면 내 페이지가 그대로 열림", pg.locator("#ed-title").inner_text() == "@tester-1" and "테스터 한글이름" in pg.evaluate("[...document.querySelectorAll('.ed-form input')].map(i => i.value).join(' ')"))
    ctx.close()

    # 초대 상태별 안내
    now_ms = int(time.time() * 1000)
    invs = {"usedcode1": {"active": False, "usedBy": "zz", "expiresAt": now_ms + 864e5}, "oldcode11": {"active": True, "expiresAt": now_ms - 1000},
            "okcode111": {"active": True, "expiresAt": now_ms + 864e5}, "revoked11": {"active": False, "expiresAt": now_ms + 864e5}}
    newbie = {"uid": "n1", "email": "new@example.com", "name": "Newbie"}
    for code, want in (("usedcode1", "used"), ("oldcode11", "expired"), ("revoked11", "revoked"), ("nosuch999", "missing")):
        ctx, pg, *_ = new_page(b, lang=None, **MOBILE)
        seed_once(pg, {**eng, "users": {}, "pages": {}, "invites": invs, "auth": newbie})
        pg.goto(BASE + f"edit/?invite={code}", wait_until="networkidle"); pg.wait_for_timeout(700)
        bad = pg.locator("#ed-bad-invite")
        msgs = {"used": "already been used", "revoked": "no longer active", "expired": "has expired", "missing": "couldn't find this invite"}
        check(f"초대 {want}: 상태별 안내 + 일반 신청으로 이어짐", bad.count() == 1 and bad.get_attribute("data-state") == want and msgs[want] in bad.inner_text() and pg.get_by_role("button", name="Send request").count() == 1)
        ctx.close()

    # 유효 초대: 주소 충돌 실패 → 초대 그대로 → 다른 주소로 재시도 성공
    ctx, pg, errs, *_ = new_page(b, lang=None, **MOBILE)
    seed_once(pg, {**eng, "users": {}, "invites": invs, "auth": newbie})
    pg.goto(BASE + "edit/?invite=okcode111", wait_until="networkidle"); pg.wait_for_timeout(700)
    check("유효 초대: 바로 만들기 화면", pg.get_by_role("button", name="Create page").count() == 1 and pg.locator("#ed-bad-invite").count() == 0)
    pg.locator("input").nth(1).fill("tester-1"); pg.get_by_role("button", name="Create page").click(); pg.wait_for_timeout(700)
    sx = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("가입 실패(주소 사용 중): 이유 안내 + 초대는 사용 처리되지 않음", "address is taken" in pg.locator("#ed-req-err").inner_text() and sx["invites"]["okcode111"]["active"] is True and "usedBy" not in sx["invites"]["okcode111"] and "n1" not in sx["users"])
    check("실패 후 버튼 다시 사용 가능", pg.get_by_role("button", name="Create page").is_enabled())
    pg.locator("input").nth(1).fill("newbie-page"); pg.get_by_role("button", name="Create page").click(); pg.wait_for_timeout(1200)
    sx = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("재시도 성공: 가입 완료 시점에만 초대 사용 처리", sx["invites"]["okcode111"].get("usedBy") == "n1" and sx["users"]["n1"]["status"] == "approved" and pg.locator("#ed-title").inner_text() == "@newbie-page")
    ctx.close()

    # 초대가 그 사이 다른 사람에게 쓰인 경우
    ctx, pg, *_ = new_page(b, lang=None, **MOBILE)
    seed_once(pg, {**eng, "users": {}, "invites": invs, "auth": newbie})
    pg.goto(BASE + "edit/?invite=okcode111", wait_until="networkidle"); pg.wait_for_timeout(700)
    pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('ab-mock')); s.invites.okcode111.active = false; s.invites.okcode111.usedBy = 'other'; localStorage.setItem('ab-mock', JSON.stringify(s)); }")
    pg.locator("input").nth(1).fill("fresh-one"); pg.get_by_role("button", name="Create page").click(); pg.wait_for_timeout(700)
    check("가입 실패(초대가 방금 사용됨): 초대 문제로 안내", "just used or has expired" in pg.locator("#ed-req-err").inner_text())
    ctx.close()

    # 일반 신청 실패 → 재시도 / 대기 → 운영자 승인 자동 반영 / 이용 제한
    ctx, pg, *_ = new_page(b, lang=None, **MOBILE)
    seed_once(pg, {**eng, "users": {}, "pages": {}, "auth": newbie, "failRequest": True})
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(600)
    pg.locator("input").nth(1).fill("waiter"); pg.get_by_role("button", name="Send request").click(); pg.wait_for_timeout(500)
    check("신청 실패: 이유 + 다시 시도 가능", "Couldn't send your request" in pg.locator("#ed-req-err").inner_text() and pg.get_by_role("button", name="Send request").is_enabled())
    pg.get_by_role("button", name="Send request").click(); pg.wait_for_timeout(800)
    check("신청 성공 → 승인 대기 화면", pg.locator("#ed-pending").get_attribute("data-state") == "pending" and "Waiting for approval" in pg.locator("#app").inner_text() and "waiter" in pg.locator("#app").inner_text())
    pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('ab-mock')); s.users.n1.status = 'approved'; s.users.n1.handle = 'waiter';
      s.pages.waiter = { owner: 'n1', published: false, active: true, profile: { name: 'Newbie', bio: '' }, featured: { enabled: true, title: '', subtitle: '', url: '' }, links: [], style: {}, media: { avatar: '', cover: '', bg: '' } };
      localStorage.setItem('ab-mock', JSON.stringify(s)); }""")
    pg.wait_for_timeout(700)
    check("운영자 승인 → 대기 화면에 승인 알림 자동 표시", pg.locator("#ed-approved").count() == 1)
    pg.wait_for_timeout(1500)
    check("승인 후 새로고침 없이 편집 화면으로", pg.locator("#ed-title").inner_text() == "@waiter" and pg.locator(".ed-form").count() == 1)
    pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('ab-mock')); s.users.n1.status = 'suspended'; localStorage.setItem('ab-mock', JSON.stringify(s)); }")
    pg.reload(wait_until="networkidle"); pg.wait_for_timeout(800)
    check("이용 제한 계정: 제한 안내 (편집 불가)", pg.locator("#ed-pending").get_attribute("data-state") == "suspended" and "restricted" in pg.locator("#app").inner_text() and pg.locator(".ed-form").count() == 0)
    ctx.close()

    # 승인됐는데 페이지 문서가 없는 경우: 안내만, 반복 읽기 없음 (검증 담당 지적 1)
    ctx, pg, *_ = new_page(b, lang=None, **MOBILE)
    seed_once(pg, {**eng, "users": {"n1": {"email": "new@example.com", "name": "N", "status": "approved", "handle": "ghost", "requestedHandle": "ghost"}}, "pages": {}, "auth": newbie})
    pg.add_init_script("window.__gu = 0;")
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(3000)
    st = pg.locator("#ed-pending").get_attribute("data-state") if pg.locator("#ed-pending").count() else None
    loads = pg.evaluate("performance.getEntriesByType('navigation').length")
    t1 = pg.locator("#app").inner_text(); pg.wait_for_timeout(1500)
    check("승인+페이지 없음: '페이지 없음' 안내, 화면 반복 전환 없음", st == "nopage" and pg.locator("#app").inner_text() == t1 and pg.locator("#ed-approved").count() == 0)
    ctx.close()
    # 옛 HTML(i18n.js 없음)과 새 edit.js 가 섞여도 멈추지 않음 (검증 담당 지적 2)
    ctx, pg, errs, *_ = new_page(b, lang=None, **MOBILE)
    ctx.route(re.compile(r".*/i18n\.js(\?.*)?$"), lambda route: route.fulfill(status=404, body=""))
    seed_once(pg, {**eng, "auth": None})
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(700)
    check("i18n.js 를 못 받아도 편집기 동작 (한국어 원문으로 표시)", pg.locator("#btn-login").count() == 1 and "Google로 로그인" in pg.locator("#btn-login").inner_text())
    ctx.close()

    # ====================== U. 첫 화면 · 템플릿 · 임시 저장/공개/버전 · 속도 ======================
    G = "U"
    ctx, pg, errs, reqs, _ = new_page(b, lang=None, viewport={"width": 360, "height": 640}, device_scale_factor=2, is_mobile=True, has_touch=True)
    pg.goto(BASE + "silvrki/", wait_until="networkidle"); pg.wait_for_timeout(900)
    fold = pg.evaluate("""() => { const H = innerHeight, v = e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= H && r.height > 0; };
      return { links: [...document.querySelectorAll('a.btn')].filter(v).length, name: v(document.querySelector('.name')), bio: !!document.querySelector('.bio') && document.querySelector('.bio').getBoundingClientRect().top < H,
               feat: document.querySelector('.feat').getBoundingClientRect().top < H, h: [...new Set([...document.querySelectorAll('a.btn')].map(b => Math.round(b.getBoundingClientRect().height)))] }; }""")
    check("360×640 첫 화면: 이름·소개·대표 콘텐츠 + 링크 3개", fold["links"] >= 3 and fold["name"] and fold["bio"] and fold["feat"], str(fold))
    check("링크 버튼 높이 48~56px", all(48 <= x <= 56 for x in fold["h"]), str(fold["h"]))
    check("아이콘 + 글자 함께 표시", pg.locator("a.btn svg.ic").count() == pg.locator("a.btn").count() and pg.locator("a.btn .label").count() == pg.locator("a.btn").count())
    check("공개 페이지는 편집기 사전(i18n-app.js)·로그인 모듈을 받지 않음", not any(re.search(r"i18n-app\.js|store\.js|gstatic", u) for u in reqs))
    fsr = [u for u in reqs if "firestore.googleapis.com" in u and "/pages/" in u]
    check("데이터 요청은 HTML 단계에서 미리 시작하고 1번만 (preload 재사용)", len(fsr) == 1 and 'rel="preload"' in open(os.path.join(SITE, "silvrki", "index.html"), encoding="utf-8").read())
    ctx.close()
    ctx, pg, *_ = new_page(b, lang=None, viewport={"width": 390, "height": 844})
    pg.goto(BASE + "rosey/", wait_until="networkidle"); pg.wait_for_timeout(700)
    cr = pg.evaluate("() => { const c = getComputedStyle(document.querySelector('.name')).color; return c; }")
    check("글자색 = 배경색인 페이지도 읽히는 색으로 표시 (저장값은 그대로)", cr not in ("rgb(6, 8, 7)",), cr)
    ctx.close()

    # 느린·실패한 Firestore: 무한 로딩 없음
    ctx, pg, *_ = new_page(b, lang=None, viewport={"width": 390, "height": 844})
    ctx.unroute("https://firestore.googleapis.com/**"); ctx.route("https://firestore.googleapis.com/**", lambda route: None)
    pg.goto(BASE + "?u=silvrki", wait_until="commit"); pg.wait_for_timeout(1500)
    check("응답이 늦으면 '불러오는 중' 표시 (빈 화면 없음)", pg.locator("#ab-loading").count() == 1)
    pg.wait_for_timeout(8000)
    check("8초 안에 응답 없으면 '다시 시도' 화면 (무한 로딩 없음)", pg.locator("#ab-retry").count() == 1 and pg.locator("#ab-loading").count() == 0)
    ctx.close()

    # 편집기: 템플릿·대표 콘텐츠 방식·강조·임시 저장·버전·숨기기·미리보기 크기
    pub0 = {"owner": "u1", "published": True, "active": True, "profile": {"name": "Live Name", "bio": "x " * 150}, "featured": {"enabled": True, "title": "Feat", "subtitle": "", "url": "https://example.com/f"},
            "links": [{"id": "a", "title": "One", "url": "https://example.com/1", "enabled": True, "order": 1}, {"id": "b", "title": "Two", "url": "https://example.com/2", "enabled": True, "order": 2}],
            "style": V2, "media": {"avatar": "", "cover": "", "bg": ""}}
    ctx, pg, errs, _, dialogs = new_page(b, lang=None, viewport={"width": 1280, "height": 900})
    seed_once(pg, {**eng, "pages": {"tester-1": pub0}})
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(1000)
    check("편집기 구역 이동: Profile·Links·Appearance·Publish", pg.locator(".ed-secnav a").all_inner_texts() == ["Profile", "Links", "Appearance", "Publish"], str(pg.locator(".ed-secnav a").all_inner_texts()))
    check("상태 표시: 공개 중", pg.locator("#ed-state").get_attribute("data-state") == "live" and pg.locator("#btn-publish").is_disabled())
    fr = pg.frame_locator(".ed-frame")
    check("미리보기: 긴 소개는 3줄로 접힘", fr.locator(".bio.clamp.more").count() == 1)
    fr.locator(".bio").click(); pg.wait_for_timeout(200)
    check("소개 탭하면 펼침", fr.locator(".bio.clamp").count() == 0)
    pg.locator('[data-tpl="clean"]').click(); pg.wait_for_timeout(500)
    cls = fr.locator("body").get_attribute("class")
    check("템플릿 Clean: 밝은 배경·채움 버튼·작은 카드", "tpl-clean" in cls and "btn-solid" in cls and "light-ui" in cls and fr.locator(".card.small").count() == 1, cls)
    pg.locator('[data-tpl="artist"]').click(); pg.wait_for_timeout(400)
    check("템플릿 Artist", "tpl-artist" in fr.locator("body").get_attribute("class") and fr.locator(".card.small").count() == 0)
    pg.locator('[data-layout="button"]').click(); pg.wait_for_timeout(400)
    check("대표 콘텐츠: 버튼 방식", fr.locator(".featured.f-button a.btn.hl").count() == 1)
    pg.locator('[data-layout="card"]').click(); pg.wait_for_timeout(400)
    check("대표 콘텐츠: 작은 카드 방식", fr.locator(".card.small").count() == 1)
    pg.locator(".ed-link").nth(1).locator(".ed-star").click(); pg.wait_for_timeout(400)
    check("링크 강조(☆): 미리보기에 강조 표시", pg.frame_locator(".ed-frame").locator("a.btn.hl").count() == 1)
    pg.locator("#sec-profile input[type=text]").fill("Draft Name")
    check("변경하면 '저장 안 된 변경' + 임시 저장 가능", pg.locator("#ed-state").get_attribute("data-state") == "dirty" and pg.locator("#btn-draft").is_enabled())
    pg.locator("#btn-draft").click(); pg.wait_for_timeout(500)
    sx = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("임시 저장: 공개 문서는 그대로 (방문자에게 안 보임)", sx["pages"]["tester-1"]["profile"]["name"] == "Live Name" and sx["drafts"]["tester-1"]["page"]["profile"]["name"] == "Draft Name" and pg.locator("#ed-state").get_attribute("data-state") == "draft")
    pg.reload(wait_until="networkidle"); pg.wait_for_timeout(900)
    check("다시 열면 임시 저장본 이어서 편집", pg.locator("#sec-profile input[type=text]").input_value() == "Draft Name" and pg.locator("#ed-state").get_attribute("data-state") == "draft")
    pg.locator("#btn-discard").click(); pg.wait_for_timeout(600)
    sx = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("변경 취소: 공개본으로 되돌리고 임시본 삭제", pg.locator("#sec-profile input[type=text]").input_value() == "Live Name" and "tester-1" not in sx.get("drafts", {}) and pg.locator("#ed-state").get_attribute("data-state") == "live")
    pg.locator("#sec-profile input[type=text]").fill("Second Name"); pg.locator("#btn-publish").click(); pg.wait_for_timeout(700)
    pg.locator("#sec-profile input[type=text]").fill("Third Name"); pg.locator("#btn-publish").click(); pg.wait_for_timeout(700)
    sx = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("Publish 1번으로 공개 + 직전 공개본 버전 보관", sx["pages"]["tester-1"]["profile"]["name"] == "Third Name" and [v["page"]["profile"]["name"] for v in sx["history"]["tester-1"]["versions"]] == ["Second Name", "Live Name"])
    pg.locator("#btn-versions").click(); pg.wait_for_timeout(500)
    pg.locator('[data-version="1"]').click(); pg.wait_for_timeout(400)
    check("이전 버전 불러오기 → 편집칸에 반영 (Publish 전까지 공개 안 됨)", pg.locator("#sec-profile input[type=text]").input_value() == "Live Name" and pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")["pages"]["tester-1"]["profile"]["name"] == "Third Name")
    pg.locator("#btn-pv-desktop").click(); pg.wait_for_timeout(900)
    dv = pg.evaluate("() => { const f = document.querySelector('.ed-bigbox.desktop iframe'); return f ? [f.offsetWidth, f.contentDocument.querySelector('.name') && f.contentDocument.querySelector('.name').textContent] : null; }")
    check("데스크톱 미리보기 (1280px 화면, 편집 중 내용)", dv and dv[0] == 1280 and dv[1] == "Live Name", str(dv))
    pg.locator("#btn-pv-close").click(); pg.locator("#btn-pv-full").click(); pg.wait_for_timeout(900)
    check("전체 화면 미리보기", pg.locator(".ed-bigbox.full iframe").count() == 1)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
    check("Esc 로 미리보기 닫기", pg.locator("#ed-overlay").count() == 0)
    pg.locator("#btn-discard").click(); pg.wait_for_timeout(400)
    pg.locator("#btn-hide").click(); pg.wait_for_timeout(500)
    sx = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("페이지 숨기기: 공개 꺼짐, 내용은 그대로", sx["pages"]["tester-1"]["published"] is False and sx["pages"]["tester-1"]["profile"]["name"] == "Third Name" and pg.locator("#ed-state").get_attribute("data-state") == "hidden")
    # 검증 담당 지적: 숨기기 때 저장 안 한 편집 유지 / 숨긴 뒤 다시 공개해도 버전 기록
    pg.locator("#sec-profile input[type=text]").fill("Unsaved Edit"); pg.wait_for_timeout(100)
    check("숨긴 상태에서도 저장 안 한 편집은 '변경 있음' 유지", pg.locator("#ed-state").get_attribute("data-state") == "dirty" and pg.locator("#btn-draft").is_enabled())
    pg.locator("#btn-publish").click(); pg.wait_for_timeout(700)
    sx = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("숨긴 뒤 다시 공개: 직전 내용이 버전 기록에", sx["pages"]["tester-1"]["published"] is True and sx["history"]["tester-1"]["versions"][0]["page"]["profile"]["name"] == "Third Name")
    check("편집기 오류 없음 (템플릿·버전·미리보기)", not errs, "; ".join(errs[:2]))
    ctx.close()
    # 그라데이션 대비: 위(흰)·아래(검정) 모두에서 읽히는 글자
    ctx, pg, *_ = new_page(b, lang=None, viewport={"width": 390, "height": 844})
    pg.goto(BASE + "preview.html", wait_until="networkidle")
    worst = pg.evaluate("""() => { AiRBorN.render(document.getElementById('root'), { profile: { name: 'Grad' }, links: [], style: { bg: '#ffffff', bg2: '#000000', text: '#777777' } }, {});
      const c = getComputedStyle(document.documentElement).getPropertyValue('--silver').trim(); return [c, Math.min(AiRBorN.contrast(c, '#ffffff'), AiRBorN.contrast(c, '#000000'))]; }""")
    check("그라데이션 배경: 바꾼 글자색이 원래보다 나빠지지 않음", worst[1] >= 4.4, str(worst))
    btn = pg.evaluate("""() => { AiRBorN.render(document.getElementById('root'), { profile: { name: 'B' }, featured: { enabled: true, title: 'No link', layout: 'button' }, links: [], style: {} }, {}); return [document.querySelectorAll('.featured .btn').length, document.querySelectorAll('.card.small').length]; }""")
    check("대표 콘텐츠 버튼 방식인데 주소 없음 → 눌리지 않는 버튼 대신 카드", btn == [0, 1], str(btn))
    ctx.close()
    # 휴대폰 미리보기 탭에서도 긴 소개 3줄 접기
    ctx, pg, *_ = new_page(b, lang=None, **MOBILE)
    seed_once(pg, {**eng, "pages": {"tester-1": pub0}})
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(800)
    pg.get_by_role("tab", name="Preview").click(); pg.wait_for_timeout(700)
    check("휴대폰 미리보기 탭: 긴 소개 3줄 접힘 (공개 화면과 같게)", pg.frame_locator(".ed-frame").locator(".bio.clamp.more").count() == 1)
    ctx.close()

    # 공개 실패 → 변경 유지·다시 시도
    ctx, pg, *_ = new_page(b, lang=None, **MOBILE)
    seed_once(pg, {**eng, "pages": {"tester-1": pub0}, "failPublish": True})
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(800)
    pg.locator("#sec-profile input[type=text]").fill("Retry Name"); pg.locator("#btn-publish").click(); pg.wait_for_timeout(500)
    check("공개 실패: 이유 표시, 변경 유지, 다시 누를 수 있음", "Couldn't publish" in pg.locator("#status").inner_text() and pg.locator("#btn-publish").is_enabled() and pg.locator("#sec-profile input[type=text]").input_value() == "Retry Name")
    pg.locator("#btn-publish").click(); pg.wait_for_timeout(600)
    check("다시 누르면 공개", pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")["pages"]["tester-1"]["profile"]["name"] == "Retry Name")
    ctx.close()
    for w in (360, 390, 430):
        ctx, pg, *_ = new_page(b, lang=None, viewport={"width": w, "height": 800}, is_mobile=True, has_touch=True)
        seed_once(pg, {**eng, "pages": {"tester-1": pub0}})
        pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(800)
        hs = pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1")
        small = pg.evaluate("[...document.querySelectorAll('.ed-app button, .ed-savebar button')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 44).map(e => e.textContent)")
        check(f"편집기 {w}px: 가로 스크롤 없음·버튼 44px 이상", not hs and not small, str(small)[:80])
        ctx.close()

    # 배포 버전 표시(옛 캐시와 섞임 방지)
    eh = open(os.path.join(SITE, "edit", "index.html"), encoding="utf-8").read()
    uh = open(os.path.join(SITE, "silvrki", "index.html"), encoding="utf-8").read()
    check("배포 HTML의 js·css 주소에 버전(?v=) 표시", all(re.search(x + r"\?v=[0-9a-f]{10}", eh) for x in (r"edit\.js", r"i18n\.js", r"editor\.css")) and re.search(r"\.\./app\.js\?v=[0-9a-f]{10}", uh) is not None)
    ctx, pg, errs, reqs, _ = new_page(b, lang=None, **MOBILE)
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(500)
    check("편집기가 부르는 store.js 에도 같은 버전", any(re.search(r"/store\.js\?v=[0-9a-f]{10}$", u) for u in reqs))
    ctx.close()
    b.close()

# ====================== R. 보안 규칙 (정적 검사) ======================
G = "R"
rules = open(os.path.join(ROOT, "firebase", "firestore.rules"), encoding="utf-8").read()
check("규칙: 링크는 30개까지 (항목별 검사는 규칙 평가 한도로 불가 → 화면에서 https 만 표시)", "l.size() <= 30" in rules)
check("규칙: 시스템 예약 주소(edit·admin 등) 신청·생성 불가", "!(h in ['edit', 'admin'" in rules)
pg_rules = rules.split("match /pages/{handle}")[1].split("match /media")[0]
md_rules = rules.split("match /media/{handle}")[1]
check("규칙: 페이지 수정 필드 허용 목록 (owner·active 제외)", "hasOnly(['published', 'profile', 'featured', 'links', 'style', 'media', 'updatedAt'])" in pg_rules)
check("규칙: 페이지 삭제는 운영자만, 생성은 운영자 또는 유효 초대의 1회 가입", "allow delete: if isOperator() && handleOk(handle);" in pg_rules and "allow create: if (isOperator() && handleOk(handle)) || joinPageOk(handle);" in pg_rules)
check("규칙: 초대 가입 = 계정·페이지·초대 사용 처리를 서로 확인 (getAfter), 기존 계정 불가, 기본값 페이지만",
      all(k in rules for k in ("getAfter(inviteDoc(u.inviteCode)).data.usedBy == uid", "!exists(/databases/$(database)/documents/users/$(request.auth.uid))",
                               "p.published == false", "p.links == []", "resource.data.active == true && resource.data.expiresAt > request.time")))
check("규칙: 공개 변경 표시(meta/changes)는 시각 하나만, 승인된 사용자·운영자만 기록", "match /meta/{id}" in rules and "request.resource.data.keys().hasOnly(['at']) && request.resource.data.at == request.time" in rules)
check("규칙: 본인 페이지만 (승인·배정 주소·주인·활성)", "myUser().handle == h && pageOf(h).owner == request.auth.uid && pageOf(h).active == true" in rules)
check("규칙: 프로필·대표·스타일·이미지ID 허용 목록과 형식", all(x in rules for x in ("hasOnly(['name', 'bio'])", "hasOnly(['enabled', 'title', 'subtitle', 'url', 'layout'])", "hasOnly(['bg', 'bg2', 'text', 'accent', 'button', 'shape', 'glow', 'overlay', 'template'])", "f.layout in ['large', 'card', 'button']", "s.template in ['minimal', 'artist', 'clean']", "hexOk(s.bg)", "idOk(m.avatar)")))
check("규칙: 이미지 문서 — 주인만 쓰기·크기 제한·공개 페이지 것만 공개", "ownsHandle(handle)" in md_rules and "imgOk(request.resource.data.cover, 450000)" in md_rules and "isPublic(pageOf(handle))" in md_rules)
check("규칙: 본인 신청은 '대기'로만 + 초대 코드는 유효한 것만", "request.resource.data.status == 'pending' && request.resource.data.handle == null" in rules and "invites/$(request.resource.data.inviteCode)).data.active == true" in rules)
check("규칙: 사용자·초대 목록은 운영자만", rules.split("match /users/{uid}")[1].split("allow create")[0].count("allow list: if isOperator();") == 1 and "allow list, create, delete: if isOperator();" in rules and "allow update: if isOperator() || joinInviteOk(code);" in rules)
check("규칙: 운영자는 이메일 인증된 지정 계정만", "email_verified == true" in rules and "__OPERATOR_EMAILS__" in rules)
check("규칙: 나머지 모든 경로 차단", "match /{document=**} { allow read, write: if false; }" in rules)

httpd.shutdown()
fails = [x for x in results if not x[2]]
names = {"B": "빌드·배포물", "P": "공개 페이지·브랜드 잠금", "E": "편집기 (휴대폰·PC)", "O": "운영자 (권한·초대·관리·백업)", "R": "보안 규칙 정적 검사"}
with open(os.path.join(TESTS, "report.md"), "w", encoding="utf-8") as f:
    f.write(f"# AiRBorN 자동 검증 — {time.strftime('%Y-%m-%d %H:%M')}\n\n**통과 {len(results)-len(fails)} / 전체 {len(results)}**\n\n")
    for g in "BPEOR":
        rows = [x for x in results if x[0] == g]
        f.write(f"## {g}. {names[g]} — {sum(x[2] for x in rows)}/{len(rows)}\n\n| 결과 | 항목 | 비고 |\n|---|---|---|\n")
        for _, n, ok, dd in rows:
            f.write(f"| {'✅' if ok else '❌'} | {n} | {str(dd).replace('|', '/')[:160]} |\n")
        f.write("\n")
    f.write("※ 모바일은 크롬 에뮬레이션, Firebase 는 흉내 데이터. 실제 권한 검증은 live_rules_report.md.\n")
print(f"\n{len(results)-len(fails)}/{len(results)} passed")
sys.exit(1 if fails else 0)
