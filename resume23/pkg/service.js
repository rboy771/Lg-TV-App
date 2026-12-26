'use strict';
process.umask(63);
var fs=require('fs'),http=require('http'),cp=require('child_process'),luna=require('../lib/luna'),titles=require('./titles');
var store='family/local-shows.json',app='com.roomremote.alpine',state={enabled:false,items:[]},last=null,watch=null,task=null,serial=0,timer,previous=-1,status='Ready';
var secret=fs.readFileSync('family/access','utf8');
if(!/^[0-9a-f]{64}$/.test(secret))process.exit(1);
try{
 var s=JSON.parse(fs.readFileSync(store,'utf8'));
 if(s.enabled===true&&Array.isArray(s.items)&&s.items.length<=6)state=s;
}catch(ignore){}
function write(next){
 var tmp=store+'.'+process.pid+'.'+Date.now();
 try{fs.writeFileSync(tmp,JSON.stringify(next),{flag:'wx',mode:384});fs.renameSync(tmp,store);state=next;return true;}
 catch(ignore){try{fs.unlinkSync(tmp);}catch(e){}return false;}
}
function allowed(){
 return !fs.existsSync('STOP')&&!fs.existsSync('family/STOP')&&!fs.existsSync('no-recent')&&!fs.existsSync('resume23/STOP');
}
function matches(id,cb){
 luna.callUrgent('com.webos.applicationManager/getForegroundAppInfo',{},function(a){if(a&&a.appId===id)cb();else cb(false);});
}
function confirm(target,cb){
 if(!state.enabled||!allowed())return;
 luna.callUrgent('com.webos.service.acb/getForegroundAppInfo',{},function(a){
  var p=titles.player(a);
  if(!p||p.app!==target.app||p.id!==target.id||p.state!=='paused')return;
  luna.callUrgent('com.webos.surfacemanager/getForegroundAppInfo',{},function(view){
   var cards=view&&view.foregroundAppInfo;
   if(!Array.isArray(cards)||!cards.length||cards[cards.length-1].appId!==p.app)return;
   var req=http.get({socketPath:'/var/lib/roomremote/remote.sock',path:'/api/nav',agent:false},function(res){
    var text='';res.on('data',function(b){text+=b;});res.on('end',function(){
     var n;try{n=JSON.parse(text);}catch(e){return;}
     if(n&&n.dialog===false&&n.overlay===false&&state.enabled&&allowed())cb();
    });
   });req.setTimeout(750,function(){req.abort();});req.on('error',function(){});
  });
 });
}
var session=require('./session')(luna,confirm,function(){return state.enabled&&allowed();},function(){
 try{require('../lib/controls').sendMediaKey('play',function(){});}catch(e){}
});
function recognize(target,turn){
 if(turn!==serial||task||!state.enabled||!allowed()||!last||last.state!=='paused'||last.app!==target.app||last.id!==target.id)return;
 var m=/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo','utf8'));
 if(!m||Number(m[1])<65536){status='Skipped due to low memory';return;}
 var key=session.start();previous=process.uptime();status='Reading pause controls';
 var job=task=cp.execFile('/bin/sh',['resume23/worker','--paused'],{timeout:15000,maxBuffer:8192},function(e,raw){
  if(job!==task)return;task=null;
  if(turn!==serial||!state.enabled||!allowed())return;
  if(e){status='Recognition unavailable';return;}
  var item=titles.parse(target.app,raw);
  if(!item){status='No clear title and episode or timeline';return;}
  if(write({enabled:true,items:titles.merge(state.items,item)})){status='Last pause recognised';session.bind(key,target,item);}else status='Could not save title';
 });
 job.stdin.on('error',function(){});job.stdin.end('PAUSE\n');
}
function changed(a){
 var p=titles.player(a),old=last;session.observe(p);if(old&&p&&old.id===p.id&&old.app===p.app&&old.state===p.state)return;last=p;clearTimeout(timer);
 if(!titles.paused(old,p)||task||!state.enabled||!allowed())return;
 if(previous>=0&&process.uptime()-previous<10)return;
 var turn=serial;
 timer=setTimeout(function(){confirm(p,function(){recognize(p,turn);});},460);
}
function subscribe(){
 if(!state.enabled||watch||!allowed())return;
 watch=new luna.Subscription('com.webos.service.acb/getForegroundAppInfo',{subscribe:true},null,{message:changed,close:function(){session.clear();last=null;clearTimeout(timer);}});
 watch.start();
}
function stop(){
 session.clear();serial++;clearTimeout(timer);last=null;
 if(watch){watch.stop();watch=null;}
 if(task){task.kill();task=null;}
 status='Ready';previous=-1;
}
function handler(req,res){
 function reply(code){
  res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(code===200?JSON.stringify({enabled:state.enabled,items:state.items.map(session.decorate),status:status}):'');
 }
 var h=req.headers,o=h.origin||'';
 if(req.socket.remoteAddress!=='127.0.0.1'||h.host!=='127.0.0.1:51934'||['file://'+app,'file://','null',''].indexOf(o)<0||!/^\/(list|enable|disable|clear|resume\/[0-9a-f]{32})$/.test(req.url))return reply(403);
 if(o)res.setHeader('Access-Control-Allow-Origin',o);
 res.setHeader('Access-Control-Allow-Headers','X-Alpine');res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
 if(req.method==='OPTIONS')return reply(204);
 req.resume();
 var token=h['x-alpine']||'',diff=token.length^64;
 for(var i=0;i<64;i++)diff|=secret.charCodeAt(i)^token.charCodeAt(i);
 if(req.method!=='POST'||diff||!allowed())return reply(403);
 matches(app,function(ok){
  if(ok===false)return reply(403);
  if(req.url.indexOf('/resume/')===0)return session.arm(req.url.slice(8),function(ok){reply(ok?200:409);});
  if(req.url!=='/list'){
   var enable=req.url==='/enable'||(req.url==='/clear'&&state.enabled);
   stop();
   if(!write({enabled:enable,items:req.url==='/enable'?state.items:[]}))return reply(503);
   subscribe();
  }
  reply(200);
 });
}
var server=http.createServer(handler);server.timeout=6000;server.maxConnections=4;
server.listen(51934,'127.0.0.1',subscribe);
process.on('SIGTERM',function(){stop();process.exit(0);});
