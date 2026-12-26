'use strict';
var assert=require('assert'),create=require('./permanent/app-updates');
function fixture(mode){
 var jobs=[],writes=[],events=[],timers=[],allow=true;
 function row(id,v){return {id:id,version:v,binId:234,title:id,folderPath:'/media/cryptofs/apps/usr/palm/applications/'+id,type:'web',removable:true,systemApp:false};}
 var a=row('a','1.0.9'),b=row('b','2.8.5'),c=row('c','1.0.1'),stub=row('stub','1.0.0'),sys=row('firmware','1.0.0'),dev=row('dev','1.0.0');
 stub.type='stub';sys.systemApp=true;dev.folderPath='/media/developer/apps/usr/palm/applications/dev';
 var apps=[a,b,c,stub,sys,dev],flags=apps.map(function(o){return {id:o.id,status:o===c?'F':'Y'};});
 var update=create({call:function(p,q,cb){
  var r={returnValue:true};events.push(p);
  switch(p){
   case 'com.webos.applicationManager/listApps':r.apps=apps;break;
   case 'com.webos.appUpdateService/status':r.status={apps:flags};break;
   case 'com.webos.appInstallService/status':r.status={apps:mode==='busy'?[{}]:[]};break;
   case 'com.webos.applicationManager/getForegroundAppInfo':r.appId=mode==='away'?'netflix':'com.roomremote.alpine';break;
   case 'com.webos.applicationManager/getAppInfo':r.appInfo=q.id==='a'?a:b;break;
   default:throw Error(p);
  } cb(r);
 }},function(){return allow;},function(id,event){
  writes.push(id);event(mode==='single'?{progress:49}:{details:{id:id,progress:'49'}});
  if(mode==='failure')event({returnValue:false});
  else if(mode!=='unverified'){(id==='a'?a:b).version=id==='a'?'1.0.10':'3.0.0';event({state:'installed'});}
  return function(){};
 },{set:function(fn){timers.push(fn);},clear:function(){}});
 function req(action,arg,expected){var v;update(action,arg,function(code,o){assert.strictEqual(code,expected||200);v=o;});assert(v);return v;}
 function drain(){var n=0;while(timers.length&&n++<12)timers.shift()();}
 var list=req('list'),t=list.tickets;
 assert.deepEqual(list.apps.map(function(x){return x.id;}),['a','b','c']);
 assert(!t.c);assert(t.a&&t.b&&t.all);
 req('start','a',409);req('start',t.a.slice(0,-1)+'8',409);
 if(mode==='stale')flags[0].status='N';
 if(mode==='lock'){allow=false;req('start',t.all,403);req('list',null,403);return;}
 var job=req('start',mode==='single'?t.b:t.all).job;
 req('start',t.all,409);
 if(mode==='cancel')req('stop');
 if(mode==='success'||mode==='single')assert.equal(job.percent,49);
 drain();
 if(mode==='unverified'){assert(job.active);assert.equal(job.done.length,0);assert.deepEqual(writes,['a']);return;}
 assert(!job.active);
 if(['busy','stale','away'].indexOf(mode)!==-1){assert.deepEqual(writes,[]);assert(job.error);return;}
 if(mode==='failure'){assert.deepEqual(writes,['a']);assert(job.error);return;}
 if(mode==='cancel'){assert.deepEqual(writes,['a']);assert(job.cancel);return;}
 assert.deepEqual(writes,mode==='single'?['b']:['a','b']);assert.equal(job.done.length,writes.length);
 assert(!req('list').tickets.b);
}
['success','single','failure','lock','busy','stale','away','unverified','cancel'].forEach(fixture);
console.log('Passed update queue, app eligibility, version checks, replay, denied requests, busy installer, foreground, failure and stop tests');
