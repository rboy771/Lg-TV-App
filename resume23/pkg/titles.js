// No network lookups. Only recognised fields leave the parser.
'use strict';
exports.supported=function(id){return id==='netflix'||id==='amazon'||id==='com.disney.disneyplus-prod';};
function seconds(s){
 var v=s.split(':').map(Number);
 if(v[v.length-1]>59||v.length===3&&v[1]>59)return -1;
 return v.reduce(function(a,b){return 60*a+b;},0);
}
exports.parse=function(app,raw){
 if(!exports.supported(app))return null;
 var times=[],head=[],season=0,episode=0,unsafe=false;
 raw.split('\n').forEach(function(line){
  var p=line.split('\t');if(p.length!==5)return;
  var y=+p[0],h=+p[1],x=+p[2],conf=+p[3],s=p[4].trim();
  if(/sign ?in|log ?in|password|email|profile|pin code|verification|payment|@|https?:|www\./i.test(s))unsafe=true;
  if(conf<55)return;
  var m,re=/(-?)\b(\d{1,2}:\d{2}(?::\d{2})?)\b/g;
  while((m=re.exec(s))){
   var sec=seconds(m[2]);
   if(sec>=0&&y>=620)times.push({x:x+m.index,y:y,n:sec,remaining:m[1]==='-'});
  }
  var match=/\bS(?:eason)?\s*(\d{1,2})[\s.:,|-]*E(?:[po]isode|p\.?)?\s*(\d{1,3})\b/i.exec(s);
  if(match){season=+match[1];episode=+match[2];s=s.slice(0,match.index).replace(/[\s.:-]+$/,'');}
  if(h<24||conf<70||x>1250||s.length<2||s.length>80||!/[a-zA-Z]{2}/.test(s))return;
  if(/\d:\d|\b(paused?|playing|back|watch next|more like|audio|subtitles?|language|skip|replay|trailer|resume|next episode|episodes?|season|play from|prime video|netflix|disney|controls|settings|remaining|minutes?|x-ray|scenes|cast|characters|details|explore|rate this|add to|advertisement)\b/i.test(s))return;
  if(!/^[A-Za-z0-9\u00c0-\u017f .,!?:()'\u2019&+\-]+$/.test(s))return;
  head.push({s:s,h:h,rank:h*3+conf});
 });
 if(unsafe||!head.length)return null;
 head.sort(function(a,b){return b.rank-a.rank;});
 var title=head[0].s,position=null,total=null;
 times.sort(function(a,b){return a.x-b.x;});
 if(times.length===2&&Math.abs(times[0].y-times[1].y)<36&&!times[0].remaining){
  var left=times[0].n,end=times[1].n+(times[1].remaining?left:0);
  if(end>left&&end>=60&&end<=43200){position=left;total=end;}
 }
 if(total===null&&!(season&&episode))return null;
 return {app:app,title:title,season:season,episode:episode,position:position,total:total};
};
exports.merge=function(list,item){
 return [item].concat(list.filter(function(v){
  return v.app!==item.app||v.title.toLowerCase()!==item.title.toLowerCase()||v.season!==item.season||v.episode!==item.episode;
 })).slice(0,6);
};
exports.player=function(a){
 if(!a||!a.returnValue||!exports.supported(a.appId)||!Array.isArray(a.acbs))return null;
 var rows=a.acbs.filter(function(p){return p&&p.pipelineId&&p.isFullScreen===true&&p.playerType!=='external input'&&/^(playing|paused)$/.test(p.playStateNow);});
 return rows.length===1?{app:a.appId,id:rows[0].pipelineId,state:rows[0].playStateNow}:null;
};
exports.paused=function(prev,next){
 return !!(prev&&next&&prev.app===next.app&&prev.id===next.id&&prev.state==='playing'&&next.state==='paused');
};
