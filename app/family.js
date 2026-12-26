(function(){
'use strict';
function $(id){return document.getElementById(id);}
var pane=document.createElement('section');pane.id='panel';
pane.innerHTML='<header>Living Room &nbsp; / &nbsp; Settings</header><h1 id="ph"></h1><div id="menu"></div><aside id="detail"></aside><footer>↑ ↓ &nbsp; Move &nbsp;&nbsp;&nbsp; OK &nbsp; Select &nbsp;&nbsp;&nbsp; Back &nbsp; Return</footer>';
$('view').appendChild(pane);
var active=false,buttons=[],n=0,back=null,slot=0,timer=0,gen=0,editing=false,busy=false;
function clearCode(){
 clearInterval(timer);timer=0;
 var img=$('pairImage');if(img)img.removeAttribute('src');$('detail').textContent='';
}
function hide(){
 cancelUpload();
 buttons=[];back=null;
 var s=slot;slot=0;gen++;active=false;window.alpinePanel="";document.body.classList.remove("config");clearCode();pane.className='';$('menu').textContent='';if(s)api('cancel',s,'',function(){},true);
}
function api(action,id,label,done,silent){
 // Only requests made while waiting for startup are deferred. Never replay
 // a request that may already have opened a pairing window or changed state.
 if(!silent && (action==='begin'||action==='status') && window.alpineState && !window.alpineState.available){
  if(!window.alpineState.pending)window.alpineCheck();
  var pairing=action==='begin', leave=pairing?confirmNew:remote;
  screen(pairing?'Connect New iPhone':'iPhone Remote',[['Cancel',leave]],'Starting iPhone Remote',pairing?'Stay on this screen. Your code will appear when the TV is ready. Press Back to cancel.':'Connecting to the service on this TV…',leave);
  var waiting=gen,deadline=Date.now()+45000;
  var check=function(){
   if(gen!==waiting||!active||document.hidden||document.webkitHidden)return;
   if(window.alpineState.available){
    busy=true;api(action,id,label,done,false);return;
   }
   if(!window.alpineState.pending||Date.now()>deadline){
    screen('iPhone Remote',[['Try again',leave],['Back to Settings',settings]],'Still waiting','Check the TV’s Wi-Fi connection. You can also open Homebrew from the Alpine dock and then return here.',leave);return;
   }
   setTimeout(check,250);
  };
  check();return;
 }
 var x=new XMLHttpRequest(),g=gen;
 x.open('POST','http://127.0.0.1:51908/family',true);x.timeout=5500;
 x.setRequestHeader('Content-Type','application/json');x.setRequestHeader('X-Alpine',window.alpineKey||'unavailable');
 x.onload=function(){
  if(g!==gen||silent)return;
  if(x.status!==200){problem();return;}
  var r;try{r=JSON.parse(x.responseText);}catch(e){problem();return;}
  if(r.Message){screen('iPhone Remote',[['Back',remote]],'Try again',r.Message,remote);return;}
  done(r);
 };
 function problem(){
  if(g!==gen||silent)return;
  if(window.alpineCheck)window.alpineCheck();
  screen('iPhone Remote',[['Try again',remote],['Back',settings]],'Remote service unavailable','Check your TV’s Wi-Fi and try again. Your original pairing is saved.',settings);
 }
 x.onerror=problem;x.ontimeout=problem;
 x.send(JSON.stringify({Action:action,Slot:id||0,Label:label||''}));
}
function choose(j){
 if(j<0||j>=buttons.length)return;
 if(buttons[n])buttons[n].node.className='opt'+(buttons[n][2]?' risk':'');
 n=j;buttons[n].node.className='opt hi'+(buttons[n][2]?' risk':'');
}
function screen(title,items,heading,body,onback){
 window.alpinePanel=title==='Settings'?'settings':title==='iPhone Remote'?'remote':'menu';
 active=true;document.body.classList.add("config");editing=false;busy=false;gen++;clearCode();slot=0;
 pane.className='open';$('ph').textContent=title;back=onback||hide;
 $('detail').className='';$('detail').innerHTML='<strong></strong><div></div>';
 $('detail').firstChild.textContent=heading;$('detail').lastChild.textContent=body;
 $('menu').textContent='';buttons=items;n=0;
 items.forEach(function(item,i){
 var d=document.createElement('div');d.className='opt'+(item[2]?' risk':'');d.textContent=item[0];
 d.onmouseenter=function(){choose(i);};d.onclick=function(){if(!busy){choose(i);item[1]();}};item.node=d;$('menu').appendChild(d);
 });choose(0);
}
var appNames={'spotify-beehive':'Spotify','youtube.leanback.v4':'YouTube','amazon':'Prime Video','com.apple.appletv.web':'Apple TV+','netflix':'Netflix','com.disney.disneyplus-prod':'Disney+','com.fvp.ch4':'Channel 4','com.fvp.itv':'ITVX','bbc.iplayer.3.0':'BBC iPlayer','demand5':'5','bbc.news.3.0':'BBC News'};
function nameOf(a){return Object.prototype.hasOwnProperty.call(appNames,a.id)?appNames[a.id]:a.title.slice(0,25);}
function updateScreen(items,heading,body,onback){
 screen('App Updates',items,heading,body,onback||hide);
 pane.className='open updating';$('detail').lastChild.style.whiteSpace='pre-line';
}
function updateRequest(path,done){
 var owner=gen,x=new XMLHttpRequest(),end=false;
 function respond(value){
  if(end||owner!==gen||!active)return;end=true;
  if(value)return done(value);
  updateScreen([['Refresh',updates],['Back to Home',hide]],'Check update status','The TV could not confirm the request. Refresh to see the latest status before trying again.');
 }
 x.open('POST','http://127.0.0.1:51909/updates/'+path,true);x.timeout=9000;
 x.setRequestHeader('X-Alpine',window.alpineKey||'');
 x.onload=function(){var v=null;try{if(x.status===200)v=JSON.parse(x.responseText);}catch(e){}respond(v);};
 x.onerror=x.ontimeout=function(){respond(null);};x.send('');
}
function queueScreen(job){
 if(!job)return updates();
 if(job.store){
  updateScreen([['Refresh',updates],['Back to Home',hide]],job.items[0].title,job.active?'An App Store download is in progress. See App Store for details.':job.error||'Installation complete.');
  return;
 }
 var done=job.done.length,total=job.items.length;
 if(!job.active){
  var results=job.done.map(function(r,i){return nameOf(job.items[i])+'   ·   '+r.version;});
  var title=job.error?'Update stopped':job.cancel&&done<total?'Queue stopped':'Updates complete';
  updateScreen([['View apps',updates],['Back to Home',hide]],title,done+' of '+total+' updated\n\n'+(job.error||results.slice(0,6).join('\n'))+(results.length>6?'\n…':''),updates);return;
 }
 function poll(){updateRequest('status',function(r){paint(r.job);});}
 var actions=[['Back to Home',hide]];
 if(total>1)actions.unshift(['Stop after current app',function(){updateRequest('stop',function(r){queueScreen(r.job);});}]);
 if(job.cancel)actions=[['Back to Home',hide]];
 updateScreen(actions,'Updating…','',hide);
 var own=gen,info=$('detail').lastChild,bar=document.createElement('div'),fill=document.createElement('div'),note=document.createElement('p');
 bar.className='updateTrack';bar.appendChild(fill);$('detail').appendChild(bar);$('detail').appendChild(note);
 function paint(j){
  if(!j||!j.active||j.cancel!==job.cancel)return queueScreen(j);
  var count=j.done.length,cur=j.items.filter(function(row){return row.id===j.current;})[0]||j.items[0];
  var pct=typeof j.percent==='number'?j.percent:null;
  $('detail').firstChild.textContent=nameOf(cur);
  var verified=j.phase==='verified';
  info.textContent='App '+Math.min(total,count+(verified?0:1))+' of '+total+'   ·   '+(verified?'Updated':j.phase==='checking'?'Checking':j.phase==='verifying'?'Checking version':pct===null?'Updating…':pct+'%');
  fill.style.width=(100*(count+(verified||pct===null?0:pct/100))/total)+'%';
  note.textContent=j.cancel?'The current update will finish first.':'Keep the TV on and stay in Alpine while the queue runs.';
  setTimeout(function(){if(active&&gen===own)poll();},1100);
 }
 paint(job);
}
function updates(){
 updateScreen([['Back to Home',hide]],'Checking for updates','Reading the installed apps and LG’s update list…');
 updateRequest('list',function(data){
  if(data.job&&data.job.active)return queueScreen(data.job);
  var rows=data.apps,ready=rows.filter(function(a){return a.ready;}),total=ready.length;
  var pages=Math.max(1,Math.ceil(rows.length/4));
  function show(page){
   var list=[],first=page*4,group=rows.slice(first,first+4);
   function goBack(){show(page);}
   function confirm(rowsToUpdate,ticket){
    var one=rowsToUpdate.length===1,caption=one?'Update '+nameOf(rowsToUpdate[0]):'Update All';
    var names=rowsToUpdate.map(nameOf);
    var text=one?'Installed version '+rowsToUpdate[0].version:names.slice(0,5).join(', ')+(names.length>5?' and '+(names.length-5)+' more':'');
    function begin(){
     updateScreen([['Back to Home',hide]],'Starting update','Waiting for LG’s installer…');
     updateRequest('start/'+ticket,function(r){queueScreen(r.job);});
    }
    updateScreen([['Cancel',goBack],[one?'Update':'Update All  ·  '+names.length,begin]],caption,text+'\n\nLG updates each app in place. Alpine keeps app data. An app may still ask you to sign in again.',goBack);
   }
   if(total>1)list.push(['Update All   ·   '+total,function(){confirm(ready,data.tickets.all);}]);
   group.forEach(function(a){
    list.push([nameOf(a),function(){
     if(a.ready)return confirm([a],data.tickets[a.id]);
     updateScreen([['Back to apps',goBack],['Refresh',updates]],nameOf(a),'Installed version '+a.version+'\n\n'+(a.unknown?'LG has not confirmed update availability.':'No update listed by LG.'),goBack);
    }]);
   });
   if(pages>1)list.push(['More apps     '+(page+1)+' / '+pages,function(){show((page+1)%pages);}]);
   list.push(['Refresh',updates]);
   updateScreen(list,total===1?'1 update available':total?total+' updates available':'No updates listed',
    total?'Choose an app to review its update. LG installs each update in the background.\n\nYou can stay in Alpine.':'LG has no new updates listed for the installed apps. Refresh to check again.');
   group.forEach(function(a,i){
    var el=list[i+(total>1?1:0)].node,badge=document.createElement('span');
    badge.className='appBadge'+(a.ready?' available':'');badge.textContent=a.ready?'Update':a.unknown?'Check':a.version;el.appendChild(badge);
    if(Object.prototype.hasOwnProperty.call(appNames,a.id)){
     var img=document.createElement('img');img.src=a.id+'.png';img.className='updateIcon';el.insertBefore(img,el.firstChild);
    }
   });
  }
  show(0);
 });
}
window.alpineUpdates=updates;
function settings(){
 screen('Settings',[['iPhone Remote',remote],['Wallpaper',wallpapers],['App Updates',updates],['LG Settings',function(){hide();openLG();}],['Back to Home',hide]],'Living Room','Manage iPhone remotes, switch the Alpine backdrop or open LG picture, sound and network settings.',hide);
}
var uploading=false,photoTimer,sceneName='alpine',sceneVersion=0;
try{sceneName=localStorage.getItem('alpine.scene')||'alpine';}catch(ignore){}
function photoRequest(action,cb){
 var req=new XMLHttpRequest(),complete=false;
 function done(r){if(!complete){complete=true;cb(r);}}
 req.open('POST','http://127.0.0.1:51908/family',true);req.timeout=8500;
 req.setRequestHeader('Content-Type','application/json');req.setRequestHeader('X-Alpine',window.alpineKey||'');
 req.onerror=req.ontimeout=function(){done(null);};
 req.onload=function(){var data=null;try{if(req.status===200)data=JSON.parse(req.responseText);}catch(ignore){}done(data);};
 req.send(JSON.stringify({Action:'photo'+action}));
}
function cancelUpload(){
 clearTimeout(photoTimer);
 if(!uploading)return;
 uploading=false;photoRequest('Cancel',function(){});
}
function useScene(name,data){
 sceneVersion++;sceneName=name;
 try{localStorage.setItem('alpine.scene',name);}catch(ignore){}
 $('wall').style.backgroundImage=name==='photo'?'url("data:image/jpeg;base64,'+data+'")':'url('+name+'.png)';
}
function restorePhoto(){
 if(sceneName!=='photo')return;
 var v=++sceneVersion,attempt=0;
 function load(){
  if(v!==sceneVersion||document.hidden||document.webkitHidden)return;
  if(!window.alpineKey){if(++attempt<80)setTimeout(load,attempt<9?125:650);return;}
  photoRequest('Current',function(r){
   if(v!==sceneVersion||document.hidden||document.webkitHidden)return;
   if(r&&r.Photo){useScene('photo',r.Photo);return;}
   if(!r||r.Message){if(++attempt<80)setTimeout(load,attempt<24?350:1600);}
   else useScene('alpine');
  });
 }
 setTimeout(load,60);
}
restorePhoto();
document.addEventListener('visibilitychange',function(){
 if(!document.hidden&&sceneName==='photo'&&$('wall').style.backgroundImage.indexOf('data:image')<0)restorePhoto();
});
function picture(data,title,body){
 var area=$('detail'),image=document.createElement('img');
 area.className='photoPreview';image.src='data:image/jpeg;base64,'+data;image.alt='';
 area.firstChild.textContent=title;area.lastChild.textContent=body;area.insertBefore(image,area.firstChild);
}
function photoError(r){
 cancelUpload();
 screen('Wallpaper',[['Try again',wallpapers],['Settings',settings]],'Check the connection',r&&r.Message||'The TV could not confirm the request. Open Wallpaper to check the saved photo.',settings);
}
function requestPhoto(action,fn){
 var g=gen;
 photoRequest(action,function(r){
  if(g!==gen||!active)return;
  if(!r||r.Message)return photoError(r);
  fn(r);
 });
}
function wallpapers(){
 cancelUpload();
 var list=[['Upload from phone',upload],['Alpine',function(){useScene('alpine');hide();}],['Coast',function(){useScene('coast');hide();}]];
 function show(photo){
  var items=list.slice();
  if(photo){
   items.push(['Use saved photo',function(){useScene('photo',photo);hide();}]);
   items.push(['Remove saved photo',removePhoto,true]);
  }
  items.push(['Back to Settings',settings]);
  screen('Wallpaper',items,'Choose a wallpaper','Choose Alpine or Coast, or send a photo from your phone over your home Wi-Fi. The TV keeps one saved photo.',settings);
  if(photo)picture(photo,'Saved on this TV',sceneName==='photo'?'Current wallpaper':'Choose Use saved photo to display it.');
 }
 show();
 photoRequestForMenu(gen);
 function photoRequestForMenu(g){
  photoRequest('Current',function(r){
   if(g!==gen||!active||!r||!r.Photo)return;
   var index=n,last=n===buttons.length-1;show(r.Photo);choose(last?buttons.length-1:index);
  });
 }
}
function removePhoto(){
 function remove(){
  busy=true;
  requestPhoto('Delete',function(){
   if(sceneName==='photo')useScene('alpine');
   wallpapers();
  });
 }
 screen('Wallpaper',[['Keep photo',wallpapers],['Remove photo',remove,true]],'Remove saved photo?','This removes the copy on this TV. Your phone’s original stays on your phone.',wallpapers);
}
function upload(){
 function cancel(){cancelUpload();wallpapers();}
 screen('Upload from phone',[['Cancel',cancel]],'Preparing your code','Connect your phone to the same Wi-Fi as this TV.',cancel);
 uploading=true;
 requestPhoto('Begin',function(r){
  if(!r.QR)return photoError(r);
  var area=$('detail');area.className='qr';area.textContent='';
  var img=document.createElement('img');img.alt='Scan with your phone camera';img.src='data:image/png;base64,'+r.QR;area.appendChild(img);
  var label=document.createElement('div');area.appendChild(label);
  var p=document.createElement('p');p.className='lead';p.textContent='Scan with Camera on your phone. Choose a photo, adjust the crop and tap Send to TV.';$('menu').insertBefore(p,$('menu').firstChild);
  var warn=document.createElement('p');warn.className='warning';warn.textContent='Use trusted Wi-Fi. This temporary local link is unencrypted. Keep the code private.';$('menu').appendChild(warn);
  function poll(data){
   if(data.Photo)return preview(data.Photo,data.Seconds);
   if(!data.Seconds)return photoError({Message:'The code expired. Start a new upload.'});
   label.textContent='Code expires in '+data.Seconds+' s';
   photoTimer=setTimeout(function(){requestPhoto('Poll',poll);},3000);
  }
  poll(r);
 });
}
function preview(photo,seconds){
 function cancel(){cancelUpload();wallpapers();}
 function apply(){
  clearTimeout(photoTimer);
  busy=true;
  requestPhoto('Apply',function(){uploading=false;useScene('photo',photo);hide();});
 }
 screen('Wallpaper preview',[['Use as wallpaper',apply],['Cancel',cancel]],'','',cancel);
 picture(photo,'Use this photo?','This replaces the saved photo on this TV. Press Back to discard it.');
 var g=gen;
 photoTimer=setTimeout(function(){
  if(g===gen&&active)photoError({Message:'Preview expired. Send your photo again to use it.'});
 },Math.max(1,seconds||1)*1000);
}
function remote(){
 screen('iPhone Remote',[['Connect New iPhone',confirmNew],['Manage Connected Devices',devices],['Remote Service Status',status],['Back to Settings',settings]],'One TV, separate Homes','Use a new pairing for a different Apple Home. If your family shares one Apple Home, invite them there first to avoid duplicate TVs. Each pairing can include more than one phone.',settings);
}
function confirmNew(){
 screen('Connect New iPhone',[['Cancel',remote],['Show code for 3 minutes',begin]],'Allow a new Apple Home?','Only continue if the person pairing is here. Anyone who can see this code on your home Wi-Fi may be able to pair. Only share the screen with people you trust.',remote);
}
function begin(){
 busy=true;api('begin',0,'',function(r){
 if(!r.Slot||!r.QR){problemWindow();return;}
 var id=r.Slot,until=Date.now()+r.Seconds*1000;
 function cancel(){slot=0;api('cancel',id,'',function(){},true);remote();}
 screen('Connect New iPhone',[['Cancel pairing',cancel]],'','',cancel);slot=id;
 var intro=document.createElement('div');intro.innerHTML='<div class="lead">1 &nbsp; Connect to the same Wi-Fi.</div><div class="lead">2 &nbsp; Open Apple Home and tap <b>+</b>, then <b>Add Accessory</b>.</div><div class="lead">3 &nbsp; Scan the code. If prompted, select Living Room LG '+(id+1)+' and finish adding it.</div><div id="count"></div>';
 $('menu').insertBefore(intro,$('menu').firstChild);
 $('detail').className='qr';$('detail').innerHTML='<img id="pairImage" alt="Apple Home pairing code"><div>Manual setup code</div><strong></strong>';
 $('pairImage').src='data:image/png;base64,'+r.QR;$('detail').lastChild.textContent=r.Code;
 var inflight=false,cycle=0;
 function poll(){
  var left=Math.max(0,Math.ceil((until-Date.now())/1000));$('count').textContent='Time left  '+Math.floor(left/60)+':'+('0'+left%60).slice(-2);
  if(!left){problemWindow();return;}
  if(inflight||cycle++%2)return;inflight=true;
  api('poll',id,'',function(state){inflight=false;var d=state.Devices.filter(function(v){return v.Slot===id;})[0];
    if(d&&d.Paired){success(d);return;}
    if(!state.Slot)problemWindow();
  });
 }
 timer=setInterval(poll,1000);poll();
 });
}
function problemWindow(){screen('Pairing closed',[['Try again',confirmNew],['Back',remote]],'The code has expired','Check Manage Connected Devices before trying again.',remote);}
function success(d){
 screen('Connected',[['Name this pairing',function(){rename(d);}],['Done',hide]],'Your remote is ready','Finish setup in Apple Home. Open Control Centre → Remote → Choose a TV and select '+d.Label+'.',hide);
}
function list(done){busy=true;api('status',0,'',function(r){busy=false;done(r.Devices);});}
function devices(){list(function(all){
 screen('Manage Connected Devices',all.map(function(d){return [d.Label+(d.Slot?'':'  ·  Original'),function(){manage(d);}];}),'Apple Home pairings','Each entry represents one TV accessory paired with an Apple Home. Removing it revokes access for everyone using that pairing. Your original accessory is protected.',remote);
});}
function manage(d){
 var items=[['Rename Device',function(){rename(d);}]];
 if(d.Slot)items.push(['Remove Device',function(){remove(d);},true]);
 items.push(['Back',devices]);
 screen(d.Label,items,d.Slot?'Living Room LG '+(d.Slot+1):'Original pairing',d.Slot?'Renaming changes the label here. The Apple Home name can be changed in the Home app.':'The original TV stays connected. Removal is disabled here to protect the original Apple Home.',devices);
}
function rename(d){
 screen('Rename Device',[['Edit name',edit],['Save name',save],['Cancel',devices]],'Choose a label','Use up to 24 letters or numbers. This label is shown only on this TV.',devices);
 var field=document.createElement('input');field.type='text';field.value=d.Label;field.maxLength=24;field.setAttribute('autocomplete','off');
 $('menu').insertBefore(field,$('menu').firstChild);
 field.onfocus=function(){editing=true;};field.onblur=function(){editing=false;choose(1);};
 function edit(){field.focus();field.select();}
 function save(){busy=true;api('rename',d.Slot,field.value,devices);}
}
function remove(d){
 screen('Remove Device',[['Keep connected',devices],['Remove pairing',function(){busy=true;api('remove',d.Slot,'',function(){screen('Pairing removed',[['Done',devices]],'Access revoked','Remove the old tile from the corresponding Apple Home as well.',devices);});},true]],d.Label,'Everyone using this pairing will lose access. The other pairings will keep working.',devices);
}
function status(){list(function(all){
 screen('Remote Service Status',[['Refresh',status],['Back',remote]],'Family service online',all.map(function(d){return d.Label+'   ·   '+(d.Paired?(d.Online?'Online':'Waiting for Wi-Fi'):'Not paired');}).join('\n'),remote);
 $('detail').lastChild.style.whiteSpace='pre-line';
});}
window.alpineSettings=settings;
window.alpineMenuKey=function(k,repeat){
 if(!active)return false;
 if(editing){if(k===13||k===461||k===27){document.activeElement.blur();return true;}return false;}
 if(k===461||k===8||k===27){back();return true;}
 if(busy)return true;
 if(k===38||k===37)choose(n-1);else if(k===40||k===39)choose(n+1);else if(k===13&&!repeat&&buttons[n])buttons[n][1]();
 return true;
};
window.addEventListener('keydown',function(e){
 if(!active)return;
 e.stopImmediatePropagation();
 if(window.alpineMenuKey(e.keyCode,e.repeat))e.preventDefault();
},true);
document.addEventListener('visibilitychange',function(){if(active&&document.hidden)hide();});
document.addEventListener('webkitvisibilitychange',function(){if(active&&document.webkitHidden)hide();});
document.addEventListener('webOSRelaunch',hide);
window.addEventListener('pagehide',hide);
})();
