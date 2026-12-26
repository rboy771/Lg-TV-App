// Local app discovery and recent-shortcuts store (Node 0.12 ES5 compatible).
'use strict';
var fs=require('fs');
var recentFile='recent.json',maxRecent=8;
var hidden={
 'com.roomremote.alpine':true,
 'com.roomremote.channel':true,
 'com.roomremote.hud':true
};
function loadRecent(){
 try{
  var arr=JSON.parse(fs.readFileSync(recentFile,'utf8'));
  if(!Array.isArray(arr))return [];
  var out=[];
  for(var i=0;i<arr.length&&out.length<maxRecent;i++){
   var id=arr[i];
   if(typeof id==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(id)&&out.indexOf(id)<0){
    out.push(id);
   }
  }
  return out;
 }catch(e){return [];}
}
function saveRecent(list){
 try{
  fs.writeFileSync(recentFile,JSON.stringify(list)+'\n',{mode:384});
  return true;
 }catch(e){return false;}
}
exports.add=function(id){
 if(typeof id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(id)||hidden[id])return;
 var cur=loadRecent(),next=[id];
 for(var i=0;i<cur.length&&next.length<maxRecent;i++){
  if(cur[i]!==id)next.push(cur[i]);
 }
 saveRecent(next);
};
exports.clear=function(){
 return saveRecent([]);
};
exports.snapshot=function(apps){
 var list=[];
 if(Array.isArray(apps)){
  for(var i=0;i<apps.length;i++){
   var a=apps[i];
   if(!a||typeof a.id!=='string'||hidden[a.id])continue;
   if(a.visible===false&&a.systemApp===true)continue;
   var title=typeof a.title==='string'&&a.title.trim()?a.title.trim():a.id;
   list.push([a.id,title]);
  }
 }
 return {apps:list,recent:loadRecent()};
};
exports.tuned=function(req,res){
 res.writeHead(404);
 res.end();
};
