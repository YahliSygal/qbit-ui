"""Everything that changes something: what is sent, and to which torrents."""
import json, pathlib, re

from playwright.sync_api import expect

from test_list import h, row

SAVED = {t["hash"]: t["fields"] for t in json.loads((pathlib.Path(__file__).parents[1] / "fake/torrents.json").read_text())}
HASH = {}
for k, f in SAVED.items():
    HASH.setdefault(f["name"], k)
LANTERN, HARBOR, NORTH = "The Lantern Keepers S02 1080p BluRay x265", "Harbor Nine 2026 2160p WEB-DL", "Northbound S03E07 1080p WEB-DL"
GLASS, TIGERS, DEBIAN = "Glass Orchard 2025 1080p BluRay x265", "Paper Tigers S04E02 720p WEB", "debian-13-amd64-DVD-1.iso"


def menu(page, name, *path):
    row(page, name).click(button="right")
    for label in path:
        page.locator(".menu button").filter(has=page.get_by_text(label, exact=True)).last.click()


def sent(page, fake, n=1):
    for _ in range(50):
        p = fake.posts()
        if len(p) >= n:
            return p
        page.wait_for_timeout(100)
    raise AssertionError(f"only sent {p}")


def message(page):
    return page.locator("#message span")


def test_nothing_is_written_by_itself(ui, fake):
    row(ui, LANTERN).click()
    ui.wait_for_timeout(6000)
    assert fake.posts() == []


def test_pause_everything_except_hebits(ui, fake):
    ui.get_by_role("button", name="Pause everything except HeBits").click()
    [p] = sent(ui, fake)
    assert p["api"] == "torrents/stop"
    got = set(p["hashes"].split("|"))
    for k in got:
        f = SAVED[k]
        assert "hebits" not in f["tracker"] and "hebits" not in f["tags"] and f["category"] != "hebits-seed" and not f["state"].startswith("stopped"), f["name"]
    assert {HASH[GLASS], HASH[TIGERS], HASH[DEBIAN]} <= got
    assert not {HASH["Just Finished SpeedApp"], HASH["Somewhere Else 2020"], HASH[HARBOR], HASH[LANTERN]} & got
    expect(message(ui)).to_contain_text("with no rule for the tracker and 1 SpeedApp torrent that finished under 30 minutes ago")
    expect(row(ui, GLASS)).to_contain_text("5h, on hold")
    expect(ui.get_by_role("button", name="Pause everything except HeBits")).to_be_disabled()


def test_start_all_leaves_force_start_alone(ui, fake):
    ui.get_by_role("button", name="Start all").click()
    a, b = sent(ui, fake, 2)
    assert a["api"] == "torrents/start"
    for k in a["hashes"].split("|"):
        assert SAVED[k]["state"].startswith("stopped") and SAVED[k]["category"] != "hebits-seed"
    assert (b["api"], b["value"], b["hashes"]) == ("torrents/setForceStart", "true", HASH["Seeder But Stopped"])
    assert sum(f["state"].startswith("stopped") for f in SAVED.values()) == len(a["hashes"].split("|")) + 1


def test_selecting(ui):
    sel = ui.locator("tbody tr.sel")
    rows = ui.locator("tbody tr")
    rows.nth(1).click()
    rows.nth(4).click(modifiers=["Shift"])
    assert sel.count() == 4
    rows.nth(2).click(modifiers=["ControlOrMeta"])
    assert sel.count() == 3
    ui.keyboard.press("ControlOrMeta+a")
    assert sel.count() == rows.count()
    ui.get_by_role("button", name=re.compile("^Errors")).click()
    n = rows.count()
    assert sel.count() == n
    ui.get_by_role("button", name=re.compile("^All ")).click()
    assert sel.count() == n  # hidden ones were dropped
    ui.locator("#filter").click()
    ui.keyboard.press("ControlOrMeta+a")
    assert sel.count() == n


def test_seeder_menu_is_limited(ui, fake):
    row(ui, LANTERN).click(button="right")
    item = lambda label: ui.locator(".menu button").filter(has=ui.get_by_text(label, exact=True))
    expect(item("Pause")).to_contain_text("seeder restarts it")
    for label in ["Pause", "Category", "Move files"]:
        expect(item(label)).to_have_attribute("aria-disabled", "true")
        assert item(label).get_attribute("title")
        item(label).click(force=True)
    item("Tags").click()
    for tag in ["hebits", "hebits-pack", "hebits-done"]:
        expect(item(tag)).to_have_attribute("aria-disabled", "true")
    expect(item("movies")).not_to_have_attribute("aria-disabled", "true")
    assert ui.get_by_text("pack", exact=True).count() == 0 and fake.posts() == []


def test_mixed_selection_skips_the_seeder(ui, fake):
    row(ui, LANTERN).click()
    row(ui, DEBIAN).click(modifiers=["ControlOrMeta"])
    menu(ui, DEBIAN, "Pause")
    [p] = sent(ui, fake)
    assert p == {"api": "torrents/stop", "hashes": HASH[DEBIAN]}
    expect(message(ui)).to_have_text(f"Paused {DEBIAN}. Skipped 1 from the seeder.")


def test_menu_keys_and_closing(ui, fake):
    row(ui, DEBIAN).click(button="right")
    expect(ui.locator("tr.sel")).to_have_count(1)
    ui.mouse.move(1, 1)
    for k in ["ArrowDown"] * 5 + ["ArrowRight"]:
        ui.keyboard.press(k)
    expect(ui.locator(".menu")).to_have_count(2)
    ui.keyboard.press("ArrowLeft")
    expect(ui.locator(".menu")).to_have_count(1)
    ui.wait_for_timeout(2500)  # it stays open while the list updates
    expect(ui.locator(".menu")).to_have_count(1)
    ui.keyboard.press("Escape")
    expect(ui.locator(".menu")).to_have_count(0)
    for close in [lambda: ui.mouse.wheel(0, 400), lambda: ui.mouse.click(5, 5)]:
        row(ui, DEBIAN).click(button="right")
        expect(ui.locator(".menu")).to_have_count(1)
        close()
        expect(ui.locator(".menu")).to_have_count(0)
    assert fake.posts() == []


def test_category_of_a_sonarr_torrent_asks_first(ui, fake):
    menu(ui, TIGERS, "Category", "books")
    expect(ui.get_by_role("dialog")).to_contain_text("Sonarr finds its downloads by category")
    expect(ui.get_by_role("button", name="Keep it")).to_be_focused()
    ui.keyboard.press("Escape")
    assert fake.posts() == []
    menu(ui, TIGERS, "Category", "books")
    ui.get_by_role("button", name="Change it").click()
    assert sent(ui, fake) == [{"api": "torrents/setCategory", "hashes": HASH[TIGERS], "category": "books"}]
    menu(ui, DEBIAN, "Category")
    assert ui.locator(".menu").last.get_by_text("hebits-seed").count() == 0


def test_tags(ui, fake):
    menu(ui, DEBIAN, "Tags", "movies")
    assert sent(ui, fake) == [{"api": "torrents/addTags", "hashes": HASH[DEBIAN], "tags": "movies"}]
    ui.wait_for_timeout(300)
    menu(ui, DEBIAN, "Tags", "movies")
    assert sent(ui, fake, 2)[1]["api"] == "torrents/removeTags"
    menu(ui, DEBIAN, "Tags", "New tag")
    ui.get_by_label("Name").fill("hebits")
    ui.keyboard.press("Enter")
    expect(message(ui)).to_contain_text("leaves it alone")
    assert len(fake.posts()) == 2


def test_delete_warning(ui, fake):
    menu(ui, LANTERN, "Delete")
    d = ui.get_by_role("dialog")
    expect(d).to_contain_text("This one still owes HeBits 4d 20h")
    expect(d).to_contain_text("3.9 GB more, about 21 min at this speed")
    expect(d).to_contain_text("alert you on Discord every day")
    expect(d.get_by_role("button", name="Keep seeding")).to_be_focused()
    expect(d.get_by_label("Delete the files too")).to_be_checked()
    ui.keyboard.press("Enter")
    expect(d).to_have_count(0)
    assert fake.posts() == []
    row(ui, LANTERN).click()
    ui.locator("#details").get_by_role("button", name="Delete").click()
    d.get_by_label("Delete the files too").uncheck()
    d.get_by_role("button", name="Delete anyway").click()
    assert sent(ui, fake) == [{"api": "torrents/delete", "hashes": HASH[LANTERN], "deleteFiles": "false"}]
    expect(ui.locator("tbody").get_by_text(LANTERN, exact=True)).to_have_count(0)
    expect(ui.locator("#details")).to_be_hidden()


def test_a_refusal_is_told_and_nothing_is_claimed(ui, fake):
    fake.steer(refuse="Cannot make save path")
    menu(ui, DEBIAN, "Move files")
    ui.get_by_label("Folder").fill("/nowhere")
    ui.keyboard.press("Enter")
    expect(message(ui)).to_have_text("Couldn't move it. Cannot make save path")


def test_details(ui, fake):
    row(ui, LANTERN).click()
    d = ui.locator("#details")
    for text in ["3.9 GB, about 21 min", "4d 20h of 7 days", "20.7 GB, avg 111 KB/s", "in 22 min", "3,077 of 8 MB", "6 of 100", "hebits, hebits-ratio, hebits-pack"]:
        expect(d).to_contain_text(text)
    d.get_by_role("button", name="Trackers").click()
    expect(d).to_contain_text("tracker.hebits.net (passkey hidden)")
    d.get_by_role("button", name="Peers").click()
    expect(d).to_contain_text("<b>qBittorrent</b> 5.1")
    d.get_by_role("button", name="Ban").first.click()
    ui.get_by_role("dialog").get_by_role("button", name="Ban").click()
    assert sent(ui, fake) == [{"api": "transfer/banPeers", "peers": "203.0.113.24:6881"}]
    d.get_by_role("button", name="Files").click()
    d.get_by_label("Priority").select_option("High")
    assert sent(ui, fake, 2)[1] == {"api": "torrents/filePrio", "hash": HASH[LANTERN], "id": "0", "priority": "6"}
    d.get_by_role("button", name="Close the details").click()
    expect(d).to_be_hidden()
    assert ui.problems == []


def test_details_only_ask_for_what_is_open(ui, fake):
    row(ui, LANTERN).click()
    ui.locator("#details").get_by_role("button", name="Files").click()
    ui.wait_for_timeout(500)
    fake.steer()
    ui.wait_for_timeout(5000)
    asked = {x.split("/")[-1] for x in fake.log()}
    assert "files" in asked and not asked & {"properties", "trackers", "torrentPeers"}


def test_panel_can_be_resized(ui):
    row(ui, LANTERN).click()
    box = lambda: ui.locator("#details").bounding_box()["height"]
    grip = ui.locator(".grip").bounding_box()
    before = box()
    ui.mouse.move(grip["x"] + 100, grip["y"] + 4)
    ui.mouse.down()
    ui.mouse.move(grip["x"] + 100, grip["y"] - 150)
    ui.mouse.up()
    assert box() > before + 120
    after = box()
    ui.reload()
    row(ui, LANTERN).click()
    assert abs(box() - after) < 2


def test_limits(ui, fake):
    fake.steer(set={HASH[DEBIAN]: {"seeding_time_limit": 90, "inactive_seeding_time_limit": 77}})
    menu(ui, DEBIAN, "Limits")
    d = ui.locator("#details")
    save = d.get_by_role("button", name="Save limits")
    expect(save).to_be_disabled()
    d.get_by_label("Upload limit").fill("2000")
    expect(d).to_contain_text("2.0 MB/s")
    d.get_by_role("combobox", name="Stop at ratio").select_option("At ratio")
    expect(save).to_be_disabled()
    d.get_by_label("Stop at ratio, At ratio").fill("2.5")
    ui.wait_for_timeout(2500)  # updates don't wipe what was typed
    save.click()
    assert sent(ui, fake, 2) == [{"api": "torrents/setUploadLimit", "hashes": HASH[DEBIAN], "limit": "2048000"},
                                 {"api": "torrents/setShareLimits", "hashes": HASH[DEBIAN], "ratioLimit": "2.5", "seedingTimeLimit": "90", "inactiveSeedingTimeLimit": "77"}]
    expect(save).to_be_disabled()
    row(ui, LANTERN).click()
    expect(d).to_contain_text("On, set by the seeder")
    expect(d.get_by_label("Force start")).to_be_disabled()


def test_in_order_only_flips_the_ones_that_need_it(ui, fake):
    other = HASH["State stalledDL"]
    fake.steer(set={other: {"seq_dl": True}})
    ui.fill("#filter", "0")
    ui.fill("#filter", "")
    ui.wait_for_timeout(2500)
    row(ui, NORTH).click()
    row(ui, "State stalledDL").click(modifiers=["ControlOrMeta"])
    menu(ui, NORTH, "Download in order")
    assert sent(ui, fake) == [{"api": "torrents/toggleSequentialDownload", "hashes": HASH[NORTH]}]


def test_queue_position_hides_without_a_queue(ui, fake):
    fake.steer(server={"queueing": False})
    ui.wait_for_timeout(2500)
    row(ui, DEBIAN).click(button="right")
    expect(ui.locator(".menu")).not_to_contain_text("Queue position")


def test_copy(ui, browser):
    menu(ui, DEBIAN, "Copy")
    ui.wait_for_timeout(400)
    ui.locator(".menu").last.get_by_text("Magnet link").click()
    expect(message(ui)).to_have_text("Copied the magnet link.")
    menu(ui, LANTERN, "Copy")
    expect(ui.locator(".menu").last.get_by_text("Hash")).to_be_visible()
    assert ui.locator(".menu").last.get_by_text("Magnet link").count() == 0


def test_add(ui, fake):
    ui.get_by_role("button", name="Add torrent").click()
    d = ui.get_by_role("dialog")
    d.get_by_role("button", name="Add", exact=True).click()
    expect(d.get_by_role("alert")).to_contain_text("Add a link")
    d.get_by_label("Links").fill("magnet:?xt=urn:btih:abc")
    assert d.get_by_label("Category").input_value() == ""
    assert d.get_by_label("Category").locator("option").all_inner_texts() == ["None", "Radarr", "Sonarr", "books"]
    d.get_by_label("Start now").uncheck()
    d.locator("input[type=file]").set_input_files([{"name": "a.torrent", "mimeType": "application/x-bittorrent", "buffer": b"d4:infode"}])
    d.get_by_role("button", name="Add", exact=True).click()
    body = sent(ui, fake)[0]["body"]
    field = lambda k: re.search(rf'name="{k}"\r\n\r\n(.*?)\r\n', body)
    assert field("urls")[1] == "magnet:?xt=urn:btih:abc" and field("stopped")[1] == "true" and field("category") is None and 'filename="1 a.torrent"' in body


def test_dropping_a_file_opens_the_dialog(ui):
    ui.evaluate("""() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'dropped.torrent'));
        document.body.dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); }""")
    expect(ui.get_by_role("dialog")).to_contain_text("dropped.torrent")


def test_recheck_asks(ui, fake):
    menu(ui, DEBIAN, "Recheck")
    ui.get_by_role("dialog").get_by_role("button", name="Cancel").click()
    assert fake.posts() == []
