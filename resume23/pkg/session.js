// Node 0.12. Matching pause references are memory-only. Never seek by an OCR estimate.
'use strict';
var crypto=require('crypto'),titles=require('./titles');
module.exports=function(luna,confirm,enabled,play){
 var active=null,turn=0;
 function clear(){turn++;active=null;}
 function valid(p){return active===p&&enabled()&&process.uptime()-p.at<21600;}
 function poll(p){
  if(!valid(p)||!p.used||process.uptime()-p.start>5)return;
  luna.callUrgent('com.webos.service.acb/getForegroundAppInfo',{},function(a){
   if(!valid(p))return;
   if(a&&a.appId&&a.appId!==p.app&&a.appId!=='com.roomremote.alpine')return clear();
   var now=titles.player(a);
   if(!now){setTimeout(function(){poll(p);},250);return;}
   if(now.app!==p.app||now.id!==p.id||now.state!=='paused')return clear();
   confirm(p,function(){
    if(!valid(p)||process.uptime()-p.start>5)return;
    luna.callUrgent('com.webos.service.acb/getForegroundAppInfo',{},function(f){
     if(!valid(p))return;
     var current=titles.player(f);
     clear();
     if(current&&current.app===p.app&&current.id===p.id&&current.state==='paused'&&process.uptime()-p.start<=5)play();
    });
   });
  });
 }
 return {
  clear:clear,
  observe:function(p){
   if(!p)return;
   if(p.state!=='paused'||active&&(active.id!==p.id||active.app!==p.app))clear();
  },
  start:function(){clear();return turn;},
  bind:function(k,p,item){
   if(turn!==k||!enabled()||!p.id||p.state!=='paused'||p.app!==item.app)return;
   active={app:p.app,id:p.id,item:item,at:process.uptime(),key:crypto.randomBytes(16).toString('hex')};
  },
  decorate:function(item){
   if(!active||!valid(active)||active.used||item!==active.item)return item;
   var copy={};Object.keys(item).forEach(function(k){copy[k]=item[k];});copy.session=active.key;return copy;
  },
  arm:function(key,cb){
   var p=active;
   if(!p||!valid(p)||p.used||p.key!==key)return cb(false);
   p.used=true;
   luna.callUrgent('com.webos.media/getActivePipelines',{},function(list){
    if(!valid(p)||!Array.isArray(list)||!list.some(function(v){return v&&v.id===p.id;}))return cb(false);
    luna.callUrgent('com.webos.applicationManager/getForegroundAppInfo',{},function(f){
     if(!valid(p)||!f||f.appId!=='com.roomremote.alpine')return cb(false);
     p.start=process.uptime();
     cb(true);setTimeout(function(){poll(p);},280);
    });
   });
  }
 };
};
