# Manuscript Cards

A simple offline-capable writing workspace for poems, stories, and novels. Organize each manuscript in a folder, write on cards, reorder by dragging, choose card colors, and mark cards complete.

- Export the current manuscript as Word (.docx) or UTF-8 plain text (.txt).
- Backup and Restore preserve all folders, writing, descriptions, colors and completion states.
- Data is browser-local. It is not uploaded to GitHub or synced between devices. Keep regular backups.
- GitHub Pages: serve this repository from the root of the main branch.
- All runtime assets are local to the repository. No external libraries or backend.

Open index.html in a browser to run. HTTPS hosting enables offline caching after an initial online visit.

## Releases
Set the authoritative release identifier in `release.js` (YYYYMMDD-HHMM, Vancouver local time) for every deployment. The service worker downloads and verifies every asset of a new release while the current version remains available. The app checks automatically at startup, when it returns to the foreground or network, and every minute while visible. A red **! Update available** button remains visible when a release is downloaded and ready. Selecting it activates the waiting service worker and reloads the app when safe (no open dialog, drag, import/restore, or unsuccessful save). The red indicator disappears when the new release is running. When all app windows are closed, a waiting worker can also activate naturally; reopening then starts the new release. The first manual-update release performs a one-time automatic transition from the older auto-update mechanism. Local manuscript data is never part of the release cache.

## ID-aware imports and card text
Use **Import folder** with a single-folder JSON file and **Import card** with a single-card JSON file (including files with no ID). Both accept the format used by Backup. Every folder and card has a globally unique, stable ID. New imports preserve valid IDs; absent IDs are assigned once. When IDs match existing objects, **Update existing** updates the supplied title, description and text in place, preserves the local folder name, card order, colors and completion marks, and appends new cards. Cards previously moved to another folder are updated where they are. Nothing is removed. **Import as copy** creates fresh IDs for all copied objects. An ID shared by a folder and a card cannot be updated; duplicate IDs in an incoming folder file are rejected.
The earlier import implementation regenerated IDs. When an incoming folder has the same name and each card has one exact, unique local match on description and text, **Link and update** offers an explicit one-time repair to recover the file's original unused IDs. It keeps local card order, color, completion and any extra cards. **Restore** remains a separate full replacement; Backup preserves all IDs.
Existing cards open with Text collapsed; select Text to show or hide it. A new card starts with Text expanded.
