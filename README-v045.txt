PLAYLIST MANAGER v0.4.5 — Library migration
Based on v0.4.4 (December 15, 2026).

INSTALL
1. Back up your existing project.
2. Copy index.html, app.js, sw.js and library-import.js into your existing website repository, overwriting the first three files.
3. KEEP your existing manifest.json, icon-192.png, icon-512.png and any server/deployment files. They were not part of the source update archive.
4. Commit and deploy to your existing hosting service. Open the website online and refresh. If the installed PWA still shows v0.4.4, close all its windows, reopen online, and refresh again.
5. Confirm v0.4.5 appears in the top version label. Do not clear site data; your locally imported audio is stored in IndexedDB.

IMPORT
Open Import library data and choose a source:
- Spotify: Request Account data in the privacy settings. Extract the archive and select YourLibrary.json and optionally Playlist*.json. A Spotify track CSV also works.
- Apple Music: On Mac, File > Library > Export Library (XML), or Export Playlist as XML/text. XML and title/artist/album CSV/TSV are supported.
- YouTube Music: Request YouTube and YouTube Music data through Google Takeout. Extract the archive and select music library songs.csv. If importing playlist videos CSVs with only video IDs, choose the music library CSV together with them. IDs without matching information remain unmatched. English column names are currently supported.
- Generic tables: Title, Artist, Album (optional) headers. Select the relevant service.

Preview matches before applying. Matches require normalized title and artist. If multiple local files match, an exact album can resolve them; otherwise they are listed as unmatched. Artist - Title filenames with no embedded artist can match. These are metadata matches, not audio fingerprint verification.
By default the app fills missing metadata, restores marked likes and creates/imports named playlists. Select the options to replace existing metadata or like all matched entries. Reapplying an imported playlist merges its matched IDs rather than duplicating it. No audio is downloaded or added as a nonplayable song.
Choose Save preview to keep the sanitized current migration checklist locally (one most recent import), then reopen it after importing additional audio. Export unmatched CSV if you want an external checklist. Clear preview removes the saved checklist, but leaves already-applied metadata and playlists.
Artwork is not provided by these export formats. Your existing covers are preserved. Use Refresh missing covers to look up artwork separately; that existing feature sends song metadata to Apple after confirmation.

LIMITS
- Import of user-exported files only; no direct Spotify, Apple Music, or YouTube Music account connection, synchronization, or subscription playback.
- Up to 25 MB per file, 50 files per selection, and 30,000 entries per file or 30,000 unique entries combined.
- Supported export formats may change or vary by account locale. No streaming history or full account export files needed; choose only the music library/playlist files.
- Playlists reference existing local songs; unmatched entries stay in the checklist.
- Original database name/schema and audio buffers are unchanged. As before, browser local data can be lost if site data is cleared or the app changes domains.
- JavaScript syntax, parser tests, normalized song matching, ambiguity, CSV quoting, video ID resolution, metadata update, Apple XML structure and HTML references checked. End-to-end browser tests and live account export testing are still needed; sample data used for parser tests.
