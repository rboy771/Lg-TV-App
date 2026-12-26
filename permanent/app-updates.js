'use strict';
// Read the TV's own update flags. Only LG's installer selects a package.
// Never replay a write on an uncertain response, or remove an existing app.
var cp=require('child_process'),crypto=require('crypto');
var app='com.webos.applicationManager/',install='com.webos.appInstallService/';
function newer(a,b){
 var x=a.split('.'),y=b.split('.');
 for(var i=0;i<Math.max(x.length,y.length);i++){
  var delta=Number(x[i]||0)-Number(y[i]||0);if(delta)return delta>0;
 }
 return false;
}
function nativeStart(id,event){
 var child=cp.spawn('/usr/bin/luna-send',['-i','luna://'+install+'install',JSON.stringify({id:id,silence:true,subscribe:true})],{stdio:['ignore','pipe','ignore']});
 var tail='';
 child.stdout.setEncoding('utf8');
 child.stdout.on('data',function(s){
  tail+=s;if(tail.length>65536){tail='';return;}
  var lines=tail.split('\n');tail=lines.pop();
  lines.forEach(function(line){var r;try{r=JSON.parse(line);}catch(e){return;}event(r);});
 });
 child.on('error',function(){event({returnValue:false});});
 return function(){if(!child.killed&&child.exitCode==null)child.kill();};
}
function create(luna,allowed,start,clock){
 start=start||nativeStart;clock=clock||{set:setTimeout,clear:clearTimeout};
 var listings=require("./store-list.json"),ticket=null;
 var plan=null,job=null,reading=false,seen=Object.create(null);
 function call(path,payload,cb){luna.call(path,payload,function(r){cb(r&&r.returnValue?r:null);});}
 function inventory(done){
  call(app+'listApps',{},function(r){
   if(!r||!Array.isArray(r.apps))return done(null);
   var apps=r.apps.filter(function(a){
    return a&&!a.systemApp&&a.removable&&/^(web|native)$/.test(a.type)&&
     /^[A-Za-z0-9][A-Za-z0-9._-]{0,93}$/.test(a.id)&&a.id!=='all'&&
     a.folderPath==='/media/cryptofs/apps/usr/palm/applications/'+a.id&&
     /^\d{1,10}(\.\d{1,10}){1,4}$/.test(a.version)&&Number(a.binId)>0;
   });
   call('com.webos.appUpdateService/status',{},function(u){
    var flags=u&&u.status&&u.status.apps;
    if(!Array.isArray(flags))return done(null);
    done(apps.map(function(a){
     var flag=flags.filter(function(f){return f&&f.id===a.id;})[0];
     if(!flag||flag.status!=='Y')delete seen[a.id];
     return {id:a.id,title:String(a.title||a.id).slice(0,65),version:a.version,
       ready:!!flag&&flag.status==='Y'&&seen[a.id]!==a.version,
       unknown:!!flag&&flag.status!=='Y'&&flag.status!=='N'};
    }).sort(function(a,b){return Number(b.ready)-Number(a.ready)||a.title.localeCompare(b.title);}));
   });
  });
 }
 function finish(reason){
  job.active=false;job.error=reason||'';job.phase=reason?'stopped':(job.cancel?'cancelled':'complete');job.ended=Date.now();
 }
 function owned(done){
  call(app+'listApps',{},function(r){
   if(!r||!Array.isArray(r.apps)||!r.apps.length)return done(null);
   var ids=Object.create(null);
   r.apps.forEach(function(a){if(a&&a.id)ids[a.id]=String(a.version||'installed');});
   done(ids);
  });
 }
 // Only an LG offer for this TV and the exact catalogued package can be used.
 // Do not relay package URLs, credentials or signatures to the browser.
 function offer(item,done){
  call('com.webos.service.sdx/send',{serviceName:'sdp_apps_secure',methodType:'REQ_SSL_GET_METHOD',
    headerType:'REQ_OPT_HEADER_USER',url:'app/install?app_id='+item.id},function(r){
   var x=r&&r.serverResponse,f;
   try{if(x&&String(x.code)==='200')f=JSON.parse(x.response).appFile;}catch(e){}
   if(!f||f.appId!==item.id||f.adultYN!=='N'||f.needDowngradeYN!==false||!f.signature||
     !(Number(f.packFileSize)>0)||!(Number(f.unpackFileSize)>0))return done(null);
   done({id:item.id,title:item.title,version:'0.0.0',bytes:Number(f.packFileSize),disk:Number(f.unpackFileSize)});
  });
 }
 function shop(action,arg,reply){
  var item=listings.filter(function(a){return a.id===arg;})[0];
  if(action==='get'){
   if(!ticket||ticket.token!==arg||ticket.until<Date.now()||reading||job&&job.active)return reply(409,{});
   var chosen=ticket.item;ticket=null;plan=null;
   job={items:[chosen],active:true,store:true,done:[],current:chosen.id,phase:'checking',percent:null,cancel:false};
   reply(200,{job:job});next();return;
  }
  if(action==='detail'&&!item)return reply(403,{});
  owned(function(ids){
   if(!ids||!allowed())return reply(503,{});
   if(action==='shop'){
    var installed={};
    listings.forEach(function(a){if(ids[a.id])installed[a.id]=ids[a.id];});
    return reply(200,{apps:listings,installed:installed,job:job&&job.active?job:null});
   }
   if(ids[arg])return reply(200,{version:ids[arg]});
   if(job&&job.active)return reply(200,{job:job});
   offer(item,function(i){
    if(!allowed())return reply(403,{});
    if(!i||job&&job.active)return reply(503,{});
    ticket={token:crypto.randomBytes(16).toString('hex'),until:Date.now()+120000,item:i};
    reply(200,{ticket:ticket.token,bytes:i.bytes,disk:i.disk});
   });
  });
 }
 function next(){
  if(job.cancel||job.done.length===job.items.length)return finish('');
  if(!allowed())return finish('Return to Alpine to continue.');
  var item=job.items[job.done.length];job.current=item.id;job.percent=null;job.phase='checking';
  if(job.store){
   return offer(item,function(i){
    if(!i||i.bytes!==item.bytes||i.disk!==item.disk)return finish('LG’s offer changed. Check this app again.');
    owned(function(ids){
     if(!ids||ids[item.id])return finish('The installed app list changed. Check again.');
     ready();
    });
   });
  }
  inventory(function(rows){
   if(!rows||!rows.some(function(a){return a.id===item.id&&a.ready&&a.version===item.version;}))return finish('The update list changed. Refresh to check again.');
   ready();
  });
  function ready(){
   call(install+'status',{},function(st){
    if(!st||!st.status||!Array.isArray(st.status.apps)||st.status.apps.length)return finish('LG’s installer is busy or unavailable. Check again later.');
    call(app+'getForegroundAppInfo',{},function(f){
     if(job.cancel)return finish('');
     if(!allowed()||!f||f.appId!=='com.roomremote.alpine')return finish('Stay in Alpine while starting a download.');
     run(item);
    });
   });
  }
 }
 function run(item){
  var t=Date.now(),failed=false,ended=false,timer=null,stop=null,complete=false;
  job.phase='updating';
  function event(e){
   if(ended||!e||e.id&&e.id!==item.id)return;
   var detail=e.details||e.detail||e;
   if(detail.id&&detail.id!==item.id)return;
   var value=detail.progress;
   if(typeof value==='string'&&/^\d{1,3}$/.test(value))value=Number(value);
   if(typeof value==='number'&&value>=0&&value<=100)job.percent=Math.floor(value);
   if(e.returnValue===false||/fail|error|cancel/i.test(String(detail.state||e.state||e.status||'')))failed=true;
   if(e.finished===true||detail.state==='installed')complete=true;
  }
  function end(error,row){
   if(ended)return;ended=true;clock.clear(timer);if(stop)stop();
   if(error)return finish(error);
   if(!job.store)seen[item.id]=row.version;
   job.done.push({id:item.id,version:row.version});
   job.phase='verified';job.percent=100;
   timer=clock.set(next,1200);
  }
  function check(){
   if(ended)return;
   call(app+'getAppInfo',{id:item.id},function(r){
    var a=r&&r.appInfo;
    if(a&&a.id===item.id&&a.folderPath==='/media/cryptofs/apps/usr/palm/applications/'+item.id&&
       /^\d{1,10}(\.\d{1,10}){1,4}$/.test(a.version)&&newer(a.version,item.version)){
     return end('',a);
    }
    if(failed)return end(job.store?'LG could not install this app. Check storage and availability.':'LG could not complete this update. No further apps were requested.');
    if(Date.now()-t>180000)return end('Version change unconfirmed. LG may still be working. Check again later.');
    if(complete)job.phase='verifying';
    timer=clock.set(check,1700);
   });
  }
  try{stop=start(item.id,event);}catch(e){return end('LG’s installer did not start.');}
  timer=clock.set(check,1400);
 }
 function request(action,arg,reply){
  if(!allowed())return reply(403,{});
  if(action==='shop'||action==='detail'||action==='get')return shop(action,arg,reply);
  if(action==='status')return reply(200,{job:job});
  if(action==='stop'){
   if(job&&job.active)job.cancel=true;
   return reply(200,{job:job});
  }
  if(action==='start'){
   var p=plan,m=/^([a-f0-9]{32})\.(all|0|[1-9][0-9]{0,3})$/.exec(arg||'');
   if(!p||!m||p.token!==m[1]||p.until<Date.now()||reading||job&&job.active)return reply(409,{});
   if(m[2]!=='all'){
    var one=p.items[Number(m[2])];if(!one)return reply(409,{});
    p.items=[one];
   }
   ticket=null;plan=null;
   job={items:p.items,active:true,done:[],current:'',phase:'checking',percent:null,cancel:false};
   reply(200,{job:job});next();return;
  }
  if(action!=='list'||reading)return reply(409,{});
  if(job&&job.active)return reply(200,{job:job});
  reading=true;plan=null;
  inventory(function(rows){
   reading=false;
   if(!rows||!allowed())return reply(503,{});
   var ready=rows.filter(function(a){return a.ready;});
   var tickets={};
   if(ready.length){
    var token=crypto.randomBytes(16).toString('hex');
    plan={items:ready,until:Date.now()+120000,token:token};
    tickets.all=token+'.all';
    ready.forEach(function(a,i){tickets[a.id]=token+'.'+i;});
   }
   reply(200,{apps:rows,tickets:tickets,job:job});
  });
 }
 return request;
}
module.exports=create;
