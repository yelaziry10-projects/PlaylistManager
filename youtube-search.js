// Public YouTube lookup. The server holds the key and queries the official API.
// API matches remain in page memory; they are never written to the music database.
(function(root) {
    'use strict';
    const validId = id => /^[A-Za-z0-9_-]{11}$/.test(id || '');
    const normalize = value => String(value || '')
        .normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

    const nativeFetch = typeof root.fetch === 'function' ? root.fetch.bind(root) : null;
    let generation = 0;
    const matches = new Map();
    const ttl = 12 * 60 * 60 * 1000;

    function clearMatches() {
        generation++;
        matches.clear();
    }
    function endpoint() {
        const origin = root.PlaylistManagerYouTubeOrigin;
        if (!origin) throw Error('YouTube lookup is not configured yet. Save a direct share link instead.');
        const url = new URL(origin);
        if (url.protocol !== 'https:' || url.origin !== origin || url.username || url.password)
            throw Error('YouTube lookup has an invalid server configuration.');
        return url.origin + '/api/youtube/search';
    }
    function forgetMatch(songId) { matches.delete(songId); }
    function getMatch(songId) {
        const match = matches.get(songId);
        if (!match) return '';
        if (match.expires <= Date.now()) {
            matches.delete(songId);
            return '';
        }
        return match.id;
    }
    function rememberMatch(songId, id) {
        if (!validId(id) || songId == null) return false;
        matches.set(songId, {id, expires: Date.now() + ttl});
        return true;
    }
    function musicUrl(id) {
        return validId(id) ? 'https://music.youtube.com/watch?v=' + id : '';
    }

    // Decode common escaped snippet text without inserting it as HTML.
    function plain(value) {
        return String(value || '').slice(0, 600)
            .replace(/&(?:amp|quot|apos|lt|gt|#39);/g, entity => ({
                '&amp;':'&', '&quot;':'"', '&apos;':"'",
                '&lt;':'<', '&gt;':'>', '&#39;':"'"
            })[entity]);
    }

    function candidates(items) {
        const seen = new Set(), result = [];
        for (const item of Array.isArray(items) ? items : []) {
            const id = item?.id?.videoId;
            if (!validId(id) || seen.has(id) || !item?.snippet?.title) continue;
            seen.add(id);
            result.push({
                id,
                title: plain(item.snippet.title),
                channel: plain(item.snippet.channelTitle)
            });
        }
        return result;
    }

    // The official search API returns video metadata, not Apple-style catalog
    // album/artist fields. One exact title + artist Topic-channel name gives
    // a candidate; duplicates, different versions and other channels need review.
    // A channel name alone is NOT verification of an official recording.
    function uniqueTopicMatch(results, song) {
        const title = normalize(song.name);
        const artist = normalize(song.artist);
        if (!title || !artist || /^unknown(?: artist)?$/.test(artist)) return null;
        const exact = results.filter(result =>
            normalize(result.title) === title &&
            normalize(result.channel) === artist + ' - topic' &&
            validId(result.id));
        return exact.length === 1 ? exact[0] : null;
    }

    async function search(song, fetcher = nativeFetch) {
        const url = endpoint();
        const start = generation;
        const title = String(song.name || '').trim().slice(0,300);
        const artist = String(song.artist || '').trim().slice(0,300);
        if (!title) throw Error('Enter a song title first.');
        const controller = new AbortController();
        // A free Render web service might need time to wake up.
        const timeout = setTimeout(() => controller.abort(), 90000);
        try {
            const response = await fetcher(url, {
                method:'POST',
                headers:{'Content-Type':'application/json'},
                body:JSON.stringify({title,artist}),
                credentials:'omit',
                cache:'no-store',
                redirect:'error',
                signal:controller.signal
            });
            const data = await response.json().catch(()=>({}));
            if (generation !== start) throw Error('YouTube matches were cleared. Search again.');
            if (!response.ok) {
                if (response.status === 429) throw Error('YouTube search limit reached. Try later or save a direct link.');
                if (response.status === 503) throw Error('YouTube lookup is not ready. Try later or save a direct link.');
                throw Error('YouTube lookup unavailable. Try again or save a direct link.');
            }
            if (!Array.isArray(data.items)) throw Error('YouTube lookup returned an invalid response.');
            return candidates(data.items);
        } catch (error) {
            if (error?.name === 'AbortError') throw Error('YouTube search timed out. Try again.');
            if (error instanceof TypeError) throw Error('Could not reach the YouTube search service.');
            throw error;
        } finally {
            clearTimeout(timeout);
        }
    }

    root.YouTubeSearch = {clearMatches, rememberMatch, getMatch, forgetMatch,
        musicUrl, candidates, uniqueTopicMatch, search};
    if (typeof module !== 'undefined' && module.exports) module.exports = root.YouTubeSearch;
})(typeof globalThis !== 'undefined' ? globalThis : window);
