(function(){
'use strict';
var hud=document.createElement('div'),timer;
hud.id='volumeBox';
hud.innerHTML='<svg width="46" height="46" viewBox="0 0 32 32" fill="white"><path d="M2 12H8L16 5V27L8 20H2Z"/><path id="waves" d="M20 11Q25 16 20 21 M24 7Q33 16 24 25" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round"/></svg><div><i></i></div><b></b>';
hud.setAttribute('role','status');
document.getElementById('view').appendChild(hud);
function hide(){clearTimeout(timer);hud.className='';}
window.alpineLevel=function(level,muted){
 if(!(level>=0&&level<=100))return;
 var quiet=muted||level===0;
 document.getElementById('waves').setAttribute('d',quiet?'M21 12L29 20 M21 20L29 12':'M20 11Q25 16 20 21 M24 7Q33 16 24 25');
 hud.querySelector('i').style.width=(muted?0:level)+'%';
 hud.querySelector('b').textContent=muted?'Mute':level;
 hud.className='on';clearTimeout(timer);timer=setTimeout(hide,1400);
};
document.addEventListener('visibilitychange',hide);
})();
