#!/usr/bin/env python3
"""AiRBorN 자동 검증.  python tests/verify.py  → tests/report.md

Firebase 는 흉내 낸 데이터로 대체합니다 (공개 페이지: Firestore REST 응답 가로채기, 편집기·운영자: tests/mock-store.js).
보안 규칙(firestore.rules)의 실제 동작은 실 프로젝트 검증(tests/live_rules_check.md)에서 따로 확인합니다.
모바일 결과는 크롬 에뮬레이션입니다 (실제 기기와 구분).
"""
import base64, functools, http.server, io, json, os, re, shutil, socketserver, subprocess, sys, tempfile, threading, time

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

# ---------- 테스트용 빌드: config 에 가짜 프로젝트 ID ----------
work = tempfile.mkdtemp()
shutil.copytree(os.path.join(ROOT, "site"), os.path.join(work, "site"))
shutil.copytree(os.path.join(ROOT, "tools"), os.path.join(work, "tools"))
cfgp = os.path.join(work, "site", "config.js")
_cfg = open(cfgp, encoding="utf-8").read().replace('projectId: ""', 'projectId: "ab-test"').replace('apiKey: ""', 'apiKey: "k"')
open(cfgp, "w", encoding="utf-8").write(_cfg)
seed = json.load(open(os.path.join(ROOT, "site", "seed", "silvrki.json"), encoding="utf-8"))
PAGES = {
    "silvrki": {**seed, "owner": "op", "active": True},
    "rosey": {"owner": "u2", "published": True, "active": True, "profile": {"name": "<img src=x onerror=alert(1)>Rosey", "bio": "<script>alert(1)</script>\nline2", "avatar": "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4="},
              "featured": {"enabled": True, "title": "Cover", "subtitle": "", "url": "javascript:alert(1)", "image": ""},
              "links": [{"id": "a", "title": "Good", "url": "https://example.com/a", "enabled": True, "order": 1},
                        {"id": "b", "title": "Bad js", "url": "javascript:alert(1)", "enabled": True, "order": 2},
                        {"id": "c", "title": "Plain http", "url": "http://example.com", "enabled": True, "order": 3},
                        {"id": "d", "title": "Hidden", "url": "https://example.com/d", "enabled": False, "order": 4}],
              "style": {"accent": "rose", "glow": False},
              "brand": "HACKED", "css": "body{display:none}", "footer": "not airborn", "badge": "X"},
    "secret": {"owner": "u3", "published": False, "active": True, "profile": {"name": "Secret"}, "links": []},
    "banned": {"owner": "u4", "published": True, "active": False, "profile": {"name": "Banned"}, "links": []},
    "admin": {"owner": "u5", "published": True, "active": True, "profile": {"name": "reserved"}, "links": []},
}
fix = os.path.join(work, "pages.json"); json.dump(PAGES, open(fix, "w"))
env = dict(os.environ, AB_SITE_URL="https://example.github.io/airborn/")
r = subprocess.run([sys.executable, os.path.join(work, "tools", "build_site.py"), "--fixture", fix], env=env, capture_output=True, text=True)
SITE = os.path.join(work, "_site")

def enc(v):
    if isinstance(v, bool): return {"booleanValue": v}
    if isinstance(v, int): return {"integerValue": str(v)}
    if isinstance(v, str): return {"stringValue": v}
    if v is None: return {"nullValue": None}
    if isinstance(v, list): return {"arrayValue": {"values": [enc(x) for x in v]}}
    if isinstance(v, dict): return {"mapValue": {"fields": {k: enc(x) for k, x in v.items()}}}
    return {"nullValue": None}

# /airborn/ 경로로 서빙 (GitHub Pages 와 같은 구조), 없는 경로는 404.html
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
    m = re.search(r"/documents/pages/([^/?]+)$", route.request.url.split("?")[0])
    h = m.group(1) if m else ""
    p = PAGES.get(h)
    if not p or not p.get("published") or p.get("active") is False:  # 규칙 흉내: 비공개·중지 페이지는 거부
        return route.fulfill(status=403, body='{"error":{"code":403}}', content_type="application/json")
    route.fulfill(status=200, content_type="application/json", body=json.dumps({"name": f"projects/ab-test/databases/(default)/documents/pages/{h}", "fields": {k: enc(v) for k, v in p.items()}}))

def new_page(b, **opts):
    ctx = b.new_context(**opts)
    pg = ctx.new_page()
    errs, reqs, dialogs = [], [], []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("request", lambda q: reqs.append(q.url))
    pg.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
    ctx.route("https://firestore.googleapis.com/**", firestore_route)
    ctx.route("**/store.js", lambda route: route.fulfill(status=200, content_type="text/javascript", body=MOCK))
    return ctx, pg, errs, reqs, dialogs

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()

    # ====================== B. 빌드 ======================
    G = "B"
    check("빌드 성공", r.returncode == 0, (r.stdout + r.stderr).strip()[-120:])
    built = sorted(d for d in os.listdir(SITE) if os.path.isdir(os.path.join(SITE, d)) and os.path.exists(os.path.join(SITE, d, "index.html")) and d not in ("edit", "admin"))
    check("공개+활성 사용자만 개별 페이지 생성 (비공개·중지·예약어 제외)", built == ["rosey", "silvrki"], str(built))
    shell = open(os.path.join(SITE, "silvrki", "index.html"), encoding="utf-8").read()
    check("개별 페이지에 공유(OG) 태그: 이름·소개·이미지·정식 주소", all(k in shell for k in ('og:title" content="SILVER LAKE · AiRBorN"', 'og:image" content="https://example.github.io/airborn/silvrki/og.jpg"', 'rel="canonical" href="https://example.github.io/airborn/silvrki/"', "summary_large_image")))
    og = Image.open(os.path.join(SITE, "silvrki", "og.jpg"))
    check("개별 공유 이미지 1200×630 생성", og.size == (1200, 630))
    check("공유 태그에 HTML 주입 무력화", "<img src=x" not in open(os.path.join(SITE, "rosey", "index.html"), encoding="utf-8").read().split("<!--HEAD:END-->")[0].split("og:title")[1][:200])
    check("배포물에 테스트·규칙·도구 파일 없음", not any(os.path.exists(os.path.join(SITE, x)) for x in ("tests", "firebase", "tools", "mock-store.js")))
    allhtml = "".join(open(os.path.join(dp, f), encoding="utf-8").read() for dp, _, fs in os.walk(SITE) for f in fs if f.endswith(".html"))
    check("모든 HTML에 인라인 스크립트 없음 (CSP script-src self)", not re.search(r"<script(?![^>]*\bsrc=)[^>]*>", allhtml))

    # ====================== P. 공개 페이지 ======================
    G = "P"
    for name, vp in (("iphone", MOBILE), ("android360", dict(viewport={"width": 360, "height": 740}, is_mobile=True, has_touch=True))):
        ctx, pg, errs, reqs, _ = new_page(b, **vp, reduced_motion="reduce")
        pg.goto(BASE + "silvrki/", wait_until="networkidle"); pg.wait_for_timeout(300)
        pg.screenshot(path=os.path.join(SHOTS, f"public-silvrki-{name}.png"), full_page=True)
        badge = pg.locator(".ab-badge span"); foot = pg.locator(".ab-foot")
        check(f"[{name}] SILVER LAKE 이전 페이지 렌더 (이름·대표이미지·링크 3)", pg.locator("h1.name").inner_text() == "SILVER LAKE" and pg.locator("a.card img.art").count() == 1 and pg.locator("a.btn").count() == 3)
        check(f"[{name}] 상단 배지 'AiRBorN' 표시", badge.count() == 1 and badge.inner_text().strip() == "AiRBorN" and badge.is_visible())
        check(f"[{name}] 하단 푸터 'powered by AiRBorN' 표시", foot.count() == 1 and "AiRBorN" in foot.inner_text() and foot.is_visible())
        check(f"[{name}] 가로 스크롤 없음·터치 44px 이상", not pg.evaluate("document.documentElement.scrollWidth > innerWidth") and pg.evaluate("[...document.querySelectorAll('a.btn,a.card')].every(e=>e.getBoundingClientRect().height>=44)"))
        ext = [u for u in reqs if not u.startswith(BASE.split('/airborn')[0]) and not u.startswith("https://firestore.googleapis.com/")]
        check(f"[{name}] 외부 요청은 Firestore 읽기뿐 (추적·외부 스크립트 0)", not ext, ", ".join(ext)[:150])
        check(f"[{name}] 콘솔 오류 없음", not errs, "; ".join(errs)[:150])
        ctx.close()

    # 브랜드 잠금: 사용자 데이터로 브랜드를 바꾸거나 가릴 수 없음
    ctx, pg, errs, reqs, dialogs = new_page(b, **MOBILE)
    pg.goto(BASE + "rosey/", wait_until="networkidle"); pg.wait_for_timeout(300)
    pg.screenshot(path=os.path.join(SHOTS, "public-rosey-attack.png"), full_page=True)
    check("브랜드: 데이터에 brand·css·footer·badge 필드를 넣어도 'AiRBorN' 그대로", pg.locator(".ab-badge span").inner_text().strip() == "AiRBorN" and "HACKED" not in pg.content() and "not airborn" not in pg.content() and pg.locator("[data-brand]").count() == 2)
    check("브랜드: 사용자 포인트색과 무관한 고정색", pg.evaluate("getComputedStyle(document.querySelector('.ab-badge span')).color") == "rgb(232, 236, 235)" and pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--emerald').trim()") == "#ff9ec7")
    check("브랜드: 페이지 숨김 CSS 주입 불가 (body 표시됨)", pg.evaluate("getComputedStyle(document.body).display") != "none")
    check("보안: 이름·소개의 HTML/스크립트는 글자로만 표시, 실행 0", not dialogs and pg.locator("h1.name").inner_text().startswith("<img") and pg.evaluate("document.querySelectorAll('script:not([src])').length") == 0)
    hrefs = pg.evaluate("[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))")
    check("보안: javascript:·http: 링크 제거, 공개 꺼진 링크 숨김", hrefs == ["https://example.com/a"], str(hrefs))
    check("보안: SVG 데이터 이미지 거부 → 기본 아바타", "default-avatar.svg" in pg.locator("img.mark").get_attribute("src"))
    ctx.close()

    for h, label in (("secret", "비공개"), ("banned", "운영자 중지")):
        ctx, pg, *_ = new_page(b, **MOBILE)
        pg.goto(BASE + f"?u={h}", wait_until="networkidle"); pg.wait_for_timeout(200)
        check(f"{label} 페이지는 '찾을 수 없음' + 브랜드 유지", "찾을 수 없습니다" in pg.locator("h1.name").inner_text() and pg.locator(".ab-badge").count() == 1)
        ctx.close()
    ctx, pg, *_ = new_page(b, **MOBILE)
    pg.goto(BASE + "newbie/", wait_until="networkidle"); pg.wait_for_timeout(300)
    check("아직 정적 페이지 없는 주소 /airborn/<이름>/ → ?u=<이름> 로 이동", pg.url.endswith("/airborn/?u=newbie"), pg.url)
    pg.goto(BASE, wait_until="networkidle")
    check("첫 화면: AiRBorN 소개 + '내 페이지 만들기' 버튼", pg.locator("a.btn", has_text="내 페이지 만들기").count() == 1)
    ctx.close()

    # ====================== E. 편집기 (휴대폰) ======================
    G = "E"
    ctx, pg, errs, reqs, dialogs = new_page(b, **MOBILE)
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(300)
    check("로그인 전: Google 로그인 버튼", pg.get_by_role("button", name="Google로 로그인").count() == 1)
    pg.get_by_role("button", name="Google로 로그인").click(); pg.wait_for_timeout(300)
    check("첫 로그인: 페이지 신청 화면", pg.get_by_role("heading", name="페이지 신청").count() == 1)
    inputs = pg.locator(".ed-card input")
    inputs.nth(1).fill("Bad Handle!"); pg.get_by_role("button", name="신청하기").click(); pg.wait_for_timeout(150)
    check("신청: 잘못된 주소 형식 거부", "영문 소문자" in pg.locator(".ed-err").inner_text())
    inputs.nth(1).fill("tester-1"); pg.get_by_role("button", name="신청하기").click(); pg.wait_for_timeout(300)
    check("신청 후: 승인 대기 화면 (스스로 승인 불가)", pg.get_by_role("heading", name="승인 대기 중").count() == 1)
    # 운영자 승인 흉내
    pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('ab-mock')); s.users.u1.status='approved'; s.users.u1.handle='tester-1';
      s.pages['tester-1'] = {owner:'u1', published:false, active:true, profile:{name:'Tester',bio:'',avatar:''}, featured:{enabled:true,title:'',subtitle:'',url:'',image:''}, links:[], style:{accent:'emerald',glow:true}};
      localStorage.setItem('ab-mock', JSON.stringify(s)); }""")
    pg.get_by_role("button", name="새로고침").click(); pg.wait_for_timeout(500)
    check("승인 후: 편집 화면 (@tester-1)", pg.locator("#ed-title").inner_text() == "@tester-1" and pg.locator(".ed-form").is_visible())
    form = pg.locator(".ed-form")
    form.locator(".ed-card").nth(1).locator("input[type=text]").fill("Mina")
    form.locator("textarea").fill("hello\nsecond line")
    # 프로필 사진 (큰 PNG) → 압축
    big = Image.new("RGB", (2400, 1800), (40, 90, 120)); bp = os.path.join(work, "big.png"); big.save(bp)
    form.locator(".ed-card").nth(1).locator("input[type=file]").set_input_files(bp); pg.wait_for_timeout(1200)
    form.locator(".ed-card").nth(2).locator("input[type=file]").set_input_files(bp); pg.wait_for_timeout(1200)
    form.locator(".ed-card").nth(2).locator("input[type=text]").first.fill("New release")
    # 링크 3개 추가
    for t, u in (("Instagram", "https://instagram.com/mina"), ("Discord", "https://discord.gg/abc"), ("Old", "http://insecure.example")):
        pg.get_by_role("button", name="+ 링크 추가").click(); pg.wait_for_timeout(150)
        last = pg.locator(".ed-link").last
        last.locator("input[type=text]").fill(t); last.locator("input[type=url]").fill(u)
    check("링크: http 주소 입력 시 경고", pg.locator(".ed-link").last.locator(".ed-hint.ed-err").count() == 1)
    pg.locator(".ed-link").nth(1).get_by_label("위로").click(); pg.wait_for_timeout(150)
    pg.locator(".ed-link").nth(0).locator("input[type=checkbox]").check()
    pg.locator(".ed-link").last.get_by_label("삭제").click(); pg.wait_for_timeout(200)
    pg.locator(".ed-swatch[aria-label=violet]").click(); pg.wait_for_timeout(150)
    pg.locator(".ed-card").first.locator("input[type=checkbox]").check()
    pg.screenshot(path=os.path.join(SHOTS, "editor-mobile-edit.png"), full_page=True)
    check("휴대폰 편집: 가로 스크롤 없음", not pg.evaluate("document.documentElement.scrollWidth > innerWidth + 1"))
    small = pg.evaluate("[...document.querySelectorAll('.ed-app button, .ed-app .ed-ghost, .ed-savebar button')].filter(e=>e.offsetParent && e.getBoundingClientRect().height<44).map(e=>e.textContent)")
    check("휴대폰 편집: 모든 버튼 44px 이상", not small, str(small)[:120])
    check("휴대폰 편집: 입력칸 글자 16px (iOS 자동 확대 방지)", pg.evaluate("[...document.querySelectorAll('.ed-f input,.ed-f textarea')].every(e=>parseFloat(getComputedStyle(e).fontSize)>=16)"))
    check("휴대폰 편집: 저장 버튼 하단 고정", pg.evaluate("getComputedStyle(document.querySelector('.ed-savebar')).position") == "fixed")
    check("브랜드: 편집기에 브랜드·템플릿 수정 입력칸 없음", pg.evaluate("[...document.querySelectorAll('input,textarea')].every(e=>!/airborn/i.test(e.value))") and pg.locator("text=폰트").count() == 0)
    # 미리보기 탭
    pg.get_by_role("tab", name="미리보기").click(); pg.wait_for_timeout(500)
    fr = pg.frame_locator(".ed-frame")
    check("미리보기: 이름·소개·대표이미지 실시간 반영", fr.locator("h1.name").inner_text() == "Mina" and "second line" in fr.locator(".bio").inner_text() and fr.locator(".card img.art").count() == 1)
    labels = fr.locator("a.btn .label").evaluate_all("els=>els.map(e=>e.firstChild.textContent)")
    check("미리보기: 추가·순서변경·삭제 반영", labels == ["Discord", "Instagram"], str(labels))
    check("미리보기: 포인트색 반영 + 브랜드 고정", fr.locator("html").evaluate("e=>getComputedStyle(e).getPropertyValue('--emerald').trim()") == "#b9a4ff" and fr.locator(".ab-badge span").inner_text().strip() == "AiRBorN")
    pg.screenshot(path=os.path.join(SHOTS, "editor-mobile-preview.png"))
    pg.get_by_role("tab", name="편집").click()
    pg.get_by_role("button", name="저장").click(); pg.wait_for_timeout(500)
    st = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    call = [c for c in st["calls"] if c["fn"] == "savePage"][-1]
    keys = sorted(call["args"][1]); d = call["args"][2]
    check("저장: 허용된 필드만 전송 (published·profile·featured·links·style)", keys == ["featured", "links", "profile", "published", "style"], str(keys))
    check("저장: 주인·활성·브랜드 필드는 보낼 수 없음", not any(k in json.dumps(d) for k in ('"owner"', '"active"', '"brand"')))
    check("이미지 압축: 프로필 ≤110KB · 대표 ≤420KB · webp/jpeg", len(d["profile"]["avatar"]) <= 110000 and len(d["featured"]["image"]) <= 420000 and d["profile"]["avatar"].startswith(("data:image/webp", "data:image/jpeg")))
    av = Image.open(io.BytesIO(base64.b64decode(d["profile"]["avatar"].split(",", 1)[1])))
    check("이미지 압축: 프로필 정사각 크롭", av.size[0] == av.size[1] <= 320, str(av.size))
    check("저장: 공개 여부·포인트색 반영", d["published"] is True and d["style"]["accent"] == "violet")
    check("저장 후 상태 '저장됨'", "저장됨" in pg.locator("#status").inner_text())
    check("편집기 콘솔 오류 없음", not [e for e in errs if "favicon" not in e], "; ".join(errs)[:150])
    ctx.close()

    # 데스크톱 편집기: 편집+미리보기 동시 표시
    st0 = st
    ctx, pg, errs, *_ = new_page(b, viewport={"width": 1280, "height": 900})
    pg.add_init_script("localStorage.setItem('ab-mock', " + json.dumps(json.dumps(st0)) + ")")
    pg.goto(BASE + "edit/", wait_until="networkidle"); pg.wait_for_timeout(800)
    check("데스크톱: 편집칸과 미리보기 동시 표시", pg.locator(".ed-form").is_visible() and pg.locator(".ed-preview").is_visible())
    pg.screenshot(path=os.path.join(SHOTS, "editor-desktop.png"))
    ctx.close()

    # ====================== O. 운영자 권한 분리 ======================
    G = "O"
    ctx, pg, *_ = new_page(b, **MOBILE)
    pg.add_init_script("localStorage.setItem('ab-mock', " + json.dumps(json.dumps({**st0, "operator": False})) + ")")
    pg.goto(BASE + "admin/", wait_until="networkidle"); pg.wait_for_timeout(500)
    check("일반 사용자: 운영자 콘솔 접근 시 '권한이 없습니다'", pg.get_by_role("heading", name="운영자 권한이 없습니다").count() == 1)
    ctx.close()
    opstate = {"users": {"u7": {"email": "new@example.com", "name": "Newbie", "requestedHandle": "newbie", "status": "pending", "handle": None},
                         "u8": {"email": "dup@example.com", "name": "Dup", "requestedHandle": "silvrki", "status": "pending", "handle": None}},
               "pages": {"silvrki": {"owner": "op"}}, "auth": {"uid": "op", "email": "op@example.com", "name": "Op"}, "operator": True, "calls": []}
    ctx, pg, errs, reqs, dialogs = new_page(b, **MOBILE)
    pg.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('ab-mock', " + json.dumps(json.dumps(opstate)) + ");sessionStorage.setItem('seeded','1')}")
    pg.goto(BASE + "admin/", wait_until="networkidle"); pg.wait_for_timeout(500)
    check("운영자: 대기 목록 2명", "대기 2" in pg.locator(".ad-tabs").inner_text())
    dup = pg.locator(".ed-card").filter(has_text="Dup")
    dup.get_by_role("button", name="승인 → 페이지 생성").click(); pg.wait_for_timeout(300)
    check("운영자: 이미 쓰이는 주소로 승인 거부", "이미 쓰이는 주소" in dup.locator(".ed-err").inner_text())
    nb = pg.locator(".ed-card").filter(has_text="Newbie")
    nb.get_by_role("button", name="승인 → 페이지 생성").click(); pg.wait_for_timeout(400)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("운영자: 승인 → 페이지 생성·주소 배정", s["users"]["u7"]["status"] == "approved" and s["pages"]["newbie"]["owner"] == "u7")
    pg.get_by_role("button", name=re.compile("승인됨")).click(); pg.wait_for_timeout(300)
    pg.locator(".ed-card").filter(has_text="Newbie").get_by_role("button", name="이용 중지").click(); pg.wait_for_timeout(400)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    check("운영자: 이용 중지 → 페이지 비활성", s["users"]["u7"]["status"] == "suspended" and s["pages"]["newbie"]["active"] is False)
    pg.evaluate("""() => { const s = JSON.parse(localStorage.getItem('ab-mock')); delete s.pages.silvrki; localStorage.setItem('ab-mock', JSON.stringify(s)); }""")
    pg.get_by_role("button", name="@silvrki 만들기").click(); pg.wait_for_timeout(800)
    s = pg.evaluate("JSON.parse(localStorage.getItem('ab-mock'))")
    sp = s["pages"].get("silvrki", {})
    check("SILVER LAKE 가져오기: 운영자 소유 @silvrki 생성 (링크 3·대표 이미지)", sp.get("owner") == "op" and len(sp.get("links", [])) == 3 and sp.get("featured", {}).get("image", "").startswith("data:image/webp"))
    pg.screenshot(path=os.path.join(SHOTS, "admin-mobile.png"), full_page=True)
    ctx.close()
    b.close()

# ====================== R. 보안 규칙 (정적 검사) ======================
G = "R"
rules = open(os.path.join(ROOT, "firebase", "firestore.rules"), encoding="utf-8").read()
upd = rules.split("match /pages/{handle}")[1]
check("규칙: 사용자 수정 필드 허용 목록 (owner·active 제외)", "hasOnly(['published', 'profile', 'featured', 'links', 'style', 'updatedAt'])" in upd and "'owner'" not in upd.split("affectedKeys()")[1].split(")")[0])
check("규칙: 페이지 생성·삭제는 운영자만", "allow create, delete: if isOperator()" in upd)
check("규칙: 본인 페이지만 (owner == uid && 배정된 주소 == handle)", "resource.data.owner == request.auth.uid && myUser().handle == handle" in upd)
check("규칙: 승인된 사용자만 수정, 중지되면 불가", "isApproved()" in upd and "resource.data.active == true" in upd)
check("규칙: 프로필·대표·스타일 필드 내부도 허용 목록", all(x in rules for x in ("hasOnly(['name', 'bio', 'avatar'])", "hasOnly(['enabled', 'title', 'subtitle', 'url', 'image'])", "hasOnly(['accent', 'glow'])")))
check("규칙: 본인 신청은 '대기'로만, 스스로 승인 불가", "request.resource.data.status == 'pending' && request.resource.data.handle == null" in rules)
check("규칙: 운영자는 이메일 인증된 지정 계정만", "email_verified == true" in rules and "__OPERATOR_EMAILS__" in rules)
check("규칙: 나머지 모든 경로 차단", "match /{document=**} { allow read, write: if false; }" in rules)

httpd.shutdown()
fails = [x for x in results if not x[2]]
names = {"B": "빌드·배포물", "P": "공개 페이지·브랜드 잠금", "E": "편집기 (휴대폰·데스크톱)", "O": "운영자 권한 분리", "R": "보안 규칙 정적 검사"}
with open(os.path.join(TESTS, "report.md"), "w", encoding="utf-8") as f:
    f.write(f"# AiRBorN 검증 보고서 — {time.strftime('%Y-%m-%d %H:%M')}\n\n**통과 {len(results)-len(fails)} / 전체 {len(results)}**\n\n")
    for g in "BPEOR":
        rows = [x for x in results if x[0] == g]
        f.write(f"## {g}. {names[g]} — {sum(x[2] for x in rows)}/{len(rows)}\n\n| 결과 | 항목 | 비고 |\n|---|---|---|\n")
        for _, n, ok, d in rows:
            f.write(f"| {'✅' if ok else '❌'} | {n} | {str(d).replace('|', '/')} |\n")
        f.write("\n")
    f.write("※ 모바일은 크롬 에뮬레이션, Firebase 는 흉내 데이터. 실제 보안 규칙 동작은 실 프로젝트에서 별도 검증.\n")
print(f"\n{len(results)-len(fails)}/{len(results)} passed")
sys.exit(1 if fails else 0)
