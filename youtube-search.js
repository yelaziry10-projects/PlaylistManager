// Personal YouTube search beta.
// Uses the official YouTube Data API, not a private YouTube Music endpoint.
// Keep the user's restricted API key and API results in this page's memory.
(function(root) {
    'use strict';
    const validId = id => /^[A-Za-z0-9_-]{11}$/.test(id || '');
    const normalize = value => String(value || '')
        .normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

    const nativeFetch = typeof root.fetch === 'function' ? root.fetch.bind(root) : null;
    let apiKey = '';
    let generation = 0;
    const matches = new Map();
    const ttl = 12 * 60 * 60 * 1000;

    function setKey(value) {
        const key = String(value || '').trim();
        if (!/^AIza[A-Za-z0-9_-]{20,100}$/.test(key)) {
            throw Error('Enter a Google Cloud API key (starting with AIza).');
        }
        apiKey = key;
        generation++;
        matches.clear();
    }
    function hasKey() { return !!apiKey; }
    function clearKey() {
        apiKey = '';
        generation++;
        matches.clear();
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
        if (!hasKey() || !validId(id) || songId == null) return false;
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
        if (!apiKey) throw Error('Set up your restricted YouTube API key first.');
        const searchKey = apiKey;
        const start = generation;
        const artist = String(song.artist || '').trim();
        const query = [String(song.name || '').trim(), /^unknown(?: artist)?$/i.test(artist) ? '' : artist]
            .filter(Boolean).join(' ');
        if (!query) throw Error('Enter a song title first.');
        const url = new URL('https://www.googleapis.com/youtube/v3/search');
        url.search = new URLSearchParams({
            part: 'snippet', type: 'video', videoCategoryId: '10',
            q: query, maxResults: '25',
            fields: 'items(id(videoId),snippet(title,channelTitle))'
        }).toString();

        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetcher(url.href, {
                method: 'GET',
                headers: {'x-goog-api-key': searchKey},
                credentials: 'omit',
                cache: 'no-store',
                referrerPolicy: 'strict-origin-when-cross-origin',
                signal: controller.signal
            });
            const data = await response.json().catch(() => ({}));
            // A cleared/replaced key cancels the usefulness of a pending result.
            if (generation !== start) throw Error('YouTube setup changed. Search again.');
            if (!response.ok) {
                const reason = data?.error?.errors?.[0]?.reason;
                if (response.status === 429 || ['quotaExceeded','dailyLimitExceeded','rateLimitExceeded'].includes(reason))
                    throw Error('YouTube API daily quota or rate limit reached. Try again later.');
                if (response.status === 400 || response.status === 403)
                    throw Error('YouTube API key rejected. Check API enablement and website restrictions in Google Cloud.');
                throw Error('YouTube search is unavailable. Try again.');
            }
            return candidates(data.items);
        } catch (error) {
            if (error?.name === 'AbortError') throw Error('YouTube search timed out. Try again.');
            if (error instanceof TypeError) throw Error('Network error. Check your connection and key restrictions.');
            throw error;
        } finally {
            clearTimeout(timeout);
        }
    }

    root.YouTubeSearch = {setKey, hasKey, clearKey, rememberMatch, getMatch, forgetMatch,
        musicUrl, candidates, uniqueTopicMatch, search};
    if (typeof module !== 'undefined' && module.exports) module.exports = root.YouTubeSearch;
})(typeof globalThis !== 'undefined' ? globalThis : window);
