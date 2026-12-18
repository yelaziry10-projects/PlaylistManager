PLAYLIST MANAGER v0.4.8 — Spotify source links + correct artwork selection
Based on v0.4.7. Existing audio records, playlists, saved previews and settings are retained.

INSTALL
1. Back up the existing GitHub project.
2. Extract and upload these seven website files to the existing website repository root:
   index.html, app.js, sw.js, library-import.js, spotify-connect.js,
   spotify-privacy.html, artwork-tools.js.
   Keep existing icons, manifest and other deployment files.
3. Commit, deploy on Render, close/reopen the site while online, and confirm v0.4.8.
   Do not clear browser/app data; it contains your local audio.

FIX: MATCHED SONG WITH NO SPOTIFY LOGO
The old version only saved a Spotify source ID when title, artist or album changed.
Now applying a Spotify match saves the valid Spotify source ID even when the existing
metadata was already correct. This displays the Spotify source link in the library,
mini player and Now Playing. The original local audio and artwork are unchanged.
After updating, reopen the saved import preview (or reconnect), find My Only Vice,
and tap Apply matched songs again. No need to re-download the audio.
The logo has a text-link fallback when Spotify's public branding image cannot load.
The import confirmation now counts Spotify links added separately from metadata changes.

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
embedded-art extraction all passed. Live Spotify and Apple searches, rendering on
the iPhone, and the real user's cover images still require testing after deployment.
