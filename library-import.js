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
 const id=find('Video ID','Spotify URI','Track URI','URI','Track ID','Spotify Track ID','URL');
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
  const id=val(el,'Track ID');const t=track(val(el,'Name'),val(el,'Artist'),val(el,'Album'),'','Apple Music');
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
function matchTracks(imported,local,cleanSong=s=>s){
 const index=new Map();
 for(const s of local){
  const cleaned=cleanSong(s);
  for(const variant of [s,cleaned]){
   const t=norm(variant.name),a=norm(variant.artist);
   if(!t||!a||a==='unknownartist')continue;
   const k=t+'|'+a;
   if(!index.has(k))index.set(k,new Map());
   index.get(k).set(s.id,s);
  }
 }
 return imported.map(t=>{
  if(!t.title||!t.artist)return {track:t,reason:t.title?'Artist missing':'Title missing'};
  const choices=new Map();
  for(const ar of [t.artist,t.primary]){
   if(!ar)continue;
   for(const [id,s] of index.get(norm(t.title)+'|'+norm(ar))||[])choices.set(id,s);
  }
  let candidates=[...choices.values()];
  if(candidates.length>1&&t.album){const album=candidates.filter(s=>norm(s.album)===norm(t.album));if(album.length)candidates=album}
  if(candidates.length===1)return {track:t,song:candidates[0]};
  return {track:t,reason:candidates.length?'Multiple possible matches':'No matching local audio'};
 });
}
function updates(s,t,replace,cleanSong=s=>s){
 const original=cleanSong(s),next={...s};
 if(replace&&t.title)next.name=t.title;
 if(t.artist&&(replace||!s.artist||norm(s.artist)==='unknownartist')){next.artist=t.artist;if(!replace&&original.name&&original.name!==s.name)next.name=original.name}
 if(t.album&&(replace||!s.album))next.album=t.album;
 return next;
}
// Record only the fields altered by a direct user-requested transfer, so deletion
// restores their previous local values without overwriting later manual edits.
function recordSpotifyTransfer(old,next,t){
 if(!/^[A-Za-z0-9]{22}$/.test(t.id||''))return next;
 const previous=old.spotifyTransfer,fields={...(previous?.fields||{})};
 let changed=false;
 for(const f of ['name','artist','album'])if(old[f]!==next[f]){
  const prior=fields[f];
  fields[f]={before:prior&&old[f]===prior.applied?prior.before:old[f],applied:next[f]};
  changed=true;
 }
 return changed?{...next,spotifyTransfer:{id:t.id,fields}}:next;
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
function csvValue(x){let s=String(x??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
function missingCSV(matches){return '\uFEFF'+[['Title','Artist','Album','Source','Track ID','Status'],...matches.filter(m=>!m.song).map(({track:t,reason})=>[t.title,t.artist,t.album,t.source,t.id,reason])].map(r=>r.map(csvValue).join(',')).join('\r\n')}
root.LibraryImport={parseText,readFile,combine,matchTracks,updates,missingCSV,recordSpotifyTransfer,removeSpotifyTransfer};
if(typeof module!=='undefined'&&module.exports)module.exports=root.LibraryImport;
})(typeof globalThis!=='undefined'?globalThis:window);
