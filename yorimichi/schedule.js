(function (root) {
  'use strict';
  const DAY = 86400000;
  // Calendar arithmetic uses UTC day numbers; today's date remains device-local.
  const iso = (date = new Date()) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  function number(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return NaN;
    const n = Date.parse(value+'T00:00:00Z');
    return Number.isFinite(n) && new Date(n).toISOString().slice(0,10) === value ? n / DAY : NaN;
  }
  const add = (date, days) => new Date((number(date)+days)*DAY).toISOString().slice(0,10);
  const inclusive = (start, end) => number(end)-number(start)+1;
  const calendar = s => s && ['weekly','monthly'].includes(s.mode);
  const monthEnd = date => {const d=new Date(number(date)*DAY);return new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).toISOString().slice(0,10);};
  function boundary(date,s){
    if(s.mode==='weekly'){const weekday=new Date(number(date)*DAY).getUTCDay();return add(date,((s.resetWeekday-weekday+7)%7)||7);}
    const d=new Date(number(date)*DAY);
    for(let offset=0;offset<3;offset++){
      const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+offset+1,0));
      const day=s.resetDay==='last'?last.getUTCDate():Math.min(s.resetDay,last.getUTCDate());
      const candidate=new Date(Date.UTC(last.getUTCFullYear(),last.getUTCMonth(),day)).toISOString().slice(0,10);
      if(number(candidate)>number(date))return candidate;
    }
  }
  function due(s,date){
    if(!s)return true;
    if(number(date)<number(s.start)||number(date)>number(s.end))return false;
    return true;
  }
  function count(s,start,end){let result=0;for(let d=start;number(d)<=number(end);d=add(d,1))if(due(s,d))result++;return result;}
  function label(s){return s.mode==='weekly'?`毎週${'日月火水木金土'[s.resetWeekday]}曜に新しいスタート`:`毎月${s.resetDay==='last'?'月末':s.resetDay+'日'}に新しいスタート`;}
  function nextDue(s,today=iso()){
    for(let i=0;i<370;i++){const date=add(today,i);const temp={...s,start:date,end:date};if(due(temp,date))return date;}return null;
  }
  function plan(mode, end, length, today = iso(), options = {}) {
    if(['weekly','monthly'].includes(mode)){
      const resetWeekday=Number(options.resetWeekday??1),resetDay=options.resetDay==='last'?'last':Number(options.resetDay??1);
      if(mode==='weekly'&&(!Number.isInteger(resetWeekday)||resetWeekday<0||resetWeekday>6))throw new Error('開始する曜日を選んでください。');
      if(mode==='monthly'&&resetDay!=='last'&&(!Number.isInteger(resetDay)||resetDay<1||resetDay>31))throw new Error('開始する日付を選んでください。');
      const s={mode,start:today,resetWeekday,resetDay,cycle:1,history:[],ruleVersion:2};
      s.end=add(boundary(today,s),-1);
      s.target=count(s,s.start,s.end);return s;
    }
    if(mode === 'deadline') {
      const target = inclusive(today,end);
      if(!Number.isInteger(target)||target<1) throw new Error('終了日は今日以降の日付を選んでください。');
      return {mode,start:today,end,target,periodDays:null,cycle:1,history:[]};
    }
    if(mode === 'repeat') {
      const target = Number(length);
      if(!Number.isInteger(target)||target<1||target>3650) throw new Error('くり返す期間は1〜3650日の整数で入力してください。');
      return {mode,start:today,end:add(today,target-1),target,periodDays:target,cycle:1,history:[]};
    }
    return null;
  }
  function roll(h, today = iso()) {
    const s=h.schedule;
    if(calendar(s)){
      let changed=false;
      if(s.ruleVersion!==2){
        s.resetWeekday=s.weekdays?.[0]??1;s.resetDay=s.monthEnd?'last':(s.monthDays?.[0]??1);
        s.ruleVersion=2;s.end=add(boundary(s.start,s),-1);s.target=inclusive(s.start,s.end);h.target=s.target;changed=true;
      }
      while(number(today)>number(s.end)){
        s.history.push({cycle:s.cycle,start:s.start,end:s.end,progress:h.progress,target:h.target});
        s.start=add(s.end,1);s.end=add(boundary(s.start,s),-1);s.cycle++;
        s.target=count(s,s.start,s.end);h.target=s.target;h.progress=0;h.last=null;changed=true;
      }
      return changed;
    }
    if(!s||s.mode!=='repeat'||number(today)<=number(s.end)) return false;
    // The next window follows calendar days, even if stamps were missed.
    const periods=Math.floor((number(today)-number(s.start))/s.periodDays);
    if(periods<1)return false;
    s.history.push({cycle:s.cycle,start:s.start,end:s.end,progress:h.progress,target:h.target});
    if(periods>1)s.history.push({fromCycle:s.cycle+1,toCycle:s.cycle+periods-1,emptyPeriods:periods-1,progress:0,target:h.target});
    s.start=add(s.start,periods*s.periodDays);s.end=add(s.start,s.periodDays-1);s.cycle+=periods;
    h.progress=0;h.target=s.periodDays;h.last=null;
    return true;
  }
  function status(h, today = iso()) {
    const s=h.schedule;if(!s)return null;
    const closed=number(today)>number(s.end);
    const left=closed?0:Math.max(0,inclusive(today,s.end));
    const remaining=Math.max(0,h.target-h.progress);
    const [y,m,d]=today.split('-').map(Number);
    const opportunities=Math.max(0,(calendar(s)&&!closed?count(s,today,s.end):left)-(h.last===`${y}-${m}-${d}`&&due(s,today)?1:0));
    return {closed,left,remaining,opportunities,due:due(s,today)};
  }
  const api={iso,number,add,inclusive,plan,roll,status,calendar,due,label,nextDue};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.HabitSchedule=api;
})(globalThis);
