(() => {
  'use strict';
  const KEY = 'yorimichi-prototype-v1';
  const S = HabitSchedule;
  const G = HabitGame;
  const prettyDate = value => value.replace(/-/g, '/');
  function refreshPeriods(){let changed=false;state.habits.forEach(h=>{if(S.roll(h))changed=true;});if(changed)save();}
  function periodMarkup(h){
    const x=S.status(h);if(!x)return '';const s=h.schedule;
    if(S.calendar(s)){const next=S.add(s.end,1);return `<div class="period-meta"><strong>${S.label(s)} · ${s.cycle}周目</strong><span>${prettyDate(s.start)} 〜 ${prettyDate(s.end)}</span><span>この期間は${h.target}回・残り${x.remaining}スタンプ</span><small>毎日1スタンプ · 次のスタート：${prettyDate(next)}</small></div>`;}
    return `<div class="period-meta"><strong>${s.mode==='repeat'?`${s.periodDays}日ごと・${s.cycle}周目`:'終了日を決めた道'}</strong><span>${prettyDate(s.start)} 〜 ${prettyDate(s.end)}</span><span>${x.closed?'この期間は終了しました':`あと${x.left}日・残り${x.remaining}スタンプ`}${!x.closed&&x.remaining>x.opportunities?' · 休んだ分も、一歩ずつ':''}</span>${s.mode==='repeat'?`<small>次の期間は ${prettyDate(S.add(s.end,1))} から</small>`:''}</div>`;
  }
  const day = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`; };
  const yesterday = () => { const d = new Date(); d.setDate(d.getDate()-1); return `${d.getFullYear()}-${d.getMonth()+1}-${d.getDate()}`; };
  const initial = () => ({ habits: [
    {id:'reading',name:'本を10分読む',goal:'20回の読書で、新しい世界へ',target:20,progress:7,streak:7,theme:'forest',shared:true,last:null,freezeDate:null},
    {id:'walk',name:'朝のさんぽ',goal:'30回歩いて、軽やかな毎日に',target:30,progress:12,streak:12,theme:'sea',shared:true,last:null,freezeDate:null},
    {id:'english',name:'英語を15分勉強する',goal:'25回の練習を積み重ねる',target:25,progress:4,streak:4,theme:'flower',shared:false,last:null,freezeDate:null}
  ],freezes:2,posts:[
    {id:'p1',user:'はる',avatar:'🐻',habit:'朝のストレッチ',text:'今日はちょっと眠かったけど、5分だけできた！小さくても一歩。',progress:14,target:20,likes:3,liked:false,cheered:false,comments:[{user:'なつ',text:'5分でも続けてるのすごい🌱'}]},
    {id:'p2',user:'なつ',avatar:'🐰',habit:'本を10分読む',text:'気になっていた小説、やっと半分まで。明日も楽しみ。',progress:8,target:30,likes:2,liked:false,cheered:false,comments:[]}
  ],notifications:[{text:'はるさんが「本を10分読む」を応援しています。今日もあなたのペースで 🌱',time:'10分前',fresh:true},{text:'なつさんが「朝のさんぽ」にいいねしました ♡',time:'1時間前',fresh:true}] });
  let state; try { state=JSON.parse(localStorage.getItem(KEY)); if(!state?.habits||!state.posts||!state.notifications) state=initial(); } catch { state=initial(); }
  G.ensure(state);
  let view='home',filter='all',toastTimer; const $=s=>document.querySelector(s);
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const themeIcon=t=>({forest:'📖',sea:'👟',flower:'✏️'}[t]||'🌱');
  function save(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch{toast('保存容量が不足しています。この画面内でのみ続けられます。');}}
  function toast(msg){$('#toast').textContent=msg;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3600);}
  function notice(text){state.notifications.unshift({text,time:'たった今',fresh:true});save();}
  function navigate(next){view=next;if(next==='notifications'){state.notifications.forEach(n=>n.fresh=false);save();}render();window.scrollTo({top:0,behavior:'smooth'});}
  const points=[[12,78],[29,78],[46,78],[63,78],[79,68],[79,47],[62,41],[45,41],[28,32],[29,13],[48,13],[68,13]];
  function journey(h){const current=Math.min(10,Math.floor(h.progress/Math.max(1,h.target)*11));return `<div class="journey ${h.theme}" role="img" aria-label="${esc(h.name)}：${h.target}回中${h.progress}回達成"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M12 78 L63 78 Q79 78 79 62 L79 55 Q79 41 64 41 L42 41 Q28 41 28 29 Q28 13 40 13 L68 13" fill="none" stroke="#dce6d5" stroke-width="2" stroke-dasharray="2 2"/></svg><span class="map-decor" style="left:7%;top:7%">${h.theme==='sea'?'🐚':h.theme==='flower'?'🌷':'🌲'}</span><span class="map-decor" style="right:5%;top:12%">${h.theme==='sea'?'⛵':h.theme==='flower'?'🌼':'🌳'}</span>${points.map(([x,y],i)=>`<span class="node ${i<current?'past':''} ${i===current&&h.progress<h.target?'current':''} ${i===11?'goal':''}" style="left:${x}%;top:${y}%">${i===11?'⚑':i===current?'☺':i<current?'✓':'·'}</span>`).join('')}<span class="map-note">${h.target===0?'次の期間から、スタート':h.progress>=h.target?'ゴール、おめでとう！':`ゴールまで、あと${h.target-h.progress}回`}</span></div>`;}
  function card(h){const done=h.last===day(),finished=h.progress>=h.target,closed=S.status(h)?.closed,notDue=S.status(h)?.due===false;return `<article class="habit-card"><div class="card-head"><span class="habit-icon">${themeIcon(h.theme)}</span><div class="card-title"><h3>${esc(h.name)}</h3><p>${esc(h.goal)}</p></div><button class="share" data-share="${h.id}" aria-label="${esc(h.name)}の共有設定を切り替える">${h.shared?'♧ 友達に共有':'🔒 自分だけ'}</button></div><div class="streak"><span>🔥 ${h.streak}日つづいています</span><span class="progress">${h.progress} / ${h.target} マス</span></div>${periodMarkup(h)}${journey(h)}<div class="card-action"><button class="checkin ${done||finished||closed||notDue?'done':''}" data-check="${h.id}" ${done||finished||closed||notDue?'disabled':''}>${closed?'この期間は終了しました':notDue?'今日はお休みの日':finished?'⚑ ゴールに到着！':done?'✓ 今日の一歩、できました':'＋ 今日の一歩を記録する'}</button></div><div class="card-bottom"><span>${h.freezeDate===yesterday()?'❄ 昨日の記録をフリーズで保護':h.shared?'♧ 友達が応援できる道':'🔒 あなただけの道'}</span><button data-detail="${h.id}">道の詳細 ···</button></div></article>`;}
  function home(){const today=state.habits.filter(h=>h.last===day()).length;const list=state.habits.filter(h=>filter==='all'||(filter==='shared'?h.shared:!h.shared));return `<section class="intro"><div><p class="eyebrow">YOUR LITTLE JOURNEYS</p><h1>わたしの道</h1><p class="subtitle">昨日の自分より、ほんの少し先へ。</p></div><span class="date">${new Date().toLocaleDateString('ja-JP',{month:'long',day:'numeric',weekday:'long'})}</span></section>${gamePanel()}<section class="hero"><div class="hero-text"><p class="eyebrow">ONE SMALL STEP, EVERY DAY</p><h2>${today===state.habits.length&&today?'今日の一歩、ぜんぶできた！':'今日も、ひとマス進もう。'}</h2><p>大きな変化は、小さな「できた」から。<br>あなたのゴールまで、一歩ずつ。</p></div><div class="hero-scene" aria-hidden="true"><div class="sun"></div><div class="hill"></div><div class="hill two"></div><span class="sparkle">✧</span><span class="tree">🌳</span><span class="walker">🐢</span></div></section><div class="stats"><div class="stat"><span class="stat-icon">🌱</span><div><small>今日のできた</small><strong>${today}<em>/ ${state.habits.length} 個</em></strong></div></div><div class="stat"><span class="stat-icon">🔥</span><div><small>いちばん長い連続記録</small><strong>${Math.max(0,...state.habits.map(h=>h.streak))}<em>日</em></strong></div></div><div class="stat"><span class="stat-icon">👣</span><div><small>これまでの一歩</small><strong>${state.habits.reduce((a,h)=>a+h.progress+(h.schedule?.history||[]).reduce((sum,p)=>sum+p.progress,0),0)}<em>マス</em></strong></div></div></div><section><div class="section-heading"><h2>育てているハビット<small>${state.habits.length}つの道</small></h2><button class="primary" id="add-habit">＋ 新しいハビット</button></div><div class="tabs" role="group" aria-label="共有範囲で絞り込み">${[['all','すべて'],['shared','友達に共有'],['private','自分だけ']].map(([k,v])=>`<button data-filter="${k}" class="${filter===k?'active':''}" aria-pressed="${filter===k}">${v}</button>`).join('')}</div><div class="cards">${list.map(card).join('')}</div>${!list.length?'<div class="empty">この道は、まだありません。</div>':''}</section><section class="freeze-panel"><span class="crystal">❄️</span><div><h3>ひと休みしても、大丈夫。</h3><p>フリーズで連続記録を守れます。残り <strong>${state.freezes}個</strong><br>お試しでは、昨日1日のお休みに使えます。マスは進みません。</p></div><button id="try-freeze">フリーズを試す</button></section>`;}
  function friends(){return `<section class="intro"><div><p class="eyebrow">A LITTLE CHEER GOES A LONG WAY</p><h1>友達のひろば</h1><p class="subtitle">それぞれの道に、エールを送ろう。</p></div></section><p class="note">お試しの友達と投稿です。応援やコメントは実際の相手には送信されません。</p><div class="feed">${state.posts.map(p=>`<article class="feed-card"><div class="feed-heading"><span class="avatar">${p.avatar}</span><div><strong>${p.user}</strong><small>今日 · 友達に共有</small></div></div><h3>${p.habit}</h3><p>${p.text}</p><div class="feed-badge">🌱 ${p.progress} / ${p.target} マスまで進みました</div><div class="reactions"><button data-like="${p.id}" class="${p.liked?'selected':''}" aria-pressed="${p.liked}">${p.liked?'♥':'♡'} いいね ${p.likes}</button><button data-comment-focus="${p.id}">☏ コメント ${p.comments.length}</button><button data-cheer="${p.id}" ${p.cheered?'disabled':''}>${p.cheered?'✓ 応援済み':'⚑ 応援する'}</button></div><div class="comments">${p.comments.map(c=>`<div class="comment"><strong>${esc(c.user)}</strong>${esc(c.text)}</div>`).join('')}<form class="comment-form" data-post="${p.id}"><input aria-label="${p.user}さんへのコメント" name="comment" maxlength="300" placeholder="ひとこと応援しよう" required><button type="submit">送信</button></form></div></article>`).join('')}</div>`;}
  function notifications(){return `<section class="intro"><div><p class="eyebrow">LETTERS FROM YOUR FRIENDS</p><h1>お知らせ</h1><p class="subtitle">あなたの一歩を、応援している人がいます。</p></div></section><div class="freeze-panel" style="margin:0 0 22px"><span class="crystal">💌</span><div><h3>応援が届く体験を、お試し。</h3><p>ここではアプリ内の通知を再現します。<br>閉じた状態で届くプッシュ通知は、正式版で接続予定です。</p></div><button id="simulate">応援を受け取る</button></div>${state.notifications.map(n=>`<article class="notice-card ${n.fresh?'fresh':''}"><span class="avatar">🌱</span><div><p>${esc(n.text)}</p><small>${n.time} · デモ通知</small></div></article>`).join('')}`;}
  function render(){ refreshPeriods(); $('#content').innerHTML=view==='home'?home():view==='friends'?friends():view==='ranking'?ranking():notifications();document.querySelectorAll('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-current',b.dataset.view===view?'page':'false');});const count=state.notifications.filter(n=>n.fresh).length;$('#unread').textContent=count;$('#unread').hidden=!count;$('.icon-button i').hidden=!count; }
  function detail(id,freezing=false){const h=state.habits.find(h=>h.id===id);if(!h)return;$('#detail-content').innerHTML=`<div class="dialog-heading"><div><p class="eyebrow">YOUR JOURNEY</p><h2>${themeIcon(h.theme)} ${esc(h.name)}</h2></div><button class="close" aria-label="閉じる">×</button></div><p class="summary">${esc(h.goal)}</p>${periodMarkup(h)}${historyMarkup(h)}<div class="detail-row"><span>道の進み具合</span><strong>${h.progress} / ${h.target} マス</strong></div><div class="detail-row"><span>連続記録</span><strong>${h.streak}日</strong></div><div class="detail-row"><span>共有範囲</span><strong>${h.shared?'友達に共有':'自分だけ'}</strong></div><p class="note">${freezing?'昨日お休みした場面を試します。フリーズを1個使って連続記録を守ります。':'毎日の達成で1マス進みます。同じ日の記録は1回です。'}<br>フリーズは記録を守り、進捗のマスは増やしません。</p><div class="detail-actions">${h.last===day()?`<button class="secondary" data-undo="${h.id}">今日の達成を取り消す</button>`:''}<button class="primary" data-freeze="${h.id}" ${!state.freezes||h.freezeDate===yesterday()?'disabled':''}>${h.freezeDate===yesterday()?'昨日は保護済み':`❄ フリーズを使う（残り${state.freezes}）`}</button></div>`;if(!$('#detail-dialog').open)$('#detail-dialog').showModal();}
  document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
    if(b.dataset.view)return navigate(b.dataset.view);
    if(b.classList.contains('close'))return b.closest('dialog').close();
    if(b.id==='activate-boost'){if(G.boost(state)){save();render();toast('⚡ 15分間、獲得XPが2倍！');}return;}
    if(b.id==='preview-praise')return celebrate({name:'今日のチャレンジ'},0,true);
    if(b.id==='replay-praise')return playPraise();
    if(b.id==='notification-top')return navigate('notifications');
    if(b.id==='add-habit'){ $('#habit-form').reset();$('#end-date').min=S.iso();$('#end-date').value=S.add(S.iso(),29);updateSchedulePreview();return $('#habit-dialog').showModal(); }
    if(b.dataset.filter){filter=b.dataset.filter;return render();}
    if(b.dataset.check){refreshPeriods();const h=state.habits.find(h=>h.id===b.dataset.check);if(!h||h.last===day()||h.progress>=h.target||S.status(h)?.closed||S.status(h)?.due===false)return;h.progress++;h.streak++;h.last=day();const xp=G.award(state,h);save();render();celebrate(h,xp);return toast(h.progress===h.target?'🎉 ゴール！積み重ねた一歩に、おめでとう。':'🌱 ひとマス進みました。今日も、できた！');}
    if(b.dataset.share){const h=state.habits.find(h=>h.id===b.dataset.share);h.shared=!h.shared;save();render();return toast(h.shared?'友達に共有する道になりました':'このハビットは、あなただけに見えます');}
    if(b.dataset.detail)return detail(b.dataset.detail);
    if(b.id==='try-freeze'){const h=state.habits.find(h=>h.freezeDate!==yesterday());return h?detail(h.id,true):toast('昨日のお休みはすべて保護済みです');}
    if(b.dataset.freeze){const h=state.habits.find(h=>h.id===b.dataset.freeze);if(!state.freezes||h.freezeDate===yesterday())return;state.freezes--;h.freezeDate=yesterday();save();$('#detail-dialog').close();render();return toast('❄ 昨日のお休みをカバー。連続記録を守りました');}
    if(b.dataset.undo){const h=state.habits.find(h=>h.id===b.dataset.undo);if(h.last!==day())return;h.progress--;h.streak--;h.last=null;G.undo(state,h);save();$('#detail-dialog').close();render();return toast('今日の達成を取り消しました');}
    if(b.dataset.like){const p=state.posts.find(p=>p.id===b.dataset.like);p.liked=!p.liked;p.likes+=p.liked?1:-1;save();return render();}
    if(b.dataset.commentFocus)return document.querySelector(`[data-post="${b.dataset.commentFocus}"] input`).focus();
    if(b.dataset.cheer){const p=state.posts.find(p=>p.id===b.dataset.cheer);if(p.cheered)return;p.cheered=true;save();render();return toast(`⚑ ${p.user}さんに応援を送りました（デモ）`);}
    if(b.id==='simulate'){notice('はるさんから応援が届きました！「今日も一歩ずつ。応援してるよ！🌱」');render();return toast('💌 はるさんから応援が届きました（デモ）');}
    if(b.id==='reset'||b.dataset.resetDemo!==undefined){if(!confirm('テスト用の全状態をリセットします。追加ハビット・スタンプ・XP・ブースター・共有設定・いいね・コメント・応援・通知を最初のデモに戻しますか？'))return;if(stopPraise){stopPraise();stopPraise=null;}document.querySelectorAll('dialog[open]').forEach(d=>d.close());$('#habit-form').reset();state=initial();G.ensure(state);save();view='home';filter='all';render();toast('全デモ状態をリセットしました。もう一度試せます！');}
  });

  function boostText(){const g=G.ensure(state),remaining=g.boostUntil-Date.now();return remaining>0?'⚡ XP 2倍 · あと'+Math.ceil(remaining/60000)+'分':g.boostClaimDay===G.localDay()?'今日のブースターは使用済み':'⚡ 15分間 XPを2倍にする';}
  function gamePanel(){const x=G.summary(state),g=G.ensure(state);return `<section class="game-panel"><div class="level-badge">★<small>LV ${x.level}</small></div><div class="xp-summary"><strong>${x.total} XP <span>次のレベルまで ${100-x.levelProgress} XP</span></strong><div class="xp-track" role="progressbar" aria-label="次のレベルへの経験値" aria-valuenow="${x.levelProgress}" aria-valuemin="0" aria-valuemax="100"><i style="width:${x.levelProgress}%"></i></div></div><button id="activate-boost" class="boost-button" ${g.boostClaimDay===G.localDay()||g.boostUntil>Date.now()?'disabled':''}>${boostText()}</button><button class="rank-shortcut" data-view="ranking">🏆 今週 ${x.weekly} XP</button></section>`;}
  function ranking(){const x=G.summary(state);const rows=[{name:'はる',avatar:'🐻',xp:150},{name:'なつ',avatar:'🐰',xp:90},{name:'そら',avatar:'🐨',xp:40},{name:'あなた',avatar:'🐢',xp:x.weekly,self:true}].sort((a,b)=>b.xp-a.xp);return `<section class="intro"><div><p class="eyebrow">GROW TOGETHER</p><h1>週間ランキング</h1><p class="subtitle">競いながら、応援しながら。みんなで一歩ずつ。</p></div></section>${gamePanel()}<section class="league-banner"><span>🏆</span><div><h2>はじまりのリーフリーグ</h2><p>${prettyDate(x.week)} 〜 ${prettyDate(S.add(x.week,6))} · 月曜日にリセット</p></div></section><p class="note">友達の順位とXPは仮データです。あなたの順位は記録したXPで変わります。<br>ランキングに加算するのは、共有中のハビットのXPだけ。非公開の習慣は総XPにだけ加算します。</p><div class="leaderboard">${rows.map((r,i)=>`<div class="leader-row ${r.self?'is-you':''}"><span class="rank-number">${['🥇','🥈','🥉'][i]||i+1}</span><span class="avatar">${r.avatar}</span><strong>${r.name}${r.self?' <small>YOU</small>':''}</strong><b>${r.xp} <small>XP</small></b></div>`).join('')}</div><section class="game-rules"><h2>小さな一歩を、経験値に。</h2><p>1スタンプで10 XP。ブースター中は20 XP。100 XPごとにレベルアップ。<br>各ハビットは毎日1スタンプ。取り消した記録のXPは差し引かれます。</p><button class="secondary" id="preview-praise">🐢 達成後のミニ動画を試す</button><p class="note">プレビューではXPは増えません。ブースターは1日1回、無料で試せます。</p></section>`;}
  let stopPraise=null;
  function playPraise(){if(stopPraise)stopPraise();stopPraise=HabitCelebration.play($('#praise-canvas'),$('#praise-video'),()=>{});}
  function celebrate(h,xp,preview=false){$('#praise-message').textContent=preview?'がんばったあとは、こみちとお祝いしよう！':'「'+h.name+'」を達成。小さな一歩が、ちゃんと力になってるね。';$('#praise-xp').textContent=preview?'お試し再生 · XP加算なし':(xp===20?'⚡ ブースト！ +20 XP':'★ +'+xp+' XP');$('#praise-dialog').showModal();playPraise();}
  $('#praise-dialog').addEventListener('close',()=>{if(stopPraise)stopPraise();$('#praise-video').pause();});
  setInterval(()=>{const b=$('#activate-boost');if(b){b.textContent=boostText();const g=G.ensure(state);b.disabled=g.boostClaimDay===G.localDay()||g.boostUntil>Date.now();}},1000);

  function historyMarkup(h){
    const history=h.schedule?.history;if(!history?.length)return '';
    return `<details class="period-history"><summary>これまでの期間（${h.schedule.cycle-1}期間）</summary>${history.slice().reverse().map(p=>p.emptyPeriods?`<p>${p.fromCycle}〜${p.toCycle}周目：記録なし（${p.emptyPeriods}期間）</p>`:`<p>${p.cycle}周目 · ${prettyDate(p.start)} 〜 ${prettyDate(p.end)}<br><strong>${p.progress} / ${p.target} スタンプ</strong></p>`).join('')}</details>`;
  }
  $('#reset-day').innerHTML=Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1}日</option>`).join('')+'<option value="last">月末</option>';
  function calendarOptions(f){return {resetWeekday:f.get('resetWeekday')??1,resetDay:f.get('resetDay')??1};}
  function updateSchedulePreview(){
    const mode=$('#schedule-mode').value,today=S.iso();
    for(const [name,input] of [['deadline','#end-date'],['repeat','#period-days'],['count','#stamp-target']]){const active=name===mode;$('#'+name+'-fields').hidden=!active;$(input).disabled=!active;}
    $('#weekly-fields').hidden=mode!=='weekly';$('#monthly-fields').hidden=mode!=='monthly';
    try{const f=new FormData($('#habit-form'));const p=S.plan(mode,$('#end-date').value,$('#period-days').value,today,calendarOptions(f));
      if(S.calendar(p)){$('#schedule-preview').innerHTML=`<strong>${S.label(p)}</strong><p>今回：${prettyDate(p.start)} 〜 ${prettyDate(p.end)}（${p.target}スタンプ）<br>毎日1スタンプ。初回は今日から始めます。<br>次のスタート：${prettyDate(S.add(p.end,1))}<br>未達成でも日付で切り替え、前の結果を残します。</p>`;return;}
      $('#schedule-preview').innerHTML=p?`<strong>${p.target}回のスタンプで、ひとつの道。</strong><p>${prettyDate(p.start)} 〜 ${prettyDate(p.end)}<br>今日と終了日を含め、1日1スタンプで計算します。${mode==='repeat'?`<br>${prettyDate(S.add(p.end,1))}から次の${p.periodDays}日間が始まります。<br>押せなかった日があっても、期間の区切りは変わりません。`:''}</p>`:`<strong>${esc($('#stamp-target').value)}回のスタンプでゴール。</strong><p>終了日なしで、自分のペースで進めます。</p>`;
    }catch(err){$('#schedule-preview').textContent=err.message;}
  }
  $('#habit-form').addEventListener('input',updateSchedulePreview);
  $('#habit-form').addEventListener('change',updateSchedulePreview);
  $('#habit-form').addEventListener('submit',e=>{
    e.preventDefault();const f=new FormData(e.target);
    const name=String(f.get('name')||'').trim(),goal=String(f.get('goal')||'').trim();
    if(!name||!goal)return toast('習慣と目標を入力してください');
    let schedule,target;
    try{schedule=S.plan(f.get('scheduleMode')||'count',f.get('endDate'),f.get('periodDays'),S.iso(),calendarOptions(f));target=schedule?schedule.target:Number(f.get('target'));if(!Number.isInteger(target)||target<(S.calendar(schedule)?0:1)||target>3650)throw new Error('スタンプ数は1〜3650回で設定してください。');}
    catch(err){return toast(err.message);}
    state.habits.push({id:crypto.randomUUID(),name,goal,target,schedule,progress:0,streak:0,theme:f.get('theme'),shared:f.has('shared'),last:null,freezeDate:null});
    save();$('#habit-dialog').close();view='home';filter='all';render();toast('新しい道ができました。最初の一歩をどうぞ！');
  });
  // Reconcile periods after midnight, on return to the tab, and before stamping.
  let renderedDay=S.iso();
  function refreshDate(){if(renderedDay!==S.iso()&&!document.querySelector('dialog[open]')){renderedDay=S.iso();render();}}
  setInterval(refreshDate,60000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDate();});
  document.addEventListener('submit',e=>{if(!e.target.matches('.comment-form'))return;e.preventDefault();const input=e.target.elements.comment,text=input.value.trim();if(!text)return;const p=state.posts.find(p=>p.id===e.target.dataset.post);p.comments.push({user:'あなた',text});save();render();toast('コメントを追加しました（デモ）');});
  document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
  render();
})();
