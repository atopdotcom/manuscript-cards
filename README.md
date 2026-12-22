# Manuscript Cards

A simple offline-capable writing workspace for poems, stories, and novels. Organize each manuscript in a folder, write on cards, reorder by dragging, choose card colors, and mark cards complete.

- Export the current manuscript as Word (.docx) or UTF-8 plain text (.txt).
- Backup and Restore preserve all folders, writing, descriptions, colors and completion states.
- Data is browser-local. It is not uploaded to GitHub or synced between devices. Keep regular backups.
- GitHub Pages: serve this repository from the root of the main branch.
- All runtime assets are local to the repository. No external libraries or backend.

Open index.html in a browser to run. HTTPS hosting enables offline caching after an initial online visit.

## Releases
Set the authoritative release identifier in `release.js` (YYYYMMDD-HHMM, Vancouver local time) for every deployment. The page displays this identifier, and the service worker uses it to name its complete offline cache. The app checks for a new service worker on startup, when returning to the foreground, after reconnecting, every five minutes while visible, or by selecting **Check for updates**. Updates download automatically and replace the previous offline app cache only after successful installation. The app reloads when it is safe (no open dialog, drag, restore, or unsuccessful manuscript save). Local manuscript data is never part of a release cache.

## Additive imports and card text
Use **Import folder** to add a JSON file with a single folder (`{ "version": 1, "folders": [{ "name": "...", "cards": [...] }] }`). Use **Import card** inside a destination folder to add one card (`{ "version": 1, "card": { "title": "...", "description": "...", "text": "...", "color": "White", "done": false } }`). Imports assign fresh IDs, preserve existing writing, and do not upload files. **Restore** remains a full replacement. Existing cards open with Text collapsed; select Text to show or hide it. A new card starts with Text expanded.
