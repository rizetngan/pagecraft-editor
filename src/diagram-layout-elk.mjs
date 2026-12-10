// ELK only proposes a layout. The diagram's labels, relation types and arrow semantics
// stay on the PageCraft model, never on the layout engine's output.
import ELK from 'elkjs/lib/elk.bundled.js';
let elk;
const portSide=(node,p)=> {
  const d=[['left',Math.abs(p.x-node.x)],['right',Math.abs(p.x-node.x-node.w)],
    ['top',Math.abs(p.y-node.y)],['bottom',Math.abs(p.y-node.y-node.h)]];
  return d.sort((a,b)=>a[1]-b[1])[0][0];
};
const along=(v,side,pt)=>side==='left'||side==='right'?(pt.y-v.y)/v.h:(pt.x-v.x)/v.w;
async function candidate(input,direction,model,compact=false){
  const g=model.clean(input);g.dir=direction;
  const nodeIds=new Map(g.nodes.map((node,i)=>[node.id,'node_'+i]));
  const edgeIds=new Map(g.edges.map((edge,i)=>[edge.id,'edge_'+i]));
  g.nodes.forEach(v=>model.fitNode(v,compact));
  const result=await (elk??=new ELK()).layout({
    id:'root',layoutOptions:{
      'elk.algorithm':'layered','elk.direction':direction==='LR'?'RIGHT':'DOWN',
      'elk.edgeRouting':'ORTHOGONAL','elk.spacing.nodeNode':compact?'20':'32',
      'elk.layered.spacing.nodeNodeBetweenLayers':compact?'36':'56',
      'elk.layered.spacing.edgeEdgeBetweenLayers':'13','elk.spacing.edgeNode':'14',
      'elk.layered.considerModelOrder.strategy':'NODES_AND_EDGES',
      'elk.layered.nodePlacement.strategy':'BRANDES_KOEPF',
    },
    children:g.nodes.map(v=>({id:nodeIds.get(v.id),width:v.w,height:v.h})),
    edges:g.edges.map(e=>({id:edgeIds.get(e.id),sources:[nodeIds.get(e.source)],targets:[nodeIds.get(e.target)],
      labels:e.label?[{text:e.label,width:Math.min(260,14+e.label.length*10),height:19}]:[]}))
  });
  const children=new Map(result.children.map(v=>[v.id,v])), edges=new Map((result.edges||[]).map(e=>[e.id,e]));
  const byId=new Map(g.nodes.map(v=>[v.id,v]));
  for(const v of g.nodes){const c=children.get(nodeIds.get(v.id));v.x=c.x;v.y=c.y;}
  for(const e of g.edges){
    delete e.fromAt;delete e.toAt;
    const part=edges.get(edgeIds.get(e.id))?.sections?.[0];
    if(!part)continue;
    const a=byId.get(e.source),b=byId.get(e.target);
    e.from=portSide(a,part.startPoint);e.to=portSide(b,part.endPoint);
    e.fromAt=along(a,e.from,part.startPoint);e.toAt=along(b,e.to,part.endPoint);
    e.vertices=part.bendPoints||[];

  }
  return model.clean(g);
}
export async function layoutElk(input,preset,width,model){
  if(preset==='vertical'||preset==='horizontal')return candidate(input,preset==='vertical'?'TB':'LR',model);
  const other=input.dir==='LR'?'TB':'LR';
  const px=Math.min(1600,Math.max(280,Number(width)||720));
  let best=null;
  for(const [dir,compact] of [[input.dir,false],[other,false],[input.dir,true],[other,true]]){
    const g=await candidate(input,dir,model,compact),{w,h}=model.bounds(g);
    if(w<=px*14/12)return g;
    if(!best||w<best.w||(w===best.w&&h<best.h))best={g,w,h};
  }
  return best?.g||null;
}
