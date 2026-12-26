const fs=require('fs'),vm=require('vm'),assert=require('assert');
const files=new Set(['use-launcher']),events=[],timers=[];
let response=true,auto='on',home=false,power,disconnect,healthy=true,wakes=0;
const luna={
 callUrgent(uri,p,cb){events.push(uri);cb({returnValue:true});},
 call(uri,p,cb){
  const name='com.webos.surfacemanager.disableHome';
  if(uri.endsWith('getConfigs'))return cb({returnValue:true,configs:{[name]:home}});
  if(uri.endsWith('setConfigs'))home=p.configs[name];
  else if(uri.endsWith('getSystemSettings'))return cb({settings:{homeAutoLaunch:auto}});
  else if(uri.endsWith('setSystemSettings'))auto=p.settings.homeAutoLaunch;
  else throw Error(uri);
  cb({returnValue:true});
 },
 Subscription:function(path,p,id,cb){power=cb.message;disconnect=cb.close;return {start(){}};}
};
function load(name){
 const deps={fs:{existsSync:p=>files.has(p)||p.startsWith('/media/developer/'),writeFileSync:p=>files.add(p),unlinkSync:p=>files.delete(p)},
 './lib/luna':luna,'./lib/palmbus':{available:()=>true,call(uri,p,ms,cb){
  events.push(JSON.parse(p).keyCode);cb(null,JSON.stringify(response===null?null:{returnValue:response}));
 }}};
 const ctx={process,require:k=>deps[k],module:{},exports:{},clearTimeout:t=>{if(t)t.dead=true;},setTimeout:(fn,ms)=>{const t={fn,ms};timers.push(t);return t;}};
 vm.runInNewContext(fs.readFileSync('permanent/'+name+'.js','utf8'),ctx);return ctx.exports;
}
const input=load('app-input');
for(const v of [-1,-1,-1,1,1,1,1])input.volume(v,ok=>assert(ok));
input.volume(0,ok=>assert(!ok));
assert.deepStrictEqual(events,[114,114,114,115,115,115,115]);assert.equal(timers.length,0);
assert.equal(input.volumeStats().burst,4);
response=null;input.volume(1,ok=>assert(!ok));assert.equal(events.length,8);
response=false;load('app-input').volume(-1,ok=>assert(ok));assert.equal(events[9],'com.webos.audio/volumeDown');
response=true;events.length=0;
const fast=load('app-input');
for(const step of [1,1,1,-1,-1,-1,-1])fast.volume(step,ok=>assert(ok),30);
assert.deepStrictEqual(events,[115,115,115,115,114,114,114,114,114,114]);
assert.equal(fast.volumeStats().extra,3);assert.equal(timers.length,0);
for(const step of [1,1,1])fast.volume(step,ok=>assert(ok),60);
assert.equal(fast.volumeStats().extra,3);
const guard=load('home-guard');
guard.start(()=>healthy,()=>wakes++);
function advance(){const q=timers.splice(0);for(const t of q)if(!t.dead)t.fn();}
advance();assert(home&&guard.active());assert.equal(auto,'off');
function state(s){power({state:s,returnValue:true});}
state('Active');state('Active');assert.equal(wakes,0);
state('Suspend');home=false;auto='on';state('Active');assert(home);advance();assert.equal(auto,'off');assert.equal(wakes,1);
disconnect();home=false;state('Active');advance();assert(home);assert.equal(wakes,2);
healthy=false;state('Suspend');state('Active');advance();assert(!home);
guard.ready();assert(home);files.add('no-ribbon-guard');state('Suspend');state('Active');advance();assert(!home);
console.log('Single and accelerated taps, high volume, reversal, no run-on, ambiguous delivery, resume, Home guard and recovery passed.');
