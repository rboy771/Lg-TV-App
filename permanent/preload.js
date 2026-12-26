'use strict';
var call=require('./lib/luna').call, fs=require('fs');
var key='com.webos.service.preloadmanager.supportAppList',file='preload-original.json';
var action=process.argv[2],targets=['vudu','com.webos.app.tips','netflix','com.webos.app.browser','youtube.leanback.v4','amazon','com.webos.app.voice','com.webos.app.discovery','com.disney.disneyplus-prod'];
function get(cb){call('com.webos.service.config/getConfigs',{configNames:[key]},function(r){
 var a=r&&r.configs&&r.configs[key]; if(!Array.isArray(a))throw Error('missing preload list');cb(a);
});}
function live(cb){call('com.webos.service.preloadmanager/getPreloadPolicy',{},function(r){
 if(!r||!Array.isArray(r.applications))throw Error('policy unavailable');cb(r.applications)
});}
function flags(a){var v={};a.forEach(function(t){v[t.id]=t.isEnabled});return v;}
function report(){get(function(a){console.log('config',flags(a));live(function(b){console.log('live',flags(b))})})}
if(action==='status')report();
else if(action==='off'||action==='restore'||action==='boot'){
 get(function(a){live(function(b){
 if(!fs.existsSync(file)){if(action!=='off')throw Error('no baseline');fs.writeFileSync(file,JSON.stringify({config:flags(a),live:flags(b)}),{mode:384,flag:'wx'})}
 var old=JSON.parse(fs.readFileSync(file,'utf8')), queue=[],current=flags(b);
 a.forEach(function(t){
 if(targets.indexOf(t.id)<0||old.config[t.id]!==true)return;
 if(action==='boot'&&current[t.id]===false)return;
 t.isEnabled=action==='restore';
 queue.push({id:t.id,isEnabled:action==='restore'?old.live[t.id]!==false:false});
 });
 function next(){
 if(!queue.length)return action==='boot'?undefined:report();
 var t=queue.shift();
 call('com.webos.service.preloadmanager/setPreloadPolicy',{application:t},function(r){console.log(t.id,r&&r.returnValue);next()});
 }
 if(action==='boot')return next();
 var configs={}; configs[key]=a;
 call('com.webos.service.config/setConfigs',{configs:configs},function(r){console.log('saved',r&&r.returnValue);next()});
 })});
}
