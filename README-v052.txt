PLAYLIST MANAGER v0.5.2 — Automatic Apple Music matching
Based on v0.5.1. Existing audio records, playlists, saved previews and settings are retained.

INSTALL
1. Back up the existing GitHub project.
2. Extract and upload these eight website files to the existing website repository root:
   index.html, app.js, sw.js, library-import.js, spotify-connect.js,
   spotify-privacy.html, artwork-tools.js, spotify-logo-white.png.
   Keep existing icons, manifest and other deployment files.
3. Commit, deploy on Render, close/reopen the site while online, and confirm v0.5.2.
   Do not clear browser/app data; it contains your local audio.

AUTOMATIC APPLE MUSIC MATCHING
For an Apple Music track without an exact saved catalog ID, Open in now shows
Find track automatically. Tap it to confirm the Apple catalog lookup. It checks
title and artist ignoring capitalization, and exact album where known. A unique
catalog ID is saved on the local song. Tap Linked track to open Apple Music.
If multiple releases match, metadata is absent, or no unique match is returned,
the app refuses to guess. Save a direct track link remains available.
Spotify and YouTube Music links retain the v0.5.1 behavior. Unmatched YouTube Music
still uses Google search. Existing local audio, artwork, metadata, and playlists
are preserved. The Apple catalog lookup sends title, artist and album only
after explicit confirmation; it downloads no audio.
The visible version, script query versions, and service worker cache are all
updated together to ensure the new code is identifiable after deployment.

DEPLOYMENT CHECK
Upload all eight website files in one commit to the branch connected to Render.
In Render, select Manual Deploy -> Deploy latest commit if auto-deploy is off.
Rollbacks can disable automatic deployment. Ensure your latest GitHub commit
actually appears in the Render deploy history. The live site's top version label
and library status must both say v0.5.2. Close and reopen the iPhone app online.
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
JavaScript syntax, prior import and artwork tests, and simulated Apple matching,
explicit lookup, ambiguous-release rejection, direct link saving, and protection
of audio and artwork all passed. Actual Apple catalog navigation on an iPhone
must be checked after deployment. The package does not deploy itself.
