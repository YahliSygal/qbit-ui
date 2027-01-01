"""The UI in a real qBittorrent 5.1.0: a throwaway container with small torrents made here. Their trackers are .invalid names, which never resolve.
Run it with a Python that has Playwright:  PLAYWRIGHT_BROWSERS_PATH=... python tests/real/check.py"""
import base64, hashlib, http.cookiejar, json, os, pathlib, re, shutil, subprocess, tempfile, time, urllib.parse, urllib.request, uuid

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
        row = lambda n: page.locator("#groups tbody tr").filter(has=page.get_by_text(n, exact=True))
        expect(page.locator("#groups tbody tr")).to_have_count(7)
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

        # The actions, in the real thing
        state = lambda n: [t for t in json.loads(call("torrents/info")) if t["name"] == n][0]
        def until(f, what):
            for _ in range(60):
                if f(): return
                page.wait_for_timeout(250)
            raise AssertionError(what)
        item = lambda label: page.locator(".menu button").filter(has=page.get_by_text(label, exact=True)).last.click()
        def menu(n, *path):
            row(n).click(button="right")
            for label in path: item(label)
        call("torrents/createCategory", category="books", savePath="")
        page.wait_for_timeout(2500)
        page.get_by_role("button", name="Pause everything except HeBits").click()
        until(lambda: state("Public.iso")["state"] == "stoppedUP", "pause")
        assert state("Season.S01.mkv")["state"] != "stoppedUP" and state("Elsewhere.mkv")["state"] != "stoppedUP"
        expect(row("Public.iso")).to_contain_text("Paused")
        call("torrents/setForceStart", hashes=state("Seeded.S01E01.mkv")["hash"], value="true")
        page.get_by_role("button", name="Start all").click()
        until(lambda: not [t for t in json.loads(call("torrents/info")) if t["state"].startswith("stopped")], "start all")
        assert state("Seeded.S01E01.mkv")["force_start"] is True
        menu("Public.iso", "Force start")
        until(lambda: state("Public.iso")["force_start"], "force start")
        menu("Public.iso", "Pause")
        until(lambda: state("Public.iso")["state"] == "stoppedUP", "pause one")
        assert state("Public.iso")["force_start"] is False  # 5.1.0 forgets it, which is why the seeder's are started forced
        menu("Public.iso", "Category", "books")
        until(lambda: state("Public.iso")["category"] == "books", "category")
        menu("Public.iso", "Tags", "New tag")
        page.get_by_label("Name").fill("movies, later")
        page.keyboard.press("Enter")
        until(lambda: state("Public.iso")["tags"] == "later, movies", "tags")
        menu("Public.iso", "Rename")
        page.get_by_label("Name in the list").fill("Renamed & 100% <b>")
        page.keyboard.press("Enter")
        until(lambda: any(t["name"] == "Renamed & 100% <b>" for t in json.loads(call("torrents/info"))), "rename")
        details = page.locator("#details")
        row("Missing.mkv").click()
        for tab, text in [("Overview", "/downloads"), ("Files", "Missing.mkv"), ("Trackers", "tracker.invalid (passkey hidden)"), ("Peers", "Not connected to anyone")]:
            details.get_by_role("button", name=tab).click()
            expect(details).to_contain_text(text)
            assert "PASSKEY" not in page.content()
        details.get_by_role("button", name="Files").click()
        details.get_by_label("Priority").select_option("High")
        until(lambda: json.loads(call("torrents/files?hash=" + state("Missing.mkv")["hash"]))[0]["priority"] == 6, "priority")
        details.get_by_role("button", name="Limits").click()
        details.get_by_label("Upload limit").fill("100")
        details.get_by_role("combobox", name="Stop after seeding").select_option("After hours")
        details.get_by_label("Stop after seeding, After hours").fill("1.5")
        details.get_by_role("button", name="Save limits").click()
        until(lambda: (state("Missing.mkv")["up_limit"], state("Missing.mkv")["seeding_time_limit"], state("Missing.mkv")["ratio_limit"]) == (102400, 90, -2), "limits")
        details.get_by_label("Download in order").check()
        until(lambda: state("Missing.mkv")["seq_dl"], "in order")
        with page.expect_download() as got: menu("Missing.mkv", "Save .torrent file")
        assert got.value.suggested_filename == "Missing.mkv.torrent" and got.value.path().read_bytes()[:1] == b"d"
        page.get_by_role("button", name="Add torrent").click()
        new = {f"{i}.torrent": torrent(f"Added {i}", os.urandom(50_000), False, "udp://open.invalid:1337/announce") for i in (1, 2)}
        page.locator("dialog input[type=file]").set_input_files([{"name": "same.torrent", "mimeType": "application/x-bittorrent", "buffer": b} for b in new.values()])
        page.get_by_label("Start now").uncheck()
        page.get_by_role("dialog").get_by_role("button", name="Add", exact=True).click()
        expect(row("Added 1")).to_be_visible()
        expect(row("Added 2")).to_be_visible()
        until(lambda: state("Added 1")["state"] == "stoppedDL", "added stopped")
        page.get_by_role("button", name="Add torrent").click()
        page.locator("dialog input[type=file]").set_input_files([{"name": "bad.torrent", "mimeType": "application/x-bittorrent", "buffer": b"nonsense"}])
        page.get_by_role("dialog").get_by_role("button", name="Add", exact=True).click()
        expect(page.locator("#message")).to_contain_text("not a valid torrent file")
        row("Added 1").click()
        row("Added 2").click(modifiers=["ControlOrMeta"])
        menu("Added 2", "Delete")
        page.get_by_role("dialog").get_by_role("button", name="Delete", exact=True).click()
        expect(page.locator("#groups tbody tr")).to_have_count(7)
        page.get_by_role("link", name="HeBits seeder").click()
        expect(page.locator(".pool.ratio tbody tr")).to_have_count(1)
        expect(page.locator(".pool.ratio")).to_contain_text("Seeded.S01E01.mkv")
        page.get_by_role("link", name="All torrents").click()
        row("Elsewhere.mkv").click()
        details.get_by_role("button", name="Overview").click()
        page.wait_for_timeout(1500)
        page.screenshot(path=os.environ.get("SHOT", str(tmp / "shot.png")))
        assert not problems or all("409" in x or "415" in x for x in problems), problems

        # Settings, in the real thing
        real = lambda: json.loads(call("app/preferences"))
        call("torrents/editCategory", category="books", savePath="/downloads/a", downloadPathEnabled="true", downloadPath="/downloads/unfinished")
        page.wait_for_timeout(2500)
        before = real()
        page.get_by_role("link", name="Settings").click()
        expect(page.get_by_text("qBittorrent v5.1.0")).to_be_visible()
        side = lambda n: page.get_by_role("navigation", name="Settings sections").get_by_role("button", name=n).click()
        save = page.get_by_role("button", name="Save changes")
        side("Speed")
        page.get_by_label("Download, KiB/s").first.fill("5000")
        page.get_by_label("Use them on a schedule").check()
        page.get_by_label("Days").select_option("Thursday")
        page.get_by_role("textbox", name="From").fill("07:15")
        page.get_by_role("textbox", name="To", exact=True).fill("17:00")
        side("Queue")
        page.get_by_label("Active downloads").fill("45")
        side("Connection")
        page.get_by_label("Upload slots in total").fill("200")
        side("Advanced")
        page.get_by_label("Disk write mode").select_option("Write-through")
        page.get_by_label("Banned addresses").fill("192.0.2.1\n192.0.2.2")
        page.get_by_label("Stop every torrent at a ratio").check()
        page.get_by_label("That ratio", exact=False).fill("3.5")
        save.click()
        expect(page.locator("#message")).to_have_text("Saved.×")
        want = {"dl_limit": 5120000, "scheduler_enabled": True, "scheduler_days": 6, "schedule_from_hour": 7, "schedule_from_min": 15, "schedule_to_hour": 17, "schedule_to_min": 0, "max_active_downloads": 45,
                "max_uploads": 200, "disk_io_write_mode": 2, "banned_IPs": "192.0.2.1\n192.0.2.2", "max_ratio_enabled": True, "max_ratio": 3.5}
        after = real()
        changed = {k: v for k, v in after.items() if before[k] != v}
        assert changed == {k: v for k, v in want.items() if before[k] != v}, changed
        side("Downloads")
        page.locator(".row").filter(has_text="books").get_by_role("button", name="Edit").click()
        page.get_by_role("dialog").get_by_role("textbox").fill("/downloads/b")
        page.get_by_role("button", name="Save", exact=True).click()
        until(lambda: json.loads(call("torrents/categories"))["books"] == {"name": "books", "savePath": "/downloads/b", "download_path": "/downloads/unfinished"}, "category keeps its download folder")
        side("Advanced")
        page.get_by_role("button", name="Open log").click()
        expect(page.get_by_role("log")).to_contain_text("qBittorrent")
        assert "PASSKEY" not in page.content()
        page.get_by_role("link", name="All torrents").click()

        # A restart, now with the login skipped for everyone, the way Yahli's own setup works for his network
        call("app/setPreferences", json=json.dumps({"bypass_auth_subnet_whitelist_enabled": True, "bypass_auth_subnet_whitelist": "0.0.0.0/0"}))
        docker("stop", "-t", "20", NAME)
        expect(page.get_by_text("Lost connection, trying again")).to_be_visible(timeout=40000)
        docker("start", NAME)
        wait_up()
        expect(page.get_by_text("Lost connection, trying again")).to_be_hidden(timeout=45000)
        expect(page.locator("#groups tbody tr")).to_have_count(7)
        fresh = b.new_context().new_page()
        fresh.goto(URL)
        fresh.wait_for_selector("tbody tr")
        fresh.get_by_role("link", name="Settings").click()
        fresh.get_by_role("button", name="Switch to the normal UI").click()
        fresh.get_by_role("button", name="Switch", exact=True).click()
        expect(fresh).to_have_title(re.compile("qBittorrent"))
        assert real()["alternative_webui_enabled"] is False
        b.close()
    print("all good")
finally:
    subprocess.run(["docker", "logs", "--tail", "5", NAME])
    subprocess.run(["docker", "rm", "-f", NAME], capture_output=True)
    subprocess.run(["docker", "run", "--rm", "-v", f"{tmp}:/x", "--entrypoint", "rm", IMAGE, "-rf", "/x/config", "/x/dl", "/x/ui"])
    shutil.rmtree(tmp, ignore_errors=True)
