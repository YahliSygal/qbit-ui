"""The themes, the keyboard, and how much work an update is."""
import json, re

import pytest
from playwright.sync_api import expect

from test_actions import DEBIAN, HASH, LANTERN, sent
from test_list import row

LIGHT, DARK = "rgb(244, 244, 245)", "rgb(17, 17, 17)"
back = lambda p: p.evaluate("getComputedStyle(document.body).backgroundColor")
focused = lambda p: p.evaluate("document.activeElement.querySelector?.('th')?.textContent ?? document.activeElement.textContent")


def test_themes(ui, fake):
    assert back(ui) == DARK
    for name, colour in [("Light", LIGHT), ("Dark", DARK), ("Follow Windows", LIGHT)]:
        ui.goto(fake.url + "/#settings")
        ui.get_by_role("button", name="Table and layout").click()
        ui.get_by_label("Theme").select_option(name)
        ui.get_by_role("button", name="Save changes").click()
        assert back(ui) == colour, name
        ui.reload()
        assert back(ui) == colour, name
    ui.emulate_media(color_scheme="dark")
    assert back(ui) == DARK
    assert ui.problems == []


def test_light_is_there_before_the_page_is_drawn(page, fake):
    """Otherwise it flashes dark on every refresh. Without the module scripts, only the small one in the head runs."""
    page.add_init_script("localStorage.setItem('qbit-ui', JSON.stringify({ v: 1, theme: 'light' }))")
    page.route("**/app.js", lambda r: r.abort())
    page.goto(fake.url)
    assert back(page) == LIGHT


def test_damaged_settings_still_give_a_page(page, fake):
    page.add_init_script("localStorage.setItem('qbit-ui', '{')")
    page.goto(fake.url)
    page.wait_for_selector("tbody tr")
    assert back(page) == DARK and page.problems == []


def test_rows_by_keyboard(ui, fake):
    names = ui.locator("#groups tbody th").all_inner_texts()
    names = [n.split("\n")[0] for n in names]
    ui.locator("#groups tbody tr").first.focus()
    ui.keyboard.press("ArrowDown")
    ui.keyboard.press("ArrowDown")
    assert focused(ui) == names[2] and ui.locator("tr.sel").count() == 1
    ui.keyboard.press("Shift+ArrowDown")
    ui.keyboard.press("Shift+ArrowDown")
    assert ui.locator("tr.sel").count() == 3
    ui.keyboard.press("End")
    assert focused(ui) == names[-1] and ui.locator("tr.sel").count() == 1
    ui.keyboard.press("ArrowDown")
    assert focused(ui) == names[-1]
    ui.keyboard.press("Home")
    assert focused(ui) == names[0]
    ui.keyboard.press("Control+ArrowDown")
    ui.keyboard.press("Space")
    assert ui.locator("tr.sel").count() == 2
    assert ui.locator("#groups tbody tr[tabindex='0']").count() == 1
    assert ui.locator("#details").is_hidden() and fake.posts() == []


def test_everything_without_a_mouse(ui, fake):
    ui.fill("#filter", "debian")
    ui.locator("#groups tbody tr").first.focus()
    ui.keyboard.press("Enter")
    expect(ui.locator("#details h2")).to_have_text(DEBIAN)
    ui.keyboard.press("F2")
    expect(ui.get_by_label("Name in the list")).to_be_focused()
    ui.keyboard.press("Escape")
    assert focused(ui) == DEBIAN
    ui.keyboard.press("Delete")
    expect(ui.get_by_role("dialog")).to_contain_text("Delete this torrent?")
    expect(ui.get_by_role("button", name="Cancel")).to_be_focused()
    ui.keyboard.press("Escape")
    assert focused(ui) == DEBIAN
    ui.locator("#groups tbody tr").first.evaluate("(tr) => tr.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 0 }))")  # the menu key
    box, line = ui.locator(".menu").bounding_box(), ui.locator("#groups tbody tr").first.bounding_box()
    assert abs(box["y"] - line["y"] - line["height"]) < 20 or box["y"] + box["height"] > ui.viewport_size["height"] - 20
    ui.keyboard.press("ArrowDown")
    ui.keyboard.press("Enter")
    assert sent(ui, fake) == [{"api": "torrents/stop", "hashes": HASH[DEBIAN]}]
    assert focused(ui) == DEBIAN
    ui.keyboard.press("Escape")
    expect(ui.locator("#details")).to_be_hidden()
    assert ui.locator("tr.sel").count() == 0


def test_focus_survives_updates_and_sorting(ui):
    r = row(ui, LANTERN)
    r.focus()
    ui.wait_for_timeout(2500)
    assert focused(ui) == LANTERN
    ui.evaluate("document.querySelector('#groups thead button').click()")
    assert focused(ui) == LANTERN


def test_the_focused_row_is_not_behind_the_panel(ui):
    row(ui, LANTERN).click()
    for _ in range(25):
        ui.keyboard.press("ArrowDown")
    assert ui.evaluate("document.activeElement.getBoundingClientRect().bottom <= document.getElementById('details').getBoundingClientRect().top + 1")


def test_keys_work_on_the_seeder_page(ui):
    ui.get_by_role("link", name="HeBits seeder").click()
    first = ui.locator(".pool.ratio tbody tr").first
    first.focus()
    for _ in range(4):
        ui.keyboard.press("ArrowDown")
    assert ui.evaluate("document.activeElement.closest('.pool').classList.contains('points')")
    ui.keyboard.press("Enter")
    expect(ui.locator("#details")).to_be_visible()


def test_an_update_touches_only_what_changed(ui, fake):
    """With nothing but seeding time moving, most of the 500 rows are left alone."""
    fake.steer(set={k: {"upspeed": 0} for k in HASH.values()} | {})
    ui.evaluate("""() => { window.touched = new Set(); new MutationObserver((l) => l.forEach((m) => { const tr = (m.target.nodeType === 1 ? m.target : m.target.parentElement)?.closest('tbody tr'); if (tr) touched.add(tr); }))
        .observe(document.getElementById('groups'), { subtree: true, childList: true, characterData: true, attributes: true }); }""")
    ui.wait_for_timeout(1000)
    ui.evaluate("touched.clear()")
    before = len([x for x in fake.log() if "maindata" in x])
    ui.wait_for_timeout(6000)
    rounds = len([x for x in fake.log() if "maindata" in x]) - before
    touched = ui.evaluate("touched.size")
    print("rows touched in", rounds, "updates:", touched)
    assert rounds >= 2 and touched < 250


def test_labels_for_screen_readers(ui):
    row(ui, LANTERN).click()
    for page in ["All torrents", "HeBits seeder", "Settings"]:
        ui.get_by_role("link", name=page).click()
        ui.wait_for_timeout(500)
        missing = ui.evaluate("""() => [...document.querySelectorAll('button, input, select, a')].filter((e) => e.checkVisibility() && !(e.textContent.trim() || e.ariaLabel || e.labels?.length)).map((e) => e.outerHTML)""")
        assert missing == [], page
