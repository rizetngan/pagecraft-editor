import {Graph, Snapline, Selection, History, Point} from '@antv/x6';
import {layoutElk} from './diagram-layout-elk.mjs';

const model=globalThis.PageCraftGraph, $=id=>document.getElementById(id);
let graph=null, dir='TB', p, saved=false, serial=0, selectedEdge=null, initial, original, txt, arranging=false, originalRequested=false;
const words={
 en:{add:'Node',remove:'Delete',arrange:'Preview layout',working:'Organizing connections…',layoutPreview:'Layout preview. Apply to save it or undo to go back.',preset:'Layout preset',auto:'Fit document',vertical:'Top to bottom',horizontal:'Left to right',fit:'Fit',reset:'Restore original',cancel:'Cancel',save:'Apply',new:'New node',undo:'Undo',redo:'Redo',hint:'Double-click to edit text. Drag a node or connect two ports. Select a line to move its bends.',label:'Node text',error:'Could not read the diagram.'},
 zh:{add:'新增节点',remove:'删除',arrange:'预览排版',working:'正在整理连线…',layoutPreview:'排版预览。点「应用修改」保存，也可以撤销。',preset:'流程图版式',auto:'适合正文',vertical:'纵向排列',horizontal:'横向展开',fit:'适合画布',reset:'恢复原图',cancel:'取消',save:'应用修改',new:'新节点',undo:'撤销',redo:'重做',hint:'双击改文字，拖动节点调整位置，从节点边缘拉线。选中连线可调整拐点和端点。',label:'节点文字',error:'无法读取关系图。'},
};
function post(type,data={}){window.parent.postMessage({type,...data},'*');}
Graph.registerRouter('pagecraft-elbow', (vertices,_options,view)=>{
 const a=view.sourceAnchor,b=view.targetAnchor,edge=view.cell,from=readPort(edge.getSource().port).side,to=readPort(edge.getTarget().port).side;
 if(vertices.length)return model.adaptTerminals(from,to,a,b,vertices).map(({x,y})=>new Point(x,y));
 return model.elbows(from,to,a,b).map(({x,y})=>new Point(x,y));
},true);
function readPort(port){const [side,at]=String(port||'').split('@');return {side,...(at!==undefined?{at:Number(at)}:{})};}
function portId(side,at){return Number.isFinite(at)?side+'@'+at:side;}
function positionPort(side,at){
 return {id:portId(side,at),group:'sourceLayout',args:{x:side==='left'?'0%':side==='right'?'100%':(at*100)+'%',y:side==='top'?'0%':side==='bottom'?'100%':(at*100)+'%'}};
}
function ensurePort(id,side,at){
 const node=graph.getCellById(id),key=portId(side,at);
 if(Number.isFinite(at)&&!node.hasPort(key))node.addPort(positionPort(side,at),{ignoreHistory:true});
 return {cell:id,port:key};
}
function snapshot(){
 const currentDir=graph.getNodes()[0]?.getData()?.pagecraftDir||dir;
 const nodes=graph.getNodes().map(v=>({id:v.id,label:v.getData()?.label??'',shape:v.getData()?.shape,...v.getPosition(),w:v.getSize().width,h:v.getSize().height}));
 const ids=new Set(nodes.map(v=>v.id));
 const edges=graph.getEdges().flatMap(e=>{
  const a=e.getSource(), b=e.getTarget();if(!ids.has(a.cell)||!ids.has(b.cell)||a.cell===b.cell)return [];
  const info=e.getData()||{},from=readPort(a.port),to=readPort(b.port);
  return [{id:e.id,source:a.cell,target:b.cell,from:from.side,to:to.side,fromAt:from.at,toAt:to.at,label:info.label??'',style:info.style??'normal',direction:info.direction??'forward',vertices:e.getVertices(),labelAt:typeof e.getLabelAt(0)?.position==='number'?e.getLabelAt(0).position:e.getLabelAt(0)?.position?.distance}];
 });
 return model.clean({dir:currentDir,nodes,edges});
}
function next(prefix){let id;do{id=prefix+(++serial);}while(graph.getCellById(id));return id;}
function nodeConfig(v,g){
 const focus=model.important(g,v.id),wrap=model.labelLines(v.label,v.w).join('\n'),attrs={body:{fill:focus?p.hero:p.node,stroke:focus?p.focus:p.border,strokeWidth:1,rx:v.shape==='pill'?v.h/2:13,ry:v.shape==='pill'?v.h/2:13},
   label:{text:wrap,fill:p.label,fontSize:14,fontWeight:focus?650:540,lineHeight:20,pointerEvents:'none'}};
 const groups={},items=[];
 for(const side of ['top','right','bottom','left']){groups[side]={position:side,attrs:{circle:{r:5,fill:p.surface,stroke:p.focus,strokeWidth:1.5,magnet:true}}};items.push({id:side,group:side});}
 groups.sourceLayout={position:'absolute',attrs:{circle:{r:2.4,fill:p.focus,stroke:'none',magnet:true}}};
 for(const e of g.edges){
   const side=e.source===v.id?e.from:e.target===v.id?e.to:null,at=e.source===v.id?e.fromAt:e.toAt;
   if(!side||!Number.isFinite(at))continue;
   const id=portId(side,at);
   if(!items.some(port=>port.id===id))items.push(positionPort(side,at));
 }
 const shape=v.shape==='circle'?'ellipse':v.shape==='diamond'?'polygon':'rect';
 if(shape==='polygon')attrs.body.refPoints='0,10 10,0 20,10 10,20';
 return {id:v.id,shape,x:v.x,y:v.y,width:v.w,height:v.h,attrs,ports:{groups,items},data:{label:v.label,shape:v.shape,pagecraftDir:g.dir}};
}
function edgeLabel(label,position=.68){return {position,attrs:{label:{text:label,fill:p.label,fontSize:12},body:{fill:p.surface,stroke:'none'}}};}
function edgeConfig(e){
 const marker={name:'block',width:7,height:6,fill:p.line,stroke:p.line};
 return {id:e.id,source:{cell:e.source,port:portId(e.from,e.fromAt)},target:{cell:e.target,port:portId(e.to,e.toAt)},
  vertices:e.vertices,router:{name:'pagecraft-elbow'}, connector:{name:'rounded',args:{radius:7}},
  labels:e.label?[edgeLabel(e.label,e.labelAt)]:[],
  attrs:{line:{stroke:p.line,strokeWidth:e.style==='thick'?2.6:1.3,strokeDasharray:e.style==='dashed'?'5 4':null,sourceMarker:e.direction==='both'?marker:null,targetMarker:e.direction==='none'?null:marker}},
  data:{label:e.label,style:e.style,direction:e.direction}};
}
function recolor(){
 const g=snapshot();if(!g)return;
 for(const v of g.nodes){const el=graph.getCellById(v.id);const hero=model.important(g,v.id);
  el.attr({body:{fill:hero?p.hero:p.node,stroke:hero?p.focus:p.border},label:{fontWeight:hero?650:540}},{ignoreHistory:true});}
}
function useModel(g,resetHistory=false){
 dir=g.dir;selectedEdge=null;graph.cleanSelection();graph.resetCells([...g.nodes.map(v=>graph.createNode(nodeConfig(v,g))),...g.edges.map(e=>{
  const cell=graph.createEdge(edgeConfig(e));if(e.vertices.length)cell.setData({pinned:true},{ignoreHistory:true});return cell;
 })],{ignoreHistory:resetHistory});if(resetHistory)graph.cleanHistory();
}
function fitting(){graph.zoomToFit({padding:28,maxScale:1.15});graph.centerContent();}
function update(){const editable=graph.getSelectedCells().length>0; $('remove').disabled=!editable;$('undo').disabled=!graph.canUndo();$('redo').disabled=!graph.canRedo();}
function editCell(cell, clientX,clientY){
 if(document.querySelector('.node-input'))return;
 const isNode=cell.isNode(), field=document.createElement('textarea');field.className='node-input';field.setAttribute('aria-label',txt.label);field.value=cell.getData()?.label??'';field.maxLength=isNode?300:100;
 field.style.left=Math.max(8,Math.min(innerWidth-220,clientX-105))+'px';field.style.top=Math.max(6,Math.min(innerHeight-90,clientY))+'px';document.body.append(field);field.focus();field.select();
 let hidden=false;function finish(cancel){if(hidden)return;hidden=true;const value=field.value.trim();field.remove();if(cancel||value===(cell.getData()?.label??''))return;
  graph.batchUpdate('label',()=>{
   cell.setData({label:value});
   if(isNode){const size=cell.getSize(),lines=model.labelLines(value,size.width);if(20+lines.length*20>size.height)cell.resize(size.width,20+lines.length*20);cell.attr('label/text',lines.join('\n'));}
   else {const old=cell.getLabelAt(0)?.position;cell.setLabels(value?[edgeLabel(value,typeof old==='number'?old:old?.distance)]:[]);}
  });update();
 }
 field.addEventListener('blur',()=>finish(false));field.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();finish(true);}else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();finish(false);}});
}
function init(data){
 const g=model.clean(data.graph);if(!g){$('status').textContent=txt.error;return;}
 document.documentElement.dataset.theme=data.theme==='dark'?'dark':'light';p=model.palette[document.documentElement.dataset.theme];
 initial=g;original=model.clean(data.original)||g;dir=g.dir;
 graph=new Graph({container:$('canvas'),autoResize:true,grid:{visible:true,type:'dot',size:12,args:{color:p.border,thickness:1}},background:{color:getComputedStyle($('canvas')).backgroundColor},
  panning:{enabled:true,eventTypes:['rightMouseDown','mouseWheel']},mousewheel:{enabled:true,modifiers:['ctrl','meta'],minScale:.2,maxScale:2.2},
  connecting:{snap:{radius:18},allowBlank:false,allowLoop:false,allowNode:false,allowEdge:false,allowMulti:'withPort',highlight:true,
   validateConnection({sourceCell,targetCell,targetMagnet}){return !!(sourceCell&&targetCell&&targetMagnet&&sourceCell.id!==targetCell.id);},
   connector:{name:'rounded',args:{radius:7}},router:{name:'pagecraft-elbow'},
   createEdge(){return this.createEdge({id:next('ePC'),attrs:{line:{stroke:p.line,strokeWidth:1.3,targetMarker:{name:'block',width:7,height:6}}}});}},
  interacting:{edgeLabelMovable:true}});
 graph.use(new Snapline({enabled:true})).use(new Selection({enabled:true,multiple:true,rubberband:true,modifiers:['shift']}))
  .use(new History({enabled:true,beforeAddCommand(_e,args){return !args?.options?.ignoreHistory;}}));
 useModel(initial,true);
 graph.on('edge:selected',({edge})=>{if(selectedEdge&&selectedEdge!==edge)selectedEdge.removeTools();selectedEdge=edge;edge.addTools(['vertices','segments','source-arrowhead','target-arrowhead']);});
 graph.on('edge:unselected',({edge})=>{edge.removeTools();if(selectedEdge===edge)selectedEdge=null;});
 graph.on('edge:change:vertices',({edge,options})=>{if(!options?.ignoreHistory&&options?.ui)edge.setData({pinned:!!edge.getVertices().length},{ignoreHistory:true});});
 let lastClick=null;
 function editHit(e){
  const host=e.target.closest?.('.x6-node,.x6-edge'),id=host?.getAttribute('data-cell-id');
  if(!id||e.target.closest('.x6-port,.x6-edge-tool')){lastClick=null;return;}
  const cell=graph.getCellById(id),now=performance.now();
  if(!cell)return;
  const repeated=lastClick?.id===id&&now-lastClick.time<420&&Math.hypot(e.clientX-lastClick.x,e.clientY-lastClick.y)<9;
  lastClick={id,time:now,x:e.clientX,y:e.clientY};
  if(e.type==='dblclick'||e.detail>1||repeated){lastClick=null;e.preventDefault();editCell(cell,e.clientX,e.clientY);}
 }
 $('canvas').addEventListener('click',editHit,true);
 $('canvas').addEventListener('dblclick',editHit,true);
 graph.on('edge:connected',()=>{recolor();update();});graph.on('selection:changed',update);graph.on('history:change',update);
 $('add').onclick=()=>{
  const g=snapshot(),last=g.nodes.at(-1);if(g.nodes.length>=100)return;
  const v={id:next('NPC'),x:last.x+last.w+34,y:last.y,label:txt.new,shape:'rect'};model.fitNode(v);g.nodes.push(v);
  const node=graph.addNode(nodeConfig(v,g));graph.cleanSelection();graph.select(node);fitting();update();
 };
 $('remove').onclick=()=>{const list=graph.getSelectedCells();if(!list.length||graph.getNodes().every(v=>list.includes(v)))return;graph.removeCells(list);recolor();update();};
 $('undo').onclick=()=>{graph.undo();recolor();update();};$('redo').onclick=()=>{graph.redo();recolor();update();};
 $('arrange').onclick=async()=>{
  if(arranging)return;
  const base=snapshot(),preset=$('layout-preset').value;if(!base)return;
  arranging=true;$('arrange').disabled=true;$('save').disabled=true;
  $('status').textContent=txt.working;
  let g;
  try{g=await layoutElk(base,preset,data.documentWidth,model);}catch{g=model.applyLayout(base,preset,data.documentWidth);}
  finally{arranging=false;$('arrange').disabled=false;$('save').disabled=false;}
  if(!g||JSON.stringify(base)!==JSON.stringify(snapshot())){$('status').textContent=txt.hint;return;}
  originalRequested=false;
  graph.batchUpdate('layout',()=>{
   for(const v of g.nodes){
    const cell=graph.getCellById(v.id);
    cell.position(v.x,v.y);cell.resize(v.w,v.h);cell.attr('label/text',model.labelLines(v.label,v.w).join('\n'));
    cell.setData({pagecraftDir:g.dir});
   }
   for(const e of g.edges){
    const cell=graph.getCellById(e.id);
    cell.setSource(ensurePort(e.source,e.from,e.fromAt));cell.setTarget(ensurePort(e.target,e.to,e.toAt));cell.setVertices(e.vertices);
    cell.setData({pinned:!!e.vertices.length});
   }
  });fitting();update();$('status').textContent=txt.layoutPreview;
 };
 $('fit').onclick=fitting;
 $('reset').onclick=()=>{originalRequested=true;graph.batchUpdate('restore',()=>{graph.removeCells(graph.getCells());graph.model.addCells([...original.nodes.map(v=>graph.createNode(nodeConfig(v,original))),...original.edges.map(v=>graph.createEdge(edgeConfig(v)))]);});dir=original.dir;fitting();update();};
 $('save').onclick=()=>{if(saved)return;const g=snapshot();if(g){saved=true;post('pc-graph-apply',{graph:g,restoreOriginal:originalRequested&&JSON.stringify(g)===JSON.stringify(original)});}};
 $('cancel').onclick=()=>post('pc-graph-cancel');
 document.addEventListener('keydown',e=>{if(e.target?.matches('textarea,input,select')||e.isComposing)return;if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();$('remove').click();}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('redo'):$('undo')).click();}});
 requestAnimationFrame(()=>{fitting();update();document.documentElement.dataset.graphReady='1';});
}
window.addEventListener('message',e=>{
 if(e.source!==window.parent||e.data?.type!=='pc-graph-init'||graph)return;
 txt=words[String(e.data.locale).startsWith('zh')?'zh':'en'];
 $('add').querySelector('span').textContent=txt.add;
 for(const id of ['remove','arrange','fit','reset','cancel','save'])$(id).textContent=txt[id];
 for(const id of ['undo','redo']){$(id).title=txt[id];$(id).setAttribute('aria-label',txt[id]);}
 $('layout-preset').setAttribute('aria-label',txt.preset);
 for(const option of $('layout-preset').options)option.textContent=txt[option.value];
 $('status').textContent=txt.hint;try{init(e.data);}catch(error){console.error(error);$('status').textContent=txt.error;}
});
