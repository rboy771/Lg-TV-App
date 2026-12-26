// Start the menu bundle after first paint or when the first selection needs it.
(function(){
'use strict';
var pending=null,busy=false,loaded=false;
function fetchBundle(){
 if(loaded||busy)return;
 busy=true;
 var tag=document.createElement('script');
 tag.src='panels.js';
 tag.onload=function(){
  busy=false;loaded=!!(window.alpineFind&&window.alpineShop&&window.browseChannel);
  if(!loaded){tag.onerror();return;}
  var run=pending;pending=null;
  if(run&&!document.hidden&&!document.webkitHidden&&!window.alpinePanel)run();
 };
 tag.onerror=function(){
  busy=false;
  if(pending)document.getElementById('note').textContent='Menu unavailable. Press OK to retry.';
  pending=null;
 };
 document.head.appendChild(tag);
}
window.alpinePanels=function(run){
 if(loaded)return run();
 pending=run;fetchBundle();
};
window.alpineCancelPanel=function(){pending=null;};
function warm(){
 if(document.hidden||document.webkitHidden)pending=null;
 else fetchBundle();
}
document.addEventListener('visibilitychange',warm);
document.addEventListener('webkitvisibilitychange',warm);
document.addEventListener('webOSRelaunch',window.alpineCancelPanel);
var frame=window.requestAnimationFrame||window.webkitRequestAnimationFrame;
if(frame)frame.call(window,function(){frame.call(window,warm);});
setTimeout(warm,800);
})();
