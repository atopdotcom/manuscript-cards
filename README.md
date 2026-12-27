# Card Editor

A simple offline-capable writing workspace for poems, stories, and novels. Organize each manuscript in a folder, write on cards, reorder by dragging, choose card colors, and mark cards complete.

- Export the current manuscript as Word (.docx) or UTF-8 plain text (.txt).
- Backup and Restore preserve all folders, writing, descriptions, colors and completion states.
- Data is initially browser-local. Private GitHub synchronization is available after explicit connection; keep regular backups.
- GitHub Pages: serve this repository from the root of the main branch.
- All runtime assets are local to the repository. No external libraries or backend.

Open index.html in a browser to run. HTTPS hosting enables offline caching after an initial online visit.

## Releases
Set the authoritative release identifier in `release.js` (YYYYMMDD-HHMM, Vancouver local time) for every deployment. The service worker downloads and verifies every asset of a new release while the current version remains available. The app checks automatically at startup, when it returns to the foreground or network, and every minute while visible. A red **! Update available** button remains visible when a release is downloaded and ready. Selecting it activates the waiting service worker and reloads the app when safe (no open dialog, drag, import/restore, or unsuccessful save). The red indicator disappears when the new release is running. When all app windows are closed, a waiting worker can also activate naturally; reopening then starts the new release. The first manual-update release performs a one-time automatic transition from the older auto-update mechanism. Local manuscript data is never part of the release cache.

## ID-aware imports and card text
Use **Import folder** with a single-folder JSON file and **Import card** with a single-card JSON file (including files with no ID). Both accept the format used by Backup. Every folder and card has a globally unique, stable ID. New imports preserve valid IDs; absent IDs are assigned once. When IDs match existing objects, **Update existing** updates the supplied title, description and text in place, preserves the local folder name, card order, colors and completion marks, and appends new cards. Cards previously moved to another folder are updated where they are. Nothing is removed. **Import as copy** creates fresh IDs for all copied objects. An ID shared by a folder and a card cannot be updated; duplicate IDs in an incoming folder file are rejected.
The earlier import implementation regenerated IDs. When an incoming folder has the same name and each card has one exact, unique local match on description and text, **Link and update** offers an explicit one-time repair to recover the file's original unused IDs. It keeps local card order, color, completion and any extra cards. **Restore** remains a separate full replacement; Backup preserves all IDs.
Existing cards open with Text collapsed; select Text to show or hide it. A new card starts with Text expanded.


## Card Editor stage 2
Card Editor uses a v2 working copy (the old v1 browser store remains untouched). Projects and Reminders are separate sections, with initially My Reminders. Rating and Closed are source fields; completion and reminder dates are derived. Recurrence uses the original time zone and clamps month ends. Dismiss leaves the card open and skips elapsed occurrences. All Active Reminders includes future and due entries. Each explicit Save writes locally and starts synchronization, and edits are also saved locally automatically.

Private GitHub data storage: dedicated private repository, initialized with README; Settings accepts a fine-grained GitHub token restricted to this repository (Contents read/write) for the current session. Do not share a token in chat or place it in source, browser storage or backups. Code verifies private visibility before syncing. The masked token field clears after successful verification and when Settings closes; an unsuccessful verification permits retry. The session token is never persisted. The data directory has an index and separate folder/card files keyed by ID. New Git commits update all changed files atomically with no force-push. The last acknowledged snapshot is retained locally for conflict detection; local changes are retried on reopening after authorization, reconnection and focus. Conflicts stop synchronization until user chooses a version. Back up before resolving. Local device folder mirroring is optional and depends on browser support; the ZIP export works as a fallback. A physical device file manager cannot be opened directly by a PWA.

System notifications require permission and are best effort while the app is open. ChatGPT reminder flag is stored but scheduled access requires explicit authorization to the private repository. No automation is silently enabled. The Launcher already recognizes the release.js marker and actual running version. See stage report for rollout and limitations.

Tests: node --test model.test.cjs. No personal data or secrets in source. GitHub backup branch pre-card-editor-20261227 retains the old code.

## Dashboard design candidate

The Card Editor keeps the Projects and Reminders tree visible while editing a card. The desktop editor uses Card and Completion on the left, Card Information and Reminder on the right, and stacks the panels on smaller screens. The card ID, dates, counts and next occurrence are derived from existing data. All Cards, Open and Completed are aggregate views only; no cards are copied. All Active Reminders counts every pending reminder, including future dates; its badge is red only when at least one is due. Closed cards and dismissed one-time reminders are excluded. Recurring reminders remain counted after dismissal if a future occurrence exists. Tags and Favorites remain outside the approved scope. Close keeps the automatically saved draft; it is not a discard action. Existing cards retain collapsed Text by default. Import, export, backup, rating, color and reordering remain available. No change to the data model or local storage key.

Run existing logic and mock DOM tests: `node --test model.test.cjs && node smoke-test.cjs`.
For a real browser regression, start a local static server (e.g. `python -m http.server 8777`), install Playwright with its Chromium browser in a test environment, and run `node dashboard.test.cjs && node sync-browser.test.cjs`. The synchronization test uses synthetic data and an intercepted GitHub REST API, verifying the native browser fetch, push/pull, token behavior, and timed reminder transitions. The test uses an isolated synthetic browser context, never the user's data. Real browser test and deploy are prerequisites for promoting this development candidate.
