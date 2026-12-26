// Standalone DOM harness. All requests stay in memory and use dummy values.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const actions=[];
let saved='',scene='coast',pending='',expire=false;
function page(){
 const nodes={},listeners={},timers=new Map();
 function element(){
  const el={style:{},children:[],classList:{add(){},remove(){}},
   appendChild(v){this.children.push(v);},insertBefore(v){this.children.unshift(v);},
   set textContent(v){this.text=v;this.children=[];},get textContent(){return this.text;},
   set innerHTML(v){this.children=[element(),element()];},
   get firstChild(){return this.children[0];},get lastChild(){return this.children[this.children.length-1];}};
  return el;
 }
 const $=id=>id==='pairImage'?null:nodes[id]||(nodes[id]=element());
 function mock(){
  this.open=(method,url)=>{assert.equal(method,'POST');assert.equal(url,'http://127.0.0.1:51908/family');};
  this.setRequestHeader=(k,v)=>{if(k==='X-Alpine')assert.equal(v,'fixture');};
  this.send=data=>{
   const action=JSON.parse(data).Action;
   actions.push(action);
   let response={};
   switch(action){
    case 'photoCurrent':response.Photo=saved;break;
    case 'photoBegin':response={QR:'AA==',Seconds:120};break;
    case 'photoPoll':response=expire?{Message:'Code expired'}:{Photo:pending,Seconds:118};break;
    case 'photoCancel':pending='';break;
    case 'photoApply':assert(pending);saved=pending;pending='';break;
    case 'photoDelete':saved='';break;
    default:throw Error(action);
   }
   this.status=200;this.responseText=JSON.stringify(response);this.onload();
  };
 }
 const listen=(name,fn)=>{listeners[name]=fn;};
 const ctx={window:{addEventListener:listen,alpineKey:'fixture',alpineKeysReady:true},
  document:{createElement:element,getElementById:$,body:element(),addEventListener:listen},
  setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout(fn){timers.delete(fn);},clearInterval(){},
  localStorage:{getItem(){return scene;},setItem(k,v){assert.equal(k,'alpine.scene');scene=v;}},XMLHttpRequest:mock};
 vm.runInNewContext(fs.readFileSync('app/family.js','utf8'),ctx);
 const press=(...keys)=>keys.forEach(k=>assert(ctx.window.alpineMenuKey(k,false)));
 const open=()=>{ctx.window.alpineSettings();press(40,13);assert.equal($('ph').text,'Wallpaper');};
 const tick=()=>{assert.equal(timers.size,1);const f=timers.keys().next().value;timers.delete(f);f();};
 return {open,press,tick,$,listeners,timers};
}
let p=page();p.open();p.press(13);assert.equal(p.$('detail').className,'qr');
p.press(461);assert.equal(p.timers.size,0);assert.equal(scene,'coast');assert.equal(saved,'');
p.press(13);pending='AA==';p.tick();assert.equal(p.$('ph').text,'Wallpaper preview');
assert.equal(saved,'');p.press(461);assert.equal(pending,'');assert.equal(scene,'coast');
p.press(13);pending='AQ==';p.tick();p.tick();assert.equal(saved,'');assert.equal(pending,'');
p.open();p.press(13);pending='Ag==';p.tick();p.press(13);
assert.equal(scene,'photo');assert.equal(saved,'Ag==');assert.equal(p.timers.size,0);
assert(p.$('wall').style.backgroundImage.includes('Ag=='));
p=page();p.tick();assert(p.$('wall').style.backgroundImage.includes('Ag=='));
p.open();p.press(40,40,13);assert.equal(scene,'coast');assert.equal(saved,'Ag==');
p.open();p.press(40,40,40,13);assert.equal(scene,'photo');
p.open();p.press(40,40,40,40,13,13);assert.equal(saved,'Ag==');
p.press(40,40,40,40,13,40,13);assert.equal(scene,'alpine');assert.equal(saved,'');
p.press(13);p.listeners.pagehide();assert.equal(p.timers.size,0);assert.equal(actions.at(-1),'photoCancel');
p.open();p.press(13);expire=true;p.tick();assert.equal(p.$('detail').lastChild.text,'Code expired');
assert.equal(actions.filter(a=>a==='photoApply').length,1);
console.log('Wallpaper selection, preview, approval, expiry, restoration, removal and cancellation passed');
