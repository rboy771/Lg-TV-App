// Four directions only, on the stock LG virtual remote of this ARM TV.
// Never read events, grab a device, listen on a port or use a physical remote.
'use strict';
var fs=require('fs'),flags=require('constants'),os=require('os');
var codes={up:103,down:108,left:105,right:106},frames={},path='',off=false;
var samples=0,total=0,peak=0;
function frame(dir){
 if(frames[dir])return frames[dir];
 // 32-bit Linux input_event. Send press, sync, release, sync together,
 // so a stalled Javascript timer cannot leave a direction held.
 var bytes=Buffer.alloc?Buffer.alloc(64):new Buffer(64);
 bytes.fill(0);
 bytes.writeUInt16LE(1,8);bytes.writeUInt16LE(codes[dir],10);bytes.writeInt32LE(1,12);
 bytes.writeUInt16LE(1,40);bytes.writeUInt16LE(codes[dir],42);
 return frames[dir]=bytes;
}
function virtual(){
 if(process.arch!=='arm'||os.endianness()!=='LE'||!flags.O_NOFOLLOW)return '';
 var root='/sys/class/input/';
 var hits=fs.readdirSync(root).filter(function(event){
  if(!/^event[0-9]{1,2}$/.test(event))return false;
  try{
   var base=root+event;
   return /^\/sys\/devices\/virtual\/input\/input[0-9]+\/event[0-9]+$/.test(fs.realpathSync(base))&&
    fs.readFileSync(base+'/device/name','utf8').trim()==='Smart Remote RCU Input'&&
    fs.readFileSync(base+'/device/id/bustype','utf8').trim()==='0006';
  }catch(e){return false;}
 });
 return hits.length===1?hits[0]:'';
}
function allowed(){return !fs.existsSync('no-smart-arrows')&&!fs.existsSync('normal-app-keys');}
exports.send=function(dir){
 if(off||!Object.prototype.hasOwnProperty.call(codes,dir)||!allowed())return false;
 var start=process.hrtime(),fd=-1,attempted=false,bytes;
 try{
  if(!path)path=virtual();
  if(!path)return false;
  var base='/sys/class/input/'+path,dev='/dev/input/'+path;
  var num=fs.readFileSync(base+'/dev','utf8').trim().split(':');
  if(num[0]!=='13'||+num[1]<64||+num[1]>127||
    fs.readFileSync(base+'/device/name','utf8').trim()!=='Smart Remote RCU Input')return false;
  var st=fs.lstatSync(dev),rd=13*256+Number(num[1]);
  if(!st.isCharacterDevice()||st.uid!==0||st.rdev!==rd)return false;
  fd=fs.openSync(dev,flags.O_WRONLY|flags.O_NOFOLLOW);
  var opened=fs.fstatSync(fd);
  if(!opened.isCharacterDevice()||opened.rdev!==rd||opened.uid!==0)return false;
  bytes=frame(dir);attempted=true;
  if(fs.writeSync(fd,bytes,0,64,null)!==64)throw Error('short remote write');
  var diff=process.hrtime(start),ms=diff[0]*1000+diff[1]/1e6;
  samples++;total+=ms;peak=Math.max(peak,ms);
  return true;
 }catch(e){
  off=true;
  // If delivery is uncertain, release only. Never repeat a press.
  if(attempted)try{fs.writeSync(fd,bytes,32,32,null);}catch(ignore){}
  return attempted;
 }finally{if(fd>=0)try{fs.closeSync(fd);}catch(ignore2){}}
};
exports.status=function(){return {mode:off||!allowed()?'off':samples?'smart':'ready',
 count:samples,meanMs:samples?Math.round(total*10/samples)/10:null,maxMs:samples?Math.round(peak*10)/10:null};};
exports.supported=function(){try{return !!virtual();}catch(e){return false;}};
