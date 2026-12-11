const svgTheme=theme=>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40"><rect width="160" height="40" fill="'+(theme==='dark'?'#112233':'#eef5ff')+'"/></svg>');
const graph='flowchart LR\nA[Source label] --> B[Target label]';
const code='const [n,setN]=DIL.useState(0,{key:"demo"});DIL.render(__dil.jsx("card",null,'+
 '__dil.jsx("title",null,"Live state"),__dil.jsx("button",{onClick:()=>setN(n+1)},"Increment"),__dil.jsx("text",null,"Clicks: "+n),'+
 '__dil.jsx("code-block",{language:"mermaid",value:'+JSON.stringify(graph)+'})))';
const raw={conversation_id:'switchable-export',title:'Switchable demo',current_node:'m1',mapping:{m1:{parent:'m0',children:[],message:{
 id:'m1', author:{role:'assistant'},channel:'final',recipient:'all',content:{content_type:'text',parts:['DIL message']},
 metadata:{model_dil_v2:{code,constants:{},requiredComponents:[],clientDefinedWidgets:{}}}
}},m0:{parent:null,children:['m1'],message:{id:'m0',author:{role:'assistant'},channel:'final',recipient:'all',content:{content_type:'text',parts:['Demo body\n\n```mermaid\n'+graph+'\n```']},metadata:{}}}}};
const setup=w=>{w.PageCraftDiagram={vectorImage:()=>null,render:async(src,t)=>src===graph?svgTheme(t):null,renderAll:async(entries,t)=>Object.fromEntries(entries.map(e=>[e.key,svgTheme(t)]))}};
module.exports={raw,setup,svgTheme,graph};
