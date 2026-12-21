// Only the toolbar popup loads this module. No GitHub permissions or account needed.
(root=>{
  const repo='https://github.com/rizetngan/pagecraft-editor';
  const endpoint='https://api.github.com/repos/rizetngan/pagecraft-editor/releases/latest';
  const key='pagecraftReleaseCheckV1';
  const version=/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}$/;
  const valid=v=>typeof v==='string'&&version.test(v)&&v.split('.').every(n=>Number(n)<=65535);
  const filename=v=>'pagecraft-editor-'+v+'.zip';
  const assetUrl=v=>repo+'/releases/download/v'+v+'/'+filename(v);
  function candidate(release,current){
    const next=typeof release?.tag_name==='string'?release.tag_name.slice(1):'';
    if(release?.draft!==false||release?.prerelease!==false||release.tag_name!=='v'+next||!valid(next)||!valid(current))return null;
    const a=next.split('.').map(Number),b=current.split('.').map(Number),i=a.findIndex((v,j)=>v!==b[j]);
    if(i<0||a[i]<b[i]||!Array.isArray(release.assets))return null;
    if(!release.assets.some(x=>x?.name===filename(next)&&x.state==='uploaded'&&x.browser_download_url===assetUrl(next)))return null;
    return {version:next,url:assetUrl(next)};
  }
  async function lookup(current,{storage,fetcher=root.fetch.bind(root),now=Date.now(),force=false}){
    let cache;
    try{cache=(await storage.get(key))?.[key];}catch{}
    if(!force&&cache?.checkedAt<=now&&now-cache.checkedAt<(cache.ok?6*3600e3:30*60e3))return {release:candidate(cache.release,current),ok:cache.ok};
    let release=null,ok=false;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
    try{
      const res=await fetcher(endpoint,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal,...(force?{cache:'no-store'}:{})});
      if(!res.ok)throw Error('Release check failed');
      const d=await res.json();
      if(d&&typeof d.tag_name==='string'&&d.tag_name.length<64&&Array.isArray(d.assets)){
        const asset=d.assets.find(x=>valid(d.tag_name.slice(1))&&x?.name===filename(d.tag_name.slice(1))&&x.state==='uploaded'&&x.browser_download_url===assetUrl(d.tag_name.slice(1)));
        release={tag_name:d.tag_name,draft:d.draft,prerelease:d.prerelease,assets:asset?[{name:asset.name,state:asset.state,browser_download_url:asset.browser_download_url}]:[]};
        ok=!!asset&&d.draft===false&&d.prerelease===false&&d.tag_name==='v'+d.tag_name.slice(1);
      }
    }catch{}finally{clearTimeout(timer);}
    try{await storage.set({[key]:{checkedAt:now,release,ok}});}catch{}
    return {release:candidate(release,current),ok};
  }
  const check=async(current,options)=>(await lookup(current,options)).release;
  const api={lookup,check,candidate};
  root.PageCraftReleaseCheck=api;
  if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);
