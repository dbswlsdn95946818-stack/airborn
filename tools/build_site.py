#!/usr/bin/env python3
"""AiRBorN 정적 사이트 빌드 (GitHub Actions 에서 15분마다 + push 때 실행).

site/ → _site/ 복사 후, 공개된 사용자마다 _site/<handle>/index.html 을 만든다.
 - 주소가 /airborn/<handle>/ 로 정상(200) 응답
 - SNS 공유 미리보기(og) 태그가 사용자 이름·소개·이미지로 채워짐 (공유 봇은 JS 를 실행하지 않으므로 필요)
 - 페이지 내용 자체는 브라우저에서 Firestore 를 실시간으로 읽음 → 수정은 즉시 반영, 미리보기 카드만 최대 15분 늦음

무료 한도 보호 (2026-12 안정화):
 - 공개 페이지 데이터의 지문(sig)을 build.json 으로 배포하고, 예약 실행 때 지문이 같으면 배포를 건너뜀
   (GITHUB_OUTPUT 의 changed=false). 정지·비공개·삭제도 목록이 바뀌므로 다음 실행에서 반영됨
 - 이미지 원본은 Firestore 에서 매번 받지 않음: ① 빌드 캐시(.cache/media) ② 현재 배포된 정적 파일
   ③ 그래도 없을 때만 Firestore media 문서 — 파일 이름이 내용 해시라 어느 경로든 해시로 검증
 - 페이지 목록을 못 가져오면 빌드를 실패시켜 직전 배포를 그대로 유지 (빈 사이트 배포 방지)

사용: python tools/build_site.py [--fixture pages.json] [--force]   (fixture: 테스트용 오프라인 데이터)
"""
import base64, hashlib, html, io, json, os, re, shutil, sys, urllib.error, urllib.request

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


def fetch_changes(pid):
    """공개 문서 meta/changes.at — 마지막 공개 변경 시각 (자동 반영 감시기·운영자 화면이 비교).
    문서가 없으면 "" , 그 밖의 오류는 예외 → 빌드 실패(직전 배포 유지, 감시기가 다시 시도)"""
    url = f"https://firestore.googleapis.com/v1/projects/{pid}/databases/(default)/documents/meta/changes"
    try:
        with urllib.request.urlopen(url, timeout=20) as r:
            return (json.load(r).get("fields", {}).get("at") or {}).get("timestampValue", "")
    except urllib.error.HTTPError as ex:
        if ex.code == 404:
            return ""
        raise


def iso_ms(t):
    import datetime
    if not t:
        return 0
    m = re.match(r"^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d+))?Z$", t)
    if not m:
        return 0
    base = datetime.datetime.strptime(m.group(1), "%Y-%m-%dT%H:%M:%S").replace(tzinfo=datetime.timezone.utc)
    return int(base.timestamp() * 1000) + int((m.group(2) or "0")[:3].ljust(3, "0"))


def fetch_media(pid, h):
    url = f"https://firestore.googleapis.com/v1/projects/{pid}/databases/(default)/documents/media/{h}"
    try:
        with urllib.request.urlopen(url, timeout=30) as r:
            return {k: dec(v) for k, v in json.load(r).get("fields", {}).items()}
    except Exception:
        return {}


DATA_RE = re.compile(r"^data:image/(webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$")
ID_RE = re.compile(r"^([a-f0-9]{8,16})\.(webp|jpg|png)$")
MIME = {"webp": "webp", "jpg": "jpeg", "png": "png"}
CACHE = os.path.join(ROOT, ".cache", "media")
STATS = {"cache": 0, "live": 0, "firestore": 0, "missing": 0}


def id_matches(mid, data_url):
    m = ID_RE.match(mid or "")
    return bool(m) and hashlib.sha256(data_url.encode()).hexdigest()[:len(m.group(1))] == m.group(1)


def bytes_ok(mid, raw):
    """정적 파일 바이트 → 원래 data URL 로 복원해 내용 해시 확인"""
    m = ID_RE.match(mid or "")
    return bool(m) and id_matches(mid, f"data:image/{MIME[m.group(2)]};base64," + base64.b64encode(raw).decode())


def http_get(url, timeout=20):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"Cache-Control": "no-cache"}), timeout=timeout) as r:
            return r.read() if r.status == 200 else None
    except Exception:
        return None


def media_bytes(h, page, pid, site_url):
    """kind → 검증된 이미지 바이트. 캐시 → 배포된 정적 파일 → Firestore 순"""
    out, need = {}, {}
    for kind, mid in (page.get("media") or {}).items():
        if ID_RE.match(mid or ""):
            need[kind] = mid
    for kind, mid in list(need.items()):
        p = os.path.join(CACHE, mid)
        if os.path.exists(p) and bytes_ok(mid, open(p, "rb").read()):
            out[kind] = open(p, "rb").read(); STATS["cache"] += 1; del need[kind]
    if need and site_url.startswith("http") and "_media" not in page:
        for kind, mid in list(need.items()):
            raw = http_get(f"{site_url}{h}/m/{mid}")
            if raw and bytes_ok(mid, raw):
                out[kind] = raw; STATS["live"] += 1; del need[kind]
    if need:
        if "_media" not in page:
            page["_media"] = fetch_media(pid, h) if pid else {}
            STATS["firestore"] += 1 if page["_media"] else 0
        for kind, mid in list(need.items()):
            data = (page["_media"] or {}).get(kind) or ""
            if DATA_RE.match(data) and id_matches(mid, data):
                out[kind] = base64.b64decode(DATA_RE.match(data).group(2)); del need[kind]
    STATS["missing"] += len(need)  # 저장 도중 등 불일치 → 브라우저가 Firestore 원본으로 대체
    os.makedirs(CACHE, exist_ok=True)
    for kind, raw in out.items():
        p = os.path.join(CACHE, need.get(kind) or page["media"][kind])
        if not os.path.exists(p):
            open(p, "wb").write(raw)
    return out


PIL_FMT = {"webp": "WEBP", "jpg": "JPEG", "png": "PNG"}


def decodes(mid, raw):
    """파일 이름의 형식 그대로 실제 이미지로 열리는지 (이미지로 위장한 다른 데이터는 공개하지 않음)"""
    try:
        from PIL import Image
    except ImportError:
        return True
    try:
        im = Image.open(io.BytesIO(raw), formats=[PIL_FMT[ID_RE.match(mid).group(2)]])
        im.verify()
        return True
    except Exception:
        return False


def write_media(page, blobs, d):
    """내용 해시와 이미지 형식이 확인된 것만 /<handle>/m/<id> 로 저장"""
    for kind, raw in list(blobs.items()):
        if not decodes(page["media"][kind], raw):
            STATS["invalid"] = STATS.get("invalid", 0) + 1
            del blobs[kind]
            continue
        os.makedirs(os.path.join(d, "m"), exist_ok=True)
        open(os.path.join(d, "m", page["media"][kind]), "wb").write(raw)
    return len(blobs)


def og_image(page, blobs, dest):
    """대표 이미지 > 프로필 사진 순으로 1200x630 JPEG 생성. 없으면 None (v1 문서의 인라인 이미지도 지원)"""
    try:
        from PIL import Image
    except ImportError:
        return None
    srcs = [blobs.get("cover")]
    m = DATA_RE.match((page.get("featured") or {}).get("image") or "")
    srcs.append(base64.b64decode(m.group(2)) if m else None)
    srcs.append(blobs.get("avatar"))
    m = DATA_RE.match((page.get("profile") or {}).get("avatar") or "")
    srcs.append(base64.b64decode(m.group(2)) if m else None)
    for raw in srcs:
        if not raw:
            continue
        try:
            im = Image.open(io.BytesIO(raw), formats=["WEBP", "JPEG", "PNG"]).convert("RGB")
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


def signature(pages, change_at=""):
    """공개 페이지 전체 내용 + 사이트 코드 + 마지막 공개 변경 시각의 지문 — 같으면 다시 배포할 필요 없음"""
    pub = {h: p for h, p in pages.items() if p.get("published") and p.get("active") is not False}
    code = hashlib.sha256()
    for base, _, files in sorted(os.walk(SRC)):  # 사이트 코드가 바뀌면 데이터가 같아도 다시 배포
        for name in sorted(files):
            code.update(name.encode()); code.update(open(os.path.join(base, name), "rb").read())
    code.update(open(os.path.abspath(__file__), "rb").read())
    return hashlib.sha256((code.hexdigest() + change_at + json.dumps(pub, sort_keys=True, ensure_ascii=False, default=str)).encode()).hexdigest()


def code_version():
    """사이트 코드 지문 앞 10자 — HTML 이 부르는 js·css 주소에 ?v= 로 붙여 배포 직후 옛 캐시(최대 10분, 앱 안 브라우저는 더 김)와 섞이지 않게 함"""
    h = hashlib.sha256()
    for base, _, files in sorted(os.walk(SRC)):
        for name in sorted(files):
            h.update(name.encode()); h.update(open(os.path.join(base, name), "rb").read())
    return h.hexdigest()[:10]


def stamp_assets(root, v):
    pat = re.compile(r'((?:src|href)="(?![a-z]+:|//)[^"?#]+\.(?:js|css))"')
    n = 0
    for base, _, files in os.walk(root):
        for name in files:
            if name.endswith(".html"):
                fp = os.path.join(base, name)
                src = open(fp, encoding="utf-8").read()
                out = pat.sub(lambda m: m.group(1) + "?v=" + v + '"', src)
                if out != src:
                    open(fp, "w", encoding="utf-8").write(out); n += 1
    return n


def set_output(k, v):
    if os.environ.get("GITHUB_OUTPUT"):
        open(os.environ["GITHUB_OUTPUT"], "a").write(f"{k}={v}\n")


def shell(index_html, handle, page, site_url, pid=""):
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
    out = re.sub(r'src="(config|i18n|render|app)\.js"', r'src="../\1.js"', out)
    if pid:  # 페이지 데이터 요청을 스크립트보다 먼저 시작 (app.js 가 같은 요청을 그대로 이어받음 → 읽기 1회)
        doc = f"https://firestore.googleapis.com/v1/projects/{pid}/databases/(default)/documents/pages/{handle}"
        out = out.replace('<link rel="preconnect" href="https://firestore.googleapis.com" crossorigin>',
                          f'<link rel="preload" href="{e(doc)}" as="fetch" crossorigin="anonymous">')
    return out.replace("<body>", f'<body data-handle="{e(handle)}" data-base="../">')


def main():
    pid, base = config()
    owner = os.environ.get("GITHUB_REPOSITORY_OWNER", "").lower()
    site_url = os.environ.get("AB_SITE_URL") or (f"https://{owner}.github.io{base}" if owner else base)
    pages = {}
    # 변경 시각을 페이지보다 먼저 읽음: 그 사이에 생긴 변경은 더 새 시각을 남기므로 감시기가 한 번 더 빌드함
    try:
        change_at = os.environ.get("AB_CHANGE_AT") if "AB_CHANGE_AT" in os.environ else (fetch_changes(pid) if pid and "--fixture" not in sys.argv else "")
    except Exception as ex:
        print("ERROR: 변경 표시를 읽지 못해 배포하지 않습니다 (직전 배포 유지):", ex)
        set_output("changed", "false")
        sys.exit(1)
    if "--fixture" in sys.argv:
        pages = json.load(open(sys.argv[sys.argv.index("--fixture") + 1], encoding="utf-8"))
    elif pid:
        try:
            pages = fetch_pages(pid)
        except Exception as ex:  # 빈 목록으로 배포하면 모든 사용자 주소가 사라짐 → 실패 처리, 직전 배포 유지
            print("ERROR: 페이지 목록을 가져오지 못해 배포하지 않습니다 (직전 배포 유지):", ex)
            set_output("changed", "false")
            sys.exit(1)
    sig = signature(pages, change_at)
    if "--force" not in sys.argv and site_url.startswith("http"):  # 어떤 경로로 실행돼도 바뀐 게 없으면 배포하지 않음
        live = http_get(f"{site_url}build.json?t={int(__import__('time').time())}")
        try:
            prev = json.loads(live) if live else {}
            if prev.get("sig") == sig and not prev.get("missing"):  # 지난번에 못 만든 이미지가 있으면 다시 시도
                print("변경 없음 — 배포 건너뜀")
                set_output("changed", "false")
                return
        except ValueError:
            pass
    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    shutil.copytree(SRC, OUT)
    index_html = open(os.path.join(SRC, "index.html"), encoding="utf-8").read()
    n = 0
    for h, page in sorted(pages.items()):
        if not HANDLE_RE.match(h) or h in RESERVED or not page.get("published") or page.get("active") is False:
            continue
        d = os.path.join(OUT, h)
        os.makedirs(d, exist_ok=True)
        blobs = media_bytes(h, page, pid, site_url)
        write_media(page, blobs, d)
        page["_og"] = og_image(page, blobs, os.path.join(d, "og.jpg"))
        open(os.path.join(d, "index.html"), "w", encoding="utf-8").write(shell(index_html, h, page, site_url, pid))
        n += 1
    stamp_assets(OUT, code_version())
    import datetime
    oversize = sorted(h for h, p in pages.items() if p.get("published") and p.get("active") is not False
                      and len(json.dumps({k: v for k, v in p.items() if not k.startswith("_")}, ensure_ascii=False, default=str)) > 40000)
    json.dump({"sig": sig, "pages": n, "missing": STATS["missing"], "invalid": STATS.get("invalid", 0), "oversize": oversize,
               "changeAt": change_at, "changeAtMs": iso_ms(change_at),
               "builtAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
               "run": os.environ.get("GITHUB_RUN_ID", ""), "event": os.environ.get("GITHUB_EVENT_NAME", "")},
              open(os.path.join(OUT, "build.json"), "w"))
    keep = {m for p in pages.values() if p.get("published") and p.get("active") is not False for m in (p.get("media") or {}).values() if m}
    if os.path.isdir(CACHE):  # 지금 공개되지 않은 이미지는 빌드 캐시에서도 지움
        for name in os.listdir(CACHE):
            if name not in keep:
                os.remove(os.path.join(CACHE, name)); STATS["pruned"] = STATS.get("pruned", 0) + 1
    set_output("changed", "true")
    print(f"_site 생성 — 사용자 페이지 {n}개 · 이미지 출처 {STATS}")


if __name__ == "__main__":
    main()
