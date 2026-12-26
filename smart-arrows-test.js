// Test only an in-memory virtual input device. No OS events.
const assert=require('assert'),fs=require('fs'),vm=require('vm');
function trial(options={}){
 const raw=[],st={isCharacterDevice:()=>true,uid:0,rdev:3398};
 let count=0,closed=0;
 const virtual={
  readdirSync:()=>['event1','event6','mouse0'],
  realpathSync:v=>'/sys/devices/virtual/input/input6/'+v.split('/').pop(),
  existsSync:k=>k===options.opt,
  readFileSync:k=>k.endsWith('/dev')?'13:70':k.endsWith('bustype')?'0006':k.includes('event6')&&!options.wrong?'Smart Remote RCU Input':'LGE RCU',
  lstatSync:()=>st,openSync:(k,m)=>{assert.equal(k,'/dev/input/event6');assert.equal(m,32769);return 31;},
  fstatSync:()=>options.race?{...st,rdev:3399}:st,
  writeSync:(fd,b,p,n)=>{assert.equal(fd,31);raw.push(Buffer.from(b.slice(p,p+n)));return options.partial&&n>32?32:n;},
  closeSync:()=>{closed++;}
 };
 const ctx={Buffer,process:{arch:options.arch||'arm',hrtime:()=>[0,123456]},exports:{},
  require:k=>({fs:virtual,constants:{O_NOFOLLOW:32768,O_WRONLY:1},os:{endianness:()=>'LE'}})[k]};
 vm.runInNewContext(fs.readFileSync('permanent/smart-arrows.js','utf8'),ctx);
 return {api:ctx.exports,raw,closed:()=>closed};
}
const normal=trial();assert(normal.api.supported());
for(let [dir,code] of Object.entries({up:103,down:108,left:105,right:106})){
 assert(normal.api.send(dir));const x=normal.raw.pop(),want=Buffer.alloc(64);
 want[8]=want[40]=1;want[10]=want[42]=code;want[12]=1;assert.deepStrictEqual(x,want);
}
assert.equal(normal.closed(),4);assert.equal(normal.api.status().count,4);
for(const cmd of ['ok','back','enter','home','__proto__','right\n','power'])assert(!normal.api.send(cmd));
for(const opts of [{race:true},{arch:'x64'},{wrong:true},{opt:'normal-app-keys'},{opt:'no-smart-arrows'}]){
 const x=trial(opts);assert(!x.api.send('right'));assert.equal(x.raw.length,0);
}
let x=trial({partial:true});assert(x.api.send('up'));assert.equal(x.raw.length,2);
assert(x.raw[0].slice(32).equals(x.raw[1]));assert(!x.api.send('up'));assert.equal(x.closed(),1);
console.log('Only four directions, full press and release, opt-outs, wrong devices, short writes and no retries passed');
