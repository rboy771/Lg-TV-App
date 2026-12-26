// Request Homebrew before loading the wallpaper, tiles or pairing client.
(function(){
'use strict';
var bridge, sent=false;
window.alpineStart=function(){
 if(sent)return;
 try{
  bridge=new window.PalmServiceBridge();
  bridge.onservicecallback=function(raw){
   try{if(!JSON.parse(raw).returnValue)sent=false;}catch(e){sent=false;}
  };
  sent=true;
  bridge.call('luna://org.webosbrew.hbchannel.service/autostart','{}');
 }catch(e){sent=false;}
};
function startVisible(){
 if(!document.hidden&&!document.webkitHidden)window.alpineStart();
}
// A new webOS card can start hidden. The Homebrew hook is idempotent.
window.alpineStart();
document.addEventListener('visibilitychange',startVisible);
document.addEventListener('webkitvisibilitychange',startVisible);
// Start fetching the chosen wallpaper while the grid HTML is parsed.
try{
 if(localStorage.getItem('alpine.scene')==='photo')return;
 var wallpaper=new Image();
 wallpaper.src=localStorage.getItem('alpine.scene')==='coast'?'coast.png':'alpine.png';
 window.alpineFirstWall=wallpaper;
 wallpaper.onload=wallpaper.onerror=function(){window.alpineFirstWall=null;};
}catch(ignore){}
})();
