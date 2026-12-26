// No device, disk or network. Drive the exact server with a fake player.
const vm=require('vm'),fs=require('fs'),assert=require('assert'),titles=require('./pkg/titles');
let state,handler,hook,timer,reads=0,front='com.roomremote.alpine',dialog=false,clock=0;
const fakeFS={readFileSync(k){if(k==='family/access')return 'c'.repeat(64);if(k==='/proc/meminfo')return 'MemAvailable: 90000';throw Error()},existsSync(){return false},writeFileSync(k,data){state=JSON.parse(data)},renameSync(){}};
const client={callUrgent(k,p,f){
 if(k.includes('surfacemanager'))return f({foregroundAppInfo:[{appId:front}]});
 if(k.includes('acb'))return f(event('paused'));
 f({appId:front});
},Subscription:function(k,v,d,h){hook=h.message;this.start=()=>{};this.stop=()=>{hook=null}}};
const http={createServer(f){handler=f;return {listen(a,b,f){f()}}},get(opts,f){f({on(s,g){g(s==='data'?JSON.stringify({dialog,overlay:false}):undefined)}});return {setTimeout(){},on(){}}}};
const child={execFile(bin,args,opts,cb){return {stdin:{on(){},end(){reads++;cb(null,'100\t46\t120\t90\tAlpine Valley\n180\t30\t130\t88\tS2 E5\n926\t32\t100\t90\t12:34\n926\t32\t1600\t90\t48:00\n')}}}}};
const deps={'./session':require('./pkg/session'),http,fs:fakeFS,'./titles':titles,'../lib/luna':client,child_process:child};
vm.runInNewContext(fs.readFileSync('pkg/service.js','utf8'),{process:{umask(){},uptime:()=>clock,on(){}},require:k=>deps[k],setTimeout(f){timer=f},clearTimeout(){timer=null}});
function request(path,key='c'.repeat(64)){
 let status;
 handler({socket:{remoteAddress:'127.0.0.1'},headers:{host:'127.0.0.1:51934','x-alpine':key},url:'/'+path,method:'POST',resume(){}},{setHeader(){},writeHead(n){status=n},end(){}});
 return status;
}
function event(s){return {returnValue:true,appId:front,acbs:[{playStateNow:s,pipelineId:'one',isFullScreen:true}]}}
assert(!hook);assert.equal(request('enable','wrong'),403);assert.equal(request('enable'),200);
for(const id of ['netflix','amazon','com.disney.disneyplus-prod']){
 clock+=20;front=id;assert.equal(request('list'),403);
 hook(event('playing'));hook(event('paused'));hook(event('paused'));timer();
 assert.equal(state.items[0].app,id);assert.equal(state.items[0].position,754);
}
clock+=20;dialog=true;hook(event('playing'));hook(event('paused'));timer();assert.equal(reads,3);
front='com.roomremote.alpine';assert.equal(request('clear'),200);assert.equal(state.items.length,0);assert(state.enabled);
assert.equal(request('disable'),200);assert(!hook&&!state.enabled);
console.log('Opt-in, 3 triggers, duplicate suppression, foreground, token, dialog and deletion gates passed');
