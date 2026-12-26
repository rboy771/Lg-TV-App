// LG Node 0.12. Only send the six navigation and two volume keys via the
// in-process binding. Never retry a key after ambiguous delivery.
'use strict';
var fs=require('fs'),luna=require('./lib/luna'),bus=require('./lib/palmbus');
var sendKey='com.webos.service.networkinput/test/sendKeyCode';
var disabled=false,used=false;
exports.status=function(){
 if(disabled||fs.existsSync('normal-app-keys')||!bus.available())return 'fallback';
 return used?'native':'ready';
};
exports.call=function(uri,data,cb,appId){
 if(uri!==sendKey||appId||!data||[103,108,105,106,28,412,114,115].indexOf(data.keyCode)<0||
    disabled||fs.existsSync('normal-app-keys')||!bus.available()){
  return luna.callUrgent(uri,data,cb,appId);
 }
 bus.call(uri,JSON.stringify(data),600,function(err,raw){
  var r;
  try{if(!err&&raw)r=JSON.parse(raw);}catch(ignore){}
  if(r&&r.returnValue===true){used=true;return cb(r,raw);}
  disabled=true;
  if(r&&r.returnValue===false&&/denied|permission/i.test(r.errorText||'')){
   return luna.callUrgent(uri,data,cb,appId);
  }
  cb(r||null,raw||'');
 });
};
// The iPhone can repeat a relative VolumeSelector write. There is no
// release message. Only accelerate a fresh run of real writes. No timer.
var steps={received:0,accepted:0,failed:0,peakMs:0,burst:0,extra:0},last=null,direction=0;
function elapsed(start){
 var d=process.hrtime(start);return d[0]*1000+d[1]/1e6;
}
exports.volumeStats=function(){return steps;};
exports.volume=function(step,done,level){
 if(step!==1&&step!==-1)return done(false);
 steps.burst=(last&&direction===step&&elapsed(last)<420)?steps.burst+1:1;
 var start=last=process.hrtime();direction=step;steps.received++;
 var twice=steps.burst>=3&&!fs.existsSync('normal-volume-taps')&&typeof level==='number'&&
   (step<0?level>1:level<55);
 function complete(r){
  var ok=!!(r&&r.returnValue===true);
  if(ok&&twice&&start===last&&elapsed(start)<90){
   twice=false;
   return exports.call(sendKey,{keyCode:step===1?115:114},function(extra){
    if(extra&&extra.returnValue)steps.extra++;
    complete(r);
   });
  }
  if(ok)steps.accepted++;else steps.failed++;
  steps.peakMs=Math.max(steps.peakMs,Math.round(elapsed(start)));
  done(ok);
 }
 exports.call(sendKey,{keyCode:step===1?115:114},function(r){
  if(r&&r.returnValue===false){
   return luna.callUrgent(step===1?'com.webos.audio/volumeUp':'com.webos.audio/volumeDown',{},complete);
  }
  complete(r);
 });
};
