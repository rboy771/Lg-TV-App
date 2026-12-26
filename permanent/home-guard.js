// LG webOS 3.9.3. Suppress the stock ribbon only while Alpine is available.
// Leave alerts, Settings, inputs and playback entirely to their owners.
'use strict';
var fs=require('fs'),luna=require('./lib/luna');
var key='com.webos.surfacemanager.disableHome',base='com.webos.service.config/';
var app='/media/developer/apps/usr/palm/applications/com.roomremote.alpine/';
var mark='restore-lg-home',busy=false,again=false,paused=false,watchdog,active=false;
function wanted(){
 return !paused&&fs.existsSync('use-launcher')&&!fs.existsSync('no-ribbon-guard')&&
  !fs.existsSync('STOP')&&fs.existsSync(app+'index.html')&&fs.existsSync(app+'access.js');
}
function set(disable,done){
 var c={};c[key]=disable;
 luna.call(base+'setConfigs',{configs:c},function(r){done(!!(r&&r.returnValue));});
}
function restore(done){
 if(!fs.existsSync(mark))return done(true);
 set(false,function(ok){
  if(ok){active=false;try{fs.unlinkSync(mark);}catch(ignore){}}
  done(ok);
 });
}
function sync(){
 if(busy){again=true;return;}
 busy=true;
 function finish(){
  busy=false;
  if(again){again=false;sync();}
 }
 if(!wanted())return restore(finish);
 luna.call(base+'getConfigs',{configNames:[key]},function(r){
  if(!wanted())return restore(finish);
  if(!r||!r.configs||typeof r.configs[key]!=='boolean')return finish();
  if(r.configs[key]){active=true;return finish();}
  try{if(!fs.existsSync(mark))fs.writeFileSync(mark,'false\n',{flag:'wx',mode:384});}
  catch(e){return finish();}
  set(true,function(ok){active=ok;if(!wanted())again=true;finish();});
 });
}
function verifyAuto(){
 if(!wanted())return;
 var uri='com.webos.settingsservice/';
 luna.call(uri+'getSystemSettings',{category:'general',keys:['homeAutoLaunch']},function(r){
  if(wanted()&&r&&r.settings&&r.settings.homeAutoLaunch==='on'){
   luna.call(uri+'setSystemSettings',{category:'general',settings:{homeAutoLaunch:'off'}},function(){});
  }
 });
}
exports.start=function(healthy,wake){
 var last='',recheck;
 function refresh(){
  sync();clearTimeout(recheck);
  recheck=setTimeout(function(){sync();verifyAuto();},3200);
  clearTimeout(watchdog);
  watchdog=setTimeout(function(){if(!healthy()){paused=true;sync();}},35000);
 }
 refresh();
 var power=new luna.Subscription('com.webos.service.tvpower/power/getPowerState',{subscribe:true},null,{
  message:function(r){
   if(!r||!r.returnValue||!r.state||r.state===last)return;
   var resume=last&&r.state==='Active';last=r.state;
   if(resume){refresh();wake();}
  },close:function(){last='reconnect';}
 });
 power.start();
};
exports.ready=function(){if(paused){paused=false;sync();}};
exports.active=function(){return active;};
if(require.main===module&&process.argv[2]==='restore')restore(function(ok){
 console.log(ok?'Home guard released':'Check Home configuration');if(!ok)process.exitCode=1;
});
