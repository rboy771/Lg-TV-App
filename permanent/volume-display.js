// The user chose Alpine volume across the TV. Only a manual rollback
// restores the prior LG setting. No foreground app owns this switch.
'use strict';
var fs=require('fs'),call=require('./lib/luna').call;
var key='com.webos.surfacemanager.volumeOSD',mark='restore-lg-volume',base='com.webos.service.config/';
var busy=false,hidden=false,attempts=0,retry;
function allowed(){return fs.existsSync('use-launcher')&&!fs.existsSync('STOP')&&!fs.existsSync('normal-volume');}
function set(visible,done){
 var c={};c[key]=visible;
 call(base+'setConfigs',{configs:c},function(r){done(!!(r&&r.returnValue));});
}
function restore(done){
 if(!fs.existsSync(mark))return done(true);
 set(true,function(ok){
  if(ok){hidden=false;try{fs.unlinkSync(mark);}catch(ignore){}}
  done(ok);
 });
}
function sync(){
 if(busy||!allowed())return;
 clearTimeout(retry);busy=true;
 function complete(ok){
  busy=false;hidden=ok;
  if(ok){attempts=0;if(!allowed())restore(function(){});return;}
  if(++attempts<=6)retry=setTimeout(sync,Math.min(8000,attempts*1000));
 }
 call(base+'getConfigs',{configNames:[key]},function(r){
  if(!allowed()||!r||!r.configs||typeof r.configs[key]!=='boolean')return complete(false);
  if(!r.configs[key])return complete(true);
  try{if(!fs.existsSync(mark))fs.writeFileSync(mark,'true\n',{mode:384});}catch(e){return complete(false);}
  set(false,complete);
 });
}
exports.custom=function(){return hidden&&allowed();};
exports.start=sync;
exports.enabled=allowed;
if(require.main===module)restore(function(ok){console.log(ok?'LG volume restored':'Check LG volume setting');if(!ok)process.exitCode=1;});
