'use strict';
var http = require('http'),assert = require('assert');
var remote = require('./remote');
assert(remote.allowed('rcu','down'));
assert(remote.allowed('media','playPause'));
assert(!remote.allowed('rcu','power'));
assert(!remote.allowed('volumeStep',10));
assert(!remote.allowed('mute','false'));
var tests=[['GET','/api/stats',200],['GET','/',404],['POST','/api/control',403,{action:'invalid-test',value:null}]];
function next() {
  var t=tests.shift();
  if(!t) {console.log('Restricted endpoint checks passed');return;}
  var body=t[3]?JSON.stringify(t[3]):'';
  var req=http.request({socketPath:__dirname+'/remote.sock',path:t[1],method:t[0],agent:false,
    headers:{'Content-Length':Buffer.byteLength(body),'Content-Type':'application/json'}},function(res){
    var raw='';
    res.on('data',function(chunk){raw+=chunk;});
    res.on('end',function(){
      assert.strictEqual(res.statusCode,t[2]);
      var result=JSON.parse(raw);
      if(t[2]===200){
        assert(result.uptime>0 && result.mem.total>0);
        console.log('Glasshouse',result.version,'status OK, mute state available:',typeof result.muted==='boolean');
      }else assert.strictEqual(result.ok,false);
      next();
    });
  });
  req.end(body);
}
next();
