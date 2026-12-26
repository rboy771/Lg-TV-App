'use strict';
var http=require('http'),fs=require('fs');
var q=http.request({hostname:'127.0.0.1',port:51908,method:'POST',path:'/family',headers:{'Content-Type':'application/json',Origin:'null','X-Alpine':fs.readFileSync('family/access','utf8')}},function(r){var b='';r.on('data',function(c){b+=c});r.on('end',function(){console.log('Status response',r.statusCode);if(r.statusCode===200){var s=JSON.parse(b);console.log('accessories',s.Devices.length,'primary paired',s.Devices[0].Paired,'primary online',s.Devices[0].Online,'code shown',!!s.Code)}})});
q.on('error',function(){console.log('Management offline')});
q.end('{"Action":"status"}');
