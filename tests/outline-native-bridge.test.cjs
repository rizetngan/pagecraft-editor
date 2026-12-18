const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
function service() {
  let listener;
  const injections = [];
  const event = addListener => ({addListener});
  const chrome = {
    runtime:{onInstalled:event(()=>{}),onMessage:event(fn=>{listener=fn;})},
    commands:{onCommand:event(()=>{})},
    storage:{local:{get:async()=>({})}},
    scripting:{executeScript:async args=>{injections.push(args);return [{result:{code:'available'}}];}}
  };
  const dir = path.join(__dirname,'../extension');
  const context = vm.createContext({chrome,URL,importScripts(...files) {
    for (const file of files) vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context);
  }});
  vm.runInContext(fs.readFileSync(path.join(dir,'background.js'),'utf8'),context);
  return {injections, send(message,sender) {
    return new Promise(resolve => {
      if (listener(message,sender,resolve) !== true) resolve(null);
    });
  }};
}
const request = {type:'outline:native',action:'probe',messageId:'target-exact',token:'01234567-89ab-4cde-abcd-0123456789ab',path:'/g/project/c/thread-42'};
const sender = {tab:{id:3}, frameId:0, documentId:'live-document', url:'https://chatgpt.com/c/previous'};
test('outline bridge is limited to the top document and the exact message; supports SPA routes', async()=>{
  const {send,injections}=service();
  assert.equal((await send(request,sender)).code,'available');
  assert.equal(injections.length,1);
  const job=injections[0];
  assert.equal(job.world,'MAIN');
  assert.equal(job.target.tabId,3);
  assert.equal(job.target.documentIds[0],'live-document');
  assert.equal(job.func.name,'pagecraftOutlineNative');
  assert.equal(job.args[0].chatId,'thread-42');
  assert.equal(job.args[0].messageId,'target-exact');
  assert.equal(job.args[0].path,request.path);
  assert.equal(job.args[0].action,'probe');
});
test('outline bridge refuses other domains, subframes, shared and invalid routes or arbitrary actions', async()=>{
  const {send,injections}=service();
  assert.equal(await send(request,{...sender,url:'https://example.org/c/thread-42'}),null);
  for (const [message,source] of [
    [request,{...sender,frameId:2}],
    [{...request,path:'/share/thread-42'},sender],
    [{...request,path:'https://example.org/c/thread-42'},sender],
    [{...request,token:'invalid'},sender],
    [{...request,messageId:'bad id'},sender],
    [{...request,action:'some-function'},sender]
  ]) assert.equal((await send(message,source)).code,'unsupported');
  assert.equal(injections.length,0);
});
