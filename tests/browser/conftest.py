import json, os, pathlib, subprocess, urllib.request
import pytest
from playwright.sync_api import expect, sync_playwright

expect.set_options(timeout=15000)  # searching 500 rows is slow in Firefox, and the page only asks every 2 seconds

ROOT = pathlib.Path(__file__).parents[2]
URL = "http://127.0.0.1:18271"


class Fake:
    url = URL

    def steer(self, **what):
        urllib.request.urlopen(urllib.request.Request(URL + "/_test", json.dumps(what).encode(), method="POST")).read()

    def posts(self):
        return json.load(urllib.request.urlopen(URL + "/_test"))["posts"]

    def log(self):
        return json.load(urllib.request.urlopen(URL + "/_test"))["log"]


@pytest.fixture(scope="session")
def _server():
    p = subprocess.Popen(["node", str(ROOT / "tests/fake/server.js"), "18271", "500"], stdout=subprocess.PIPE)
    p.stdout.readline()
    yield
    p.terminate()


@pytest.fixture
def fake(_server):
    f = Fake()
    f.steer(restart=True, freeze=False, login=False)
    return f


@pytest.fixture(scope="session", params=os.environ.get("BROWSERS", "firefox,chromium").split(","))
def browser(request):
    with sync_playwright() as p:
        b = getattr(p, request.param).launch()
        yield b
        b.close()


@pytest.fixture
def page(browser, fake):
    c = browser.new_context(viewport={"width": 2560, "height": 1300})
    pg = c.new_page()
    pg.problems = []
    pg.requests_seen = []
    pg.on("console", lambda m: pg.problems.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: pg.problems.append(str(e)))
    pg.on("dialog", lambda d: (pg.problems.append("dialog"), d.dismiss()))
    pg.on("request", lambda r: pg.requests_seen.append((r.method, r.url)))
    yield pg
    c.close()


@pytest.fixture
def ui(page, fake):
    page.goto(fake.url)
    page.wait_for_selector("tbody tr")
    return page
