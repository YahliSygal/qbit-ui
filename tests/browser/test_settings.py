"""The Settings page: drafts, what is sent, and the questions before risky things."""
import json, pathlib, re

import pytest
from playwright.sync_api import expect

from test_actions import LANTERN, message, sent
from test_list import row

PREFS = json.loads((pathlib.Path(__file__).parents[1] / "fake/preferences.json").read_text())


@pytest.fixture
def st(ui):
    ui.get_by_role("link", name="Settings").click()
    expect(ui.get_by_text("qBittorrent v5.1.0")).to_be_visible()
    ui.go = lambda name: ui.get_by_role("navigation", name="Settings sections").get_by_role("button", name=name).click()
    ui.save = ui.get_by_role("button", name="Save changes")
    return ui


def changes(page, fake, n=1):
    return json.loads(sent(page, fake, n)[n - 1]["json"])


def test_one_setting_sends_one_key(st, fake):
    expect(st.save).to_be_disabled()
    st.go("Connection")
    st.get_by_label("DHT").set_checked(not PREFS["dht"])
    st.save.click()
    assert changes(st, fake) == {"dht": not PREFS["dht"]}
    expect(message(st)).to_have_text("Saved.")
    expect(st.save).to_be_disabled()


def test_changing_back_is_no_change(st):
    st.go("Queue")
    box = st.get_by_label("Active downloads")
    old = box.input_value()
    box.fill("45")
    expect(st.save).to_be_enabled()
    box.fill(old)
    expect(st.save).to_be_disabled()
    box.fill("many")
    expect(st.get_by_text("Type a whole number")).to_be_visible()
    expect(st.save).to_be_disabled()


def test_speed(st, fake):
    st.go("Speed")
    down = st.get_by_label(re.compile("^Download, KiB/s")).first
    assert down.input_value() == "600000"
    expect(st.get_by_text("614.4 MB/s")).to_be_visible()
    down.fill("0")
    expect(st.get_by_text("No limit")).to_be_visible()
    down.fill("1000")
    expect(st.locator("#page-settings").get_by_text("1.0 MB/s")).to_be_visible()
    expect(st.get_by_text("15.4 MB/s")).to_be_visible()
    assert st.locator(".card").nth(1).locator("input:disabled").count() == 2
    st.get_by_label("Days").select_option("Friday")
    st.get_by_role("textbox", name="From").fill("08:00")
    st.save.click()
    assert changes(st, fake) == {"dl_limit": 1024000, "scheduler_days": 7, "schedule_from_hour": 8, "schedule_from_min": 0}


def test_drafts_survive_changing_section_and_leaving_asks(st, fake):
    st.go("Queue")
    st.get_by_label("Active uploads").fill("77")
    st.go("Speed")
    st.go("Queue")
    assert st.get_by_label("Active uploads").input_value() == "77"
    st.get_by_role("link", name="All torrents").click()
    st.get_by_role("button", name="Stay here").click()
    assert st.get_by_label("Active uploads").input_value() == "77"
    st.get_by_role("link", name="All torrents").click()
    st.get_by_role("button", name="Leave").click()
    expect(st.locator("#page-all")).to_be_visible()
    assert fake.posts() == []
    st.get_by_role("link", name="Settings").click()
    expect(st.save).to_be_disabled()


def test_rules_stay_locked_until_confirmed(st, fake):
    hours = st.get_by_label("HeBits hours")
    expect(hours).to_be_disabled()
    st.get_by_role("button", name="Change rules").click()
    expect(hours).to_be_disabled()
    expect(st.get_by_role("button", name="Keep them as they are")).to_be_focused()
    st.get_by_role("button", name="Yes, let me edit").click()
    st.get_by_label("HeBits pack hours").fill("240")
    st.save.click()
    expect(hours).to_be_disabled()
    expect(st.get_by_role("button", name="Change rules")).to_be_visible()
    assert fake.posts() == []  # only in this browser
    st.get_by_role("link", name="All torrents").click()
    expect(row(st, LANTERN)).to_contain_text("7d 20h")
    expect(st.get_by_text("3 days, 10 for packs, or 1:1")).to_be_visible()
    st.reload()
    expect(row(st, LANTERN)).to_contain_text("7d 20h")


def test_back_to_defaults_and_a_bad_number(st):
    st.get_by_role("button", name="Change rules").click()
    st.get_by_role("button", name="Yes, let me edit").click()
    st.get_by_label("Public ratio").fill("0")
    expect(st.save).to_be_disabled()
    st.get_by_label("Public hours").fill("9")
    st.get_by_role("button", name="Back to defaults").click()
    assert (st.get_by_label("Public ratio").input_value(), st.get_by_label("Public hours").input_value()) == ("10", "6")
    expect(st.save).to_be_disabled()


def test_adding_a_tracker(st):
    st.get_by_role("button", name="Change rules").click()
    st.get_by_role("button", name="Yes, let me edit").click()
    st.get_by_role("button", name="Add a tracker").click()
    st.get_by_label("Name").fill("Elsewhere")
    st.get_by_label(re.compile("Its address")).fill("https://tracker.elsewhere.example/announce")
    st.get_by_role("button", name="Add", exact=True).click()
    st.get_by_label("Elsewhere hours").fill("24")
    st.save.click()
    st.get_by_role("link", name="All torrents").click()
    expect(st.get_by_role("heading", name="Elsewhere")).to_be_visible()
    expect(row(st, "Somewhere Else 2020")).to_contain_text("14h")


def test_layout(st):
    st.go("Table and layout")
    order = st.get_by_label("Order of the groups")
    order.fill("Public, Nope")
    expect(st.get_by_text("There's no group called Nope")).to_be_visible()
    order.fill("Public, HeBits")
    st.get_by_label("Row height").select_option("Roomy")
    st.locator("#page-settings").get_by_label("Ratio").uncheck()
    st.locator("#page-settings").get_by_label("Tags").check()
    st.save.click()
    st.get_by_role("link", name="All torrents").click()
    st.wait_for_selector("#groups h2")
    assert st.locator("#groups h2").all_inner_texts()[:3] == ["Public", "HeBits", "SpeedApp"]
    head = st.locator("#groups thead").first
    expect(head).to_contain_text("Tags")
    expect(head).not_to_contain_text("Ratio")
    expect(st.locator("body")).to_have_class(re.compile("roomy"))


def test_seeder_size(st):
    st.get_by_label("Seeder size").fill("1000")
    st.save.click()
    st.get_by_role("link", name="HeBits seeder").click()
    expect(st.get_by_text("out of 1 TB")).to_be_visible()


def test_risky_ones_ask_first(st, fake):
    st.go("Web access")
    st.get_by_label("Port").fill("48148")
    st.save.click()
    d = st.get_by_role("dialog")
    expect(d).to_contain_text("The web port becomes 48148")
    expect(d.get_by_role("button", name="Don't save")).to_be_focused()
    st.keyboard.press("Enter")
    assert fake.posts() == []
    st.save.click()
    d.get_by_role("button", name="Save anyway").click()
    assert changes(st, fake) == {"web_ui_port": 48148}
    expect(message(st)).to_contain_text("port 48148")


def test_login_change(st, fake):
    st.go("Web access")
    st.get_by_role("button", name="Change", exact=True).click()
    st.get_by_label("New password, empty").fill("longenough")
    st.get_by_label("New password again").fill("different")
    st.get_by_role("button", name="Change it").click()
    expect(st.get_by_role("dialog").get_by_role("alert")).to_contain_text("aren't the same")
    st.get_by_label("New password again").fill("longenough")
    st.get_by_role("button", name="Change it").click()
    assert changes(st, fake) == {"web_ui_password": "longenough"}


def test_advanced(st, fake):
    st.go("Advanced")
    shown = st.locator(".key").all_inner_texts()
    assert len(shown) == len(set(shown)) and not [k for k in shown if k.startswith("rss_")]
    on_pages = set(re.findall(r"'(\w+)'", re.search(r"SHOWN = new Set\(\[(.*?)\]", (pathlib.Path(__file__).parents[2] / "src/js/settings.js").read_text(), re.S)[1]))
    assert set(shown) | on_pages == {k for k in PREFS if not k.startswith("rss_")}
    assert "PROXYSECRET" not in st.locator("main").inner_text()
    expect(st.get_by_label("Proxy password")).to_have_attribute("type", "password")
    st.get_by_label("Find a setting").fill("disk read")
    assert st.locator(".key:visible").all_inner_texts() == ["disk_io_read_mode"]
    st.get_by_label("Disk read mode").select_option("OS cache off")
    expect(st.get_by_text("Was: OS cache on")).to_be_visible()
    st.save.click()
    assert changes(st, fake) == {"disk_io_read_mode": 0}


def test_a_value_it_refuses_is_told(st, fake):
    st.go("Advanced")
    st.get_by_label("Disk threads").fill("33")
    st.save.click()
    expect(message(st)).to_have_text("Saved, but qBittorrent kept its own value for: Disk threads.")


def test_category_keeps_its_download_folder(st, fake):
    st.go("Downloads")
    st.locator(".row").filter(has_text="books").get_by_role("button", name="Edit").click()
    st.get_by_role("dialog").get_by_role("textbox").fill("/data/books")
    st.get_by_role("button", name="Save", exact=True).click()
    assert sent(st, fake) == [{"api": "torrents/editCategory", "category": "books", "savePath": "/data/books", "downloadPathEnabled": "true", "downloadPath": "/data/unfinished"}]


def test_log_hides_passkeys(st):
    st.go("Advanced")
    st.get_by_role("button", name="Open log").click()
    log = st.get_by_role("log")
    expect(log).to_contain_text("Started <b>fine</b>")
    expect(log).to_contain_text("(address hidden)")
    assert "PASSKEY" not in st.content()
    st.get_by_label("Level").select_option("Problems only")
    expect(log).to_have_text(re.compile("Disk is full$"))


def test_reannounce_all_names_the_running_ones(st, fake):
    st.go("Advanced")
    st.get_by_role("button", name="Reannounce all").click()
    st.get_by_role("dialog").get_by_role("button", name="Reannounce all").click()
    p = sent(st, fake)[0]
    assert p["api"] == "torrents/reannounce" and p["hashes"] != "all" and len(p["hashes"].split("|")) > 400


def test_switch_to_the_normal_ui(st, fake):
    st.get_by_role("button", name="Switch to the normal UI").click()
    expect(st.get_by_role("dialog")).to_contain_text('Options, Web UI, tick "Use alternative WebUI"')
    with st.expect_navigation():
        st.get_by_role("button", name="Switch", exact=True).click()
    assert changes(st, fake) == {"alternative_webui_enabled": False}
