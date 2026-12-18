PLAYLIST MANAGER v0.5.1 — Music-service link repair
Based on v0.5.0. Existing audio records, playlists, saved previews and settings are retained.

INSTALL
1. Back up the existing GitHub project.
2. Extract and upload these eight website files to the existing website repository root:
   index.html, app.js, sw.js, library-import.js, spotify-connect.js,
   spotify-privacy.html, artwork-tools.js, spotify-logo-white.png.
   Keep existing icons, manifest and other deployment files.
3. Commit, deploy on Render, close/reopen the site while online, and confirm v0.5.1.
   Do not clear browser/app data; it contains your local audio.

MUSIC-SERVICE LINK REPAIR
In v0.5.0, the Apple Music and YouTube Music search URLs could open the iPhone
apps' home screens instead of showing a search. v0.5.1 uses Google web searches
limited to the selected service when an exact catalog ID is unavailable.
- Open in -> Spotify: linked track when available, otherwise regular Spotify search.
- Open in -> Apple Music: linked track when available, otherwise Google web search.
- Open in -> YouTube Music: linked track when available, otherwise Google web search.
The search may not find songs that are unavailable or not indexed. This deliberately
does not guess track IDs. Exact imported links and the US Apple storefront are retained.
For an exact link, copy a song's Share URL from Apple Music or YouTube Music, open
the local song's Open in menu, expand Save a direct track link, select the service,
paste, and tap Save link. The manual override is saved separately from import data.
Remove override restores the imported ID (if one exists) or the web search.
No external requests occur solely from opening the chooser. Only your search text
is sent to Google or Spotify if you click a search link. Audio is not uploaded.
The update retains existing audio, cover art, playlists and account/import settings.
See CODE-GUIDE.md for a walkthrough of the source and how to modify it yourself.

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
JavaScript syntax, prior import/artwork and matching tests, updated link URL tests,
and simulated menu, import and direct link editor tests all passed. Apple Music
and YouTube Music native app navigation has not been tested on an iPhone. The
browser-search workaround avoids relying on their in-app search URL handling.
