# qbit-ui

A replacement for qBittorrent's web page, for one person on a desktop browser. Static files only: qBittorrent serves them itself
through "Use alternative WebUI". Checked against qBittorrent **5.1.0**.

Decisions and what's open: `STATUS.md`.

## Install (Yahli, in a terminal on the server)

```
sudo install -d -o yahli -g yahli /opt/qbit-ui
git clone https://github.com/YahliSygal/qbit-ui.git /opt/qbit-ui
chmod -R a+rX,go-w /opt/qbit-ui
```

The folder stays writable by `yahli` only: whoever can change these files controls the torrents.

Then in qBittorrent: Options, Web UI, "Use alternative WebUI", path `/opt/qbit-ui/dist`, save, refresh.

- qBittorrent's own user has to be able to read the folder. If it can't, the page says "Unacceptable file type".
- If qBittorrent runs in a container, `/opt/qbit-ui` has to be mounted into it (read only is enough), and the path is the one inside the container.

**To update:** `git -C /opt/qbit-ui pull`, then refresh the page.

**If the page breaks,** this brings back the normal one, from the server:

```
curl --data-urlencode 'json={"alternative_webui_enabled":false}' http://127.0.0.1:48147/api/v2/app/setPreferences
```

After a qBittorrent update, run the checks below against the new version before relying on it.

## Keys

| Key | In the list |
|---|---|
| Up, Down, Home, End | move and select. With Shift, select more; with Ctrl, move only |
| Space | add or take away from the selection |
| Ctrl+A | select everything on the page |
| Enter | open the details |
| Delete, F2, menu key | delete (asks first), rename, menu |
| Escape | close the menu, then the details, then drop the selection |

## Working on it

Source is in `src/`. `dist/` is committed, so run the build before every commit (a test fails if you forget):

```
node build.js
node --test tests/unit/                        # rules, packs, trackers, formatting, build
pytest tests/browser                           # Firefox and Chromium against a fake API with 500 torrents
python tests/real/check.py                     # a throwaway real qBittorrent 5.1.0 in Docker
node tests/fake/server.js 18270                # the fake API on its own, to look at
```

The last two Python ones need Playwright; on laptop-server: `PLAYWRIGHT_BROWSERS_PATH=~/work/pw-browsers ~/work/shot-venv/bin/python -m pytest tests/browser`.
