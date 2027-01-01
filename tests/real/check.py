"""The UI in a real qBittorrent 5.1.0: a throwaway container with small torrents made here. Their trackers are .invalid names, which never resolve.
Run it with a Python that has Playwright:  PLAYWRIGHT_BROWSERS_PATH=... python tests/real/check.py"""
import base64, hashlib, http.cookiejar, json, os, pathlib, shutil, subprocess, tempfile, time, urllib.parse, urllib.request, uuid

from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).parents[2]
NAME, PORT, IMAGE = "qbit-ui-check", 18281, "qbittorrentofficial/qbittorrent-nox:5.1.0-1"
URL, PASSWORD, KEY = f"http://127.0.0.1:{PORT}", "test-only-password", "PASSKEY" * 4


def bencode(x):
    if isinstance(x, int): return b"i%de" % x
    if isinstance(x, str): x = x.encode()
    if isinstance(x, bytes): return b"%d:%s" % (len(x), x)
    if isinstance(x, list): return b"l" + b"".join(map(bencode, x)) + b"e"
    return b"d" + b"".join(bencode(k) + bencode(x[k]) for k in sorted(x)) + b"e"


def torrent(name, data, private, tracker):
    piece = 16384
    info = {"name": name, "length": len(data), "piece length": piece, "pieces": b"".join(hashlib.sha1(data[i:i + piece]).digest() for i in range(0, len(data), piece))}
    if private: info["private"] = 1
    return bencode({"announce": tracker, "info": info})


jar = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
call = lambda path, **form: jar.open(f"{URL}/api/v2/{path}", urllib.parse.urlencode(form).encode() if form else None, timeout=10).read().decode()


def add(data, **fields):
    b = uuid.uuid4().hex
    parts = "".join(f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n' for k, v in fields.items()).encode()
    body = parts + f'--{b}\r\nContent-Disposition: form-data; name="torrents"; filename="t.torrent"\r\nContent-Type: application/x-bittorrent\r\n\r\n'.encode() + data + f"\r\n--{b}--\r\n".encode()
    r = jar.open(urllib.request.Request(f"{URL}/api/v2/torrents/add", body, {"Content-Type": f"multipart/form-data; boundary={b}"}))
    assert r.read() == b"Ok."


def wait_up():
    for _ in range(60):
        try: return urllib.request.urlopen(URL, timeout=3).read()
        except OSError: time.sleep(0.5)
    raise SystemExit("qBittorrent didn't come up")


docker = lambda *a: subprocess.run(["docker", *a], check=True, capture_output=True, text=True).stdout
tmp = pathlib.Path(tempfile.mkdtemp(prefix="qbit-ui-check-"))
try:
    salt = os.urandom(16)
    hashed = ":".join(base64.b64encode(x).decode() for x in (salt, hashlib.pbkdf2_hmac("sha512", PASSWORD.encode(), salt, 100000, 64)))
    conf = tmp / "config/qBittorrent/config/qBittorrent.conf"
    conf.parent.mkdir(parents=True)
    conf.write_text("[BitTorrent]\nSession\\DHTEnabled=false\nSession\\PeXEnabled=false\nSession\\LSDEnabled=false\nSession\\DefaultSavePath=/downloads\n\n"
                    f'[Preferences]\nWebUI\\AlternativeUIEnabled=true\nWebUI\\RootFolder=/ui\nWebUI\\Username=admin\nWebUI\\Password_PBKDF2="@ByteArray({hashed})"\n')
    (tmp / "dl").mkdir()
    shutil.copytree(ROOT / "dist", tmp / "ui")
    subprocess.run(["chmod", "-R", "a+rwX", tmp], check=True)
    docker("run", "-d", "--name", NAME, "-e", "QBT_LEGAL_NOTICE=confirm", "-e", f"QBT_WEBUI_PORT={PORT}", "-p", f"127.0.0.1:{PORT}:{PORT}",
           "-v", f"{tmp}/config:/config", "-v", f"{tmp}/dl:/downloads", "-v", f"{tmp}/ui:/ui:ro", IMAGE)
    wait_up()
    assert call("auth/login", username="admin", password=PASSWORD) == "Ok."
    assert call("app/version") == "v5.1.0", call("app/version")

    have = lambda name: (tmp / "dl" / name).write_bytes(DATA[name])
    DATA = {n: os.urandom(300_000) for n in ["Seeded.S01E01.mkv", "Season.S01.mkv", "Elsewhere.mkv", "Public.iso", "Paused.mkv", "Missing.mkv", "<img src=x onerror=alert(1)>"]}
    for n in ["Seeded.S01E01.mkv", "Season.S01.mkv", "Elsewhere.mkv", "Public.iso", "Paused.mkv", "<img src=x onerror=alert(1)>"]: have(n)
    private = lambda n, host="tracker.invalid": torrent(n, DATA[n], True, f"http://{host}/{KEY}/announce")
    add(private("Seeded.S01E01.mkv"), category="hebits-seed", tags="hebits,hebits-ratio")
    add(private("Season.S01.mkv"), category="Sonarr", tags="hebits")
    add(private("Elsewhere.mkv", "elsewhere.invalid"))
    add(torrent("Public.iso", DATA["Public.iso"], False, "udp://open.invalid:1337/announce"))
    add(torrent("<img src=x onerror=alert(1)>", DATA["<img src=x onerror=alert(1)>"], False, "udp://open.invalid:1337/announce"))
    add(private("Paused.mkv"), stopped="true")
    add(private("Missing.mkv"), category="Radarr")
    time.sleep(3)
    answer = json.loads(call("torrents/info?filter=running&private=true&includeTrackers=true"))
    print("torrents/info with trackers:", {t["name"]: [tr["status"] for tr in t["trackers"]] for t in answer})
    paused = [t for t in json.loads(call("torrents/info")) if t["name"] == "Paused.mkv"][0]
    print("stopped torrent's `tracker` is empty:", not paused["tracker"])

    with sync_playwright() as p:
        b = p.firefox.launch()
        page = b.new_page(viewport={"width": 1600, "height": 1000})
        problems, answers = [], []
        page.on("console", lambda m: problems.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: problems.append(str(e)))
        page.on("response", lambda r: answers.append((r.request.method, r.url, r.status, r.headers.get("cache-control"))))
        page.goto(URL)
        page.get_by_label("Username").fill("admin")
        page.get_by_label("Password").fill(PASSWORD)
        page.keyboard.press("Enter")
        page.wait_for_selector("tbody tr")
        row = lambda n: page.locator("tbody tr").filter(has=page.get_by_text(n, exact=True))
        expect(page.locator("tbody tr")).to_have_count(7)
        expect(row("Seeded.S01E01.mkv")).to_contain_text("3d")
        expect(row("Season.S01.mkv")).to_contain_text("7d")
        expect(row("Public.iso")).to_contain_text("6h")
        expect(row("Elsewhere.mkv")).to_contain_text("No rule set")
        expect(row("Paused.mkv")).to_contain_text("on hold")
        expect(row("Missing.mkv")).to_contain_text("300 KB left")
        expect(row("<img src=x onerror=alert(1)>")).to_be_visible()
        expect(page.get_by_role("heading", name="elsewhere.invalid")).to_be_visible()
        assert "PASSKEY" not in page.content()
        print("posts:", {u for m, u, *_ in answers if m != "GET"})
        print("caching:", {u.rsplit("/", 1)[1]: c for m, u, s, c in answers if "/b-" in u or u == URL + "/"})
        assert not [a for a in answers if a[2] >= 400], [a for a in answers if a[2] >= 400]
        assert not problems, problems
        page.screenshot(path=os.environ.get("SHOT", str(tmp / "shot.png")))

        # A restart, now with the login skipped for everyone, the way Yahli's own setup works for his network
        call("app/setPreferences", json=json.dumps({"bypass_auth_subnet_whitelist_enabled": True, "bypass_auth_subnet_whitelist": "0.0.0.0/0"}))
        docker("stop", "-t", "20", NAME)
        expect(page.get_by_text("Lost connection, trying again")).to_be_visible(timeout=40000)
        docker("start", NAME)
        wait_up()
        expect(page.get_by_text("Lost connection, trying again")).to_be_hidden(timeout=45000)
        expect(page.locator("tbody tr")).to_have_count(7)
        fresh = b.new_context().new_page()
        fresh.goto(URL)
        fresh.wait_for_selector("tbody tr")
        b.close()
    print("all good")
finally:
    subprocess.run(["docker", "logs", "--tail", "5", NAME])
    subprocess.run(["docker", "rm", "-f", NAME], capture_output=True)
    subprocess.run(["docker", "run", "--rm", "-v", f"{tmp}:/x", "--entrypoint", "rm", IMAGE, "-rf", "/x/config", "/x/dl", "/x/ui"])
    shutil.rmtree(tmp, ignore_errors=True)
