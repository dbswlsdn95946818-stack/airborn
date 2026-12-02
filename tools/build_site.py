#!/usr/bin/env python3
"""AiRBorN 정적 사이트 빌드 (GitHub Actions 에서 15분마다 + push 때 실행).

site/ → _site/ 복사 후, 공개된 사용자마다 _site/<handle>/index.html 을 만든다.
 - 주소가 /airborn/<handle>/ 로 정상(200) 응답
 - SNS 공유 미리보기(og) 태그가 사용자 이름·소개·이미지로 채워짐 (공유 봇은 JS 를 실행하지 않으므로 필요)
 - 페이지 내용 자체는 브라우저에서 Firestore 를 실시간으로 읽음 → 수정은 즉시 반영, 미리보기 카드만 최대 15분 늦음

사용: python tools/build_site.py [--fixture pages.json]   (fixture: 테스트용 오프라인 데이터)
"""
import base64, hashlib, html, io, json, os, re, shutil, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "site")
OUT = os.path.join(ROOT, "_site")
HANDLE_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,22}[a-z0-9])?$")
RESERVED = {"edit", "admin", "assets", "seed", "u", "api", "www", "airborn", "index", "404"}


def config():
    src = open(os.path.join(SRC, "config.js"), encoding="utf-8").read()
    pid = re.search(r'projectId:\s*"([^"]*)"', src).group(1)
    base = re.search(r'base:\s*"([^"]*)"', src).group(1)
    return pid, base


def dec(v):
    if "stringValue" in v: return v["stringValue"]
    if "booleanValue" in v: return v["booleanValue"]
    if "integerValue" in v: return int(v["integerValue"])
    if "doubleValue" in v: return v["doubleValue"]
    if "nullValue" in v: return None
    if "timestampValue" in v: return v["timestampValue"]
    if "arrayValue" in v: return [dec(x) for x in v["arrayValue"].get("values", [])]
    if "mapValue" in v: return {k: dec(x) for k, x in v["mapValue"].get("fields", {}).items()}
    return None


def fetch_pages(pid):
    """공개+활성 페이지 목록 (규칙상 published==true && active==true 조건 질의만 허용됨)"""
    url = f"https://firestore.googleapis.com/v1/projects/{pid}/databases/(default)/documents:runQuery"
    q = {"structuredQuery": {"from": [{"collectionId": "pages"}], "where": {"compositeFilter": {"op": "AND", "filters": [
        {"fieldFilter": {"field": {"fieldPath": "published"}, "op": "EQUAL", "value": {"booleanValue": True}}},
        {"fieldFilter": {"field": {"fieldPath": "active"}, "op": "EQUAL", "value": {"booleanValue": True}}}]}}, "limit": 1000}}
    req = urllib.request.Request(url, data=json.dumps(q).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        rows = json.load(r)
    pages = {}
    for row in rows:
        d = row.get("document")
        if not d:
            continue
        h = d["name"].rsplit("/", 1)[-1]
        pages[h] = {k: dec(v) for k, v in d.get("fields", {}).items()}
    return pages


def fetch_media(pid, h):
    url = f"https://firestore.googleapis.com/v1/projects/{pid}/databases/(default)/documents/media/{h}"
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return {k: dec(v) for k, v in json.load(r).get("fields", {}).items()}
    except Exception:
        return {}


DATA_RE = re.compile(r"^data:image/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$")
ID_RE = re.compile(r"^([a-f0-9]{8,16})\.(webp|jpg|png)$")


def write_media(page, media, d):
    """페이지의 이미지 ID(내용 해시)와 실제 데이터가 일치할 때만 정적 파일로 저장 → /<handle>/m/<id>"""
    n = 0
    for kind, mid in (page.get("media") or {}).items():
        m, data = ID_RE.match(mid or ""), media.get(kind) or ""
        if not m or not DATA_RE.match(data):
            continue
        if hashlib.sha256(data.encode()).hexdigest()[:len(m.group(1))] != m.group(1):
            continue  # 저장 도중 등 불일치 → 브라우저가 Firestore 원본으로 대체
        os.makedirs(os.path.join(d, "m"), exist_ok=True)
        open(os.path.join(d, "m", mid), "wb").write(base64.b64decode(DATA_RE.match(data).group(2)))
        n += 1
    return n


def og_image(page, dest):
    """대표 이미지 > 프로필 사진 순으로 1200x630 JPEG 생성. 없으면 None"""
    try:
        from PIL import Image
    except ImportError:
        return None
    med = page.get("_media") or {}
    for src in (med.get("cover"), (page.get("featured") or {}).get("image"), med.get("avatar"), (page.get("profile") or {}).get("avatar")):
        m = re.match(r"^data:image/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$", src or "")
        if not m:
            continue
        try:
            im = Image.open(io.BytesIO(base64.b64decode(m.group(2)))).convert("RGB")
        except Exception:
            continue
        W, H = 1200, 630
        if im.width / im.height < 1.3:  # 정사각 프로필 → 어두운 배경 가운데 배치
            canvas = Image.new("RGB", (W, H), (6, 8, 7))
            s = min(420 / im.width, 420 / im.height)
            im = im.resize((int(im.width * s), int(im.height * s)))
            canvas.paste(im, ((W - im.width) // 2, (H - im.height) // 2))
            im = canvas
        else:  # 가로 이미지 → 꽉 채워 자르기
            s = max(W / im.width, H / im.height)
            im = im.resize((int(im.width * s) + 1, int(im.height * s) + 1))
            l, t = (im.width - W) // 2, (im.height - H) // 2
            im = im.crop((l, t, l + W, t + H))
        im.save(dest, "JPEG", quality=84, optimize=True, progressive=True)
        return True
    return None


def shell(index_html, handle, page, site_url):
    e = lambda s: html.escape(str(s or ""), quote=True)
    prof = page.get("profile") or {}
    name = (prof.get("name") or handle)[:40]
    desc = (prof.get("bio") or "").replace("\n", " · ")[:200] or f"{name} on AiRBorN"
    url = f"{site_url}{handle}/"
    img = f"{url}og.jpg" if page.get("_og") else f"{site_url}assets/og-default.jpg"
    head = "\n  ".join([
        f"<title>{e(name)} · AiRBorN</title>", f'<meta name="description" content="{e(desc)}">',
        '<meta property="og:type" content="profile">', '<meta property="og:site_name" content="AiRBorN">',
        f'<meta property="og:title" content="{e(name)} · AiRBorN">', f'<meta property="og:description" content="{e(desc)}">',
        f'<meta property="og:url" content="{e(url)}">', f'<link rel="canonical" href="{e(url)}">',
        f'<meta property="og:image" content="{e(img)}">', '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
        '<meta name="twitter:card" content="summary_large_image">', f'<meta name="twitter:title" content="{e(name)} · AiRBorN">',
        f'<meta name="twitter:description" content="{e(desc)}">', f'<meta name="twitter:image" content="{e(img)}">'])
    out = re.sub(r"<!--HEAD:START-->.*?<!--HEAD:END-->", lambda m: "<!--HEAD:START-->\n  " + head + "\n  <!--HEAD:END-->", index_html, flags=re.S)
    out = out.replace('href="assets/', 'href="../assets/').replace('href="styles.css"', 'href="../styles.css"')
    out = re.sub(r'src="(config|render|app)\.js"', r'src="../\1.js"', out)
    return out.replace("<body>", f'<body data-handle="{e(handle)}" data-base="../">')


def main():
    pid, base = config()
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    shutil.copytree(SRC, OUT)
    pages = {}
    if "--fixture" in sys.argv:
        pages = json.load(open(sys.argv[sys.argv.index("--fixture") + 1], encoding="utf-8"))
    elif pid:
        try:
            pages = fetch_pages(pid)
        except Exception as ex:  # 네트워크 실패 시에도 사이트 자체는 배포 (사용자 페이지는 ?u= 로 계속 동작)
            print("WARN: 페이지 목록을 가져오지 못함:", ex)
    owner = os.environ.get("GITHUB_REPOSITORY_OWNER", "").lower()
    site_url = os.environ.get("AB_SITE_URL") or (f"https://{owner}.github.io{base}" if owner else base)
    index_html = open(os.path.join(SRC, "index.html"), encoding="utf-8").read()
    n = 0
    for h, page in sorted(pages.items()):
        if not HANDLE_RE.match(h) or h in RESERVED or not page.get("published") or page.get("active") is False:
            continue
        d = os.path.join(OUT, h)
        os.makedirs(d, exist_ok=True)
        if "_media" not in page:
            page["_media"] = fetch_media(pid, h) if pid else {}
        write_media(page, page["_media"], d)
        page["_og"] = og_image(page, os.path.join(d, "og.jpg"))
        open(os.path.join(d, "index.html"), "w", encoding="utf-8").write(shell(index_html, h, page, site_url))
        n += 1
    print(f"_site 생성 — 사용자 페이지 {n}개")


if __name__ == "__main__":
    main()
