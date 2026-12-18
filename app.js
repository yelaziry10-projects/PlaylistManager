const $=id=>document.getElementById(id), a=$('audio'), artTools=window.ArtworkTools;
let db,songs=[],current=null,url,shuffle=false,repeat=false,busy=false;
const status=s=>$('status').textContent=s;
const err=e=>`${e?.name||'Error'}: ${e?.message||e}`;
let resolveLibraryReady;
const libraryReady=new Promise(resolve=>resolveLibraryReady=resolve);
const req=indexedDB.open('playlistmanager',1);
req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains('songs'))req.result.createObjectStore('songs',{keyPath:'id'})};
req.onerror=()=>{status(err(req.error));resolveLibraryReady(false)};
req.onsuccess=async()=>{db=req.result;try{await refresh();await upgrade();resolveLibraryReady(true)}catch(e){status(err(e));resolveLibraryReady(false)}};
function store(action){return new Promise((resolve,reject)=>{const t=db.transaction('songs','readwrite');t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error||new Error('Write failed'));action(t.objectStore('songs'))})}
const save=s=>store(o=>o.put(s));
function refresh(){return new Promise((resolve,reject)=>{const r=db.transaction('songs').objectStore('songs').getAll();r.onerror=()=>reject(r.error);r.onsuccess=()=>{songs=r.result;render();status(`${songs.length} songs on this device · v0.5.3`);resolve()}})}
function audioBlob(s){if(s.buffer?.byteLength)return new Blob([s.buffer],{type:s.type||'audio/mpeg'});if(s.blob instanceof Blob&&s.blob.size)return s.blob;throw new Error('No audio data in this record')}
function text(bytes,enc){let encoding=['windows-1252','utf-16le','utf-16be','utf-8'][enc]||'utf-8';if(enc===1&&bytes[0]===254&&bytes[1]===255)encoding='utf-16be';return new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/,'').replace(/\0.*$/s,'').trim()}
function syncsafe(b,p){return b[p]*2097152+b[p+1]*16384+b[p+2]*128+b[p+3]}
function tags(buffer){const b=new Uint8Array(buffer), out={};if(b.length<10||String.fromCharCode(...b.subarray(0,3))!=='ID3')return artTools?.embeddedM4aCover(buffer)||out;const v=b[3];if(v!==3&&v!==4)return out;if(b[5]&128)return out;const end=Math.min(b.length,10+syncsafe(b,6));let p=10;const view=new DataView(buffer);if(b[5]&64){if(p+4>end)return out;p+=v===4?syncsafe(b,p):4+view.getUint32(p)}while(p+10<=end){const id=String.fromCharCode(...b.subarray(p,p+4));if(!/^[A-Z0-9]{4}$/.test(id))break;const n=v===4?syncsafe(b,p+4):view.getUint32(p+4);const flags=b[p+9];p+=10;if(!n||p+n>end)break;const f=b.subarray(p,p+n);p+=n;if(flags)continue;try{const key={TIT2:'name',TPE1:'artist',TALB:'album'}[id];if(key)out[key]=text(f.subarray(1),f[0]);if(id==='APIC'&&f.length>5){let q=1;while(q<f.length&&f[q])q++;const mime=text(f.subarray(1,q),0);q+=2;const wide=f[0]===1||f[0]===2;while(q<f.length&&(wide?(f[q]!==0||f[q+1]!==0):f[q]!==0))q+=wide?2:1;q+=wide?2:1;if(q<f.length&&f.length-q<5000000&&/^image\/(jpeg|png|webp)$/i.test(mime)){out.cover=f.slice(q).buffer;out.coverType=mime}}}catch(e){console.warn(e)}}return out}
function sized(u,n){return u.replace(/\/\d+x\d+bb(?=\.)/,`/${n}x${n}bb`)}
function coverSources(s,big){
 const custom=s.customCover?[s.customCover]:[];
 const remote=[...(s.artworkCache?[s.artworkCache]:[]),...(s.artwork&&/^https:\/\//.test(s.artwork)?(big?[1000,600,300,100]:[160,300,100]).map(n=>sized(s.artwork,n)):[])];
 const embedded=s.cover?[new Blob([s.cover],{type:s.coverType||'image/jpeg'})]:[];
 if(s.coverMode==='embedded')return s.coverLocked?embedded:[...embedded,...custom,...remote];
 if(s.coverMode==='lookup')return s.coverLocked?remote:[...remote,...custom,...embedded];
 if(s.coverMode==='custom'&&s.coverLocked)return custom;
 return [...custom,...remote,...embedded];
}
function cover(el,s){el.replaceChildren();el.textContent='♫';if(!s)return;const sources=coverSources(s,el.id==='nowCover');
 if(!sources.length)return;
 const img=document.createElement('img');img.alt='';img.style.visibility='hidden';img.decoding='async';el.append(img);let i=0;
 function next(){if(img.parentNode!==el)return;if(i>=sources.length){img.remove();return}const v=sources[i++], local=v instanceof Blob, src=local?URL.createObjectURL(v):v;img.onload=()=>{if(local)URL.revokeObjectURL(src);img.style.visibility='visible'};img.onerror=()=>{if(local)URL.revokeObjectURL(src);next()};img.src=src}next()
}
function cleanSong(s){let name=s.name.replace(/^\d+\s*[-.]\s*/, '').replace(/\s*[\[(](?:official|audio|video|lyrics|hd|4k|visualizer)[^\])]*[\])]/gi,'').trim();let artist=s.artist||'';if(/^unknown artist$/i.test(artist))artist='';const parts=name.split(/\s+[-–—]\s+/);if(parts.length>1&&(!artist||normArt(parts[0])===normArt(artist))){artist=artist||parts.shift();if(parts.length>1&&normArt(parts[0])===normArt(artist))parts.shift();name=parts.join(' - ')}return {...s,name,artist}}
const normArt=x=>(x||'').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g,'');
function imageWorks(src,ms=4500){return new Promise(resolve=>{const im=new Image();let timer;const done=ok=>{clearTimeout(timer);im.onload=im.onerror=null;resolve(ok)};im.onload=()=>done(im.naturalWidth>0);im.onerror=()=>done(false);timer=setTimeout(()=>done(false),ms);im.src=src})}
async function validCover(s){
 let checkedRemote=false;
 for(const v of coverSources(s,false)){
  if(!v||typeof v==='string'&&checkedRemote)continue;
  if(typeof v==='string')checkedRemote=true;
  const local=v instanceof Blob,u=local?URL.createObjectURL(v):v;
  try{if(await imageWorks(u))return true}finally{if(local)URL.revokeObjectURL(u)}
 }
 return false;
}
async function cacheArt(u){const c=new AbortController();const timer=setTimeout(()=>c.abort(),3500);try{const r=await fetch(sized(u,600),{signal:c.signal});if(!r.ok)return null;const blob=await r.blob();if(!blob.type.startsWith('image/')||blob.size>5000000)return null;const tmp=URL.createObjectURL(blob);try{return await imageWorks(tmp)?blob:null}finally{URL.revokeObjectURL(tmp)}}catch{return null}finally{clearTimeout(timer)}}
async function applyArt(s,r,manual=false){const artwork=r.artworkUrl100;const artworkCache=await cacheArt(artwork);if(!artworkCache&&!await imageWorks(artwork))throw Error('This cover cannot be loaded. No changes were made.');return artTools.selectCover(s,{artwork,artworkCache,coverMode:'lookup',coverLocked:manual||!!s.coverLocked})}
async function customArt(s){if(busy)return;const input=document.createElement('input');input.type='file';input.accept='image/*';input.onchange=async()=>{const f=input.files[0];if(!f||busy)return;busy=true;try{const u=URL.createObjectURL(f);let blob;try{const im=new Image();im.src=u;await im.decode();const c=document.createElement('canvas'),scale=Math.min(1,1000/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));if(!blob)throw Error('Image conversion failed')}finally{URL.revokeObjectURL(u)}await save(artTools.selectCover(s,{customCover:blob,coverMode:'custom',coverLocked:true}));await refresh();now(songs.find(x=>x.id===current));status('Custom cover saved')}catch(e){status(err(e))}finally{busy=false}};input.click()}
// Spotify is a destination, not an assertion that a local song was imported.
function spotifyLink(destination,showMode=true){
 if(!destination)return null;
 const link=document.createElement('a');link.className='spotifyAttribution';link.href=destination.url;link.target='_blank';link.rel='noopener noreferrer';
 link.title=destination.linked?'Open linked track on Spotify':'Search for this song on Spotify';
 link.setAttribute('aria-label',link.title);
 const img=document.createElement('img');img.alt='Spotify';img.loading='lazy';
 img.src='./spotify-logo-white.png';
 img.onerror=()=>{const fallback=document.createElement('span');fallback.textContent='Spotify';img.replaceWith(fallback)};
 link.append(img);
 if(showMode){link.classList.add('spotifySongLink');const label=document.createElement('span');label.className='spotifyLinkMode';label.textContent=destination.linked?'Linked':'Search';link.append(label)}
 return link;
}
function spotifyAttribution(id){
 if(!/^[A-Za-z0-9]{22}$/.test(id||''))return null;
 return spotifyLink(window.LibraryImport.spotifyDestination({spotifyTransfer:{id}}),false);
}
// One service chooser for every song, independent of import matching.
// Remember only the local song ID while the chooser is open; read fresh data
// from the library before saving to avoid overwriting other song edits.
let serviceSongId = null;
function serviceEditorSong(){return songs.find(s=>s.id===serviceSongId)}
function showManualServiceEditor(song){
 const service=$('serviceLinkType').value;
 const saved=window.LibraryImport.manualServiceUrl(song,service);
 $('serviceLinkInput').value=saved;
 $('serviceRemoveLink').disabled=!saved;
 $('serviceLinkMessage').textContent='';
}
async function saveManualServiceLink(remove=false){
 const song=serviceEditorSong(), service=$('serviceLinkType').value;
 if(!song||busy)return;
 const value=remove?'':$('serviceLinkInput').value.trim();
 if(!remove&&!value){$('serviceLinkMessage').textContent='Paste a song share link first.';return}
 let next;
 try{next=window.LibraryImport.setManualServiceLink(song,service,value)}
 catch(error){$('serviceLinkMessage').textContent=error.message;return}
 busy=true;
 $('serviceSaveLink').disabled=true;$('serviceRemoveLink').disabled=true;
 const id=song.id;
 try{
  await save(next);await refresh();
  const fresh=songs.find(s=>s.id===id);
  if(current===id)now(fresh);
  if($('serviceDialog').open&&serviceSongId===id){
   paintServiceChoices(fresh);
   showManualServiceEditor(fresh);
   $('serviceLinkMessage').textContent=remove?'Saved override removed.':'Direct track link saved.';
  }
 }catch(error){
  if(serviceSongId===id)$('serviceLinkMessage').textContent=err(error);
 }finally{
  busy=false;$('serviceSaveLink').disabled=false;
  $('serviceRemoveLink').disabled=!window.LibraryImport.manualServiceUrl(serviceEditorSong(),$('serviceLinkType').value);
 }
}

// YouTube personal beta: no API key or API-sourced catalog data is written
// to IndexedDB, localStorage, the repo, or our server.
const ytSearch = window.YouTubeSearch;
function updateYoutubeSetup(song) {
 if (!ytSearch) return;
 $('youtubeKeyStatus').textContent = ytSearch.hasKey()
  ? 'Key active for this session.' : 'No API key active. Add a restricted key to search.';
 $('youtubeClearKey').disabled = !ytSearch.hasKey();
 $('youtubeForgetMatch').disabled = !ytSearch.getMatch(song?.id);
}
function clearYoutubeResults() {
 $('youtubeResults').hidden = true;
 $('youtubeResultList').replaceChildren();
 $('youtubeResultMessage').textContent = '';
}
function youtubeMenuIsCurrent(song) {
 return $('serviceDialog').open && serviceSongId === song.id;
}
function chooseYoutubeResult(song, id) {
 if (busy || !youtubeMenuIsCurrent(song) || !ytSearch.rememberMatch(song.id, id)) return;
 clearYoutubeResults();
 paintServiceChoices(serviceEditorSong());
 updateYoutubeSetup(song);
}
function showYoutubeResults(song, results) {
 if (!youtubeMenuIsCurrent(song)) return;
 const list = $('youtubeResultList');
 list.replaceChildren();
 $('youtubeResults').hidden = false;
 $('youtubeResultMessage').textContent = results.length
  ? 'Check the title and channel before choosing a video.'
  : 'No results. You can still paste a direct share link.';
 for (const result of results.slice(0, 25)) {
  const row = document.createElement('div');
  row.className = 'youtubeResult';
  const title = document.createElement('strong');title.textContent = result.title;
  const channel = document.createElement('small');channel.textContent = result.channel;
  const actions = document.createElement('div');actions.className = 'actions';
  const open = document.createElement('a');
  open.href = ytSearch.musicUrl(result.id);open.target = '_blank';open.rel = 'noopener noreferrer';
  open.textContent = 'Check in YouTube Music';
  const choose = document.createElement('button');choose.type = 'button';choose.textContent = 'Use this track';
  choose.onclick = () => chooseYoutubeResult(song, result.id);
  actions.append(open, choose);row.append(title, channel, actions);list.append(row);
 }
}
async function findYoutubeTrack(song, description) {
 if (!ytSearch || busy) return;
 if (!ytSearch.hasKey()) {
  $('youtubeBeta').open = true;
  $('youtubeKeyStatus').textContent = 'Add your restricted API key, then tap YouTube Music again.';
  return;
 }
 if (!confirm('Search YouTube using this song title and artist?')) return;
 busy = true;
 clearYoutubeResults();
 description.textContent = 'Finding track...';
 try {
  const cleaned = cleanSong(song);
  const results = await ytSearch.search(cleaned);
  if (!youtubeMenuIsCurrent(song)) return;
  const match = ytSearch.uniqueTopicMatch(results, cleaned);
  if (match && ytSearch.rememberMatch(song.id, match.id)) {
   paintServiceChoices(serviceEditorSong());
   updateYoutubeSetup(song);
  } else {
   description.textContent = 'Review matching videos below';
   showYoutubeResults(song, results);
  }
 } catch (error) {
  if (youtubeMenuIsCurrent(song)) {
   description.textContent = error.message || 'YouTube search failed. Try again.';
  }
 } finally { busy = false; }
}
if (ytSearch) {
 $('youtubeUseKey').onclick = () => {
  if (busy) return;
  try {
   ytSearch.setKey($('youtubeKey').value);
   $('youtubeKey').value = '';
   clearYoutubeResults();
   paintServiceChoices(serviceEditorSong());
   updateYoutubeSetup(serviceEditorSong());
   $('youtubeKeyStatus').textContent = 'Key active. Tap YouTube Music to search.';
  } catch (error) { $('youtubeKeyStatus').textContent = error.message; }
 };
 $('youtubeClearKey').onclick = () => {
  if (busy) return;
  ytSearch.clearKey();$('youtubeKey').value = '';clearYoutubeResults();
  paintServiceChoices(serviceEditorSong());updateYoutubeSetup(serviceEditorSong());
 };
 $('youtubeForgetMatch').onclick = () => {
  if (busy) return;
  ytSearch.forgetMatch(serviceSongId);clearYoutubeResults();
  paintServiceChoices(serviceEditorSong());updateYoutubeSetup(serviceEditorSong());
 };
}

function paintServiceChoices(song){
 if(!song)return;
 const dialog=$('serviceDialog'),choices=$('serviceChoices'),cleaned=cleanSong(song);
 $('serviceTitle').textContent=song.name||'Unknown title';
 $('serviceArtist').textContent=song.artist||'Unknown artist';
 choices.replaceChildren();
 for(const originalDestination of window.LibraryImport.serviceDestinations(cleaned)){
  // A manually saved or imported link always takes priority over API search.
  let destination = originalDestination;
  if (ytSearch && destination.service === 'YouTube Music' && !destination.linked) {
   const id = ytSearch.getMatch(song.id);
   if (id) destination = {...destination, url:ytSearch.musicUrl(id), linked:true, webSearch:false, sessionMatch:true};
  }
  const link=document.createElement('a');link.className='serviceChoice';link.href=destination.url;
  link.target='_blank';link.rel='noopener noreferrer';
  const action=destination.linked?'Open linked track on ':destination.webSearch?'Find a track via web search: ':'Search for this song on ';
  link.setAttribute('aria-label',action+destination.service);
  const name=document.createElement('strong');name.textContent=destination.service;
  if(destination.service==='Spotify'){
   const img=document.createElement('img');img.src='./spotify-logo-white.png';img.alt='Spotify';
   img.onerror=()=>{name.textContent='Spotify'};
   name.replaceChildren(img);
  }
  const description=document.createElement('small');
  description.textContent=destination.sessionMatch?'Matched this session · check recording':destination.manual?'Saved direct link':destination.linked?'Linked track':destination.webSearch?'Find track via Google':'Search by title and artist';
  const content=document.createElement('span');content.append(name,description);
  const arrow=document.createElement('span');arrow.textContent='↗';arrow.setAttribute('aria-hidden','true');
  link.append(content, arrow);
  link.onclick = () => dialog.close();

  // Search only when an unlinked Apple Music choice is explicitly clicked.
  if (destination.service === 'Apple Music' && !destination.linked) {
      description.textContent = 'Find track automatically';
      link.setAttribute('aria-label', 'Find Apple Music track automatically');
      link.onclick = async (event) => {
          event.preventDefault();
          if (busy) return;
          if (!confirm('Find this track on Apple Music? The title, artist and album will be sent to Apple.')) return;

          busy = true;
          try {
              description.textContent = 'Finding track...';
              if (await autoLinkApple(song)) {
                  await refresh();
                  const updated = songs.find(s => s.id === song.id);
                  if (current === song.id) now(updated);
                  // A lookup can finish after the user closes or changes menus.
                  // Never display another song's result in the current chooser.
                  if (dialog.open && serviceSongId === song.id) {
                      paintServiceChoices(updated);
                  }
              } else {
                  description.textContent = 'No unique match found. Save a direct track link.';
              }
          } catch (error) {
              description.textContent = 'Search failed. Try again.';
              console.warn('Apple Music lookup:', error);
          } finally {
              busy = false;
          }
      };
  }
  if (ytSearch && destination.service === 'YouTube Music' && !destination.linked) {
   description.textContent = ytSearch.hasKey() ? 'Find track automatically' : 'Set up personal API key';
   link.setAttribute('aria-label', 'Find YouTube Music track automatically');
   link.onclick = event => {
    event.preventDefault();
    return findYoutubeTrack(song, description);
   };
  }
  choices.append(link);
 }
}
function openServiceMenu(song){
 if(!song)return;
 serviceSongId=song.id;
 if (ytSearch) {clearYoutubeResults();$('youtubeBeta').open=false;updateYoutubeSetup(song)}
 paintServiceChoices(song);
 $('serviceLinkEditor').open=false;
 $('serviceLinkType').value='Apple Music';
 showManualServiceEditor(song);
 if(!$('serviceDialog').open)$('serviceDialog').showModal();
}
$('serviceLinkType').onchange=()=>showManualServiceEditor(serviceEditorSong());
$('serviceSaveLink').onclick=()=>saveManualServiceLink();
$('serviceRemoveLink').onclick=()=>saveManualServiceLink(true);
function serviceSongAction(song,compact=false){
 if(!song)return null;
 const button=document.createElement('button');button.type='button';button.className='openService';
 button.textContent=compact?'↗':'Open in ↗';
 button.setAttribute('aria-label','Open '+(song.name||'song')+' in a music service');
 button.setAttribute('aria-haspopup','dialog');
 button.onclick=()=>openServiceMenu(song);
 return button;
}
function showService(id,song){const el=$(id);if(!el)return;el.replaceChildren();const button=serviceSongAction(song,id==='miniService');el.hidden=!button;if(button)el.append(button)}
$('closeService').onclick=()=>$('serviceDialog').close();
function now(s){showService('nowService',s);showService('miniService',s);$('now').textContent=s?.name||'Choose a song';if($('nowArtist'))$('nowArtist').textContent=s?.artist||'';if($('nowCover'))cover($('nowCover'),s);if($('miniCover'))cover($('miniCover'),s)}
function render(){collectionUI();syncHeart();const list=$('list');list.replaceChildren();const q=$('search').value.toLowerCase();for(const s of scope().filter(s=>[s.name,s.artist,s.album].join(' ').toLowerCase().includes(q))){const row=document.createElement('div');row.className='song';const b=document.createElement('button');b.className='track';const art=document.createElement('span');art.className='cover';cover(art,s);const info=document.createElement('span');const title=document.createElement('strong');title.textContent=s.name;const sub=document.createElement('small');sub.textContent=[s.artist||'Unknown artist',s.album].filter(Boolean).join(' · ');info.append(title,sub);b.append(art,info);b.onclick=()=>{queue=scope().map(x=>x.id);load(s)};const edit=document.createElement('button');edit.textContent='⋯';edit.setAttribute('aria-label','Edit '+s.name);edit.onclick=()=>songMenu(s);const del=document.createElement('button');del.textContent='×';del.onclick=async()=>{if(busy||!confirm('Remove this song?'))return;try{await store(o=>o.delete(s.id));collections.likes=collections.likes.filter(id=>id!==s.id);if(Array.isArray(collections.spotifyLikes))collections.spotifyLikes=collections.spotifyLikes.filter(id=>id!==s.id);for(const p of collections.lists)p.ids=p.ids.filter(id=>id!==s.id);persist();if(current===s.id){a.pause();a.removeAttribute('src');a.load();current=null;if(url)URL.revokeObjectURL(url);now(null)}await refresh()}catch(e){status(err(e))}};const heart=document.createElement("button");heart.textContent=collections.likes.includes(s.id)?"♥":"♡";heart.classList.toggle("liked",collections.likes.includes(s.id));heart.setAttribute("aria-label","Toggle liked song");heart.onclick=()=>like(s);row.append(b);const ref=serviceSongAction(s);if(ref)row.append(ref);row.append(heart,edit,del);list.append(row)}}
async function upgrade(){busy=true;$('import').disabled=true;try{for(const s of songs){if(s.metadataVersion)continue;const buffer=s.buffer||await s.blob.arrayBuffer();await save({...s,...tags(buffer),metadataVersion:1})}await refresh()}finally{busy=false;$('import').disabled=false}}
function hdArtwork(url){return url.replace(/\/\d+x\d+bb(?=\.)/, '/1000x1000bb')}
async function editSong(s){
 if(busy)return;
 const name=prompt('Song title',cleanSong(s).name);if(name===null)return;
 const artist=prompt('Artist',cleanSong(s).artist||'');if(artist===null)return;
 const album=prompt('Album (optional)',s.album||'');if(album===null)return;
 busy=true;$('import').disabled=true;$('artwork').disabled=true;let updated;
 try{
  updated={...s,name:name.trim()||s.name,artist:artist.trim(),album:album.trim(),metadataVersion:1};
  await save(updated);await refresh();if(current===s.id)now(updated);
  status('Song information saved. Artwork unchanged.');
 }catch(e){status(err(e));updated=null}
 finally{busy=false;$('import').disabled=false;$('artwork').disabled=false}
 if(updated&&confirm('Search Apple Music for another cover? The title, artist and album will be sent to Apple. Your current cover stays until you select a new one.'))openArtworkPicker(updated,true);
}
let artPickerSong=null,artPickerWorking=false;
function lockArtworkPicker(on){
 artPickerWorking=on;$('artClose').disabled=on;$('artLookup').disabled=on;$('artQuery').disabled=on;
 for(const b of $('artResults').querySelectorAll('button'))b.disabled=on;
}
function closeArtworkPicker(){
 if(artPickerWorking)return;
 if($('artworkDialog').open)$('artworkDialog').close();
 artPickerSong=null;busy=false;$('import').disabled=false;$('artwork').disabled=false;
}
async function openArtworkPicker(s,confirmed=false){
 if(busy||!s)return;
 if(!confirmed&&!confirm('Search Apple Music for artwork? The search text (title, artist and album) will be sent to Apple.'))return;
 artPickerSong=s;busy=true;$('import').disabled=true;$('artwork').disabled=true;
 $('artTrack').textContent=s.name;$('artAlbum').textContent=[s.artist||'Unknown artist',s.album].filter(Boolean).join(' · ');cover($('artCurrent'),s);
 $('artQuery').value=[s.artist,s.name,s.album].filter(Boolean).join(' ');$('artResults').replaceChildren();
 $('artworkDialog').showModal();await findArtworkChoices();
}
async function findArtworkChoices(){
 if(artPickerWorking||!artPickerSong)return;
 const q=$('artQuery').value.trim();if(!q){$('artStatus').textContent='Enter an artist, album or song title.';return}
 lockArtworkPicker(true);$('artResults').replaceChildren();$('artStatus').textContent='Searching artwork…';
 try{
  const data=await lookup({name:q});
  const results=artTools.rankArtwork(data.results||[],artPickerSong).slice(0,36);
  if(!results.length){$('artStatus').textContent='No covers found. Try searching for the album name instead.';return}
  $('artStatus').textContent=results.length+' cover options. Select the release that has the artwork you want.';
  for(const item of results){
   const r=item.r,b=document.createElement('button'),im=document.createElement('img'),album=document.createElement('strong'),sub=document.createElement('small');
   b.className='artResult';im.alt='Album artwork';im.loading='lazy';im.referrerPolicy='no-referrer';im.src=sized(r.artworkUrl100,300);
   im.onerror=()=>{im.onerror=null;if(im.src!==r.artworkUrl100)im.src=r.artworkUrl100};
   album.textContent=r.collectionName||r.trackName||'Unknown release';
   sub.textContent=[r.artistName,r.trackName].filter(Boolean).join(' · ');
   b.append(im,album,sub);
   if(item.album){const badge=document.createElement('span');badge.className='artExact';badge.textContent='Exact album';b.append(badge)}
   b.onclick=()=>chooseArtworkResult(r);$('artResults').append(b);
  }
 }catch(e){$('artStatus').textContent=err(e)}finally{lockArtworkPicker(false)}
}
async function chooseArtworkResult(r){
 if(artPickerWorking||!artPickerSong)return;
 lockArtworkPicker(true);$('artStatus').textContent='Saving selected album cover…';
 try{
  const updated=await applyArt(artPickerSong,r,true);
  await save(updated);await refresh();now(songs.find(x=>x.id===current));
  status('Cover saved and locked for '+updated.name+(updated.artworkCache?'.':'. This cover needs internet access.'));lockArtworkPicker(false);closeArtworkPicker();
 }catch(e){$('artStatus').textContent=err(e);lockArtworkPicker(false)}
}
$('artClose').onclick=closeArtworkPicker;
$('artLookup').onclick=findArtworkChoices;
$('artQuery').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();findArtworkChoices()}});
$('artworkDialog').addEventListener('cancel',e=>{e.preventDefault();closeArtworkPicker()});
async function restoreEmbeddedCover(s){
 if(busy)return;
 busy=true;
 try{
  let tagsFound=s.cover?{cover:s.cover,coverType:s.coverType}:null;
  if(!tagsFound){const buffer=s.buffer||await s.blob?.arrayBuffer();if(buffer)tagsFound=tags(buffer)}
  if(!tagsFound?.cover){status('No original embedded cover was found. Choose an album cover manually or upload an image.');return}
  const embedded=new Blob([tagsFound.cover],{type:tagsFound.coverType||'image/jpeg'}),u=URL.createObjectURL(embedded);
  try{if(!await imageWorks(u)){status('The embedded cover is unreadable. Choose an album cover manually.');return}}finally{URL.revokeObjectURL(u)}
  if(!confirm('Restore the artwork embedded in this local audio file? You can undo the change.'))return;
  const updated=artTools.selectCover(s,{cover:tagsFound.cover,coverType:tagsFound.coverType,coverMode:'embedded',coverLocked:true});
  await save(updated);await refresh();now(songs.find(x=>x.id===current));status('Original embedded cover restored and locked.');
 }catch(e){status(err(e))}finally{busy=false}
}
async function undoArtwork(s){
 if(busy)return;
 const previous=artTools.undoCover(s);if(!previous){status('No earlier cover has been saved. Try Restore original cover instead.');return}
 busy=true;
 try{await save(previous);await refresh();now(songs.find(x=>x.id===current));status('Previous cover restored.')}catch(e){status(err(e))}finally{busy=false}
}
async function toggleCoverLock(s){
 if(busy)return;busy=true;
 try{if(!s.coverLocked&&!coverSources(s,false).length){status('There is no cover to lock. Choose an album cover first.');return}const mode=s.coverMode||(s.customCover?'custom':s.artworkCache||s.artwork?'lookup':'embedded');await save({...s,coverMode:mode,coverLocked:!s.coverLocked});await refresh();status(s.coverLocked?'Automatic cover repair unlocked.':'Current cover locked.')}catch(e){status(err(e))}finally{busy=false}
}
// iTunes search uses JSONP in browsers; only title/artist/album are sent, never audio.
function lookup(s){return new Promise((resolve,reject)=>{const cb='art_'+Math.random().toString(36).slice(2);const script=document.createElement('script');let timer;const done=(e,data)=>{clearTimeout(timer);script.remove();delete window[cb];e?reject(e):resolve(data)};window[cb]=data=>done(null,data);script.onerror=()=>done(new Error('Artwork service unavailable'));timer=setTimeout(()=>done(new Error('Artwork lookup timed out')),10000);script.src='https://itunes.apple.com/search?entity=song&limit=35&term='+encodeURIComponent([s.artist,s.name,s.album].filter(Boolean).join(' '))+'&callback='+cb;document.head.append(script)})}
function matchArt(results,s){return artTools.automaticArtwork(results,s)}
// Match catalog results without changing playback metadata or guessing a release.
function findAppleMatches(results, song) {
    const matches = [];
    const normalize = value => String(value || '').normalize('NFC').trim().toLowerCase();
    const title = normalize(song.name);
    const artist = normalize(song.artist);
    const album = normalize(song.album);

    // Refuse title-only matches; they can lead to the wrong recording.
    if (!title || !artist || artist === 'unknown artist') return matches;

    for (const result of Array.isArray(results) ? results : []) {
        if (!result || !/^[0-9]{1,20}$/.test(String(result.trackId || ''))) continue;
        // If the user's release is known, require that release too.
        if (album && album !== 'unknown album' &&
            normalize(result.collectionName) !== album) continue;

        if (normalize(result.trackName) === title &&
            normalize(result.artistName) === artist) {
            matches.push(result);
        }
    }

    return matches;
}

function findAppleTrackId(results, song) {
    const matches = findAppleMatches(results, song);
    // Duplicate API rows with the same catalog ID are not different recordings.
    const ids = [...new Set(matches.map(result => String(result.trackId)))];

    if (ids.length === 1) {
        return ids[0];
    } else {
        return null;
    }
}

async function resolveAppleTrack(song) {
    const cleaned = cleanSong(song);
    if (!cleaned.name || !cleaned.artist) return null;
    const data = await lookup(cleaned);
    return findAppleTrackId(data?.results || [], cleaned);
}

async function autoLinkApple(song) {
    const id = await resolveAppleTrack(song);
    if (!id) return false;

    // Read the latest local record, preserving any existing metadata and links.
    const latest = songs.find(s => s.id === song.id);
    if (!latest) return false;
    if (latest.manualAppleMusicId || latest.appleMusicId) return true;

    await save({
        ...latest,
        appleMusicId: String(id)
    });
    return true;
}

if($('artwork'))$('artwork').onclick=async()=>{
 if(!db||busy){status('Library is busy or still loading. Try again shortly.');return}
 if(!confirm('Check missing and broken covers? Song metadata is sent to Apple.'))return;
 busy=true;$('import').disabled=true;$('artwork').disabled=true;
 let found=0,failed=0,unmatched=0,skipped=0,lastError='';
 try{const pending=songs.filter(s=>!s.customCover&&!s.coverLocked);for(const [i,s] of pending.entries()){
 status(`Checking ${i+1}/${pending.length}: ${s.name}`);
 try{if(await validCover(s)){skipped++;continue}const cleaned=cleanSong(s);let hit;const queries=[cleaned];for(const q of queries){const data=await lookup(q);hit=matchArt(data.results||[],cleaned);await new Promise(r=>setTimeout(r,3100));if(hit)break}if(hit&&await imageWorks(hit.artworkUrl100)){await save(await applyArt(s,hit));found++}else unmatched++;
 }catch(e){failed++;lastError=e.message||String(e)}
 }await refresh();now(songs.find(s=>s.id===current));status(`Covers fixed: ${found} · Already working: ${skipped} · Needs manual selection: ${unmatched} · Errors: ${failed}${lastError?' · '+lastError:''}`);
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
function like(s){if(!s)return;if(Array.isArray(collections.spotifyLikes))collections.spotifyLikes=collections.spotifyLikes.filter(id=>id!==s.id);collections.likes=collections.likes.includes(s.id)?collections.likes.filter(id=>id!==s.id):[...collections.likes,s.id];persist();render();syncHeart()}
function syncHeart(){const b=$('nowLike');if(b){b.textContent=collections.likes.includes(current)?'♥':'♡';b.classList.toggle('liked',collections.likes.includes(current));b.disabled=!current}}
function choose(v){view=v;$('search').value='';render();window.scrollTo(0,0)}
function createList(){const name=prompt('Playlist name');if(!name?.trim())return;const p={id:'p-'+Date.now()+'-'+Math.random(),name:name.trim(),ids:[]};collections.lists.push(p);persist();choose(p.id)}
function collectionUI(){const el=$('collections');if(!el)return;el.replaceChildren();function button(label,fn,selected=false){const b=document.createElement('button');b.textContent=label;b.onclick=fn;if(selected)b.classList.add('active');el.append(b);return b}button('All songs',()=>choose('all'),view==='all');button('♥ Liked Songs',()=>choose('likes'),view==='likes');for(const p of collections.lists){const b=button(p.name,()=>choose(p.id),view===p.id);const s=p.ids.map(id=>songs.find(x=>x.id===id)).find(x=>x&&(x.cover||x.artwork));if(s){const art=document.createElement('span');art.className='cover playlistCover';cover(art,s);b.prepend(art)}}button('+ Playlist',createList);const p=collections.lists.find(x=>x.id===view);if(p){button('Rename',()=>{const n=prompt('Playlist name',p.name);if(n?.trim()){p.name=n.trim();persist();render()}});button('Delete playlist',()=>{if(confirm('Delete playlist only?')){collections.lists=collections.lists.filter(x=>x!==p);persist();choose('all')}})}if(view!=='all')button('▶ Play',()=>{queue=scope().map(s=>s.id);load(scope()[0])});}
function songMenu(s){
 const actions=[{label:'Upload custom cover',fn:()=>customArt(s)},{label:'Edit metadata',fn:()=>editSong(s)},{label:'Choose album cover',fn:()=>openArtworkPicker(s)},{label:'Restore original embedded cover',fn:()=>restoreEmbeddedCover(s)},{label:'Undo last cover change',fn:()=>undoArtwork(s)},{label:s.coverLocked?'Unlock automatic cover repair':'Lock current cover',fn:()=>toggleCoverLock(s)}];
 for(const p of collections.lists)actions.push({label:(p.ids.includes(s.id)?'Remove from':'Add to')+' '+p.name,fn:()=>{p.ids=p.ids.includes(s.id)?p.ids.filter(id=>id!==s.id):[...p.ids,s.id];persist();render()}});
 actions.push({label:'Create playlist with song',fn:()=>{const name=prompt('Playlist name');if(name?.trim()){collections.lists.push({id:'p-'+Date.now()+'-'+Math.random(),name:name.trim(),ids:[s.id]});persist();render()}}});
 const answer=prompt(actions.map((x,i)=>i+'. '+x.label).join('\n'),'1');
 if(answer===null||!/^\d+$/.test(answer.trim()))return;actions[Number(answer)]?.fn()
}
if($('nowLike'))$('nowLike').onclick=()=>like(songs.find(s=>s.id===current));

// Migration of user-exported library data, separate from the audio import.
(()=>{
 const li=window.LibraryImport,sp=window.SpotifyConnect,dialog=$('importDialog'),source=$('importSource'),file=$('importData'),msg=$('importMessage'),preview=$('importPreview');
 if(!li||!dialog)return;
 const dataKey='pm-library-import-preview-v1',perPage=20;
 let draft=null,matches=[],page=0,working=false,notices=[],manualTrack=null,manualPage=0;
 const playable=()=>songs.filter(s=>!!s.buffer?.byteLength||(s.blob instanceof Blob&&s.blob.size>0));
 const links={
  'Spotify':['Request Account data from Spotify Privacy settings. Unzip the download and select YourLibrary.json and/or Playlist*.json.', 'https://www.spotify.com/account/privacy/', 'Spotify privacy settings'],
  'Apple Music':['In Music on Mac, choose File → Library → Export Library (XML), or export an individual playlist as XML or text.', 'https://support.apple.com/en-us/guide/music/mus27cd5060f/mac', 'Apple export instructions'],
  'YouTube Music':['Export YouTube and YouTube Music data with Google Takeout. Unzip it and choose music library songs.csv. Playlist CSVs may only contain video IDs; select the library CSV too.', 'https://takeout.google.com/', 'Google Takeout']
 };
 function help(){
  const [copy,href,label]=links[source.value];
  $('spotifyDirect').hidden=source.value!=='Spotify';
  const anchor=document.createElement('a');anchor.href=href;anchor.target='_blank';anchor.rel='noopener noreferrer';anchor.textContent=label;
  $('importHelp').replaceChildren(document.createTextNode(copy+' '),anchor,document.createTextNode(' · CSV/TSV with song titles and artists also accepted.'));
  file.accept=source.value==='Spotify'?'.json,.csv,.tsv,.txt':source.value==='Apple Music'?'.xml,.csv,.tsv,.txt':'.csv,.tsv,.txt';
 }
 function message(extra=''){msg.textContent=[...notices,extra].filter(Boolean).join('\n')}
 function lock(on){
  working=on;for(const id of ['importSource','importData','closeImport','importReplace','importFavorites','importPlaylists','importForget','importFilter','importRemember','connectSpotify','removeSpotifyData','spotifyExport','importTrackSearch','manualSearch','manualReplace','manualAll','manualClose','manualReset','manualSkip'])$(id).disabled=on;
  $('importApply').disabled=on||!matches.some(m=>m.song);
  $('importDownload').disabled=on||!matches.some(m=>!m.song);
  if(on){$('importPrev').disabled=true;$('importNext').disabled=true;$('manualPrev').disabled=true;$('manualNext').disabled=true}else {rows();if(manualTrack)showManualChoices()}
 }
 function searchText(t){return [t.title,t.artist,t.album].filter(Boolean).join(' ').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()}
 function rows(){
  const mode=$('importFilter').value,query=$('importTrackSearch').value.toLowerCase().trim().normalize('NFKD').replace(/\p{M}/gu,'');
  const terms=query.split(/\s+/).filter(Boolean);
  const shown=matches.filter(m=>(mode==='all'||(mode==='matched'?!!m.song:!m.song))&&terms.every(t=>searchText(m.track).includes(t)));
  const pages=Math.max(1,Math.ceil(shown.length/perPage));page=Math.min(page,pages-1);
  const list=$('importRows');list.replaceChildren();
  const localCount=playable().length;
  for(const m of shown.slice(page*perPage,(page+1)*perPage)){
   const r=document.createElement('div');r.className='importRow';r.setAttribute('role','listitem');
   const info=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small'),tag=document.createElement('span'),actions=document.createElement('div');
   title.textContent=m.track.title||('Video ID: '+m.track.id);
   sub.textContent=[m.track.artist||'Artist not included',m.track.album].filter(Boolean).join(' · ');
   info.append(title,sub);
   if(m.track.source==='Spotify'){const ref=spotifyAttribution(m.track.id);if(ref)info.append(ref)}
   if(m.song){const target=document.createElement('small');target.textContent='Local: '+m.song.name+(m.song.artist?' — '+m.song.artist:'');info.append(target)}
   else if(m.suggestions?.length){const target=document.createElement('small');target.textContent='Possible local file: '+m.suggestions[0].name+(m.suggestions[0].artist?' — '+m.suggestions[0].artist:'');info.append(target)}
   tag.className='matchStatus'+(m.song?' matched':'');tag.textContent=m.song?(m.manual?'Manual match':'Auto matched'):m.reason;
   actions.className='importRowActions';actions.append(tag);
   const choose=document.createElement('button');choose.className='matchButton';choose.textContent=m.song?'Change match':m.suggestions?.length?'Review match':'Match manually';choose.disabled=working||(!localCount&&!m.manual);
   choose.setAttribute('aria-label',choose.textContent+' for '+title.textContent);choose.onclick=()=>openManual(m);
   actions.append(choose);r.append(info,actions);list.append(r);
  }
  if(!shown.length){const r=document.createElement('div');r.className='importRow';r.textContent='No entries in this view. Try another search or filter.';list.append(r)}
  $('importPageNum').textContent=shown.length?((page*perPage+1)+'–'+Math.min((page+1)*perPage,shown.length)+' of '+shown.length):'0 entries';
  $('importPrev').disabled=working||page===0;$('importNext').disabled=working||page>=pages-1;
 }
 function update(){
  preview.hidden=!draft;
  $('spotifyExport').hidden=!draft?.spotifyDirect;
  const local=playable();
  matches=draft?li.matchTracks(draft.tracks,local,cleanSong,draft.manualMatches):[];
  const count=matches.filter(m=>m.song).length;
  $('importTotal').textContent=matches.length;$('importMatched').textContent=count;$('importUnmatched').textContent=matches.length-count;
  $('importLocalCount').textContent=local.length+' playable local song'+(local.length===1?'':'s')+' in this browser/app';
  const hint=$('importLocalHint');hint.hidden=!draft||!!count;
  hint.textContent=local.length===0?(draft?.spotifyDirect?'No local audio was found here. If your audio is in the installed iPhone app, export this Spotify list using Export for another device, then open the installed app and import the JSON.':'No local audio was found here. Save the preview, close it, and import audio files first.'):('Automatic matching found no matches. Search for a track and tap Match manually to link it to your local audio.');
  $('importApply').disabled=working||!count;$('importDownload').disabled=working||count===matches.length;
  if(!draft)closeManual();
  rows();
 }
 function setOverride(track,songId,replace){
  const map=li.readOverrides(draft.manualMatches);map.set(li.manualKey(track),{songId,replace});
  draft.manualMatches=[...map].map(([key,value])=>({key,...value}));
 }
 function resetOverride(track){
  const map=li.readOverrides(draft.manualMatches);map.delete(li.manualKey(track));
  draft.manualMatches=[...map].map(([key,value])=>({key,...value}));
 }
 function inheritOverrides(newDraft){
  try{
   const saved=JSON.parse(localStorage.getItem(dataKey)||'null');
   if(saved?.source===source.value){
    const keys=new Set(newDraft.tracks.map(li.manualKey));
    newDraft.manualMatches=[...li.readOverrides(saved.draft?.manualMatches)].filter(([k])=>keys.has(k)).map(([key,value])=>({key,...value}));
   }
  }catch{}
  return newDraft;
 }
 function closeManual(){manualTrack=null;$('manualMatchPanel').hidden=true}
 function openManual(m){
  if(working||!draft)return;
  manualTrack=m.track;manualPage=0;
  $('manualTrack').textContent=m.track.title||('Video ID: '+m.track.id);
  $('manualArtist').textContent=[m.track.artist,m.track.album].filter(Boolean).join(' · ');
  $('manualSearch').value=m.suggestions?.length?m.track.title||'':'';
  $('manualReplace').checked=m.manual&&m.song?!!m.manualReplace:true;
  $('manualReset').disabled=!li.readOverrides(draft.manualMatches).has(li.manualKey(m.track));
  $('manualMatchPanel').hidden=false;
  showManualChoices();
  $('manualMatchPanel').scrollIntoView({block:'nearest',behavior:'smooth'});
 }
 function showManualChoices(){
  if(!manualTrack)return;
  const m=matches.find(x=>li.manualKey(x.track)===li.manualKey(manualTrack));
  const preferred=[...(m?.song?[m.song]:[]),...(m?.suggestions||[])];
  const list=li.manualCandidates(manualTrack,playable(),cleanSong,$('manualSearch').value,preferred);
  const size=15,pages=Math.max(1,Math.ceil(list.length/size));manualPage=Math.max(0,Math.min(manualPage,pages-1));
  const display=$('manualCandidates');display.replaceChildren();
  for(const song of list.slice(manualPage*size,(manualPage+1)*size)){
   const b=document.createElement('button');b.className='manualChoice';b.disabled=working;
   const info=document.createElement('span'),title=document.createElement('strong'),sub=document.createElement('small'),action=document.createElement('span');
   title.textContent=song.name;sub.textContent=[song.artist||'Unknown artist',song.album].filter(Boolean).join(' · ');info.append(title,sub);
   action.textContent=m?.song?.id===song.id?'Selected':'Choose';
   b.append(info,action);b.onclick=()=>selectManual(song);
   display.append(b);
  }
  if(!list.length){const note=document.createElement('p');note.className='help';note.textContent=playable().length?'No results. Try a shorter title or Show all local songs.':'No playable local songs found in this browser/app.';display.append(note)}
  $('manualPageNum').textContent=list.length?((manualPage*size+1)+'–'+Math.min((manualPage+1)*size,list.length)+' of '+list.length):'0 results';
  $('manualPrev').disabled=working||manualPage===0;$('manualNext').disabled=working||manualPage>=pages-1;
 }
 function selectManual(song){
  if(working||!draft||!manualTrack)return;
  const track=manualTrack,k=li.manualKey(track),prior=li.readOverrides(draft.manualMatches);
  const other=matches.find(m=>li.manualKey(m.track)!==k&&prior.get(li.manualKey(m.track))?.songId===song.id);
  if(other){
   if(!confirm('This file is already manually linked to '+(other.track.title||'another entry')+'. Move the link to '+(track.title||'this entry')+' instead?'))return;
   setOverride(other.track,null,false);
  }
  setOverride(track,song.id,$('manualReplace').checked);
  closeManual();update();message('Linked '+(track.title||'imported track')+' to '+song.name+'. Tap Apply matched songs to save the changes.');
 }
 $('manualClose').onclick=closeManual;
 $('manualSearch').oninput=()=>{manualPage=0;showManualChoices()};
 $('manualAll').onclick=()=>{$('manualSearch').value='';manualPage=0;showManualChoices()};
 $('manualPrev').onclick=()=>{manualPage--;showManualChoices()};
 $('manualNext').onclick=()=>{manualPage++;showManualChoices()};
 $('manualReset').onclick=()=>{if(!manualTrack||working)return;resetOverride(manualTrack);closeManual();update();message('Automatic matching restored for this track.')};
 $('manualSkip').onclick=()=>{if(!manualTrack||working)return;setOverride(manualTrack,null,false);closeManual();update();message('Track skipped. You can change its match again before applying.')};
 function remember(){
  try{localStorage.setItem(dataKey,JSON.stringify({source:source.value,draft}));return true}catch{return false}
 }
 function restore(){
  try{
   const saved=JSON.parse(localStorage.getItem(dataKey)||'null');
   if(saved&&links[saved.source]&&Array.isArray(saved.draft?.tracks)&&Array.isArray(saved.draft?.groups)&&saved.draft.tracks.length<=30000){source.value=saved.source;draft=saved.draft}
  }catch{}
 }
 restore();
 $('importLibrary').onclick=()=>{
  if(!db||busy){status('Library is busy or still loading. Try again shortly.');return}
  help();update();message();dialog.showModal();
 };
 $('closeImport').onclick=()=>{if(!working){closeManual();dialog.close()}};
 dialog.addEventListener('cancel',e=>{if(working)e.preventDefault()});
 window.addEventListener('pageshow',e=>{if(e.persisted&&working&&!busy){lock(false);message('Sign-in not completed. You can connect again.')}});
 source.onchange=()=>{draft=null;notices=[];file.value='';page=0;$('importTrackSearch').value='';closeManual();help();update();message()};
 $('importTrackSearch').oninput=()=>{page=0;rows()};
 $('importFilter').onchange=()=>{page=0;rows()};
 $('importPrev').onclick=()=>{page=Math.max(0,page-1);rows()};
 $('importNext').onclick=()=>{page++;rows()};
 file.onchange=async()=>{
  if(working||!file.files.length)return;
  const files=Array.from(file.files),provider=source.value;
  draft=null;notices=[];page=0;$('importTrackSearch').value='';closeManual();update();lock(true);message('Reading selected files…');
  try{
   const parts=[];
   if(files.length>50)throw Error('Choose at most 50 files at a time.');
   for(const f of files){
    try{parts.push(await li.readFile(f,provider))}catch(e){notices.push(f.name+': '+(e.message||e))}
   }
   if(!parts.length){message('No music data imported. Check the file type and try again.');return}
   draft=inheritOverrides(li.combine(parts));
   notices.push(...new Set(draft.warnings));
   $('importFilter').value='all';$('importFavorites').value='marked';
   update();message('Review your matches before applying. '+draft.groups.filter(g=>g.kind==='playlist').length+' named playlist(s) found.');
  }catch(e){draft=null;update();message(e.message||String(e))}finally{file.value='';lock(false)}
 };
 $('importRemember').onclick=()=>{if(draft&&!working)message(remember()?'Preview saved on this device. Reopen Import library data after adding audio.':'Could not save the preview. Export an unmatched CSV instead.')};
 function download(content,mime,name){
  const u=URL.createObjectURL(new Blob([content],{type:mime}));const link=document.createElement('a');link.href=u;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);
 }
 $('spotifyExport').onclick=()=>{
  if(!draft?.spotifyDirect||working)return;
  const tracks=draft.tracks.map(t=>({track:t.title,artist:t.artist,primaryArtist:t.primary,album:t.album,uri:'spotify:track:'+t.id}));
  download(JSON.stringify({playlistmanagerSpotifyTransfer:1,tracks},null,2),'application/json','PlaylistManager-Spotify-LikedSongs.json');
 };
 $('importDownload').onclick=()=>{
  if(!matches.some(m=>!m.song))return;
  download(li.missingCSV(matches),'text/csv;charset=utf-8','unmatched-music.csv');
 };
 $('importForget').onclick=()=>{
  if(working)return;
  if(!confirm('Clear this migration preview? Already imported song details and playlists will stay.'))return;
  draft=null;matches=[];notices=[];file.value='';page=0;try{localStorage.removeItem(dataKey)}catch{}
  update();message('Preview cleared.');
 };
 $('importApply').onclick=async()=>{
  if(!draft||working||busy||!db)return;
  update();
  const matched=matches.filter(m=>m.song);
  if(!matched.length){message(playable().length?'No matches yet. Find an imported track and tap Match manually.':'No local audio in this browser/app. Import audio or export the Spotify list to your installed app.');return}
  closeManual();
  busy=true;lock(true);message('Saving matched songs…');
  let metaSaved=false,metaCount=0;
  try{
   const replacements=new Map(),idsByKey=new Map(),replace=$('importReplace').checked;
   for(const m of matched){
    idsByKey.set(m.track.key,m.song.id);
    // Keep the first entry when multiple source versions point to the same local audio.
    if(replacements.has(m.song.id))continue;
    const updated=li.updates(m.song,m.track,replace||m.manualReplace,cleanSong);
    replacements.set(m.song.id,li.recordServiceTransfer(m.song,updated,m.track));
   }
   const byId=new Map(songs.map(s=>[s.id,s]));
   const changedMetadata=n=>{const old=byId.get(n.id);return old&&(n.name!==old.name||n.artist!==old.artist||n.album!==old.album)};
   const newLinks=[...replacements.values()].filter(n=>n.spotifyTransfer?.id&&byId.get(n.id)?.spotifyTransfer?.id!==n.spotifyTransfer.id).length;
   const otherLinkChanged=n=>n.youtubeMusicId!==byId.get(n.id)?.youtubeMusicId||n.appleMusicId!==byId.get(n.id)?.appleMusicId;
   const otherLinks=[...replacements.values()].filter(otherLinkChanged).length;
   const changes=[...replacements.values()].filter(n=>changedMetadata(n)||n.spotifyTransfer?.id!==byId.get(n.id)?.spotifyTransfer?.id||otherLinkChanged(n));
   metaCount=changes.filter(changedMetadata).length;
   if(changes.length)await store(o=>{for(const n of changes)o.put(n)});
   metaSaved=true;
   const next={...collections,likes:[...collections.likes],lists:collections.lists.map(p=>({...p,ids:[...p.ids]}))};
   const favorites=$('importFavorites').value;
   const likeIds=favorites==='all'?[...idsByKey.values()]:favorites==='marked'?draft.groups.filter(g=>g.kind==='likes').flatMap(g=>g.keys.map(k=>idsByKey.get(k)).filter(Boolean)):[];
   const priorLikes=new Set(next.likes);
   next.likes=[...new Set([...next.likes,...likeIds])];
   const addedLikes=next.likes.filter(id=>!priorLikes.has(id));const newLikes=addedLikes.length;
   const sourceIds=new Set(matched.filter(m=>m.track.source==='Spotify'&&m.track.id).map(m=>m.song.id));
   const spotifyLikes=addedLikes.filter(id=>sourceIds.has(id));
   if(spotifyLikes.length)next.spotifyLikes=[...new Set([...(next.spotifyLikes||[]),...spotifyLikes])];
   let playlists=0;
   if($('importPlaylists').checked)for(const g of draft.groups.filter(g=>g.kind==='playlist')){
    const ids=[...new Set(g.keys.map(k=>idsByKey.get(k)).filter(Boolean))];if(!ids.length)continue;
    const importKey=source.value+'|'+g.name;
    let list=next.lists.find(p=>p.importKey===importKey);
    if(!list){list={id:'p-'+(crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random()),name:g.name,ids:[],importKey};next.lists.push(list)}
    list.ids=[...new Set([...list.ids,...ids])];playlists++;
   }
   const changedCollections=JSON.stringify(collections)!==JSON.stringify(next);
   if(changedCollections){localStorage.setItem('pm-collections',JSON.stringify(next));collections=next}
   const remembered=remember();
   await refresh();now(songs.find(s=>s.id===current));syncHeart();update();
   const done=metaCount+' song metadata record(s) updated · '+newLinks+' Spotify link(s) added · '+otherLinks+' other service link(s) added · '+newLikes+' new likes · '+playlists+' playlist(s) processed.';
   status('Library import complete. '+done);
   message(done+(remembered?' Preview saved on this device.':' Preview could not be saved; export the unmatched CSV before closing the app.'));
  }catch(e){
   await refresh().catch(()=>{});update();
   message((metaSaved?'Song metadata was saved; playlists or preview may not have saved. ':'No metadata changes were committed. ')+err(e));
  }finally{busy=false;lock(false)}
 };

 $('connectSpotify').onclick=async()=>{
  if(!sp||busy||working||!db)return;
  if(!navigator.onLine){message('Connect to the internet first.');return}
  if(!confirm('Allow a one-time, read-only Spotify Liked Songs import? This will open Spotify to authorize access. The app will not upload your audio files or change your Spotify account.'))return;
  lock(true);message('Opening Spotify authorization…');
  try{await sp.authorize(window)}catch(e){message(e.message||String(e));lock(false)}
 };
 $('removeSpotifyData').onclick=async()=>{
  if(working||busy||!db)return;
  if(!confirm('Remove the saved Spotify preview, tracked metadata and source links transferred to local songs, and favorites added by tracked Spotify imports? Original audio, pre-existing likes, and later manual metadata edits will stay.'))return;
  busy=true;lock(true);message('Removing direct Spotify import data…');
  try{
   const changes=songs.filter(s=>s.spotifyTransfer).map(li.removeSpotifyTransfer);
   if(changes.length)await store(o=>{for(const s of changes)o.put(s)});
   const directLikes=new Set(Array.isArray(collections.spotifyLikes)?collections.spotifyLikes:[]);
   const next={...collections,likes:collections.likes.filter(id=>!directLikes.has(id))};delete next.spotifyLikes;
   localStorage.setItem('pm-collections',JSON.stringify(next));collections=next;
   try{const saved=JSON.parse(localStorage.getItem(dataKey)||'null');if(saved?.source==='Spotify')localStorage.removeItem(dataKey)}catch{}
   if(source.value==='Spotify'&&draft){draft=null;page=0;notices=[];closeManual()}
   await refresh();now(songs.find(s=>s.id===current));update();
   message('Tracked Spotify import data removed. You can revoke authorization from your Spotify account permissions.');
  }catch(e){await refresh().catch(()=>{});message('Could not finish removing Spotify data: '+err(e))}
  finally{busy=false;lock(false)}
 };
 async function restoreSpotifyCallback(){
  if(!sp)return;
  let callback;
  try{callback=sp.takeCallback(window)}catch{callback={error:'Unable to restore Spotify sign-in. Open the website in a normal browser tab and try again.'}}
  if(!callback)return;
  // Remove any OAuth callback that an older release's service worker may have cached.
  if('caches' in window)(async()=>{try{for(const name of await caches.keys()){if(!name.startsWith('playlistmanager'))continue;const c=await caches.open(name);for(const req of await c.keys()){const u=new URL(req.url);if(['code','state','error','error_description'].some(k=>u.searchParams.has(k)))await c.delete(req)}}}catch{}})();
  source.value='Spotify';draft=null;notices=[];page=0;$('importTrackSearch').value='';closeManual();help();update();
  dialog.showModal();lock(true);
  try{
   if(callback.error)throw Error(callback.error);
   message('Connecting to Spotify…');
   const data=await sp.readLiked(callback,p=>{
    message(p.retryAfter?'Spotify is rate limiting requests. Retrying in '+p.retryAfter+' seconds…':'Reading Liked Songs: '+p.scanned+(p.total!==null?' / '+p.total:'')+'…');
   });
   if(!await libraryReady)throw Error('Your local library could not be loaded. Refresh and reconnect.');
   if(!data.items.length){message('No importable Liked Songs were returned by Spotify.');return}
   const parsed=li.parseText(JSON.stringify({playlistmanagerSpotifyTransfer:1,items:data.items}),'Spotify','SpotifyLikedSongs.json');
   draft=inheritOverrides(li.combine([parsed]));
   $('importFilter').value='all';$('importFavorites').value='marked';$('importReplace').checked=false;
   if(data.skipped)notices.push(data.skipped+' unavailable or local-only Spotify entries were skipped.');
   update();message('Spotify authorization complete. Review matches and apply, or export this list to use in the installed app. Access token discarded.');
  }catch(e){draft=null;update();message(e.message||String(e))}finally{lock(false)}
 }
 help();
 restoreSpotifyCallback();
})();
