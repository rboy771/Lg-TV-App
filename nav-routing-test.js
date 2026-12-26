const fs=require("fs"),vm=require("vm"),assert=require("assert");
let foreground,launches=0,fallbacks=0,enabled=true,failed=false;
let levels=[],audioHandler,timers=[];
let luna={call(method,body,cb){cb({returnValue:true});},callUrgent:function(method,body,cb){
 if(body.id==='com.roomremote.hud'){if(body.params&&typeof body.params.level==='number')levels.push(body.params);cb({returnValue:true});return;}
 assert.equal(body.id,"com.roomremote.alpine");launches++;
 cb({returnValue:!failed});
},Subscription:function(method,payload,id,cb){if(method.indexOf("getVolume")!==-1)audioHandler=cb.message;if(method.indexOf("getForegroundAppInfo")!==-1)foreground=cb.message;return{start(){},stop(){}};}};
let extra=false;
let act=false,hits=0;let boot=160;let deps={os:{uptime(){return boot;}},"./smart-arrows":{status(){return {};},send(){if(act)hits++;return act;}},"./grid-wifi":{foreground(){}},"./collection.json":require("./permanent/collection.json"),"./volume-display":{update(){},start(){},custom(){return true;},enabled(){return true;}},"./lib/luna":luna,"./priority":{foreground(){}},http:{createServer(){return {on(){},listen(){}};}},fs:{existsSync(s){return (extra&&s==="/media/developer/apps/usr/palm/applications/test.custom/appinfo.json")||(enabled&&s==="use-launcher");}}};
let ctx={require:x=>deps[x],exports:{},setTimeout:(fn,ms)=>timers.push([fn,ms]),clearTimeout:()=>{}};
vm.runInNewContext(fs.readFileSync("permanent/navigation.js","utf8"),ctx);let nav=ctx.exports;nav.start();
function set(...ids){foreground({foregroundAppInfo:ids.map(appId=>({appId}))});}
function key(k){nav.key(k,()=>{},()=>fallbacks++);}
const a="com.roomremote.alpine",tv="com.webos.app.livetv";
set(a);set(tv);key("back");assert.equal(launches,1);
key("left");key("ok");assert.equal(fallbacks,2);
set(tv,"LGdialog");key("back");set("netflix");key("back");set("com.example.homebrew");key("back");
assert.equal(launches,2);assert.equal(fallbacks,4);
set(tv);enabled=false;key("back");assert.equal(fallbacks,5);
enabled=true;failed=true;key("back");assert.equal(launches,3);assert.equal(fallbacks,6);
set(a);set("org.webosbrew.hbchannel");failed=false;key("back");assert.equal(launches,4);
console.log("Routing and recovery checks passed");

set('netflix');audioHandler({volume:8,muted:false,volumeMax:100});assert.equal(levels.length,0);
audioHandler({volume:9,muted:false,volumeMax:100});assert.equal(levels.length,1);assert.equal(levels[0].level,9);
set('netflix','com.roomremote.hud');key('right');timers.filter(pair=>pair[1]===100).forEach(pair=>pair[0]());assert.equal(fallbacks,7);
set('com.example.homebrew');audioHandler({volume:9,muted:true,volumeMax:100});assert.equal(levels[1].muted,true);
set('com.example.homebrew','com.roomremote.hud');timers=[];key('ok');set('netflix');timers.filter(pair=>pair[1]===100).forEach(pair=>pair[0]());assert.equal(fallbacks,7);
console.log('Volume and foreground handoff checks passed');

set('test.custom');key('back');assert.equal(fallbacks,8);
set(a);extra=true;set('test.custom');key('back');assert.equal(launches,5);
set('com.roomremote.channel');key('back');assert.equal(fallbacks,9);
set('com.example.homebrew','com.roomremote.hud');timers=[];key('back');
timers.filter(pair=>pair[1]===100).forEach(pair=>pair[0]());assert.equal(launches,6);
console.log('New developer app, panel and Back over volume checks passed');

let loads=0,free=250000;
deps.fs.readFileSync=function(){return 'MemAvailable:    '+free+' kB';};
luna.call=function(method,payload,cb){if(payload.id===a&&payload.preload==='full')loads++;cb({returnValue:true});};
function later(){timers.filter(pair=>pair[1]===3200).forEach(pair=>pair[0]());timers=[];}
set(a);timers=[];set('com.example.homebrew');set('netflix');later();assert.equal(loads,0);
free=158000;set('test.custom');later();assert.equal(loads,0);
free=240000;set('com.example.player');later();assert.equal(loads,1);
console.log('Background grid launch, app change and memory limits passed');
let time=1000000;ctx.Date={now:()=>time};
set(a);timers=[];set('netflix');assert.equal(timers.filter(pair=>pair[1]===1800).length,0);
timers.filter(pair=>pair[1]===5500).forEach(pair=>pair[0]());assert.equal(loads,2);
let before=launches,passed=fallbacks;
key('back');time+=3000;key('back');key('back');key('left');assert.equal(launches,before);
for(let i=0;i<4;i++){time+=250;key('back');}
assert.equal(launches,before+1);assert.equal(fallbacks,passed+7);
key('back');assert.equal(fallbacks,passed+7);
set(a);set('youtube.leanback.v4');key('back');set();set(tv);assert.equal(launches,before+2);
set(a);set('amazon');key('back');time+=6000;set(tv);assert.equal(launches,before+2);
set(a);set('netflix');key('back');set('LGdialog');set(tv);assert.equal(launches,before+2);
console.log('Streaming shortcuts, exit handling, preload and normal menus passed');

timers=[];set(a);assert(timers.some(pair=>pair[1]===9000));
set('netflix');key('down');timers.filter(pair=>pair[1]===5500).forEach(pair=>pair[0]());assert.equal(loads,2);
time+=2500;timers.filter(pair=>pair[1]===2400).forEach(pair=>pair[0]());assert.equal(loads,3);
set(a);timers=[];free=190*1024;set('amazon');timers.filter(pair=>pair[1]===5500).forEach(pair=>pair[0]());assert.equal(loads,3);
assert.strictEqual(nav.muteState(),true);
console.log('Player idle, memory, startup overlay and mute checks passed');

act=true;set(a);assert(!nav.arrow('left'));set('netflix');assert(nav.arrow('left'));
assert(!nav.arrow('ok'));assert(!nav.arrow('back'));assert.equal(hits,1);
key('back');key('back');key('back');before=launches;assert(nav.arrow('up'));key('back');assert.equal(launches,before);
set('netflix','com.roomremote.hud');assert(!nav.arrow('right'));
set('netflix','com.webos.app.settings');assert(!nav.arrow('right'));
set('com.palm.app.settings');assert(!nav.arrow('right'));
set();assert(!nav.arrow('right'));set('com.example.homebrew');assert(nav.arrow('right'));
set('youtube.leanback.v4');key('left');assert.equal(hits,4);
set('LGdialog');assert(!nav.arrow('right'));set('com.disney.disneyplus-prod');assert(nav.arrow('up'));enabled=false;assert(!nav.arrow('down'));
console.log('Smart Remote routing, shortcut reset, settings, overlay and exit checks passed');

enabled=true;boot=37;timers=[];set(a);
assert(timers.some(pair=>pair[1]===53000));
boot=50;timers=[];set('netflix');
assert(timers.some(pair=>pair[1]===25000));
assert(timers.some(pair=>pair[1]===40000));
assert(!timers.some(pair=>pair[1]===5500||pair[1]===1400));
assert(nav.arrow('left'));before=launches;key('home');assert.equal(launches,before);
boot=75;time+=25000;let oldLoads=loads;free=251000;
timers.find(pair=>pair[1]===25000)[0]();assert.equal(loads,oldLoads+1);
console.log('Boot timers, on-demand arrows and delayed preload checks passed');

set(a);set('com.example.player');before=launches;passed=fallbacks;
key('back');assert.equal(launches,before);assert.equal(fallbacks,passed+1);
set('com.example.player','com.roomremote.hud');timers=[];key('back');
timers.filter(pair=>pair[1]===100).forEach(pair=>pair[0]());
assert.equal(launches,before);assert.equal(fallbacks,passed+2);
set('com.example.homebrew');key('back');assert.equal(launches,before+1);
console.log("Sample app receives Back with and without a volume overlay, other apps retain Alpine Back");

time+=7000;set(a);ctx.armLive();before=launches;passed=fallbacks;
key('back');set();key('back');set('com.webos.app.splash');key('back');set(tv);key('back');set(a);key('back');
assert.equal(launches,before+1);assert.equal(fallbacks,passed);
time+=6000;ctx.armLive();set('netflix');key('back');assert.equal(fallbacks,passed+1);
console.log('Quick Back before, during and after Live TV handoff passed');

time+=4000;set(a);act=true;let fed=[],responded=0;const routesStart=fallbacks;
ctx.waiter={ready:true,flow:true,res:{socket:{},write(x){fed.push(x);return true;},end(){}}};ctx.screen='grid';
assert(nav.arrow('left'));assert.equal(fed.length,1);
ctx.waiter.ready=false;key('ok');assert.equal(nav.status().pending,1);
ctx.armLive();
function record(id,v,typ){return '2026-12-21T21:33:11.026924Z [1937.943602436] user.info surface-manager-starfish [] LSM NL_VSC '+JSON.stringify({app_id:'com.webos.app.'+id,visible:v,window_type:'_WEBOS_WINDOW_TYPE_'+typ})+' \n';}
function openLG(ts){ctx.surfaceRecords(record('alert'+ts,true,'ALERT'));}
function closeLG(ts){ctx.surfaceRecords(record('alert'+ts,false,'ALERT'));}
openLG(51);assert(nav.dialogBusy());assert.equal(nav.status().pending,0);
ctx.waiter.ready=true;
assert(!nav.arrow('up'));key('ok');assert.equal(fallbacks,routesStart);
time+=220;key('right');key('ok');key('back');
assert.equal(fallbacks,routesStart+3);assert.equal(fed.length,1);
assert.equal(ctx.liveUntil,0);
let startCount=launches;
set('com.example.player');key('back');set(tv);key('back');
set('netflix');assert(!nav.arrow('left'));for(let i=0;i<5;i++)key('back');
assert.equal(launches,startCount);assert.equal(fallbacks,routesStart+10);
openLG(52);closeLG(51);assert(nav.status().dialog);
ctx.surfaceRecords(record('pin',true,'PINCODE'));closeLG(52);assert(nav.dialogBusy());
ctx.surfaceRecords(record('pin',false,'PINCODE'));
assert(!nav.status().dialog);key('ok');key('back');let smartBefore=hits;
assert(nav.arrow('left'));assert.equal(hits,smartBefore);assert.equal(fallbacks,routesStart+10);
time+=260;assert(!nav.dialogBusy());assert(nav.arrow('left'));assert.equal(hits,smartBefore+1);
key('back');assert.equal(launches,startCount);assert.equal(fallbacks,routesStart+11);
ctx.surfaceRecords(record('toast',true,'TOAST'));assert(!nav.dialogBusy());
set(tv);key('back');assert.equal(launches,startCount+1);
console.log('Dialog focus passed on grid, streamers, Live TV, homebrew, stacked prompts, dismissal and rapid repeats');

time+=1200;ctx.surfaceRecords(record('quicksetting',true,'GLOBALACTIONS')+record('alert',true,'ALERT')+record('quicksetting',false,'GLOBALACTIONS'));
assert(nav.status().dialog);ctx.surfaceRecords(record('alert',false,'ALERT'));time+=230;assert(!nav.dialogBusy());
console.log('Compositor records, layered windows, toasts and handoff passed');
