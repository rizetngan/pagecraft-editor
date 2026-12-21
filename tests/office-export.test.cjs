const assert=require('node:assert/strict'), fs=require('node:fs'),test=require('node:test');
const {JSDOM}=require('../scripts/i18n-env.cjs');
const Zip=require('../extension/jszip.min.js'), Office=require('../extension/office-export.js');
const {runExport}=require('../scripts/edge-harness.cjs');
const png='iVBORw0KGgoAAAANSUhEUgAAAHgAAAAlCAIAAAAGFrqsAAAAcUlEQVR4nO3ZQQ2AQBAEQYQgDDOYRAEvdOBiL+mrpAVM6jvH834a6Fi+YJNAg24FGnQr0KBbgZ6CPq9bA4EG3Qo06FagQbcCDboVaNCtQINuBRp0K9CgW4EG3cpnOPUZLl+wSaBBtwINuhVo0K1AD/UDEUZGq+K4Ix0AAAAASUVORK5CYII=';
const sample=`<!doctype html><div class="page"><header class="top"><h1>导出样稿 · PageCraft</h1></header><main>
<h2>摘要</h2><p>中文 <b>粗体</b>、<em>斜体</em>、<u>下划线</u>、符号 &amp; { }、表情 😀。</p>
<p style="text-align:center"><span style="color:#046">居中与颜色</span></p>
<ol start="3"><li>第一个项目<ul><li>嵌套的项目</li></ul></li><li>第二个项目</li></ol>
<table><tr><th colspan="2">合并标题</th></tr><tr><td>产品 A</td><td>可编辑表格</td></tr><tr><td rowspan="2">分组</td><td>第一行</td></tr><tr><td>第二行</td></tr></table>
<pre><code>alpha\n  beta</code></pre><p><a href="https://example.org/docs?q=1&amp;n=2">可点击链接</a><a href="javascript:void(0)">危险链接仅保留文字</a></p>
<p><img src="data:image/png;base64,${png}" alt="示例图片"></p><button>REMOVE_TOOL</button><script>REMOVE_SCRIPT</script><iframe src="https://example.org"></iframe>
</main></div>`;
async function bytes(kind,html=sample){
 const doc=new JSDOM('').window.document;
 return Buffer.from(await (await Office.build(kind,{html,document:doc,Zip})).arrayBuffer());
}
test('DOCX stores editable text, native headers and tables, hyperlinks, numbering and embedded pictures',async()=>{
 const file=await bytes('docx'),zip=await Zip.loadAsync(file), xml=await zip.file('word/document.xml').async('string'), links=await zip.file('word/_rels/document.xml.rels').async('string');
 const doc=new JSDOM(xml,{contentType:'text/xml'}).window.document;
 assert.equal(doc.querySelector('parsererror'),null);
 assert.match(xml,/中文/);assert.match(xml,/粗体/);assert.match(xml,/😀/);
 for(const x of ['<w:b/>','<w:i/>','<w:u w:val="single"/>','<w:pStyle w:val="Heading2"/>','<w:tbl>','<w:gridSpan w:val="2"/>','<w:vMerge w:val="continue"/>','<w:numPr>','<w:hyperlink','<w:drawing>','<w:br/>','<w:jc w:val="center"/>'])assert.ok(xml.includes(x),x);
 assert.match(links,/https:\/\/example.org\/docs\?q=1&amp;n=2/);assert.doesNotMatch(links,/javascript:/);
 assert.doesNotMatch(xml,/REMOVE_TOOL|REMOVE_SCRIPT/); assert.ok(zip.file('word/media/image1.png'));
 if(process.env.PC_OFFICE_SAMPLE)fs.writeFileSync(process.env.PC_OFFICE_SAMPLE+'/PageCraft-DOCX-样稿.docx',file);
});
test('RTF emits editable Unicode text, standard table cells, links and embedded pictures',async()=>{
 const file=await bytes('rtf'),rtf=file.toString('ascii');
 assert.match(rtf,/^\{\\rtf1/);assert.match(rtf,/\\u20013\?\\u25991\?/);
 for(const s of ['\\trowd','\\clvmrg','\\cellx','\\cell ','\\row','\\b','\\i','\\qc','\\pict\\pngblip','HYPERLINK "https://example.org/docs?q=1&n=2"','\\u-10179?\\u-8704?','\\{ \\}'])assert.ok(rtf.includes(s),s);
 assert.doesNotMatch(rtf,/javascript:|REMOVE_TOOL|REMOVE_SCRIPT/);
 if(process.env.PC_OFFICE_SAMPLE)fs.writeFileSync(process.env.PC_OFFICE_SAMPLE+'/PageCraft-RTF-样稿.rtf',file);
});
test('actual edit-to-export callback uses latest draft; direct selection also downloads an RTF',async()=>{
 const raw={conversation_id:'office-export',title:'Office QA',current_node:'m1',mapping:{m1:{parent:null,children:[],message:{id:'m1',author:{role:'assistant'},channel:'final',recipient:'all',content:{content_type:'text',parts:['Original content only']}}}}};
 const beforeEditorExport=d=>{d.blocksByMessage.m1[0].raw='Use latest **draft content**.\n\n| Column A | Column B |\n|---|---|\n| Cell A | Cell B |';d.exportHeader={title:'Edited title',source:'',details:''};};
 const result=await runExport(raw,{mode:'docx',beforeEditorExport});
 assert.match(result.filename||result.status,/\.docx$/);assert.deepEqual(result.errors,[]);
 const zip=await Zip.loadAsync(result.office), x=await zip.file('word/document.xml').async('string');
 assert.match(x,/Edited title/);assert.match(x,/draft content/);assert.match(x,/<w:tbl>/);assert.doesNotMatch(x,/Original content only/);
 const r=await runExport(raw,{mode:'rtf',direct:true});assert.match(r.filename||r.status,/\.rtf$/);assert.deepEqual(r.errors,[]);assert.match(r.office.toString(),/Original content only/);
});
