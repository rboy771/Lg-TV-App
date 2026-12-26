// Foreground renderer priority on rooted LG webOS 3.x TVs.
// Only touch a unique child process for one of our two apps. Verify its
// parent, uid, process name, initial priority and kernel start tick.
'use strict';
var fs=require('fs'),execFile=require('child_process').execFile;
var children=require('./lib/children'),luna=require('./lib/luna');
var active=null,target='',epoch=0,queued=false,working=false;
function allowed(id){return id==='com.roomremote.alpine'||id==='com.roomremote.channel';}
function snapshot(pid){
 if(!/^[1-9][0-9]{1,6}$/.test(String(pid)))return null;
 try{
  var base='/proc/'+pid+'/',s=fs.readFileSync(base+'stat','utf8').split(' ');
  if(s[1]!=='(WebAppMgr)'||Number(s[3])<=1||!/^Uid:\s+999\s+999\s/m.test(fs.readFileSync(base+'status','utf8')))return null;
  if(fs.readFileSync('/proc/'+s[3]+'/comm','utf8').trim()!=='WebAppMgr')return null;
  return {pid:String(pid),born:s[21],nice:Number(s[18])};
 }catch(e){return null;}
}
function matches(x,n){
 var now=snapshot(x.pid);
 return now&&now.born===x.born&&now.nice===n;
}
function canBoost(){return fs.existsSync('use-launcher')&&!fs.existsSync('normal-priority')&&!fs.existsSync('STOP');}
function apply(task,from,to,skip,done){
 children.launch(function(){
  if(skip()||!matches(task,from))return done(false);
  execFile('/usr/bin/renice',['-n',String(to),'-p',task.pid],{timeout:1200},function(err){
   done(!err&&!!matches(task,to));
  });
 });
}
function run(){
 if(working)return;
 queued=false;working=true;
 var turn=epoch,wanted=target;
 function done(){working=false;if(queued||turn!==epoch)run();}
 function boost(){
  if(!allowed(wanted)||turn!==epoch||!canBoost())return done();
  luna.call('com.webos.applicationManager/running',{},function(r){
   var rows=r&&r.running;
   if(turn!==epoch||!Array.isArray(rows))return done();
   var apps=rows.filter(function(t){return t.id===wanted&&t.appType==='web';});
   if(apps.length!==1)return done();
   var id=apps[0].webprocessid;
   if(!id||rows.filter(function(t){return String(t.webprocessid)===String(id);}).length!==1)return done();
   var task=snapshot(id);
   if(!task||task.nice!==0)return done();
   task.id=wanted;
   apply(task,0,-2,function(){return turn!==epoch||!canBoost();},function(ok){if(ok)active=task;done();});
  });
 }
 if(active){
  var old=active;active=null;
  apply(old,-2,0,function(){return false;},function(){boost();});
 }else boost();
}
exports.foreground=function(id){
 var next=allowed(id)&&canBoost()?id:'';
 // An in-place update can replace the process without changing the app ID.
 if(next===target&&(working||queued||!next||active&&matches(active,-2)))return;
 target=next;epoch++;queued=true;run();
};
