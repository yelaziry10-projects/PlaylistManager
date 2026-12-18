const {test}=require('node:test'),assert=require('node:assert/strict');
const {createServer}=require('./server.js');
const origin='https://playlistmanager-web.onrender.com';
const key='AIza'+'TEST'.repeat(9); // synthetic, not a working Google key.
const valid={id:{videoId:'abcdefghijk'},snippet:{title:'Heartless',channelTitle:'The Weeknd - Topic'}};
async function withServer(options,run){
 const server=createServer(options);await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const url='http://127.0.0.1:'+server.address().port;
 try{await run(url)}finally{await new Promise(r=>server.close(r))}
}
const post=(base,data,site=origin)=>fetch(base+'/api/youtube/search',{method:'POST',headers:{Origin:site,'Content-Type':'application/json'},body:JSON.stringify(data)});
const song={title:'Heartless',artist:'The Weeknd'};
test('preflight, validation, fixed Google target, secret header, safe response, daily rate limit',async()=>{
 let calls=0;
 await withServer({key,origin,dailyLimit:2,fetcher:async(url,options)=>{
  calls++;const u=new URL(url);
  assert.equal(u.origin,'https://www.googleapis.com');assert.equal(u.pathname,'/youtube/v3/search');
  assert.equal(u.searchParams.get('q'),'Heartless The Weeknd');assert.equal(u.searchParams.get('videoCategoryId'),'10');
  assert(!u.searchParams.has('key'));assert.equal(options.headers['x-goog-api-key'],key);assert.equal(options.redirect,'error');
  return {ok:true,json:async()=>({items:[valid,valid,{id:{videoId:'invalid'},snippet:{title:'No'} }],secret:key})}
 }},async(base)=>{
  let r=await fetch(base+'/health');assert.equal((await r.json()).ready,true);
  r=await fetch(base+'/api/youtube/search',{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':'POST'}});assert.equal(r.status,204);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
  r=await post(base,song,'https://other.example');assert.equal(r.status,403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null);
  assert.equal((await post(base,{title:''})).status,400);
  assert.equal((await post(base,{...song,url:'https://other.example'})).status,400);
  assert.equal((await post(base,{title:'x'.repeat(5000),artist:''})).status,413);
  assert.equal(calls,0);
  r=await post(base,song);assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'no-store');
  const body=await r.text();assert(!body.includes(key));assert.deepEqual(JSON.parse(body),{items:[valid]});
  assert.equal((await post(base,song)).status,200);
  assert.equal((await post(base,song)).status,429);assert.equal(calls,2);
 });
});
test('configuration, upstream error sanitation, real quota, minute limit reset',async()=>{
 await withServer({key:''},async(base)=>{
  assert.equal((await fetch(base+'/health')).status,503);
  assert.equal((await post(base,song)).status,503);
 });
 let time=1000000,calls=0;
 await withServer({key,minuteLimit:1,now:()=>time,fetcher:async()=>{
  calls++;
  return {ok:false,status:403,json:async()=>({error:{message:key,errors:[{reason:calls===1?'quotaExceeded':'keyInvalid'}]}})}
 }},async(base)=>{
  let r=await post(base,song);assert.equal(r.status,429);assert(!((await r.text()).includes(key)));
  r=await post(base,song);assert.equal(r.status,429);assert.equal(calls,1);
  time+=61000;r=await post(base,song);assert.equal(r.status,503);assert(!((await r.text()).includes(key)));assert.equal(calls,2);
 });
});
test('concurrent query cap',async()=>{
 let unblock,entered;
 const started=new Promise(r=>entered=r);
 await withServer({key,maxConcurrent:1,fetcher:async()=>{
  entered();await new Promise(r=>unblock=r);return {ok:true,json:async()=>({items:[valid]})}
 }},async(base)=>{
  const first=post(base,song);await started;
  assert.equal((await post(base,song)).status,429);
  unblock();assert.equal((await first).status,200);
 });
});
