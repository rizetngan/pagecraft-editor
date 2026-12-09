import {test} from 'node:test';
import * as A from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
import {inspect,safeText} from '../src/local-html-engine.mjs';
import {startLive} from '../src/local-html-live.mjs';

const json={global:{title:'学习手册',studyGuideHtml:'<p>按顺序阅读</p>'},companies:[],projects:[{
 id:'project1',title:'示例项目',oneLiner:'项目摘要',step1_frameworkHtml:'<p>示例框架</p>',
 step2_flowHtml:'<p>从用户进入到流程结束</p><table><tbody><tr><td>原单元格</td></tr></tbody></table>',
 step2_diagHtml:'<div class="native-card"><p>补充流程图</p></div>',
 step3_details:{data:{summary:'数据摘要',bodyHtml:'<p>设计细节</p>'}},
 step4_output:{resumeExprHtml:'<p>简历表达</p>',pitchHtml:'<p>一分口述</p>',qa:[{q:'为什么这样做？',aHtml:'<p>因为需要</p>'}]}
}]};
const synthetic='<!doctype html><style>.paper-sec{background:white}</style><script id="handbook-data" type="application/json">'+JSON.stringify(json)+'</script><script id="untouched">throw Error("This script must not run");</script>';
const provided=process.env.HANDBOOK_FILE;
const raw=provided?fs.readFileSync(provided,'utf8'):synthetic;
const before=inspect(raw);
const pi=before.data.projects.findIndex(p=>p.step2_diagHtml&&p.step4_output?.qa?.length);
const p=before.data.projects[pi],model=()=>new JSDOM('<!doctype html><html><body><nav id="sidebarNav"><button class="active" data-nav="project" data-id="'+safeText(p.id)+'">项目</button></nav><main id="mainContent"></main></body></html>',{url:'file:///C:/docs/handbook.html',pretendToBeVisual:true});
const create=d=>{
 d.querySelector('#mainContent').innerHTML='<header class="doc-head"><h2 class="doc-title">'+safeText(p.title)+'</h2></header><section class="paper-sec" id="paper-step1"><h3 id="sec-step1">概览</h3><div class="paper-sec-body prose">'+p.step1_frameworkHtml+'</div></section><section class="paper-sec" id="paper-step2"><h3 id="sec-step2">主流程</h3><div class="paper-sec-body prose">'+p.step2_flowHtml+p.step2_diagHtml+'</div></section><section class="paper-sec"><h3>细节</h3><div class="paper-sec-body"><div class="detail-sub"><h4 id="sec-3-1">数据</h4><div class="prose">'+p.step3_details.data.bodyHtml+'</div></div><div class="detail-sub"><button class="active" data-pm="resume">简历</button><div class="prose" id="pitchBody">'+p.step4_output.resumeExprHtml+'</div></div><div class="qa-item" data-qa-uid="'+safeText(p.id)+'_qa_0"><div class="qa-head"><div class="qa-q"><div>1. '+safeText(p.step4_output.qa[0].q)+'</div></div></div><div class="qa-body">'+p.step4_output.qa[0].aHtml+'</div></div></div></section>';
 const b=d.querySelector('#paper-step2 .paper-sec-body');
 // Exercise source alignment after navigation code adds table-of-contents heading IDs.
 for(const [i,h] of [...b.querySelectorAll('h3,h4')].entries())if(!h.id)h.id='toc-h-'+i;
};
const firstText=e=>[...e.childNodes].find(n=>n.nodeType===3&&n.nodeValue.trim());

test('four-step handbook edits distinct JSON sections on the original DOM without rewriting scripts or styles',async()=>{
 A.equal(before.mode,'handbook');A.ok(p);
 const dom=model(),w=dom.window,d=w.document;
 try{
  create(d);const e=startLive(d,raw,false,'sample.html');
  const edit=(el,marker,{alt=false}={})=>{
   el.dispatchEvent(new w.MouseEvent('pointerdown',{button:0,bubbles:true,altKey:alt,cancelable:true}));
   A.equal(el.getAttribute('contenteditable'),'true',el.outerHTML.slice(0,70));
   const t=firstText(el);if(t)t.nodeValue=alt?t.nodeValue.replace(/^(\d+\. )/,'$1'+marker+' '):marker+' '+t.nodeValue;else el.prepend(marker+' ');
   el.dispatchEvent(new w.Event('input',{bubbles:true}));
   A.equal(e.finish(),true);
  };
  const s1=d.querySelector('#paper-step1 .prose p'), s2=d.querySelector('#paper-step2 .prose p');
  const s2d=d.querySelector('#paper-step2 .prose').lastElementChild;
  const diagram=s2d.matches('p')?s2d:s2d.querySelector('p,.diag-title,h4');
  const detail=d.querySelector('.detail-sub .prose p'),pitch=d.querySelector('#pitchBody :is(p,li)'),q=d.querySelector('.qa-q > div');
  A.ok(s1&&s2&&diagram&&detail&&pitch&&q);
  A.equal(e.layout.reference(s2)?.group.path.at(-1),'step2_flowHtml');
  A.equal(e.layout.reference(diagram)?.group.path.at(-1),'step2_diagHtml');
  edit(s1,'验收一');edit(s2,'验收二');edit(diagram,'图示已改');edit(detail,'细节已改');edit(pitch,'口播已改');edit(q,'追问已改',{alt:true});
  const src=e.exportSource(), after=inspect(src), editP=after.data.projects[pi];
  for(const [v,pattern] of [[editP.step1_frameworkHtml,/验收一/],[editP.step2_flowHtml,/验收二/],[editP.step2_diagHtml,/图示已改/],[editP.step3_details.data.bodyHtml,/细节已改/],[editP.step4_output.resumeExprHtml,/口播已改/],[editP.step4_output.qa[0].q,/追问已改/]])A.match(v,pattern);
  A.equal(src.slice(0,after.a),raw.slice(0,before.a));A.equal(src.slice(after.b),raw.slice(before.b));
  create(d);await new Promise(r=>setTimeout(r,1));
  A.match(d.querySelector('#paper-step2 .prose p').textContent,/验收二/);
  A.match(d.querySelector('#paper-step2 .prose').lastElementChild.textContent,/图示已改/);
 }finally{dom.window.close();}
});
