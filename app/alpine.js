(function(){
'use strict';
function el(id){return document.getElementById(id);}
function resize(){if(!innerWidth||!innerHeight)return;var s='scale('+Math.min(innerWidth/1920,innerHeight/1080)+')';el('view').style.webkitTransform=s;el('view').style.transform=s;}
window.onresize=resize;resize();
var minute=-1;function clock(){var d=new Date();if(minute===d.getMinutes())return;minute=d.getMinutes();el('time').textContent=d.getHours()+':'+('0'+d.getMinutes()).slice(-2);
el('date').textContent='Sunday Monday Tuesday Wednesday Thursday Friday Saturday'.split(' ')[d.getDay()]+', '+d.getDate()+' '+'January February March April May June July August September October November December'.split(' ')[d.getMonth()];}
clock();setInterval(clock,15000);
var paths={
home:'M3 11L12 3L21 11V21H15V14H9V21H3Z',
air:'M5 17H2V3H22V17H19 M5 21L12 13L19 21Z',
tv:'M2 4H22V18H2Z M8 21H16 M10 9L15 11.5L10 14Z',
inputs:'M3 5H21V14L17 18H7L3 14Z M7 9V11 M10.3 9V11 M13.7 9V11 M17 9V11',
apps:'M3 3H10V10H3Z M14 3H21V10H14Z M3 14H10V21H3Z M14 14H21V21H14Z',
settings:'M3 6H6 M10 6H21 M3 12H14 M18 12H21 M3 18H8 M12 18H21 M6 4H10V8H6Z M14 10H18V14H14Z M8 16H12V20H8Z',
brew:'M4 8H17V14Q17 19 12 19H9Q4 19 4 14Z M17 9H19Q22 9 22 12T17 15 M3 22H19 M7 2Q5 4 7 5 M11 2Q9 4 11 5 M15 2Q13 4 15 5',
wall:'M2 4H22V20H2Z M2 17L9 10L14 15L17 12L22 17 M15 8H16',
back:'M10 5L3 12L10 19 M3 12H16Q21 12 21 19',
music:'M9 17V5L21 3V15 M9 8L21 6 M9 17a3 3 0 1 0 0 .1 M21 15a3 3 0 1 0 0 .1',
web:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M2 12H22M12 2Q4 12 12 22Q20 12 12 2',
guide:'M4 4H20V20H4Z M8 8H16 M8 12H16 M8 16H13'
};
function icon(key){return '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="'+paths[key]+'"/></svg>';}
var meta=[["netflix", "#ffffff"], ["com.disney.disneyplus-prod", "#054553"], ["youtube.leanback.v4", "#ffffff"], ["amazon", "#1a98ff"], ["com.apple.appletv.web", "#000000"], ["bbc.iplayer.3.0", "#101010"], ["com.fvp.itv", "#deeb52"], ["com.fvp.ch4", "#aaeb89"], ["demand5", "#36467f"], ["com.fvp.uktv", "#040624"], ["spotify-beehive", "#191414"], ["bbc.news.3.0", "#ce0014"], ["com.github.depius.uxair", "#1D2D47"], ["com.webos.app.livetv", "#a3c125"], ["com.webos.app.tvguide", "#1ec15f"], ["com.webos.app.browser", "#009999"], ["com.palm.app.settings", null], ["org.webosbrew.hbchannel", "#cf0652"], ["com.webos.app.miracast", "#2c58b9"], ["com.webos.app.discovery", "#d7156d"], ["com.webos.app.photovideo", "#7c20d5"], ["com.webos.app.music", "#9d44e1"]];
var names=['Netflix','Disney+','YouTube','Prime Video','Apple TV+','BBC iPlayer','ITVX','Channel 4','5','U','Spotify','BBC News'];
var main=names.map(function(n,i){return [n,meta[i][0],null,meta[i][1]];});
function button(n,i,k){return [n,typeof i==='number'?meta[i][0]:i,k];}
var dock=[button('AirPlay',12,'air'),button('Live TV',13,'tv'),button('Inputs','@inputs','inputs'),button('More apps','@more','apps'),button('Settings','@settings','settings'),button('Homebrew','com.roomremote.channel','brew')];
var back=button('Home','@home','back');
var more=[button('TV Guide',14,'guide'),button('Web Browser',15,'web'),button('Photos & Video',20,'wall'),button('Music',21,'music'),button('App Store','@shop','apps'),button('Original Homebrew',17,'brew'),button('Screen Share',18,'air'),back];
var inputs=[1,2,3,4].map(function(n){return button('HDMI '+n,'com.webos.app.hdmi'+n,'inputs');}).concat([dock[1],back]);
var pages={home:main.concat(dock),inputs:inputs,more:more}, page='home',selected=0,tiles=[],wall=0,bridge=null,wait=false;
try {wall=localStorage.getItem('alpine.scene')==='coast'?1:0;}catch(e){}
function scene(){el('wall').style.backgroundImage=wall?'url(coast.png)':'url(alpine.png)';}
if(!photoSelected())scene();
function photoSelected(){try{return localStorage.getItem('alpine.scene')==='photo';}catch(e){return false;}}
// The grid is static. Move only two composited layers, synchronously.
// A reversal never waits on a previous animation or a queued frame callback.
var halo=document.createElement('div'),labels=document.createElement('div');
var note=el('note'),grid=el('grid'),title=el('title'),positions=[],labelOffsets=[];
var lastX=-1,lastY=-1,keyboardUntil=0,drawn=-1;
var transformProp='transform' in halo.style?'transform':'webkitTransform';
labels.id='tileNames';title.appendChild(labels);
function focus(i){
 if(i<0||i>=tiles.length||drawn===i)return;
 selected=drawn=i;
 halo.style[transformProp]=positions[i];
 labels.style[transformProp]=labelOffsets[i];
 if(note.firstChild)note.textContent='';
}
function pointer(e,j){
 if(onUpdates)markUpdates(false);
 if(lastX===e.clientX&&lastY===e.clientY)return;
 var drift=lastX<0||Math.abs(e.clientX-lastX)+Math.abs(e.clientY-lastY)<5;
 lastX=e.clientX;lastY=e.clientY;
 if(drift&&Date.now()<keyboardUntil)return;
 focus(j);
}
var onUpdates=false,navIndex=3,navIds=['find','recent','storeButton','updates'];
window.alpineLaunch=launch;
function discover(recent){window.alpinePanels(function(){markUpdates(false);window.alpineFind(recent);});}
el('find').onclick=function(){discover(false);};el('recent').onclick=function(){discover(true);};
function openShop(){window.alpinePanels(function(){markUpdates(false);window.alpineShop(launch);});}
el('storeButton').onclick=openShop;
function markUpdates(on){
 if(!on)navIndex=3;
 onUpdates=on;navIds.forEach(function(id,i){el(id).className=on&&i===navIndex?'current':'';});
 halo.style.visibility=on?'hidden':'';
}
function openUpdates(){
 markUpdates(false);window.alpineUpdates();
}
el('updates').onclick=openUpdates;
function render(p,i){
 markUpdates(false);el('navShelf').style.display=p==='home'?'block':'none';
 page=p;tiles=[];drawn=-1;grid.innerHTML='';labels.innerHTML='';
 title.style.width=p==='more'?'1250px':'510px';
 var tileSet=document.createDocumentFragment(),namesSet=document.createDocumentFragment();
 el('top').innerHTML=icon(p==='home'?'home':p==='inputs'?'inputs':'apps')+(p==='home'?'Living Room':p==='inputs'?'Inputs':'More apps');
 el('tray').style.display=p==='home'?'block':'none';
 if(p==='more'){
  var downloads=window.alpineDownloads?window.alpineDownloads():[];
  pages.more=more.slice(0,-1).concat(downloads.slice(0,downloads.length>9?8:9));
  if(downloads.length>9)pages.more.push(button('All downloads','@installed','apps'));
  if(window.storeDownloads)pages.more=pages.more.concat(window.storeDownloads().slice(0,17-pages.more.length));
  pages.more.push(back);
 }
 pages[p].forEach(function(a,j){
  var x=document.createElement('div');x.className='tile'+(a[2]?' glass':'');
  x.style.left=(j%6)*291+'px';x.style.top=([0,188,394][Math.floor(j/6)])+'px';
  positions[j]='translate3d('+x.style.left+','+x.style.top+',0px)';
  labelOffsets[j]='translate3d(0px,'+(-j*72)+'px,0px)';
  var caption=document.createElement('div');caption.textContent=a[0];namesSet.appendChild(caption);
  if(a[2])x.innerHTML=icon(a[2])+a[0];else{x.style.backgroundColor=a[3];var pic=document.createElement('img');pic.alt=a[0];pic.src=a[4]||a[1]+'.png';x.appendChild(pic);}
  x.setAttribute('role','button');x.setAttribute('aria-label',a[0]);
  x.onmousemove=function(e){pointer(e,j);};x.onclick=function(){focus(j);openTile();};
  tileSet.appendChild(x);tiles.push(x);
 });
 halo.id='halo';tileSet.appendChild(halo);grid.appendChild(tileSet);labels.appendChild(namesSet);
 focus(Math.min(i||0,tiles.length-1));
}
var launchToken=0;
var passage=window.alpineTransition,resetPassage,leaving=false;
function dismiss(){
 launchToken++;leaving=false;clearTimeout(resetPassage);passage.hide();wait=false;
}
function arrive(){
 markUpdates(false);
 dismiss();clock();
 if(page!=='home'&&!window.alpinePanel)render('home');
}
var trim;
function visibility(){
 clearTimeout(trim);
 if(document.hidden||document.webkitHidden){
  trim=setTimeout(function(){
   if(!document.hidden&&!document.webkitHidden)return;
   // Drop the offscreen artwork after the compositor handoff.
   if(leaving)passage.hide();
   if(!photoSelected())el('wall').style.backgroundImage='none';
  },2500);
 }else if(!photoSelected()&&el('wall').style.backgroundImage==='none'){
  try{wall=localStorage.getItem('alpine.scene')==='coast'?1:0;}catch(ignore){}
  scene();
 }
 if(document.hidden||document.webkitHidden){
  // Keep the departure layer painted until the next card owns the screen.
  if(!leaving)dismiss();
 }else arrive();
}
function fail(){dismiss();el('note').textContent='Could not open this app. Try again or check App Updates in Settings.';}
function launch(id,params,resuming){
 if(wait)return;wait=true;
 if(id!=='com.palm.app.settings'&&id!=='com.roomremote.channel'){
  var origin=window.alpinePanel?null:{x:232+(selected%6)*291,y:508+[0,188,394][Math.floor(selected/6)]};
  try{passage.start(id,origin);leaving=true;}catch(e){passage.hide();}
 }
 resetPassage=setTimeout(function(){if(!document.hidden&&!document.webkitHidden)dismiss();},5500);
 var action=++launchToken,sent=false,painted=!leaving;
 var frame=window.requestAnimationFrame||window.webkitRequestAnimationFrame;
 function go(){
 if(sent||action!==launchToken||document.hidden||document.webkitHidden)return;
 if(!painted&&frame){
  painted=true;frame.call(window,function(){frame.call(window,go);});setTimeout(go,70);return;
 }
 sent=true;
 try{
  bridge=new window.PalmServiceBridge();
  bridge.onservicecallback=function(s){var r=JSON.parse(s);if(!r.returnValue){
   fail();
  }};
  bridge.call('luna://com.webos.applicationManager/launch',JSON.stringify(resuming?{id:id}:{id:id,params:params||{}}));
  }catch(e){fail();}
 }
 if(window.alpineKey&&/^(com[.]webos[.]app[.]livetv|netflix|amazon|bbc[.]news[.]3[.]0)$/.test(id)){
  // Launch normally even when the optional art helper is unavailable.
  try{
   var req=new XMLHttpRequest();
   req.open('POST','http://127.0.0.1:51909/'+(id==='com.webos.app.livetv'?'live-intent':'arrival/'+id),true);
   req.setRequestHeader('X-Alpine',window.alpineKey);
   req.timeout=500;req.onload=req.onerror=req.ontimeout=go;
   setTimeout(go,550);req.send('');return;
  }catch(ignore){}
 }
 go();
}
function openTile(){
 window.alpineCancelPanel();
 var id=pages[page][selected][1];
 if(id==='com.roomremote.channel'||id==='@more'||id==='@installed'){
  window.alpinePanels(function(){openReady(id);});return;
 }
 openReady(id);
}
function openReady(id){
 if(id==='com.roomremote.channel'&&window.browseChannel){window.browseChannel(launch);return;}
 if(id==='@more'&&window.syncStoreDownloads)window.syncStoreDownloads();
 if(id==='@shop'){openShop();return;}
 if(id==='@installed'){window.browseChannel(launch,true);return;}
 if(id==='@settings'){window.alpineSettings();return;}if(id==='@wall'){wall=1-wall;scene();try{localStorage.setItem('alpine.scene',wall?'coast':'alpine');}catch(e){}return;}
 if(id.charAt(0)==='@'){render(id.slice(1));return;}launch(id);
}
function backKey(){if(page!=='home')render('home',page==='inputs'?14:15);else focus(0);}
window.alpineTileKey=function(k){
 window.alpineCancelPanel();
 if(leaving){if(k===13)return true;dismiss();}
 if(onUpdates){
  if(k===13){if(navIndex<2)discover(navIndex===1);else if(navIndex===2)openShop();else openUpdates();return true;}
  if(k===37||k===39){navIndex=(navIndex+(k===37?3:1))%4;markUpdates(true);return true;}
  if(k===38)return true;
  markUpdates(false);
  if(k!==37&&k!==39)return true;
 }
 if(page==='home'&&selected<6&&k===38){navIndex=selected===0?3:selected===1?0:selected===2?1:selected===3?2:3;markUpdates(true);return true;}
 keyboardUntil=Date.now()+160;
 var i=selected;
 if(k===37&&i%6)i--;else if(k===39&&i%6<5)i++;
 else if(k===38)i-=6;else if(k===40&&i+6-i%6<tiles.length)i=Math.min(i+6,tiles.length-1);
 else if(k===13){openTile();return true;}
 else if(k===461||k===27||k===8){backKey();return true;}
 else return;
 focus(i);return true;
};
document.addEventListener('keydown',function(e){
 if(!window.alpinePanel&&window.alpineTileKey(e.keyCode))e.preventDefault();
});
document.addEventListener('webOSRelaunch',function(){arrive();if(page==='home'){focus(0);}else render('home');});
document.addEventListener('visibilitychange',visibility);
document.addEventListener('webkitvisibilitychange',visibility);
arrive();
window.alpineDownloadsChanged=function(){if(page==='more'&&!window.alpinePanel)render(page,selected);};window.openLG=function(){launch('com.palm.app.settings');};window.changeScene=function(){wall=1-wall;scene();try{localStorage.setItem('alpine.scene',wall?'coast':'alpine');}catch(e){}};render('home');
})();
