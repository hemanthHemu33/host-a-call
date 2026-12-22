# Preserved mobile UI source

These are exact source copies from before readiness batch 158. They preserve older
UI designs and prototype implementations while removing their unused entrypoints
from the mobile source tree. They are reference material, not application routes
or production implementations.

The [manifest](manifest.json) records the original paths and SHA-256 checksums for
all 40 preserved files, plus the resulting source hashes or retired-file markers.
The [source ZIP](prototype-sources.zip) contains the exact original files at those
paths. Every extracted entry was checked against its pre-cleanup checksum.

The shipped app still enters through `expo-router/entry` and `apps/mobile/src/app`.
The current route files, connected screens, assets and business rules are retained.
The legacy KYC screen and other files with actual test consumers remain in source.
No dead-code allowlist or entrypoint exemption was added to make Knip pass.

Files keep their original project paths and extensions inside the ZIP. For
example, the old Home source is `apps/mobile/src/samvad-app/home.tsx`. The archive
is outside the mobile source tree and is not included in the app bundle.

The call-record persistence helper that was imported through an old screen module
now lives in its existing adapter module. Both call-screen consumers still use
the same helper body and promise result; they no longer import the unused UI.
[manifest.json](manifest.json) records each original path, archive path, action
and SHA-256 digest. Mixed files are preserved in full before their unused exports
and private dependencies are removed; their connected implementations remain in
the mobile project.

The archive includes obsolete mock values, optional photo-upload views and older
authentication/call examples. Those are historical context. Use the current
connected modules and approved avatar, session, financial and safety workflows
when reusing a design. Restoring an old source copy is not a production rollback
procedure and does not establish compatibility with the current APIs.
