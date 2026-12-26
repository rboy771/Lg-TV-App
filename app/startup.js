(function(){
'use strict';
var returned=!!(document.hidden||document.webkitHidden);
try{returned=returned||!!JSON.parse(window.PalmSystem.launchParams||'{}').alpineReturn;}catch(ignore){}
document.addEventListener('webOSRelaunch',function(){returned=true;show('');});
var generation=0, timer, request, bar=document.createElement('div');
bar.id='serviceState';bar.setAttribute('aria-live','polite');
bar.style.cssText='position:absolute;top:165px;right:106px;color:#fff;font-size:25px;background:rgba(7,24,51,.64);padding:12px 23px;border-radius:29px;display:none';
document.getElementById('view').appendChild(bar);
function show(text){if(returned&&!/Check /.test(text))text="";bar.textContent=text;bar.style.display=text?'block':'none';}
function stop(){
 generation++;clearTimeout(timer);window.alpineInputChanged=null;
 if(request){request.abort();request=null;}
 show('');
}
function begin(){
 stop();
 var run=generation, tries=0, started=Date.now();
 var state={pending:true,available:false,online:false};
 window.alpineState=state;
 var service=false,shown=false;
 function connected(){
  if(run!==generation||!service||!window.alpineKeysReady||shown)return;
  clearTimeout(timer);shown=true;state.online=true;state.pending=false;
  show('Remote service ready');timer=setTimeout(function(){show('');},2300);
 }
 window.alpineInputChanged=connected;
 function later(){
  if(run!==generation)return;
  request=null;
  if(shown)return;
  if(Date.now()-started>55000 || tries>36){
   state.pending=false;
   show(state.available?'Check Wi-Fi or Remote status':'Check iPhone Remote in Settings');return;
  }
  timer=setTimeout(status,tries<15?400:2100);
 }
 function status(){
  if(run!==generation)return;
  tries++;
  if(tries===1||tries===4||tries===11)window.alpineStart();
  if(!window.alpineKey){
   if(tries<=12||tries%4===0){
    var s=document.createElement('script');s.src='access.js?v='+tries;document.head.appendChild(s);
   }
   later();return;
  }
  var x=request=new XMLHttpRequest();
  x.open('POST','http://127.0.0.1:51908/family',true);x.timeout=3200;
  x.setRequestHeader('Content-Type','application/json');x.setRequestHeader('X-Alpine',window.alpineKey);
  x.onerror=x.ontimeout=later;
  x.onload=function(){
   if(run!==generation||shown)return;
   if(x.status===200){try{
    var d=JSON.parse(x.responseText).Devices[0];
    state.available=true;
    service=d.Paired&&d.Online;
    if(service){
     request=null;
     if(window.alpineKeysReady){connected();return;}
     show('Connecting Remote controls…');later();return;
    }
    show('Pairing service ready · Connecting Remote…');
   }catch(e){}}
   later();
  };
  x.send('{"Action":"status"}');
 }
 show('Starting iPhone Remote…');status();
}
window.alpineCheck=begin;
document.addEventListener('visibilitychange',function(){returned=true;if(document.hidden)stop();else begin();});
if(!document.hidden&&!document.webkitHidden)begin();
})();
