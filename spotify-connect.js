// Spotify personal-data portability flow. No client secret, no streaming, no persistent tokens.
(function(root){
'use strict';
const CLIENT_ID='6624874cf150472aa96df2798351ff16';
const REDIRECT_URI='https://playlistmanager-web.onrender.com/';
const PENDING_KEY='pm-spotify-pkce-v1';
const SCOPE='user-library-read';
const MAX_AGE=20*60*1000, MAX_ENTRIES=30000;
const AUTH='https://accounts.spotify.com/authorize', TOKEN='https://accounts.spotify.com/api/token';
const LIKED='https://api.spotify.com/v1/me/tracks?limit=50';
const ID=/^[A-Za-z0-9]{22}$/;
function base64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
function random(crypto,n){return base64url(crypto.getRandomValues(new Uint8Array(n)))}
async function authorize(env=root){
 if(!env.crypto?.subtle)throw Error('Open the HTTPS website in Safari or Chrome to connect Spotify.');
 if(env.location.origin!==new URL(REDIRECT_URI).origin)throw Error('Connect Spotify is configured for '+REDIRECT_URI+'. Open that website to sign in.');
 const verifier=random(env.crypto,64),state=random(env.crypto,32);
 const challenge=base64url(new Uint8Array(await env.crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 try{env.sessionStorage.setItem(PENDING_KEY,JSON.stringify({verifier,state,created:Date.now()}))}catch{throw Error('Your browser blocked temporary session storage. Open the site in a regular browser tab.')}
 const params=new URLSearchParams({client_id:CLIENT_ID,response_type:'code',redirect_uri:REDIRECT_URI,scope:SCOPE,state,code_challenge_method:'S256',code_challenge:challenge});
 env.location.assign(AUTH+'?'+params);
}
function takeCallback(env=root){
 const u=new URL(env.location.href);
 if(!u.searchParams.has('code')&&!u.searchParams.has('error'))return null;
 const code=u.searchParams.get('code'),state=u.searchParams.get('state'),error=u.searchParams.get('error');
 const validLocation=u.origin===new URL(REDIRECT_URI).origin&&u.pathname===new URL(REDIRECT_URI).pathname;
 for(const k of ['code','state','error','error_description'])u.searchParams.delete(k);
 // Never retain the authorization code in the current URL or application state.
 env.history.replaceState(null,'',u.pathname+u.search+u.hash);
 let pending;
 try{pending=JSON.parse(env.sessionStorage.getItem(PENDING_KEY)||'null');env.sessionStorage.removeItem(PENDING_KEY)}catch{}
 if(!validLocation||!pending||!state||pending.state!==state||typeof pending.created!=='number'||Date.now()-pending.created>MAX_AGE||pending.created>Date.now()||!/^[-_A-Za-z0-9]{43,128}$/.test(pending.verifier||'')){
  return {error:'The Spotify sign-in session expired or opened in a different browser. Open Playlist Manager in Safari/Chrome (not the installed home-screen app), then connect again in the same tab.'};
 }
 if(error)return {error:error==='access_denied'?'Spotify access was declined. No data was imported.':'Spotify did not complete authorization. Try connecting again.'};
 if(!code)return {error:'No authorization code was returned. Try connecting again.'};
 return {code,verifier:pending.verifier};
}
async function request(fetcher,url,options){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{
  return await fetcher(url,{...options,signal:controller.signal,cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
 }catch(e){throw Error(e?.name==='AbortError'?'Spotify request timed out. Try again.':'Could not reach Spotify. Check your internet connection and try again.')}finally{clearTimeout(timer)}
}
async function exchange(callback,fetcher){
 const body=new URLSearchParams({client_id:CLIENT_ID,grant_type:'authorization_code',code:callback.code,redirect_uri:REDIRECT_URI,code_verifier:callback.verifier});
 const response=await request(fetcher,TOKEN,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
 if(!response.ok)throw Error(response.status===400?'Spotify rejected the authorization code. Verify the dashboard Redirect URI, then connect again.':'Spotify token exchange failed ('+response.status+'). Connect again.');
 const data=await response.json();
 if(typeof data.access_token!=='string'||!data.access_token)throw Error('Spotify did not return a valid access token.');
 if(typeof data.scope==='string'&&!data.scope.split(/\s+/).includes(SCOPE))throw Error('Spotify did not grant library read access.');
 // Never retain or use the refresh token. A new consent flow starts each import.
 return data.access_token;
}
function validNext(value){
 if(value===null||value===undefined)return null;
 const u=new URL(value);
 if(u.origin!=='https://api.spotify.com'||u.pathname!=='/v1/me/tracks'||u.username||u.password||u.hash)throw Error('Unexpected Spotify pagination URL.');
 return u.href;
}
function sanitize(item){
 const t=item?.track;
 if(!t||t.type&&t.type!=='track'||t.is_local||!ID.test(t.id||'')||typeof t.name!=='string'||!t.name.trim())return null;
 const artists=Array.isArray(t.artists)?t.artists.filter(a=>typeof a?.name==='string'&&a.name.trim()).map(a=>({name:a.name})): [];
 return {track:{name:t.name,artists,album:{name:typeof t.album?.name==='string'?t.album.name:''},uri:'spotify:track:'+t.id,type:'track'}};
}
async function readLiked(callback,onProgress=()=>{},fetcher=root.fetch.bind(root)){
 if(!callback||callback.error)throw Error(callback?.error||'No Spotify authorization.');
 let token=await exchange(callback,fetcher);
 // The code and verifier are one-use. Remove them from the caller-owned object.
 delete callback.code;delete callback.verifier;
 let next=LIKED,items=[],scanned=0,skipped=0,seenPages=new Set();
 try{
  while(next){
   if(seenPages.has(next))throw Error('Spotify repeated a page. Connect again.');
   seenPages.add(next);
   let response;
   for(let retry=0;;retry++){
    response=await request(fetcher,next,{headers:{Authorization:'Bearer '+token}});
    if(response.status!==429)break;
    const pause=Number(response.headers.get('Retry-After')||'5');
    if(retry>=2||!Number.isFinite(pause)||pause<0||pause>30)throw Error('Spotify rate limit reached. Wait a little and connect again.');
    onProgress({scanned,retryAfter:Math.max(1,pause)});
    await new Promise(r=>setTimeout(r,Math.max(1,pause)*1000));
   }
   if(!response.ok){
    if(response.status===403)throw Error('Spotify denied access. Make sure the app owner has Premium and your Spotify account is authorized in Developer Dashboard → User Management.');
    if(response.status===401)throw Error('Spotify authorization expired. Connect again.');
    throw Error('Spotify library request failed ('+response.status+'). Try again.');
   }
   const page=await response.json();
   if(!Array.isArray(page.items))throw Error('Unexpected Spotify library response.');
   scanned+=page.items.length;
   if(scanned>MAX_ENTRIES)throw Error('This library exceeds the 30,000-song import limit. Use an exported playlist file instead.');
   for(const item of page.items){const t=sanitize(item);if(t)items.push(t);else skipped++}
   onProgress({scanned,total:Number.isFinite(page.total)?page.total:null,skipped});
   next=validNext(page.next);
  }
  return {items,scanned,skipped};
 }finally{token=null}
}
root.SpotifyConnect={authorize,takeCallback,readLiked,validNext,sanitize,REDIRECT_URI,CLIENT_ID};
if(typeof module!=='undefined'&&module.exports)module.exports=root.SpotifyConnect;
})(typeof globalThis!=='undefined'?globalThis:window);
