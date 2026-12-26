(function(){
'use strict';
var keys={left:37,up:38,right:39,down:40,ok:13,back:461},x,t,tries=0,flow=true,reportTimer,watch;
var url='http://127.0.0.1:51909/';
function hidden(){return document.hidden||document.webkitHidden;}
function panel(){return window.alpinePanel||'grid';}
// Only a successful key-stream handshake means the grid can accept commands.
// Do not assume a controller is connected just because HomeKit is listening.
function ready(value){
 window.alpineKeysReady=value;
 if(window.alpineInputChanged)window.alpineInputChanged(value);
}
function retry(){
 clearTimeout(t);tries++;
 t=setTimeout(listen,tries<5?75:tries<45?180:tries<80?350:tries<120?700:1800);
}
function stop(){
 ready(false);clearTimeout(watch);
 clearTimeout(t);clearTimeout(reportTimer);var old=x;x=null;if(old)old.abort();
}
function receive(k){
 if(k&&!hidden()&&!window.alpineMenuKey(k,false))window.alpineTileKey(k);
}
function open(route,timeout){
 var r=new XMLHttpRequest();
 r.open('POST',url+route,true);r.timeout=timeout;
 r.setRequestHeader('X-Alpine',window.alpineKey);
 return r;
}
function listen(){
 if(!window.alpineMenuKey||!window.alpineTileKey||hidden()||x||document.activeElement&&document.activeElement.tagName==='INPUT')return;
 if(!window.alpineKey){retry();return;}
 var streamed=flow,req=x=open((streamed?'flow/':'')+panel(),streamed?253000:29000);
 var id='',offset=0,last=panel(),test=false,count=0,lag=0,wait=0,frames=0,draw=0;
 function later(){
  if(x!==req)return;
  x=null;clearTimeout(watch);clearTimeout(t);clearTimeout(reportTimer);
  ready(false);req.abort();
  // Early foreground checks can reject a valid client while webOS starts.
  // A temporary 403 must never permanently switch off streamed input.
  flow=true;retry();
 }
 function report(){
  if(x!==req||!id)return;
  last=panel();
  var ack=open('ready/'+id+'/'+last,2500);
  if(window.alpineLevel)ack.setRequestHeader('X-Hud','1');
  if(test){ack.setRequestHeader('X-Processed',String(count));ack.setRequestHeader('X-Measure',[lag,wait,frames,panel()==='confirm'?window.alpineLocal||'':''].join(','));}
  if(!window.alpineKeysReady){
   ack.onload=function(){
    if(x!==req)return;
    if(ack.status!==204){later();return;}
    clearTimeout(t);tries=0;ready(true);
   };
   ack.onerror=ack.ontimeout=function(){if(!window.alpineKeysReady)later();};
  }
  ack.send(null);
 }
 window.alpineRecheck=function(){
  if(x!==req||!id||!window.alpineKeysReady)return;
  var check=open('ready/'+id+'/'+panel(),1100);
  if(window.alpineLevel)check.setRequestHeader('X-Hud','1');
  check.onload=function(){if(x===req&&check.status!==204)later();};
  check.onerror=check.ontimeout=later;
  check.send(null);
 };
 window.alpineReport=function(){
  if(x===req&&last!==panel()){clearTimeout(reportTimer);reportTimer=setTimeout(report,40);}
 };
 function measured(){
  frames++;wait=Math.max(wait,Date.now()-draw);draw=0;
 }
 function heartbeat(){
  clearTimeout(watch);
  watch=setTimeout(function(){if(x===req&&!hidden())later();},9500);
 }
 function read(){
  if(req!==x||req.status!==200)return;
  var s=req.responseText,end,line;
  if(s.length<=offset)return;
  while((end=s.indexOf('\n',offset))>=0){
   line=s.slice(offset,end);offset=end+1;
   if(line==='ping'){heartbeat();continue;}
   if(!id&&/^hello [0-9]+( test)?$/.test(line)){
    if(req.readyState===4)return;
    id=line.split(' ')[1];heartbeat();test=line.indexOf(' test')>0;report();
   }else if(id&&/^level [0-9]{1,3} [01]$/.test(line)){
    var parts=line.split(' ');
    if(window.alpineLevel&&!hidden())window.alpineLevel(Number(parts[1]),parts[2]==='1');
   }else if(id){
    var word=test?line.split(' '):null;
    var code=keys[test?word[0]:line];
    if(!code)continue;
    if(test&&word[1]){
     lag=Math.max(lag,Date.now()-Number(word[1]));
     if(!draw&&window.requestAnimationFrame){draw=Date.now();window.requestAnimationFrame(measured);}
    }
    receive(code);count++;
    if(x!==req)return;
   }
  }
  if(id&&(last!==panel()||test&&count)){
   clearTimeout(reportTimer);reportTimer=setTimeout(report,60);
  }
 }
 req.onerror=req.ontimeout=later;
 if(streamed){
  clearTimeout(t);t=setTimeout(later,2400);
  req.onprogress=read;
  req.onreadystatechange=function(){if(req.readyState===3)read();};
 }
 req.onload=function(){
  if(x!==req)return;
  if(req.status!==200){later();return;}
  if(streamed){
   read();if(!id)flow=false;
  }else receive(keys[req.responseText]);
  if(x===req){clearTimeout(t);ready(false);tries=0;x=null;listen();}
 };
 req.send(null);
}
var lastResume=0;
function resume(){
 var now=Date.now();
 if(x&&!hidden()&&now>=lastResume&&now-lastResume<140)return;
 lastResume=now;
 // Keep a live stream on wake, but verify its backend still owns it.
 if(x&&window.alpineKeysReady&&!hidden()){if(window.alpineRecheck)window.alpineRecheck();return;}
 stop();flow=true;tries=0;listen();}
window.alpineRefreshKeys=resume;
document.addEventListener('visibilitychange',resume);
document.addEventListener('webkitvisibilitychange',resume);
document.addEventListener('webOSRelaunch',resume);
document.addEventListener('focus',function(e){if(e.target.tagName==='INPUT')stop();},true);
document.addEventListener('blur',function(e){if(e.target.tagName==='INPUT')t=setTimeout(resume,100);},true);
window.addEventListener('focus',function(){if(!x)resume();});
window.addEventListener('online',resume);
window.addEventListener('pageshow',function(){if(!x)resume();});
window.addEventListener('pagehide',stop);
resume();
})();
