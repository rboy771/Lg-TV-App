(function(){
'use strict';
function el(id){return document.getElementById(id);}
function add(parent,cls,text){var n=document.createElement('div');n.className=cls;n.textContent=text;parent.appendChild(n);return n;}
var pane=add(el('view'),'','');pane.id='findPane';
var prior=window.alpineMenuKey,mode='',ticket=0,timer,q='',data,results=[],key=0,row=-1,grid,rows,field,hint,loaded=false;
var keys=['Show results','Space','Delete','Clear'].concat('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.split(''));
var names={'netflix':'Netflix','amazon':'Prime Video','tv.twitch.tv.starshot.lg':'Twitch','com.disney.disneyplus-prod':'Disney+','com.apple.appletv.web':'Apple TV+','youtube.leanback.v4':'YouTube','com.github.depius.uxair':'AirPlay','spotify-beehive':'Spotify'};
function req(path,fn){
 var r=new XMLHttpRequest(),id=ticket;
 r.open('POST','http://127.0.0.1:51909'+path,true);
 r.timeout=5000;r.setRequestHeader('X-Alpine',window.alpineKey||'');
 r.onload=r.ontimeout=r.onerror=function(){
  if(ticket!==id||!fn)return;
  var a=null;try{if(r.status===204)a={};else if(r.status===200)a=JSON.parse(r.responseText);}catch(ignore){}
  fn(a);
 };
 r.send('');
}
var inputTimer,inputRev=-1;
function nativeInput(close){
 clearTimeout(inputTimer);
 if(!window.alpineInputToken)return;
 var r=new XMLHttpRequest(),owner=ticket;
 r.open('POST','http://127.0.0.1:51931/'+(close?'close':'search'),true);r.timeout=1700;
 r.setRequestHeader('X-Input',window.alpineInputToken);
 if(!close)r.onerror=r.ontimeout=function(){if(owner===ticket&&mode==='find')inputTimer=setTimeout(function(){nativeInput(false);},1100);};
 if(!close)r.onload=function(){
  if(owner!==ticket||mode!=='find'||r.status!==200)return;
  var v=JSON.parse(r.responseText);
  if(v.pin)hint.textContent='Remote  →  Alpine Remote     ·     PIN  '+v.pin+'     ·     Keep private';
  else if(!v.sub)hint.textContent='Choose Alpine Remote in Remote to type';
  else if(inputRev!==v.rev){if(v.query||inputRev>=0){q=v.query;search();if(q&&results.length){row=0;draw();}}inputRev=v.rev;hint.textContent='iPhone keyboard connected     ·     Back to close';}
  inputTimer=setTimeout(function(){nativeInput(false);},v.sub?320:900);
 };
 r.send('');
}
var running={},sessionBridge,history=null,confirming='',saving=false;
function records(action,callback){
 var id=ticket,x=new XMLHttpRequest(),done=false;
 function finish(){
  if(done||id!==ticket||mode!=='recent')return;done=true;
  var v;try{if(x.status===200)v=JSON.parse(x.responseText);}catch(e){}
  callback(v&&Array.isArray(v.items)?v:null);
 }
 x.open('POST','http://127.0.0.1:51934/'+action,true);x.timeout=2300;
 x.setRequestHeader('X-Alpine',window.alpineKey||'');x.onload=x.onerror=x.ontimeout=finish;x.send('');
}
function stamp(n){
 function pad(x){return x<10?'0'+x:String(x);}
 return (n>=3600?Math.floor(n/3600)+':':'')+pad(Math.floor(n/60)%60)+':'+pad(n%60);
}
function describe(item){
 var label=item[0],v=item[4];
 if(v){
  info.textContent='';
  add(info,'showProvider',names[v.app]);
  add(info,'showName',v.title);
  if(v.season&&v.episode)add(info,'showEpisode','Season '+v.season+'   ·   Episode '+v.episode);
  if(v.total>0){
   var rail=add(info,'showTrack','');add(rail,'showFill','').style.width=Math.min(100,100*v.position/v.total)+'%';
   add(info,'showTime',stamp(v.position)+'   /   '+stamp(v.total));
  }
  add(info,'showDesc',v.session?'OK returns to '+names[v.app]+' and resumes only if this pause is still active.':'OK opens '+names[v.app]+'. Select the title in your profile to resume.');
 }else if(label==='@enable'||label==='@disable'||label==='@erase'){
  info.textContent=label==='@enable'?'Read visible controls when you pause Netflix, Prime Video or Disney+ in full screen.':'Manage recognised titles';
  add(info,'showDesc',label==='@enable'?'Experimental. Up to six titles and playback times stay on this TV, visible to everyone here. No screenshots are saved.':label==='@erase'?'Remove saved titles and progress. Keep recognition enabled.':'Stop recognition and remove the saved titles and progress from Alpine.');
  if(history&&history.enabled)add(info,'showDesc',history.status);
 }else if(label==='@unavailable')info.textContent='Title recognition is unavailable. Press OK to check again.';
}
function change(id){
 if(saving)return;
 if(confirming!==id){confirming=id;draw();return;}
 confirming='';saving=true;hint.textContent='Saving…';
 records(id==='@erase'?'clear':id.slice(1),function(v){
  saving=false;
  if(!v){hint.textContent='Could not verify the change. Reopen Continue Watching.';return;}
  history=v;search();
 });
}
function checkSessions(owner){
 if(!window.PalmServiceBridge)return;
 try{
  sessionBridge=new window.PalmServiceBridge();
  sessionBridge.onservicecallback=function(raw){
   if(owner!==ticket||mode!=='recent')return;
   var list;try{list=JSON.parse(raw).running;}catch(e){return;}
   if(!Array.isArray(list))return;
   list.forEach(function(a){
    if(a&&/^(netflix|amazon|com[.]disney[.]disneyplus-prod)$/.test(a.id))running[a.id]=true;
   });
   if(results.length)draw();
  };
  sessionBridge.call('luna://com.webos.applicationManager/running','{}');
 }catch(ignore){}
}
function end(){
 if(mode==='find')nativeInput(true);
 if(!mode)return;
 clearTimeout(timer);ticket++;
 sessionBridge=null;history=null;info=null;grid=rows=field=hint=null;
 mode='';window.alpinePanel='';pane.textContent='';pane.style.display='none';data=null;results=[];q='';
 if(window.alpineReport)window.alpineReport();
}
function frame(m,title){
 clearTimeout(timer);ticket++;mode=m;window.alpinePanel='menu';if(window.alpineReport)window.alpineReport();
 pane.style.display='block';pane.textContent='';
 add(pane,'eyebrow','ALPINE     /     LIVING ROOM');
 add(pane,'findTitle',title);
 hint=add(pane,'findHint','Back   ·   Home');
}
function norm(s){
 return String(s).toLowerCase().replace(/[áàâäã]/g,'a').replace(/[éèêë]/g,'e').replace(/[íìîï]/g,'i').replace(/[óòôöõ]/g,'o').replace(/[úùüû]/g,'u').replace(/ñ/g,'n').replace(/[^a-z0-9\u0080-\uffff]+/g,' ').trim();
}
function search(){
 if(!data)return;
 var n=norm(q),parts=n.split(' '),apps={},found=[],starts=[],others=[];
 function consider(r){
  var title=norm(r[1]),all=norm(r.slice(1).join(' '));
  for(var i=0;i<parts.length;i++)if(all.indexOf(parts[i])<0)return;
  (title===n?found:title.indexOf(n)===0?starts:others).push(r);
 }
 data.apps.forEach(function(a){
  var r=[a[0],names[a[0]]||a[1],'App',a[1]];
  apps[r[0]]=r;if(mode==='find')consider(r);
 });
 var ch=[];
 if(mode==='recent'){
  if(history&&history.enabled)history.items.slice(0,6).forEach(function(v){
   if(apps[v.app]&&names[v.app])found.push([v.app,v.title,names[v.app],null,v]);
  });
  data.recent.forEach(function(id){
   if(apps[id])found.push(apps[id]);
   else if(/^tv-/.test(id))for(var i=0;i<ch.length;i++)if(ch[i][0]===id){found.push(ch[i]);break;}
  });
  if(data.recent.length)found.push(['@clear','Clear recent shortcuts','Apps & channels']);
  if(history){
   if(history.enabled&&history.items.length)found.push(['@erase','Clear saved titles','Keep reading']);
   found.push(history.enabled?['@disable','Turn off & clear titles','Recognition on']:['@enable','Enable title recognition','Off']);
  }else found.push(['@unavailable','Title recognition','Retry']);
 }else if(n)ch.forEach(consider);
 results=found.concat(starts,others);row=mode==='recent'?0:-1;
 if(field)field.textContent=q||'Search apps';
 draw();
}
function draw(){
 if(grid)for(var i=0;i<grid.children.length;i++)grid.children[i].className=row<0&&key===i?'letter lit':'letter';
 rows.textContent='';
 if(!data){add(rows,'empty','Loading…');return;}
 if(!results.length){if(info)info.textContent='';add(rows,'empty',mode==='recent'?'Open a streaming app to see it here.':'No matches. Try a shorter name.');return;}
 if(mode==='recent'&&info){
  var pick=results[row],app=pick&&pick[0];
  info.textContent=app==='@clear'?'Remove recent shortcuts from this TV.':/^tv-/.test(app)?'Return to the live broadcast.':running[app]?'Return to '+pick[1]+'. It is still running.': 'Open '+pick[1]+' and choose your profile’s Continue Watching row to resume.';
 }
 if(mode==='recent'&&info&&pick)describe(pick);
 var start=Math.floor(Math.max(row,0)/7)*7;
 results.slice(start,start+7).forEach(function(r,i){
  var b=add(rows,'match'+(row===start+i?' lit':''),'');
  add(b,'kind',mode==='recent'&&!r[4]&&running[r[0]]?'Still open':/^tv-/.test(r[0])?'Live  ·  '+r[2]:r[2]);add(b,'matchName',confirming===r[0]?'Press OK to confirm':r[1]+(r[4]&&r[4].episode?'   ·   S'+r[4].season+' E'+r[4].episode:''));
  b.onclick=function(){row=start+i;select();};
 });
 if(mode==='recent')hint.textContent=(row+1)+' of '+results.length+'    ·    ↑ ↓ Browse    ·    OK Select    ·    Back Close';
 if(mode==='find')hint.textContent=(start+1)+'–'+Math.min(results.length,start+7)+' of '+results.length+'     ·     Right from keyboard for results     ·     Back to close';
}
function select(){
 var r=results[row];if(!r)return;
 if(saving)return;
 if(r[0]==='@unavailable')return show(true);
 if(/^@(disable|enable|erase)$/.test(r[0]))return change(r[0]);
 if(r[0]==='@clear'){
  if(r[1]==='Clear recent shortcuts'){r[1]='Press OK to clear';draw();return;}
  req('/clear-recent',function(x){if(x){data.recent=[];search();}else hint.textContent='Could not clear items. Try again.';});return;
 }
 if(r[4]&&r[4].session){
  var entry=r[4];saving=true;hint.textContent='Checking paused session…';
  return records('resume/'+entry.session,function(result){
   saving=false;
   if(!result){delete entry.session;draw();hint.textContent='Session unavailable. Press OK to open the app without sending Play.';return;}
   end();window.alpineLaunch(entry.app,null,true);
  });
 }
 var id=r[0],resume=mode==='recent'&&/^(netflix|amazon|com[.]disney[.]disneyplus-prod)$/.test(id);end();
 window.alpineLaunch(id,null,resume);
}
function type(){
 if(key===0){if(results.length){row=0;draw();}return;}
 if(key===3)q='';else if(key===2)q=q.slice(0,-1);else if(q.length<64)q+=key===1?' ':keys[key];
 search();
}
var info;
function show(recent,keep){
 running={};info=null;history=null;confirming='';saving=false;
 frame(recent?'recent':'find',recent?'Continue Watching':'Search');
 if(!keep)q='';
 key=0;row=recent?0:-1;grid=field=null;data=null;results=[];
 if(!recent){
  field=add(pane,'query',q||'Search apps');grid=add(pane,'letters','');
  keys.forEach(function(k,i){var b=add(grid,'letter',k);b.onclick=function(){row=-1;key=i;type();};});
 }else info=add(pane,'instructions','Return to a streaming app.');
 rows=add(pane,'results','');draw();
 var owner=ticket;if(recent)checkSessions(owner);
 function fetch(){
  if(ticket!==owner)return;
  req('/discover',function(r){
   if(!r||!r.apps){rows.textContent='';add(rows,'empty','Could not load apps. Press OK to retry.');return;}
   if(recent){records('list',function(v){history=v;data=r;search();});return;}data=r;search();if(!recent){inputRev=-1;nativeInput(false);}if(keep&&results.length){row=0;draw();}
  });
 }
 fetch();
}
function input(k){
 if(saving)return;
 if(k!==13&&confirming){confirming='';draw();if(k===461||k===27||k===8)return;}
 if(k===461||k===27||k===8){
  end();return;
 }
 if(!data){if(k===13)show(mode==='recent',true);return;}
 if(row>=0){
  if(k===13)return select();
  if(k===37&&mode==='find')row=-1;
  else if(k===38&&row>0)row--;
  else if(k===40&&row+1<results.length)row++;
  else if(k===39&&row+7<results.length)row+=7;
  draw();return;
 }
 if(k===13)return type();
 if(k===37&&key>0)key--;
 if(k===39){if(key===3||key>=4&&(key-4)%9===8){if(results.length)row=0;}else key++;}
 if(k===40){if(key<4)key=4+[0,4,6,8][key];else if(key<31)key+=9;else if(results.length)row=0;}
 if(k===38&&key>=4)key=key<13?Math.floor((key-4)*4/9):key-9;
 draw();
}
window.alpineFind=show;
window.alpineMenuKey=function(k,r){if(!mode)return prior(k,r);if(!(r&&k===13))input(k);return true;};
window.addEventListener('keydown',function(e){if(mode){e.stopImmediatePropagation();e.preventDefault();if(!e.repeat||e.keyCode!==13)input(e.keyCode);}},true);
document.addEventListener('visibilitychange',function(){if(document.hidden)end();});
document.addEventListener('webkitvisibilitychange',function(){if(document.webkitHidden)end();});
document.addEventListener('webOSRelaunch',end);
window.addEventListener('pagehide',end);
})();
