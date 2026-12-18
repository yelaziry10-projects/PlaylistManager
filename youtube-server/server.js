'use strict';
// No dependencies. The API key exists only in this service's environment.
const http = require('node:http');
const DEFAULT_ORIGIN = 'https://playlistmanager-web.onrender.com';
const SEARCH_PATH = '/api/youtube/search';
const UPSTREAM = 'https://www.googleapis.com/youtube/v3/search';
const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

function createServer({
    key = process.env.YOUTUBE_API_KEY || '',
    origin = process.env.PLAYLIST_MANAGER_ORIGIN || DEFAULT_ORIGIN,
    fetcher = globalThis.fetch,
    now = Date.now,
    dailyLimit = 80,
    minuteLimit = 10,
    maxConcurrent = 3
} = {}) {
    // Limits are global for one running process, not a user identity system.
    // Google's project-level quota remains the hard cap across restarts.
    const attempts = [];
    let inFlight = 0;
    const configured = /^AIza[A-Za-z0-9_-]{20,100}$/.test(key);
    if (new URL(origin).origin !== origin || !origin.startsWith('https://')) {
        throw Error('PLAYLIST_MANAGER_ORIGIN must be an HTTPS origin without a trailing slash.');
    }

    function json(res, code, body) {
        res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify(body));
    }
    function reject(res, code, message) {
        json(res, code, {error:message});
    }

    return http.createServer(async (req, res) => {
        // Never log a request body, song name, or upstream key.
        res.setHeader('Cache-Control','no-store');
        res.setHeader('X-Content-Type-Options','nosniff');
        res.setHeader('Vary','Origin');
        const allowed = req.headers.origin === origin;
        if (allowed) res.setHeader('Access-Control-Allow-Origin',origin);
        if (req.url === '/health' && req.method === 'GET') {
            return json(res, configured ? 200 : 503, {service:'Playlist Manager YouTube API',version:'0.5.4',ready:configured});
        }
        if (req.url !== SEARCH_PATH) return reject(res,404,'Not found.');
        // Origin checks block unrelated websites in ordinary browsers, but are
        // not authentication: command-line clients can forge this header.
        if (!allowed) return reject(res,403,'This site is not authorized to use the search service.');
        if (req.method === 'OPTIONS') {
            res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
            res.setHeader('Access-Control-Allow-Headers','Content-Type');
            res.setHeader('Access-Control-Max-Age','600');
            res.writeHead(204);return res.end();
        }
        if (req.method !== 'POST') return reject(res,405,'Use POST.');
        if (!configured) return reject(res,503,'YouTube lookup is not configured yet. Save a direct share link instead.');
        if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
            return reject(res,415,'Expected JSON.');
        }

        // Limit input before JSON parsing, and accept only title/artist strings.
        if (Number(req.headers['content-length']) > 4096) {
            return reject(res,413,'Search request is too large.');
        }
        const chunks = [];
        let length = 0, input;
        try {
            for await (const chunk of req) {
                length += chunk.length;
                if (length > 4096) return reject(res,413,'Search request is too large.');
                chunks.push(chunk);
            }
            input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        } catch { return reject(res,400,'Invalid JSON.'); }
        if (!input || typeof input.title !== 'string' || typeof input.artist !== 'string' ||
            input.title.length > 300 || input.artist.length > 300 ||
            !input.title.trim() || Object.keys(input).some(k => !['title','artist'].includes(k))) {
            return reject(res,400,'Enter a valid title and artist.');
        }

        const time = now();
        while (attempts.length && attempts[0] <= time - DAY) attempts.shift();
        if (attempts.length >= dailyLimit) return reject(res,429,'Daily YouTube search limit reached. Try later or save a direct link.');
        const recent = attempts.filter(t => t > time - MINUTE).length;
        if (recent >= minuteLimit || inFlight >= maxConcurrent) {
            res.setHeader('Retry-After','60');
            return reject(res,429,'YouTube search is busy. Try again in a minute.');
        }
        attempts.push(time);inFlight++;

        try {
            const url = new URL(UPSTREAM);
            const artist = input.artist.trim();
            url.search = new URLSearchParams({
                part:'snippet',type:'video',videoCategoryId:'10',
                q:[input.title.trim(),/^unknown(?: artist)?$/i.test(artist)?'':artist].filter(Boolean).join(' '),
                maxResults:'25',fields:'items(id(videoId),snippet(title,channelTitle))'
            }).toString();
            // Only this fixed Google API endpoint receives the secret key.
            const upstream = await fetcher(url.href,{
                method:'GET',headers:{'x-goog-api-key':key},
                redirect:'error',signal:AbortSignal.timeout(12000)
            });
            const data = await upstream.json().catch(()=>({}));
            if (!upstream.ok) {
                const reason = data?.error?.errors?.[0]?.reason;
                if (upstream.status === 429 || ['quotaExceeded','dailyLimitExceeded','rateLimitExceeded','userRateLimitExceeded'].includes(reason)) {
                    return reject(res,429,'YouTube API quota reached. Try later or save a direct link.');
                }
                // Never return raw Google errors, response headers, or credentials.
                if ([400,401,403].includes(upstream.status)) {
                    return reject(res,503,'YouTube lookup configuration needs attention. Save a direct link instead.');
                }
                return reject(res,502,'YouTube lookup is temporarily unavailable.');
            }
            const seen = new Set(), items = [];
            for (const item of Array.isArray(data.items) ? data.items.slice(0,25) : []) {
                const id = item?.id?.videoId;
                if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(id) ||
                    seen.has(id) || typeof item?.snippet?.title !== 'string' || !item.snippet.title.trim()) continue;
                seen.add(id);
                items.push({id:{videoId:id},snippet:{
                    title:item.snippet.title.slice(0,600),
                    channelTitle:String(item.snippet.channelTitle || '').slice(0,600)
                }});
            }
            // Results are not stored by this backend or put into a server cache.
            return json(res,200,{items});
        } catch {
            return reject(res,502,'YouTube lookup timed out or could not connect.');
        } finally { inFlight--; }
    });
}
if (require.main === module) {
    const server = createServer();
    server.requestTimeout = 15000;
    server.headersTimeout = 10000;
    const port = Number(process.env.PORT || 10000);
    server.listen(port,'0.0.0.0',()=>console.log('Playlist Manager search relay listening on port '+port));
}
module.exports = {createServer};
