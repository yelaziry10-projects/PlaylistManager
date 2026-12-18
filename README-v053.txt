PLAYLIST MANAGER v0.5.3 — YouTube Music personal beta
Based on v0.5.2. Existing audio records, playlists, saved previews and settings are retained.

INSTALL
1. Back up the existing GitHub project.
2. Extract and upload these nine website files to the existing website repository root:
   index.html, app.js, sw.js, library-import.js, spotify-connect.js,
   spotify-privacy.html, artwork-tools.js, spotify-logo-white.png, youtube-search.js.
   Keep existing icons, manifest and other deployment files.
3. Commit, deploy on Render, close/reopen the site while online, and confirm v0.5.3.
   Do not clear browser/app data; it contains your local audio.

YOUTUBE MUSIC — PERSONAL BETA
1. Visit https://console.cloud.google.com/ and create/select a personal project.
2. Under APIs & Services -> Library, enable YouTube Data API v3.
3. Under APIs & Services -> Credentials, create an API key.
4. Edit the key: Application restrictions -> Websites, add
   https://playlistmanager-web.onrender.com/* (or your actual deployment origin).
   API restrictions -> Restrict key -> YouTube Data API v3. Save restrictions.
   Never paste the API key into source code, GitHub, chat or screenshots.
5. After v0.5.3 is deployed, open a song's Open in menu, tap YouTube Music,
   enter the restricted key in YouTube Music personal beta, and tap Use key.
6. Tap YouTube Music again and confirm the title/artist search. An exact, unique
   title/artist Topic-channel candidate is suggested automatically. If multiple
   or uncertain matches are returned, review them and choose the correct result.
7. Tap the resulting direct link to open YouTube Music.

The official YouTube Data API searches YouTube videos in the Music category,
not a separate YouTube Music catalog. A Topic channel name is a matching signal,
not proof of the recording or album. Some tracks are not available in YouTube
Music. Manually pasted/imported source identifiers take priority and continue
to open directly. Nothing automatically downloads audio.
The restricted key is held only in page memory, sent to Google in an API header,
not in a URL or source code. Search results and selected API IDs are session-only;
the cached ID expires after 12 hours. Clear key and matches deletes the temporary
data. Closing/reloading the website requires re-entering the key. Imported and
manually pasted links remain independently stored. The app never saves a YouTube
API search ID permanently; use the actual share link manually if desired.
Google's default quota is limited. Search only on demand for personal testing.
No real Google credential is included in this package.

AUTOMATIC APPLE MUSIC MATCHING
For an Apple Music track without an exact saved catalog ID, Open in now shows
Find track automatically. Tap it to confirm the Apple catalog lookup. It checks
title and artist ignoring capitalization, and exact album where known. A unique
catalog ID is saved on the local song. Tap Linked track to open Apple Music.
If multiple releases match, metadata is absent, or no unique match is returned,
the app refuses to guess. Save a direct track link remains available.
Spotify and Apple Music retain the v0.5.2 behavior. The optional YouTube beta above adds lookup to unlinked YouTube Music choices. Existing local audio, artwork, metadata, and playlists
are preserved. The Apple catalog lookup sends title, artist and album only
after explicit confirmation; it downloads no audio.
The visible version, script query versions, and service worker cache are all
updated together to ensure the new code is identifiable after deployment.

DEPLOYMENT CHECK
Upload all nine website files in one commit to the branch connected to Render.
In Render, select Manual Deploy -> Deploy latest commit if auto-deploy is off.
Rollbacks can disable automatic deployment. Ensure your latest GitHub commit
actually appears in the Render deploy history. The live site's top version label
and library status must both say v0.5.3. Close and reopen the iPhone app online.
If no deploy event appears, check Render's connected branch and deployment settings.
Do not clear browser/site data to refresh the code.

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
JavaScript syntax, matching and import regressions, simulated Apple matching,
YouTube API request construction (mocked), quota/error handling, temporary key
and IDs, ambiguous candidate review, and a simulated real chooser all passed.
No live YouTube API request has been made because no restricted key was supplied.
Actual iPhone deep-link handoff and Google API key acceptance require user testing.
