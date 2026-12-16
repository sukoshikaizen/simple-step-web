(function(root){
 'use strict';
 function reconcile(state,today,S){
  let changed=false;const yesterday=S.add(today,-1);
  for(const h of state.habits){if(!h.freezeCheckedThrough){h.freezeCheckedThrough=yesterday;changed=true;}}
  let first=state.habits.reduce((v,h)=>h.freezeCheckedThrough<v?h.freezeCheckedThrough:v,yesterday);
  for(let date=S.add(first,1);S.number(date)<S.number(today);date=S.add(date,1)){
   for(const h of state.habits){
    if(S.number(h.freezeCheckedThrough)>=S.number(date))continue;
    S.roll(h,date);
    const legacyLast=h.last?.split('-').map((n,i)=>i?String(n).padStart(2,'0'):n).join('-');
    const done=legacyLast===date||state.game?.ledger?.some(e=>e.active&&e.habitId===h.id&&e.date===date);
    if(!done&&h.streak>0&&h.progress<h.target&&S.due(h.schedule,date)){
     if(state.freezes>0){state.freezes--;h.freezeDate=date;h.freezeHistory??=[];h.freezeHistory.push(date);
      state.notifications.unshift({text:`❄ 「${h.name}」の${date}のお休みにフリーズを自動適用しました。`,time:'自動フリーズ',fresh:true});
     }else{h.streak=0;}
    }
    h.freezeCheckedThrough=date;changed=true;
   }
  }
  return changed;
 }
 const api={reconcile};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HabitFreeze=api;
})(globalThis);
