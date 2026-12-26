'use strict';
var l=require('./lib/luna').call;
var app='com.roomremote.alpine';
if(process.argv[2]==='status')l('com.webos.applicationManager/getForegroundAppInfo',{},function(a){console.log(a&&a.appId)});
else if(process.argv[2]==='home'||process.argv[2]==='mirror'){
 l('com.webos.applicationManager/launch',{id:process.argv[2]==='home'?app:'com.github.depius.uxair'},function(r){console.log(r&&r.returnValue, r&&r.errorText||'');if(!r||!r.returnValue)process.exitCode=1;});
}
else if(process.argv[2]==='boot'){
 // Don't take over a streaming app, even if Homebrew starts late.
 var tries=0;
 var check=function(){
   l('com.webos.applicationManager/getForegroundAppInfo',{},function(r){
     var id=r&&r.appId;
     if(!id&&tries++<3)return setTimeout(check,2500);
     if(id===app)return;
     if(id&&!/^com\.webos\.app\.(livetv|hdmi[1-4]|home|externalinput\..*|splash|screensaver)$/.test(id))return;
     l('com.webos.applicationManager/launch',{id:app},function(ans){
        if((!ans||!ans.returnValue)&&tries++<4)setTimeout(check,3000);
     });
   });
 };
 check();
}
