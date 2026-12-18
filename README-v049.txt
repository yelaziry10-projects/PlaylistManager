PLAYLIST MANAGER v0.4.9 — Spotify logo on every song
Based on v0.4.8. Existing audio records, playlists, saved previews and settings are retained.

INSTALL
1. Back up the existing GitHub project.
2. Extract and upload these eight website files to the existing website repository root:
   index.html, app.js, sw.js, library-import.js, spotify-connect.js,
   spotify-privacy.html, artwork-tools.js, spotify-logo-white.png.
   Keep existing icons, manifest and other deployment files.
3. Commit, deploy on Render, close/reopen the site while online, and confirm v0.4.9.
   Do not clear browser/app data; it contains your local audio.

NEW: SPOTIFY LOGO ON EVERY SONG
All local songs now display the Spotify logo in the library, playlists, Liked Songs,
mini player, and Now Playing. No re-import, sign-in, or database migration is needed.
- Linked: opens the exact track ID saved by Spotify import.
- Search: opens Spotify search using the song title and artist. It does not imply
  a confirmed Spotify match; songs unavailable on Spotify may have no result.
The official white logo is locally bundled and cached for offline display after
installation (source: Spotify's public press kit, official logo asset).
Tapping a link opens Spotify; no automatic Spotify searches or downloads occur.
This change does not write to your existing songs, covers, likes, or playlists.
The source-link fix and all artwork protections introduced in v0.4.8 are retained.

FIX: WRONG OR ALTERNATE RELEASE ARTWORK
The previous automatic lookup searched without the album first. The new automatic
repair requires an exact normalized track and artist, and the exact album when known.
If multiple different releases or images remain, it leaves the song for manual review.
Existing valid covers and locked covers are never automatically replaced.
The update does not automatically revert already incorrect covers from old releases;
the previous image may not be recoverable if it was overwritten before v0.4.8.

REPAIR AN INDIVIDUAL COVER
Open the song's three-dot menu:
- Choose album cover: opens a visual Apple Music search result picker with album names.
  Adjust the search (for example, use VULTURES 1 or the intended artist and album).
  Select the precise cover. Manual selections are locked against automatic repair.
- Restore original embedded cover: uses artwork stored inside your local MP3/M4A if present
  and readable. It does not modify the audio file. If no embedded cover exists, use the picker
  or upload a custom cover.
- Undo last cover change: restores the prior artwork state for changes made in v0.4.8 onward.
- Lock current cover: prevents automatic refresh from changing a selected cover.
- Upload custom cover: selects and locks an image from your device.
Editing song metadata no longer automatically changes artwork.

Spotify direct sign-in, manual matching, metadata import, favorites, and file imports
for Spotify / Apple Music / YouTube Music remain available. No streaming audio or
Spotify artwork is downloaded. Apple Music artwork lookup is separate and consent-based.
The same Spotify Client ID and HTTPS redirect URI remain configured.

TESTING
JavaScript syntax; prior parser, OAuth and manual-matching tests; simulated import UI;
already-matched My Only Vice source link without audio or artwork changes; strict
release artwork ranking, ambiguous matches, cover history/undo, and synthetic M4A
embedded-art extraction all passed. v0.4.9 additionally tests linked and unlinked
songs, URL encoding, label accuracy, and simulated rendering of the Spotify logo.
Live Spotify and Apple searches, rendering on the iPhone, and the real user's cover
images still require testing after deployment.
