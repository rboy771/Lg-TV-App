'use strict';
const vm=require('vm'),fs=require('fs'),assert=require('assert');
function trial(dir,delay,mode){
 let t=0,next=0,timers=new Map(),reqs=[],bar={},acks=0,opens=0;
 function timeout(f,d){timers.set(++next,{time:t+d,f});return next;}
 function run(to){
   for(;;){
    let e=[...timers].sort((a,b)=>a[1].time-b[1].time)[0];if(!e||e[1].time>to)break;
    t=e[1].time;timers.delete(e[0]);e[1].f();
   }t=to;
 }
 const w={alpineKey:"dummy",alpineMenuKey:()=>true,alpineTileKey(){},alpineStart(){},addEventListener(){}};
 function xhr(){
   this.open=(m,url)=>this.url=url;this.setRequestHeader=()=>{};this.abort=()=>this.aborted=true;
   this.send=()=>{reqs.push(this);let r=this;
    timeout(function(){if(r.aborted)return;
     if(r.url.includes('/family')){r.status=200;r.responseText=JSON.stringify({Devices:[{Paired:true,Online:true}]});r.onload();}
     else if(r.url.includes('/ready/')){if(mode==='ack'&&acks===0){acks++;r.status=409;r.onload();return;}acks++;r.status=204;if(r.onload)r.onload();}
     else if(r.url.includes('/flow/')){
      opens++;if(t<delay){
      if(mode==='stall')return;
      if(mode==='403'){r.status=403;r.onload();return;}
      r.status=0;r.onerror();return;
     }
      r.status=200;r.readyState=3;r.responseText='hello 1\n';r.onprogress();
     }
    },15);
   };
 }
 const doc={hidden:false,createElement(){bar.style={};bar.setAttribute=()=>{};return bar;},getElementById(){return {appendChild(){}};},addEventListener(){}};
 const ctx=vm.createContext({window:w,document:doc,XMLHttpRequest:xhr,setTimeout:timeout,clearTimeout:k=>timers.delete(k),Date:{now:()=>t}});
 for(const file of ['startup','keys'])vm.runInContext(fs.readFileSync(dir+'/'+file+'.js','utf8'),ctx);
 run(100);let early=bar.textContent;
 run(delay+12000);
 if(delay>100)assert(!early.includes('ready'),mode+' false ready');
 assert.equal(bar.textContent,'',mode+' did not clear status');
 assert(acks>0&&w.alpineKeysReady&&w.alpineState.online,mode+' did not recover');
 if(mode==='ack')assert(acks>1);
 let end=opens;run(t+30000);assert.equal(opens,end,mode+' extra connection');
 console.log('PASS',mode,delay,'ms, attempts',opens);
}
for(const [d,m] of [[0,'fast'],[1900,'offline'],[35000,'offline'],[60000,'offline'],[4000,'403'],[4500,'stall'],[0,'ack']])trial(process.argv[2]||'app',d,m);
