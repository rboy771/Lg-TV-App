const vm=require('vm'),fs=require('fs'),assert=require('assert');
const alpine='com.roomremote.alpine';
function trial(state='enabled',groups=[],initial=false){
 let marked=initial,active=true,timer,held,hold=false,sets=[];
 const files={existsSync:k=>k==='use-launcher'||(k==='no-grid-wifi'&&!active),lstatSync:()=>({uid:0,isFile:()=>marked,size:1}),readFileSync:()=>'1',writeFileSync:()=>{marked=true;},unlinkSync:()=>{marked=false;}};
 const service={call:(path,payload,cb)=>{
   if(path.endsWith('/getstate'))return cb({returnValue:true,P2P:'enabled',listenState:state});
   if(path.endsWith('/getgroups')){
    let f=()=>cb({returnValue:true,groups});
    if(hold)held=f;else f();return;
   }
   assert.deepEqual(Object.keys(payload),['listenState']);state=payload.listenState;sets.push(state);cb({returnValue:true});
 }};
 let mod={exports:{},require:k=>k==='fs'?files:service,setTimeout:f=>(timer=f,1),clearTimeout:()=>{timer=null}};
 vm.runInNewContext(fs.readFileSync('permanent/grid-wifi.js','utf8'),mod);
 return {sets,enter(id){mod.exports.foreground(id);if(timer)timer();},resume(id){state='enabled';timer=null;mod.exports.foreground(id,true);if(timer)timer();},disable(){active=false;},defer(){hold=true;},release(){held();},marked(){return marked;}};
}
let t=trial();t.enter(alpine);assert(t.marked());t.enter('netflix');assert(t.marked());t.enter('youtube.leanback.v4');assert(t.marked());t.enter('com.example.homebrew');assert(t.marked());t.enter('com.webos.app.miracast');assert(!t.marked());assert.deepEqual(t.sets,['disabled','enabled']);
t=trial('disabled');t.enter(alpine);t.enter('netflix');assert.deepEqual(t.sets,[]);
t=trial('enabled',[{}]);t.enter(alpine);t.enter('netflix');assert.deepEqual(t.sets,[]);
t=trial('disabled',[],true);t.enter('com.palm.app.settings');assert.deepEqual(t.sets,['enabled']);
t=trial();t.disable();t.enter(alpine);assert.deepEqual(t.sets,[]);
t=trial();t.defer();t.enter(alpine);t.enter('com.palm.app.settings');t.release();assert.deepEqual(t.sets,[]);
console.log('Grid, exit, original opt-out, active group, restart, manual opt-out and stale reply checks passed');

for(let id of ['netflix','amazon','youtube.leanback.v4','third.party.app','com.example.homebrew','com.github.depius.uxair','com.webos.app.livetv']){
 t=trial();t.enter(id);assert(t.marked(),id);t.enter('com.webos.app.connectionwizard');assert(!t.marked());
}
t=trial('enabled',[{}]);t.enter('netflix');assert.deepEqual(t.sets,[]);
console.log('App discovery checks passed');
t=trial();t.enter(alpine);t.resume(alpine);assert.deepEqual(t.sets,['disabled','disabled']);
t=trial('enabled',[{}]);t.resume(alpine);assert.deepEqual(t.sets,[]);
console.log('Same-app resume and active casting checks passed');
