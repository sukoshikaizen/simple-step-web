(function(root){
 'use strict';
 const localDay=(date=new Date())=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
 function ensure(state){if(!state.game)state.game={ledger:[],boostUntil:0,boostClaimDay:null};return state.game;}
 function award(state,habit,today=localDay(),now=Date.now()){
  const g=ensure(state),key=habit.id+':'+today;let entry=g.ledger.find(e=>e.key===key);
  if(entry?.active)return 0;
  if(!entry){entry={key,habitId:habit.id,date:today,xp:now<g.boostUntil?20:10};g.ledger.push(entry);}
  entry.active=true;return entry.xp;
 }
 function undo(state,habit,today=localDay()){const e=ensure(state).ledger.find(e=>e.key===habit.id+':'+today);if(e)e.active=false;}
 function boost(state,today=localDay(),now=Date.now()){const g=ensure(state);if(g.boostClaimDay===today||g.boostUntil>now)return false;g.boostClaimDay=today;g.boostUntil=now+15*60*1000;return true;}
 function summary(state,today=localDay()){
  const d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));const week=d.toISOString().slice(0,10);
  const entries=ensure(state).ledger.filter(e=>e.active),total=entries.reduce((a,e)=>a+e.xp,0);
  const weekly=entries.filter(e=>e.date>=week&&e.date<=today&&state.habits.some(h=>h.id===e.habitId&&h.shared)).reduce((a,e)=>a+e.xp,0);
  return {total,weekly,week,level:1+Math.floor(total/100),levelProgress:total%100};
 }
 const api={ensure,award,undo,boost,summary,localDay};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HabitGame=api;
})(globalThis);
