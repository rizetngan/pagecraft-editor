(function(root){
'use strict';
const palette = {
 light:{surface:'#fff',node:'#eff5fc',line:'#71849a',border:'#d4e3f3',label:'#173a5b',focus:'#2e649a',hero:'#deeefe'},
 dark:{surface:'#171a21',node:'#102b46',line:'#8297ad',border:'#294967',label:'#c6e3ff',focus:'#82bbf6',hero:'#183c61'},
};
const sides=['top','right','bottom','left'], size=140, H=54;
const edgeSyntax={'-->':['normal','forward'],'<-->':['normal','both'],'---':['normal','none'],'-.->':['dashed','forward'],'-.-':['dashed','none'],'==>':['thick','forward'],'===':['thick','none'],'<-.->':['dashed','both'],'<==>':['thick','both']};
const flowHeader=/^\s*(?:graph|flowchart)\s+(?:TB|TD|LR)\b/i;
const sourceOf=(raw)=>{
 const a=String(raw||'').trim().split(/\r?\n/),head=/^(`{3,}|~{3,})\s*([\w+#.-]*)(?:\s.*)?$/i.exec(a.shift()||'');
 const end=a.at(-1)?.trim(),source=a.slice(0,-1).join('\n');
 if(!head||!end||end[0]!==head[1][0]||end.length<head[1].length||![...end].every(c=>c===end[0]))return null;
 const lang=head[2].toLowerCase();return lang==='mermaid'||(['','text','plain','plaintext'].includes(lang)&&flowHeader.test(source))?source:null;
};
function parse(source){
 const direction=/^\s*(?:graph|flowchart)\s+(TB|TD|LR)\b\s*;?/i.exec(String(source||''));
 if(!direction||source.length>18000||/^\s*%%\{/m.test(source))return null;
 const horizontal=direction[1].toUpperCase()==='LR', dir=horizontal?'LR':'TB';
 const nodes=new Map(), edges=[];
 const lines=source.slice(direction[0].length).split(/\r?\n|;(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(t=>t.trim()).filter(t=>t&&!t.startsWith('%%'));
 const tokens=/^([A-Za-z_][\w-]*?)(?=<-->|<-\.->|<==>|---|-->|-\.->|-\.-|===|==>|\s|\[|\(|\{|$)/;
 const shapes=[['((', '))','circle'],['([','])','pill'],['[',']','rect'],['(',')','round'],['{','}','diamond']];
 function get(line){
  const match=tokens.exec(line);if(!match)return null;
  const id=match[1];let rest=line.slice(id.length).trimStart(), label=null, shape='rect';
  const pair=shapes.find(x=>rest.startsWith(x[0]));
  if(pair){
   rest=rest.slice(pair[0].length);
   if(rest.startsWith('"')){
    const end=rest.indexOf('"',1);if(end<1||!rest.slice(end+1).startsWith(pair[1]))return null;
    label=rest.slice(1,end);rest=rest.slice(end+1+pair[1].length);
   }else{
    const end=rest.indexOf(pair[1]);if(end<1)return null;
    label=rest.slice(0,end);rest=rest.slice(end+pair[1].length);
   }
   if(/[`\[\]{}]/.test(label)||/<(?!br\s*\/?\s*>)/i.test(label))return null;
   label=decode(label.replace(/<br\s*\/?\s*>/gi,'\n'));shape=pair[2];
  }
  if(!nodes.has(id))nodes.set(id,{id,label:label??id,shape});
  else if(label!==null)Object.assign(nodes.get(id),{label,shape});
  return {id,rest:rest.trimStart()};
 }
 for(let line of lines){
  let a=get(line);if(!a)return null;
  while(a.rest){
   const link=/^(<-->|<-\.->|<==>|-->|---|-\.->|-\.-|==>|===)\s*(?:\|([^|\n]*)\|\s*)?/.exec(a.rest);if(!link)return null;
   const b=get(a.rest.slice(link[0].length));if(!b||a.id===b.id)return null;
   edges.push({id:'e'+(edges.length+1),source:a.id,target:b.id,label:decode((link[2]||'').trim().replace(/^"([\s\S]*)"$/,'$1')),style:edgeSyntax[link[1]][0],direction:edgeSyntax[link[1]][1],
    from:horizontal?'right':'bottom',to:horizontal?'left':'top',vertices:[]});a=b;
  }
 }
 if(!nodes.size||nodes.size>100||edges.length>250)return null;
 const graph={dir,nodes:[...nodes.values()],edges};
 if(!layout(graph))return null;
 return clean(graph);
}
const decode=x=>String(x).replace(/&#(\d{1,6});/g,(m,n)=>+n<=1114111?String.fromCodePoint(+n):m).replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
const esc=x=>String(x??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[x]));
const l=(x,max)=>String(x??'').slice(0,max);
const n=(x,low=-30000,high=30000)=>Number.isFinite(x)?Math.max(low,Math.min(high,Math.round(x*10)/10)):0;
const fraction=x=>Math.min(1,Math.max(0,Math.round(x*1000)/1000));
function clean(g){
 if(!g||!Array.isArray(g.nodes)||!Array.isArray(g.edges)||g.nodes.length>100||g.edges.length>250||!g.nodes.length)return null;
 const ids=new Set(), edgeIds=new Set(), nodes=[],edges=[];
 for(const v of g.nodes){
  if(!v||!/^\w[\w-]{0,99}$/.test(v.id)||ids.has(v.id))return null;
  ids.add(v.id);nodes.push({id:v.id,label:l(v.label,300),shape:['rect','round','pill','circle','diamond'].includes(v.shape)?v.shape:'rect',x:n(v.x),y:n(v.y),w:Math.max(55,n(v.w,55,420)),h:Math.max(32,n(v.h,32,420))});
 }
 for(const e of g.edges){
  if(!e||!/^\w[\w-]{0,99}$/.test(e.id)||edgeIds.has(e.id)||!ids.has(e.source)||!ids.has(e.target)||e.source===e.target)return null;
  edgeIds.add(e.id);edges.push({id:e.id,source:e.source,target:e.target,label:l(e.label,100),style:['dashed','thick'].includes(e.style)?e.style:'normal',direction:['both','none'].includes(e.direction)?e.direction:'forward',
   ...(Number.isFinite(e.labelAt)&&Math.abs(e.labelAt-.68)>.001?{labelAt:Math.max(0,Math.min(1,Math.round(e.labelAt*1000)/1000))}:{}),from:sides.includes(e.from)?e.from:(g.dir==='LR'?'right':'bottom'),to:sides.includes(e.to)?e.to:(g.dir==='LR'?'left':'top'),
   ...(Number.isFinite(e.fromAt)?{fromAt:fraction(e.fromAt)}:{}),...(Number.isFinite(e.toAt)?{toAt:fraction(e.toAt)}:{}),vertices:Array.isArray(e.vertices)?e.vertices.slice(0,24).map(p=>({x:n(p?.x),y:n(p?.y)})):[]});
 }
 return {dir:g.dir==='LR'?'LR':'TB',nodes,edges};
}
function labelLines(label,w){
 const pieces=[];
 for(const line of String(label).split('\n')){
  let build='',used=0;
  const cap=Math.max(3,(w-34)/14);
  for(const c of [...line]){const v=/[\u0020-\u007e]/.test(c)?.56:1;if(used+v>cap&&build){pieces.push(build);build='';used=0;}used+=v;build+=c;}
  pieces.push(build);
 }
 return pieces;
}
function fitNode(v,compact=false){v.w=Math.max(compact?116:size,Math.min(compact?190:230,34+Math.max(...String(v.label).split('\n').map(t=>[...t].reduce((a,c)=>a+(/[\u0020-\u007e]/.test(c)?8:14),0)))));v.h=Math.max(H,labelLines(v.label,v.w).length*20+20);if(v.shape==='circle')v.w=v.h=Math.max(v.w,v.h);}
function layout(g,{compact=false}={}){
 const rank=new Map(g.nodes.map(v=>[v.id,0])), incoming=new Map(g.nodes.map(v=>[v.id,0])), exit=new Map(g.nodes.map(v=>[v.id,[]]));
 for(const edge of g.edges){exit.get(edge.source).push(edge);incoming.set(edge.target,incoming.get(edge.target)+1);}
 // Ignore feedback links only when assigning ranks. Keep every link in the model
 // and route it around the diagram, so a review loop does not invert the reading order.
 const visiting=new Set(), done=new Set(), feedback=new Set();
 function visit(id){
  visiting.add(id);
  for(const e of exit.get(id)){
   if(visiting.has(e.target)){feedback.add(e);continue;}
   if(!done.has(e.target))visit(e.target);
  }
  visiting.delete(id);done.add(id);
 }
 const roots=g.nodes.filter(v=>!incoming.get(v.id));
 for(const v of [...roots,...g.nodes])if(!done.has(v.id))visit(v.id);
 for(const e of feedback)incoming.set(e.target,incoming.get(e.target)-1);
 const queue=g.nodes.filter(v=>!incoming.get(v.id)).map(v=>v.id);
 for(let i=0;i<queue.length;i++)for(const edge of exit.get(queue[i])){
  if(feedback.has(edge))continue;const to=edge.target;
  rank.set(to,Math.max(rank.get(to),rank.get(queue[i])+1));incoming.set(to,incoming.get(to)-1);if(!incoming.get(to))queue.push(to);
 }
 if(queue.length!==g.nodes.length)return false;
 const ranks=[];
 for(const v of g.nodes){fitNode(v,compact);(ranks[rank.get(v.id)]??=[]).push(v);}
 const horizontal=g.dir==='LR',axis=horizontal?'h':'w',depth=horizontal?'w':'h',gap=compact?22:34,rankGap=compact?40:52;
 const spans=ranks.map(row=>row.reduce((w,v)=>w+v[axis]+gap,-gap));
 let position=24;const total=Math.max(...spans);
 ranks.forEach((row,i)=>{const d=Math.max(...row.map(v=>v[depth]));let cursor=24+(total-spans[i])/2;
  for(const v of row){v.x=horizontal?position+(d-v.w)/2:cursor;v.y=horizontal?cursor:position+(d-v.h)/2;cursor+=v[axis]+gap;}position+=d+rankGap;});
 const byId=new Map(g.nodes.map(v=>[v.id,v]));
 const near=Math.min(...g.nodes.map(v=>horizontal?v.y:v.x));
 const far=Math.max(...g.nodes.map(v=>horizontal?v.y+v.h:v.x+v.w));
 let firstLane=0,lastLane=0;
 for(const e of g.edges){
  e.vertices=[];delete e.fromAt;delete e.toAt;
  e.from=horizontal?'right':'bottom';e.to=horizontal?'left':'top';
  const aNode=byId.get(e.source),bNode=byId.get(e.target),back=feedback.has(e);
  if(!back&&rank.get(e.target)-rank.get(e.source)<2)continue;
  const fromFirst=!back&&(horizontal?aNode.y+aNode.h/2:aNode.x+aNode.w/2)<=(near+far)/2;
  e.from=e.to=horizontal?(fromFirst?'top':'bottom'):(fromFirst?'left':'right');
  const a=port(aNode,e.from),b=port(bNode,e.to),r=fromFirst?near-24-firstLane++*14:far+24+lastLane++*14;
  e.vertices=horizontal?[{x:a.x,y:r},{x:b.x,y:r}]:[{x:r,y:a.y},{x:r,y:b.y}];
 }
 return true;
}
const port=(v,s,at=.5)=>({x:v.x+(s==='left'?0:s==='right'?v.w:v.w*at),y:v.y+(s==='top'?0:s==='bottom'?v.h:v.h*at)});
function elbows(from,to,p,q){
 const sides={left:[-1,0],right:[1,0],top:[0,-1],bottom:[0,1]};
 const a=sides[from]||sides.bottom,b=sides[to]||sides.top, ax=a[0]!==0,bx=b[0]!==0;
 if(ax===bx){
  const key=ax?'x':'y',sign=ax?0:1;
  if((q[key]-p[key])*a[sign]>=18&&(q[key]-p[key])*b[sign]<=-18){
   if(ax){const x=(p.x+q.x)/2;return [{x,y:p.y},{x,y:q.y}];}
   const y=(p.y+q.y)/2;return [{x:p.x,y},{x:q.x,y}];
  }
 }
 const u={x:p.x+a[0]*15,y:p.y+a[1]*15},v={x:q.x+b[0]*15,y:q.y+b[1]*15};
 if(ax!==bx)return [u,ax?{x:u.x,y:v.y}:{x:v.x,y:u.y},v];
 if(ax){const y=Math.max(p.y,q.y)+58;return [u,{x:u.x,y},{x:v.x,y},v];}
 const x=Math.max(p.x,q.x)+120;return [u,{x,y:u.y},{x,y:v.y},v];
}
function adaptTerminals(from,to,p,q,vertices){
 const bend=(side,point,nearest)=>side==='left'||side==='right'?{x:nearest.x,y:point.y}:{x:point.x,y:nearest.y};
 const a=bend(from,p,vertices[0]),b=bend(to,q,vertices.at(-1));
 return [a,...vertices,b].filter((v,i,ps)=>!i||v.x!==ps[i-1].x||v.y!==ps[i-1].y);
}
function route(g,e){
 const a=g.nodes.find(v=>v.id===e.source),b=g.nodes.find(v=>v.id===e.target),p=port(a,e.from,e.fromAt),q=port(b,e.to,e.toAt);
 return [p,...(e.vertices?.length?adaptTerminals(e.from,e.to,p,q,e.vertices):elbows(e.from,e.to,p,q)),q];
}
function bounds(g,paths=g.edges.map(e=>route(g,e))){
 const all=paths.flat().concat(g.nodes.flatMap(v=>[{x:v.x,y:v.y},{x:v.x+v.w,y:v.y+v.h}]));
 const x=Math.min(...all.map(v=>v.x))-15,y=Math.min(...all.map(v=>v.y))-15;
 return {x,y,w:Math.max(...all.map(v=>v.x))+15-x,h:Math.max(...all.map(v=>v.y))+15-y};
}
function applyLayout(graph,preset='auto',documentWidth=720){
 const before=clean(graph);if(!before)return null;
 function candidate(dir,compact=false){const g=clean(before);g.dir=dir;return layout(g,{compact})?g:null;}
 if(preset==='vertical'||preset==='horizontal')return candidate(preset==='vertical'?'TB':'LR');
 const other=before.dir==='LR'?'TB':'LR';
 const all=[candidate(before.dir),candidate(other),candidate(before.dir,true),candidate(other,true)].filter(Boolean).map(g=>({g,...bounds(g)}));
 const px=Number.isFinite(documentWidth)?Math.min(1600,Math.max(280,documentWidth)):720;
 // Text in the SVG is 14 px before scaling. Keep it at 12 px or above when possible,
 // preferring the original reading direction and regular spacing if it already fits.
 return (all.find(x=>x.w<=px*14/12)||all.sort((a,b)=>a.w-b.w||a.h-b.h)[0])?.g||null;
}
function labelPoint(points,t=.68){
 const sizes=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
 let left=sizes.reduce((a,b)=>a+b,0)*t;
 for(let i=0;i<sizes.length;i++){const s=sizes[i];if(!s)continue;if(left<=s){const a=points[i],b=points[i+1];return {x:a.x+(b.x-a.x)*left/s,y:a.y+(b.y-a.y)*left/s};}left-=s;}
 return points.at(-1);
}
function rounded(raw){
 const ps=raw.filter((p,i)=>!i||p.x!==raw[i-1].x||p.y!==raw[i-1].y);
 return 'M '+ps[0].x+' '+ps[0].y+ps.slice(1).map((p,i)=>{
  const a=ps[i],b=ps[i+2];if(!b)return ' L '+p.x+' '+p.y;
  const d1=Math.hypot(p.x-a.x,p.y-a.y),d2=Math.hypot(b.x-p.x,b.y-p.y);
  const r=Math.min(7,d1/2,d2/2);const u={x:p.x+(a.x-p.x)*r/d1,y:p.y+(a.y-p.y)*r/d1},v={x:p.x+(b.x-p.x)*r/d2,y:p.y+(b.y-p.y)*r/d2};
  return ' L '+n(u.x)+' '+n(u.y)+' Q '+p.x+' '+p.y+' '+n(v.x)+' '+n(v.y);
 }).join('');
}
const important=(g,id)=>!g.edges.some(e=>e.source===id)||!g.edges.some(e=>e.target===id)||g.edges.filter(e=>e.target===id).length>1;
function svg(graph,theme){
 const g=clean(graph);if(!g)return null;const c=palette[theme==='dark'?'dark':'light'],paths=g.edges.map(e=>route(g,e));
 const {x,y,w,h}=bounds(g,paths);
 const edges=g.edges.map((e,i)=>{
  const r=paths[i],labelPosition=labelPoint(r,e.labelAt??.68),xx=labelPosition.x,yy=labelPosition.y-5;
  const label=e.label?'<text x="'+xx+'" y="'+yy+'" fill="'+c.label+'" stroke="'+c.surface+'" stroke-width="4" paint-order="stroke" font-size="12" text-anchor="middle">'+esc(e.label)+'</text>':'';
  return '<path d="'+rounded(r)+'" fill="none" stroke="'+c.line+'" stroke-width="'+(e.style==='thick'?2.6:1.3)+'" stroke-linejoin="round"'+(e.direction==='both'?' marker-start="url(#arrow)"':'')+(e.direction==='none'?'':' marker-end="url(#arrow)"')+(e.style==='dashed'?' stroke-dasharray="5 4"':'')+'/>'+label;
 }).join('');
 const nodes=g.nodes.map(v=>{
  const cx=v.x+v.w/2,cy=v.y+v.h/2,hero=important(g,v.id),r=v.shape==='pill'?v.h/2:13, fill=hero?c.hero:c.node,stroke=hero?c.focus:c.border;
  const shape=v.shape==='circle'?'<ellipse cx="'+cx+'" cy="'+cy+'" rx="'+v.w/2+'" ry="'+v.h/2+'"':v.shape==='diamond'?'<polygon points="'+cx+','+v.y+' '+(v.x+v.w)+','+cy+' '+cx+','+(v.y+v.h)+' '+v.x+','+cy+'"':'<rect x="'+v.x+'" y="'+v.y+'" width="'+v.w+'" height="'+v.h+'" rx="'+r+'"';
  const lines=labelLines(v.label,v.w);return shape+' fill="'+fill+'" stroke="'+stroke+'" stroke-width="1"/><text text-anchor="middle" font-size="14" fill="'+c.label+'" font-weight="'+(hero?'650':'540')+'">'+lines.map((t,i)=>'<tspan x="'+cx+'" y="'+(cy+(i-(lines.length-1)/2)*20+5)+'">'+esc(t)+'</tspan>').join('')+'</text>';
 }).join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="'+[x,y,w,h].join(' ')+'" font-family="system-ui, Microsoft YaHei UI, sans-serif" role="img"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto-start-reverse" markerUnits="userSpaceOnUse"><path d="M0 1L6.5 4 0 7z" fill="'+c.line+'"/></marker></defs>'+edges+nodes+'</svg>';
}
function image(g,theme){const s=svg(g,theme);return s?'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(s):null;}
const encode=x=>String(x).replace(/[&"<>\[\]{}|`#]/g,c=>'&#'+c.codePointAt(0)+';').replace(/\r?\n/g,'<br/>');
function toFence(g){
 const a=clean(g);if(!a)return '';
 const token=e=>Object.keys(edgeSyntax).find(k=>edgeSyntax[k][0]===e.style&&edgeSyntax[k][1]===e.direction)||'-->';
 const shape={rect:['[',']'],round:['(',')'],pill:['([','])'],circle:['((', '))'],diamond:['{','}']};
 return ['```mermaid','flowchart '+a.dir,...a.nodes.map(v=>v.id+shape[v.shape][0]+'"'+encode(v.label)+'"'+shape[v.shape][1]),...a.edges.map(e=>e.source+' '+token(e)+(e.label?'|'+encode(e.label)+'|':'')+' '+e.target),'```'].join('\n');
}
const api={palette,sourceOf,parse,clean,layout,applyLayout,bounds,fitNode,labelLines,route,elbows,adaptTerminals,important,image,svg,toFence};
root.PageCraftGraph=api;if(typeof module!=='undefined')module.exports=api;
})(globalThis);
