(function(){
'use strict';
var layer,face,art,token=0,escape,frame=window.requestAnimationFrame||window.webkitRequestAnimationFrame||function(f){return setTimeout(f,17);};
function build(){
 layer=document.createElement('div');layer.id='passage';layer.setAttribute('aria-hidden','true');
 layer.innerHTML='<div class="mist"></div><div class="face"><img alt=""></div><div class="ring"></div>';
 face=layer.childNodes[1];art=face.firstChild;
 for(var n=0;n<12;n++){
  var ray=document.createElement('i');ray.style.opacity=(.16+.076*n).toFixed(2);
  ray.style.transform=ray.style.webkitTransform='rotate('+n*30+'deg)';layer.lastChild.appendChild(ray);
 }
 document.getElementById('view').appendChild(layer);
}
function hide(){
 ++token;clearTimeout(escape);if(!layer)return;
 layer.className='';layer.style.display='';layer.style.opacity='';
}
function start(id,origin){
 hide();if(!layer)build();
 var tag=token,choice=Object.prototype.hasOwnProperty.call(window.alpineArt,id)?window.alpineArt[id]:window.alpineArt['com.roomremote.alpine'];
 face.style.backgroundColor=choice[1]||'#192847';art.src=choice[0];
 face.style.transform=face.style.webkitTransform='none';
 if(origin){
  var pos='translate3d('+(origin.x-960)+'px,'+(origin.y-469)+'px,0) scale(.56)';
  face.style.transform=face.style.webkitTransform=pos;
  layer.style.display='block';layer.style.opacity='1';
  layer.offsetWidth;
  layer.className='present depart';face.style.transform=face.style.webkitTransform='translate3d(0,0,0) scale(1)';
  layer.style.opacity='1';
 }else layer.className='present';
 escape=setTimeout(function(){if(tag===token&&!document.hidden&&!document.webkitHidden)hide();},7200);
}
function fade(){
 if(!layer)return;var tag=++token;clearTimeout(escape);layer.style.opacity='';
 layer.className='present reveal';face.style.transform=face.style.webkitTransform='';
 escape=setTimeout(function(){if(tag===token)hide();},220);
}
window.alpineTransition={start:start,fade:fade,hide:hide};
})();
