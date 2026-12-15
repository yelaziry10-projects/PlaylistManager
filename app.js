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
function refresh(){return new Promise((resolve,reject)=>{const r=db.transaction('songs').objectStore('songs').getAll();r.onerror=()=>reject(r.error);r.onsuccess=()=>{songs=r.result;render();status(`${songs.length} songs on this device · v0.4.3`);resolve()}})}
function audioBlob(s){if(s.buffer?.byteLength)return new Blob([s.buffer],{type:s.type||'audio/mpeg'});if(s.blob instanceof Blob&&s.blob.size)return s.blob;throw new Error('No audio data in this record')}
function text(bytes,enc){let encoding=['windows-1252','utf-16le','utf-16be','utf-8'][enc]||'utf-8';if(enc===1&&bytes[0]===254&&bytes[1]===255)encoding='utf-16be';return new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/,'').replace(/\0.*$/s,'').trim()}
function syncsafe(b,p){return b[p]*2097152+b[p+1]*16384+b[p+2]*128+b[p+3]}
function tags(buffer){const b=new Uint8Array(buffer), out={};if(b.length<10||String.fromCharCode(...b.subarray(0,3))!=='ID3')return out;const v=b[3];if(v!==3&&v!==4)return out;if(b[5]&128)return out;const end=Math.min(b.length,10+syncsafe(b,6));let p=10;const view=new DataView(buffer);if(b[5]&64){if(p+4>end)return out;p+=v===4?syncsafe(b,p):4+view.getUint32(p)}while(p+10<=end){const id=String.fromCharCode(...b.subarray(p,p+4));if(!/^[A-Z0-9]{4}$/.test(id))break;const n=v===4?syncsafe(b,p+4):view.getUint32(p+4);const flags=b[p+9];p+=10;if(!n||p+n>end)break;const f=b.subarray(p,p+n);p+=n;if(flags)continue;try{const key={TIT2:'name',TPE1:'artist',TALB:'album'}[id];if(key)out[key]=text(f.subarray(1),f[0]);if(id==='APIC'&&f.length>5){let q=1;while(q<f.length&&f[q])q++;const mime=text(f.subarray(1,q),0);q+=2;const wide=f[0]===1||f[0]===2;while(q<f.length&&(wide?(f[q]!==0||f[q+1]!==0):f[q]!==0))q+=wide?2:1;q+=wide?2:1;if(q<f.length&&f.length-q<5000000&&/^image\/(jpeg|png|webp)$/i.test(mime)){out.cover=f.slice(q).buffer;out.coverType=mime}}}catch(e){console.warn(e)}}return out}
function sized(u,n){return u.replace(/\/\d+x\d+bb(?=\.)/,`/${n}x${n}bb`)}
function cover(el,s){el.replaceChildren();el.textContent='♫';if(!s)return;const big=el.id==='nowCover';const sources=[];if(s.customCover)sources.push(s.customCover);if(s.artworkCache)sources.push(s.artworkCache);if(s.artwork&&/^https:\/\//.test(s.artwork))sources.push(...(big?[1000,600,300,100]:[160,300,100]).map(n=>sized(s.artwork,n)));if(s.cover)sources.push(new Blob([s.cover],{type:s.coverType||'image/jpeg'}));const img=document.createElement('img');img.alt='';img.style.visibility='hidden';img.decoding='async';el.append(img);let i=0;function next(){if(img.parentNode!==el)return;if(i>=sources.length){img.remove();return}const v=sources[i++], local=v instanceof Blob, src=local?URL.createObjectURL(v):v;img.onload=()=>{if(local)URL.revokeObjectURL(src);img.style.visibility='visible'};img.onerror=()=>{if(local)URL.revokeObjectURL(src);next()};img.src=src}next()}
function cleanSong(s){let name=s.name.replace(/^\d+\s*[-.]\s*/, '').replace(/\s*[\[(](?:official|audio|video|lyrics|hd|4k|visualizer)[^\])]*[\])]/gi,'').trim();let artist=s.artist||'';if(/^unknown artist$/i.test(artist))artist='';const parts=name.split(/\s+[-–—]\s+/);if(parts.length>1&&(!artist||normArt(parts[0])===normArt(artist))){artist=artist||parts.shift();if(parts.length>1&&normArt(parts[0])===normArt(artist))parts.shift();name=parts.join(' - ')}return {...s,name,artist}}
const normArt=x=>(x||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
async function cacheArt(u){for(const n of [1000,600,300,100]){try{const r=await fetch(sized(u,n),{signal:AbortSignal.timeout(8000)});if(!r.ok)continue;const blob=await r.blob();if(!blob.type.startsWith('image/')||blob.size>5000000)continue;const tmp=URL.createObjectURL(blob);try{const im=new Image();im.src=tmp;await im.decode();return blob}finally{URL.revokeObjectURL(tmp)}}catch(e){}}return null}
async function applyArt(s,r){const artwork=r.artworkUrl100;const artworkCache=await cacheArt(artwork);return {...s,artwork,artworkCache}}
async function customArt(s){if(busy)return;const input=document.createElement('input');input.type='file';input.accept='image/*';input.onchange=async()=>{const f=input.files[0];if(!f||busy)return;busy=true;try{const u=URL.createObjectURL(f);let blob;try{const im=new Image();im.src=u;await im.decode();const c=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));if(!blob)throw Error('Image conversion failed')}finally{URL.revokeObjectURL(u)}await save({...s,customCover:blob});await refresh();now(songs.find(x=>x.id===current));status('Custom cover saved')}catch(e){status(err(e))}finally{busy=false}};input.click()}
function now(s){$('now').textContent=s?.name||'Choose a song';if($('nowArtist'))$('nowArtist').textContent=s?.artist||'';if($('nowCover'))cover($('nowCover'),s);if($('miniCover'))cover($('miniCover'),s)}
function render(){collectionUI();syncHeart();const list=$('list');list.replaceChildren();const q=$('search').value.toLowerCase();for(const s of scope().filter(s=>[s.name,s.artist,s.album].join(' ').toLowerCase().includes(q))){const row=document.createElement('div');row.className='song';const b=document.createElement('button');b.className='track';const art=document.createElement('span');art.className='cover';cover(art,s);const info=document.createElement('span');const title=document.createElement('strong');title.textContent=s.name;const sub=document.createElement('small');sub.textContent=[s.artist||'Unknown artist',s.album].filter(Boolean).join(' · ');info.append(title,sub);b.append(art,info);b.onclick=()=>{queue=scope().map(x=>x.id);load(s)};const edit=document.createElement('button');edit.textContent='⋯';edit.setAttribute('aria-label','Edit '+s.name);edit.onclick=()=>songMenu(s);const del=document.createElement('button');del.textContent='×';del.onclick=async()=>{if(busy||!confirm('Remove this song?'))return;try{await store(o=>o.delete(s.id));collections.likes=collections.likes.filter(id=>id!==s.id);for(const p of collections.lists)p.ids=p.ids.filter(id=>id!==s.id);persist();if(current===s.id){a.pause();a.removeAttribute('src');a.load();current=null;if(url)URL.revokeObjectURL(url);now(null)}await refresh()}catch(e){status(err(e))}};const heart=document.createElement("button");heart.textContent=collections.likes.includes(s.id)?"♥":"♡";heart.classList.toggle("liked",collections.likes.includes(s.id));heart.setAttribute("aria-label","Toggle liked song");heart.onclick=()=>like(s);row.append(b,heart,edit,del);list.append(row)}}
async function upgrade(){busy=true;$('import').disabled=true;try{for(const s of songs){if(s.metadataVersion)continue;const buffer=s.buffer||await s.blob.arrayBuffer();await save({...s,...tags(buffer),metadataVersion:1})}await refresh()}finally{busy=false;$('import').disabled=false}}
function hdArtwork(url){return url.replace(/\/\d+x\d+bb(?=\.)/, '/1000x1000bb')}
async function editSong(s){
 if(busy)return;
 const name=prompt('Song title',cleanSong(s).name);if(name===null)return;
 const artist=prompt('Artist',cleanSong(s).artist||'');if(artist===null)return;
 const album=prompt('Album (optional)',s.album||'');if(album===null)return;
 busy=true;$('import').disabled=true;$('artwork').disabled=true;
 try{
 let updated={...s,name:name.trim()||s.name,artist:artist.trim(),album:album.trim(),metadataVersion:1};
 await save(updated);await refresh();if(current===s.id)now(updated);
 if(!confirm('Search iTunes for HD artwork using this title and artist?'))return;
 status('Searching for '+updated.name);
 const data=await lookup({...updated,album:''});
 const norm=x=>(x||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
 const results=(data.results||[]).filter(r=>r.artworkUrl100);
 const hit=results.find(r=>norm(r.trackName)===norm(updated.name)&&(!updated.artist||norm(r.artistName)===norm(updated.artist)));
 let selected=hit;
 if(!selected&&results.length){const choices=results.slice(0,8);const answer=prompt('Choose a cover (number), or cancel:\n'+choices.map((r,i)=>`${i+1}. ${r.trackName} — ${r.artistName} (${r.collectionName||''})`).join('\n'));if(answer!==null)selected=choices[Number(answer)-1]}
 if(!selected){status('Metadata saved. No cover selected.');return}
 updated=await applyArt(updated,selected);await save(updated);await refresh();if(current===s.id)now(updated);status('Song information and HD cover saved.');
 }catch(e){status(err(e))}finally{busy=false;$('import').disabled=false;$('artwork').disabled=false}
}
// iTunes search uses JSONP in browsers; only title/artist/album are sent, never audio.
function lookup(s){return new Promise((resolve,reject)=>{const cb='art_'+Math.random().toString(36).slice(2);const script=document.createElement('script');let timer;const done=(e,data)=>{clearTimeout(timer);script.remove();delete window[cb];e?reject(e):resolve(data)};window[cb]=data=>done(null,data);script.onerror=()=>done(new Error('Artwork service unavailable'));timer=setTimeout(()=>done(new Error('Artwork lookup timed out')),10000);script.src='https://itunes.apple.com/search?entity=song&limit=15&term='+encodeURIComponent([s.artist,s.name,s.album].filter(Boolean).join(' '))+'&callback='+cb;document.head.append(script)})}
if($('artwork'))$('artwork').onclick=async()=>{
 if(!db){status('Library is still loading');return}
 if(busy){status('Library is busy. Try again shortly.');return}
 const pending=songs.filter(s=>!s.customCover&&(!s.cover||s.artwork)&&!s.artworkCache);
 if(!pending.length){status('No missing covers to search for');return}
 if(!confirm('Search iTunes for missing covers and upgrade existing online covers? Only song metadata is sent to Apple.'))return;
 busy=true;$('import').disabled=true;$('artwork').disabled=true;
 let found=0,failed=0,unmatched=0,lastError='';
 const norm=x=>(x||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
 try{
 for(const s of pending){
 status('Looking up '+s.name);
 try{
 const cleaned=cleanSong(s);
 let data=await lookup(cleaned);
 const match=rs=>rs.find(r=>r.artworkUrl100&&normArt(r.trackName)===normArt(cleaned.name)&&(!cleaned.artist||normArt(r.artistName)===normArt(cleaned.artist)||normArt(r.artistName).includes(normArt(cleaned.artist))));
 let hit=match(data.results||[]);if(!hit&&cleaned.album){data=await lookup({...cleaned,album:''});hit=match(data.results||[])}
 if(hit){await save(await applyArt(s,hit));found++}else if(s.artwork){const cached=await cacheArt(s.artwork);if(cached){await save({...s,artworkCache:cached});found++}else unmatched++}else unmatched++;
 }catch(e){failed++;lastError=e.message||String(e)}
 }
 await refresh();now(songs.find(s=>s.id===current));
 status(`Covers found: ${found} · No match: ${unmatched} · Errors: ${failed}${lastError?' · '+lastError:''}`);
 }catch(e){status(err(e))}finally{busy=false;$('import').disabled=false;$('artwork').disabled=false}
};
$('search').oninput=render;$('import').onclick=()=>{if(db&&!busy)$('files').click()};
$('files').onchange=async()=>{if(!db||busy)return;busy=true;$('import').disabled=true;try{for(const f of Array.from($('files').files)){status('Reading '+f.name);const buffer=await f.arrayBuffer();if(!buffer.byteLength)throw new Error('Empty file');await save({id:crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random(),name:f.name.replace(/\.[^.]+$/,''),buffer,type:f.type||'audio/mpeg',...tags(buffer),metadataVersion:1})}await refresh()}catch(e){await refresh().catch(()=>{});status('Import error: '+err(e))}finally{busy=false;$('import').disabled=false;$('files').value=''}};
function load(s){if(!s)return;try{a.pause();if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(audioBlob(s));current=s.id;a.src=url;a.play().catch(e=>status('Playback error: '+err(e)));try{now(s);syncHeart()}catch(e){console.warn(e)}try{if('mediaSession'in navigator&&typeof MediaMetadata!=='undefined')navigator.mediaSession.metadata=new MediaMetadata({title:s.name,artist:s.artist||'',album:s.album||''})}catch(e){console.warn(e)}}catch(e){status(err(e))}}
function step(n){const pool=queue?queue.map(id=>songs.find(s=>s.id===id)).filter(Boolean):scope();if(!pool.length)return;let i=pool.findIndex(s=>s.id===current);if(shuffle&&pool.length>1){let j;do{j=Math.floor(Math.random()*pool.length)}while(j===i);i=j}else i=i<0?0:(i+n+pool.length)%pool.length;load(pool[i])}
$('play').onclick=()=>current?(a.paused?a.play().catch(()=>status('Playback unavailable')):a.pause()):(queue=scope().map(s=>s.id),load(scope()[0]));$('next').onclick=()=>step(1);$('prev').onclick=()=>step(-1);$('shuffle').onclick=()=>{$('shuffle').classList.toggle('active',shuffle=!shuffle)};$('repeat').onclick=()=>{$('repeat').classList.toggle('active',repeat=!repeat);a.loop=repeat};a.onended=()=>step(1);a.onplay=()=>$('play').textContent='Ⅱ';a.onpause=()=>$('play').textContent='▶';a.onerror=()=>status('Audio playback failed: '+(a.error?.message||a.error?.code||'unknown'));const fmt=t=>Number.isFinite(t)?Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'):'0:00';a.ontimeupdate=a.onloadedmetadata=()=>{$('seek').value=a.duration?100*a.currentTime/a.duration:0;$('time').textContent=fmt(a.currentTime)+' / '+fmt(a.duration)};$('seek').oninput=()=>{if(Number.isFinite(a.duration))a.currentTime=a.duration*$('seek').value/100};if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(console.warn);

let collections={likes:[],lists:[]}, view='all', queue=null;
try {const saved=JSON.parse(localStorage.getItem('pm-collections')||'null');if(saved&&Array.isArray(saved.likes)&&Array.isArray(saved.lists))collections=saved;}catch(e){console.warn(e)}
function persist(){try{localStorage.setItem('pm-collections',JSON.stringify(collections));return true}catch(e){status('Could not save playlists: '+err(e));return false}}
function scope(){const ids=view==='likes'?collections.likes:collections.lists.find(p=>p.id===view)?.ids;return view==='all'?songs:(ids||[]).map(id=>songs.find(s=>s.id===id)).filter(Boolean)}
function like(s){if(!s)return;collections.likes=collections.likes.includes(s.id)?collections.likes.filter(id=>id!==s.id):[...collections.likes,s.id];persist();render();syncHeart()}
function syncHeart(){const b=$('nowLike');if(b){b.textContent=collections.likes.includes(current)?'♥':'♡';b.classList.toggle('liked',collections.likes.includes(current));b.disabled=!current}}
function choose(v){view=v;$('search').value='';render();window.scrollTo(0,0)}
function createList(){const name=prompt('Playlist name');if(!name?.trim())return;const p={id:'p-'+Date.now()+'-'+Math.random(),name:name.trim(),ids:[]};collections.lists.push(p);persist();choose(p.id)}
function collectionUI(){const el=$('collections');if(!el)return;el.replaceChildren();function button(label,fn,selected=false){const b=document.createElement('button');b.textContent=label;b.onclick=fn;if(selected)b.classList.add('active');el.append(b);return b}button('All songs',()=>choose('all'),view==='all');button('♥ Liked Songs',()=>choose('likes'),view==='likes');for(const p of collections.lists){const b=button(p.name,()=>choose(p.id),view===p.id);const s=p.ids.map(id=>songs.find(x=>x.id===id)).find(x=>x&&(x.cover||x.artwork));if(s){const art=document.createElement('span');art.className='cover playlistCover';cover(art,s);b.prepend(art)}}button('+ Playlist',createList);const p=collections.lists.find(x=>x.id===view);if(p){button('Rename',()=>{const n=prompt('Playlist name',p.name);if(n?.trim()){p.name=n.trim();persist();render()}});button('Delete playlist',()=>{if(confirm('Delete playlist only?')){collections.lists=collections.lists.filter(x=>x!==p);persist();choose('all')}})}if(view!=='all')button('▶ Play',()=>{queue=scope().map(s=>s.id);load(scope()[0])});}
function songMenu(s){const options=['1. Edit metadata / find HD cover','0. Upload custom cover',...collections.lists.map((p,i)=>`${i+2}. ${p.ids.includes(s.id)?'Remove from':'Add to'} ${p.name}`),`${collections.lists.length+2}. Create playlist with song`];const answer=prompt(options.join('\n'),'1');if(answer===null)return;const n=Number(answer);if(answer.trim()==='0'){customArt(s);return}if(n===1){editSong(s);return}if(n===collections.lists.length+2){const name=prompt('Playlist name');if(name?.trim()){collections.lists.push({id:'p-'+Date.now()+'-'+Math.random(),name:name.trim(),ids:[s.id]});persist();render()}return}const p=collections.lists[n-2];if(p){p.ids=p.ids.includes(s.id)?p.ids.filter(id=>id!==s.id):[...p.ids,s.id];persist();render()}}
if($('nowLike'))$('nowLike').onclick=()=>like(songs.find(s=>s.id===current));
