import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeOriginalSave} from '../src/local-html-original-save.mjs';
const raw='<!doctype html>\r\n<p>原文</p>\r\n',edited=raw.replace('原文','第一版'),again=raw.replace('原文','第二版');
const encoded=(s,bom=true)=>new TextEncoder().encode((bom?'\uFEFF':'')+s);
function fixture({bom=true,wrongName=false,permission='granted'}={}){
  const state={bytes:encoded(raw,bom),picks:0,writes:0,opens:0,aborts:0,permission,requests:0};
  const h={
    name:wrongName?'另一份.html':'原文件.html',
    async getFile(){return new Blob([state.bytes]);},
    async queryPermission(){return state.permission;},
    async requestPermission(){state.requests++;return state.permission;},
    async createWritable(options){
      assert.equal(options.mode,'exclusive');state.opens++;
      let pending;
      return {async write(x){pending=x;if(state.externalDuringWrite)state.bytes=encoded('另一个程序');},
        async close(){state.writes++;state.bytes=pending;},
        async abort(){state.aborts++;}};
    }
  };
  const scope={location:{protocol:'file:'},async showOpenFilePicker(o){state.picks++;assert.equal(o.multiple,false);return [h];}};
  return {state,scope,save:makeOriginalSave(scope,raw,bom,'原文件.html')};
}
test('explicitly pick original once, preserve BOM and newlines and use same target for later changes',async()=>{
  const {state,save}=fixture();
  assert.equal(save.supported,true);
  assert.equal(await save.write(()=>edited),true);
  assert.deepEqual(state.bytes,encoded(edited));
  assert.equal(await save.write(()=>again),true);
  assert.deepEqual(state.bytes,encoded(again));
  assert.equal(await save.write(()=>again),false);
  assert.equal(state.picks,1);assert.equal(state.writes,2);
});
test('never overwrite a wrong or changed file, with a message the UI can keep visible',async()=>{
  const wrong=fixture({wrongName:true});
  await assert.rejects(wrong.save.write(()=>edited),/请选择当前打开的原 HTML/);
  assert.equal(wrong.state.opens,0);

  const before=fixture();before.state.bytes=encoded('外部改动');
  await assert.rejects(before.save.write(()=>edited),err=>err.conflict&&err.message.includes('本次没有覆盖'));
  assert.equal(before.state.opens,0);assert.equal(before.save.bound,false);

  const after=fixture();
  await after.save.write(()=>edited);
  after.state.bytes=encoded('外部改动');
  await assert.rejects(after.save.write(()=>again),err=>err.conflict&&err.message.includes('当前编辑仍保留'));
  assert.equal(after.state.opens,1);assert.equal(after.state.writes,1);
  assert.deepEqual(after.state.bytes,encoded('外部改动'));
});
test('conflict after opening the write stream aborts it without committing',async()=>{
  const {state,save}=fixture({bom:false});state.externalDuringWrite=true;
  await assert.rejects(save.write(()=>edited),{conflict:true});
  assert.equal(state.opens,1);assert.equal(state.aborts,1);assert.equal(state.writes,0);
  assert.deepEqual(state.bytes,encoded('另一个程序'));
});
test('permission denial opens no stream and can be corrected without choosing the file again',async()=>{
  const {state,save}=fixture({permission:'denied'});
  await assert.rejects(save.write(()=>edited),/没有原文件的写入权限/);
  assert.equal(state.opens,0);assert.equal(state.requests,1);
  state.permission='granted';assert.equal(await save.write(()=>edited),true);
  assert.equal(state.picks,1);
});
test('selection cancellation and unsupported page never write',async()=>{
  const abort=new DOMException('cancel','AbortError');
  const scope={location:{protocol:'file:'},async showOpenFilePicker(){throw abort;}};
  await assert.rejects(makeOriginalSave(scope,raw,false,'x.html').write(()=>edited),{name:'AbortError'});
  scope.location.protocol='https:';
  await assert.rejects(makeOriginalSave(scope,raw,false,'x.html').write(()=>edited),/请使用「另存 HTML」/);
});
