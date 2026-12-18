# Playlist Manager v0.5.4 — learn the code

This is a source-code walkthrough for Yousuf. The release ZIP contains the actual JavaScript, HTML/CSS, assets, and the service worker that you deploy. It is not a compiled executable. You can open those files and change them in VS Code.

## 1. Open the project

1. Extract the release ZIP into a folder on your PC, ideally next to your existing GitHub project.
2. Open that folder in Visual Studio Code.
3. For the older compact JavaScript/CSS sections, right-click the editor and select **Format Document** (Windows shortcut: Shift + Alt + F). This makes the code easier to read without intentionally changing its behavior.
4. There are no new npm packages to install for the website. Use a local HTTP server or your existing Render deployment when testing; opening index.html as a file does not provide the full PWA behavior.

Keep the original website's manifest, icons and deployment configuration. Do not clear the browser's site data: that is where your local music files are stored.

## 2. Which file does what?

| File | Role |
| --- | --- |
| index.html | The HTML structure, buttons, dialogs, player, CSS styling, and a small script for mobile navigation. |
| app.js | The main application: reading local files, saving to IndexedDB, rendering the song library, playback, artwork UI, the service menu, playlists and favorites. |
| library-import.js | Pure logic for parsing exports, comparing song metadata, matching songs, preserving source IDs, and building service links. |
| youtube-search.js | Optional YouTube API personal beta: request building, candidate matching and short-lived session links. |
| spotify-connect.js | Spotify's authorization flow (PKCE), one-time saved-library requests, and the Spotify export. |
| artwork-tools.js | Embedded artwork handling, matching artwork to releases, artwork history and restore/undo helpers. |
| sw.js | Service worker: caches app files for offline use and refreshes the cached app when a version changes. |
| spotify-privacy.html | Explains which metadata is accessed and where it is kept. |
| spotify-logo-white.png | Locally bundled Spotify logo used in the menu and import preview. |

Start with the two functions in sections 4 and 5. Then look at the database and playback code. You do not have to understand everything at once.

## 3. What happens when a user taps “Open in”?

```text
Library song row
     |
     v
serviceSongAction(song)       [app.js]
     |
     | button.onclick
     v
openServiceMenu(song)         [app.js]
     |
     v
paintServiceChoices(song)     [app.js]
     |
     v
serviceDestinations(song)     [library-import.js]
     |
     | returns three destination objects
     v
Creates three <a> elements in the dialog
     |
     | user clicks a link
     v
Phone/browser opens the external destination
```

The UI does not carry out all these steps by itself. JavaScript sets the button's click handler. Nothing opens until the user actually taps it.

## 4. Data: how a song is represented

An example of a simplified JavaScript song object:

```js
const song = {
  id: "local-001",                   // Your own local database ID
  name: "Example Song",
  artist: "Example Artist",
  album: "Example Album",
  buffer: audioBytes,               // Original local audio bytes
  spotifyTransfer: {
    id: "0123456789012345678901"       // Example Spotify track ID
  },
  appleMusicId: "123456789",           // Imported Apple catalog ID, if available
  youtubeMusicId: "abcdefghijk"        // Imported YouTube video ID, if available
};
```

These are illustrative values, not real links to those example songs. A JavaScript object is roughly comparable to a struct in C, except its properties can vary from record to record. A local database ID is not the same thing as Spotify's catalog ID.

`song.spotifyTransfer?.id` uses optional chaining. If the song has no Spotify transfer property, JavaScript returns undefined instead of crashing.

## 5. The actual fix (library-import.js)

Read the **SERVICE LINKS** section in library-import.js.

In v0.5.0 we used URLs like:

```text
https://music.apple.com/us/search?term=Example%20Song
https://music.youtube.com/search?q=Example%20Song
```

On your iPhone those search paths were opening the music apps' home screens. The likely reason is app/universal-link handling, rather than your local file or database. We cannot control what an installed third-party app does with a search URL.

Here is the actual new fallback function from v0.5.1:

```js
function webTrackSearch(service, song) {
 const site = service === 'Apple Music'
  ? 'site:music.apple.com'
  : 'site:music.youtube.com/watch';
 return 'https://www.google.com/search?q=' +
  encodeQuery([site, songSearchText(song)].filter(Boolean).join(' '));
}
```

Line by line:

- `service === 'Apple Music'` is a comparison, like the equality operator in C.
- `condition ? a : b` is the ternary operator. It selects which website to search.
- The array contains the site filter and the cleaned song title and artist.
- `.filter(Boolean)` removes empty values.
- `.join(' ')` combines the remaining pieces into one string.
- `encodeQuery(...)` escapes spaces and special characters, so a title containing an ampersand does not accidentally create a second URL parameter.
- The function returns a string; it does not make a network request.

The browser opens Google only if the user clicks this web-search link. We restrict the results to the chosen service, but a search result is not guaranteed (especially for unreleased or unavailable music).

The actual function that decides where each menu choice goes:

```js
function serviceDestinations(song) {
 if (!song) return [];
 const appleManual = manualServiceUrl(song, 'Apple Music');
 const youtubeManual = manualServiceUrl(song, 'YouTube Music');
 const appleImported = /^[0-9]{1,20}$/.test(song.appleMusicId || '')
  ? 'https://music.apple.com/us/song/' + song.appleMusicId : '';
 const youtubeImported = /^[A-Za-z0-9_-]{11}$/.test(song.youtubeMusicId || '')
  ? 'https://music.youtube.com/watch?v=' + song.youtubeMusicId : '';
 // Prefer the user's explicit link, then an imported ID, then a search.
 const apple = appleManual || appleImported;
 const youtube = youtubeManual || youtubeImported;
 return [
  {service: 'Spotify', ...spotifyDestination(song)},
  {service: 'Apple Music', url: apple || webTrackSearch('Apple Music', song),
   linked: !!apple, manual: !!appleManual, webSearch: !apple},
  {service: 'YouTube Music', url: youtube || webTrackSearch('YouTube Music', song),
   linked: !!youtube, manual: !!youtubeManual, webSearch: !youtube}
 ];
}
```

Notice the priority:

1. The share link you personally saved.
2. The catalog ID previously imported from that service.
3. A web search.

Spotify uses its own existing direct-track/search logic.

`a || b` returns the first truthy value; here we use it to choose the first available URL. `!!apple` converts a value into true or false. The returned array tells the UI whether to display Linked track, Saved direct link, or Find track via Google.

## 6. How the button opens the menu (app.js)

Here is the actual button-creation function:

```js
function serviceSongAction(song,compact=false){
 if(!song)return null;
 const button=document.createElement('button');button.type='button';button.className='openService';
 button.textContent=compact?'↗':'Open in ↗';
 button.setAttribute('aria-label','Open '+(song.name||'song')+' in a music service');
 button.setAttribute('aria-haspopup','dialog');
 button.onclick=()=>openServiceMenu(song);
 return button;
}
```

- `document.createElement('button')` creates an HTML element in memory.
- `.className` connects the element to CSS in index.html.
- `.textContent` sets what users see.
- `.onclick` stores a function that will run later. In C terms, think of it as assigning a callback function. The arrow function remembers the current song.
- The caller adds the button to the song row.

`paintServiceChoices(song)` then loops over the destination array, creates each anchor element, assigns its URL to `href` and inserts it into the dialog. It uses `textContent` for user song metadata rather than injecting HTML.

## 7. Saving a direct link

This is the relevant function in library-import.js:

```js
function setManualServiceLink(song, service, value) {
 const field = Object.prototype.hasOwnProperty.call(manualFields, service) ? manualFields[service] : '';
 if (!field) throw Error('Choose Apple Music or YouTube Music.');
 const next = {...song};
 if (!String(value || '').trim()) {
  delete next[field];
  return next;
 }
 const id = manualTrackId(service, value);
 if (!id) throw Error('Paste a valid share link to an individual track, not a homepage or playlist.');
 next[field] = id;
 return next;
}
```

The key idea is `const next = {...song}`: this creates a new object containing the original properties. We add or remove only the relevant manual ID. The original audio, custom cover and other properties stay the same.

`manualTrackId()` checks that a shared link uses HTTPS and belongs to the appropriate service. It extracts a numeric Apple Music catalog ID or an 11-character YouTube video ID. This validates the URL format, not whether the song is the correct recording. You choose the correct listing.

`saveManualServiceLink()` in app.js then uses `await save(next)` to write the updated object into IndexedDB and `await refresh()` to redraw the UI. It never uploads the local file. The manually saved ID is separate from the ID imported from a service, so removing the override does not remove your import.

## 8. Where your music is stored

Near the top of app.js, `indexedDB.open('playlistmanager', 1)` opens the same local database as previous versions. The `songs` object store uses the local song ID as its key.

- `save(song)` writes a record through a read/write transaction.
- `refresh()` reads all song records back and calls the rendering function.
- `load(song)` builds a Blob from the local audio and points the HTML audio element at a temporary object URL.
- Likes and playlists use a separate localStorage record, pm-collections.

This is why redeploying the website normally keeps your local music: the release changes the application files, not the browser database. Removing the app or clearing site data can delete your locally stored music.

## 9. Practice making a change yourself

Try a small reversible change in a copy of your GitHub repository:

1. Find `button.textContent = compact ? '↗' : 'Open in ↗'` in app.js (the actual file may use different spacing).
2. Change the non-compact label to `'Find song ↗'`.
3. Test the library, mini player, and Now Playing.
4. Revert it if you prefer the original.

Next, change a CSS property in index.html, such as the dialog's border radius. This teaches you the difference between behavior (JS), page structure (HTML) and appearance (CSS).

For a real release, also bump the visible version number, the script query suffixes, and CACHE in sw.js consistently, then deploy. Do not change or clear the IndexedDB database just to install an update.

## 10. New in v0.5.2: Automatic Apple Music matching

Your own four functions are now in app.js, near the existing lookup() function:
- findAppleMatches(results, song) loops through Apple catalog results and checks the title, artist, and album (if known).
- findAppleTrackId(results, song) accepts only a unique catalog ID.
- resolveAppleTrack(song) uses await lookup(cleaned) to obtain catalog candidates.
- autoLinkApple(song) copies the latest local song record and saves its Apple Music catalog ID.

The Apple Music-specific click handler inside paintServiceChoices() uses preventDefault() to stop the web-search link, confirms the lookup, then awaits the matching function. If it succeeds, refresh() re-reads the database and the dialog is repainted with the direct link. A second tap opens Apple Music. Existing imported and manually saved links are not replaced. If no unique candidate is available, the button reports that instead of guessing.

The v0.5.1 web-search design in earlier sections still applies to unlinked YouTube Music. Apple Music now uses automatic lookup on click.

## 11. What was tested and what was not

- All prior parser, Spotify authorization, matching and artwork regression tests passed.
- New tests verified web-search URLs (including spaces and punctuation), exact imported links, validated share links, the manual override's priority, and removal of an override.
- Simulated UI tests verified opening and closing the menu, saving links, and retaining the original audio and cover data.
- Real iPhone/third-party app navigation has not been confirmed. The workaround routes unmatched Apple and YouTube choices through a browser search rather than assuming the music apps accept search deep links.
- Apple Music URLs currently use the US storefront. If a track is unavailable in a region or not indexed, the user may need the share link of an available version.

The ZIP contains all the deployable source files from this version. Keep a backup or use Git commits before experimenting with them.


## 12. New in v0.5.4: public YouTube lookup

Architecture:
```
Browser (existing static site) -> POST {title, artist} -> Node server
    -> YouTube Data API v3 (key in server header) -> video candidates
    -> browser match / review -> direct music.youtube.com track link
```

youtube-config.js holds only the backend's public HTTPS origin, not a key.
youtube-search.js calls the backend using fetch() and JSON.stringify().
The backend in youtube-server/server.js accepts only POST requests from the
configured browser origin, checks the shape and size of the input, limits how
many lookups it makes, and asks Google's official search API. process.env
provides the API key to Node at runtime; this is not the same as a JavaScript
variable in your browser. The key never becomes part of an HTTP response.
The server accepts no arbitrary URLs or upstream API methods.

Think of the JSON body as a small struct in C++ containing two strings.
`JSON.stringify` serializes that object. `JSON.parse` reconstructs it.
An HTTP status tells the caller whether the operation succeeded (200),
the input was invalid (400), or the service is rate limited (429).

In app.js, findYoutubeTrack() obtains consent, sets busy, awaits search(),
then calls uniqueTopicMatch(). If the title and artist Topic channel uniquely
match, the ID goes into the temporary Map; otherwise the user reviews results.
Manually saved/imported links take priority. The app does not write API search
IDs into the song database. They expire after 12 hours or on page reload.
The official API searches music-category videos, not the independent YouTube
Music catalog, so a candidate is not proof of the exact recording.

The server's rate counters are process-local; 80 upstream calls in a rolling
24 hours, 10 per minute and 3 simultaneous calls. They reset on restart.
Origin rules stop arbitrary websites in conventional browsers, but are not
authentication. Anyone able to call this public API directly might consume its
quota. Google enforces the project's real quota across all instances.
For a larger app, choose durable quotas, abuse controls and an API quota review.

Exercise: find where the backend obtains the secret. Which three fields
does the server return for each video? Why is it safer to restrict the request
to one predetermined Google endpoint rather than accept a URL from the client?
