# Project Editor module

The existing browser working copy remains authoritative for unsynced edits.
GitHub is authoritative for the acknowledged private revision. The module
owns its token, validation, Git operations and conflict resolution.

The shell receives protocol 1 status only. It can request Settings or an
update check. A session token is kept in memory and must be entered again
after a reload. No token is stored in backups or sent to the shell.

Three-way merge uses the acknowledged Git commit and verified hashes.
Independent field and ordering changes merge where unambiguous. Conflicts
are resolved per field or entity. Older hash-only baselines can resolve at
entity granularity until a new acknowledged commit is recorded. A first
connection without a common base requires an explicit backup and choice.
Invalid relationships and ambiguous ordering stop the write.

Run model.test.cjs, safety.test.cjs and smoke-test.cjs. The integration
browser test exercises synthetic sync, offline recovery, update and conflicts.
Keep five stable source recovery versions separately from user-data backups.

After changing the release marker, run `node build-bundle-hashes.cjs`.
The worker rejects mismatched or incomplete release assets.
