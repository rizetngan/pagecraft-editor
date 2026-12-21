const test=require('node:test'), assert=require('node:assert/strict');
const {candidate,check}=require('../extension/release-check.js');
const origin='https://github.com/rizetngan/pagecraft-editor';
const asset=v=>origin+'/releases/download/v'+v+'/pagecraft-editor-'+v+'.zip';
function release(v){return {tag_name:'v'+v,prerelease:false,draft:false,assets:[{name:'pagecraft-editor-'+v+'.zip',state:'uploaded',browser_download_url:asset(v)}]};}
test('offers newer numeric stable versions with their official ZIP only',()=>{
  const a=release('1.14.20');
  assert.deepEqual(candidate(a,'1.14.9'),{version:'1.14.20',url:asset('1.14.20')});
  for(const version of ['1.14.20','1.14.21','not-installed'])assert.equal(candidate(a,version),null);
  for(const extra of [{draft:true},{prerelease:true},{tag_name:'v1.14.20-qa'},{assets:[]},{assets:[{...a.assets[0],state:'new'}]},{assets:[{...a.assets[0],browser_download_url:'https://example.com/test.zip'}]}])assert.equal(candidate({...a,...extra},'1.14.9'),null);
});
test('caches the public query, does not transmit settings, compares each installed version independently',async()=>{
  const data={language:'zh_CN',savedDraft:'unchanged'};
  const storage={get:async k=>({[k]:data[k]}),set:async x=>Object.assign(data,x)};
  let calls=0;
  const fetcher=async(url,opts)=>{calls++;assert.equal(url,'https://api.github.com/repos/rizetngan/pagecraft-editor/releases/latest');assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');return {ok:true,json:async()=>release('1.14.20')};};
  assert.equal((await check('1.14.14',{storage,fetcher,now:1000})).version,'1.14.20');
  assert.equal(await check('1.14.20',{storage,fetcher,now:1500}),null);
  assert.equal(calls,1);
  assert.equal(data.language,'zh_CN'); assert.equal(data.savedDraft,'unchanged');
  const bad=async()=>{calls++;return {ok:false,status:503};};
  assert.equal(await check('1.14.14',{storage,fetcher:bad,now:22e6}),null);
  assert.equal(await check('1.14.14',{storage,fetcher:bad,now:22.001e6}),null);
  assert.equal(calls,2);
});
test('manual checks bypass fresh success and failure caches and distinguish failure from an up-to-date release',async()=>{
  const {lookup}=require('../extension/release-check.js');
  const key='pagecraftReleaseCheckV1', data={[key]:{checkedAt:1000,release:release('1.14.17'),ok:true}};
  const storage={get:async k=>({[k]:data[k]}),set:async x=>Object.assign(data,x)};
  let calls=0;
  const latest=async (_url,options)=>{calls++;assert.equal(options.cache,'no-store');assert.equal(options.credentials,'omit');return {ok:true,json:async()=>release('1.14.18')};};
  assert.deepEqual(await lookup('1.14.17',{storage,fetcher:latest,now:2000}),{ok:true,release:null});
  assert.equal(calls,0);
  assert.deepEqual(await lookup('1.14.17',{storage,fetcher:latest,now:2100,force:true}),{ok:true,release:{version:'1.14.18',url:asset('1.14.18')}});
  assert.equal(calls,1);
  assert.deepEqual(await lookup('1.14.17',{storage,fetcher:async()=>{throw Error('offline');},now:2200,force:true}),{ok:false,release:null});
  assert.deepEqual(await lookup('1.14.17',{storage,fetcher:latest,now:2300}),{ok:false,release:null});
  assert.equal(calls,1);
  assert.deepEqual(await lookup('1.14.18',{storage,fetcher:latest,now:2400,force:true}),{ok:true,release:null});
  assert.equal(calls,2);
});
