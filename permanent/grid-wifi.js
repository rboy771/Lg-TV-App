// Work around periodic Wi-Fi Direct listening delays on this LG.
// The normal Wi-Fi link, P2P master switch and saved groups are never changed.
'use strict';
var fs=require('fs'),luna=require('./lib/luna');
var uri='com.webos.service.wifi/p2p/',mark='/tmp/alpine-paused-listen';
var grid=false,busy=false,again=false,timer,attempt=0;
function owned(){
 try{var s=fs.lstatSync(mark);return s.uid===0&&s.isFile()&&s.size===1&&fs.readFileSync(mark,'utf8')==='1';}catch(e){return false;}
}
function claim(){
 if(owned())return true;
 try{fs.writeFileSync(mark,'1',{flag:'wx',mode:384});return true;}catch(e){return false;}
}
function clear(){if(owned())try{fs.unlinkSync(mark);}catch(e){}}
function wanted(){return grid&&fs.existsSync('use-launcher')&&!fs.existsSync('STOP')&&!fs.existsSync('no-grid-wifi');}
function run(){
 if(busy){again=true;return;}
 var pause=wanted();
 if(!pause&&!owned())return;
 busy=true;
 function done(){
  busy=false;
  if(again||pause!==wanted()){again=false;return schedule(50);}
  // Allow for network startup and LG enabling listen mode late in boot.
  if(attempt<3&&(pause||owned()))schedule([4500,18000,50000][attempt++]);
 }
 luna.call(uri+'getstate',{},function(s){
  if(!s||!s.returnValue||pause!==wanted())return done();
  if(s.P2P!=='enabled'){if(s.P2P==='disabled')clear();return done();}
  if(s.listenState===(pause?'disabled':'enabled')){if(!pause)clear();return done();}
  if(s.listenState!==(pause?'enabled':'disabled'))return done();
  luna.call(uri+'getgroups',{},function(g){
   if(!g||!g.returnValue||!Array.isArray(g.groups)||g.groups.length||pause!==wanted())return done();
   if(pause?!claim():!owned())return done();
   luna.call(uri+'setstate',{listenState:pause?'disabled':'enabled'},function(r){
    if(!pause&&r&&r.returnValue)clear();
    if(pause&&r&&r.returnValue===false)clear();
    done();
   });
  });
 });
}
function schedule(delay){clearTimeout(timer);timer=setTimeout(run,delay);}
exports.foreground=function(id,resume){
 // Keep the link responsive on every app. Allow discovery in the LG
 // connection UI, on recovery surfaces and when no app is in front.
 var next=!!id&&!/(miracast|wifidirect|wifi[.]direct|screenshare|screen[.]share|settings|deviceconnector|connectionwizard|firstuse|screensaver|[.](home|launcher)$)/i.test(id);
 if(!resume&&next===grid&&timer&&(!next||owned()))return;
 grid=next;attempt=0;schedule(grid?100:500);
};
