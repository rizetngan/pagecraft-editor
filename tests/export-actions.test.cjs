const test=require('node:test'),assert=require('node:assert/strict');
const {runExport}=require('../scripts/edge-harness.cjs');
const Zip=require('../extension/jszip.min.js');
const sample={title:'Export actions',current_node:'a',mapping:{
  q:{parent:null,children:['a'],message:{id:'q',author:{role:'user'},content:{parts:['Question excluded from export']}}},
  a:{parent:'q',children:[],message:{id:'a',author:{role:'assistant'},content:{parts:['Selected reply']}}}
}};
const delay=()=>new Promise(r=>setTimeout(r,5));
const tick=async(predicate)=>{for(let i=0;i<300&&!predicate();i++)await delay();assert.ok(predicate());};
const downloads=sent=>sent.filter(m=>m.type==='archive:download');
test('dock saves a default without exporting; side action exports selected Word and one-off RTF keeps Word', async()=>{
  const out=await runExport(sample,{mode:'rtf',locale:'zh_CN',direct:true,exportInteraction:async({w,sidebar:s,sent})=>{
    const dock=w.document.querySelector('[data-archive-owned="fast-text-dock"]').shadowRoot;
    const menu=dock.getElementById('mSelect'),toggle=dock.querySelector('[data-menu]');
    assert.equal(dock.querySelector('#dSelect span').textContent,'选择消息');
    toggle.click();
    assert.match(menu.textContent,/默认导出格式/);
    menu.querySelector('[data-kind="docx"]').click();
    await tick(()=>menu.textContent.includes('已设为 Word（DOCX）'));
    assert.equal(menu.hidden,false);
    assert.equal(downloads(sent).length,0);
    assert.equal(menu.querySelector('[data-kind="docx"]').getAttribute('aria-checked'),'true');
    menu.querySelector('[data-kind="docx"]').dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(menu.hidden,true);
    assert.equal(toggle.getAttribute('aria-expanded'),'false');
    toggle.click();menu.querySelector('[data-open="list"]').click();
    assert.equal(menu.hidden,true);
    const main=s.getElementById('export'),caret=s.getElementById('chooseFormat'),formats=s.getElementById('exportFormats');
    assert.equal(main.textContent,'导出 Word（DOCX）');
    s.getElementById('none').click();
    main.click();assert.equal(downloads(sent).length,0);
    s.getElementById('answers').click();main.click();main.click();
    await tick(()=>downloads(sent).length===1&&!main.disabled);
    assert.match(downloads(sent)[0].filename,/\.docx$/);
    caret.click();assert.equal(formats.hidden,false);assert.equal(downloads(sent).length,1);
    formats.querySelector('[data-format="rtf"]').click();
    await tick(()=>downloads(sent).length===2&&!main.disabled);
    assert.match(downloads(sent)[1].filename,/\.rtf$/);
    assert.equal(main.textContent,'导出 Word（DOCX）');
    assert.equal(formats.hidden,true);
    toggle.click();assert.equal(menu.querySelector('[data-kind="docx"]').getAttribute('aria-checked'),'true');
    w.history.pushState({},'', '/c/switched-chat');
    main.click();await tick(()=>s.getElementById('stx').classList.contains('err'));
    assert.equal(downloads(sent).length,2,'never export from a stale sidebar after switching chats');
  }});
  assert.deepEqual(out.errors,[]);
  const data=out.office.toString('ascii');assert.match(data,/Selected reply/);assert.doesNotMatch(data,/Question excluded/);
});
test('direct sidebar Word action still generates a native editable document',async()=>{
  const out=await runExport(sample,{mode:'docx',direct:true});
  const zip=await Zip.loadAsync(out.office),xml=await zip.file('word/document.xml').async('string');
  assert.match(xml,/Selected reply/);assert.match(xml,/<w:t/);
});
