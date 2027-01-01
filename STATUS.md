# Status of qbit-ui

Whoever changes the app updates this file in the same commit. The spec and mockups: `/srv/claude-staging/qbit-ui/`.

Updated 2027-01-01.

## Steps
1. Read only: the list, groups, columns, tabs, seeding rules, login. Done; Yahli tried it on 2027-01-01.
2. Actions, details, menu, add, delete. Not started.
3. HeBits seeder page. Not started.
4. Settings. Not started.
5. Light theme, keyboard, 500-torrent check, README. Not started.

## Decisions
- Step 1 sends only GET requests, apart from the login page. A unit test holds it to that; step 2 has to change that test on purpose.
- Passkeys stop at `store.js`: it keeps the tracker's host and drops the URL and the magnet link.
- Torrents with no rule count under neither "Owes time" nor "Done", since the page can't know.
- "Errors" needs every tracker's state, which the list doesn't have. One `torrents/info?filter=running&private=true&includeTrackers=true` every 5 minutes gives it.
- Times left round up. SpeedApp's 3 hours of margin are in the time left, but the text says the tracker's own rule ("Done, 48 hours passed").
- Every HeBits torrent that isn't from the seeder counts as a pack (Yahli, 2027-01-01: they all seed for weeks anyway). That replaces the spec's pack detection, automatic `hebits-pack` tagging, `hebits-single` and the "Mark as pack" menu item, so the page never writes anything by itself. Seeder torrents follow the script's tag.

## Found in 5.1.0 that the spec has differently
- A stopped torrent's `tracker` isn't empty: qBittorrent falls back to the first tracker in its list. The lookup for an empty one is there anyway.
- JS files are sent as `no-store`, only CSS is cached. The folder named after the build stays.
