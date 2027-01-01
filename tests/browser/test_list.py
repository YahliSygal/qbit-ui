"""The list, in a real browser against the fake API."""
import re

from playwright.sync_api import expect

h = lambda n: format(n, "040x")


def row(page, name):
    return page.locator("tbody tr").filter(has=page.get_by_text(name, exact=True)).first


def cell(page, name, title):
    titles = page.locator("section").first.locator("thead th").all_inner_texts()
    return row(page, name).locator("th, td").nth([re.sub(r"\W*$", "", t) for t in titles].index(title))


def titles(page):
    return page.locator("h2").all_inner_texts()


def tab_counts(page):
    return dict(re.fullmatch(r"(.+) ([\d,]+)", t).groups() for t in page.locator("#tabs button").all_inner_texts())


def test_rows_match_the_mockup(ui):
    left = lambda n: cell(ui, n, "Seeding time left")
    expect(left("The Lantern Keepers S02 1080p BluRay x265")).to_have_text("4d 20h")
    expect(left("Harbor Nine 2026 2160p WEB-DL")).to_have_text("5d 18h")
    expect(left("Salt Road S01E04 1080p WEB-DL")).to_have_text("Done, reached 1:1")
    expect(left("Quiet Meridian 2024 1080p BluRay Remux")).to_have_text("Done, HeBits agrees")
    expect(left("Northbound S03E07 1080p WEB-DL")).to_have_text("62%, 1 min left")
    expect(left("Glass Orchard 2025 1080p BluRay x265")).to_have_text("5h")
    expect(left("Paper Tigers S04E02 720p WEB")).to_have_text("2h")
    expect(left("debian-13-amd64-DVD-1.iso")).to_have_text("Done, 6 hours passed")
    expect(cell(ui, "Northbound S03E07 1080p WEB-DL", "Downloaded")).to_have_text("1.2 GB720 MB left")
    expect(cell(ui, "The Lantern Keepers S02 1080p BluRay x265", "From")).to_have_text("Seeder, ratio")
    expect(cell(ui, "The Lantern Keepers S02 1080p BluRay x265", "Peers")).to_have_text("6 (22)")
    expect(left("Waiting Room 2023 1080p")).to_have_text("Waiting for HeBits")
    expect(left("Paused Owes 2018")).to_have_text("5h, on hold")
    assert titles(ui)[:3] == ["HeBits", "SpeedApp", "Public"]
    expect(ui.locator(".stats")).to_contain_text("This session 41 GB down, 96 GB up")
    assert ui.title() == "Torrents"


def test_empty_tracker_is_looked_up(ui):
    expect(ui.locator("section").filter(has=ui.get_by_role("heading", name="HeBits")).get_by_text("Empty Tracker 2021 1080p")).to_be_visible()


def test_hostile_names_are_plain_text(ui):
    expect(row(ui, "<img src=x onerror=alert(1)>")).to_be_visible()
    ui.get_by_role("button", name="Category", exact=True).click()
    expect(ui.get_by_role("heading", name="<b>x</b>")).to_be_visible()
    assert ui.locator("#page-all img, #page-all b, #page-all i").count() == 0
    assert ui.problems == []


def test_only_reads_and_shows_no_passkey(ui, fake):
    expect(row(ui, "Tracker Refuses 2018")).to_contain_text("Tracker not working")
    row(ui, "Tracker Refuses 2018").click()
    for button in ui.locator("#tabs button, #grouping button, #details .tabs button").all():
        button.click()
        ui.wait_for_timeout(150)
        assert "PASSKEY" not in ui.content()
    assert {m for m, _ in ui.requests_seen} == {"GET"}
    assert all(u.startswith((fake.url, "data:")) for _, u in ui.requests_seen)
    assert "PASSKEY" not in ui.evaluate("JSON.stringify({ ...localStorage, ...sessionStorage })")
    assert ui.problems == []


def test_tabs(ui):
    expect(row(ui, "Tracker Refuses 2018")).to_contain_text("Tracker not working")
    c = {k: int(v) for k, v in tab_counts(ui).items()}
    assert c["All"] == 500 and c["Errors"] == 3
    for name, n in c.items():
        ui.locator("#tabs button").filter(has_text=re.compile(f"^{name} ")).click()
        assert ui.locator("tbody tr").count() == n
    expect(ui.locator("tbody")).to_contain_text(["Files missing"])


def test_filter(ui):
    ui.fill("#filter", "lantern keepers")
    assert ui.locator("tbody tr").count() == 1
    ui.fill("#filter", "nothing like this")
    expect(ui.locator("#empty")).to_have_text("No torrents here.")


def test_sorting(ui):
    up = ui.locator("section").first.get_by_role("button", name="Uploaded")
    sizes = lambda: [float(t.split()[0]) for t in ui.locator("section").first.locator("tbody td:nth-child(5)").all_inner_texts() if t.endswith("GB")]
    up.click()
    assert sizes() == sorted(sizes(), reverse=True)
    expect(ui.locator("section").nth(1).locator("th[aria-sort]")).to_have_text("Uploaded")
    up.click()
    assert sizes() == sorted(sizes())
    assert up.evaluate("b => b === document.activeElement")


def test_group_order_is_remembered(ui):
    ui.get_by_role("button", name="Move Public up").click()
    assert titles(ui)[:3] == ["HeBits", "Public", "SpeedApp"]
    assert ui.evaluate("document.activeElement.ariaLabel") == "Move Public up"
    ui.reload()
    ui.wait_for_selector("tbody tr")
    assert titles(ui)[:3] == ["HeBits", "Public", "SpeedApp"]
    expect(ui.get_by_role("button", name="Move HeBits up")).to_be_disabled()


def test_grouping_none_hides_headers(ui):
    ui.get_by_role("button", name="None", exact=True).click()
    assert ui.locator("h2:visible").count() == 0 and ui.locator("section.group:visible").count() == 1
    assert ui.locator("tbody tr").count() == 500


def test_columns(ui):
    ui.get_by_role("button", name="Columns").click()
    box = ui.locator("#columns").bounding_box()
    button = ui.locator("#columns-button").bounding_box()
    assert abs(box["x"] - button["x"]) < 2 and box["y"] > button["y"]
    ui.locator("#columns").get_by_text("Tags").click()
    ui.locator("#columns").get_by_text("Ratio").click()
    head = ui.locator("section").first.locator("thead")
    expect(head).to_contain_text("Tags")
    expect(head).not_to_contain_text("Ratio")
    ui.keyboard.press("Escape")
    expect(ui.locator("#columns")).to_be_hidden()
    ui.reload()
    expect(ui.locator("section").first.locator("thead")).to_contain_text("Tags")


def test_hover_texts(ui):
    got = {th.inner_text(): th.get_attribute("title") for th in ui.locator("section").first.locator("thead th[title]").all()}
    assert got == {"From": "Who added it", "Downloaded": "So far, with what's left below", "Ratio": "Uploaded / downloaded",
                   "Seeding time left": "Time or ratio, whichever is first", "Seeds": "Connected (total)", "Peers": "Connected (total)"}
    assert row(ui, "Harbor Nine 2026 2160p WEB-DL").locator("th").get_attribute("title") == "Harbor Nine 2026 2160p WEB-DL"


def test_updates_keep_rows_and_scroll(ui, fake):
    r = row(ui, "debian-13-amd64-DVD-1.iso")
    r.evaluate("tr => { window.kept = tr; }")
    ui.evaluate("scrollTo(0, 3000)")
    fake.steer(set={h(9): {"upspeed": 5000000}}, remove=[h(8)])
    expect(cell(ui, "debian-13-amd64-DVD-1.iso", "Up")).to_have_text("5.0 MB/s")
    assert r.evaluate("tr => tr === window.kept")
    assert abs(ui.evaluate("scrollY") - 3000) < 60
    expect(ui.get_by_text("Paper Tigers S04E02 720p WEB")).to_have_count(0)


def test_a_restart_recovers_by_itself(ui, fake):
    fake.steer(freeze=True)
    expect(ui.get_by_text("Lost connection, trying again")).to_be_visible()
    assert ui.locator("tbody tr").count() == 500
    fake.steer(freeze=False, restart=True, remove=[h(9)])
    expect(ui.get_by_text("Lost connection, trying again")).to_be_hidden(timeout=25000)
    expect(ui.get_by_text("debian-13-amd64-DVD-1.iso")).to_have_count(0)
    assert ui.locator("tbody tr").count() == 499


def test_status_flags(ui, fake):
    expect(ui.locator(".flag:visible")).to_have_count(0)
    fake.steer(server={"connection_status": "firewalled", "use_alt_speed_limits": True})
    expect(ui.get_by_text("Port closed")).to_be_visible()
    expect(ui.get_by_text("Slow mode")).to_be_visible()
    fake.steer(server={"connection_status": "disconnected"})
    expect(ui.get_by_text("Not connected")).to_be_visible()


def test_login(page, fake):
    fake.steer(login=True)
    page.goto(fake.url)
    page.get_by_label("Username").fill("admin")
    page.get_by_label("Password").fill("wrong")
    page.get_by_role("button", name="Log in").click()
    expect(page.get_by_role("alert")).to_have_text("Wrong username or password.")
    page.get_by_label("Password").fill("right")
    page.keyboard.press("Enter")
    page.wait_for_selector("tbody tr")
    fake.steer(login=True)  # the session ends
    expect(page.get_by_label("Password")).to_be_visible()


def test_fits_at_1280(ui):
    ui.set_viewport_size({"width": 1280, "height": 800})
    assert ui.evaluate("document.documentElement.scrollWidth") <= 1280
    assert ui.evaluate("(s => s.scrollWidth - s.clientWidth)(document.querySelector('.scroll'))") <= 1


def test_five_hundred_torrents_stay_light(ui):
    """Drawing all 500 again after a sort has to stay well under what the eye notices."""
    ms = ui.evaluate("""() => { const b = document.querySelector('thead button'), t = performance.now();
        for (let i = 0; i < 10; i++) { b.click(); document.body.offsetHeight; } return (performance.now() - t) / 10; }""")
    assert ms < 250, ms
