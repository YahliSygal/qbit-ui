"""The HeBits seeder page."""
import re

import pytest
from playwright.sync_api import expect

from test_actions import HASH, LANTERN, SAVED, sent

SEEDER = [f for f in SAVED.values() if f["category"] == "hebits-seed"]
POOL = {p: [f for f in SEEDER if f"hebits-{p}" in f["tags"]] for p in ("ratio", "points")}


@pytest.fixture
def seeder(ui):
    ui.get_by_role("link", name="HeBits seeder").click()
    expect(ui.get_by_role("heading", name="HeBits seeder")).to_be_visible()
    return ui


def names(page, pool):
    return page.locator(f".pool.{pool} tbody th").all_inner_texts()


def test_numbers(seeder):
    space = seeder.get_by_label("Space", exact=True)
    done = sum("hebits-done" in f["tags"] for f in SEEDER)
    for n, label in [(len(SEEDER), "torrents"), (done, "finished on HeBits"), (len(SEEDER) - done, "still owe seeding time")]:
        expect(space.locator(".stats-row > div").filter(has_text=label)).to_have_text(f"{n}{label}")
    expect(space).to_contain_text("out of 800 GB")
    assert "All torrents" not in seeder.locator("h1:visible").all_inner_texts()


def test_tables(seeder):
    assert names(seeder, "ratio") == [f["name"] for f in sorted(POOL["ratio"], key=lambda f: -f["uploaded"])][:4]
    seeder.get_by_role("button", name=f"Show all {len(POOL['points'])}").click()
    assert len(names(seeder, "points")) == len(POOL["points"])
    counts = [int(x) for x in seeder.locator(".pool.points tbody td:nth-child(3)").all_inner_texts()]
    assert counts == sorted(counts)
    seeder.get_by_role("button", name="Show fewer").click()
    assert len(names(seeder, "points")) == 4


def test_over_full_is_not_an_error(seeder, fake):
    """500 invented torrents hold far more than 800 GB."""
    assert sum(f["size"] for f in SEEDER) > 800e9
    assert seeder.evaluate("[...document.querySelectorAll('.pool .bar div')].every((d) => d.offsetWidth <= d.parentElement.offsetWidth)")
    assert seeder.locator(".space .red, .pool .red").count() == 0


def test_not_sorted_yet(seeder, fake):
    expect(seeder.locator(".space > .sub")).to_be_hidden()
    fake.steer(set={HASH[LANTERN]: {"tags": "hebits"}})
    expect(seeder.locator(".space > .sub")).to_have_text("1 not sorted yet")
    expect(seeder.locator(".legend")).to_contain_text("Not sorted yet 24.6 GB")


def test_rows_open_the_details_and_the_menu(seeder, fake):
    first = seeder.locator(".pool.ratio tbody tr").first
    name = first.locator("th").inner_text()
    first.click()
    expect(seeder.locator("#details h2")).to_have_text(name)
    expect(seeder.locator("#details")).to_contain_text("Saved in")
    first.click(button="right")
    seeder.locator(".menu button").filter(has_text="Reannounce").click()
    assert sent(seeder, fake) == [{"api": "torrents/reannounce", "hashes": next(k for k, f in SAVED.items() if f["category"] == "hebits-seed" and f["name"] == name and f["uploaded"] == max(x["uploaded"] for x in POOL["ratio"]))}]


def test_select_all_stays_on_the_page(seeder, fake):
    seeder.locator(".pool.ratio tbody tr").first.click()
    seeder.keyboard.press("ControlOrMeta+a")
    assert seeder.locator("tr.sel").count() == 8
    seeder.get_by_role("link", name="All torrents").click()
    expect(seeder.locator("#page-all tbody tr").first).to_be_visible()
    assert seeder.locator("tr.sel:visible").count() == 0
    expect(seeder.locator("#details")).to_be_hidden()


def test_reload_stays_here(seeder):
    seeder.reload()
    expect(seeder.get_by_role("heading", name="HeBits seeder")).to_be_visible()
    expect(seeder.get_by_role("link", name="HeBits seeder")).to_have_attribute("aria-current", "page")
    assert seeder.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert seeder.problems == []
