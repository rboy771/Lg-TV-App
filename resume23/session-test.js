'use strict';
const assert=require('assert'),boot=require('./pkg/session'),ids=['amazon','netflix','com.disney.disneyplus-prod'];
for(const app of ids)for(const mode of ['ok','already','gone','wrong','changed','dialog','stale','repeat','unknown','turnedOff','race','foreground','clear']){
 let active=true,played=0,armed=false,requests=0,next;
 const p={state:'paused',id:'p1',app},item={app,title:'Example'};
 const luna={callUrgent(method,payload,cb){
  if(method.includes('getActivePipelines'))return cb(mode==='gone'?[]:[{id:'p1'}]);
  if(method.includes('applicationManager'))return cb({appId:mode==='foreground'?'other':'com.roomremote.alpine'});
  requests++;return cb({appId:mode==='wrong'?ids[(ids.indexOf(app)+1)%3]:app,returnValue:true,acbs:[{isFullScreen:true,pipelineId:mode==='changed'||mode==='race'&&requests>1?'p2':'p1',playStateNow:mode==='already'?'playing':'paused'}]});
 }};
 const sess=boot(luna,(t,cb)=>{if(mode!=='dialog')cb()},()=>active,()=>played++);
 const timer=global.setTimeout;global.setTimeout=f=>next=f;
 const k=sess.start();sess.bind(k,p,item);const key=sess.decorate(item).session;
 assert(key&&!item.session);assert(!sess.decorate({app,title:'Example'}).session);
 if(mode==='stale')sess.observe({app,id:'p1',state:'playing'});
 if(mode==='turnedOff')active=false;
 sess.arm(mode==='unknown'?'invalid':key,r=>armed=r);
 if(mode==='clear')sess.clear();
 if(mode==='repeat')sess.arm(key,r=>assert(!r));
 if(next)next();global.setTimeout=timer;
 assert.equal(played,mode==='ok'||mode==='repeat'?1:0,mode);
}
console.log('39 simulated session checks passed');
