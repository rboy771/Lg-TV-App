'use strict';
const vm=require('vm'),fs=require('fs'),assert=require('assert');
const path='com.webos.service.networkinput/test/sendKeyCode';
function setup(result,available=true,manual=false){
 let old=0,direct=0,done=0;
 const bus={available:()=>available,call:(u,data,t,cb)=>{direct++;cb(result===null?Error('timeout'):null,JSON.stringify(result));}};
 const defaults={callUrgent:(u,b,cb)=>{old++;cb({returnValue:true})}};
 const deps={'./lib/palmbus':bus,'./lib/luna':defaults,fs:{existsSync:()=>manual}};
 const ctx={exports:{},require:k=>deps[k]};
 vm.runInNewContext(fs.readFileSync('permanent/app-input.js','utf8'),ctx);
 return {status:ctx.exports.status,send(k,p=path){ctx.exports.call(p,{keyCode:k},()=>done++);return [direct,old,done]}};
}
let x=setup({returnValue:true});
assert.equal(x.status(),'ready');
for(const [i,key] of [105,106,108,103,28,412].entries())assert.deepEqual(x.send(key),[i+1,0,i+1]);
assert.deepEqual(x.send(199),[6,1,7]);assert.deepEqual(x.send(105,'other'),[6,2,8]);
assert.equal(x.status(),'native');
assert.deepEqual(setup({},false).send(105),[0,1,1]);assert.deepEqual(setup({},true,true).send(105),[0,1,1]);
x=setup(null);assert.deepEqual(x.send(105),[1,0,1]);assert.deepEqual(x.send(105),[1,1,2]);
assert.equal(x.status(),'fallback');
x=setup({returnValue:false,errorText:'Denied method call'});assert.deepEqual(x.send(105),[1,1,1]);
for(let missing of [false,true]){
 let n=0,writes=0;
 const data=[{id:'netflix',isEnabled:missing},{id:'amazon',isEnabled:false},{id:'system',isEnabled:true}];
 const cfg={'com.webos.service.preloadmanager.supportAppList':data};
 const call=(p,b,cb)=>{n++;
 if(p.endsWith('/getConfigs'))return cb({configs:cfg});
 if(p.endsWith('/getPreloadPolicy'))return cb({applications:JSON.parse(JSON.stringify(data))});
 assert(p.endsWith('/setPreloadPolicy'));assert.deepEqual(b.application,{id:'netflix',isEnabled:false});writes++;cb({returnValue:true});};
 const deps={fs:{existsSync:()=>true,readFileSync:()=>JSON.stringify({config:{netflix:true,amazon:true}})},'./lib/luna':{call}};
 vm.runInNewContext(fs.readFileSync('permanent/preload.js','utf8'),{process:{argv:['','','boot']},require:k=>deps[k]});
 assert.equal(writes,Number(missing));assert.equal(n,2+writes);
}
console.log('Native keys, timeout, opt-out, access refusal and startup policy checks passed');
