'use strict';
var assert=require('assert'),create=require('./permanent/app-updates');
var id='tv.twitch.tv.starshot.lg';
function scenario(mode){
 var calls=0,installed=false,allow=true,timers=[],offers=0;
 var entry={id:id,version:'1.2.3',folderPath:'/media/cryptofs/apps/usr/palm/applications/'+id};
 function call(path,p,cb){
  var result={returnValue:true};
  if(/listApps$/.test(path))result.apps=installed||mode==='exists'||mode==='appeared'&&offers===2?[entry]:[{id:'system'}];
  else if(/sdx\/send$/.test(path)){
   offers++;assert.equal(p.url,'app/install?app_id='+id);
   var f={appId:id,adultYN:'N',signature:'placeholder',needDowngradeYN:false,packFileSize:90000,unpackFileSize:120000};
   if(mode==='change'&&offers>1)f.packFileSize++;
   if(mode==='wrong')f.appId='other';
   if(mode==='age')f.adultYN='Y';
   if(mode==='missing')delete f.signature;
   if(mode==='downgrade')f.needDowngradeYN=true;
   result.serverResponse={code:200,response:JSON.stringify({appFile:f})};
  }else if(/status$/.test(path))result.status={apps:mode==='busy'?[entry]:[]};
  else if(/ForegroundAppInfo$/.test(path))result.appId=mode==='away'?'other':'com.roomremote.alpine';
  else if(/getAppInfo$/.test(path)&&installed)result.appInfo=entry;
  else if(!/getAppInfo$/.test(path))throw Error(path);
  cb(result);
 }
 var req=create({call:call},function(){return allow;},function(pkg,event){
  assert.equal(pkg,id);calls++;installed=mode!=='failure';event({returnValue:installed});
 },{set:function(fn){timers.push(fn);},clear:function(){}});
 function ask(action,arg,code){var v;req(action,arg,function(c,r){assert.equal(c,code||200);v=r;});assert(v);return v;}
 assert.equal(ask('shop').apps.length,19);ask('detail','unknown',403);ask('get',id,409);
 if(['wrong','age','missing','downgrade'].indexOf(mode)>=0){ask('detail',id,503);assert.equal(calls,0);return;}
 var d=ask('detail',id);
 if(mode==='exists'){assert.equal(d.version,'1.2.3');assert(!offers&&!calls&&!d.ticket);return;}
 assert(d.ticket&&!d.signature&&!d.fileURL);assert.equal(calls,0);
 if(mode==='locked'){allow=false;ask('get',d.ticket,403);return;}
 var j=ask('get',d.ticket).job;ask('get',d.ticket,409);
 while(timers.length)timers.shift()();
 assert(!j.active);assert.equal(calls,mode==='success'||mode==='failure'?1:0);
 if(mode==='success'){
  assert.equal(j.done[0].version,entry.version);assert.equal(ask('shop').installed[id],entry.version);
  ask('get',d.ticket,409);
 }else assert(j.error&&!j.done.length);
}
'success failure busy away change locked exists appeared wrong missing downgrade age'.split(' ').forEach(scenario);
console.log('Store passed 12 scenarios, including single-use confirmation, eligibility and changed inventory.');
