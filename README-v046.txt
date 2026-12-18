PLAYLIST MANAGER v0.4.6 — Connect Spotify (personal beta)
Based on v0.4.5; no database schema change. All previous music and file-import functions remain.

INSTALL
1. Back up your existing GitHub project.
2. Extract this archive and put these six website files in the root of your existing website repository:
   - index.html
   - app.js
   - sw.js
   - library-import.js
   - spotify-connect.js
   - spotify-privacy.html
   Replace the existing versions of the first four website files; the last two are new.
3. Keep manifest.json, icons, server files, and any other existing project files.
4. Commit, redeploy on Render, and open https://playlistmanager-web.onrender.com/ online.
   Refresh until the top version says v0.4.6. Don't clear site data — your local audio is stored in IndexedDB.
5. Test the direct connection in a regular Safari or Chrome browser tab first.

SPOTIFY DEVELOPER DASHBOARD
- Client ID: already configured in spotify-connect.js. The Client ID is public; no Client Secret is used or needed.
- Redirect URI: https://playlistmanager-web.onrender.com/
  The URL must match exactly, including the final slash. Select Web API in the dashboard.
- If the dashboard requests a privacy-policy URL, set:
  https://playlistmanager-web.onrender.com/spotify-privacy.html
- App owner needs Spotify Premium. Personal-tier API access is for the owner and a small set of approved testers.
  Add other permitted testers through Spotify Developer Dashboard > User Management.
  Public access for all Spotify users requires separate Spotify Business-tier approval.
- The browser requests only the user-library-read permission.

USING DIRECT IMPORT
1. Open the website in Safari or Chrome.
2. Tap Import library data > Spotify > Connect Spotify.
3. Approve the one-time read-only import. Spotify redirects back to the app.
4. Review matches, then Apply matched songs. Only existing local audio is playable.
5. If your audio lives in the separate installed iPhone web app, or Safari's library is empty,
   tap Export for another device to save PlaylistManager-Spotify-LikedSongs.json to Files.
   Open the installed app, choose Import library data > Spotify, and select that JSON.
   This route avoids waiting for Spotify's account data export.
6. Choose Save preview if you want to keep unmatched tracks locally. New audio can be matched
   by reopening the preview later.

WHAT IS AND IS NOT INCLUDED
- Direct Spotify Liked Songs authorization and migration, with title, artist, album, source ID,
  and local favorite matching. The access token is discarded after the one-time import.
- No Spotify album artwork, playback, download, cloud audio, or direct Spotify playlist import yet.
  The previous file-based playlist and Apple/YouTube data import features remain.
- Directly transferred metadata is attributed and linked back to Spotify. A remote official
  press-kit logo has an accessible text fallback if unavailable.
- Remove direct Spotify import data in the import dialog removes the local direct preview,
  reverts transferred fields that have not been manually changed, and removes likes added
  solely through direct import. Existing audio and separately imported local data remain.
- To revoke access with Spotify, visit https://www.spotify.com/account/apps/

TROUBLESHOOTING
- INVALID_CLIENT or redirect URI mismatch: verify Client ID and exact HTTPS redirect URI.
- 403: verify developer account Premium status and approved tester access.
- Sign-in session expired / different browser: start again in a normal Safari or Chrome tab,
  then use Export for another device if you need to move it into an installed PWA.
- No matching local audio: import audio first or save preview and revisit it later.
- If v0.4.5 is still visible, wait for the new deployment, close all app windows and refresh online.

VALIDATION
JavaScript syntax, mocked OAuth PKCE challenge/state, one-use callback, token request and scope,
two-page library response, sanitization, 403/denial handling, metadata matching/reversion,
export for another device, previous parsers and HTML script references tested locally.
Live Spotify authorization requires the owner's deployment and account and has not yet been tested.
The workspace's browser executable was unavailable for live visual testing.
