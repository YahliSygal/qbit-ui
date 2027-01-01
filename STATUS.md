# Status of qbit-ui

Whoever changes the app updates this file in the same commit. The spec and mockups: `/srv/claude-staging/qbit-ui/`.

Updated 2027-01-01.

## Steps
1. Read only: the list, groups, columns, tabs, seeding rules, login. Done; Yahli tried it on 2027-01-01.
2. Actions, details, menu, add, delete. Done.
3. HeBits seeder page. Done.
4. Settings. Done.
5. Light theme, keyboard, 500-torrent check, README. Done.

## Decisions
- Everything that changes something is a `post()` in `src/js/api.js`. A unit test holds the exact list, so a new one is added on purpose. Nothing is sent without a click.
- Only torrents on the page can be selected: a filter or tab drops the hidden ones, so an action never touches something out of sight.
- Stopped seeder torrents are started with force start on, because 5.1.0 forgets it when a torrent stops and the seeder relies on it.
- Beyond the spec: force start can't be turned off for seeder torrents, the plain `hebits` tag is off limits on every torrent, and `hebits-seed` can't be picked as a category.
- HeBits torrents outside the seeder show two hit and run deadlines (7 days, 20 for a pack), since "pack" is only assumed there.
- The menu closes on the mouse wheel, not on `scroll` events, which also fire when the list shifts by itself.
- Copying uses the old `execCommand`: the page is plain http, where the modern clipboard is blocked.
- Passkeys stop at `store.js`: it keeps the tracker's host and drops the URL and the magnet link.
- Torrents with no rule count under neither "Owes time" nor "Done", since the page can't know.
- "Errors" needs every tracker's state, which the list doesn't have. One `torrents/info?filter=running&private=true&includeTrackers=true` every 5 minutes gives it.
- A tracker that's only an IP address counts as Public, even if the torrent is marked private (Yahli, 2027-01-01). So "Pause everything except HeBits" pauses those too.
- Stalled torrents say "Stalled" in the Up column when seeding, in Down when downloading.
- The seeder page's tables show 4 rows until "Show all". 
- Every colour is a `light-dark()` pair at the top of `app.css`; a test checks the contrast of both and that no other colours creep in. `js/theme.js` is a classic script so the theme is set before the first drawing.
- Settings are drafts until "Save changes". Only changed keys are sent, plus the partner of a pair: 5.1.0 ignores a schedule's hour without its minutes, and a ratio or time limit without its on/off (`PAIRS` in `settings.js`). After saving, the settings are read back and the page names the ones qBittorrent didn't take.
- Editing a category sends its own download folder along, because `editCategory` drops it otherwise.
- Asking first goes beyond the spec's list: everything in `RISK` in `settings.js` can lock him out.
- "Hours for packs" can only be changed for HeBits, since nothing else has packs. "Tag packs automatically" is gone with the pack detection.
- Trackers added in Settings are `custom:<host>` in the rules, with no hit and run deadline.
- Times left round up. SpeedApp's 3 hours of margin are in the time left, but the text says the tracker's own rule ("Done, 48 hours passed").
- Every HeBits torrent that isn't from the seeder counts as a pack (Yahli, 2027-01-01: they all seed for weeks anyway). That replaces the spec's pack detection, automatic `hebits-pack` tagging, `hebits-single` and the "Mark as pack" menu item, so the page never writes anything by itself. Seeder torrents follow the script's tag.

## Found in 5.1.0 that the spec has differently
- A stopped torrent's `tracker` isn't empty: qBittorrent falls back to the first tracker in its list. The lookup for an empty one is there anyway.
- JS files are sent as `no-store`, only CSS is cached. The folder named after the build stays.

## Open
- Deleting a torrent with its files does not warn when another torrent uses the same files (cross-seeding). Offered to Yahli on 2027-01-01, who did not want it.
