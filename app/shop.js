// LG Content Store on webOS 3. A typed listing is never a download request.
(function(){
'use strict';
var active=false,pane=document.createElement('div'),seq=0,prior=window.alpineMenuKey,launch;
var categories=['Discover','Streaming','Players','Installed'],tab=0,pos=0,rows=[],items=[],owned={},mode='',buttons=[],pick=0,selected,busy='';
var unavailable={title:'Paramount+',category:'Streaming',color:'#174796',unsupported:true};
pane.id='shop';pane.style.display='none';document.getElementById('view').appendChild(pane);
function add(parent,cls,text){
 var e=document.createElement('div');e.className=cls;
 if(text!=null)e.textContent=text;
 parent.appendChild(e);return e;
}
function action(parent,cls,title,fn){
 var e=add(parent,cls,title);e.setAttribute('role','button');e.onclick=fn;return e;
}
function request(path,cb){
 var owner=seq,x=new XMLHttpRequest(),sent=false;
 function done(v){if(!sent&&owner===seq){sent=true;cb(v);}}
 x.open('POST','http://127.0.0.1:51909/updates/'+path,true);
 x.setRequestHeader('X-Alpine',window.alpineKey||'');x.timeout=12500;
 x.onload=function(){var r;try{if(x.status===200)r=JSON.parse(x.responseText);}catch(e){}done(r);};
 x.onerror=x.ontimeout=function(){done(null);};x.send('');
}
function icon(box,a){
 var badge=add(box,'badge');badge.style.backgroundColor=a.color;
 if(a.unsupported){badge.textContent=a.title;return;}
 var img=document.createElement('img');img.alt=a.title;img.src='shop.'+a.id+'.png';badge.appendChild(img);
}
function reset(m){
 seq++;mode=m;pane.textContent='';buttons=[];pick=0;
 var h=add(pane,'shopHead');add(h,'shopSource','LG Content Store   ·   United Kingdom');h.appendChild(document.createTextNode('App Store'));
}
function close(){
 if(!active)return;
 active=false;rows=[];buttons=[];selected=null;seq++;pane.style.display='none';pane.textContent='';window.alpinePanel='';
 if(window.alpineReport)window.alpineReport();
 if(window.alpineDownloadsChanged)window.alpineDownloadsChanged();
}
function library(r){
 items=r.apps;owned=r.installed;busy=r.job&&r.job.current||'';
}
window.storeDownloads=function(){return items.filter(function(a){return owned[a.id];}).map(function(a){return [a.title,a.id,null,a.color,'shop.'+a.id+'.png'];});};
function refresh(){
 reset('loading');add(pane,'empty','Checking installed apps…');
 request('shop',function(r){
  if(!r){reset('retry');add(pane,'empty','The App Store is unavailable. Press OK to check again or Back to exit.');return;}
  library(r);grid();if(r.job&&r.job.store)watch();
 });
}
function watch(){
 setTimeout(function(){
  if(!active){window.syncStoreDownloads();return;}
  if(mode!=='grid')return;
  request('shop',function(s){
   if(!s)return;
   if(s.job&&s.job.store)watch();
   else{library(s);grid();}
  });
 },4200);
}
function grid(){
 reset('grid');
 rows=items.concat([unavailable]).filter(function(a){return tab===0||(tab===4?!!owned[a.id]:a.category===categories[tab]);});
 pos=Math.min(pos,rows.length-1);
 var page=Math.floor(Math.max(pos,0)/10),tabs=add(pane,'tabs');
 categories.forEach(function(c,i){
  action(tabs,'tab'+(i===tab?(pos<0?' focused':' chosen'):''),c,function(){tab=i;pos=0;grid();});
 });
 var cards=add(pane,'cards');
 rows.slice(page*10,page*10+10).forEach(function(a,i){
  var j=i+page*10,e=action(cards,'card'+(i%5===4?' last':'')+(j===pos?' focused':''),null,function(){pos=j;detail(a);});
  icon(e,a);add(e,'name',a.title);
  add(e,'sub',a.unsupported?'Unavailable':owned[a.id]?'Open':busy===a.id?'Downloading…':a.category);
 });
 if(!rows.length)add(cards,'empty','Apps you install here will appear in this tab and in More apps.');
 var foot=add(pane,'foot');
 add(foot,'counter',rows.length?'Page '+(page+1)+' of '+Math.ceil(rows.length/10):'');
 foot.appendChild(document.createTextNode('↑  Categories        ↓  Browse        OK  Details        Back  Exit'));
}
function box(meta,desc,actions,pct){
 reset('detail');
 var el=add(pane,'box');icon(el,selected);
 var info=add(el,'info');add(info,'appTitle',selected.title);add(info,'meta',meta);
 var text=add(info,'desc',desc);
 if(typeof pct==='number')add(add(text,'meter'),'fill').style.width=pct+'%';
 buttons=actions;
 actions.forEach(function(b,i){action(info,'action'+(i===0?' focused':''),b[0],b[1]);});
}
function size(n){return n>=1048576?(n/1048576).toFixed(1)+' MB':Math.ceil(n/1024)+' KB';}
function again(){detail(selected);}
function check(){refresh();}
function issue(message){box('Check availability',message,[['Refresh',check],['Back',grid]]);}
function installed(version){
 var a=selected;owned[a.id]=version;busy='';
 box('Installed   ·   Version '+version,'Ready to open. You can also find this app in More apps.',[['Open',function(){close();launch(a.id);}],['Back',grid]]);
}
function progress(r){
 var j=r&&r.job;
 if(!j||!j.store||j.current!==selected.id)return issue('Check the installed apps list before trying again.');
 if(!j.active){
  if(j.done.length&&j.done[0].id===selected.id)return installed(j.done[0].version);
  busy='';return issue(j.error||'Installation stopped.');
 }
 busy=selected.id;
 var label=j.phase==='checking'?'Checking availability…':j.phase==='updating'?'Installing…':'Checking installed version…';
 box(label+(typeof j.percent==='number'?'   '+j.percent+'%':''),'Keep the TV on until the download finishes.',[['Browse',refresh]],j.percent);
 var owner=seq;setTimeout(function(){if(owner===seq)request('status',progress);},1050);
}
function detail(a){
 selected=a;
 if(a.unsupported)return box('Unavailable on this TV','Paramount+ requires webOS 4.0 or later. LG has no compatible download for this TV running webOS 3.9.3.',[['Back',grid]]);
 box(a.category,'Checking with LG…',[]);
 request('detail/'+a.id,function(r){
  if(!r)return issue('LG could not confirm a compatible download. Check your network or try again later.');
  if(r.version)return installed(r.version);
  if(r.job)return r.job.store&&r.job.current===a.id?progress(r):issue('Another download is running. Wait for it to finish.');
  if(!r.ticket)return issue('Download unavailable.');
  var meta=a.category+'   ·   '+(a.age?a.age+'+':'All ages')+'   ·   '+size(r.bytes)+' download   ·   '+size(r.disk)+' installed';
  function confirm(){
   box(meta,'Install '+a.title+' on this TV? A subscription or separate activation may be needed to use it.',[['Cancel',again],['Install',function(){
    box('Installing…','Sending the request to LG…',[]);request('get/'+r.ticket,progress);
   }]]);
  }
  box(meta,'Download from LG Content Store. Some services require a separate account or subscription.',[['Get',confirm],['Back',grid]]);
 });
}
function key(k,repeat){
 if(k===461||k===8||k===27){if(mode==='detail')refresh();else close();return;}
 if(k===13&&repeat)return;
 if(mode==='retry'){if(k===13)refresh();return;}
 if(mode==='detail'){
  if(k===13&&buttons[pick])buttons[pick][1]();
  else if(buttons.length>1&&k>=37&&k<=40){
   var opts=pane.getElementsByClassName('action');opts[pick].className='action';
   pick=(k===37||k===38)?0:1;opts[pick].className='action focused';
  }
  return;
 }
 if(mode!=='grid')return;
 var old=pos;
 if(pos<0){
  if(k===37||k===39)tab=(tab+categories.length+(k===37?-1:1))%categories.length;
  else if(k===40||k===13)pos=0;else return;
  grid();return;
 }
 if(k===13){detail(rows[pos]);return;}
 if(k===37&&pos>0)pos--;
 if(k===39&&pos+1<rows.length)pos++;
 if(k===38)pos=pos<5?-1:pos-5;
 if(k===40&&pos-pos%5+5<rows.length)pos=Math.min(rows.length-1,pos+5);
 if(old===pos)return;
 if(pos<0||Math.floor(old/10)!==Math.floor(pos/10)){grid();return;}
 var cards=pane.getElementsByClassName('card');
 cards[old%10].className=cards[old%10].className.replace(' focused','');cards[pos%10].className+=' focused';
}
window.alpineShop=function(fn){
 if(active)return;active=true;launch=fn;tab=pos=0;
 window.alpinePanel='menu';if(window.alpineReport)window.alpineReport();pane.style.display='block';refresh();
};
window.alpineMenuKey=function(k,r){if(!active)return prior(k,r);key(k,r);return true;};
window.addEventListener('keydown',function(e){
 if(!active||[37,38,39,40,13,461,8,27].indexOf(e.keyCode)<0)return;
 e.preventDefault();e.stopImmediatePropagation();key(e.keyCode,e.repeat);
},true);
document.addEventListener('webOSRelaunch',close);
function visibility(){if(document.hidden||document.webkitHidden)close();}
document.addEventListener('visibilitychange',visibility);document.addEventListener('webkitvisibilitychange',visibility);
window.syncStoreDownloads=function(){
 if(active)return;
 request('shop',function(r){if(r&&!active){library(r);if(r.job&&r.job.store)setTimeout(window.syncStoreDownloads,4500);if(window.alpineDownloadsChanged)window.alpineDownloadsChanged();}});
};
setTimeout(window.syncStoreDownloads,17500);
})();
