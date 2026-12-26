// Alpine may only receive keys from the authenticated TV backend.
// No key material, key events or app history are saved here.
'use strict';
var http=require('http'),fs=require('fs'),luna=require('./lib/luna');
var priority=require('./priority'),osd=require('./volume-display');
var ribbon=require('./home-guard');
var wifi=require('./grid-wifi'),smart=require('./smart-arrows');
var hud='com.roomremote.hud',hudUp=false,warming=false,warmTimer,warm=false;
var inFlight=false,lastWanted=null,awaitingUntil=0,card='',generation=0;
// Use kernel uptime. An RTC correction during Wi-Fi setup must not
// trigger the timers early. Commands from the user never wait for these.
function laterOf(delay,seconds){
 return Math.max(delay,Math.ceil((seconds-require('os').uptime())*1000));
}
function preload(delay){
 clearTimeout(warmTimer);
 warmTimer=setTimeout(function(){
  if(hudUp||warming||warm||!enabled()||fs.existsSync('no-display')||!card)return;
  if((lastInteraction&&Date.now()-lastInteraction<2400)||Date.now()<returningUntil){
   preload(4000);return;
  }
  try{
   var available=/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo','utf8'));
   if(available&&Number(available[1])<155*1024)return;
  }catch(ignore){}
  warming=true;
  luna.call('com.webos.applicationManager/launch',{id:hud,preload:'full'},function(r){
   warming=false;warm=!!(r&&r.returnValue&&!hudUp);
  });
 },laterOf(delay,90));
}
function showLatest(){
 if(dialogUp){lastWanted=null;return;}
 if(inFlight||!lastWanted||!enabled()||fs.existsSync('no-display'))return;
 var p=lastWanted;lastWanted=null;inFlight=true;warm=false;
 clearTimeout(warmTimer);awaitingUntil=Date.now()+1800;
 luna.callUrgent('com.webos.applicationManager/launch',{id:hud,params:p},function(r){
  inFlight=false;
  if(!r||!r.returnValue)awaitingUntil=0;
  if(lastWanted)return showLatest();
  preload(2500);
 });
}
function levelChange(value,muted){
 if(dialogUp)return;
 if(!enabled()||!osd.enabled())return;
 if(front===a&&live(waiter)&&waiter.ready&&waiter.hud){
  if(!waiter.res.write('level '+value+' '+(muted?1:0)+'\n'))finish('');
  return;
 }
 if(!card||fs.existsSync('no-display'))return;
 lastWanted={level:value,muted:muted};showLatest();
}
// On this firmware the top overlay can take a key. Dismiss just our
// own transient volume window before sending navigation to the same app.
function clearBar(key,dispatch,drop){
 if(!hudUp&&Date.now()>=awaitingUntil)return dispatch();
 var turn=generation,owner=dialogSerial;lastWanted=null;awaitingUntil=0;
 luna.callUrgent('com.webos.applicationManager/closeByAppId',{id:hud},function(){
  setTimeout(function(){if(owner===dialogSerial&&turn===generation&&card)dispatch();else drop();},100);
 });
}
var collection=require('./collection.json'),volumeSub=null,lastLevel='',listing=false;
function library(res){
 if(listing){res.writeHead(503);res.end();return;}
 listing=true;
 luna.call('com.webos.applicationManager/dev/listApps',{},function(r){
  listing=false;
  if(front!==a||!r||!r.returnValue||!Array.isArray(r.apps)){
   res.writeHead(503);res.end();return;
  }
  var found=r.apps.filter(function(app){return collection.indexOf(app.id)>=0;}).map(function(app){return app.id;});
  res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(found));
 });
}
// Use the audio service's volume, never infer the level from button presses.
var mutedNow=null,firstGridMs=0;
exports.muteState=function(){return mutedNow;};
exports.currentVolume=function(){return lastLevel?Number(lastLevel.split(' ')[0]):null;};
function volume(){
 var sub=new luna.Subscription('com.webos.audio/getVolume',{subscribe:true},null,{
  message:function(r){
   if(!r||typeof r.volume!=='number'||typeof r.muted!=='boolean')return;
   mutedNow=r.muted;
   var max=r.volumeMax>0?r.volumeMax:100;
   var value=Math.max(0,Math.min(100,Math.round(100*r.volume/max)));
   var level=value+' '+(r.muted?1:0);
   var old=lastLevel;lastLevel=level;
   if(old&&level!==old)levelChange(value,r.muted);
  },close:function(){lastLevel='';mutedNow=null;}
 });
 volumeSub=sub;sub.start();
}
var liveTV='com.webos.app.livetv',a='com.roomremote.alpine',h='org.webosbrew.hbchannel',panel='com.roomremote.channel',front='',fromAlpine=false;
var flows=0,acks=0,waiter=null,screen='',serial=0,waiting=[],timer=null;
function live(w){return w&&!w.res.finished&&w.res.socket&&!w.res.socket.destroyed;}
function finish(key){
  var w=waiter;waiter=null;if(!w)return false;
  clearTimeout(w.pulse);clearTimeout(w.timer);
  if(!live(w))return false;
  w.res.end(key||'');return true;
}
function enabled(){return fs.existsSync('use-launcher')&&!fs.existsSync('STOP');}
function home(cb){
 clearTimeout(gridTimer);
 luna.callUrgent('com.webos.applicationManager/launch',{id:a,params:{alpineReturn:true}},function(r){
  cb(!!(r&&r.returnValue));
 });
}
// Resolve on foreground change, including packages installed after startup.
// The internal catalogue panel retains its own in-menu Back controls.
var developer=false;
function homebrewApp(id){
 if(!id||id===a||id===panel||id===hud||!(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id)))return false;
 return id===h||collection.indexOf(id)>=0||
  fs.existsSync('/media/developer/apps/usr/palm/applications/'+id+'/appinfo.json');
}
exports.home=home;
// webOS normally reclaims the grid as soon as another card opens.
// A single optional warm launch, only with ample RAM. Never pin it in memory.
var lastInteraction=0,gridTimer,gridPrepared=false,backTimes=[],lastBack=0,returningUntil=0;
var streaming=['netflix','amazon','youtube.leanback.v4','com.disney.disneyplus-prod','com.apple.appletv.web','spotify-beehive','bbc.news.3.0','bbc.iplayer.3.0','com.fvp.itv','com.fvp.ch4','com.fvp.uktv','demand5'];
function streamApp(id){return streaming.indexOf(id)!==-1;}
function lgExit(id){return /^(com[.]webos[.]app[.](home|livetv|launcher)|com[.]palm[.]app[.]launcher)$/.test(id);}
function direct(done){
 if(returningUntil>Date.now())return done();
 returningUntil=Date.now()+3000;
 // A failed return is never permission to open the system ribbon.
 home(function(ok){if(!ok)returningUntil=0;done();});
}
function burst(key){
 var t=Date.now();
 if(key!=='back'){backTimes=[];lastBack=0;return false;}
 if(!streamApp(card))return false;
 lastBack=t;backTimes=backTimes.filter(function(n){return t>=n&&t-n<2100;});
 backTimes.push(t);
 if(backTimes.length<4||fs.existsSync('no-back-shortcut'))return false;
 backTimes=[];return true;
}
function prepareGrid(){
 clearTimeout(gridTimer);
 gridPrepared=false;
 if((!developer&&!streamApp(card)&&card!==liveTV&&!/^com[.]webos[.]app[.]hdmi[1-4]$/.test(card))||card==='com.github.depius.uxair')return;
 var turn=generation,tries=0;
 function attempt(){
  if(turn!==generation||!enabled()||fs.existsSync('no-grid-preload'))return;
  var m;
  try{m=/MemAvailable:\s+(\d+) kB/.exec(fs.readFileSync('/proc/meminfo','utf8'));}catch(e){return;}
  // Leave the CPU to a freshly launched player and its profile picker.
  if(streamApp(card)&&lastInteraction&&Date.now()-lastInteraction<2200){
   if(++tries<3)gridTimer=setTimeout(attempt,2400);
   return;
  }
  if(hudUp||!m||Number(m[1])<(streamApp(card)?205:180)*1024){
   if(++tries<3)gridTimer=setTimeout(attempt,5500);
   return;
  }
  luna.call('com.webos.applicationManager/launch',{id:a,preload:'full'},function(r){
   if(turn===generation)gridPrepared=!!(r&&r.returnValue);
  });
 }
 gridTimer=setTimeout(attempt,laterOf(developer?3200:streamApp(card)?5500:1800,75));
}
function observe(list){
 var top=list.length&&list[list.length-1].appId===hud,previous=hudUp;
 hudUp=!!top;
 if(hudUp){warm=false;awaitingUntil=0;list=list.slice(0,-1);}
 else if(previous){warm=false;awaitingUntil=0;preload(700);}
 var current=list.length?list[list.length-1].appId:'';
 if(current!==card){
  card=current;
  if(enabled()&&(streamApp(card)||card==='tv.twitch.tv.starshot.lg'))discover.add(card);
  lastInteraction=0;wifi.foreground(card);backTimes=[];if(current){returningUntil=0;if(!lgExit(current))lastBack=0;}generation++;lastWanted=null;developer=homebrewApp(card);prepareGrid();
  if(card&&!hudUp){
   // A warm volume overlay survives ordinary foreground changes.
   // Do not launch a second preload at the profile picker.
   preload(card===a?9000:1400);
  }
 }
 return list;
}
function release(){
 clearTimeout(timer);timer=null;
 var q=waiting;waiting=[];
 // A later foreground app must never receive delayed OK presses.
 q.forEach(function(job){if(front===a&&job.key!=='back')job.fallback();else job.done();});
}
// Between the tile and LG's tuner the app can briefly be absent,
// or be the splash. Do not pass an early Back to the system ribbon.
var liveUntil=0,liveCancelled=false,quietBack=0;
// webOS 3.9.3 leaves the foreground card unchanged during system dialogs.
// Watch the compositor's visibility records. The notification service can
// omit close on a button press. No polling, stored log lines, or alert bodies.
var surfaces={},dialogUp=false,dialogSerial=0,openedAt=0,closedAt=0;
var dialogStats={watching:false,opened:0,closed:0,routed:0,dropped:0};
function since(t,limit){var d=Date.now()-t;return t>0&&d>=0&&d<limit;}
function afterDialog(){return !dialogUp&&since(closedAt,220);}
exports.dialogBusy=function(){return dialogUp||afterDialog();};
function visibility(name,visible){
 if(visible===!!surfaces[name])return;
 if(visible){surfaces[name]=true;openedAt=Date.now();dialogStats.opened++;}
 else{delete surfaces[name];dialogStats.closed++;}
 dialogUp=Object.keys(surfaces).length>0;dialogSerial++;
 if(!dialogUp)closedAt=Date.now();
 // Never send a queued action across a change of input owner.
 clearTimeout(timer);timer=null;var q=waiting;waiting=[];
 q.forEach(function(j){j.done();});
 lastBack=0;backTimes=[];liveUntil=0;liveCancelled=false;quietBack=0;returningUntil=0;
 lastWanted=null;
 if(dialogUp&&hudUp)luna.callUrgent('com.webos.applicationManager/closeByAppId',{id:hud},function(){});
}
function surfaceRecords(data){
 var re=/(?:^|\n)[^\n]{0,80} user\.info surface-manager-starfish \[\] LSM NL_VSC \{"app_id":"(com[.]webos[.]app[.][a-zA-Z0-9._-]+)","visible":(true|false),"window_type":" *_WEBOS_WINDOW_TYPE_(ALERT|INPUTALERT|PINCODE|PINCODEPROMPT|DIALOG|POPUP|GLOBALACTIONS)"\}[ \t\r]*(?=\n|$)/g,m;
 while((m=re.exec(data)))visibility(m[1],m[2]==='true');
}
function watchDialogs(){
 if(fs.existsSync('no-dialog-focus')||!fs.watch)return;
 var path='/var/log/messages',watch=null,offset=0,ino=null,retry=null;
 function recover(){
  if(watch){watch.close();watch=null;}
  dialogStats.watching=false;
  if(!retry)retry=setTimeout(function(){retry=null;attach();},500);
 }
 function read(){
  var fd=-1;
  try{
   var stat=fs.lstatSync(path);
   if(!stat.isFile()||stat.uid!==0)throw Error('unexpected log');
   if(stat.ino!==ino||stat.size<offset){ino=stat.ino;offset=0;}
   if(stat.size<=offset)return;
   var size=Math.min(stat.size-offset,16384),buf=new Buffer(size);
   fd=fs.openSync(path,'r');
   var n=fs.readSync(fd,buf,0,size,stat.size-size);
   var data=buf.toString('utf8',0,n),end=data.lastIndexOf('\n');
   if(end>=0){
    offset=stat.size-size+n-Buffer.byteLength(data.slice(end+1),'utf8');
    if(data.indexOf(' LSM NL_VSC ')!==-1)surfaceRecords(data.slice(0,end+1));
   }
  }catch(e){recover();}
  finally{if(fd!==-1)fs.closeSync(fd);}
 }
 function attach(){
  try{
   var s=fs.lstatSync(path);
   if(!s.isFile()||s.uid!==0)throw Error('unexpected log');
   if(ino===null){ino=s.ino;offset=s.size;}
   watch=fs.watch(path,function(event){
    if(event==='rename')return recover();
    read();
   });
   watch.on('error',recover);dialogStats.watching=true;read();
  }catch(e){recover();}
 }
 attach();
}
function dialogKey(key,done,fallback){
 if(!dialogUp&&!afterDialog())return false;
 if(!dialogUp||key==='home'||(key==='ok'&&since(openedAt,170))){
  dialogStats.dropped++;done();
 }else{
  // Send one standard webOS navigation press. LG owns selection and dismissal.
  dialogStats.routed++;fallback();
 }
 return true;
}

function armLive(){
 if(dialogUp)return;
 liveUntil=Date.now()+5500;liveCancelled=false;quietBack=0;
}
function liveBack(done,fallback){
 var now=Date.now();
 if(quietBack>now){done();return true;}
 if(liveUntil<=now&&front!==liveTV)return false;
 if(front===liveTV){
  liveCancelled=false;liveUntil=0;quietBack=now+950;
  direct(done);
 }else{
  liveCancelled=true;done();
 }
 return true;
}
function changed(r){
 var list=observe(r&&Array.isArray(r.foregroundAppInfo)?r.foregroundAppInfo:[]);
 if(!Array.isArray(list)||!list.length){priority.foreground('');front='';finish('');release();return;}
 var was=front,id=list[list.length-1].appId;
 priority.foreground(id);
 if(id===panel){front=panel;release();return;}
 if(id===h&&was!==h)fromAlpine=was===a;
 front=id===a||id===h||id===liveTV?id:'other';
 if(id!==a){finish('');screen='';release();}
 if(dialogUp)return;
 if(id===liveTV&&liveCancelled&&Date.now()<liveUntil&&enabled()){
  liveBack(function(){});return;
 }
 if(id!==liveTV&&id!==a&&!lgExit(id)&&!/(splash|loading)$/.test(id)){
  liveUntil=0;quietBack=0;liveCancelled=false;
 }
 if(lastBack&&Date.now()-lastBack<4500&&lgExit(id)&&enabled()){
  lastBack=0;direct(function(){});
 }
 if(was===h&&id!==h){
  var restore=fromAlpine;fromAlpine=false;
  if(restore && /^(com[.]webos[.]app[.](home|livetv|launcher)|com[.]palm[.]app[.]launcher)$/.test(id) && enabled()){
   home(function(){});
  }
 }
}
function send(k){
 var w=waiter;
 if(!live(w))return false;
 if(!w.flow)return finish(k);
 if(!w.ready)return false;
 w.sent++;
 // Each key is an independent line. Keep the client buffer bounded.
 var ok=w.res.write(k+(w.timed?' '+Date.now():'')+'\n');
 if(!ok||w.sent>=1024)finish('');
 return true;
}
function drain(){
 while(front===a&&waiting.length&&send(waiting[0].key))waiting.shift().done();
 if(!waiting.length){clearTimeout(timer);timer=null;}
}
// Only three fixed launch images. The helper verifies the installed original,
// never accepts paths and removes its transient mount independently of Node.
var preparing=false,artState='idle';
function prepareArt(id,res){
 if(preparing||front!==a||fs.existsSync('no-stream-art')){res.writeHead(409);res.end();return;}
 var child,answered=false;preparing=true;
 function answer(ok){
  if(answered)return;
  answered=true;artState=ok?'prepared':'skipped';
  res.writeHead(ok?204:503);res.end();
 }
 function stop(code){preparing=false;answer(false);if(code===0)artState='restored';}
 try{
  child=require('child_process').spawn('/bin/sh',['/var/lib/roomremote/arrival/show',id],{stdio:['ignore','pipe','ignore']});
  child.stdout.once('data',function(b){answer(String(b).trim()==='ready');});
  child.once('error',stop);child.once('close',stop);
 }catch(e){stop(1);}
}
var updater,discover=require('./discover');
function pulse(w){
 if(waiter!==w||!live(w)||!w.ready||!w.flow)return;
 if(!w.res.write('ping\n'))return finish('');
 w.pulse=setTimeout(function(){pulse(w);},6000);
}
function accept(req,res){
 if(req.url.indexOf('/tuned/')===0&&enabled())return discover.tuned(req,res,card);
 var directory=req.url==='/discover'||req.url==='/clear-recent';
 var update=/^\/updates\/(list|status|stop|start)(?:\/([a-f0-9]{32}\.(?:all|[0-9]{1,4})))?$/.exec(req.url);
 if(!update)update=/^\/updates\/(shop)$/.exec(req.url)||/^\/updates\/(detail)\/([a-z0-9.-]{1,80})$/.exec(req.url)||/^\/updates\/(get)\/([a-f0-9]{32})$/.exec(req.url);
 var o=req.headers.origin||'';
 var art=/^\/arrival\/(netflix|amazon|bbc[.]news[.]3[.]0)$/.exec(req.url);
 var route=/^\/(?:(flow)\/|(ready)\/(\d{1,12})\/)?(grid|settings|remote|menu|catalogue|updates|library|details|available|installed|blocked|confirm|download|error)$/.exec(req.url);
 if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!=='127.0.0.1:51909'||
  ['file://'+a,'file://','null',''].indexOf(o)<0||(!directory&&!route&&!update&&!art&&req.url!=='/live-intent')){
  res.writeHead(403);res.end();return;
 }
 if(o)res.setHeader('Access-Control-Allow-Origin',o);
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Access-Control-Allow-Headers','X-Alpine, Content-Type, X-Processed, X-Measure, X-Hud');
 res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
 res.setHeader('Access-Control-Max-Age','600');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
 var key='';
 try{key=fs.readFileSync('family/access','utf8');}catch(e){}
 var v=req.headers['x-alpine']||'',diff=0;
 for(var i=0;i<64;i++)diff|=key.charCodeAt(i)^v.charCodeAt(i);
 if(req.method!=='POST'||v.length!==64||key.length!==64||diff||(front!==a&&front!==panel)||!enabled()||fs.existsSync('family/STOP')){
  res.writeHead(403);res.end();return;
 }
 req.resume();
 if(req.url==='/live-intent'&&front===a){
  armLive();res.writeHead(204);res.end();return;
 }
 if(directory&&front===a){
  if(req.url==='/clear-recent'){res.writeHead(discover.clear()?204:503);return res.end();}
  return luna.call('com.webos.applicationManager/listApps',{},function(r){
   if(front!==a||!r||!Array.isArray(r.apps)){res.writeHead(503);return res.end();}
   res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(discover.snapshot(r.apps)));
  });
 }
 if(art)return prepareArt(art[1],res);
 if(update){
  if(front!==a||((/^(start|detail|get)$/.test(update[1]))!==!!update[2])){res.writeHead(403);res.end();return;}
  if(!updater)updater=require('./app-updates')(luna,function(){
    return front===a&&!dialogUp&&enabled()&&!fs.existsSync('no-app-updates')&&!fs.existsSync('family/STOP');
  });
  return updater(update[1],update[2],function(code,body){
   res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(body));
  });
 }
 if(!route){res.writeHead(403);res.end();return;}
 if(route[4]==='updates'){
  if(front!==a||req.url!=='/updates'){res.writeHead(403);res.end();return;}
  return luna.call('com.webos.appUpdateService/status',{},function(r){
   var apps=r&&r.returnValue&&r.status&&r.status.apps;
   if(!Array.isArray(apps)){res.writeHead(503);res.end();return;}
   res.writeHead(200,{'Content-Type':'application/json'});
   res.end(JSON.stringify(apps.filter(function(t){return t&&t.status==='Y'&&streamApp(t.id);}).map(function(t){return t.id;})));
  });
 }
 if(route[4]==='library'){
  if(front!==a||req.url!=='/library'){res.writeHead(403);res.end();return;}
  return library(res);
 }
 if(route[2]){
  if(!waiter||!waiter.flow||waiter.id!==Number(route[3])){res.writeHead(409);res.end();return;}
  var current=waiter;
  if(!current.ready){
   // The initial foreground event can precede renderer registration.
   // Recheck once after this stream settles, never from a direction key.
   setTimeout(function(){
    if(current===waiter&&front===a&&live(current))priority.foreground(a);
   },700);
   if(!firstGridMs&&front===a)firstGridMs=Math.round(require("os").uptime()*1000);
   current.ready=true;current.hud=req.headers['x-hud']==='1';acks++; clearTimeout(current.timer);
   if(front===a)ribbon.ready();
   if(current.flow&&front===a)current.pulse=setTimeout(function(){pulse(current);},6000);
   current.timer=setTimeout(function(){if(waiter===current)finish('');},240000);
  }
  screen=route[4];
  if(current.test&&/^[0-9]{1,6},[0-9]{1,6},[0-9]{1,6},$/.test(req.headers['x-measure']||'')){
   current.timed=true;current.stats=req.headers['x-measure'];
  }
  if(current.test)current.ack=Number(req.headers['x-processed'])||0;
  res.writeHead(204);res.end();drain();return;
 }
 finish('');
 screen=route[4];
 var w=waiter={id:++serial,res:res,flow:!!route[1],sent:0,ack:0,test:fs.existsSync("measure-input"),ready:false};
 w.timer=setTimeout(function(){if(waiter===w)finish('');},w.flow?2800:25000);
 res.on('close',function(){if(waiter===w){clearTimeout(w.pulse);clearTimeout(w.timer);waiter=null;}});
 
 res.setHeader('Content-Type','text/plain; charset=utf-8');
 if(w.flow){
  flows++;
  res.setHeader('Content-Type','text/event-stream; charset=utf-8');
  res.setHeader('X-Content-Type-Options','nosniff');
  req.socket.setNoDelay(true);
  w.res.write('hello '+w.id+(w.test?' test':'')+'\n'+new Array(8193).join(' ')+'\n');
  setTimeout(function(){if(waiter===w&&!w.ready&&live(w))w.res.write('ping\n');},200);
 }else drain();
}
exports.start=function(){
 osd.start();volume();
 var sub=new luna.Subscription('com.webos.surfacemanager/getForegroundAppInfo',{subscribe:true},null,{
  message:changed,close:function(){observe([]);priority.foreground('');front='';fromAlpine=false;finish('');release();}
 });
 sub.start();watchDialogs();
 var srv=http.createServer(accept);srv.timeout=270000;srv.maxConnections=6;
 srv.on('error',function(){finish('');});srv.listen(51909,'127.0.0.1');
 ribbon.start(function(){
  return !!front&&(front!==a||(live(waiter)&&waiter.ready));
 },function(){
  // Quick Start can resume the same card with no foreground-change event.
  // Preserve a live stream and never take focus from a playing app.
  if(!enabled())return;
  try{require('./wake-query').refresh();}catch(ignore){}
  if(front===a&&waiter&&waiter.ready&&live(waiter))waiter.res.write('ping\n');
  wifi.foreground(card,true);osd.start();
  if(front===a&&waiter&&!waiter.ready)finish('');
 });
};
exports.status=function(){return {dialog:dialogUp,focus:dialogStats,appArrows:smart.status(),active:!!live(waiter),firstGridMs:firstGridMs,screen:front===panel?'overlay':front===a?screen:front===h?'brew':front===liveTV?'live':'',fromAlpine:fromAlpine,homebrew:developer,prepared:gridPrepared,art:artState,stream:!!(waiter&&waiter.ready),intervals:waiter&&waiter.gaps||null,timing:waiter&&waiter.stats||null,volume:!!lastLevel,custom:osd.custom(),overlay:hudUp,warm:warm,sent:waiter&&waiter.test?waiter.sent:null,processed:waiter&&waiter.test?waiter.ack:null,pending:waiting.length,flows:flows,acks:acks};};
// Streamers and other third-party apps can receive a single LG remote
// tap directly. Keep system surfaces, overlays and app transitions on
// their usual route. The display and Back shortcut share state here.
function appArrow(k){
 if(front!=='other'||!card||hudUp||inFlight||waiting.length||
    Date.now()<awaitingUntil||Date.now()<returningUntil||!enabled())return false;
 if(k!=='up'&&k!=='down'&&k!=='left'&&k!=='right')return false;
 if(!streamApp(card)&&!developer&&(!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(card)||
    /^(com[.](webos|palm|lge)[.]|LG|system)/.test(card)||
    !fs.existsSync('/media/cryptofs/apps/usr/palm/applications/'+card+'/appinfo.json')))return false;
 if(!smart.send(k))return false;
 lastInteraction=Date.now();backTimes=[];lastBack=0;
 return true;
}
exports.arrow=function(k){
 if(dialogUp)return false;
 if(afterDialog()){dialogStats.dropped++;return true;}
 if(appArrow(k))return true;
 if(front!==a||screen!=='grid'||hudUp||!live(waiter)||!waiter.ready||!waiter.flow||waiting.length||!enabled())return false;
 if(k!=='up'&&k!=='down'&&k!=='left'&&k!=='right')return false;
 if(waiter.test){
  var ts=Date.now(),gap=ts-(waiter.lastArrow||ts);
  if(!waiter.gaps)waiter.gaps=[0,0,0,0,0,0];
  if(waiter.lastArrow)waiter.gaps[gap<40?0:gap<70?1:gap<110?2:gap<170?3:gap<250?4:5]++;
  waiter.lastArrow=ts;
 }
 return send(k);
};
exports.key=function(key,done,fallback){
 if(dialogKey(key,done,fallback))return;
 if(streamApp(card))lastInteraction=Date.now();
 if(front!==a&&(hudUp||Date.now()<awaitingUntil)){
  return clearBar(key,function(){dispatch(key,done,fallback);},done);
 }
 dispatch(key,done,fallback);
};
function dispatch(key,done,fallback){
 if(key==='back'&&enabled()&&liveBack(done,fallback))return;
 if(key==='back'&&enabled()&&(!front||/(splash|loading)$/.test(card)))return done();
 if(appArrow(key))return done();
 if(key==="back"&&returningUntil>Date.now()&&front!==a&&enabled())return done();
 // Only the paired iPhone path. Leave the physical remote untouched.
 if(front!==a&&enabled()&&(burst(key)||(key==='back'&&(lgExit(card)||developer)))){
  return direct(done);
 }
 if(front!==a||!/^(up|down|right|left|ok|back)$/.test(key)||!enabled())return fallback();
 if(!waiting.length&&send(key))return done();
 if(!screen)return key==='back'?done():fallback();
 // Legacy clients reconnect per press. Deliver as soon as a request arrives.
 waiting.push({key:key,done:done,fallback:fallback});
 if(!timer)timer=setTimeout(release,55);
};
