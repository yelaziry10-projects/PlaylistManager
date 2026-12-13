const $ = id => document.getElementById(id);
const a = $('audio');

let db;
let songs = [];
let current = null;
let url;
let shuffle = false;
let repeat = false;

const request = indexedDB.open('playlistmanager', 1);

request.onupgradeneeded = () => {
    if (!request.result.objectStoreNames.contains('songs')) {
        request.result.createObjectStore('songs', {
            keyPath: 'id'
        });
    }
};

request.onerror = () => {
    status('Storage error: ' + request.error.message);
};

request.onsuccess = () => {
    db = request.result;
    refresh();
};

function status(s) {
    $('status').textContent = s;
}

function refresh() {
    const r = db.transaction('songs')
        .objectStore('songs').getAll();

    r.onsuccess = () => {
        songs = r.result;
        render();
        status(`${songs.length} songs on this device`);
    };

    r.onerror = () => {
        status('Library error: ' + r.error.message);
    };
}

function render() {
    const list = $('list');
    list.replaceChildren();

    const search = $('search').value.toLowerCase();

    for (const s of songs.filter(s =>
        s.name.toLowerCase().includes(search))) {

        const row = document.createElement('div');
        row.className = 'song';

        const b = document.createElement('button');
        b.textContent = '♫  ' + s.name;
        b.onclick = () => load(s);

        const d = document.createElement('button');
        d.textContent = '×';
        d.setAttribute('aria-label', 'Remove ' + s.name);

        d.onclick = () => {
            if (!confirm('Remove this song?')) return;

            if (current === s.id) {
                a.pause();
                a.removeAttribute('src');
                a.load();
                current = null;
                $('now').textContent = 'Choose a song';

                if (url) URL.revokeObjectURL(url);
            }

            const t = db.transaction('songs', 'readwrite');
            t.objectStore('songs').delete(s.id);
            t.oncomplete = refresh;
            t.onerror = () => {
                status('Remove failed: ' + t.error.message);
            };
        };

        row.append(b, d);
        list.append(row);
    }
}

$('search').oninput = render;

$('import').onclick = () => {
    if (!db) {
        status('Database not ready');
        return;
    }

    $('files').click();
};

$('files').onchange = async () => {
    if (!db) {
        status('Database not ready');
        return;
    }

    const files = Array.from($('files').files);

    $('import').disabled = true;

    try {
        for (const f of files) {
            status('Reading ' + f.name);

            const buffer = await f.arrayBuffer();

            if (!buffer.byteLength) {
                throw new Error('The selected file is empty');
            }

            status('Saving ' + f.name);

            await new Promise((resolve, reject) => {
                const t = db.transaction(
                    'songs',
                    'readwrite'
                );

                t.oncomplete = resolve;

                t.onerror = () => {
                    reject(t.error || new Error(
                        'Database write failed'
                    ));
                };

                t.onabort = () => {
                    reject(t.error || new Error(
                        'Database transaction aborted'
                    ));
                };

                const id = crypto.randomUUID
                    ? crypto.randomUUID()
                    : Date.now() + '-' + Math.random();

                const r = t.objectStore('songs').put({
                    id: id,
                    name: f.name.replace(/\.[^.]+$/, ''),
                    buffer: buffer,
                    type: f.type || 'audio/mpeg'
                });

                r.onerror = () => {
                    reject(r.error);
                };
            });
        }

        refresh();

    } catch (e) {
        console.error(e);

        status(
            'Import error: ' +
            (e.name || 'Error') +
            ': ' +
            (e.message || String(e))
        );

    } finally {
        $('files').value = '';
        $('import').disabled = false;
    }
};

function load(s) {
    if (!s) return;

    try {
        a.pause();

        if (url) URL.revokeObjectURL(url);

        const blob = s.blob || new Blob(
            [s.buffer],
            {
                type: s.type || 'audio/mpeg'
            }
        );

        url = URL.createObjectURL(blob);
        current = s.id;

        a.src = url;
        $('now').textContent = s.name;

        if ('mediaSession' in navigator &&
            typeof MediaMetadata !== 'undefined') {

            navigator.mediaSession.metadata =
                new MediaMetadata({
                    title: s.name
                });
        }

        a.play().catch(() => {
            status('Tap play to start audio');
        });

    } catch (e) {
        status('Playback error: ' + e.message);
    }
}

function step(n) {
    if (!songs.length) return;

    let i = songs.findIndex(s => s.id === current);

    if (shuffle && songs.length > 1) {
        let j;

        do {
            j = Math.floor(Math.random() * songs.length);
        } while (j === i);

        i = j;

    } else {
        i = i < 0
            ? 0
            : (i + n + songs.length) % songs.length;
    }

    load(songs[i]);
}

$('play').onclick = () => {
    if (!current) {
        load(songs[0]);
        return;
    }

    if (a.paused) {
        a.play().catch(() => {
            status('Playback unavailable');
        });
    } else {
        a.pause();
    }
};

$('next').onclick = () => step(1);
$('prev').onclick = () => step(-1);

$('shuffle').onclick = () => {
    shuffle = !shuffle;
    $('shuffle').classList.toggle('active', shuffle);
};

$('repeat').onclick = () => {
    repeat = !repeat;
    $('repeat').classList.toggle('active', repeat);
    a.loop = repeat;
};

a.onended = () => step(1);

a.onplay = () => {
    $('play').textContent = 'Ⅱ';
};

a.onpause = () => {
    $('play').textContent = '▶';
};

a.onerror = () => {
    status('Audio playback failed');
};

const fmt = t => Number.isFinite(t)
    ? Math.floor(t / 60) + ':' +
      String(Math.floor(t % 60)).padStart(2, '0')
    : '0:00';

a.ontimeupdate = a.onloadedmetadata = () => {
    $('seek').value = a.duration
        ? 100 * a.currentTime / a.duration
        : 0;

    $('time').textContent =
        fmt(a.currentTime) + ' / ' + fmt(a.duration);
};

$('seek').oninput = () => {
    if (Number.isFinite(a.duration)) {
        a.currentTime =
            a.duration * $('seek').value / 100;
    }
};

if ('serviceWorker' in navigator) {
    navigator.serviceWorker
        .register('./sw.js')
        .catch(console.warn);
}

console.log('PlaylistManager Web v0.1.2');
