// Room Remote entry point, Glasshouse 0.188.0. Target Node 0.12.
'use strict';
process.umask(63);
console.debug = function () {};
var fs = require('fs'), os = require('os'), http = require('http');
var luna = require('./lib/luna');
var controls;
var input=require('./app-input');
function getControls(){
 if(controls)return controls;
 var c=require('./lib/controls'),telemetry=require('./lib/telemetry');
 var config={allowControl:true,allowPower:false};
 telemetry.init({config:config,luna:luna.call,tvwebVersion:'0.188.0'});
 c.init({config:config,luna:luna.call,lunaUrgent:input.call,
    clearLunaCache:function(){},telemetry:telemetry});
 controls=c;
 return c;
}
var navigation = require('./navigation');
var socket = __dirname + '/remote.sock';
function allowed(a,v) {
  switch (a) {
    case 'standby': return v===true;
    case 'rcu': return ['left','right','up','down','ok','home','back'].indexOf(v) >= 0;
    case 'media': return ['playPause','rewind','fastForward'].indexOf(v) >= 0;
    case 'mute': return typeof v === 'boolean';
    case 'volumeStep': return v === 1 || v === -1;
    default: return false;
  }
}
var standbyBusy=false;
function handler(req,res) {
  function reply(code,data) {
    if (res.headersSent) return;
    res.writeHead(code, {'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(data));
  }
  function reject(status) { reply(status,{ok:false}); }
  if (req.method === 'GET' && req.url === '/api/nav') {
    var status=navigation.status();
    status.appKeys=input.status();
    status.volumeSteps=input.volumeStats();
    status.ribbonSuppressed=require('./home-guard').active();
    return reply(200,status);
  }
  if (req.method === 'GET' && req.url === '/api/stats') {
    // HomeKit can start as soon as the private socket is ready.
    // The live audio subscription is already starting. Mute is optional.
    var stats={uptime:os.uptime(),mem:{total:os.totalmem()},version:'0.188.0'};
    var muted=navigation.muteState();
    if(typeof muted==='boolean')stats.muted=muted;
    stats.volume=navigation.currentVolume();
    return reply(200,stats);
  }
  if (req.method !== 'POST' || req.url !== '/api/control') return reject(404);
  if (req.headers['content-type'] !== 'application/json') return reject(415);
  var length=Number(req.headers['content-length']);
  if (!(length>=2 && length<=256) || req.headers['transfer-encoding']) return reject(413);
  var body='';
  req.setEncoding('utf8');
  req.on('data',function(s){body+=s;});
  req.on('end',function(){
    var msg;
    try { msg=JSON.parse(body); } catch(e) { return reject(400); }
    if (!msg || !allowed(msg.action,msg.value)) return reject(403);
    if(msg.action==='volumeStep'){
      return input.volume(msg.value,function(ok){reply(200,{ok:ok});},navigation.currentVolume());
    }
    if(msg.action==='standby'){
      // Only the private HomeKit socket reaches this route. Never toggle,
      // retry an uncertain power-off or expose a wake or reboot action.
      if(fs.existsSync('no-standby')||fs.existsSync('STOP'))return reject(403);
      if(standbyBusy)return reject(409);
      standbyBusy=true;
      return luna.callUrgent('com.webos.service.tvpower/power/powerOff',{reason:'remoteKey'},function(r){
        standbyBusy=false;
        reply(200,{ok:!!(r&&r.returnValue)});
      });
    }
    if((msg.action==='media'||msg.action==='rcu'&&msg.value==='home')&&navigation.dialogBusy()){
      return reply(200,{ok:true});
    }
    if(msg.action==='rcu' && msg.value==='home' && fs.existsSync('use-launcher')){
      return navigation.home(function(ok){reply(200,{ok:ok});});
    }
    function sendLG(){getControls().doControl(msg.action,msg.value,function(r){ reply(200,{ok:!!(r && r.ok)}); });}
    if(msg.action==='rcu')return navigation.key(msg.value,function(){reply(200,{ok:true});},sendLG);
    sendLG();
  });
}
if (require.main === module) {
  var server = http.createServer(handler);
  // Upgrade only on the private 0600 Unix socket. No network listener.
  server.on('upgrade',function(req,socket,head){
    socket.on('error',function(){socket.destroy();});
    socket.on('end',function(){socket.end();});
    if(req.method!=='GET'||req.url!=='/api/arrows'||req.headers.upgrade!=='alpine-arrows-v1'||head.length)return socket.destroy();
    socket.setTimeout(0);
    var dirs={76:'left',82:'right',85:'up',68:'down'};
    socket.on('data',function(buf){
      if(buf.length!==1||!dirs[buf[0]])return socket.destroy();
      if(!socket.write(navigation.arrow(dirs[buf[0]])?'1':'0'))socket.destroy();
    });
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: alpine-arrows-v1\r\n\r\n');
    socket.resume();
  });
  server.timeout=15000;
  server.maxConnections=4;
  server.listen(socket,function(){
    fs.chmodSync(socket,384);
    fs.writeFileSync(__dirname+'/pid',String(process.pid));
    navigation.start();
    setTimeout(getControls,2300);
    console.log('Glasshouse 0.188.0 remote ready');
  });
} else {
  module.exports={allowed:allowed,handler:handler};
}
