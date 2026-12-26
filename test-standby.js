const fs=require('fs'),vm=require('vm'),assert=require('assert'),EventEmitter=require('events');
let disabled=false,log=[],cb;
const ctx={console:{},module:{},process:{umask(){}},__dirname:'.',Buffer,require:k=>({
 fs:{existsSync:m=>disabled&&m==='no-standby'},
 './lib/luna':{callUrgent:(method,args,done)=>{log.push([method,args.reason]);cb=done;}}
})[k]};
vm.runInNewContext(fs.readFileSync('permanent/remote.js','utf8'),ctx);
function request(action,value){
 let status=0;const req=new EventEmitter(),body=JSON.stringify({action,value});
 req.method='POST';req.url='/api/control';req.headers={'content-type':'application/json','content-length':body.length};req.setEncoding=()=>{};
 ctx.module.exports.handler(req,{writeHead(code){status=code;},end(){}});
 req.emit('data',body);req.emit('end');return ()=>status;
}
for(const [act,val] of [['rcu','power'],['standby',0],['standby','true'],['powerOn',true],['reboot',true]])assert.equal(request(act,val)(),403);
disabled=true;assert.equal(request('standby',true)(),403);
disabled=false;const first=request('standby',true);assert.equal(request('standby',true)(),409);
cb({returnValue:true});assert.equal(first(),200);assert.deepEqual(log,[['com.webos.service.tvpower/power/powerOff','remoteKey']]);
console.log('Mocked Off, rejected unsupported commands, concurrent request and manual disable passed');
