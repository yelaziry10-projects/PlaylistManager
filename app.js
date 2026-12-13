const $=id=>document.getElementById(id), a=$('audio');
let db,songs=[],current=null,url,shuffle=false,repeat=false,busy=false;
const status=s=>$('status').textContent=s;
const err=e=>`${e?.name||'Error'}: ${e?.message||e}`;
const req=indexedDB.open('playlistmanager',1);
req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('songs'))req.result.createObjectStore('songs',{keyPath:'id'})};
req.onerror=()=>status(err(req.error));
req.onsuccess=async()=>{db=req.result;try{await refresh();await upgrade()}catch(e){status(err(e))}};
function store(action){return new Promise((resolve,reject)=>{const t=db.transaction('songs','readwrite');t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error||new Error('Write failed'));action(t.objectStore('songs'))})}
const save=s=>store(o=>o.put(s));
function refresh(){return new Promise((resolve,reject)=>{const r=db.transaction('songs').objectStore('songs').getAll();r.onerror=()=>reject(r.error);r.onsuccess=()=>{songs=r.result;render();status(`${songs.length} songs on this device · v0.2.3`);resolve()}})}
function audioBlob(s){if(s.buffer?.byteLength)return new Blob([s.buffer],{type:s.type||'audio/mpeg'});if(s.blob instanceof Blob&&s.blob.size)return s.blob;throw new Error('No audio data in this record')}
function text(bytes,enc){let encoding=['windows-1252','utf-16le','utf-16be','utf-8'][enc]||'utf-8';if(enc===1&&bytes[0]===254&&bytes[1]===255)encoding='utf-16be';return new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/,'').replace(/\0.*$/s,'').trim()}
function syncsafe(b,p){return b[p]*2097152+b[p+1]*16384+b[p+2]*128+b[p+3]}
function tags(buffer){const b=new Uint8Array(buffer), out={};if(b.length<10||String.fromCharCode(...b.subarray(0,3))!=='ID3')return out;const v=b[3];if(v!==3&&v!==4)return out;if(b[5]&128)return out;const end=Math.min(b.length,10+syncsafe(b,6));let p=10;const view=new DataView(buffer);if(b[5]&64){if(p+4>end)return out;p+=v===4?syncsafe(b,p):4+view.getUint32(p)}while(p+10<=end){const id=String.fromCharCode(...b.subarray(p,p+4));if(!/^[A-Z0-9]{4}$/.test(id))break;const n=v===4?syncsafe(b,p+4):view.getUint32(p+4);const flags=b[p+9];p+=10;if(!n||p+n>end)break;const f=b.subarray(p,p+n);p+=n;if(flags)continue;try{const key={TIT2:'name',TPE1:'artist',TALB:'album'}[id];if(key)out[key]=text(f.subarray(1),f[0]);if(id==='APIC'&&f.length>5){let q=1;while(q<f.length&&f[q])q++;const mime=text(f.subarray(1,q),0);q+=2;const wide=f[0]===1||f[0]===2;while(q<f.length&&(wide?(f[q]!==0||f[q+1]!==0):f[q]!==0))q+=wide?2:1;q+=wide?2:1;if(q<f.length&&f.length-q<5000000&&/^image\/(jpeg|png|webp)$/i.test(mime)){out.cover=f.slice(q).buffer;out.coverType=mime}}}catch(e){console.warn(e)}}return out}
function cover(el,s){el.replaceChildren();el.textContent='♫';if(!s)return;let src;if(s.cover){src=URL.createObjectURL(new Blob([s.cover],{type:s.coverType||'image/jpeg'}))}else if(s.artwork&&/^https:\/\//.test(s.artwork))src=s.artwork;if(src){const img=document.createElement('img');img.alt='';img.onload=img.onerror=()=>{if(s.cover)URL.revokeObjectURL(src);if(!img.naturalWidth)img.remove()};img.src=src;el.append(img)}}
function now(s){$('now').textContent=s?.name||'Choose a song';if($('nowArtist'))$('nowArtist').textContent=s?.artist||'';if($('nowCover'))cover($('nowCover'),s)}
function render(){const list=$('list');list.replaceChildren();const q=$('search').value.toLowerCase();for(const s of songs.filter(s=>[s.name,s.artist,s.album].join(' ').toLowerCase().includes(q))){const row=document.createElement('div');row.className='song';const b=document.createElement('button');b.className='track';const art=document.createElement('span');art.className='cover';cover(art,s);const info=document.createElement('span');const title=document.createElement('strong');title.textContent=s.name;const sub=document.createElement('small');sub.textContent=[s.artist||'Unknown artist',s.album].filter(Boolean).join(' · ');info.append(title,sub);b.append(art,info);b.onclick=()=>load(s);const edit=document.createElement('button');edit.textContent='⋯';edit.setAttribute('aria-label','Edit '+s.name);edit.onclick=()=>editSong(s);const del=document.createElement('button');del.textContent='×';del.onclick=async()=>{if(busy||!confirm('Remove this song?'))return;try{await store(o=>o.delete(s.id));if(current===s.id){a.pause();a.removeAttribute('src');a.load();current=null;if(url)URL.revokeObjectURL(url);now(null)}await refresh()}catch(e){status(err(e))}};row.append(b,edit,del);list.append(row)}}
async function upgrade(){busy=true;$('import').disabled=true;try{for(const s of songs){if(s.metadataVersion)continue;const buffer=s.buffer||await s.blob.arrayBuffer();await save({...s,...tags(buffer),metadataVersion:1})}await refresh()}finally{busy=false;$('import').disabled=false}}
async function editSong(s){if(busy)return;const name=prompt('Song title',s.name);if(name===null)return;const artist=prompt('Artist',s.artist||'');if(artist===null)return;const album=prompt('Album',s.album||'');if(album===null)return;try{const updated={...s,name:name.trim()||s.name,artist,album,metadataVersion:1};await save(updated);await refresh();if(current===s.id)now(updated)}catch(e){status(err(e))}}
// iTunes search uses JSONP in browsers; only title/artist/album are sent, never audio.
function lookup(s){return new Promise((resolve,reject)=>{const cb='art_'+Math.random().toString(36).slice(2);const script=document.createElement('script');let timer;const done=(e,data)=>{clearTimeout(timer);script.remove();delete window[cb];e?reject(e):resolve(data)};window[cb]=data=>done(null,data);script.onerror=()=>done(new Error('Artwork service unavailable'));timer=setTimeout(()=>done(new Error('Artwork lookup timed out')),10000);script.src='https://itunes.apple.com/search?entity=song&limit=15&term='+encodeURIComponent([s.artist,s.name,s.album].filter(Boolean).join(' '))+'&callback='+cb;document.head.append(script)})}
if($('artwork'))$('artwork').onclick=async()=>{
 if(!db){status('Library is still loading');return}
 if(busy){status('Library is busy. Try again shortly.');return}
 const pending=songs.filter(s=>!s.cover&&!s.artwork);
 if(!pending.length){status('No missing covers to search for');return}
 if(!confirm('Search iTunes for missing covers? Only song metadata is sent to Apple.'))return;
 busy=true;$('import').disabled=true;$('artwork').disabled=true;
 let found=0,failed=0,unmatched=0,lastError='';
 const norm=x=>(x||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
 try{
 for(const s of pending){
 status('Looking up '+s.name);
 try{
 const cleaned=s.name.replace(/\s*[\[(](?:official|audio|video|lyrics|hd|4k|visualizer)[^\])]*[\])]/gi,'').trim();
 const data=await lookup({...s,name:cleaned,album:''});
 const results=data.results||[];
 const hit=results.find(r=>r.artworkUrl100&&(!s.artist||norm(r.artistName)===norm(s.artist))&&(norm(r.trackName)===norm(cleaned)||norm(r.artistName+r.trackName)===norm(cleaned)||norm(r.trackName+r.artistName)===norm(cleaned)));
 if(hit){await save({...s,artwork:hit.artworkUrl100});found++}else unmatched++;
 }catch(e){failed++;lastError=e.message||String(e)}
 }
 await refresh();now(songs.find(s=>s.id===current));
 status(`Covers found: ${found} · No match: ${unmatched} · Errors: ${failed}${lastError?' · '+lastError:''}`);
 }catch(e){status(err(e))}finally{busy=false;$('import').disabled=false;$('artwork').disabled=false}
};
$('search').oninput=render;$('import').onclick=()=>{if(db&&!busy)$('files').click()};
$('files').onchange=async()=>{if(!db||busy)return;busy=true;$('import').disabled=true;try{for(const f of Array.from($('files').files)){status('Reading '+f.name);const buffer=await f.arrayBuffer();if(!buffer.byteLength)throw new Error('Empty file');await save({id:crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random(),name:f.name.replace(/\.[^.]+$/,''),buffer,type:f.type||'audio/mpeg',...tags(buffer),metadataVersion:1})}await refresh()}catch(e){await refresh().catch(()=>{});status('Import error: '+err(e))}finally{busy=false;$('import').disabled=false;$('files').value=''}};
function load(s){if(!s)return;try{a.pause();if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(audioBlob(s));current=s.id;a.src=url;a.play().catch(e=>status('Playback error: '+err(e)));try{now(s)}catch(e){console.warn(e)}try{if('mediaSession'in navigator&&typeof MediaMetadata!=='undefined')navigator.mediaSession.metadata=new MediaMetadata({title:s.name,artist:s.artist||'',album:s.album||''})}catch(e){console.warn(e)}}catch(e){status(err(e))}}
function step(n){if(!songs.length)return;let i=songs.findIndex(s=>s.id===current);if(shuffle&&songs.length>1){let j;do{j=Math.floor(Math.random()*songs.length)}while(j===i);i=j}else i=i<0?0:(i+n+songs.length)%songs.length;load(songs[i])}
$('play').onclick=()=>current?(a.paused?a.play().catch(()=>status('Playback unavailable')):a.pause()):load(songs[0]);$('next').onclick=()=>step(1);$('prev').onclick=()=>step(-1);$('shuffle').onclick=()=>{$('shuffle').classList.toggle('active',shuffle=!shuffle)};$('repeat').onclick=()=>{$('repeat').classList.toggle('active',repeat=!repeat);a.loop=repeat};a.onended=()=>step(1);a.onplay=()=>$('play').textContent='Ⅱ';a.onpause=()=>$('play').textContent='▶';a.onerror=()=>status('Audio playback failed: '+(a.error?.message||a.error?.code||'unknown'));const fmt=t=>Number.isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'):'0:00';a.ontimeupdate=a.onloadedmetadata=()=>{$('seek').value=a.duration?100*a.currentTime/a.duration:0;$('time').textContent=fmt(a.currentTime)+' / '+fmt(a.duration)};$('seek').oninput=()=>{if(Number.isFinite(a.duration))a.currentTime=a.duration*$('seek').value/100};if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);
