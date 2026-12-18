PLAYLIST MANAGER v0.5.0 — One music-service menu
Based on v0.4.9. Existing audio records, playlists, saved previews and settings are retained.

INSTALL
1. Back up the existing GitHub project.
2. Extract and upload these eight website files to the existing website repository root:
   index.html, app.js, sw.js, library-import.js, spotify-connect.js,
   spotify-privacy.html, artwork-tools.js, spotify-logo-white.png.
   Keep existing icons, manifest and other deployment files.
3. Commit, deploy on Render, close/reopen the site while online, and confirm v0.5.0.
   Do not clear browser/app data; it contains your local audio.

NEW: ONE MENU FOR SPOTIFY, APPLE MUSIC AND YOUTUBE MUSIC
Every local song has one Open in button in the library, playlists, Liked Songs
and Now Playing, plus a compact arrow button in the mini player.
Tap it to choose Spotify, Apple Music or YouTube Music.
- Linked track: opens an exact previously applied source identifier.
- Search by title and artist: opens the chosen service's catalog search.
  It does not guarantee the song exists there.
Existing Spotify imports retain their exact track links. New applied YouTube Music
imports save valid video IDs, and Apple Music imports with actual catalog song URLs
save their catalog IDs. Apple XML local Track IDs are not catalog IDs. Most Apple
exports therefore use search. Apple Music links use the US storefront.
The existing Spotify logo is bundled locally and appears in the chooser.
No sign-in, re-import, or database migration is required to use search links.
No automatic external search or upload is performed just by opening the menu.
Existing local audio, cover art, likes, and playlists are unchanged by the update.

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
JavaScript syntax, prior import and artwork tests, validated destination tests,
and simulated menu and import UI tests all passed. Browser/phone rendering tests
could not run because Chromium is not installed in the test environment.
Live external service navigation and iPhone behavior require post-deployment testing.
