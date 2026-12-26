'use strict';
var t=require('./pkg/titles'),assert=require('assert'),list=[],ids=['amazon','netflix','com.disney.disneyplus-prod'];
function read(app,lines){
 return t.parse(app,lines.map(function(txt,i){return [i<2?120+i*80:930,i?28:45,i===3?1600:100,87,txt].join('\t');}).join('\n'));
}
ids.forEach(function(id){
 var v=read(id,['Alpine Valley','Season 2 Eoisode 5','12:34','48:00']);
 assert(v&&v.season===2&&v.episode===5&&v.position===754&&v.total===2880);
 assert.equal(read(id,['Alpine Valley S2:E7']).episode,7);
 assert.equal(read(id,['Alpine Valley','','0:31:10','-0:30:00']).total,3670);
 assert.equal(read(id,['Alpine Valley','Pause','0:33:45 / 1:35:00']).position,2025);
 assert(!read(id,['Alpine Valley','Login','12:00','56:00']));
 assert(!read(id,['Alpine Valley','','52:00','25:00']));
 assert(!read(id,['Alpine Valley']));
 var v1={app:id,state:'playing',id:1},v2={app:id,state:'paused',id:1};
 assert(t.paused(v1,v2));assert(!t.paused(null,v2));assert(!t.paused(v2,v2));assert(!t.paused(v2,v1));
 v1.id=2;assert(!t.paused(v1,v2));
 for(var i=0;i<4;i++){v.episode=i+1;list=t.merge(list,JSON.parse(JSON.stringify(v)));}
});
assert.equal(list.length,6);assert.equal(t.merge(list.slice(0,3),list[0]).length,3);
assert(!t.player({appId:'unknown',returnValue:true,acbs:[]}));
assert(!read('other',['Alpine Valley','Season 2 Episode 5']));
console.log('All services, pause gate, progress, bad inputs, history and deduplication passed');
