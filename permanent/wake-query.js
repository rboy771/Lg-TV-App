// One bounded discovery request on Active. Never restart a live session.
'use strict';
var launch=require('./lib/children').launch,execFile=require('child_process').execFile,busy=false;
exports.refresh=function(cb){
 if(busy)return;
 busy=true;
 launch(function(){
  execFile(__dirname+'/wake-discovery',[],{timeout:2500},function(e){
   busy=false;if(cb)cb(!e);
  });
 });
};
