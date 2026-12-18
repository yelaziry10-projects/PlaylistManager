PLAYLIST MANAGER v0.5.4 — public YouTube Music lookup
==================================================

The user no longer needs an API key. A separate Node service on Render
holds the owner's Google API key. Preserve the existing Render Static Site
(and its exact URL) to preserve the iPhone's browser-based music library.

SETUP: FIRST UPLOAD THE BACKEND
1. Back up your GitHub repo. Keep the existing website and all its icons,
   manifest, and existing deployments. Do not clear browser storage.
2. Add the folder youtube-server/ to your current GitHub repo, preserving its
   folder name. It contains package.json, server.js, .gitignore and server.test.js.
   Alternatively, put those files in a separate repo (then leave Root Directory blank).
   Commit these backend files. Do not upload the key or a .env file.
3. In https://dashboard.render.com/ choose New -> Web Service.
   Connect the repo and branch holding the backend directory.
   Name: playlistmanager-youtube-api (or another available name).
   Root Directory: youtube-server (if using the existing repo).
   Language: Node
   Build Command: npm install
   Start Command: npm start
   Instance Type: Free (for testing, if available).
   Optional health check path: /health
   Keep the existing Static Site separate and unchanged.

SETUP: SERVER API KEY
4. Open the new web service. In Connect -> Outbound, copy its IP ranges.
   In https://console.cloud.google.com/apis/credentials, create a NEW key
   in the existing Google project. Restrict its APIs to YouTube Data API v3.
   For Application restrictions, select IP addresses and add all the Render
   outbound IP ranges. Google accepts CIDR ranges. These public Render ranges
   may be shared with other services in the same region; the key must stay private.
   Do NOT use the old browser-restricted key for the server.
   If outbound addresses are unavailable, stop and verify the service's settings
   rather than commit an unrestricted key.
5. In the NEW Web Service -> Environment, add:
   Key: YOUTUBE_API_KEY
   Value: your actual NEW server-restricted key
   Save and deploy. The existing website's origin is already allowed by default:
   https://playlistmanager-web.onrender.com
   If your actual website URL differs, set PLAYLIST_MANAGER_ORIGIN to that
   exact HTTPS origin without a trailing slash.
6. Open the new Web Service URL with /health appended. It should return:
   {"service":"Playlist Manager YouTube API","version":"0.5.4","ready":true}
   This checks that the key is present and shaped correctly, not that Google
   has accepted its IP restrictions. Wait a few minutes after changing restrictions.

SETUP: CONNECT THE EXISTING STATIC SITE
7. Extract the v0.5.4 archive and open youtube-config.js. Replace the empty string
   with the actual HTTPS origin of the NEW Render Web Service, without a
   trailing slash, e.g. 'https://your-service-name.onrender.com'.
   This is the publicly visible URL, NOT the API key. Do not guess the address.
8. Upload the ten updated website files to the existing website repository root:
   index.html, app.js, sw.js, library-import.js, spotify-connect.js,
   spotify-privacy.html, artwork-tools.js, spotify-logo-white.png,
   youtube-search.js, youtube-config.js.
   Keep every existing icon/manifest. Do not replace the website with the
   backend service, and do not change the website's URL.
9. Commit and deploy the existing Static Site. Render Manual Deploy -> Deploy
   latest commit if auto-deploy was turned off by a previous rollback.
   Verify the latest commit in the Render deploy history. Open the static site
   online and confirm v0.5.4. Never clear site data to update the app.
10. Open a local song -> Open in -> YouTube Music -> confirm lookup. Tap the
    resulting direct track link, or review ambiguous results. The first call
    on a sleeping free server can take about a minute and may need a retry.
    Test several songs before announcing the update. Once the new flow works,
    you may revoke the old browser-restricted key if no longer used.

LIMITS AND PRIVACY
Google's default project quota is 100 search.list calls per day (check your
actual Google Cloud quota). The server protects it with 80 upstream requests
per rolling 24 hours, 10 per minute and 3 concurrent requests per running
instance. These limits reset during a restart. This is a small public beta,
not strong abuse prevention. The Google project quota is the hard limit.
The browser origin check and CORS are not authentication for non-browser clients.
The backend stores no credentials or song information in files, logs no search
bodies, and sends only title and artist to Google after consent. Render may
keep standard network/request logs. Results exist only in temporary page memory,
expire after 12 hours, and are clearable. Manual share links and imported
identifiers remain on the device. No streaming audio is downloaded.
The official YouTube Data API searches music-category YouTube videos, not the
complete YouTube Music catalog; some matches may require review or not play
there. Actual native app handoff depends on the device.

Existing Spotify (including limited direct-connect approved testers), Apple
Music catalog matching, local files, covers, metadata, favorites and playlists
remain unchanged. Keep local data intact by retaining the existing website URL.

TESTS
Run npm test inside youtube-server/ for mocked upstream integration tests.
The beta was tested locally with simulated requests and chooser interactions.
The actual Render deployment, new server key and iPhone native handoff are not
verified until you complete the steps above.

REFERENCES
https://render.com/docs/web-services
https://render.com/docs/configure-environment-variables
https://render.com/docs/outbound-ip-addresses
https://docs.cloud.google.com/docs/authentication/api-keys#api_key_restrictions
https://developers.google.com/youtube/data/getting-started
