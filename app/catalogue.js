(function(){
'use strict';
var all=window.alpineCollection,list=all;
var categories={homemedia:'Home media',internet:'Internet',launcher:'Launcher',streaming:'Streaming',screensaver:'Screensaver',system:'System',multimedia:'Multimedia',utility:'Utility',game:'Game',amblight:'Lighting'};
var index=0,first=0,count=12,tiles=[],pane=null,launch,active=false,only=false;
var renderKey=window.alpineMenuKey,owned=[],synced=false,queue=[],loading=false,mode='',cursor=0,actions=[],current=null,job=null,lastResult=null;
function $(id){return document.getElementById(id);}
function state(s){window.alpinePanel=s;if(window.alpineReport)window.alpineReport();}
function owns(a){return owned.indexOf(a.id)>=0;}
function refresh(cb){
 if(cb)queue.push(cb);
 if(loading)return;
 loading=true;
 var req=new XMLHttpRequest(),finished=false;
 function done(ok){
  if(finished)return;finished=true;
  var q=queue;queue=[];loading=false;
  if(ok&&active&&!mode)update();
  if(ok&&window.alpineDownloadsChanged)window.alpineDownloadsChanged();
  q.forEach(function(f){f(ok);});
 }
 req.open('POST','http://127.0.0.1:51909/library',true);req.timeout=5500;
 req.setRequestHeader('X-Alpine',window.alpineKey||'unavailable');
 req.onerror=req.ontimeout=function(){done(false);};
 req.onload=function(){
  if(req.status!==200)return done(false);
  var ids;try{ids=JSON.parse(req.responseText);}catch(e){return done(false);}
  if(!Array.isArray(ids))return done(false);
  owned=ids;synced=true;done(true);
 };
 req.send(null);
}
window.alpineDownloads=function(){
 if(!synced)refresh();
 return all.filter(owns).map(function(a){return [a.title,a.id,null,'#253453',a.icon];});
};
function footer(){
 $('shelfHelp').textContent=job?'Installing '+job.app.title+'  ·  '+job.label:'↑ ↓ ← →  Browse     ·     OK  Details     ·     Back  Alpine';
}
function summary(a){
 if(owns(a))return 'Installed';
 if(a.protected)return 'Protected on this TV';
 if(!a.compatible)return 'Needs webOS '+a.minimum+'+';
 return a.local?'Alpine edition':(categories[a.category]||'App')+(a.root?'  ·  Root':'');
}
function update(){
 $('shelfPage').textContent=(Math.floor(first/count)+1)+'  /  '+Math.ceil(list.length/count);
 tiles.forEach(function(tile,j){
  var row=list[first+j];tile.style.display=row?'inline-block':'none';if(!row)return;
  var pic=tile.childNodes[0];if(pic.getAttribute('src')!==row.icon)pic.src=row.icon;
  tile.childNodes[1].textContent=row.title;tile.childNodes[2].textContent=summary(row);
 });footer();
}
function highlight(n){
 if(n< -1||n>=list.length)return;
 if(index>=0&&tiles[index-first])tiles[index-first].className='entry';
 if(n>=0&&(n<first||n>=first+count)){first=Math.floor(n/count)*count;update();}
 index=n;
 $('brewFilter').className=n===-1?'lib-btn hot':'lib-btn';
 if(n>=0)tiles[n-first].className='entry hot';
}
function browse(downloads){
 only=downloads&&all.some(owns);list=only?all.filter(owns):all;
 first=0;index=0;
 $('brewFilter').textContent=only?'All apps':'Installed';
 $('libName').textContent=only?'Installed apps':'Homebrew';
 update();highlight(0);
}
function leave(){
 if(!active)return;
 mode='';current=null;active=false;pane.className='';$('brewDetail').className='';
 state('');document.body.classList.remove('config');
 if(window.alpineDownloadsChanged)window.alpineDownloadsChanged();
}
function back(){
 if(!mode){leave();return;}
 if(mode==='confirm'){showInfo();return;}
 mode='';current=null;$('brewDetail').className='';state('catalogue');update();highlight(index);
}
function choose(n){
 if(n<0||n>=actions.length)return;
 cursor=n;
 for(var i=0;i<actions.length;i++)$('brewActions').childNodes[i].className=i===n?'picked':'';
}
function section(name,msg,opts,amount){
 mode=name;window.alpineLocal=current&&current.local?current.id.split('.')[2]:'';state(name);actions=opts;cursor=0;
 $('brewMessage').textContent=msg;
 $('brewProgress').style.display=typeof amount==='number'?'block':'none';
 $('brewFill').style.width=(amount||0)+'%';
 var row=$('brewActions');row.textContent='';
 actions.forEach(function(pair,n){
  var b=document.createElement('div');b.textContent=pair[0];b.setAttribute('role','button');
  b.onmousemove=function(){choose(n);};b.onclick=function(){choose(n);pair[1]();};row.appendChild(b);
 });choose(0);
}
var cancel=['Back',back];
function showInfo(){
 var a=current;if(!a||!active)return;
 if(job&&job.app===a){showProgress();return;}
 if(owns(a)){
  section('installed','Installed  ·  Also in More apps',[['Open',function(){launch(a.id);}],cancel]);return;
 }
 if(a.protected){section('blocked',a.id==='youtube.leanback.v4'?'Uses your signed-in YouTube app ID. Replacement is disabled.':'Reserved for the TV’s Homebrew startup and recovery service.',[cancel]);return;}
 if(!a.compatible){section('blocked','Requires webOS '+a.minimum+' or later. This TV runs 3.9.3.',[cancel]);return;}
 if(!synced){section('error','Waiting for the TV’s installed apps list.',[['Check again',check],cancel]);return;}
 if(job){section('blocked','An installation is already running.',[cancel]);return;}
 if(!a.url||!/^[a-f0-9]{64}$/.test(a.sha)){section('blocked','No verified package is available.',[cancel]);return;}
 if(lastResult&&lastResult.id===a.id){section('error',lastResult.note,[['Check again',check],cancel]);return;}
 var about=a.local?'Adapted for this TV. No channels or subscription included.':a.minimum?'Requires webOS '+a.minimum+' or later.':'Minimum webOS version unknown. Compatibility may vary.';
 if(a.root)about+=' Requests root access.';
 if(a.root===null)about+=' Root requirements unknown.';
 section('available',about,[['Install',confirmInstall],cancel]);
}
function check(){
 var a=current;lastResult=null;section('details','Checking installed apps…',[cancel]);
 refresh(function(ok){
  if(current!==a||mode!=='details')return;
  if(ok)showInfo();else section('error','Could not check installed apps. Try again shortly.',[['Retry',check],cancel]);
 });
}
function details(){
 var a=current=list[index];
 $('brewDetail').className='visible';
 $('brewIcon').src=a.icon;$('brewTitle').textContent=a.title;
 $('brewType').textContent=(categories[a.category]||'App')+'    ·    '+a.version+(a.size>0?'    ·    '+Math.max(.1,a.size/1048576).toFixed(1)+' MB':'');
 $('brewDescription').textContent=a.note||a.title;
 $('brewOrigin').textContent=a.local?'Alpine   /   Local edition':'Homebrew   /   webOS Brew';
 if(!synced&&a.compatible&&!a.protected)check();else showInfo();
}
function confirmInstall(){
 var a=current;
 if(!a||mode!=='available')return;
 var warn=a.root?'Root access can change system settings and apps. ':a.root===null?'The publisher has not stated the root requirements. ':'';
 section('confirm',warn+'Install '+a.title+' from '+(a.local?'this TV':a.url.split('/')[2])+'? The package checksum will be verified.',[['Cancel',back],['Confirm install',function(){
  if(current!==a||mode!=='confirm'||job||a.protected||!a.compatible||!a.url)return;
  section('details','Checking the TV before installation…',[cancel]);
  refresh(function(ok){
   if(!active||current!==a||mode!=='details'||document.hidden||document.webkitHidden||job)return;
   if(!ok){section('error','The installed apps list is unavailable.',[['Retry',check],cancel]);return;}
   if(owns(a)){showInfo();return;}
   startInstall(a);
  });
 }]]);
}
function showProgress(){
 if(!active||!job)return;
 if(current===job.app){section('download',job.label,[['Browse while installing',back]],job.pct);}
 else if(!mode)footer();
}
function startInstall(a){
 var j=job={app:a,label:'Preparing download…',pct:0,request:null,timer:null};
 lastResult=null;
 function finish(ok,note){
  if(job!==j)return;job=null;clearTimeout(j.timer);
  var svc=j.request;j.request=null;
  if(svc&&svc.cancel)try{svc.cancel();}catch(ignore){}
  if(!ok)lastResult={id:a.id,note:note};
  function verify(left){
   refresh(function(found){
    if(ok&&(!found||!owns(a))&&left>0){setTimeout(function(){verify(left-1);},750);return;}
    if(ok&&!owns(a))lastResult={id:a.id,note:'Installation reported complete. Check again to confirm.'};
    if(active&&current===a)showInfo();else if(active&&!mode)update();
   });
  }
  verify(ok?3:0);
 }
 function arm(){
  clearTimeout(j.timer);j.timer=setTimeout(function(){finish(false,'No recent update. Check installed apps before retrying.');},180000);
 }
 arm();showProgress();
 try{
  j.request=new window.PalmServiceBridge();
  j.request.onservicecallback=function(raw){
   if(job!==j)return;
   var r;try{r=JSON.parse(raw);}catch(e){return finish(false,'Unexpected reply from Homebrew.');}
   if(r.returnValue===false||r.errorCode)return finish(false,/checksum/i.test(r.errorText||'')?'Verification failed. Package rejected.':'Install failed. '+String(r.errorText||'Check the connection.').slice(0,130));
   if(r.finished){return finish(true);}
   arm();j.label=String(r.statusText||'Starting download…').slice(0,65);
   if(typeof r.progress==='number'&&isFinite(r.progress)){
    j.pct=Math.max(0,Math.min(100,Math.floor(r.progress)));j.label+='  '+j.pct+'%';
   }
   if(/verif|install/i.test(j.label))j.pct=100;
   showProgress();
  };
  j.request.call('luna://org.webosbrew.hbchannel.service/install',JSON.stringify({id:a.id,ipkUrl:a.url,ipkHash:a.sha,subscribe:true}));
 }catch(e){finish(false,'Homebrew service is unavailable.');}
}
function pick(){
 if(mode){if(actions[cursor])actions[cursor][1]();return;}
 if(index===-1){
  if(only||all.some(owns))browse(!only);else $('shelfHelp').textContent='No downloaded apps yet. Choose an app to view its details.';
  return;
 }
 details();
}
function build(){
 pane=document.createElement('section');pane.id='library';
 pane.innerHTML='<small>Alpine &nbsp; / &nbsp; Community apps</small><h1 id="libName"></h1><div class="lib-btn" id="brewFilter" role="button"></div><div id="shelf"></div><div id="shelfFoot"><span id="shelfPage"></span><span id="shelfHelp"></span></div><div id="brewDetail"><small id="brewOrigin"></small><img id="brewIcon" alt=""><div id="brewCopy"><div id="brewType"></div><h2 id="brewTitle"></h2><div id="brewDescription"></div><div id="brewMessage"></div><div id="brewProgress"><i id="brewFill"></i></div><div id="brewActions"></div></div><small id="brewGuide">← → &nbsp; Choose &nbsp;&nbsp;&nbsp; OK &nbsp; Select &nbsp;&nbsp;&nbsp; Back &nbsp; Return</small></div>';
 $('view').appendChild(pane);
 $('brewFilter').onmousemove=function(){highlight(-1);};$('brewFilter').onclick=function(){highlight(-1);pick();};
 function make(j){
  var item=document.createElement('div');item.className='entry';item.setAttribute('role','button');item.innerHTML='<img alt=""><b></b><span></span>';
  item.onmousemove=function(){if(!mode&&index!==first+j)highlight(first+j);};
  item.onclick=function(){if(!mode){highlight(first+j);pick();}};
  tiles.push(item);$('shelf').appendChild(item);
 }
 for(var j=0;j<count;j++)make(j);
}
window.browseChannel=function(start,downloads){
 launch=start;if(!pane)build();
 active=true;mode='';state('catalogue');document.body.classList.add('config');
 pane.className='visible';browse(downloads);refresh();
};
function move(k){
 if(k===461||k===8||k===27){back();return true;}
 if(k===13){pick();return true;}
 if(mode){if(k===37||k===38)choose(cursor-1);if(k===39||k===40)choose(cursor+1);return true;}
 if(index<0){if(k===40||k===37)highlight(first);return true;}
 if(k===37)highlight(index-1);
 if(k===39)highlight(index===list.length-1?0:index+1);
 if(k===38)highlight(index<3?-1:index-3);
 if(k===40)highlight(index+3>=list.length?0:index+3);
 return true;
}
window.alpineMenuKey=function(k,r){return active?move(k):renderKey(k,r);};
window.addEventListener('keydown',function(e){
 if(!active)return;
 if([37,38,39,40,13,461,8,27].indexOf(e.keyCode)<0)return;
 e.preventDefault();e.stopImmediatePropagation();if(!e.repeat||e.keyCode!==13)move(e.keyCode);
},true);
document.addEventListener('webOSRelaunch',leave);
document.addEventListener('visibilitychange',function(){if(!document.hidden){synced=false;if(active)refresh();}});
setTimeout(function(){if(!document.hidden&&!synced)refresh();},12000);
})();
