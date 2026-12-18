// Artwork selection, preservation and embedded MP4 cover extraction.
(function(root){
'use strict';
const norm=v=>String(v||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const knownArtist=s=>{const a=norm(s);return a&&a!=='unknownartist'?a:''};
const trimFeature=v=>String(v||'').replace(/\s*[\[(](?:feat\.?|ft\.?|featuring)[^\])]*[\])]/gi,'');
function artistKeys(value){
 const raw=String(value||'').trim();
 if(!knownArtist(raw))return [];
 const primary=raw.split(/\s*(?:,|\s+&\s+|\s+and\s+|\s+feat\.?\s+|\s+ft\.?\s+)\s*/i).filter(Boolean)[0];
 return [...new Set([norm(raw),norm(primary)].filter(Boolean))];
}
function artworkMatches(r,s){
 const title=norm(r.trackName)===norm(s.name)||norm(trimFeature(r.trackName))===norm(trimFeature(s.name));
 const fullArtist=knownArtist(s.artist),resultArtist=knownArtist(r.artistName);
 // Only exact normalized artist credits count toward automatic installation.
 const artist=!!fullArtist&&!!resultArtist&&fullArtist===resultArtist;
 const related=artistKeys(s.artist).some(v=>artistKeys(r.artistName).includes(v));
 const album=!!norm(s.album)&&norm(r.collectionName)===norm(s.album);
 return {title,artist,related,album};
}
function rankArtwork(results,s){
 const map=new Map();
 for(const r of Array.isArray(results)?results:[]){
  if(!r||typeof r.artworkUrl100!=='string'||!/^https:\/\//.test(r.artworkUrl100))continue;
  const m=artworkMatches(r,s),score=(m.title?40:0)+(m.artist?30:m.related?12:0)+(m.album?60:0);
  const key=norm(r.collectionName)+'|'+norm(r.artistName)+'|'+r.artworkUrl100;
  const candidate={r,...m,score};
  const prev=map.get(key);if(!prev||score>prev.score)map.set(key,candidate);
 }
 return [...map.values()].sort((a,b)=>b.score-a.score);
}
function automaticArtwork(results,s){
 // No fuzzy or first-result selection. Do not replace known album art with a single.
 if(!knownArtist(s.artist)||!norm(s.name))return null;
 let hits=rankArtwork(results,s).filter(x=>x.title&&x.artist);
 if(norm(s.album))hits=hits.filter(x=>x.album);
 if(!hits.length)return null;
 // Even exact track/artist results from different releases need manual review.
 const releases=new Set(hits.map(x=>norm(x.r.collectionName)||x.r.artworkUrl100));
 const artworkURLs=new Set(hits.map(x=>x.r.artworkUrl100));
 if(releases.size!==1||artworkURLs.size!==1)return null;
 return hits[0].r;
}
const coverFields=['customCover','artworkCache','artwork','coverMode','coverLocked'];
function snapshotCover(s){
 const snapshot={};
 for(const f of coverFields)if(Object.prototype.hasOwnProperty.call(s,f))snapshot[f]=s[f];
 return snapshot;
}
function selectCover(s,patch){
 return {...s,...patch,artworkHistory:snapshotCover(s)};
}
function undoCover(s){
 if(!s.artworkHistory)return null;
 const next={...s},previous=snapshotCover(s);
 for(const f of coverFields)delete next[f];
 Object.assign(next,s.artworkHistory);next.artworkHistory=previous;
 return next;
}
function embeddedM4aCover(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<16)return null;
 const view=new DataView(buffer),len=buffer.byteLength;
 function four(p){if(p+4>len)return '';return String.fromCharCode(view.getUint8(p),view.getUint8(p+1),view.getUint8(p+2),view.getUint8(p+3))}
 function boxes(start,end){
  const out=[];let p=start;
  while(p+8<=end){
   let size=view.getUint32(p),head=8;const type=four(p+4);
   if(size===1){if(p+16>end)break;const n=view.getBigUint64(p+8);if(n>BigInt(Number.MAX_SAFE_INTEGER))break;size=Number(n);head=16}
   if(size===0)size=end-p;
   if(size<head||p+size>end)break;
   out.push({type,start:p+head,end:p+size});p+=size;
  }
  return out;
 }
 function searchBox(start,end,depth){
  if(depth>8)return null;
  for(const box of boxes(start,end)){
   if(box.type==='covr'){
    for(const data of boxes(box.start,box.end)){
     if(data.type!=='data'||data.end-data.start<12)continue;
     const format=view.getUint32(data.start)&0xffffff,p=data.start+8,n=data.end-p;
     if(n<4||n>5000000)continue;
     const jpeg=format===13&&view.getUint8(p)===255&&view.getUint8(p+1)===216;
     const png=format===14&&view.getUint32(p)===0x89504e47;
     if(jpeg||png)return {cover:buffer.slice(p,data.end),coverType:jpeg?'image/jpeg':'image/png'};
    }
   }
   if(['moov','udta','meta','ilst'].includes(box.type)){
    const offset=box.start+(box.type==='meta'?4:0);
    if(offset<=box.end){const hit=searchBox(offset,box.end,depth+1);if(hit)return hit}
   }
  }
  return null;
 }
 try{return searchBox(0,len,0)}catch{return null}
}
root.ArtworkTools={artworkMatches,rankArtwork,automaticArtwork,snapshotCover,selectCover,undoCover,embeddedM4aCover};
if(typeof module!=='undefined'&&module.exports)module.exports=root.ArtworkTools;
})(typeof globalThis!=='undefined'?globalThis:window);
