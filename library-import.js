// User-selected music library data only. No network requests or audio downloads.
(function(root){
'use strict';
const MAX_TRACKS=30000, MAX_FILE=25*1024*1024;
const clean=v=>typeof v==='string'?v.trim().slice(0,1000):'';
const artistText=v=>Array.isArray(v)?v.map(a=>clean(typeof a==='string'?a:a?.name)).filter(Boolean).join(', '):clean(v);
const norm=v=>clean(v).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
const key=t=>[norm(t.title),norm(t.artist),norm(t.album),t.id||''].join('|');
const header=v=>norm(v);
const idOf=(v,source)=>{
 const s=clean(v);
 if(source==='Spotify'){const m=s.match(/^(?:spotify:track:|https:\/\/open\.spotify\.com\/track\/)?([A-Za-z0-9]{22})(?:\?.*)?$/);return m?m[1]:''}
 if(source==='YouTube Music'){const m=s.match(/^(?:https:\/\/(?:www\.|music\.)?youtube\.com\/watch\?v=)?([\w-]{11})(?:[&?].*)?$/);return m?m[1]:''}
 if(source==='Apple Music'){
  try{
   const u=new URL(s);
   if(u.protocol!=='https:'||u.hostname!=='music.apple.com'||u.username||u.password||u.port)return '';
   const parts=u.pathname.split('/').filter(Boolean), kind=['album','song'].includes(parts[0])?parts[0]:parts[1], last=parts[parts.length-1];
   const id=kind==='song'?last:kind==='album'?u.searchParams.get('i'):'';
   return /^[0-9]{1,20}$/.test(id||'')?id:'';
  }catch{return ''}
 }
 return '';
};
function track(title,artist,album,id,source,primary){
 title=clean(title);artist=artistText(artist);album=clean(album);id=idOf(id,source);
 if(!title&&!id)return null;
 return {title,artist,album,id,source,primary:clean(primary)};
}
function result(){return {tracks:[],groups:[],warnings:[]}}
function addGroup(out,name,kind,tracks){
 tracks=tracks.filter(Boolean);
 if(!tracks.length)return;
 if(out.tracks.length+tracks.length>MAX_TRACKS)throw Error('Too many entries. Import fewer files at once (maximum 30,000 entries).');
 out.tracks.push(...tracks);out.groups.push({name:clean(name)||'Imported playlist',kind,tracks});
}
function spotifyTrack(item){
 const t=item?.track && typeof item.track==='object'?item.track:item;
 if(!t||typeof t!=='object'||t.episode||t.type&&t.type!=='track'||t.entityType&&!/track|song/i.test(t.entityType))return null;
 const uri=t.uri||t.trackUri||t.spotifyTrackUri||t.spotify_uri||t.entityUri||t.external_urls?.spotify||t.id;
 if(typeof uri==='string'&&/^spotify:(?!track:)/.test(uri))return null;
 const ar=t.artists||t.artist||t.artistName||t.creator||t.creatorName;
 return track(t.trackName||t.name||t.title||t.entityName||t.track,ar,t.albumName||t.album?.name||t.album||t.albumShowName,uri,'Spotify',Array.isArray(ar)?ar[0]?.name||ar[0]:t.primaryArtist||'');
}
function parseSpotify(s){
 const data=JSON.parse(s),out=result();
 if(data?.playlistmanagerSpotifyTransfer===1)out.spotifyDirect=true;
 if(Array.isArray(data))addGroup(out,'Spotify import','library',data.map(spotifyTrack));
 else if(data&&typeof data==='object'){
  if(Array.isArray(data.tracks))addGroup(out,'Spotify Liked Songs','likes',data.tracks.map(spotifyTrack));
  if(Array.isArray(data.items))addGroup(out,'Spotify Liked Songs','likes',data.items.map(spotifyTrack));
  if(Array.isArray(data.playlists))for(const p of data.playlists){if(!p||!Array.isArray(p.items||p.tracks))continue;addGroup(out,p.name||p.playlistName,'playlist',(p.items||p.tracks).map(spotifyTrack))}
 }
 if(!out.tracks.length)throw Error('No songs found. Choose YourLibrary.json or a Spotify Playlist*.json export (not streaming history).');
 return out;
}
function delimited(s){
 s=s.replace(/^\uFEFF/,'');
 const first=s.split(/\r?\n/,1)[0], sep=first.includes('\t')?'\t':',';
 const rows=[];let row=[],field='',quoted=false,closed=false;
 function cell(){row.push(field);field='';closed=false}
 function line(){cell();if(row.some(x=>x.trim()))rows.push(row);row=[];if(rows.length>MAX_TRACKS+1)throw Error('File contains more than 30,000 rows.')}
 for(let i=0;i<s.length;i++){
  const ch=s[i];
  if(quoted){if(ch==='"'){if(s[i+1]==='"'){field+='"';i++}else{quoted=false;closed=true}}else field+=ch;continue}
  if(ch==='"'&&!field&&!closed){quoted=true;continue}
  if(ch===sep){cell();continue}
  if(ch==='\n'||ch==='\r'){if(ch==='\r'&&s[i+1]==='\n')i++;line();continue}
  if(closed&&ch!==' ')throw Error('Invalid quoted field in CSV/TSV.');
  if(!closed)field+=ch;
 }
 if(quoted)throw Error('Unclosed quoted field in CSV/TSV.');
 if(field||row.length)line();
 return rows;
}
function parseTable(s,source,filename){
 const rows=delimited(s),out=result();
 if(rows.length<2)throw Error('The table has no song rows.');
 const h=rows.shift().map(header);
 const find=(...names)=>names.map(header).map(x=>h.indexOf(x)).find(i=>i>=0)??-1;
 const title=find('Song Title','Track Name','Track Title','Track','Title','Name','Song');
 const artist=find('Artist Name','Artist Name 1','Artist Names','Artists','Artist','Artist(s)','Artists Names','Track Artist','Track Artists','Performer');
 const artistFields=h.map((v,i)=>/^artistname\d+$/.test(v)?i:-1).filter(i=>i>=0);
 const album=find('Album Title','Album Name','Album','Collection Name');
 const id=source==='Apple Music'?find('Apple Music URL','Song URL','Track URL','URL'):find('Video ID','Spotify URI','Track URI','URI','Track ID','Spotify Track ID','URL');
 if(title<0&&!(source==='YouTube Music'&&id>=0))throw Error('Missing song title column. Choose a music library export or a CSV with Title, Artist and Album columns.');
 const list=rows.map(r=>{
  const a=artistFields.length?artistFields.map(i=>r[i]).filter(Boolean):r[artist];
  return track(r[title],a,r[album],r[id],source,Array.isArray(a)?a[0]:'');
 });
 let name=filename.replace(/\.[^.]+$/,'').replace(/[-_]videos$/i,'').trim();
 const isLiked=source==='Spotify'&&/liked|your.?library|saved.?tracks/i.test(name);
 const kind=isLiked?'likes':/^(music library songs|library|songs)$/i.test(name)?'library':'playlist';
 addGroup(out,isLiked?'Spotify Liked Songs':name,kind,list);
 if(!out.tracks.length)throw Error('No valid songs or video IDs in this file.');
 if(title<0)out.warnings.push('This file contains video IDs without titles. Select the YouTube Music library songs CSV too, or export a CSV with song titles and artists.');
 return out;
}
function parseApple(s){
 if(typeof DOMParser==='undefined')throw Error('Apple XML import requires a browser.');
 const doc=new DOMParser().parseFromString(s,'application/xml');
 if(doc.querySelector('parsererror')||doc.documentElement.tagName!=='plist')throw Error('Invalid Apple Music library XML.');
 function get(el,k){if(!el||el.tagName!=='dict')return null;const children=Array.from(el.children);for(let i=0;i+1<children.length;i+=2)if(children[i].tagName==='key'&&children[i].textContent===k)return children[i+1];return null}
 const val=(el,k)=>get(el,k)?.textContent||'';
 const top=doc.documentElement.firstElementChild, dict=get(top,'Tracks'),out=result(), map=new Map();
 if(!dict)throw Error('This XML does not contain an Apple Music Tracks dictionary.');
 for(const el of dict.children){
  if(el.tagName!=='dict'||get(el,'Podcast')?.tagName==='true'||get(el,'Has Video')?.tagName==='true')continue;
  const id=val(el,'Track ID');const t=track(val(el,'Name'),val(el,'Artist'),val(el,'Album'),val(el,'Apple Music URL')||val(el,'Location'),'Apple Music');
  if(id&&t)map.set(id,t);
  if(map.size>MAX_TRACKS)throw Error('The library contains more than 30,000 tracks. Export individual playlists.');
 }
 addGroup(out,'Apple Music Library','library',[...map.values()]);
 const playlists=get(top,'Playlists');
 if(playlists)for(const p of playlists.children){
  if(get(p,'Master')?.tagName==='true'||get(p,'Folder')?.tagName==='true'||get(p,'Distinguished Kind')?.textContent==='1')continue;
  const items=get(p,'Playlist Items');if(!items)continue;
  const name=val(p,'Name');
  addGroup(out,name,/^(favorite|favourite|liked) songs$/i.test(name)?'likes':'playlist',Array.from(items.children,e=>map.get(val(e,'Track ID'))));
 }
 if(!out.tracks.length)throw Error('No song information in this Apple Music export.');
 return out;
}
function parseText(s,source,filename){
 if(source==='Spotify'&&/\.json$/i.test(filename))return parseSpotify(s);
 if(source==='Apple Music'&&/\.xml$/i.test(filename))return parseApple(s);
 if(/\.(csv|tsv|txt)$/i.test(filename))return parseTable(s,source,filename);
 throw Error('Unsupported file type. Extract the archive and choose a supported JSON, XML, CSV or text file.');
}
async function readFile(file,source){
 if(file.size>MAX_FILE)throw Error('File exceeds the 25 MB import limit.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
 return parseText(new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/,''),source,file.name);
}
function combine(parts){
 const out=result(),known=new Map();
 if(parts.some(p=>p.spotifyDirect))out.spotifyDirect=true;
 for(const p of parts)for(const t of p.tracks)if(t.id&&t.title)known.set(t.source+'|'+t.id,t);
 const seen=new Map(),groups=new Map();let count=0;
 for(const p of parts){
  out.warnings.push(...p.warnings);
  for(const g of p.groups){
   const gkey=g.kind+'|'+g.name,group=groups.get(gkey)||{name:g.name,kind:g.kind,keys:[],seen:new Set()};
   for(let t of g.tracks){
    if(!t.title&&t.id)t=known.get(t.source+'|'+t.id)||t;
    const k=key(t);
    if(!seen.has(k)){seen.set(k,t);if(seen.size>MAX_TRACKS)throw Error('Combined library exceeds 30,000 different songs.')}
    if(!group.seen.has(k)){group.seen.add(k);group.keys.push(k);if(++count>MAX_TRACKS*3)throw Error('Too many playlist entries. Import fewer playlists at once.')}
   }
   groups.set(gkey,group);
  }
 }
 out.tracks=[...seen].map(([key,t])=>({...t,key}));
 out.groups=[...groups.values()].map(({name,kind,keys})=>({name,kind,keys}));
 return out;
}
// Normalize filename noise without collapsing meaningful versions such as live or remix.
function titleVariants(value){
 const plain=clean(value);
 const withoutExt=plain.replace(/\.(?:mp3|m4a|aac|flac|wav|ogg|opus|aiff|alac)$/i,'').trim();
 const withoutNoise=withoutExt
  .replace(/^\s*(?:0\d{1,2}\s+|\d{1,3}\s*[-._)]\s*)/,'')
  .replace(/\s*[\[(](?:official(?: music)?(?: audio| video)?|music video|audio|video|lyrics?|lyric video|visualizer|hd|4k)[^\])]*[\])]/gi,'')
  .replace(/\s+[-–—]\s+(?:official(?: music)?(?: audio| video)?|music video|lyrics?|visualizer|audio|video)$/i,'').trim();
 return [...new Set([plain,withoutExt,withoutNoise].map(norm).filter(Boolean))];
}
const manualKey=t=>t.source+'|'+(t.id?'id:'+t.id:'key:'+(t.key||key(t)));
function readOverrides(entries){
 const map=new Map();
 for(const e of Array.isArray(entries)?entries:[]){
  if(!e||typeof e.key!=='string'||(e.songId!==null&&typeof e.songId!=='string'&&typeof e.songId!=='number'))continue;
  map.set(e.key,{songId:e.songId,replace:!!e.replace});
 }
 return map;
}
function matchTracks(imported,local,cleanSong=s=>s,overrides=[]){
 const index=new Map(),byTitle=new Map(),byId=new Map(local.map(s=>[s.id,s])),bySource=new Map(),manual=readOverrides(overrides);
 function add(map,k,s){if(!map.has(k))map.set(k,new Map());map.get(k).set(s.id,s)}
 for(const s of local){
  const cleaned=cleanSong(s);
  if(s.spotifyTransfer?.id)add(bySource,'Spotify|'+s.spotifyTransfer.id,s);
  if(s.youtubeMusicId)add(bySource,'YouTube Music|'+s.youtubeMusicId,s);
  if(s.appleMusicId)add(bySource,'Apple Music|'+s.appleMusicId,s);
  for(const variant of [s,cleaned]){
   const a=norm(variant.artist);
   for(const t of titleVariants(variant.name)){
    add(byTitle,t,s);
    if(a&&a!=='unknownartist')add(index,t+'|'+a,s);
   }
  }
 }
 const matches=imported.map(t=>{
  const k=manualKey(t),override=manual.get(k);
  if(override){
   if(override.songId===null)return {track:t,reason:'Skipped by you',manual:true};
   const song=byId.get(override.songId);
   if(song)return {track:t,song,manual:true,manualReplace:override.replace};
   return {track:t,reason:'Previously linked audio is missing',manual:true};
  }
  if(t.id){
   const sourceHits=[...(bySource.get(t.source+'|'+t.id)||new Map()).values()];
   if(sourceHits.length===1)return {track:t,song:sourceHits[0]};
  }
  const exact=new Map(),suggested=new Map();
  for(const title of titleVariants(t.title)){
   for(const [id,s] of byTitle.get(title)||[])suggested.set(id,s);
   for(const ar of [t.artist,t.primary]){
    const a=norm(ar);
    if(!a||a==='unknownartist')continue;
    for(const [id,s] of index.get(title+'|'+a)||[])exact.set(id,s);
   }
  }
  let candidates=[...exact.values()];
  if(candidates.length>1&&t.album){const album=candidates.filter(s=>norm(s.album)===norm(t.album));if(album.length)candidates=album}
  if(candidates.length===1)return {track:t,song:candidates[0]};
  const suggestions=[...new Map([...exact,...suggested]).values()];
  if(candidates.length>1)return {track:t,reason:'Multiple possible matches',suggestions};
  if(suggestions.length)return {track:t,reason:'Title match — review',suggestions};
  if(!t.title)return {track:t,reason:'Title missing'};
  if(!t.artist)return {track:t,reason:'Artist missing'};
  return {track:t,reason:'No matching local audio'};
 });
 // Never silently overwrite a single local file with two different imported tracks.
 // A deliberate manual assignment wins over automatic matches; conflicting automatic matches require review.
 const claims=new Map();
 for(const m of matches)if(m.song){if(!claims.has(m.song.id))claims.set(m.song.id,[]);claims.get(m.song.id).push(m)}
 for(const entries of claims.values()){
  const identities=new Set(entries.map(m=>manualKey(m.track)));
  if(identities.size<=1)continue;
  const manualIds=new Set(entries.filter(m=>m.manual).map(m=>manualKey(m.track)));
  const winner=manualIds.size===1?[...manualIds][0]:null;
  for(const m of entries)if(manualKey(m.track)!==winner){
   m.suggestions=[m.song,...(m.suggestions||[])];delete m.song;m.reason='Already linked to another import';
  }
 }
 return matches;
}
function manualCandidates(t,local,cleanSong=s=>s,query='',preferred=[]){
 const titles=new Set(titleVariants(t.title)),artists=new Set([norm(t.artist),norm(t.primary)].filter(Boolean));
 const tokens=clean(query).split(/\s+/).map(norm).filter(Boolean),preferredIds=new Set(preferred.map(s=>s.id));
 return local.map(s=>{
  const c=cleanSong(s),all=[s.name,s.artist,s.album,c.name,c.artist].map(norm).join(' ');
  if(tokens.some(v=>!all.includes(v)))return null;
  const exact=[...titleVariants(s.name),...titleVariants(c.name)].some(v=>titles.has(v));
  const artist=[norm(s.artist),norm(c.artist)].some(v=>v&&artists.has(v));
  const score=(preferredIds.has(s.id)?100:0)+(exact?40:0)+(artist?15:0);
  return {song:s,score};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||String(a.song.name).localeCompare(String(b.song.name))).map(x=>x.song);
}
function updates(s,t,replace,cleanSong=s=>s){
 const original=cleanSong(s),next={...s};
 if(replace&&t.title)next.name=t.title;
 if(replace&&t.title!&&!s.titleEdited) {
     next.name=t.title;
 }
 if(t.artist&&(replace||!s.artist||norm(s.artist)==='unknownartist')){next.artist=t.artist;if(!replace&&original.name&&original.name!==s.name&&!s.titleEdited)next.name=original.name}
 if(t.album&&(replace||!s.album))next.album=t.album;
 return next;
}
// Record the source link for every applied Spotify match, even when the metadata
// already agrees. Track only altered fields for safe removal of imported data.
function recordSpotifyTransfer(old,next,t){
 if(!/^[A-Za-z0-9]{22}$/.test(t.id||''))return next;
 const previous=old.spotifyTransfer,fields={...(previous?.fields||{})};
 let changed=false;
 for(const f of ['name','artist','album'])if(old[f]!==next[f]){
  const prior=fields[f];
  fields[f]={before:prior&&old[f]===prior.applied?prior.before:old[f],applied:next[f]};
  changed=true;
 }
 return changed||previous?.id!==t.id?{...next,spotifyTransfer:{id:t.id,fields}}:next;
}
function removeSpotifyTransfer(song){
 const transfer=song.spotifyTransfer;
 if(!transfer)return song;
 const next={...song};
 for(const f of ['name','artist','album']){
  const entry=transfer.fields?.[f];
  if(entry&&next[f]===entry.applied){if(entry.before===undefined)delete next[f];else next[f]=entry.before}
 }
 delete next.spotifyTransfer;
 return next;
}
// Exact source identifiers are stored only when the user applies an import.
function recordServiceTransfer(old,next,t){
 if(t.source==='Spotify')return recordSpotifyTransfer(old,next,t);
 if(t.source==='YouTube Music'&&/^[A-Za-z0-9_-]{11}$/.test(t.id||''))return {...next,youtubeMusicId:t.id};
 if(t.source==='Apple Music'&&/^[0-9]{1,20}$/.test(t.id||''))return {...next,appleMusicId:t.id};
 return next;
}
// SERVICE LINKS
// Keep search text separate from URL encoding, so it can be reused in a web search.
function songSearchText(song) {
 const title = String(song.name || '').trim();
 const artist = String(song.artist || '').trim();
 return [title, /^unknown(?: artist)?$/i.test(artist) ? '' : artist]
  .filter(Boolean).join(' ');
}

function encodeQuery(text) {
 // Replace malformed UTF-16 before encoding spaces, ampersands, and Unicode.
 return encodeURIComponent(new TextDecoder().decode(new TextEncoder().encode(text)));
}

// A browser search avoids the Apple/YouTube Music search paths that can lose
// their query when an installed iOS app handles a universal link.
function webTrackSearch(service, song) {
 const site = service === 'Apple Music'
  ? 'site:music.apple.com'
  : 'site:music.youtube.com/watch';
 return 'https://www.google.com/search?q=' +
  encodeQuery([site, songSearchText(song)].filter(Boolean).join(' '));
}

// Validate shared HTTPS track links. Never store or open arbitrary URLs.
// A manual ID is separate from an imported source ID, so removing the manual
// override restores the original import rather than deleting imported data.
function manualTrackId(service, value) {
 try {
  const url = new URL(String(value).trim());
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  if (service === 'Apple Music') return idOf(url.href, service);
  if (service === 'YouTube Music') {
   const allowed = ['music.youtube.com', 'www.youtube.com', 'youtube.com', 'm.youtube.com'];
   const id = allowed.includes(url.hostname) && url.pathname === '/watch'
    ? url.searchParams.get('v')
    : url.hostname === 'youtu.be' ? url.pathname.slice(1) : '';
   return /^[A-Za-z0-9_-]{11}$/.test(id || '') ? id : '';
  }
 } catch {}
 return '';
}

const manualFields = {
 'Apple Music': 'manualAppleMusicId',
 'YouTube Music': 'manualYoutubeMusicId'
};

// Return a NEW song object: only its manually saved link changes.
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

function manualServiceUrl(song, service) {
 const field = Object.prototype.hasOwnProperty.call(manualFields, service) ? manualFields[service] : '';
 const id = song?.[field];
 if (service === 'Apple Music' && /^[0-9]{1,20}$/.test(id || ''))
  return 'https://music.apple.com/us/song/' + id;
 if (service === 'YouTube Music' && /^[A-Za-z0-9_-]{11}$/.test(id || ''))
  return 'https://music.youtube.com/watch?v=' + id;
 return '';
}

// Exact imported identifiers and catalog searches are deliberately distinct.
function spotifyDestination(song) {
 if (!song) return null;
 const id = song.spotifyTransfer?.id;
 if (/^[A-Za-z0-9]{22}$/.test(id || ''))
  return {url: 'https://open.spotify.com/track/' + id, linked: true};
 const q = encodeQuery(songSearchText(song));
 return {url: 'https://open.spotify.com/search' + (q ? '/' + q : ''), linked: false};
}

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
function csvValue(x){let s=String(x??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function missingCSV(matches){return '\uFEFF'+[['Title','Artist','Album','Source','Track ID','Status'],...matches.filter(m=>!m.song).map(({track:t,reason})=>[t.title,t.artist,t.album,t.source,t.id,reason])].map(r=>r.map(csvValue).join(',')).join('\r\n')}
root.LibraryImport={parseText,readFile,combine,matchTracks,manualKey,readOverrides,manualCandidates,titleVariants,updates,missingCSV,recordSpotifyTransfer,removeSpotifyTransfer,spotifyDestination,serviceDestinations,recordServiceTransfer,setManualServiceLink,manualServiceUrl};
if(typeof module!=='undefined'&&module.exports)module.exports=root.LibraryImport;
})(typeof globalThis!=='undefined'?globalThis:window);
