const LEGACY_KEY="simple-step-db";
const Data=window.SimpleStepData;
const ActivityLog=window.SimpleStepActivityLog;
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const uid=Data.id,now=Data.now,dateKey=Data.dateKey;
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let db=Data.createEmptyDatabase(),activeDate=dateKey(),calendarMonth=dateKey().slice(0,7),lastToday=dateKey(),patrolHistoryWeek="",completionDateMode="today",selectedProjectId="",selectedCategoryId="",selectedWishListTab="all",outlookView="week",recurringSourceDraft=null,categoryProjectCollapsed=new Set(),hierarchyExpanded=new Set(),routineCategoryExpanded=new Set();
const tomorrowTaskPages=new Set();
let journalView="day";
const reviewPeriodDates={week:"",month:""};
const selectionState={today:{active:false,ids:new Set()},capture:{active:false,ids:new Set()},wishlist:{active:false,ids:new Set()}};
let pendingWishTaskIds=[],pendingProjectItemIds=[];
const persist=()=>Data.repository.save(db),isLive=x=>!x.deletedAt,taskDate=t=>t.completedAt?.slice(0,10);
const itemOf=(kind,id)=>db[kind].find(x=>x.id===id);
const nameOf=(kind,id,includeDeleted=false)=>{const item=itemOf(kind,id);return item&&(includeDeleted||!item.deletedAt)?item.name:""};
const newestFirst=(a,b)=>String(b.createdAt||"").localeCompare(String(a.createdAt||""));
const newest=items=>[...items].sort(newestFirst);
const displayOrder=(a,b)=>(a.displayOrder??Number.MAX_SAFE_INTEGER)-(b.displayOrder??Number.MAX_SAFE_INTEGER)||newestFirst(a,b);
const orderedCategories=()=>db.categories.filter(isLive).sort(displayOrder);
const orderedProjects=categoryId=>db.projects.filter(p=>isLive(p)&&(p.categoryId||"")===(categoryId||"")).sort(displayOrder);
const currentDay=()=>Data.businessDateKey(db.settings),currentWeek=()=>Data.weekKey(currentDay(),db.settings.weekStartsOn),currentMonth=()=>Data.monthKey(currentDay());
const addDays=(key,amount)=>{const d=new Date(key+"T12:00:00");d.setDate(d.getDate()+amount);return dateKey(d)},dayDiff=(from,to)=>Math.round((new Date(to+"T12:00:00")-new Date(from+"T12:00:00"))/86400000);
const tomorrowDay=()=>addDays(currentDay(),1);
function taskPlan(taskId,day){return db.taskDayPlans.find(plan=>plan.taskId===taskId&&plan.businessDate===day)}
function rememberTaskPlan(taskId,day){if(!taskId||!day||taskPlan(taskId,day))return;const stamp=now();db.taskDayPlans.push({id:`${taskId}:${day}`,type:"task_day_plan",taskId,businessDate:day,selectedAt:stamp,createdAt:stamp,updatedAt:stamp})}
function forgetTaskPlan(taskId,day){const index=db.taskDayPlans.findIndex(plan=>plan.taskId===taskId&&plan.businessDate===day);if(index>=0)db.taskDayPlans.splice(index,1)}
function trackTaskPlanChange(task,nextDate,{keepPrevious=false}={}){if(task.todayDate&&task.todayDate!==nextDate&&!keepPrevious)forgetTaskPlan(task.id,task.todayDate);if(nextDate)rememberTaskPlan(task.id,nextDate)}
function plannedForDay(task,day){return day>=currentDay()?task.todayDate===day:Boolean(taskPlan(task.id,day))}
const shiftMonthKey=(key,amount)=>{const [year,month]=key.split("-").map(Number),date=new Date(year,month-1+amount,1);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}`};
const nextWeekKey=()=>addDays(currentWeek(),7),nextMonthKey=()=>shiftMonthKey(currentMonth(),1);
const isThisWeek=task=>task.weekStatusKey===currentWeek(),isNextWeek=task=>task.weekStatusKey===nextWeekKey(),isThisMonth=task=>task.monthStatusKey===currentMonth(),isNextMonth=task=>task.monthStatusKey===nextMonthKey();
function modeDay(){return completionDateMode==="yesterday"?addDays(currentDay(),-1):currentDay()}
function isTomorrowTaskView(page){
 return completionDateMode!=="yesterday"&&tomorrowTaskPages.has(page);
}
function setupCompletionModeControls(){
 for(const [page,anchor] of [["today",".today-block"],["capture",".patrol-today"],["routines",".routine-subnav"],["projects","#projectViewTabs"]]){
  const section=$("#"+page);
  if(!section||section.querySelector(".completion-mode-control"))continue;
  const control=document.createElement("div");
  const supportsTomorrow=page==="today"||page==="capture";
  control.className="completion-mode-control";
  control.innerHTML=`<button type="button" class="completion-mode-button yesterday-mode-button" aria-pressed="false">昨日モード：オフ</button>${supportsTomorrow?'<button type="button" class="completion-mode-button tomorrow-mode-button" aria-pressed="false">明日モード：オフ</button>':""}<small class="completion-mode-label"></small>`;
  section.insertBefore(control,section.querySelector(anchor));
  control.querySelector(".yesterday-mode-button").onclick=()=>{
   completionDateMode=completionDateMode==="today"?"yesterday":"today";
   if(completionDateMode==="yesterday")tomorrowTaskPages.clear();
   renderAll();
  };
  control.querySelector(".tomorrow-mode-button")?.addEventListener("click",()=>{
   if(isTomorrowTaskView(page))tomorrowTaskPages.delete(page);
   else tomorrowTaskPages.add(page);
   completionDateMode="today";
   renderAll();
  });
 }
}
function renderCompletionMode(){
 const yesterday=addDays(currentDay(),-1),active=completionDateMode==="yesterday";
 for(const page of ["today","capture","routines","projects"]){
  const section=$("#"+page),control=section?.querySelector(".completion-mode-control");
  if(!control)continue;
  const tomorrowActive=isTomorrowTaskView(page),button=control.querySelector(".yesterday-mode-button");
  control.classList.toggle("active",active);
  control.classList.toggle("tomorrow-active",tomorrowActive);
  button.textContent=`昨日モード：${active?"オン":"オフ"}`;
  button.setAttribute("aria-pressed",String(active));
  const tomorrowButton=control.querySelector(".tomorrow-mode-button");
  if(tomorrowButton){
   tomorrowButton.classList.toggle("active",tomorrowActive);
   tomorrowButton.textContent=`明日モード：${tomorrowActive?"オン":"オフ"}`;
   tomorrowButton.setAttribute("aria-pressed",String(tomorrowActive));
  }
  control.querySelector("small").textContent=active?`${yesterday} の記録を編集します（今日のチェックは保持）`:tomorrowActive?`${tomorrowDay()} の★+タスクを表示します`:`今日（${currentDay()}）の記録を編集します`;
  section.querySelectorAll('.complete[data-action="complete"]').forEach(item=>item.title=active?`${yesterday} の完了として記録`:"完了");
 }
}

const selectionContainers={today:["#todayOverviewTasks"],capture:["#backlogTasks"],wishlist:["#wishItems"]};
function setupSelectionModeControls(){
 for(const [page,anchorSelector] of [["today","#todayTaskForm"],["capture","#taskForm"],["wishlist","#wishForm"]]){
  const section=$("#"+page),anchor=section?.querySelector(anchorSelector);
  if(!section||!anchor||section.querySelector(".selection-mode-control"))continue;
  const control=document.createElement("div"),taskPage=page!=="wishlist";
  control.className="selection-mode-control";
  control.dataset.selectionControl=page;
  control.innerHTML=`<button type="button" class="selection-mode-button" data-action="toggle-selection-mode" data-selection-page="${page}" aria-pressed="false">選択モード：オフ</button><small class="selection-mode-summary">複数選んで種類を変更します。</small><div class="selection-mode-actions" hidden>${taskPage?`<button type="button" class="secondary-button" data-action="selected-to-wish" data-selection-page="${page}">Wishにする</button>`:`<button type="button" class="secondary-button" data-action="selected-to-task" data-selection-page="${page}">今日のタスクにする</button>`}<button type="button" class="secondary-button" data-action="selected-to-project" data-selection-page="${page}">プロジェクトにする</button></div>`;
  anchor.insertAdjacentElement("afterend",control);
 }
}
function setupPageModeDocks(){for(const pageId of ["today","capture"]){const page=$("#"+pageId);if(!page||page.querySelector(".page-mode-dock"))continue;const form=page.querySelector(".quick-capture-form"),completion=page.querySelector(".completion-mode-control"),selection=page.querySelector(".selection-mode-control"),dock=document.createElement("div");dock.className="page-mode-dock";dock.setAttribute("aria-label","表示・操作モード");const anchor=page.querySelector("#todayActivityLog")||form;anchor.insertAdjacentElement("afterend",dock);if(completion)dock.append(completion);if(selection)dock.append(selection);if(pageId==="capture"){const view=page.querySelector(".view-switch");if(view){view.classList.add("page-mode-view-switch");dock.append(view)}}}}
function clearSelectionModes(){for(const state of Object.values(selectionState)){state.active=false;state.ids.clear()}}
function selectionItems(page){const state=selectionState[page];return state?[...state.ids].map(id=>db.tasks.find(item=>item.id===id)).filter(item=>page==="wishlist"?isWish(item):approved(item)&&item.status!=="done"):[]}
function renderSelectionModes(){
 for(const [page,selectors] of Object.entries(selectionContainers)){
  const section=$("#"+page),state=selectionState[page],control=section?.querySelector(".selection-mode-control");
  if(!section||!control)continue;
  const cards=[...new Map(selectors.flatMap(selector=>$$(selector+" [data-task-id]")).map(card=>[card.dataset.taskId,card])).values()],visibleIds=new Set(cards.map(card=>card.dataset.taskId));
  state.ids=new Set([...state.ids].filter(id=>visibleIds.has(id)));
  const count=state.ids.size,toggle=control.querySelector(".selection-mode-button"),summary=control.querySelector(".selection-mode-summary"),actions=control.querySelector(".selection-mode-actions");
  section.classList.toggle("selection-mode-active",state.active);control.classList.toggle("active",state.active);toggle.textContent=`選択モード：${state.active?"オン":"オフ"}`;toggle.setAttribute("aria-pressed",String(state.active));summary.textContent=state.active?`${count}件選択中。カードをタップして選べます。`:"複数選んで種類を変更します。";actions.hidden=!state.active;actions.querySelectorAll("button").forEach(button=>button.disabled=!count);
  for(const card of cards){
   card.querySelector(":scope > .selection-check")?.remove();card.classList.toggle("selection-mode-item",state.active);delete card.dataset.selectionPage;
   if(!state.active)continue;
   card.dataset.selectionPage=page;const label=document.createElement("label");label.className="selection-check";label.title="選択";label.innerHTML=`<input type="checkbox" data-select-item data-selection-page="${page}" value="${card.dataset.taskId}" ${state.ids.has(card.dataset.taskId)?"checked":""}><span aria-hidden="true"></span>`;card.prepend(label);
  }
 }
}

// Shared rendering helpers keep every task view tied to the same task record.
function approved(t){return isLive(t)&&t.approvalStatus!=="pending"&&t.recordKind!=="wish"}
function isWish(t){return isLive(t)&&t.approvalStatus!=="pending"&&t.recordKind==="wish"}
function options(kind,selected=""){const items=kind==="categories"?orderedCategories():db[kind].filter(isLive);return '<option value="">指定なし</option>'+items.map(x=>`<option value="${x.id}" ${x.id===selected?"selected":""}>${esc(x.name)}</option>`).join("")}
function projectOptions(categoryId="",selected=""){const projects=categoryId?orderedProjects(categoryId):db.projects.filter(isLive).sort(displayOrder);return '<option value="">指定なし</option>'+projects.map(p=>`<option value="${p.id}" ${p.id===selected?"selected":""}>${esc(p.name)}</option>`).join("")}
function metaFor(t){return [nameOf("categories",t.categoryId,true),nameOf("projects",t.projectId,true),isThisWeek(t)?"今週":isNextWeek(t)?"来週":"",isThisMonth(t)?"今月":isNextMonth(t)?"来月":"",t.source==="ai"?"AI登録":""].filter(Boolean).map(x=>`<span>${esc(x)}</span>`).join("")}
function menuHtml(review=false){return `<div class="menu"><button class="more" data-action="menu" aria-label="操作">•••</button><div class="menu-panel" hidden><button data-action="edit-task">タスクカードを開く</button>${review?'<button data-action="change-date">完了日を直す</button>':'<button data-action="task-to-wish">Wishにする</button><button data-action="task-to-project">プロジェクトにする</button>'}<button class="danger" data-action="delete">削除する</button></div></div>`}
function taskHtml(t,{review=false,complete=false}={}){return `<article class="item" data-task-id="${t.id}">${complete?'<button class="complete" data-action="complete" title="完了">✓</button>':""}<div class="item-body"><p class="item-title">${esc(t.title)}</p><div class="meta">${metaFor(t)}</div></div>${menuHtml(review)}</article>`}
const journalSummaryId=journalId=>`journal-summary:${journalId}`;
function canSummarizeJournal(entry){
 return entry&&isLive(entry)&&entry.journalKind==="standard"&&entry.id
  &&/^\d{4}-\d{2}-\d{2}$/.test(entry.entryDate)&&entry.entryDate<=currentDay()
  &&typeof entry.text==="string"&&Boolean(entry.text.trim());
}
function journalActivitySummaryButton(entry){
 if(!canSummarizeJournal(entry))return "";
 const summary=itemOf("journals",journalSummaryId(entry.id));
 const label=summary?(isLive(summary)?"行動ログに追加済み":"行動ログは削除済み"):"行動ログに追加";
 return `<button class="secondary-button journal-summary-button" type="button" data-summary-journal-id="${esc(entry.id)}"${summary?" disabled":""}>${label}</button>`;
}
function journalHtml(j){const theme=nameOf("themes",j.themeId,true),category=nameOf("journalCategories",j.journalCategoryId,true),editable=j.journalKind==="one_line";return `<article class="item journal-item ${editable?"one-line-journal-item":""}" data-journal-id="${j.id}"><div><div class="meta"><span>${esc(j.entryDate)}</span><span>${new Date(j.createdAt).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"})}</span>${theme?`<span>テーマ：${esc(theme)}</span>`:""}${category?`<span>ひとこと日記：${esc(category)}</span>`:""}</div>${editable?`<button class="journal-text journal-edit-button" data-action="edit-one-line">${esc(j.text)}</button>`:`<p class="journal-text">${esc(j.text)}</p>`}${journalActivitySummaryButton(j)}</div><div class="menu"><button class="more" data-action="menu">•••</button><div class="menu-panel" hidden><button class="danger" data-action="delete-journal">削除する</button></div></div></article>`}
function recordRow(kind,title,detail="",actions=""){return `<article class="daily-record-row"><span class="daily-record-kind">${esc(kind)}</span><div><strong>${esc(title)}</strong>${detail?`<p>${esc(detail)}</p>`:""}${actions}</div></article>`}
function activityLogsFor(day){
 return ActivityLog.orderDayEntries(db.journals.filter(entry=>ActivityLog.isEntry(entry)&&entry.entryDate===day));
}
function activityLogListHtml(logs,previewDay){
 return `<ol class="activity-log-list">${logs.map(entry=>{
  const time=ActivityLog.lineLabel(entry);
  const date=previewDay&&entry.entryDate!==previewDay?new Date(entry.entryDate+"T12:00:00").toLocaleDateString("ja-JP",{month:"numeric",day:"numeric"}):"";
  const label=date?`${date} ${time}`:time;
  return `<li>
   ${entry.activityLogPlacement||ActivityLog.isSummary(entry)?`<span class="activity-log-supplement">${esc(label)}</span>`:`<time datetime="${esc(entry.createdAt)}">${esc(label)}</time>`}
   <span>${esc(entry.text)}</span>
   <button class="activity-log-edit" type="button" data-action="edit-activity-log" data-id="${esc(entry.id)}" aria-label="${esc(label)}の行動ログを編集">編集</button>
  </li>`;
 }).join("")}</ol>`;
}
function activityLogDayHtml(day,logs){
 return `<article class="activity-log-day card">
  <div class="activity-log-day-heading">
   <strong>行動ログ</strong><time datetime="${esc(day)}">${esc(day)}</time>
   <button class="activity-log-copy secondary-button" type="button" data-copy-activity-log="${esc(day)}">コピー</button>
  </div>
  ${activityLogListHtml(logs)}
 </article>`;
}
function renderActivityLogs(){
 const today=currentDay(),logs=activityLogsFor(today);
 $("#todayActivityLogs").innerHTML=logs.length?activityLogListHtml(logs):'<p class="activity-log-empty">今日の行動ログはまだありません。</p>';
 const copyButton=$("#copyTodayActivityLog");
 copyButton.disabled=!logs.length;
 copyButton.textContent="コピー";
 const recent=newest(db.journals.filter(entry=>isLive(entry)&&ActivityLog.isEntry(entry))).slice(0,3).reverse();
 $("#recentActivityLogs").innerHTML=recent.length?activityLogListHtml(recent,today):"";
}
function dailyRecords(day,{includeTodayActivity=false}={}){
 const rows=[];
 const tasks=newest(db.tasks.filter(item=>approved(item)&&item.status==="done"&&taskDate(item)===day));
 for(const task of tasks){
  const labels=[nameOf("categories",task.categoryId,true),nameOf("projects",task.projectId,true)].filter(Boolean).join("・");
  rows.push({order:task.completedAt||day,html:recordRow("完了",task.title,labels)});
 }
 for(const check of db.themeChecks.filter(item=>isLive(item)&&item.businessDate===day)){
  const theme=itemOf("themes",check.themeId);
  rows.push({
   order:check.checkedAt||check.createdAt||day,
   html:recordRow("継続",theme?.name||"削除済みの継続テーマ",check.note||"チェックのみ")
  });
 }
 for(const check of db.routineChecks.filter(item=>item.checked&&item.businessDate===day)){
  const routine=itemOf("routines",check.routineId);
  rows.push({order:check.checkedAt||check.createdAt||day,html:recordRow("ルーティン",routine?.title||"削除済みのルーティン")});
 }
 for(const check of db.patrolChecks.filter(item=>item.checked&&item.businessDate===day)){
  const place=itemOf("patrolPlaces",check.patrolPlaceId);
  rows.push({
   order:check.checkedAt||check.createdAt||day,
   html:recordRow("巡回",place?.name||"削除済みの巡回場所",check.backfilled?"後から記録":"")
  });
 }
 const journals=db.journals.filter(entry=>isLive(entry)&&!ActivityLog.isEntry(entry)&&!entry.reviewPeriod&&entry.entryDate===day);
 for(const entry of journals){
  const label=entry.journalKind==="one_line"?"ひとこと日記":"日記";
  rows.push({
   order:entry.createdAt||day,
   html:recordRow(label,entry.text,nameOf("journalCategories",entry.journalCategoryId,true),journalActivitySummaryButton(entry))
  });
 }
 if(day<currentDay()||includeTodayActivity&&day===currentDay()){
  const logs=activityLogsFor(day);
  if(logs.length)rows.push({order:ActivityLog.dayStamp(logs),html:activityLogDayHtml(day,logs)});
 }
 return rows.sort((left,right)=>String(right.order).localeCompare(String(left.order)));
}
function dailyRecordsHtml(day){const rows=dailyRecords(day);return rows.length?`<div class="daily-record-list">${rows.map(row=>row.html).join("")}</div>`:"<div class='empty'>この日の記録はありません。</div>"}
function periodThemeNotesHtml(start,end,themeId=""){const rows=db.themeChecks.filter(check=>isLive(check)&&check.note&&check.businessDate>=start&&check.businessDate<=end&&(!themeId||check.themeId===themeId)).sort((left,right)=>String(right.businessDate).localeCompare(String(left.businessDate)));return rows.length?`<div class="theme-note-history">${rows.map(check=>recordRow(check.businessDate,db.themes.find(theme=>theme.id===check.themeId)?.name||"削除済みの継続テーマ",check.note)).join("")}</div>`:"<div class='empty compact-empty'>この期間の一言メモはありません。</div>"}
function themeAchievementsHtml(day){const checks=db.themeChecks.filter(check=>isLive(check)&&check.businessDate===day).sort((left,right)=>String(right.checkedAt||right.createdAt).localeCompare(String(left.checkedAt||left.createdAt)));return checks.length?`<div class="theme-note-history">${checks.map(check=>recordRow("継続",db.themes.find(theme=>theme.id===check.themeId)?.name||"削除済みの継続テーマ",check.note||"チェックのみ")).join("")}</div>`:"<div class='empty compact-empty'>この日の継続テーマ成果はありません。</div>"}
function renderJournalDayRecords(day){
 $("#journalThemeAchievements").innerHTML=themeAchievementsHtml(day);
 $("#reviewDayRecords").innerHTML=dailyRecordsHtml(day);
}
function renderRecordViews(){
 const weekStart=currentWeek(),month=monthRange();
 const themeId=$("#outlookThemeFilter")?.value||"";
 $("#weekThemeNotes").innerHTML=periodThemeNotesHtml(weekStart,addDays(weekStart,6),themeId);
 $("#monthThemeNotes").innerHTML=periodThemeNotesHtml(month.start,month.end,themeId);
}
function enhanceCalendarRecordCounts(){
 for(const button of $$("#reviewCalendar [data-date]")){
  const count=dailyRecords(button.dataset.date).length,small=button.querySelector("small");
  if(small)small.textContent=count?`記録 ${count}`:"";
 }
}
function periodActions(task){const weekNext=isNextWeek(task),monthNext=isNextMonth(task);return `<button class="period-check ${isThisWeek(task)?"active":weekNext?"next-period":""}" data-action="star" data-period="week" title="${weekNext?"来週":isThisWeek(task)?"今週（次は来週）":"今週"}" aria-label="週の予定：${weekNext?"来週":isThisWeek(task)?"今週":"指定なし"}">${weekNext?"W+":"W"}</button><button class="period-check ${isThisMonth(task)?"active":monthNext?"next-period":""}" data-action="star" data-period="month" title="${monthNext?"来月":isThisMonth(task)?"今月（次は来月）":"今月"}" aria-label="月の予定：${monthNext?"来月":isThisMonth(task)?"今月":"指定なし"}">${monthNext?"M+":"M"}</button>`}
function taskActions(task){const today=task.todayDate===currentDay(),tomorrow=task.todayDate===tomorrowDay();return `<div class="button-row">${periodActions(task)}<button class="star ${today?"active":tomorrow?"next-day":""}" data-action="star" data-period="today" title="${tomorrow?"明日":today?"今日（次は明日）":"今日"}" aria-label="日の予定：${tomorrow?"明日":today?"今日":"指定なし"}">${tomorrow?"★+":today?"★":"☆"}</button>${menuHtml()}</div>`}
function openTaskRow(t){return `<article class="item" data-task-id="${t.id}"><button class="complete" data-action="complete" title="完了">✓</button><div class="item-body"><button class="task-title-button" data-action="edit-task">${esc(t.title)}</button><div class="meta">${metaFor(t)}</div></div>${taskActions(t)}</article>`}
function backlogHierarchyHtml(tasks){const rows=[],liveCategoryIds=new Set(orderedCategories().map(c=>c.id)),renderGroup=(title,items,level="category")=>{if(items.length)rows.push(`<section class="backlog-group ${level}"><h3>${esc(title)}<span>${items.length}件</span></h3><div class="stack">${newest(items).map(openTaskRow).join("")}</div></section>`)};for(const category of orderedCategories()){const categoryTasks=tasks.filter(t=>t.categoryId===category.id),projects=orderedProjects(category.id),projectIds=new Set(projects.map(p=>p.id));if(!categoryTasks.length)continue;rows.push(`<div class="backlog-category-title">${esc(category.name)}</div>`);for(const project of projects)renderGroup(project.name,categoryTasks.filter(t=>t.projectId===project.id),"project");renderGroup("プロジェクトなし",categoryTasks.filter(t=>!projectIds.has(t.projectId)),"project")}const uncategorized=tasks.filter(t=>!liveCategoryIds.has(t.categoryId)),projects=orderedProjects(""),projectIds=new Set(projects.map(p=>p.id));if(uncategorized.length){rows.push('<div class="backlog-category-title">未分類</div>');for(const project of projects)renderGroup(project.name,uncategorized.filter(t=>t.projectId===project.id),"project");renderGroup("プロジェクトなし",uncategorized.filter(t=>!projectIds.has(t.projectId)),"project")}return rows.join("")}
function renderTasks(){
 const targetDay=modeDay(),tomorrowMode=isTomorrowTaskView("capture");
 const tomorrow=tomorrowMode?tomorrowDay():null;
 const tasks=newest(db.tasks.filter(task=>approved(task)&&task.status!=="done"&&(!tomorrowMode||plannedForDay(task,tomorrow))));
 const view=db.settings.backlogView||"newest",list=$("#backlogTasks");
 $("#todayLabel").textContent=new Date(targetDay+"T12:00:00").toLocaleDateString("ja-JP",{month:"long",day:"numeric",weekday:"short"});
 $("#capture .backlog-heading h2").textContent=tomorrowMode?"明日のタスク":"タスク一覧";
 $("#backlogCount").textContent=tasks.length+"件";
 list.classList.toggle("backlog-grouped",view==="hierarchy");
 const emptyMessage=tomorrowMode?"明日の★+タスクはありません。":"未完了のタスクはありません。";
 list.innerHTML=tasks.length?(view==="hierarchy"?backlogHierarchyHtml(tasks):tasks.map(openTaskRow).join("")):`<div class="empty">${emptyMessage}</div>`;
 for(const button of $$('[data-backlog-view]')){
  const active=button.dataset.backlogView===view;
  button.classList.toggle("active",active);
  button.setAttribute("aria-pressed",String(active));
 }
}
function orderedWishLists(){return db.wishLists.filter(isLive).sort(displayOrder)}
function wishListOptions(selected=""){return '<option value="">リスト未設定</option>'+orderedWishLists().map(list=>`<option value="${list.id}" ${list.id===selected?"selected":""}>${esc(list.name)}</option>`).join("")}
function setQuickCaptureMode(form,mode="task"){const wish=mode==="wish";form.dataset.captureMode=wish?"wish":"task";form.querySelectorAll("[data-capture-kind]").forEach(button=>{const active=button.dataset.captureKind===form.dataset.captureMode;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active))});const input=form.querySelector("[data-capture-title]"),list=form.querySelector(".capture-wish-list"),label=form.querySelector("[data-capture-label]"),help=form.querySelector("[data-capture-help]"),submit=form.querySelector("[data-capture-submit]");if(input){input.placeholder=wish?input.dataset.wishPlaceholder:input.dataset.taskPlaceholder;input.setAttribute("aria-label",wish?"Wish":"タスク")}if(list)list.hidden=!wish;if(label)label.textContent=wish?"まだ決めていないこと":"次にやること";if(help)help.textContent=wish?"まだ実行を決めていない案としてWishリストに残します。":"カテゴリとプロジェクトは「テーマ」タブで整理できます。";if(submit)submit.textContent=wish?"Wishに追加":"追加"}
function renderQuickCaptureForms(){for(const form of $$('[data-quick-capture]')){const select=form.querySelector("[data-capture-wish-list]"),selected=select?.value||"";if(select){select.innerHTML=wishListOptions(selected);select.value=[...select.options].some(option=>option.value===selected)?selected:""}setQuickCaptureMode(form,form.dataset.captureMode||"task")}}
async function submitQuickCapture(form){
 const input=form.querySelector("[data-capture-title]"),title=input?.value.trim();
 if(!title)return;
 if(form.dataset.captureMode==="wish"){
  await addTask({title,recordKind:"wish",wishListId:form.querySelector("[data-capture-wish-list]")?.value||""});
 }else{
  const page=form.closest(".page")?.id;
  await addTask({title,todayDate:isTomorrowTaskView(page)?tomorrowDay():currentDay()});
 }
 input.value="";
 setQuickCaptureMode(form,"task");
 renderAll();
}
function wishCard(wish){const list=nameOf("wishLists",wish.wishListId,true);return `<article class="item wish-card" data-task-id="${wish.id}"><div class="item-body"><button class="task-title-button" data-action="edit-wish">${esc(wish.title)}</button><div class="meta">${[list||"リスト未設定",nameOf("categories",wish.categoryId,true),nameOf("projects",wish.projectId,true),isThisWeek(wish)?"今週":isNextWeek(wish)?"来週":"",isThisMonth(wish)?"今月":isNextMonth(wish)?"来月":""].filter(Boolean).map(value=>`<span>${esc(value)}</span>`).join("")}</div></div><div class="button-row">${periodActions(wish)}<button class="secondary-button wish-convert-button" data-action="wish-to-task">今日のタスクにする</button><div class="menu"><button class="more" data-action="menu" aria-label="操作">•••</button><div class="menu-panel" hidden><button data-action="edit-wish">Wishカードを開く</button><button data-action="wish-to-project">プロジェクトにする</button><button class="danger" data-action="delete-wish">削除する</button></div></div></div></article>`}
function wishHierarchyHtml(wishes){const rows=[],liveCategoryIds=new Set(orderedCategories().map(category=>category.id)),add=(title,items)=>{if(items.length)rows.push(`<section class="backlog-group project"><h3>${esc(title)}<span>${items.length}件</span></h3><div class="stack">${newest(items).map(wishCard).join("")}</div></section>`)};for(const category of orderedCategories()){const items=wishes.filter(wish=>wish.categoryId===category.id),projects=orderedProjects(category.id),projectIds=new Set(projects.map(project=>project.id));if(!items.length)continue;rows.push(`<div class="backlog-category-title">${esc(category.name)}</div>`);for(const project of projects)add(project.name,items.filter(wish=>wish.projectId===project.id));add("プロジェクトなし",items.filter(wish=>!projectIds.has(wish.projectId)))}const uncategorized=wishes.filter(wish=>!liveCategoryIds.has(wish.categoryId)),projects=orderedProjects(""),projectIds=new Set(projects.map(project=>project.id));if(uncategorized.length){rows.push('<div class="backlog-category-title">未分類</div>');for(const project of projects)add(project.name,uncategorized.filter(wish=>wish.projectId===project.id));add("プロジェクトなし",uncategorized.filter(wish=>!projectIds.has(wish.projectId)))}return rows.join("")}
function renderWishlist(){const lists=orderedWishLists(),all=newest(db.tasks.filter(isWish));if(selectedWishListTab!=="all"&&selectedWishListTab!=="unassigned"&&!lists.some(list=>list.id===selectedWishListTab))selectedWishListTab="all";const wishes=selectedWishListTab==="all"?all:selectedWishListTab==="unassigned"?all.filter(wish=>!wish.wishListId):all.filter(wish=>wish.wishListId===selectedWishListTab),view=db.settings.wishView||"newest";$("#wishCount").textContent=`${wishes.length}件`;$("#wishListForNew").innerHTML=wishListOptions($("#wishListForNew").value);$("#wishListTabs").innerHTML=`<button class="${selectedWishListTab==="all"?"active":""}" data-wish-list-tab="all">すべて <span>${all.length}</span></button>${lists.map(list=>`<button class="${selectedWishListTab===list.id?"active":""}" data-wish-list-tab="${list.id}">${esc(list.name)} <span>${all.filter(wish=>wish.wishListId===list.id).length}</span></button>`).join("")}<button class="${selectedWishListTab==="unassigned"?"active":""}" data-wish-list-tab="unassigned">未設定 <span>${all.filter(wish=>!wish.wishListId).length}</span></button>`;$("#wishItems").classList.toggle("backlog-grouped",view==="hierarchy");$("#wishItems").innerHTML=wishes.length?(view==="hierarchy"?wishHierarchyHtml(wishes):wishes.map(wishCard).join("")):"<div class='empty'>このリストにWishはありません。</div>";$$('[data-wish-view]').forEach(button=>button.classList.toggle("active",button.dataset.wishView===view));$("#wishListManage").innerHTML=lists.length?lists.map((list,index)=>`<article class="classification-order-row wish-list-admin" data-wish-list-id="${list.id}"><span>${esc(list.name)}</span><div class="button-row">${orderButtons("wishLists",list,index,lists.length)}<button class="more" data-action="rename-wish-list">編集</button><button class="more danger" data-action="delete-wish-list">削除</button></div></article>`).join(""):"<div class='empty compact-empty'>リストはまだありません。</div>"}
function todayExecution(){const active=db.routines.filter(r=>isLive(r)&&r.active),hasPlan=active.some(r=>Number.isInteger(r.dailyOrder));return hasPlan?active.filter(r=>Number.isInteger(r.dailyOrder)).sort((a,b)=>a.dailyOrder-b.dailyOrder):active.filter(r=>r.dailyState!=="skipped").sort((a,b)=>a.idealOrder-b.idealOrder)}
function routineCheck(routineId,day){return db.routineChecks.find(check=>check.routineId===routineId&&check.businessDate===day)}
function routineCompleted(routine){return Boolean(routineCheck(routine.id,modeDay())?.checked)||completionDateMode!=="yesterday"&&routine.dailyState==="completed"}
function themeCheck(themeId,day=modeDay()){return db.themeChecks.find(check=>isLive(check)&&check.themeId===themeId&&check.businessDate===day)}
function themeContext(theme){return [nameOf("categories",theme.categoryId,true),nameOf("projects",theme.projectId,true)].filter(Boolean)}
function themeCategoryGroups(themes){const categories=orderedCategories(),categoryIds=new Set(categories.map(category=>category.id)),groups=categories.map(category=>({id:category.id,name:category.name,themes:themes.filter(theme=>theme.categoryId===category.id)})).filter(group=>group.themes.length),uncategorized=themes.filter(theme=>!categoryIds.has(theme.categoryId));if(uncategorized.length)groups.push({id:"",name:"カテゴリなし",themes:uncategorized});return groups}
function themeProjectGroups(themes,categoryId=""){const projects=orderedProjects(categoryId),projectIds=new Set(projects.map(project=>project.id)),groups=projects.map(project=>({id:project.id,name:project.name,themes:themes.filter(theme=>theme.projectId===project.id)})).filter(group=>group.themes.length),direct=themes.filter(theme=>!projectIds.has(theme.projectId));if(direct.length)groups.push({id:"",name:"プロジェクトなし",themes:direct});return groups}
function focusForTheme(theme,month=currentMonth()){return db.monthlyFocuses.some(focus=>isLive(focus)&&focus.monthKey===month&&((focus.targetType==="theme"&&focus.targetId===theme.id)||(focus.targetType==="project"&&focus.targetId===theme.projectId)||(focus.targetType==="category"&&focus.targetId===theme.categoryId)))}
function themeDueToday(theme){const targetDay=modeDay(),targetWeek=Data.weekKey(targetDay,db.settings.weekStartsOn);if(theme.showDates?.includes(targetDay))return true;const day=new Date(targetDay+"T12:00:00").getDay();if(theme.frequency==="daily")return true;if(theme.frequency==="weekdays")return theme.daysOfWeek.includes(day);if(theme.frequency==="focus")return focusForTheme(theme,Data.monthKey(targetDay));if(theme.frequency==="weekly"){const count=db.themeChecks.filter(check=>isLive(check)&&check.themeId===theme.id&&check.businessDate>=targetWeek&&check.businessDate<=addDays(targetWeek,6)).length;return count<(theme.weeklyTarget||1)}return false}
function themeCheckRow(theme,{compact=false}={}){const check=themeCheck(theme.id),context=themeContext(theme),meta=[...context,theme.weeklyTarget?`週${theme.weeklyTarget}回目安`:""].filter(Boolean);return `<article class="theme-check-row ${compact?"compact-theme-row":""} ${check?"checked":""}" data-theme-id="${theme.id}"><button class="theme-check-main" data-action="toggle-theme-check"><span class="theme-check-mark">${check?"✓":""}</span><span><strong>${esc(theme.name)}</strong>${compact?"":`<small>${meta.map(esc).join("・")||"継続テーマ"}</small>`}</span></button><button class="theme-note-button" data-action="theme-note">${check?.note?"メモあり":"一言メモ"}</button></article>`}
function renderTodayOverview(){const tomorrow=isTomorrowTaskView("today"),targetDay=tomorrow?tomorrowDay():modeDay(),yesterday=completionDateMode==="yesterday",tasks=newest(db.tasks.filter(t=>approved(t)&&t.status!=="done"&&plannedForDay(t,targetDay))),routines=yesterday?db.routines.filter(r=>isLive(r)&&r.active).sort((a,b)=>a.idealOrder-b.idealOrder):todayExecution(),themes=db.themes.filter(t=>isLive(t)&&t.active&&(themeDueToday(t)||themeCheck(t.id))),available=db.themes.filter(t=>isLive(t)&&t.active&&!themes.some(shown=>shown.id===t.id));$("#todayOverviewLabel").textContent=new Date(targetDay+"T12:00:00").toLocaleDateString("ja-JP",{month:"long",day:"numeric",weekday:"short"});$("#todayOverviewTaskCount").textContent=tasks.length+"件";$("#todayOverviewTasks").closest(".today-block").querySelector("h2").textContent=yesterday?"昨日のタスク":tomorrow?"明日のタスク":"今日のタスク";$("#todayOverviewTasks").innerHTML=tasks.length?tasks.map(openTaskRow).join(""):`<div class='empty compact-empty'>${yesterday?"昨日の★付きタスクはありません。":tomorrow?"明日の★+タスクはありません。":"今日のタスクはありません。"}</div>`;$("#todayRoutineCount").textContent=routines.filter(routineCompleted).length+"/"+routines.length;$("#todayRoutineList").innerHTML=routines.length?routines.map((r,index)=>`<button class="today-routine-row ${routineCompleted(r)?"completed":""}" data-action="complete-routine" data-routine-id="${r.id}"><span class="routine-number">${yesterday?index+1:r.dailyOrder||index+1}</span><strong>${esc(routineLabel(r))}</strong><span>${routineCompleted(r)?"✓":"完了"}</span></button>`).join(""):"<div class='empty compact-empty'>今日のルーティンはありません。</div>";$("#todayRoutineList").closest(".today-block").querySelector("h2").textContent=yesterday?`昨日のルーティン（${modeDay()}）`:"ルーティン";$("#todayThemeList").innerHTML=themes.length?themeCategoryGroups(themes).map(category=>`<section class="today-theme-category"><h3>${esc(category.name)}</h3><div class="today-theme-projects">${themeProjectGroups(category.themes,category.id).map(project=>`<section class="today-theme-project"><h4>${esc(project.name)}</h4><div class="today-theme-category-items">${project.themes.map(theme=>themeCheckRow(theme,{compact:true})).join("")}</div></section>`).join("")}</div></section>`).join(""):"<div class='empty compact-empty'>今日表示する継続テーマはありません。</div>";$("#todayThemeAddSelect").innerHTML=available.length?themeCategoryGroups(available).map(group=>`<optgroup label="${esc(group.name)}">${group.themes.map(theme=>`<option value="${theme.id}">${esc(theme.name)}</option>`).join("")}</optgroup>`).join(""):'<option value="">追加できるテーマはありません</option>';$("#todayThemeAddForm button").disabled=!available.length}
function focusTargetName(focus){return focus.targetType==="category"?nameOf("categories",focus.targetId,true):focus.targetType==="project"?nameOf("projects",focus.targetId,true):nameOf("themes",focus.targetId,true)}
function balanceRows(start,end,themeId=""){const themes=db.themes.filter(t=>isLive(t)&&t.active&&(!themeId||t.id===themeId)),days=[];for(let day=start;day<=end;day=addDays(day,1))days.push(day);return themes.length?themeCategoryGroups(themes).map(group=>`<section class="balance-category-group"><h3>${esc(group.name)}</h3>${group.themes.map(theme=>{const checks=days.filter(day=>themeCheck(theme.id,day)).length,project=nameOf("projects",theme.projectId,true);return `<article class="balance-row"><div><strong>${esc(theme.name)}</strong>${project?`<small>${esc(project)}</small>`:""}</div><div class="balance-dots">${days.map(day=>`<span class="${themeCheck(theme.id,day)?"done":""}" title="${day}"></span>`).join("")}</div><b>${checks}回</b></article>`}).join("")}</section>`).join(""):"<div class='empty'>条件に合う継続テーマはありません。</div>"}
function focusTargetOptions(){const groups=[["category",orderedCategories(),"カテゴリ"],["project",db.projects.filter(isLive).sort(displayOrder),"プロジェクト"],["theme",db.themes.filter(t=>isLive(t)&&t.active),"継続テーマ"]];return groups.map(([type,items,label])=>`<optgroup label="${label}">${items.map(item=>`<option value="${type}:${item.id}">${esc(item.name)}</option>`).join("")}</optgroup>`).join("")}
function renderPeriodTasks(){
 const open=newest(db.tasks.filter(task=>approved(task)&&task.status!=="done"));
 const tomorrow=open.filter(task=>task.todayDate===tomorrowDay()),week=open.filter(isThisWeek),nextWeek=open.filter(isNextWeek),month=open.filter(isThisMonth),nextMonth=open.filter(isNextMonth);
 const weekStart=currentWeek(),weekEnd=addDays(weekStart,6),nextWeekStart=nextWeekKey(),nextWeekEnd=addDays(nextWeekStart,6);
 const monthStart=currentMonth()+"-01",monthEnd=dateKey(new Date(Number(currentMonth().slice(0,4)),Number(currentMonth().slice(5,7)),0));
 const previousTheme=$("#outlookThemeFilter")?.value||"",themes=db.themes.filter(theme=>isLive(theme)&&theme.active).sort(displayOrder);
 $("#outlookThemeFilter").innerHTML='<option value="">すべての継続テーマ</option>'+themes.map(theme=>`<option value="${theme.id}">${esc(theme.name)}</option>`).join("");
 $("#outlookThemeFilter").value=themes.some(theme=>theme.id===previousTheme)?previousTheme:"";
 const themeId=$("#outlookThemeFilter").value,ranges={tomorrow:new Date(tomorrowDay()+"T12:00:00").toLocaleDateString("ja-JP",{month:"long",day:"numeric",weekday:"short"}),week:`${Number(weekStart.slice(5,7))}/${Number(weekStart.slice(8))}～${Number(weekEnd.slice(5,7))}/${Number(weekEnd.slice(8))}`,"next-week":`${Number(nextWeekStart.slice(5,7))}/${Number(nextWeekStart.slice(8))}～${Number(nextWeekEnd.slice(5,7))}/${Number(nextWeekEnd.slice(8))}`,month:currentMonth().replace("-","年")+"月","next-month":nextMonthKey().replace("-","年")+"月"};
 $("#outlookRange").textContent=ranges[outlookView]||ranges.week;
 $("#outlookTomorrowView").hidden=outlookView!=="tomorrow";$("#outlookWeekView").hidden=outlookView!=="week";$("#outlookNextWeekView").hidden=outlookView!=="next-week";$("#outlookMonthView").hidden=outlookView!=="month";$("#outlookNextMonthView").hidden=outlookView!=="next-month";
 $("#outlook .outlook-theme-filter").hidden=["tomorrow","next-week","next-month"].includes(outlookView);
 $$('[data-outlook-view]').forEach(button=>button.classList.toggle("active",button.dataset.outlookView===outlookView));
 for(const [prefix,tasks,label] of [["tomorrow",tomorrow,"明日"],["week",week,"今週"],["nextWeek",nextWeek,"来週"],["month",month,"今月"],["nextMonth",nextMonth,"来月"]]){$("#"+prefix+"TaskCount").textContent=tasks.length+"件";$("#"+prefix+"TaskList").innerHTML=tasks.length?tasks.map(openTaskRow).join(""):`<div class='empty'>${label}に指定したタスクはありません。</div>`}
 $("#weekBalance").innerHTML=`<div class="section-title"><div><h2>今週のバランス</h2><small>空白は失敗ではなく、配分を見直すための手がかりです。</small></div></div>${balanceRows(weekStart,weekEnd,themeId)}`;
 $("#monthBalance").innerHTML=`<div class="section-title"><h2>今月の実行</h2></div>${balanceRows(monthStart,monthEnd,themeId)}`;
 $("#monthlyFocusTarget").innerHTML=focusTargetOptions();
 const focuses=db.monthlyFocuses.filter(focus=>isLive(focus)&&focus.monthKey===currentMonth());
 $("#monthlyFocusList").innerHTML=focuses.length?focuses.map(focus=>`<article class="item" data-focus-id="${focus.id}"><div class="item-body"><p class="item-title">${esc(focusTargetName(focus))}</p>${focus.intention?`<p class="focus-intention">${esc(focus.intention)}</p>`:""}<div class="meta"><span>${focus.targetType==="category"?"カテゴリ":focus.targetType==="project"?"プロジェクト":"継続テーマ"}</span></div></div><button class="more danger" data-action="delete-focus">外す</button></article>`).join(""):"<div class='empty compact-empty'>今月のフォーカスはまだありません。</div>"
}

// Page renderers read from db only; persistence stays in event and bridge handlers.
function liveJournalCategories(){return db.journalCategories.filter(category=>isLive(category)&&category.active!==false).sort(displayOrder)}
function journalCategoryOptions(selected=""){return liveJournalCategories().map(category=>`<option value="${category.id}" ${category.id===selected?"selected":""}>${esc(category.name)}</option>`).join("")}
function recentJournalEntries(today){
 const entries=[],logsByDay=new Map();
 for(const entry of db.journals){
  if(!ActivityLog.isEntry(entry)){
   if(isLive(entry)&&!entry.reviewPeriod)entries.push(entry);
   continue;
  }
  if(entry.entryDate>=today)continue;
  if(!logsByDay.has(entry.entryDate))logsByDay.set(entry.entryDate,[]);
  logsByDay.get(entry.entryDate).push(entry);
 }
 for(const [day,allLogs] of logsByDay){
  const logs=ActivityLog.orderDayEntries(allLogs);
  if(logs.length)entries.push({day,logs,createdAt:ActivityLog.dayStamp(logs)});
 }
 return newest(entries).slice(0,50);
}
function renderJournals(){
 const rows=recentJournalEntries(currentDay()),categories=liveJournalCategories();
 const selectedCategory=$("#oneLineCategory")?.value||"";
 renderActivityLogs();
 $("#journalTimeline").innerHTML=rows.length?rows.map(entry=>entry.logs?activityLogDayHtml(entry.day,entry.logs):journalHtml(entry)).join(""):"<div class='empty'>最初の日記を書いてみましょう。</div>";
 $("#oneLineCategory").innerHTML=categories.length?journalCategoryOptions(selectedCategory):'<option value="">先にテーマを追加してください</option>';
 $("#oneLineForm button").disabled=!categories.length;
 $("#journalCategoryList").innerHTML=categories.length?categories.map(category=>`<span class="chip" data-journal-category-id="${category.id}">${esc(category.name)}<button data-action="rename-journal-category" title="名前を変更">✎</button><button data-action="delete-journal-category" title="削除">×</button></span>`).join(""):"<span class='meta'>テーマはまだありません</span>";
}
function monthRange(offset=0){const base=new Date(currentDay()+"T12:00:00");base.setDate(1);base.setMonth(base.getMonth()+offset);const start=dateKey(base),last=new Date(base);last.setMonth(last.getMonth()+1);last.setDate(0);return {start,end:dateKey(last)}}
function oneLineReviewRange(period){if(period==="day")return {start:activeDate,end:activeDate,label:`${activeDate}（カレンダーで選んだ日）`};if(period==="week"){const start=currentWeek();return {start,end:addDays(start,6),label:`今週 ${start}〜${addDays(start,6)}`}}if(period==="last-week"){const start=addDays(currentWeek(),-7);return {start,end:addDays(start,6),label:`先週 ${start}〜${addDays(start,6)}`}}if(period==="last-month"){const range=monthRange(-1);return {...range,label:`先月 ${range.start.slice(0,7)}`}}if(period==="three-months")return {start:addDays(currentDay(),-89),end:currentDay(),label:`過去3か月 ${addDays(currentDay(),-89)}〜${currentDay()}`};if(period==="year")return {start:currentDay().slice(0,4)+"-01-01",end:currentDay(),label:`${currentDay().slice(0,4)}年`};if(period==="all")return {start:"0000-01-01",end:"9999-12-31",label:"全期間"};const range=monthRange();return {...range,label:`今月 ${range.start.slice(0,7)}`}}
function renderOneLineReview(){const themeSelect=$("#reviewOneLineThemeFilter"),periodSelect=$("#reviewOneLinePeriod");if(!themeSelect||!periodSelect)return;const selectedTheme=themeSelect.value,categories=[...db.journalCategories].filter(category=>isLive(category)||db.journals.some(journal=>isLive(journal)&&journal.journalKind==="one_line"&&journal.journalCategoryId===category.id)).sort(displayOrder);themeSelect.innerHTML='<option value="">すべてのテーマ</option>'+categories.map(category=>`<option value="${category.id}">${esc(category.name)}${category.deletedAt||category.active===false?"（終了）":""}</option>`).join("");themeSelect.value=categories.some(category=>category.id===selectedTheme)?selectedTheme:"";const range=oneLineReviewRange(periodSelect.value||"month"),rows=db.journals.filter(journal=>isLive(journal)&&journal.journalKind==="one_line"&&journal.entryDate>=range.start&&journal.entryDate<=range.end&&(!themeSelect.value||journal.journalCategoryId===themeSelect.value)).sort((left,right)=>String(right.entryDate+right.createdAt).localeCompare(String(left.entryDate+left.createdAt))),ids=[...new Set(rows.map(journal=>journal.journalCategoryId))],groups=ids.map(id=>({id,name:nameOf("journalCategories",id,true)||"テーマなし",rows:rows.filter(journal=>journal.journalCategoryId===id)}));$("#reviewOneLineRangeLabel").textContent=range.label;$("#reviewOneLineCount").textContent=rows.length+"件";$("#reviewOneLineJournals").innerHTML=groups.length?groups.map(group=>`<section class="one-line-review-group"><h3>${esc(group.name)}</h3><div class="stack">${group.rows.map(journalHtml).join("")}</div></section>`).join(""):"<div class='empty'>この条件のひとこと日記はありません。</div>"}
function renderCalendar(){const [y,m]=calendarMonth.split("-").map(Number),first=new Date(y,m-1,1),days=new Date(y,m,0).getDate(),start=db.settings.weekStartsOn||0,names=["日","月","火","水","木","金","土"];$(".calendar-weekdays").innerHTML=Array.from({length:7},(_,i)=>`<span>${names[(start+i)%7]}</span>`).join("");$("#calendarTitle").textContent=`${y}年${m}月`;let html="";for(let i=0;i<(first.getDay()-start+7)%7;i++)html+='<span class="calendar-blank"></span>';for(let day=1;day<=days;day++){const key=`${calendarMonth}-${String(day).padStart(2,"0")}`,done=db.tasks.filter(t=>approved(t)&&t.status==="done"&&taskDate(t)===key).length,notes=db.journals.filter(j=>isLive(j)&&!ActivityLog.isEntry(j)&&j.entryDate===key).length;html+=`<button class="calendar-day ${key===activeDate?"selected":""} ${key===currentDay()?"today":""}" data-date="${key}"><strong>${day}</strong><small>${done?"✓"+done:""} ${notes?"日"+notes:""}</small></button>`}$("#reviewCalendar").innerHTML=html}
function renderReview(){
 const dayView=journalView==="day";
 $("#journalDayView").hidden=!dayView;
 $("#journalPeriodView").hidden=dayView;
 $$("[data-journal-view]").forEach(button=>{
  const selected=button.dataset.journalView===journalView;
  button.classList.toggle("active",selected);
  button.setAttribute("aria-pressed",String(selected));
 });
 if(!dayView){
  renderPeriodReview();
  return;
 }
 const today=currentDay();
 activeDate=$("#reviewDate").value||activeDate;
 $("#reviewDate").value=activeDate;
 $("#journalActivityCapture").hidden=activeDate!==today;
 calendarMonth=activeDate.slice(0,7);
 renderCalendar();
 renderOneLineReview();
 enhanceCalendarRecordCounts();
 renderJournalDayRecords(activeDate);
}

function selectedReviewPeriod(){
 return Data.reviewPeriodFor(journalView,reviewPeriodDates[journalView]||currentDay(),db.settings.weekStartsOn);
}
function periodReviewLabel(period){
 if(period.unit==="month")return `${Number(period.start.slice(0,4))}年${Number(period.start.slice(5,7))}月`;
 return `${period.start} 〜 ${period.end}`;
}
function periodReviews(period,unit=period.unit){
 return newest(db.journals.filter(entry=>{
  const saved=entry.reviewPeriod;
  if(!isLive(entry)||saved?.unit!==unit)return false;
  if(period.unit==="month"&&unit==="week")return saved.start<=period.end&&saved.end>=period.start;
  // Saved weeks keep their original range when the week-start setting changes.
  return saved.start>=period.start&&saved.start<=period.end;
 }));
}
function periodReviewStats(period){
 const within=day=>day&&day>=period.start&&day<=period.end;
 const tasks=db.tasks.filter(task=>approved(task)&&task.status==="done"&&within(taskDate(task)));
 const daysByTheme=new Map();
 for(const check of db.themeChecks){
  if(!isLive(check)||!within(check.businessDate))continue;
  if(!daysByTheme.has(check.themeId))daysByTheme.set(check.themeId,new Set());
  daysByTheme.get(check.themeId).add(check.businessDate);
 }
 const themes=[];
 for(const [id,days] of daysByTheme){
  themes.push({ theme:itemOf("themes",id), days:days.size });
 }
 return {tasks,themes};
}
function reviewBreakdownHtml(stats){
 const categories=new Map();
 function add(item,tasks,themeDays){
  const project=item?.projectId?itemOf("projects",item.projectId):null;
  const categoryId=item?.categoryId||project?.categoryId||"";
  if(!categories.has(categoryId))categories.set(categoryId,new Map());
  const projects=categories.get(categoryId),projectId=item?.projectId||"";
  if(!projects.has(projectId))projects.set(projectId,{tasks:0,themeDays:0});
  const counts=projects.get(projectId);
  counts.tasks+=tasks;
  counts.themeDays+=themeDays;
 }
 stats.tasks.forEach(task=>add(task,1,0));
 stats.themes.forEach(({theme,days})=>add(theme,0,days));
 if(!categories.size)return '<p class="meta">この月の実績はまだありません。</p>';
 return [...categories].map(([categoryId,projects])=>{
  const category=nameOf("categories",categoryId,true)||"カテゴリなし";
  const rows=[...projects].map(([projectId,count])=>`<li><strong>${esc(nameOf("projects",projectId,true)||"プロジェクトなし")}</strong><span>完了 ${count.tasks}件 · 継続テーマ 延べ${count.themeDays}日</span></li>`).join("");
  return `<div class="period-review-breakdown"><h4>${esc(category)}</h4><ul>${rows}</ul></div>`;
 }).join("");
}
function periodReviewCards(entries,showPeriod=true){
 if(!entries.length)return '<div class="empty compact-empty">この期間の振り返りはまだありません。</div>';
 return entries.map(entry=>`<article class="card period-review-note">
  <div class="section-title">
   <div>${showPeriod?`<strong>${esc(periodReviewLabel(entry.reviewPeriod))}</strong>`:""}
    <p class="period-review-meta">記入 ${esc(dateKey(entry.createdAt))}</p></div>
   <div class="button-row period-review-note-actions">
    <button type="button" class="secondary-button" data-edit-period-review="${esc(entry.id)}">編集</button>
   </div>
  </div>
  <p class="journal-text">${esc(entry.text)}</p>
 </article>`).join("");
}
function setupReviewCarousel(carousel,previousSlide){
 const track=carousel.querySelector(".period-review-track");
 const slides=[...track.children];
 const previous=carousel.querySelector("[data-review-slide-previous]");
 const next=carousel.querySelector("[data-review-slide-next]");
 const status=carousel.querySelector("[data-review-slide-count]");
 const offset=slide=>slide.offsetLeft-slides[0].offsetLeft;
 let active=Math.max(0,slides.findIndex(slide=>slide.dataset.reviewSlide===previousSlide));

 function setActive(index){
  active=index;
  carousel.dataset.activeSlide=slides[active].dataset.reviewSlide;
  status.textContent=`${active+1} / ${slides.length}`;
  previous.disabled=active===0;
  next.disabled=active===slides.length-1;
 }
 function step(amount){
  const slide=slides[active+amount];
  if(!slide)return;
  const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  track.scrollTo({left:offset(slide),behavior:reducedMotion?"auto":"smooth"});
 }
 track.scrollLeft=offset(slides[active]);
 setActive(active);
 track.addEventListener("scroll",()=>{
  let closest=0;
  for(let index=1;index<slides.length;index++){
   if(Math.abs(offset(slides[index])-track.scrollLeft)<Math.abs(offset(slides[closest])-track.scrollLeft))closest=index;
  }
  if(closest!==active)setActive(closest);
 },{passive:true});
 previous.onclick=()=>step(-1);
 next.onclick=()=>step(1);
}

function renderReviewCarousel(period,title,slides){
 const details=$("#journalPeriodDetails");
 const key=`${period.unit}:${period.start}`;
 const current=details.querySelector("[data-review-carousel]");
 const previousSlide=current?.dataset.reviewCarousel===key?current.dataset.activeSlide:"";
 const multiple=slides.length>1;
 const cards=slides.map(slide=>`<article class="card period-review-slide" data-review-slide="${esc(slide.key)}">${slide.html}</article>`).join("");
 details.innerHTML=`<section class="task-section period-review-carousel" data-review-carousel="${esc(key)}" aria-labelledby="periodReviewCarouselHeading">
  <div class="section-title period-review-carousel-heading">
   <h2 id="periodReviewCarouselHeading">${esc(title)}</h2>
   <div class="period-review-slide-controls"${multiple?"":" hidden"}>
    <button class="secondary-button" type="button" data-review-slide-previous aria-controls="periodReviewTrack" disabled>前へ</button>
    <span class="count" data-review-slide-count role="status">1 / ${slides.length}</span>
    <button class="secondary-button" type="button" data-review-slide-next aria-controls="periodReviewTrack">次へ</button>
   </div>
  </div>
  ${slides.length?`<div id="periodReviewTrack" class="period-review-track"${multiple?' tabindex="0" aria-labelledby="periodReviewCarouselHeading"':""}>${cards}</div>`:'<div class="empty compact-empty">この期間の振り返りはまだありません。</div>'}
 </section>`;
 const carousel=details.querySelector("[data-review-carousel]");
 if(multiple&&carousel)setupReviewCarousel(carousel,previousSlide);
}

function monthlyReviewSlides(period){
 const weeks=new Map();
 for(const entry of periodReviews(period,"week")){
  const {start,end}=entry.reviewPeriod;
  const key=`${start}:${end}`;
  if(!weeks.has(key))weeks.set(key,[]);
  weeks.get(key).push(entry);
 }
 return [...weeks.keys()].sort().map(key=>{
  const entries=weeks.get(key),week=entries[0].reviewPeriod;
  return {key,html:`<div class="section-title period-review-slide-heading">
   <h3>${esc(periodReviewLabel(week))}</h3>
   <button type="button" class="secondary-button" data-open-review-week="${esc(week.start)}">週を開く</button>
  </div><div class="stack">${periodReviewCards(entries,false)}</div>`};
 });
}
function renderPeriodReview(){
 const period=selectedReviewPeriod(),today=currentDay(),week=period.unit==="week";
 $("#reviewCurrentPeriod").textContent=week?"今週":"今月";
 $("#reviewPreviousPeriod").textContent=week?"先週":"先月";
 $("#reviewPeriodForward").disabled=period.end>=today;
 $("#reviewPeriodTitle").textContent=periodReviewLabel(period);
 $("#periodNotesHeading").textContent=week?"週の振り返り":"月の振り返り";
 $("#journalPeriodNotes").innerHTML=periodReviewCards(periodReviews(period));

 const stats=periodReviewStats(period);
 const themeRows=stats.themes.map(({theme,days})=>`<li><strong>${esc(theme?.name||"削除済みの継続テーマ")}</strong><span>${days}日</span></li>`).join("");
 const focuses=week?[]:db.monthlyFocuses.filter(focus=>isLive(focus)&&focus.monthKey===period.start.slice(0,7));
 const context=week
  ?`<h3>継続テーマ</h3>${themeRows?`<ul class="period-review-list">${themeRows}</ul>`:'<p class="meta">この週の継続テーマの記録はまだありません。</p>'}`
  :`<h3>月のフォーカス</h3>${focuses.length?`<ul>${focuses.map(focus=>`<li><strong>${esc(focusTargetName(focus)||"削除済みの対象")}</strong>${focus.intention?`<p>${esc(focus.intention)}</p>`:""}</li>`).join("")}</ul>`:'<p class="meta">この月のフォーカスは設定されていません。</p>'}
    <h3>カテゴリ・プロジェクトごとの実績</h3>${reviewBreakdownHtml(stats)}`;
 $("#journalPeriodSummary").innerHTML=`<section class="card period-review-summary"><h2>この期間の実績</h2><p>完了タスク <strong>${stats.tasks.length}件</strong></p>${context}</section>`;

 if(!week){
  renderReviewCarousel(period,"この月に重なる週の振り返り",monthlyReviewSlides(period));
  return;
 }
 const days=[];
 for(let day=period.start;day<=period.end&&day<=today;day=addDays(day,1)){
  const rows=dailyRecords(day,{includeTodayActivity:true});
  const date=new Date(day+"T12:00:00").toLocaleDateString("ja-JP",{month:"short",day:"numeric",weekday:"short"});
  days.push({key:day,html:`<div class="section-title period-review-slide-heading">
   <div><h3>${esc(date)}</h3><span class="count">${rows.length}件</span></div>
   <button type="button" class="secondary-button" data-open-journal-day="${day}">日記を開く</button>
  </div>
  <div class="daily-record-list">${rows.map(row=>row.html).join("")||'<p class="meta">この日の記録はありません。</p>'}</div>`});
 }
 renderReviewCarousel(period,"日ごとの記録",days);
}
function renderProjects(){for(const kind of ["categories","projects"]){const singular=kind==="categories"?"category":"project";$("#"+singular+"List").innerHTML=db[kind].filter(isLive).map(x=>`<span class="chip">${esc(x.name)}<button data-action="rename-class" data-kind="${kind}" data-id="${x.id}" title="名前を変更">✎</button><button data-action="delete-class" data-kind="${kind}" data-id="${x.id}" title="解除して削除">×</button></span>`).join("")||"<span class='meta'>まだありません</span>"}const currentCategory=$("#themeCategory")?.value||"",currentProject=$("#themeProject")?.value||"";$("#themeCategory").innerHTML=options("categories",currentCategory);$("#themeProject").innerHTML=projectOptions(currentCategory,currentProject);const frequencyLabels={daily:"毎日",weekdays:"曜日指定",weekly:"週に数回",focus:"フォーカス中",manual:"手動"};$("#themeList").innerHTML=db.themes.filter(isLive).map(t=>{const checks=db.themeChecks.filter(check=>isLive(check)&&check.themeId===t.id).sort((a,b)=>b.businessDate.localeCompare(a.businessDate)),last=checks[0],context=themeContext(t);return `<article class="theme-admin-row theme-card ${t.active?"":"ended"}" data-theme-id="${t.id}"><button class="theme-card-open" data-action="edit-theme" data-id="${t.id}"><strong>${esc(t.name)}</strong><small>${[...context,frequencyLabels[t.frequency],last?"最終 "+last.businessDate:"記録なし",t.active?"":"終了中"].filter(Boolean).map(esc).join("・")}</small>${t.description?`<span>${esc(t.description)}</span>`:""}</button><button class="secondary-button compact-button" data-action="edit-theme" data-id="${t.id}">カードを開く</button></article>`}).join("")||"<div class='empty'>まだありません。</div>";const tasks=db.tasks.filter(t=>approved(t)&&t.status!=="done");$("#classificationCount").textContent=tasks.length+"件";$("#classificationTasks").innerHTML=tasks.length?tasks.map(t=>`<article class="classification-card card" data-task-id="${t.id}"><p class="item-title">${esc(t.title)}</p><div class="two-columns"><label>カテゴリ<select data-field="categoryId">${options("categories",t.categoryId)}</select></label><label>プロジェクト<select data-field="projectId">${projectOptions(t.categoryId,t.projectId)}</select></label></div></article>`).join(""):"<div class='empty'>整理する未完了タスクはありません。</div>"}
function renderRecurringRules(){const rows=db.recurringRules.filter(isLive);const labels={daily:"毎日",weekly:"毎週",monthly:"毎月",interval:"日ごと"};$("#recurringRuleList").innerHTML=rows.length?rows.map(rule=>{let schedule=labels[rule.frequency];if(rule.frequency==="weekly")schedule+=`（${rule.daysOfWeek.map(day=>"日月火水木金土"[day]).join("・")}）`;if(rule.frequency==="monthly")schedule+=` ${rule.dayOfMonth}日`;if(rule.frequency==="interval")schedule=`${rule.interval}日ごと`;const context=[nameOf("categories",rule.categoryId,true),nameOf("projects",rule.projectId,true)].filter(Boolean);return `<article class="item" data-rule-id="${rule.id}"><div class="item-body"><p class="item-title">${esc(rule.title)}</p><div class="meta"><span>${schedule}</span><span>${rule.startDate}から</span>${context.map(value=>`<span>${esc(value)}</span>`).join("")}${rule.active?"":"<span>停止中</span>"}</div></div><div class="button-row"><button class="more" data-action="edit-recurring">編集</button><button class="secondary-button" data-action="toggle-recurring">${rule.active?"停止":"再開"}</button></div></article>`}).join(""):"<div class='empty'>繰り返し設定はありません。</div>"}
function recurrenceLabel(task){const recurrence=task.pendingRecurrence||db.recurringRules.find(item=>isLive(item)&&item.id===task.recurrenceRuleId);if(!recurrence)return "";const frequency={daily:"毎日",weekly:"毎週",monthly:"毎月",interval:`${recurrence.interval||1}日ごと`}[recurrence.frequency]||"繰り返し";return `繰り返し：${frequency}`}
const pendingTask=t=>isLive(t)&&t.approvalStatus==="pending";
const destinationChange=c=>["destination","projectId","categoryId"].includes(c.field);
const projectProposal=c=>c.field==="projectProposal";
const projectProposalDrafts=new Map();
const pendingChangeFields=new Set(["description","startDate","dueDate","priority","estimateMinutes","todayDate","weekStatusKey","monthStatusKey"]);
function pendingTaskHtml(t){
 const wish=t.recordKind==="wish";
 const details=wish?[nameOf("wishLists",t.wishListId)||"リスト未設定"]:[
  t.startDate?`開始 ${t.startDate}`:"",t.dueDate?`期限 ${t.dueDate}`:"",
  t.priority&&t.priority!=="none"?`優先度 ${t.priority}`:"",t.estimateMinutes?`見積 ${t.estimateMinutes}分`:"",recurrenceLabel(t)
 ];
 return `<article class="item" data-task-id="${esc(t.id)}"><div class="item-body"><p class="item-title">${esc(t.title)}</p><div class="meta"><span>${wish?"新規Wish":"新規タスク"}</span>${metaFor(t)}${details.filter(Boolean).map(value=>`<span>${esc(value)}</span>`).join("")}</div></div><div class="button-row"><button class="secondary-button" data-action="edit-pending">編集</button><button class="secondary-button" data-action="approve-pending">承認</button><button class="more danger" data-action="reject-pending">削除</button></div></article>`;
}
function changeValueLabel(field,value){if(field==="categoryId")return nameOf("categories",value)||"指定なし";if(field==="projectId")return nameOf("projects",value)||"指定なし";if(field==="priority")return ({none:"指定なし",low:"低",medium:"中",high:"高",urgent:"至急"})[value]||"指定なし";if(field==="estimateMinutes")return value?value+"分":"指定なし";if(["weekStatusKey","monthStatusKey"].includes(field))return value?"チェックあり":"チェックなし";return value||"指定なし"}
function pendingChangeDestination(change,task){
 if(change.field==="destination")return change.toValue||{};
 if(change.field==="projectId"){
  const projectId=change.toValue||"";
  return {projectId,categoryId:projectId?(itemOf("projects",projectId)?.categoryId||""):(task?.categoryId||"")};
 }
 const categoryId=change.toValue||"";
 const project=itemOf("projects",task?.projectId);
 return {categoryId,projectId:project&&(project.categoryId||"")===categoryId?project.id:""};
}
function destinationLabel({categoryId,projectId}={}){
 return [categoryId&&(nameOf("categories",categoryId)||"削除済みカテゴリ"),projectId&&(nameOf("projects",projectId)||"削除済みプロジェクト")].filter(Boolean).join(" / ")||"指定なし";
}
function pendingChangeHtml(c){
 const task=db.tasks.find(t=>t.id===c.taskId&&isLive(t));
 const move=destinationChange(c);
 const labels={description:"詳細",startDate:"とりかかり日",dueDate:"締め切り日",priority:"優先順位",estimateMinutes:"見積もり時間",todayDate:"日の予定",weekStatusKey:"週の予定",monthStatusKey:"月の予定"};
 const from=move?destinationLabel(task):changeValueLabel(c.field,c.fromValue);
 const to=move?destinationLabel(pendingChangeDestination(c,task)):changeValueLabel(c.field,c.toValue);
 return `<article class="item" data-change-id="${esc(c.id)}"><div class="item-body"><p class="item-title">${esc(task?.title||"対象タスクなし")}</p><div class="meta"><span>変更提案</span><span>${esc(move?"登録先":labels[c.field]||c.field)}：${esc(from)} → ${esc(to)}</span></div></div><div class="button-row">${move&&task?'<button class="secondary-button" data-action="edit-change">編集</button>':""}<button class="secondary-button" data-action="approve-change">承認</button><button class="more danger" data-action="reject-change">削除</button></div></article>`;
}
function projectProposalCandidate(candidate,projectId){
 const task=itemOf("tasks",candidate.taskId);
 if(!task||!approved(task))return {task,unavailable:"対象タスクを確認できません"};
 if(projectId&&task.projectId===projectId)return {task,unavailable:"登録済み"};
 if((task.projectId||"")!==candidate.projectId||(task.categoryId||"")!==candidate.categoryId){
  return {task,unavailable:"提案後に所属が変わりました"};
 }
 return {task,unavailable:""};
}
function projectProposalHtml(proposal){
 const {destination,candidates}=proposal.toValue;
 const existing=destination.mode==="existing";
 const target=existing?liveClassification("projects",destination.projectId):null;
 const draft=projectProposalDrafts.get(proposal.id);
 const name=draft?.name??destination.name??"";
 const categoryId=draft?.categoryId??destination.categoryId??"";
 const targetLabel=existing?destinationLabel({categoryId:target?.categoryId,projectId:destination.projectId}):"新規プロジェクト";
 let selectedCount=0;
 const rows=candidates.map(candidate=>{
  const {task,unavailable}=projectProposalCandidate(candidate,destination.projectId);
  const checked=!unavailable&&draft?.selected.has(candidate.taskId);
  if(checked)selectedCount++;
  return `<label class="project-assignment-row">
   <input type="checkbox" name="taskId" value="${esc(candidate.taskId)}" ${checked?"checked":""} ${unavailable?"disabled":""}>
   <span><strong>${esc(task?.title||candidate.title)}</strong>
    <small>現在の所属　${esc(destinationLabel(task||candidate))}${task?.status==="done"?" ・ 完了済み":""}</small>
    <small>${esc(candidate.reason)}</small>${unavailable?`<small>${esc(unavailable)}</small>`:""}
   </span>
  </label>`;
 }).join("");
 return `<form class="card project-proposal-card" data-project-proposal-id="${esc(proposal.id)}">
  <h3>プロジェクトへの登録提案</h3>
  <p class="project-proposal-destination">${esc(targetLabel)}</p>
  ${existing?"":`<div class="two-columns">
   <label>プロジェクト名<input name="name" value="${esc(name)}" maxlength="100" required></label>
   <label>親カテゴリ<select name="categoryId">${options("categories",categoryId)}</select></label>
  </div>`}
  <fieldset class="project-proposal-candidates"><legend>登録するタスクを選ぶ</legend><div class="stack">${rows}</div></fieldset>
  <p class="project-proposal-message" role="status">${esc(draft?.message||(existing&&!target?"登録先のプロジェクトが見つかりません。":""))}</p>
  <div class="button-row project-proposal-actions">
   <button class="more danger" type="submit" value="reject" formnovalidate ${draft?.busy?"disabled":""}>提案を取り消す</button>
   <button class="primary-button" type="submit" value="approve" ${!selectedCount||existing&&!target||draft?.busy?"disabled":""}>選んだタスクを承認</button>
  </div>
 </form>`;
}
function renderPending(){
 const tasks=db.tasks.filter(pendingTask),changes=db.aiChanges.filter(c=>c.status==="pending"),count=tasks.length+changes.length;
 $("#inboxBadge").hidden=!count;
 $("#inboxBadge").textContent=count;
 $("#approveAll").disabled=!tasks.length&&!changes.some(change=>!projectProposal(change));
 const pendingIds=new Set(changes.filter(projectProposal).map(change=>change.id));
 for(const draftId of projectProposalDrafts.keys())if(!pendingIds.has(draftId))projectProposalDrafts.delete(draftId);
 $("#pendingItems").innerHTML=count?[...tasks.map(pendingTaskHtml),...changes.map(change=>projectProposal(change)?projectProposalHtml(change):pendingChangeHtml(change))].join(""):"<div class='empty'>未承認の項目はありません。</div>";
}
function liveClassification(kind,id){
 return id?db[kind].find(item=>item.id===id&&isLive(item)):null;
}
function currentDestination({categoryId="",projectId=""}){
 const project=liveClassification("projects",projectId);
 if(projectId&&!project)return null;
 const parentId=project?(project.categoryId||""):categoryId;
 if(parentId&&!liveClassification("categories",parentId))return null;
 return {categoryId:parentId,projectId};
}
function pendingWishFields(wishListId){
 return {recordKind:"wish",wishListId,todayDate:null,startDate:null,dueDate:null,recurrenceRuleId:null,occurrenceDate:null,pendingRecurrence:null};
}
function approvePendingTask(task){
 const destination=currentDestination(task);
 if(!destination)return false;
 if(task.recordKind==="wish"){
  const wishListId=liveClassification("wishLists",task.wishListId)?.id||"";
  trackTaskPlanChange(task,null);
  Data.updateTask(task,{...destination,...pendingWishFields(wishListId),approvalStatus:"approved",status:"open",completedAt:null},"user");
  return true;
 }
 const today=currentDay();
 let rule=null;
 if(task.pendingRecurrence){
  rule=Data.normalizeRecurringRule({id:uid(),title:task.title,description:task.description,...destination,priority:task.priority,estimateMinutes:task.estimateMinutes,...task.pendingRecurrence,approvalStatus:"approved",source:"ai",updatedBy:"user",createdAt:now(),updatedAt:now()});
  db.recurringRules.push(rule);
 }
 trackTaskPlanChange(task,today);
 Data.updateTask(task,{...destination,wishListId:"",approvalStatus:"approved",status:"open",completedAt:null,todayDate:today,recurrenceRuleId:rule?.id||task.recurrenceRuleId,occurrenceDate:rule?today:task.occurrenceDate,pendingRecurrence:null},"user");
 Data.generateDueTasks(db,currentDay());
 return true;
}
function approvePendingChange(change){
 if(projectProposal(change))return false;
 const task=db.tasks.find(t=>t.id===change.taskId&&isLive(t)&&!pendingTask(t));
 if(!task)return false;
 if(destinationChange(change)){
  const destination=currentDestination(pendingChangeDestination(change,task));
  if(!destination)return false;
  Data.updateTask(task,destination,"ai");
 }else{
  if(!pendingChangeFields.has(change.field)||(task.recordKind==="wish"&&["todayDate","startDate","dueDate"].includes(change.field)))return false;
  if(change.field==="todayDate")trackTaskPlanChange(task,change.toValue);
  Data.updateTask(task,{[change.field]:change.toValue},"ai");
 }
 change.status="approved";
 return true;
}
function rejectPendingTask(task){Data.updateTask(task,{deletedAt:now(),pendingRecurrence:null},"user")}
function updatePendingEditorKind(){
 const dialog=$("#pendingEditor"),wish=!dialog.dataset.changeId&&$("#pendingRecordKind").value==="wish";
 $("#pendingWishListField").hidden=!wish;
 $("#pendingWishConversionNote").hidden=!(wish&&dialog.dataset.hasTaskSettings==="true");
}
function openPendingEditor(task,change){
 const dialog=$("#pendingEditor");
 const {categoryId,projectId}=change?pendingChangeDestination(change,task):task;
 const project=liveClassification("projects",projectId);
 dialog.dataset.taskId=task.id;
 dialog.dataset.changeId=change?.id||"";
 dialog.dataset.hasTaskSettings=String(Boolean(task.startDate||task.dueDate||task.pendingRecurrence));
 $("#pendingEditorTitle").textContent=task.title;
 $("#pendingKindField").hidden=Boolean(change);
 $("#pendingRecordKind").value=task.recordKind==="wish"?"wish":"task";
 $("#pendingCategory").innerHTML=options("categories",project?(project.categoryId||""):categoryId);
 $("#pendingProject").innerHTML=projectOptions($("#pendingCategory").value,project?.id||"");
 $("#pendingWishList").innerHTML=wishListOptions(task.wishListId);
 updatePendingEditorKind();
 dialog.showModal();
}

function readProjectProposalDraft(form){
 const id=form.dataset.projectProposalId;
 const draft=projectProposalDrafts.get(id)||{};
 draft.selected=new Set([...form.querySelectorAll('input[name="taskId"]:checked:enabled')].map(input=>input.value));
 draft.name=form.elements.namedItem("name")?.value;
 draft.categoryId=form.elements.namedItem("categoryId")?.value;
 projectProposalDrafts.set(id,draft);
 return draft;
}
function updateProjectProposalActions(form,draft){
 const proposal=itemOf("aiChanges",form.dataset.projectProposalId);
 const projectId=proposal?.toValue?.destination?.projectId;
 const canApprove=Boolean(proposal&&draft.selected.size&&(!projectId||liveClassification("projects",projectId)));
 form.querySelector('button[value="approve"]').disabled=Boolean(draft.busy)||!canApprove;
 form.querySelector('button[value="reject"]').disabled=Boolean(draft.busy);
}
async function reviewProjectProposal(event){
 const form=event.target.closest("[data-project-proposal-id]");
 if(!form)return;
 event.preventDefault();
 const proposal=itemOf("aiChanges",form.dataset.projectProposalId);
 if(!proposal||proposal.status!=="pending"||!projectProposal(proposal))return;
 const draft=readProjectProposalDraft(form);
 const rejecting=event.submitter?.value==="reject";
 if(draft.busy||(!rejecting&&!draft.selected.size))return;
 draft.busy=true;
 updateProjectProposalActions(form,draft);
 const status=form.querySelector(".project-proposal-message");
 status.textContent="反映中…";
 try{
  const fresh=await Data.repository.reviewProjectProposal(proposal.id,rejecting?null:[...draft.selected],draft);
  if(!fresh)throw new Error("SIMPLESTEP_BROWSER_SESSION_REQUIRED");
  draft.busy=false;
  db=fresh;
  renderAll();
 }catch(error){
  const messages={
   SIMPLESTEP_TASKS_CHANGED:"候補の所属や状態が変わりました。登録先を確認して、選び直してください。",
   SIMPLESTEP_DESTINATION_MISSING:"登録先のプロジェクトまたはカテゴリが見つかりません。",
   SIMPLESTEP_DUPLICATE_PROJECT:"同じ名前のプロジェクトがあります。名前を変更してください。",
   SIMPLESTEP_INVALID_NAME:"プロジェクト名を1〜100文字で入力してください。",
   SIMPLESTEP_BROWSER_SESSION_REQUIRED:"SimpleStepにログインしてから操作してください。"
  };
  draft.message=messages[error.message]||"反映結果を確認できませんでした。もう一度お試しください。";
  draft.busy=false;
  if(["SIMPLESTEP_TASKS_CHANGED","SIMPLESTEP_DESTINATION_MISSING","SIMPLESTEP_PROPOSAL_MISSING"].includes(error.message)){
   const fresh=await Data.repository.refresh().catch(()=>null);
   if(fresh){db=fresh;renderAll();return;}
  }
  status.textContent=draft.message;
  updateProjectProposalActions(form,draft);
 }
}

function renderDeleted(){const rows=[...db.tasks.filter(x=>x.deletedAt).map(x=>({...x,kind:"task",label:x.title,kindLabel:x.recordKind==="wish"?"Wish":"タスク"})),...db.journals.filter(x=>x.deletedAt).map(x=>({...x,kind:"journal",label:x.text,kindLabel:ActivityLog.isEntry(x)?"行動ログ":x.reviewPeriod?"振り返り":"日記"})),...db.contextNotes.filter(x=>x.deletedAt).map(x=>({...x,kind:"contextNote",label:x.text,kindLabel:"メモ"}))].sort((a,b)=>b.deletedAt.localeCompare(a.deletedAt));$("#deletedItems").innerHTML=rows.length?rows.map(x=>`<article class="item" data-id="${x.id}" data-kind="${x.kind}"><div class="item-body"><p class="item-title">${esc(x.label)}</p><div class="meta"><span>${x.kindLabel}</span></div></div><div class="button-row"><button class="secondary-button" data-action="restore">復元</button><button class="more danger" data-action="purge">完全削除</button></div></article>`).join(""):"<div class='empty'>削除済みの記録はありません。</div>";$("#purgeAllDeleted").disabled=!rows.length}
function orderButtons(kind,item,index,total){return `<div class="order-buttons"><button type="button" class="more" data-action="move-display-up" data-kind="${kind}" data-id="${item.id}" ${index===0?"disabled":""} aria-label="上へ">↑</button><button type="button" class="more" data-action="move-display-down" data-kind="${kind}" data-id="${item.id}" ${index===total-1?"disabled":""} aria-label="下へ">↓</button></div>`}
function renderClassificationOrderSettings(){const root=$("#classificationOrderSettings");if(!root)return;const categories=orderedCategories(),categoryRows=categories.map((category,index)=>{const projects=orderedProjects(category.id);return `<section class="classification-order-group"><div class="classification-order-row category-order-row"><strong>${esc(category.name)}</strong>${orderButtons("categories",category,index,categories.length)}</div>${projects.length?`<div class="project-order-list">${projects.map((project,projectIndex)=>`<div class="classification-order-row"><span>${esc(project.name)}</span>${orderButtons("projects",project,projectIndex,projects.length)}</div>`).join("")}</div>`:'<small>所属プロジェクトなし</small>'}</section>`}).join(""),uncategorized=orderedProjects("");root.innerHTML=`<h3>カテゴリ</h3>${categoryRows||'<div class="empty compact-empty">カテゴリはありません。</div>'}<section class="classification-order-group"><div class="classification-order-row category-order-row"><strong>カテゴリなし</strong></div>${uncategorized.length?`<div class="project-order-list">${uncategorized.map((project,index)=>`<div class="classification-order-row"><span>${esc(project.name)}</span>${orderButtons("projects",project,index,uncategorized.length)}</div>`).join("")}</div>`:'<small>所属プロジェクトなし</small>'}</section>`}
function renderSettings(){$("#weekStartsOn").value=String(db.settings.weekStartsOn);$("#dayRolloverTime").value=db.settings.dayRolloverTime;renderClassificationOrderSettings()}
function patrolPlaces(activeOnly=false){return db.patrolPlaces.filter(p=>isLive(p)&&(!activeOnly||p.active)).sort((a,b)=>(a.order||0)-(b.order||0))}
function patrolCheck(placeId,day){return db.patrolChecks.find(c=>c.patrolPlaceId===placeId&&c.businessDate===day)}
function patrolLastDay(place){const checked=db.patrolChecks.filter(c=>c.patrolPlaceId===place.id&&c.checked).sort((a,b)=>b.businessDate.localeCompare(a.businessDate))[0];return checked?.businessDate||Data.businessDateKey(db.settings,new Date(place.createdAt))}
function patrolStaleDays(place){return Math.max(0,dayDiff(patrolLastDay(place),currentDay()))}
function patrolTrackerHtml(start,places,editable=false){const today=currentDay(),days=Array.from({length:7},(_,i)=>addDays(start,i)),names=["日","月","火","水","木","金","土"];return `<div class="patrol-grid"><div class="patrol-grid-corner">巡回場所</div>${days.map(day=>{const d=new Date(day+"T12:00:00");return `<div class="patrol-day-head ${day===today?"today":""}"><span>${names[d.getDay()]}</span><small>${d.getDate()}</small></div>`}).join("")}${places.map(place=>{const stale=patrolStaleDays(place)>=3&&!patrolCheck(place.id,today)?.checked,createdDay=Data.businessDateKey(db.settings,new Date(place.createdAt));return `<div class="patrol-place-name ${stale?"stale":""}"><span>${esc(place.name)}</span><small>${stale?`最終${patrolStaleDays(place)}日前`:""}</small></div>${days.map(day=>{const check=patrolCheck(place.id,day),future=day>today,before=day<createdDay,state=check?.checked?"done":future||before?"future":"miss",late=Boolean(check?.checked&&check.backfilled),label=check?.checked?(late?"後から記録 ":"")+new Date(check.checkedAt).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"}):before?"登録前":future?"未来":"未確認",content=state==="done"?(late?"✓*":"✓"):state==="miss"?"○":"·",classes=`patrol-cell ${state} ${late?"backfilled":""} ${day===today?"today":""}`;return editable&&!future&&!before?`<button type="button" class="${classes}" data-action="toggle-patrol-date" data-id="${place.id}" data-day="${day}" title="${esc(day+" "+label)}">${content}</button>`:`<div class="${classes}" title="${esc(day+" "+label)}">${content}</div>`}).join("")}`}).join("")}</div>`}
function renderPatrol(){const day=modeDay(),active=patrolPlaces(true),done=active.filter(place=>patrolCheck(place.id,day)?.checked).length;$("#patrolTodayCount").textContent=`${done}/${active.length}`;$("#patrolTodayList").innerHTML=active.length?active.map(place=>{const check=patrolCheck(place.id,day),checked=check?.checked,stale=patrolStaleDays(place)>=3&&!checked;return `<button class="patrol-check-row ${checked?"checked":""} ${stale?"stale":""}" data-action="toggle-patrol" data-id="${place.id}"><span class="patrol-check-mark">${checked?"✓":""}</span><strong>${esc(place.name)}</strong><small>${checked?new Date(check.checkedAt).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit"}):stale?`最終${patrolStaleDays(place)}日前`:"未確認"}</small></button>`}).join(""):"<div class='empty compact-empty'>巡回管理から巡回場所を追加できます。</div>";$("#capture .patrol-today h2").textContent=completionDateMode==="yesterday"?`昨日の巡回（${day}）`:"今日の巡回";$("#patrolWeekTracker").innerHTML=active.length?patrolTrackerHtml(currentWeek(),active):"<div class='empty compact-empty'>巡回場所はまだありません。</div>"}
function renderPatrolManage(){if(!patrolHistoryWeek)patrolHistoryWeek=currentWeek();const places=patrolPlaces(),start=patrolHistoryWeek,end=addDays(start,6);$("#patrolHistoryTitle").textContent=`${Number(start.slice(5,7))}/${Number(start.slice(8))}～${Number(end.slice(5,7))}/${Number(end.slice(8))}`;$("#nextPatrolWeek").disabled=start>=currentWeek();$("#patrolHistoryTracker").innerHTML=places.length?patrolTrackerHtml(start,places,true)+"<small class='patrol-backfill-note'>* 後から記録したチェック</small>":"<div class='empty compact-empty'>巡回場所はまだありません。</div>";$("#patrolPlaceList").innerHTML=places.length?places.map((place,index)=>{const hasHistory=db.patrolChecks.some(c=>c.patrolPlaceId===place.id);return `<article class="item patrol-place-admin ${place.active?"":"ended"}" data-patrol-id="${place.id}"><div class="item-body"><p class="item-title">${esc(place.name)}</p><div class="meta"><span>${place.active?"使用中":"使用終了"}</span></div></div><div class="button-row"><button class="more" data-action="move-patrol-up" ${index===0?"disabled":""}>↑</button><button class="more" data-action="move-patrol-down" ${index===places.length-1?"disabled":""}>↓</button><button class="more" data-action="rename-patrol">編集</button><button class="secondary-button" data-action="toggle-patrol-active">${place.active?"終了":"再開"}</button>${hasHistory?"":'<button class="more danger" data-action="delete-patrol">削除</button>'}</div></article>`}).join(""):"<div class='empty'>巡回場所はまだありません。</div>"}
function sortRecordsNewest(){for(const kind of ["tasks","journals","categories","projects","themes","recurringRules","routines","aiChanges"]){db[kind].sort(newestFirst)}}
function moveTaskSaveButtonToTop(){const heading=$("#taskEditor .dialog-heading"),save=$("#saveTaskEditor"),close=heading?.querySelector('[value="cancel"]');if(heading&&save&&close&&save.parentElement!==heading)heading.insertBefore(save,close)}
function enhanceRecurringDeletion(){for(const row of $$("#recurringRuleList [data-rule-id]")){if(row.querySelector('[data-action="delete-recurring"]'))continue;const button=document.createElement("button");button.type="button";button.className="more danger";button.dataset.action="delete-recurring";button.textContent="削除";row.querySelector(".button-row")?.append(button)}}
function setupProjectViews(){const page=$("#projects");if(!page||$("#projectViewTabs"))return;const heading=page.querySelector(".page-heading"),tabs=document.createElement("div"),browse=document.createElement("div"),categories=document.createElement("div"),manage=document.createElement("div");tabs.id="projectViewTabs";tabs.className="project-subnav";tabs.innerHTML='<button class="project-view-button active" data-project-view="browse">一覧</button><button class="project-view-button" data-project-view="manage">登録・設定</button>';browse.id="projectBrowseView";categories.id="categoryBrowseView";categories.hidden=true;manage.id="projectManageView";manage.hidden=true;while(heading.nextSibling)manage.append(heading.nextSibling);heading.after(tabs,browse,categories,manage)}
function renderProjectBrowser(){const view=$("#projectBrowseView");if(!view)return;const projects=newest(db.projects.filter(isLive));if(selectedProjectId&&!projects.some(p=>p.id===selectedProjectId))selectedProjectId="";if(!selectedProjectId){view.innerHTML=projects.length?`<div class="project-card-grid">${projects.map(p=>{const tasks=db.tasks.filter(t=>approved(t)&&t.projectId===p.id),open=tasks.filter(t=>t.status!=="done").length,done=tasks.filter(t=>t.status==="done").length,last=newest(tasks)[0];return `<button class="project-summary-card card" data-action="open-project" data-id="${p.id}"><strong>${esc(p.name)}</strong><span>未完了 ${open}件・完了 ${done}件</span><small>${last?"最終登録 "+new Date(last.createdAt).toLocaleDateString("ja-JP"):"タスク未登録"}</small></button>`}).join("")}</div>`:'<div class="empty">プロジェクトはまだありません。<button class="secondary-button" data-project-view="manage">最初のプロジェクトを登録する</button></div>';return}const project=projects.find(p=>p.id===selectedProjectId),tasks=newest(db.tasks.filter(t=>approved(t)&&t.projectId===selectedProjectId)),open=tasks.filter(t=>t.status!=="done"),done=tasks.filter(t=>t.status==="done");view.innerHTML=`<div class="project-detail-heading"><button class="secondary-button" data-action="back-projects">← 一覧へ戻る</button><h2>${esc(project.name)}</h2><span class="count">${tasks.length}件</span></div><section class="task-section"><div class="section-title"><h2>未完了</h2><span class="count">${open.length}件</span></div><div class="stack">${open.length?open.map(openTaskRow).join(""):"<div class='empty'>未完了タスクはありません。</div>"}</div></section><section class="task-section"><div class="section-title"><h2>完了</h2><span class="count">${done.length}件</span></div><div class="stack">${done.length?done.map(t=>taskHtml(t,{review:true})).join(""):"<div class='empty'>完了タスクはありません。</div>"}</div></section>`}
function renderCategoryBrowser(){const view=$("#categoryBrowseView");if(!view)return;const categories=newest(db.categories.filter(isLive));if(selectedCategoryId&&!categories.some(c=>c.id===selectedCategoryId))selectedCategoryId="";if(!selectedCategoryId){view.innerHTML=categories.length?`<div class="project-card-grid">${categories.map(c=>{const tasks=db.tasks.filter(t=>approved(t)&&t.categoryId===c.id),open=tasks.filter(t=>t.status!=="done").length,done=tasks.filter(t=>t.status==="done").length,last=newest(tasks)[0];return `<button class="project-summary-card card" data-action="open-category" data-id="${c.id}"><strong>${esc(c.name)}</strong><span>未完了 ${open}件・完了 ${done}件</span><small>${last?"最終登録 "+new Date(last.createdAt).toLocaleDateString("ja-JP"):"タスク未登録"}</small></button>`}).join("")}</div>`:'<div class="empty">カテゴリはまだありません。<button class="secondary-button" data-project-view="manage">最初のカテゴリを登録する</button></div>';return}const category=categories.find(c=>c.id===selectedCategoryId),tasks=newest(db.tasks.filter(t=>approved(t)&&t.categoryId===selectedCategoryId)),open=tasks.filter(t=>t.status!=="done"),done=tasks.filter(t=>t.status==="done"),withoutProject=tasks.filter(t=>!t.projectId).length;view.innerHTML=`<div class="project-detail-heading"><button class="secondary-button" data-action="back-categories">← 一覧へ戻る</button><h2>${esc(category.name)}</h2><span class="count">${tasks.length}件（プロジェクトなし ${withoutProject}件）</span></div><section class="task-section"><div class="section-title"><h2>未完了</h2><span class="count">${open.length}件</span></div><div class="stack">${open.length?open.map(openTaskRow).join(""):"<div class='empty'>未完了タスクはありません。</div>"}</div></section><section class="task-section"><div class="section-title"><h2>完了</h2><span class="count">${done.length}件</span></div><div class="stack">${done.length?done.map(t=>taskHtml(t,{review:true})).join(""):"<div class='empty'>完了タスクはありません。</div>"}</div></section>`}
function renderCategoryBrowserGrouped(){if(!selectedCategoryId){renderCategoryBrowser();return}const view=$("#categoryBrowseView"),category=db.categories.find(c=>c.id===selectedCategoryId&&!c.deletedAt);if(!view||!category){selectedCategoryId="";renderCategoryBrowser();return}const tasks=newest(db.tasks.filter(t=>approved(t)&&t.categoryId===selectedCategoryId)),groups=new Map();for(const task of tasks){const key=task.projectId||"__none";if(!groups.has(key))groups.set(key,[]);groups.get(key).push(task)}const rows=[...groups].sort((a,b)=>newestFirst(a[1][0],b[1][0])).map(([key,items])=>{const project=key==="__none"?null:itemOf("projects",key),name=project?project.name+(project.deletedAt?"（削除済み）":""):"プロジェクトなし",open=items.filter(t=>t.status!=="done"),done=items.filter(t=>t.status==="done"),collapsed=categoryProjectCollapsed.has(key);return `<section class="category-project-group card" data-category-project="${key}"><button class="category-project-toggle" data-action="toggle-category-project" data-key="${key}" aria-expanded="${!collapsed}"><span class="category-project-arrow">${collapsed?"▶":"▼"}</span><strong>${esc(name)}</strong><span class="count">未完了 ${open.length}件・完了 ${done.length}件</span></button><div class="category-project-content" ${collapsed?"hidden":""}><div class="category-task-block"><h3>未完了</h3><div class="stack">${open.length?open.map(openTaskRow).join(""):"<div class='empty'>未完了タスクはありません。</div>"}</div></div><div class="category-task-block"><h3>完了</h3><div class="stack">${done.length?done.map(t=>taskHtml(t,{review:true})).join(""):"<div class='empty'>完了タスクはありません。</div>"}</div></div></div></section>`}).join("");view.innerHTML=`<div class="project-detail-heading"><button class="secondary-button" data-action="back-categories">← 一覧へ戻る</button><h2>${esc(category.name)}</h2><span class="count">${tasks.length}件</span></div><p class="category-group-help">プロジェクトごとに表示しています。見出しをタップすると内容を開閉できます。</p><div class="category-project-groups">${rows||'<div class="empty">このカテゴリのタスクはありません。</div>'}</div>`}
function taskListForTree(tasks){const open=newest(tasks.filter(t=>t.status!=="done"));return `<div class="category-task-block"><h3>未完了</h3><div class="stack">${open.length?open.map(openTaskRow).join(""):"<div class='empty'>ありません。</div>"}</div></div>`}
function contextNotesHtml(targetType,targetId){const notes=newest(db.contextNotes.filter(note=>isLive(note)&&note.targetType===targetType&&note.targetId===targetId));return `<div class="category-task-block context-notes"><h3>メモ</h3><div class="stack">${notes.map(note=>`<article class="context-note" data-note-id="${note.id}"><p>${esc(note.text)}</p><button class="more danger" data-action="delete-context-note" aria-label="メモを削除">×</button></article>`).join("")||'<small class="meta">メモはまだありません。</small>'}</div><form class="inline-form context-note-form" data-target-type="${targetType}" data-target-id="${targetId}"><input maxlength="1000" required placeholder="アイデアや気づきをメモ"><button class="secondary-button">追加</button></form></div>`}
function projectAddControls(project){return `<div class="project-add-controls" data-project-add-controls="${project.id}"><form class="project-quick-task-form" data-project-id="${project.id}"><input maxlength="240" required placeholder="このプロジェクトにタスクを追加"><button class="secondary-button">追加</button></form><button class="secondary-button" type="button" data-action="open-project-add" data-id="${project.id}">継続テーマ・既存項目を追加</button></div>`}
function enhanceProjectAssignmentControls(){const view=$("#projectBrowseView");if(!view)return;for(const section of view.querySelectorAll('.hierarchy-project')){const key=section.querySelector('[data-key^="project:"]')?.dataset.key,projectId=key?.slice(8),project=db.projects.find(item=>item.id===projectId&&isLive(item)),content=section.querySelector('.hierarchy-tasks');if(!project||!content||content.querySelector('[data-project-add-controls]'))continue;content.insertAdjacentHTML("afterbegin",projectAddControls(project))}}
function renderProjectAssignmentCandidates(){const projectId=$("#projectAddProjectId").value,query=$("#projectAssignmentSearch").value.trim().toLowerCase(),project=db.projects.find(item=>item.id===projectId&&isLive(item)),list=$("#projectAssignmentList");if(!project||!list)return;const tasks=db.tasks.filter(task=>approved(task)&&task.status!=="done"&&task.projectId!==project.id&&(!query||task.title.toLowerCase().includes(query))).map(task=>({kind:"task",id:task.id,name:task.title,source:nameOf("projects",task.projectId,true)||"プロジェクトなし"})),themes=db.themes.filter(theme=>isLive(theme)&&theme.active&&theme.projectId!==project.id&&(!query||theme.name.toLowerCase().includes(query))).map(theme=>({kind:"theme",id:theme.id,name:theme.name,source:nameOf("projects",theme.projectId,true)||"プロジェクトなし"})),rows=[...tasks,...themes];list.innerHTML=rows.length?rows.map(row=>`<label class="project-assignment-row"><input type="checkbox" data-kind="${row.kind}" value="${row.id}"><span><strong>${esc(row.name)}</strong><small>${row.kind==="task"?"タスク":"継続テーマ"}・現在：${esc(row.source)}</small></span></label>`).join(""):"<div class='empty compact-empty'>条件に合う項目はありません。</div>";$("#applyProjectAssignments").disabled=!rows.length}
function openProjectAddDialog(projectId){const project=db.projects.find(item=>item.id===projectId&&isLive(item));if(!project)return;$("#projectAddProjectId").value=project.id;$("#projectAddTitle").textContent=project.name;$("#projectAssignmentSearch").value="";$("#projectQuickThemeForm").reset();renderProjectAssignmentCandidates();$("#projectAddDialog").showModal()}
function renderHierarchyTree(){const view=$("#projectBrowseView");if(!view)return;const categories=[...orderedCategories(),{id:"__none",name:"カテゴリなし"}],statusLabels={active:"進行中",paused:"休止中",done:"完了",cancelled:"中止"};view.innerHTML='<p class="category-group-help">カテゴリはそのまま継続テーマやタスクを持てます。必要な活動だけプロジェクトで囲います。</p><div class="hierarchy-tree">'+categories.map(category=>{const categoryId=category.id==="__none"?"":category.id,projects=orderedProjects(categoryId),direct=newest(db.tasks.filter(t=>approved(t)&&t.status!=="done"&&!t.projectId&&(t.categoryId||"")===categoryId)),directThemes=db.themes.filter(t=>isLive(t)&&t.active&&!t.projectId&&(t.categoryId||"")===categoryId),directNotes=db.contextNotes.filter(note=>isLive(note)&&note.targetType==="category"&&note.targetId===categoryId),total=direct.length+projects.reduce((n,p)=>n+db.tasks.filter(t=>approved(t)&&t.status!=="done"&&t.projectId===p.id).length,0),catKey="cat:"+category.id,catOpen=hierarchyExpanded.has(catKey),projectRows=projects.map(project=>{const tasks=newest(db.tasks.filter(t=>approved(t)&&t.status!=="done"&&t.projectId===project.id)),themes=db.themes.filter(t=>isLive(t)&&t.active&&t.projectId===project.id),checks=db.themeChecks.filter(check=>isLive(check)&&themes.some(theme=>theme.id===check.themeId)&&check.businessDate>=currentWeek()&&check.businessDate<=addDays(currentWeek(),6)).length,key="project:"+project.id,open=hierarchyExpanded.has(key);return `<section class="hierarchy-project"><button class="hierarchy-toggle project-level" data-action="toggle-hierarchy" data-key="${key}" aria-expanded="${open}"><span>${open?"▼":"▶"}</span><strong>${esc(project.name)}</strong><span class="project-status ${project.status||"active"}">${statusLabels[project.status||"active"]}</span><span class="count">今週 ${checks}回・タスク ${tasks.length}件</span></button><div class="hierarchy-tasks" ${open?"":"hidden"}>${project.description?`<p class="context-description">${esc(project.description)}</p>`:""}${themes.length?`<div class="category-task-block"><h3>継続テーマ</h3>${themes.map(themeCheckRow).join("")}</div>`:""}${taskListForTree(tasks)}${contextNotesHtml("project",project.id)}</div></section>`}).join(""),directKey="direct:"+category.id,noProject=direct.length||directThemes.length||directNotes.length||category.id!=="__none"?`<section class="hierarchy-project"><button class="hierarchy-toggle project-level" data-action="toggle-hierarchy" data-key="${directKey}" aria-expanded="${hierarchyExpanded.has(directKey)}"><span>${hierarchyExpanded.has(directKey)?"▼":"▶"}</span><strong>カテゴリ直下</strong><span class="count">テーマ ${directThemes.length}件・タスク ${direct.length}件</span></button><div class="hierarchy-tasks" ${hierarchyExpanded.has(directKey)?"":"hidden"}>${directThemes.length?`<div class="category-task-block"><h3>継続テーマ</h3>${directThemes.map(themeCheckRow).join("")}</div>`:""}${taskListForTree(direct)}${category.id!=="__none"?contextNotesHtml("category",categoryId):""}</div></section>`:"";return `<section class="hierarchy-category card"><button class="hierarchy-toggle category-level" data-action="toggle-hierarchy" data-key="${catKey}" aria-expanded="${catOpen}"><span>${catOpen?"▼":"▶"}</span><strong>${esc(category.name)}</strong><span class="count">${projects.length}プロジェクト・テーマ ${directThemes.length}件・タスク ${total}件</span></button><div class="hierarchy-projects" ${catOpen?"":"hidden"}>${projectRows}${noProject}</div></section>`}).join("")+"</div>"}
function setupHierarchyManagement(){const manage=$("#projectManageView");if(!manage||$("#hierarchyManager"))return;manage.querySelectorAll(":scope>.settings-grid>.card:nth-child(-n+2)").forEach(card=>card.hidden=true);const card=document.createElement("section");card.id="hierarchyManager";card.className="card hierarchy-manager";card.innerHTML='<h2>カテゴリ・プロジェクト登録</h2><form id="hierarchyForm" class="composer"><input id="hierarchyProjectId" type="hidden"><label>親カテゴリ<div class="inline-form"><select id="hierarchyCategorySelect"></select><input id="hierarchyCategoryNew" maxlength="80" placeholder="新しいカテゴリ名" hidden><button type="button" class="secondary-button" data-action="toggle-new-category">＋新規</button></div></label><label>子プロジェクト（空欄ならカテゴリのみ登録）<input id="hierarchyProjectName" maxlength="100" placeholder="プロジェクト名"></label><div class="form-footer"><button type="button" class="more" data-action="cancel-hierarchy-edit" hidden>取消</button><button class="primary-button" id="hierarchySave">登録</button></div></form><div id="hierarchyAdminList" class="stack"></div>';manage.prepend(card);card.onclick=e=>{const action=e.target.dataset.action;if(action==="toggle-new-category"){const input=$("#hierarchyCategoryNew"),select=$("#hierarchyCategorySelect"),usingNew=input.hidden;input.hidden=!usingNew;select.hidden=usingNew;e.target.textContent=usingNew?"既存から選ぶ":"＋新規"}if(action==="cancel-hierarchy-edit"){e.preventDefault();$("#hierarchyProjectId").value="";$("#hierarchyProjectName").value="";$("#hierarchySave").textContent="登録";e.target.hidden=true}if(action==="edit-project-parent"){const project=db.projects.find(p=>p.id===e.target.dataset.id);if(project){$("#hierarchyProjectId").value=project.id;$("#hierarchyProjectName").value=project.name;$("#hierarchyCategorySelect").value=project.categoryId||"";$("#hierarchyCategoryNew").hidden=true;$("#hierarchyCategorySelect").hidden=false;$("#hierarchySave").textContent="変更を保存";card.querySelector('[data-action="cancel-hierarchy-edit"]').hidden=false;card.scrollIntoView({behavior:"smooth"})}}};$("#hierarchyForm").onsubmit=async e=>{e.preventDefault();const editId=$("#hierarchyProjectId").value,newName=$("#hierarchyCategoryNew").hidden?"":$("#hierarchyCategoryNew").value.trim(),categoryId=newName?ensureName("categories",newName):$("#hierarchyCategorySelect").value,projectName=$("#hierarchyProjectName").value.trim();if(editId){const project=db.projects.find(p=>p.id===editId);if(project&&projectName){const parentChanged=(project.categoryId||"")!==categoryId;project.name=projectName;project.categoryId=categoryId;if(parentChanged)project.displayOrder=Math.max(0,...orderedProjects(categoryId).filter(p=>p.id!==project.id).map(p=>p.displayOrder||0))+1;db.tasks.filter(t=>t.projectId===project.id).forEach(t=>Data.updateTask(t,{categoryId},"user"))}}else if(projectName&&!db.projects.some(p=>isLive(p)&&p.name.toLowerCase()===projectName.toLowerCase()))db.projects.push({id:uid(),name:projectName,categoryId,displayOrder:Math.max(0,...orderedProjects(categoryId).map(p=>p.displayOrder||0))+1,createdAt:now(),deletedAt:null});else if(!projectName&&!newName)return;e.target.reset();$("#hierarchyProjectId").value="";$("#hierarchyCategoryNew").hidden=true;$("#hierarchyCategorySelect").hidden=false;$("#hierarchySave").textContent="登録";card.querySelector('[data-action="cancel-hierarchy-edit"]').hidden=true;await persist();renderAll()}}
function renderHierarchyManagement(){const select=$("#hierarchyCategorySelect"),list=$("#hierarchyAdminList");if(!select||!list)return;const current=select.value,categories=orderedCategories(),projects=db.projects.filter(isLive).sort((a,b)=>{const categoryCompare=(orderedCategories().findIndex(c=>c.id===a.categoryId)+1||999)-(orderedCategories().findIndex(c=>c.id===b.categoryId)+1||999);return categoryCompare||displayOrder(a,b)});select.innerHTML='<option value="">カテゴリなし</option>'+categories.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join("");select.value=current;list.innerHTML=`<h3>カテゴリ</h3>${categories.map(c=>`<article class="item"><div class="item-body"><p class="item-title">${esc(c.name)}</p></div><div class="button-row"><button class="more" data-action="rename-class" data-kind="categories" data-id="${c.id}">名前変更</button><button class="more danger" data-action="delete-class" data-kind="categories" data-id="${c.id}">削除</button></div></article>`).join("")||'<div class="empty">カテゴリはまだありません。</div>'}<h3>プロジェクト</h3>${projects.map(p=>`<article class="item project-admin-row" data-project-id="${p.id}"><div class="item-body"><p class="item-title">${esc(p.name)}</p><div class="meta"><span>親：${esc(nameOf("categories",p.categoryId,true)||"カテゴリなし")}</span>${p.dueDate?`<span>期限 ${esc(p.dueDate)}</span>`:""}</div></div><label class="compact-select-label">状態<select data-field="project-status"><option value="active" ${p.status==="active"?"selected":""}>進行中</option><option value="paused" ${p.status==="paused"?"selected":""}>休止中</option><option value="done" ${p.status==="done"?"selected":""}>完了</option><option value="cancelled" ${p.status==="cancelled"?"selected":""}>中止</option></select></label><div class="button-row"><button class="secondary-button" data-action="edit-project-details" data-id="${p.id}">詳細</button><button class="more" data-action="edit-project-parent" data-id="${p.id}">親変更</button><button class="more danger" data-action="delete-class" data-kind="projects" data-id="${p.id}">削除</button></div></article>`).join("")||'<div class="empty">プロジェクトはまだありません。</div>'}`}
function setupManageAccordions(){const manage=$("#projectManageView");if(!manage||$("#manageAccordions"))return;const holder=document.createElement("div");holder.id="manageAccordions";holder.className="manage-accordions";const hierarchy=$("#hierarchyManager"),theme=$("#themeList")?.closest(".card"),recurring=$("#addRecurringRule")?.closest(".task-section"),classification=$("#classificationTasks")?.closest(".task-section"),items=[[hierarchy,"カテゴリ・プロジェクト"],[theme,"継続テーマ"],[recurring,"繰り返し設定"],[classification,"タスクの分類"]];for(const [node,title] of items){if(!node)continue;const details=document.createElement("details"),summary=document.createElement("summary"),body=document.createElement("div"),close=document.createElement("button");details.className="manage-accordion";summary.textContent=title;body.className="manage-panel-body";close.type="button";close.className="secondary-button manage-close";close.dataset.action="close-manage-section";close.textContent="閉じる";body.append(node,close);details.append(summary,body);holder.append(details)}manage.querySelector(":scope>.settings-grid")?.setAttribute("hidden","");manage.prepend(holder)}
function groupThemeAdminList(){const list=$("#themeList"),cards=[...(list?.querySelectorAll("[data-theme-id]")||[])];if(!list||!cards.length)return;const byId=new Map(cards.map(card=>[card.dataset.themeId,card]));list.replaceChildren();for(const group of themeCategoryGroups(db.themes.filter(isLive))){const section=document.createElement("section"),heading=document.createElement("h3"),items=document.createElement("div");section.className="theme-admin-category";heading.textContent=group.name;items.className="theme-admin-category-items";for(const theme of group.themes){const card=byId.get(theme.id);if(card)items.append(card)}section.append(heading,items);list.append(section)}}
function setupRoutinePage(){if($("#routines"))return;const nav=$("#moreNav"),captureButton=nav.querySelector('[data-page="capture"]'),button=document.createElement("button"),page=document.createElement("section");button.className="nav-button";button.dataset.page="routines";button.textContent="ルーティン";nav.insertBefore(button,captureButton?.nextSibling||nav.firstChild);page.id="routines";page.className="page";page.innerHTML='<header class="page-heading"><div><p class="eyebrow">ルーティン</p><h1>今日やる順番を決める</h1></div><span id="routineDate" class="count"></span></header><div class="project-subnav routine-subnav"><button class="project-view-button active" data-routine-view="execute">実行する</button><button class="project-view-button" data-routine-view="today">今日の順番</button><button class="project-view-button" data-routine-view="manage">登録・設定</button></div><div id="routineExecuteView"></div><div id="routineTodayView" hidden></div><div id="routineManageView" hidden><form id="routineForm" class="composer card"><label>ルーティン名<input id="routineTitle" maxlength="120" required placeholder="例：今日の予定を確認する"></label><label>説明（任意）<textarea id="routineDescription" rows="2" maxlength="1000"></textarea></label><div class="form-footer"><small>理想の順番で一覧に追加します。</small><button class="primary-button">追加</button></div></form><form id="routineCategoryForm" class="composer card"><label>カテゴリをルーティンに追加<select id="routineCategorySelect"></select></label><div class="form-footer"><small>カテゴリ本体やタスクは削除されません。</small><button id="routineCategoryAdd" class="primary-button">追加</button></div></form><div id="routineManageList" class="stack"></div></div>';$("main").append(page)}
function reconcileRoutines(){const today=currentDay();for(const routine of db.routines){if(routine.dailyDate===today)continue;routine.dailyDate=today;routine.dailyState="undecided";routine.dailyOrder=null}}
function routineLabel(routine){return routine.itemType==="category"?(nameOf("categories",routine.categoryId,true)||routine.title):routine.title}
function routineCategoryContent(routine){if(routine.itemType!=="category")return "";const projects=newest(db.projects.filter(p=>isLive(p)&&p.categoryId===routine.categoryId)),direct=newest(db.tasks.filter(t=>approved(t)&&t.status!=="done"&&!t.projectId&&t.categoryId===routine.categoryId));const rows=tasks=>tasks.length?`<div class="stack">${tasks.map(openTaskRow).join("")}</div>`:'<small class="meta">未完了タスクなし</small>';return `<div class="routine-category-content"><section><strong>プロジェクトなし</strong>${rows(direct)}</section>${projects.map(p=>`<section><strong>${esc(p.name)}</strong>${rows(newest(db.tasks.filter(t=>approved(t)&&t.status!=="done"&&t.projectId===p.id)))}</section>`).join("")}</div>`}
function routineCard(routine){const selected=Number.isInteger(routine.dailyOrder),completed=routine.dailyState==="completed",skipped=routine.dailyState==="skipped",badge=selected?`<span class="routine-number">${routine.dailyOrder}</span>`:'<span class="routine-number empty-number"></span>',category=routine.itemType==="category",open=routineCategoryExpanded.has(routine.id);return `<article class="routine-card card ${selected?"selected":""} ${completed?"completed":""} ${skipped?"skipped":""}" data-routine-id="${routine.id}"><button class="routine-select" data-action="select-routine">${badge}<span><strong>${esc(routineLabel(routine))}</strong>${routine.description?`<small>${esc(routine.description)}</small>`:""}</span></button><button class="routine-skip ${skipped?"active":""}" data-action="skip-routine">${skipped?"やらない ✓":"今日はやらない"}</button>${category?`<button class="routine-details" data-action="toggle-routine-category">${open?"内容を隠す":"内容を見る"}</button>${open?routineCategoryContent(routine):""}`:""}</article>`}
function renderRoutines(){const targetDay=modeDay(),yesterday=completionDateMode==="yesterday",routines=db.routines.filter(r=>isLive(r)&&r.active).sort((a,b)=>a.idealOrder-b.idealOrder),todayTasks=newest(db.tasks.filter(t=>approved(t)&&t.status!=="done"&&(plannedForDay(t,targetDay)||t.dueDate===targetDay||t.startDate===targetDay))),selected=routines.filter(r=>r.dailyState==="selected").sort((a,b)=>a.dailyOrder-b.dailyOrder);$("#routineDate").textContent=new Date(targetDay+"T12:00:00").toLocaleDateString("ja-JP",{month:"long",day:"numeric",weekday:"short"});$("#routineTodayView").innerHTML=`<section class="routine-task-reference"><div class="section-title"><h2>${yesterday?"昨日":"今日"}の予定・タスク</h2><span class="count">${todayTasks.length}件</span></div><div class="routine-task-chips">${todayTasks.length?todayTasks.map(t=>`<span>${esc(t.title)}</span>`).join(""):`<span class='meta'>${yesterday?"昨日":"今日"}指定のタスクはありません。</span>`}</div></section><div class="section-title"><div><h2>理想のルーティン</h2><small>やる順番にカードをタップしてください。</small></div><button class="more" data-action="clear-routine-plan" ${selected.length?"":"disabled"}>選択を解除</button></div><div class="routine-list">${routines.length?routines.map(routineCard).join(""):'<div class="empty">ルーティンはまだありません。登録・設定から追加できます。</div>'}</div>`;$("#routineManageList").innerHTML=routines.length?routines.map((r,index)=>`<article class="item" data-routine-id="${r.id}"><div class="item-body"><p class="item-title">${esc(r.title)}</p><div class="meta"><span>理想順 ${index+1}</span></div></div><div class="button-row"><button class="more" data-action="move-routine-up" ${index===0?"disabled":""}>↑</button><button class="more" data-action="move-routine-down" ${index===routines.length-1?"disabled":""}>↓</button><button class="more" data-action="edit-routine">編集</button><button class="more danger" data-action="delete-routine">削除</button></div></article>`).join(""):'<div class="empty">ルーティンはまだありません。</div>'}
function renderRoutineCategoryPicker(){const select=$("#routineCategorySelect"),add=$("#routineCategoryAdd");if(!select)return;const used=new Set(db.routines.filter(r=>isLive(r)&&r.itemType==="category").map(r=>r.categoryId)),available=newest(db.categories.filter(c=>isLive(c)&&!used.has(c.id)));select.innerHTML=available.length?available.map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join(""):'<option value="">追加できるカテゴリはありません</option>';add.disabled=!available.length;for(const row of $$("#routineManageList [data-routine-id]")){const routine=db.routines.find(r=>r.id===row.dataset.routineId);if(!routine||routine.itemType!=="category")continue;row.querySelector(".item-title").textContent=routineLabel(routine);row.querySelector('[data-action="edit-routine"]')?.remove()}}
function renderRoutineExecution(){const view=$("#routineExecuteView");if(!view)return;const active=db.routines.filter(r=>isLive(r)&&r.active),hasPlan=active.some(r=>Number.isInteger(r.dailyOrder)),yesterday=completionDateMode==="yesterday",execution=yesterday?[...active].sort((a,b)=>a.idealOrder-b.idealOrder):todayExecution(),done=execution.filter(routineCompleted).length;view.innerHTML=`<div class="section-title"><div><h2>${yesterday?`昨日（${modeDay()}）の実行記録`:"今日の実行順"}</h2><small>${yesterday?"理想の順番で表示します。チェックのみ昨日分として保存します。":hasPlan?"今日指定した順番です。":"理想の順番を表示しています。"}</small></div><span class="count">${done}/${execution.length} 完了</span></div><div class="routine-execute-list">${execution.length?execution.map((r,index)=>`<article class="routine-execute-wrap"><button class="routine-execute-card card ${routineCompleted(r)?"completed":""}" data-action="complete-routine" data-routine-id="${r.id}"><span class="routine-number">${yesterday?index+1:r.dailyOrder||index+1}</span><span><strong>${esc(routineLabel(r))}</strong>${r.description?`<small>${esc(r.description)}</small>`:""}</span><span class="routine-complete-mark">${routineCompleted(r)?"✓ 完了":"タップで完了"}</span></button>${r.itemType==="category"?routineCategoryContent(r):""}</article>`).join(""):'<div class="empty">今日実行するルーティンはありません。</div>'}</div>`;const clear=$("#routineTodayView [data-action='clear-routine-plan']");if(clear)clear.disabled=!hasPlan}
function showRoutineView(view="execute"){$("#routineTodayView").hidden=view!=="today";$("#routineExecuteView").hidden=view!=="execute";$("#routineManageView").hidden=view!=="manage";$$('[data-routine-view]').forEach(item=>item.classList.toggle("active",item.dataset.routineView===view))}
function renderAll(){
 sortRecordsNewest();
 moveTaskSaveButtonToTop();
 setupProjectViews();
 setupRoutinePage();
 setupHierarchyManagement();
 setupManageAccordions();
 setupCompletionModeControls();
 setupSelectionModeControls();
 setupPageModeDocks();

 reconcileRoutines();
 renderTasks();
 renderWishlist();
 renderQuickCaptureForms();
 renderPeriodTasks();
 renderJournals();
 renderReview();
 renderRecordViews();

 renderProjects();
 groupThemeAdminList();
 renderRecurringRules();
 enhanceRecurringDeletion();
 renderHierarchyTree();
 enhanceProjectAssignmentControls();
 renderHierarchyManagement();
 renderRoutines();
 renderRoutineExecution();
 renderRoutineCategoryPicker();
 renderTodayOverview();
 renderPatrol();
 renderPatrolManage();
 renderPending();
 renderDeleted();
 renderSettings();
 renderCompletionMode();
 renderSelectionModes();
}
async function addTask(value,source="manual",approvalStatus="approved",requestId=""){if(requestId&&db.importHistory.some(x=>x.requestId===requestId))return null;const task=Data.createTask({...value,source,approvalStatus,requestId,updatedBy:source==="ai"?"ai":"user"});db.tasks.push(task);if(task.todayDate)rememberTaskPlan(task.id,task.todayDate);if(requestId)db.importHistory.push({requestId,receivedAt:now()});await persist();return task}
async function actTask(target,action){const row=target.closest("[data-task-id]"),task=db.tasks.find(x=>x.id===row?.dataset.taskId);if(!task)return;const changes={},period=target.dataset.period;if(action==="star"&&period==="today"){changes.todayDate=task.todayDate===currentDay()?tomorrowDay():task.todayDate===tomorrowDay()?null:currentDay();trackTaskPlanChange(task,changes.todayDate)}if(action==="star"&&period==="week")changes.weekStatusKey=isThisWeek(task)?nextWeekKey():isNextWeek(task)?null:currentWeek();if(action==="star"&&period==="month")changes.monthStatusKey=isThisMonth(task)?nextMonthKey():isNextMonth(task)?null:currentMonth();if(action==="complete"){const backdate=completionDateMode==="yesterday"&&Boolean(target.closest("#today,#capture")),completionDay=backdate?addDays(currentDay(),-1):currentDay();trackTaskPlanChange(task,null,{keepPrevious:task.todayDate===completionDay});Object.assign(changes,{status:"done",completedAt:backdate?completionDay+"T12:00:00.000Z":now(),todayDate:null})}if(action==="delete"){trackTaskPlanChange(task,null);changes.deletedAt=now()}if(action==="change-date"){const value=prompt("正しい完了日（YYYY-MM-DD）",taskDate(task));if(value&&/^\d{4}-\d{2}-\d{2}$/.test(value))changes.completedAt=value+"T12:00:00.000Z"}Data.updateTask(task,changes,"user");await persist();renderAll()}
function ensureName(kind,name){if(!name)return"";let item=db[kind].find(x=>isLive(x)&&x.name.toLowerCase()===name.trim().toLowerCase());if(!item){item={id:uid(),name:name.trim(),displayOrder:Math.max(0,...db[kind].filter(isLive).map(x=>x.displayOrder||0))+1,createdAt:now(),deletedAt:null};if(kind==="projects")item.categoryId="";db[kind].push(item)}return item.id}
function bridgeClassificationId(kind,id,name,categoryId=""){
 if(id)return liveClassification(kind,id)?.id??null;
 if(!name)return "";
 const matches=db[kind].filter(item=>isLive(item)&&item.name.toLowerCase()===name.trim().toLowerCase()&&
  (kind!=="projects"||!categoryId||item.categoryId===categoryId));
 return matches.length===1?matches[0].id:null;
}
async function receiveAITasks(payload){
 const values=Array.isArray(payload)?payload:payload.tasks||[],unresolved=[];
 let received=0;
 for(const [index,input] of values.entries()){
  if(!input.title?.trim())continue;
  const categoryId=bridgeClassificationId("categories",input.categoryId,input.category);
  const projectId=bridgeClassificationId("projects",input.projectId,input.project,categoryId);
  const wish=input.recordKind==="wish";
  const wishListId=wish?bridgeClassificationId("wishLists",input.wishListId,input.wishList):"";
  const destination=currentDestination({categoryId,projectId});
  const project=liveClassification("projects",projectId);
  if(!destination||[categoryId,projectId,wishListId].includes(null)||(project&&categoryId&&categoryId!==destination.categoryId)){
   unresolved.push(index);
   continue;
  }
  const requestId=input.requestId||(payload.requestId?`${payload.requestId}:${index}`:"");
  const kindFields=wish?pendingWishFields(wishListId):{startDate:input.startDate||null,dueDate:input.dueDate||null};
  const task=await addTask({
   ...destination,...kindFields,title:input.title,description:input.description||"",
   priority:input.priority||"none",estimateMinutes:Number.isInteger(input.estimateMinutes)?input.estimateMinutes:null,
   weekStatusKey:input.weekStatusKey||(input.weekStatus?currentWeek():null),
   monthStatusKey:input.monthStatusKey||(input.monthStatus?currentMonth():null)
  },"ai","pending",requestId);
  if(task)received++;
 }
 renderAll();
 return unresolved.length?{received,unresolved}:{received};
}
async function receiveAIChanges(payload){const allowed=["categoryId","projectId","description","startDate","dueDate","priority","estimateMinutes","weekStatus","monthStatus"],changes=Array.isArray(payload)?payload:payload.changes||[];let added=0;for(const [i,v] of changes.entries()){const task=db.tasks.find(t=>t.id===v.taskId&&approved(t));if(!task||!allowed.includes(v.field))continue;const requestId=v.requestId||(!Array.isArray(payload)&&payload.requestId?`${payload.requestId}:${i}`:"");if(requestId&&db.importHistory.some(x=>x.requestId===requestId))continue;const requested=v.value??v.valueId??null,field=v.field==="weekStatus"?"weekStatusKey":v.field==="monthStatus"?"monthStatusKey":v.field,toValue=v.field==="weekStatus"?(requested?currentWeek():null):v.field==="monthStatus"?(requested?currentMonth():null):requested,fromValue=task[field]??null;db.aiChanges.push({id:uid(),taskId:task.id,field,fromValue,toValue,status:"pending",createdAt:now(),requestId});if(requestId)db.importHistory.push({requestId,receivedAt:now()});added++}await persist();renderAll();return {received:added}}
window.SimpleStepBridge={receiveAITasks,receiveAIChanges};

// Expired markers are removed from the existing record instead of creating replacements.
function reconcilePeriodStatuses(){const validDays=new Set([currentDay(),tomorrowDay()]),validWeeks=new Set([currentWeek(),nextWeekKey()]),validMonths=new Set([currentMonth(),nextMonthKey()]);for(const task of db.tasks){const changes={};if(task.todayDate&&!validDays.has(task.todayDate)){trackTaskPlanChange(task,null,{keepPrevious:task.todayDate<currentDay()});changes.todayDate=null}if(task.weekStatusKey&&!validWeeks.has(task.weekStatusKey))changes.weekStatusKey=null;if(task.monthStatusKey&&!validMonths.has(task.monthStatusKey))changes.monthStatusKey=null;if(Object.keys(changes).length)Data.updateTask(task,changes,"system")}}
function shiftReview(days){const d=new Date(activeDate+"T12:00:00");d.setDate(d.getDate()+days);activeDate=dateKey(d);$("#reviewDate").value=activeDate;renderReview()}
function shiftMonth(days){const [y,m]=calendarMonth.split("-").map(Number),d=new Date(y,m-1+days,1);calendarMonth=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;activeDate=calendarMonth+"-01";$("#reviewDate").value=activeDate;renderReview()}
function openTaskEditor(taskId){
 const task=db.tasks.find(item=>item.id===taskId);if(!task)return;
 $("#editTaskId").value=task.id;$("#editTaskTitle").value=task.title;$("#editTaskDescription").value=task.description||"";$("#editTaskStatus").value=task.status;$("#editTaskCompletedDate").value=taskDate(task)||"";$("#editTaskDayPeriod").value=task.todayDate===currentDay()?"current":task.todayDate===tomorrowDay()?"next":"";$("#editTaskWeekPeriod").value=isThisWeek(task)?"current":isNextWeek(task)?"next":"";$("#editTaskMonthPeriod").value=isThisMonth(task)?"current":isNextMonth(task)?"next":"";$("#editTaskStartDate").value=task.startDate||"";$("#editTaskDueDate").value=task.dueDate||"";$("#editTaskCategory").innerHTML=options("categories",task.categoryId);$("#editTaskProject").innerHTML=projectOptions(task.categoryId,task.projectId);$("#editTaskPriority").value=task.priority||"none";$("#editTaskEstimate").value=task.estimateMinutes||"";$("#makeTaskRecurring").textContent=db.recurringRules.some(rule=>isLive(rule)&&rule.id===task.recurrenceRuleId)?"繰り返し設定を開く":"繰り返しにする";$("#editTaskCreatedAt").textContent="登録日："+new Date(task.createdAt).toLocaleString("ja-JP");$("#editTaskRecordMeta").textContent=`ID: ${task.id} ・ 更新 ${new Date(task.updatedAt).toLocaleString("ja-JP")} ・ version ${task.version}`;$("#taskEditor").showModal()
}
function openWishEditor(wishId){const wish=db.tasks.find(item=>item.id===wishId&&isWish(item));if(!wish)return;$("#editWishId").value=wish.id;$("#editWishTitle").value=wish.title;$("#editWishDescription").value=wish.description||"";$("#editWishList").innerHTML=wishListOptions(wish.wishListId);$("#editWishCreatedDate").value=wish.createdAt.slice(0,10);$("#editWishCategory").innerHTML=options("categories",wish.categoryId);$("#editWishProject").innerHTML=projectOptions(wish.categoryId,wish.projectId);$("#editWishWeekPeriod").value=isThisWeek(wish)?"current":isNextWeek(wish)?"next":"";$("#editWishMonthPeriod").value=isThisMonth(wish)?"current":isNextMonth(wish)?"next":"";$("#editWishRecordMeta").textContent=`ID: ${wish.id} ・ 更新 ${new Date(wish.updatedAt).toLocaleString("ja-JP")} ・ version ${wish.version}`;$("#wishEditor").showModal()}
function stopTaskRecurrence(task){const rule=db.recurringRules.find(item=>isLive(item)&&item.id===task.recurrenceRuleId);if(!rule)return;rule.active=false;rule.updatedAt=now();rule.updatedBy="user";rule.version=(rule.version||1)+1}
function convertWishToTask(wish){trackTaskPlanChange(wish,currentDay());Data.updateTask(wish,{recordKind:"task",wishListId:"",status:"open",todayDate:currentDay(),startDate:null,dueDate:null,completedAt:null},"user")}
function convertTaskToWish(task,wishListId=""){stopTaskRecurrence(task);trackTaskPlanChange(task,null);Data.updateTask(task,{recordKind:"wish",wishListId,status:"open",todayDate:null,startDate:null,dueDate:null,completedAt:null,recurrenceRuleId:null,occurrenceDate:null,pendingRecurrence:null},"user")}
function openWishConversion(taskIds){pendingWishTaskIds=[...new Set(taskIds)].filter(id=>db.tasks.some(item=>item.id===id&&approved(item)));if(!pendingWishTaskIds.length)return;$("#moveToWishTaskId").value=pendingWishTaskIds[0];$("#moveToWishList").innerHTML=wishListOptions();$("#moveToWishSummary").textContent=`${pendingWishTaskIds.length}件のタスクをWishにします。`;$("#moveToWishDialog").showModal()}
function projectizeProjectOptions(selected=""){const status={active:"進行中",paused:"休止中",done:"完了",cancelled:"中止"},projects=db.projects.filter(isLive).sort((left,right)=>(nameOf("categories",left.categoryId,true)||"").localeCompare(nameOf("categories",right.categoryId,true)||"","ja")||displayOrder(left,right));return '<option value="">選んでください</option>'+projects.map(project=>{const category=nameOf("categories",project.categoryId,true)||"カテゴリなし";return `<option value="${project.id}" ${project.id===selected?"selected":""}>${esc(category)} ／ ${esc(project.name)}（${status[project.status||"active"]}）</option>`}).join("")}
function setProjectizeMode(mode="new"){
 const existing=mode==="existing"&&db.projects.some(isLive),name=$("#projectizeName"),project=$("#projectizeExistingProject");
 $("#projectizeMode").value=existing?"existing":"new";$("#projectizeExistingFields").hidden=!existing;$("#projectizeNewFields").hidden=existing;name.required=!existing;project.required=existing;$("#projectizeSubmit").textContent=existing?"既存プロジェクトへ入れる":"プロジェクトを作る";
}
function openProjectConversion(itemIds){
 pendingProjectItemIds=[...new Set(itemIds)].filter(id=>db.tasks.some(item=>item.id===id&&(approved(item)||isWish(item))));
 const items=pendingProjectItemIds.map(id=>db.tasks.find(item=>item.id===id)).filter(Boolean);if(!items.length)return;
 const categories=new Set(items.map(item=>item.categoryId||"")),categoryId=categories.size===1?[...categories][0]:"",projects=new Set(items.map(item=>item.projectId||"")),projectId=projects.size===1?[...projects][0]:"";
 $("#projectizeName").value=items.length===1?items[0].title:"";$("#projectizeName").setCustomValidity("");$("#projectizeCategory").innerHTML=options("categories",categoryId);$("#projectizeCategory").disabled=false;$("#projectizeNewCategory").value="";$("#projectizeExistingProject").innerHTML=projectizeProjectOptions(projectId);$("#projectizeMode option[value='existing']").disabled=!db.projects.some(isLive);$("#projectizeSummary").textContent=items.length===1?`「${items[0].title}」をプロジェクトへ登録します。`:`選択した${items.length}件を一つのプロジェクトへ登録します。`;setProjectizeMode("new");$("#projectizeDialog").showModal();queueMicrotask(()=>$("#projectizeName").focus())
}
function updateRecurringFields(){
 const frequency=$("#editRecurringFrequency").value;
 $("#recurringWeekdays").hidden=frequency!=="weekly";$("#recurringMonthDay").hidden=frequency!=="monthly";$("#recurringIntervalField").hidden=!["weekly","interval"].includes(frequency)
}
function openRecurringEditor(ruleId="",sourceTask=null){
 const rule=db.recurringRules.find(item=>item.id===ruleId),categoryId=rule?.categoryId||sourceTask?.categoryId||"",projectId=rule?.projectId||sourceTask?.projectId||"";
 recurringSourceDraft=sourceTask;
 $("#editRecurringId").value=rule?.id||"";$("#editRecurringSourceTaskId").value=sourceTask?.id||"";$("#editRecurringTitle").value=rule?.title||sourceTask?.title||"";$("#editRecurringCategory").innerHTML=options("categories",categoryId);$("#editRecurringProject").innerHTML=projectOptions(categoryId,projectId);$("#editRecurringFrequency").value=rule?.frequency||"daily";$("#editRecurringInterval").value=rule?.interval||1;$("#editRecurringDayOfMonth").value=rule?.dayOfMonth||1;$("#editRecurringStartDate").value=rule?.startDate||sourceTask?.startDate||currentDay();$("#editRecurringEndDate").value=rule?.endDate||"";$$('#recurringWeekdays input').forEach(input=>input.checked=(rule?.daysOfWeek||[]).includes(Number(input.value)));updateRecurringFields();$("#recurringEditor").showModal()
}
function openQuickJournal(themeId=""){const theme=db.themes.find(t=>t.id===themeId&&isLive(t));if(!theme)return;const existing=themeCheck(theme.id);$("#quickJournalThemeId").value=theme.id;$("#quickJournalTitle").textContent=`${theme.name}（${modeDay()}）`;$("#quickJournalText").value=existing?.note||"";$("#quickJournalDialog").showModal();$("#quickJournalText").focus()}
function openProjectEditor(projectId){const project=db.projects.find(item=>item.id===projectId&&isLive(item));if(!project)return;$("#editProjectId").value=project.id;$("#editProjectName").value=project.name;$("#editProjectDescription").value=project.description||"";$("#editProjectCategory").innerHTML=options("categories",project.categoryId);$("#editProjectStatus").value=project.status||"active";$("#editProjectStart").value=project.startDate||"";$("#editProjectDue").value=project.dueDate||"";$("#editProjectCompletion").value=project.completionCondition||"";$("#projectEditor").showModal()}
function updateThemeEditorFields(){const frequency=$("#editThemeFrequency").value;$("#editThemeWeekdays").hidden=frequency!=="weekdays";$("#editThemeWeeklyTargetField").hidden=frequency!=="weekly"}
function openThemeEditor(themeId){const theme=db.themes.find(item=>item.id===themeId&&isLive(item));if(!theme)return;$("#editThemeId").value=theme.id;$("#editThemeName").value=theme.name;$("#editThemeDescription").value=theme.description||"";$("#editThemeCategory").innerHTML=options("categories",theme.categoryId);$("#editThemeProject").innerHTML=projectOptions(theme.categoryId,theme.projectId);$("#editThemeFrequency").value=theme.frequency||"daily";$("#editThemeWeeklyTarget").value=theme.weeklyTarget||3;$$('#editThemeWeekdays input').forEach(input=>input.checked=(theme.daysOfWeek||[]).includes(Number(input.value)));$("#editThemeActive").checked=theme.active!==false;updateThemeEditorFields();$("#themeEditor").showModal()}
function openOneLineEditor(id){const journal=db.journals.find(j=>j.id===id&&isLive(j)&&j.journalKind==="one_line");if(!journal)return;const categories=db.journalCategories.filter(c=>isLive(c)||c.id===journal.journalCategoryId);$("#editOneLineId").value=journal.id;$("#editOneLineDate").value=journal.entryDate;$("#editOneLineCategory").innerHTML=categories.map(c=>`<option value="${c.id}" ${c.id===journal.journalCategoryId?"selected":""}>${esc(c.name)}${c.deletedAt?"（削除済み）":""}</option>`).join("");$("#editOneLineText").value=journal.text;$("#oneLineEditor").showModal()}
function newActivityLog(text,entryDate){
 const createdAt=now();
 return {
  id:uid(),type:"journal",journalKind:"activity_log",text,
  entryDate:entryDate||Data.businessDateKey(db.settings,new Date(createdAt)),
  createdAt,updatedAt:createdAt,deletedAt:null,source:"manual"
 };
}
async function saveNewJournalEntry(entry){
 const submittedDb=db;
 const alreadyPresent=submittedDb.journals.some(journal=>journal.id===entry.id);
 if(!alreadyPresent)submittedDb.journals.push(entry);
 try{
  await persist();
 }catch(error){
  if(!alreadyPresent)submittedDb.journals=submittedDb.journals.filter(journal=>journal.id!==entry.id);
  throw error;
 }
 if(db!==submittedDb&&!db.journals.some(journal=>journal.id===entry.id))db.journals.push(entry);
}
async function addJournalActivitySummary(event){
 const button=event.target.closest("[data-summary-journal-id]");
 if(!button||button.disabled)return;
 const journal=itemOf("journals",button.dataset.summaryJournalId);
 if(!canSummarizeJournal(journal)||itemOf("journals",journalSummaryId(journal.id)))return;
 const entry={
  ...newActivityLog(journal.text,journal.entryDate),
  id:journalSummaryId(journal.id),
  activityLogSourceJournalId:journal.id
 };
 button.disabled=true;
 try{
  await saveNewJournalEntry(entry);
 }catch(error){
  button.disabled=false;
  button.textContent="保存できませんでした。再試行";
  console.error("Activity log summary save failed",error);
  return;
 }
 renderAll();
}
async function saveJournalChanges(entry,changes){
 const previous=Object.fromEntries(Object.keys(changes).map(key=>[key,entry[key]]));
 Object.assign(entry,changes);
 try{
  await persist();
 }catch(error){
  Object.assign(entry,previous);
  throw error;
 }
 const refreshed=itemOf("journals",entry.id);
 if(refreshed&&refreshed!==entry&&(refreshed.updatedAt||refreshed.createdAt)<=changes.updatedAt){
  Object.assign(refreshed,changes);
 }
}
function setupActivityLogForm(form){
 const input=form.querySelector("input"),button=form.querySelector('button[type="submit"]');
 const status=form.parentElement.querySelector("[data-activity-log-status]");
 let pendingEntry=null;
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const text=input.value.trim();
  if(!text||button.disabled)return;
  if(pendingEntry?.text!==text)pendingEntry=newActivityLog(text);
  const submitButtons=$$('[data-activity-log-form] button[type="submit"]');
  submitButtons.forEach(submit=>submit.disabled=true);
  input.readOnly=true;
  status.textContent="";
  try{
   await saveNewJournalEntry(pendingEntry);
  }catch(error){
   status.textContent="保存を確認できませんでした。もう一度「追加」を押してください。";
   console.error("Activity log save failed",error);
   return;
  }finally{
   submitButtons.forEach(submit=>submit.disabled=false);
   input.readOnly=false;
  }
  pendingEntry=null;
  input.value="";
  status.textContent="記録しました。";
  renderAll();
  input.focus();
 });
}
function setupActivityLogEditor(){
 const dialog=$("#activityLogEditor"),form=$("#activityLogEditorForm");
 const textField=$("#editActivityLogText"),timestamp=$("#editActivityLogTime"),status=$("#editActivityLogStatus");
 const closeButton=$("#closeActivityLogEditor"),deleteButton=$("#deleteActivityLog");
 const heading=$("#activityLogEditorHeading"),submit=$("#saveActivityLogEditor");
 const placementControls=$("#activityLogPlacementControls"),insertBefore=$("#insertActivityLogBefore"),insertAfter=$("#insertActivityLogAfter");
 const controls=[textField,...form.querySelectorAll("button")];
 let entryId="",saving=false,placement="",pendingEntry=null;
 const findEntry=id=>db.journals.find(entry=>entry.id===id&&ActivityLog.isEntry(entry));

 document.body.addEventListener("click",event=>{
  const button=event.target.closest('[data-action="edit-activity-log"]');
  if(!button)return;
  event.stopImmediatePropagation();
  const entry=findEntry(button.dataset.id);
  if(!entry||!isLive(entry)||dialog.open)return;
  entryId=entry.id;
  placement="";
  pendingEntry=null;
  heading.textContent="行動ログを編集";
  submit.textContent="保存";
  deleteButton.hidden=false;
  placementControls.hidden=!button.closest("#journal");
  textField.value=entry.text;
  const summary=ActivityLog.isSummary(entry);
  textField.maxLength=summary?Math.max(2000,entry.text.length):500;
  timestamp.textContent=`${summary?"追加日時":"記録時刻"} ${dateKey(entry.createdAt)} ${ActivityLog.recordedTime(entry)}`;
  status.textContent="";
  dialog.showModal();
 });

 function startInsertion(side){
  const anchor=findEntry(entryId);
  if(!anchor||saving)return;
  placement=side;
  heading.textContent="行動ログを追記";
  submit.textContent="追記する";
  timestamp.textContent=`${anchor.entryDate} · 選んだログの${side==="before"?"前":"後"}`;
  deleteButton.hidden=true;
  placementControls.hidden=true;
  textField.maxLength=500;
  textField.value="";
  status.textContent="";
  textField.focus();
 }

 async function saveInsertion(anchor,text){
  if(pendingEntry?.text!==text){
   pendingEntry=newActivityLog(text,anchor.entryDate);
   pendingEntry.activityLogPlacement={
    anchorId:anchor.id,side:placement,
    anchorTime:anchor.activityLogPlacement?.anchorTime||anchor.createdAt
   };
  }
  await saveNewJournalEntry(pendingEntry);
 }

 async function saveEntry(remove=false){
  if(saving)return;
  const entry=findEntry(entryId);
  if(!entry||!isLive(entry)){
   status.textContent="この行動ログはすでに削除されています。";
   return;
  }
  const text=textField.value.trim();
  if(!remove&&(!text||text.length>textField.maxLength)){
   status.textContent=`本文を1〜${textField.maxLength}文字で入力してください。`;
   textField.focus();
   return;
  }
  if(remove&&!confirm("この行動ログを削除しますか？"))return;
  if(!placement&&!remove&&text===entry.text){
   dialog.close();
   return;
  }
  saving=true;
  controls.forEach(control=>control.disabled=true);
  status.textContent="";
  try{
   if(placement){
    await saveInsertion(entry,text);
   }else{
    const updatedAt=now();
    const changes=remove?{deletedAt:updatedAt,updatedAt}:{text,updatedAt};
    await saveJournalChanges(entry,changes);
   }
  }catch(error){
   status.textContent="保存を確認できませんでした。もう一度お試しください。";
   console.error("Activity log edit failed",error);
   return;
  }finally{
   saving=false;
   controls.forEach(control=>control.disabled=false);
  }
  dialog.close();
  renderAll();
 }
 form.addEventListener("submit",event=>{
  event.preventDefault();
  return saveEntry();
 });
 deleteButton.addEventListener("click",()=>saveEntry(true));
 insertBefore.addEventListener("click",()=>startInsertion("before"));
 insertAfter.addEventListener("click",()=>startInsertion("after"));
 closeButton.addEventListener("click",()=>dialog.close());
 dialog.addEventListener("cancel",event=>{if(saving)event.preventDefault()});
}
async function copyActivityLog(event){
 const button=event.target.closest("[data-copy-activity-log]");
 if(!button||button.disabled)return;
 const requestedDay=button.dataset.copyActivityLog;
 const logs=activityLogsFor(requestedDay==="today"?currentDay():requestedDay);
 if(!logs.length)return;
 const text=ActivityLog.copyText(logs);
 try{
  await navigator.clipboard.writeText(text);
  button.textContent="コピーしました";
 }catch{
  const selection=document.createElement("textarea"),focused=document.activeElement;
  selection.value=text;
  selection.readOnly=true;
  selection.className="activity-log-copy-buffer";
  document.body.append(selection);
  try{
   selection.select();
   selection.setSelectionRange(0,text.length);
   button.textContent=document.execCommand("copy")?"コピーしました":"コピーできませんでした";
  }catch{
   button.textContent="コピーできませんでした";
  }finally{
   selection.remove();
   focused?.focus({preventScroll:true});
  }
 }
}
function setupPeriodReviewControls(){
 const journal=$("#journal");
 const dialog=$("#periodReviewEditor"),form=$("#periodReviewEditorForm");
 const input=$("#periodReviewText"),status=$("#periodReviewStatus");
 const close=$("#closePeriodReviewEditor"),remove=$("#deletePeriodReview"),save=$("#savePeriodReview");
 let editingId="",period,pendingEntry=null,saving=false;

 function openEditor(entry=null){
  editingId=entry?.id||"";
  period=entry?.reviewPeriod||selectedReviewPeriod();
  pendingEntry=null;
  const title=period.unit==="week"?"週間":"月間";
  $("#periodReviewEditorHeading").textContent=editingId?`${title}の振り返りを編集`:`${title}の振り返りを書く`;
  $("#periodReviewEditorRange").textContent=periodReviewLabel(period);
  input.placeholder=period.unit==="week"?"進んだこと、来週やりたいこと":"今月大事にできたこと、来月も続けたいこと";
  input.value=entry?.text||"";
  status.textContent="";
  remove.hidden=!editingId;
  dialog.showModal();
 }

 async function saveReview(deleting=false){
  if(saving||!period)return;
  const existing=editingId?itemOf("journals",editingId):null;
  if(editingId&&(!existing||!isLive(existing))){
   status.textContent="この振り返りはすでに削除されています。";
   return;
  }
  const text=input.value.trim();
  if(!deleting&&(!text||text.length>input.maxLength)){
   status.textContent="本文を1〜2000文字で入力してください。";
   input.focus();
   return;
  }
  if(deleting&&(!existing||!confirm("この振り返りを削除しますか？")))return;

  saving=true;
  input.readOnly=true;
  [close,remove,save].forEach(button=>button.disabled=true);
  status.textContent="";
  try{
   const stamp=now();
   if(existing){
    await saveJournalChanges(existing,deleting?{deletedAt:stamp,updatedAt:stamp}:{text,updatedAt:stamp});
   }else{
    if(pendingEntry?.text!==text){
     pendingEntry={
      id:uid(),type:"journal",journalKind:Data.reviewJournalKind(period),reviewPeriod:period,
      text,createdAt:stamp,updatedAt:stamp,deletedAt:null,source:"manual"
     };
    }
    await saveNewJournalEntry(pendingEntry);
   }
  }catch(error){
   status.textContent="保存を確認できませんでした。もう一度お試しください。";
   console.error("Period review save failed",error);
   return;
  }finally{
   saving=false;
   input.readOnly=false;
   [close,remove,save].forEach(button=>button.disabled=false);
  }
  pendingEntry=null;
  dialog.close();
  renderReview();
  renderDeleted();
 }

 journal.addEventListener("click",event=>{
  const view=event.target.closest("[data-journal-view]")?.dataset.journalView;
  const day=event.target.closest("[data-open-journal-day]")?.dataset.openJournalDay;
  const week=event.target.closest("[data-open-review-week]")?.dataset.openReviewWeek;
  const editId=event.target.closest("[data-edit-period-review]")?.dataset.editPeriodReview;
  if(view){journalView=view;renderReview()}
  if(day){
   journalView="day";
   $("#reviewDate").value=day;
   renderReview();
  }
  if(week){
   journalView="week";
   reviewPeriodDates.week=week;
   renderReview();
  }
  if(editId){
   const entry=itemOf("journals",editId);
   if(entry?.reviewPeriod&&isLive(entry))openEditor(entry);
  }
 });
 function movePeriod(offset){
  const current=selectedReviewPeriod();
  const target=offset<0?addDays(current.start,-1):addDays(current.end,1);
  if(target>currentDay())return;
  reviewPeriodDates[journalView]=target;
  renderPeriodReview();
 }
 $("#reviewCurrentPeriod").onclick=()=>{reviewPeriodDates[journalView]="";renderPeriodReview()};
 $("#reviewPreviousPeriod").onclick=()=>{
  const current=Data.reviewPeriodFor(journalView,currentDay(),db.settings.weekStartsOn);
  reviewPeriodDates[journalView]=addDays(current.start,-1);
  renderPeriodReview();
 };
 $("#reviewPeriodBack").onclick=()=>movePeriod(-1);
 $("#reviewPeriodForward").onclick=()=>movePeriod(1);
 $("#addPeriodReview").onclick=()=>openEditor();
 close.onclick=()=>dialog.close();
 remove.onclick=()=>saveReview(true);
 dialog.addEventListener("cancel",event=>{if(saving)event.preventDefault()});
 form.addEventListener("submit",event=>{event.preventDefault();return saveReview()});
}
function setupPendingInbox(){
 $("#pendingRecordKind").onchange=updatePendingEditorKind;
 $("#pendingCategory").onchange=event=>{$("#pendingProject").innerHTML=projectOptions(event.target.value)};
 $("#pendingProject").onchange=event=>{
  const project=liveClassification("projects",event.target.value);
  if(project)$("#pendingCategory").value=project.categoryId||"";
 };
 $("#pendingEditorForm").onsubmit=async event=>{
  event.preventDefault();
  const dialog=$("#pendingEditor");
  if(event.submitter?.value==="cancel"){dialog.close();return;}
  const task=db.tasks.find(t=>t.id===dialog.dataset.taskId&&isLive(t));
  const destination=currentDestination({categoryId:$("#pendingCategory").value,projectId:$("#pendingProject").value});
  if(!task||!destination)return;
  if(dialog.dataset.changeId){
   const change=db.aiChanges.find(c=>c.id===dialog.dataset.changeId&&c.status==="pending"&&destinationChange(c));
   if(!change)return;
   Object.assign(change,{
    field:"destination",fromValue:{categoryId:task.categoryId,projectId:task.projectId},toValue:destination,updatedAt:now()
   });
  }else{
   if(!pendingTask(task))return;
   const isPendingWish=$("#pendingRecordKind").value==="wish";
   if(isPendingWish)trackTaskPlanChange(task,null);
   const kindFields=isPendingWish?pendingWishFields($("#pendingWishList").value):{recordKind:"task",wishListId:""};
   Data.updateTask(task,{...destination,...kindFields},"user");
  }
  await persist();
  dialog.close();
  renderAll();
 };

 $("#pendingItems").oninput=event=>{
  const form=event.target.closest("[data-project-proposal-id]");
  if(form)updateProjectProposalActions(form,readProjectProposalDraft(form));
 };
 $("#pendingItems").onsubmit=reviewProjectProposal;
 $("#pendingItems").onclick=async event=>{
  const button=event.target.closest("[data-action]");
  if(!button)return;
  const action=button.dataset.action;
  const taskId=button.closest("[data-task-id]")?.dataset.taskId;
  const changeId=button.closest("[data-change-id]")?.dataset.changeId;
  const task=db.tasks.find(t=>t.id===taskId&&pendingTask(t));
  const change=db.aiChanges.find(c=>c.id===changeId&&c.status==="pending");
  if(action==="edit-pending"&&task){openPendingEditor(task);return;}
  if(action==="edit-change"&&change){
   const target=db.tasks.find(t=>t.id===change.taskId&&isLive(t)&&!pendingTask(t));
   if(target)openPendingEditor(target,change);
   return;
  }
  if(action==="approve-pending"&&task){
   if(!approvePendingTask(task)){alert("登録先を編集してから承認してください。");return;}
  }else if(action==="reject-pending"&&task){
   rejectPendingTask(task);
  }else if(action==="approve-change"&&change){
   if(!approvePendingChange(change)){alert("この提案を承認できません。対象タスクや登録先を確認してください。");return;}
  }else if(action==="reject-change"&&change){
   change.status="rejected";
  }else return;
  await persist();
  renderAll();
 };
 $("#approveAll").onclick=async()=>{
  const tasks=db.tasks.filter(pendingTask),changes=db.aiChanges.filter(c=>c.status==="pending"&&!projectProposal(c));
  const taskResults=tasks.map(approvePendingTask),changeResults=changes.map(approvePendingChange);
  await persist();
  renderAll();
  if([...taskResults,...changeResults].includes(false))alert("一部の項目が承認できませんでした。未承認に残った項目を確認してください。");
 };
}

function setupEvents(){
setupPendingInbox();
$$("[data-activity-log-form]").forEach(setupActivityLogForm);
setupActivityLogEditor();
document.body.addEventListener("click",addJournalActivitySummary);
setupPeriodReviewControls();
document.body.addEventListener("click",copyActivityLog);
document.body.addEventListener("click",e=>{const card=e.target.closest(".selection-mode-item");if(!card||e.target.closest(".selection-check"))return;const page=card.dataset.selectionPage,state=selectionState[page],id=card.dataset.taskId;if(!state||!id)return;e.preventDefault();e.stopImmediatePropagation();state.ids.has(id)?state.ids.delete(id):state.ids.add(id);renderSelectionModes()},true);
document.body.addEventListener("change",e=>{const input=e.target.closest("[data-select-item]");if(!input)return;const state=selectionState[input.dataset.selectionPage];if(!state)return;input.checked?state.ids.add(input.value):state.ids.delete(input.value);renderSelectionModes()});
document.body.addEventListener("click",async e=>{const button=e.target.closest("[data-action]"),action=button?.dataset.action;if(!["toggle-selection-mode","selected-to-wish","selected-to-task","selected-to-project","task-to-wish","task-to-project","wish-to-project"].includes(action))return;e.preventDefault();e.stopImmediatePropagation();const page=button.dataset.selectionPage,state=selectionState[page];if(action==="toggle-selection-mode"&&state){state.active=!state.active;if(!state.active)state.ids.clear();renderSelectionModes();return}if(action==="task-to-wish"||action==="task-to-project"){const task=db.tasks.find(item=>item.id===button.closest("[data-task-id]")?.dataset.taskId&&approved(item));if(!task)return;action==="task-to-wish"?openWishConversion([task.id]):openProjectConversion([task.id]);return}if(action==="wish-to-project"){const wish=db.tasks.find(item=>item.id===button.closest("[data-task-id]")?.dataset.taskId&&isWish(item));if(wish)openProjectConversion([wish.id]);return}const items=selectionItems(page);if(!items.length)return;if(action==="selected-to-wish"){openWishConversion(items.map(item=>item.id));return}if(action==="selected-to-project"){openProjectConversion(items.map(item=>item.id));return}if(action==="selected-to-task"){items.filter(isWish).forEach(convertWishToTask);clearSelectionModes();await persist();renderAll()} });
$("#routineForm").onsubmit=async e=>{e.preventDefault();const active=db.routines.filter(isLive),idealOrder=Math.max(0,...active.map(r=>r.idealOrder||0))+1;db.routines.push(Data.normalizeRoutine({title:$("#routineTitle").value,description:$("#routineDescription").value,idealOrder,dailyDate:currentDay()}));e.target.reset();await persist();renderAll()};
$("#routineCategoryForm").onsubmit=async e=>{e.preventDefault();const categoryId=$("#routineCategorySelect").value,category=db.categories.find(c=>c.id===categoryId&&isLive(c));if(!category||db.routines.some(r=>isLive(r)&&r.itemType==="category"&&r.categoryId===categoryId))return;const active=db.routines.filter(isLive),idealOrder=Math.max(0,...active.map(r=>r.idealOrder||0))+1;db.routines.push(Data.normalizeRoutine({itemType:"category",categoryId,title:category.name,idealOrder,dailyDate:currentDay()}));await persist();renderAll()};
document.body.addEventListener("click",e=>{const view=e.target.closest("[data-routine-view]")?.dataset.routineView;if(view)showRoutineView(view)});
document.body.addEventListener("click",e=>{const button=e.target.closest('[data-action="toggle-routine-category"]');if(!button)return;e.stopImmediatePropagation();const id=button.closest("[data-routine-id]")?.dataset.routineId;if(!id)return;routineCategoryExpanded.has(id)?routineCategoryExpanded.delete(id):routineCategoryExpanded.add(id);renderRoutines();renderRoutineExecution();renderRoutineCategoryPicker()});
document.body.addEventListener("click",async e=>{const button=e.target.closest("[data-action]"),action=button?.dataset.action;if(!["select-routine","skip-routine","clear-routine-plan","complete-routine"].includes(action))return;e.stopImmediatePropagation();const routine=db.routines.find(r=>r.id===(button.closest("[data-routine-id]")?.dataset.routineId||button.dataset.routineId)),active=db.routines.filter(r=>isLive(r)&&r.active),ordered=()=>active.filter(r=>Number.isInteger(r.dailyOrder)).sort((a,b)=>a.dailyOrder-b.dailyOrder),renumber=()=>ordered().forEach((r,i)=>r.dailyOrder=i+1);if(action==="clear-routine-plan")for(const r of active){r.dailyState="undecided";r.dailyOrder=null}if(action==="select-routine"&&routine){if(Number.isInteger(routine.dailyOrder)){routine.dailyState="undecided";routine.dailyOrder=null;renumber()}else{routine.dailyState="selected";routine.dailyOrder=Math.max(0,...ordered().map(r=>r.dailyOrder))+1}}if(action==="skip-routine"&&routine){routine.dailyState=routine.dailyState==="skipped"?"undecided":"skipped";routine.dailyOrder=null;renumber()}if(action==="complete-routine"&&routine){if(completionDateMode==="yesterday"){const day=modeDay(),stamp=now(),check=routineCheck(routine.id,day);if(check){check.checked=!check.checked;check.checkedAt=check.checked?stamp:null;check.updatedAt=stamp}else db.routineChecks.push({id:uid(),type:"routine_check",routineId:routine.id,businessDate:day,checked:true,checkedAt:stamp,createdAt:stamp,updatedAt:stamp})}else routine.dailyState=routine.dailyState==="completed"?(Number.isInteger(routine.dailyOrder)?"selected":"undecided"):"completed"}await persist();renderAll()});
document.body.addEventListener("click",async e=>{const button=e.target.closest('[data-action="complete-routine"]');if(!button)return;e.preventDefault();e.stopImmediatePropagation();const routine=db.routines.find(item=>item.id===(button.closest("[data-routine-id]")?.dataset.routineId||button.dataset.routineId));if(!routine)return;const day=modeDay(),stamp=now(),check=routineCheck(routine.id,day),checked=!check?.checked;if(check){check.checked=checked;check.checkedAt=checked?stamp:null;check.updatedAt=stamp}else db.routineChecks.push({id:uid(),type:"routine_check",routineId:routine.id,businessDate:day,checked:true,checkedAt:stamp,createdAt:stamp,updatedAt:stamp});if(day===currentDay())routine.dailyState=checked?"completed":Number.isInteger(routine.dailyOrder)?"selected":"undecided";await persist();renderAll()},true);
document.body.addEventListener("click",async e=>{const button=e.target.closest("[data-action]"),action=button?.dataset.action;if(!["move-routine-up","move-routine-down","edit-routine","delete-routine"].includes(action))return;e.stopImmediatePropagation();const row=button.closest("[data-routine-id]"),routine=db.routines.find(r=>r.id===row?.dataset.routineId),active=db.routines.filter(r=>isLive(r)&&r.active).sort((a,b)=>a.idealOrder-b.idealOrder);if(!routine)return;if(action==="move-routine-up"||action==="move-routine-down"){const index=active.indexOf(routine),other=active[index+(action==="move-routine-up"?-1:1)];if(other){const value=routine.idealOrder;routine.idealOrder=other.idealOrder;other.idealOrder=value}}if(action==="edit-routine"){const title=prompt("ルーティン名",routine.title);if(title?.trim()){routine.title=title.trim();const description=prompt("説明（空欄でも構いません）",routine.description||"");if(description!==null)routine.description=description.trim();routine.updatedAt=now()}}if(action==="delete-routine"){routine.deletedAt=now();routine.active=false;const selected=db.routines.filter(r=>isLive(r)&&["selected","completed"].includes(r.dailyState)).sort((a,b)=>(a.dailyOrder||999)-(b.dailyOrder||999));selected.forEach((r,i)=>r.dailyOrder=i+1)}await persist();renderAll()});
document.body.addEventListener("click",e=>{const viewButton=e.target.closest("[data-project-view]"),view=viewButton?.dataset.projectView;if(view){$("#projectBrowseView").hidden=view!=="browse";$("#categoryBrowseView").hidden=true;$("#projectManageView").hidden=view!=="manage";$$('#projectViewTabs [data-project-view]').forEach(button=>button.classList.toggle("active",button.dataset.projectView===view));return}const button=e.target.closest('[data-action="toggle-hierarchy"]');if(!button)return;const key=button.dataset.key;hierarchyExpanded.has(key)?hierarchyExpanded.delete(key):hierarchyExpanded.add(key);renderHierarchyTree()});
document.body.addEventListener("click",async e=>{const viewButton=e.target.closest("[data-backlog-view]");if(viewButton){db.settings.backlogView=viewButton.dataset.backlogView;await persist();renderTasks();renderSelectionModes();return}const button=e.target.closest('[data-action^="move-display-"]');if(!button)return;e.stopImmediatePropagation();const kind=button.dataset.kind,item=db[kind]?.find(record=>record.id===button.dataset.id&&isLive(record));if(!item)return;const rows=kind==="categories"?orderedCategories():kind==="wishLists"?orderedWishLists():orderedProjects(item.categoryId||""),index=rows.indexOf(item),offset=button.dataset.action==="move-display-up"?-1:1,other=rows[index+offset];if(!other)return;const itemOrder=item.displayOrder??index+1,otherOrder=other.displayOrder??index+offset+1;item.displayOrder=otherOrder;other.displayOrder=itemOrder;item.updatedAt=other.updatedAt=now();await persist();renderAll()});
document.body.addEventListener("click",async e=>{if(e.target.dataset.action!=="delete-class"||!["categories","projects"].includes(e.target.dataset.kind))return;e.stopImmediatePropagation();const kind=e.target.dataset.kind,item=db[kind].find(record=>record.id===e.target.dataset.id);if(!item)return;item.deletedAt=now();if(kind==="categories"){const childIds=db.projects.filter(p=>p.categoryId===item.id).map(p=>p.id);db.projects.forEach(p=>{if(p.categoryId===item.id)p.categoryId=""});db.tasks.forEach(t=>{if(childIds.includes(t.projectId))Data.updateTask(t,{categoryId:""},"user")})}await persist();renderAll()});
document.body.addEventListener("click",async e=>{if(e.target.dataset.action!=="delete-recurring")return;const row=e.target.closest("[data-rule-id]"),rule=db.recurringRules.find(item=>item.id===row?.dataset.ruleId);if(!rule)return;rule.deletedAt=now();rule.active=false;rule.updatedAt=rule.deletedAt;rule.updatedBy="user";rule.version=(rule.version||1)+1;await persist();renderAll();e.stopImmediatePropagation()});
$$(".nav-button").forEach(b=>b.onclick=()=>{$$(".nav-button,.page").forEach(x=>x.classList.remove("active"));b.classList.add("active");$("#"+b.dataset.page).classList.add("active");if(b.dataset.page==="routines")showRoutineView("execute");$("#moreNav").hidden=true;$("#menuButton").setAttribute("aria-expanded","false");$("#menuButton").classList.toggle("active",b.closest("#moreNav")!==null)});$("#menuButton").onclick=()=>{const menu=$("#moreNav"),willOpen=menu.hidden;menu.hidden=!willOpen;$("#menuButton").setAttribute("aria-expanded",String(willOpen))};
$("#taskEditorForm").onsubmit=async e=>{e.preventDefault();if(e.submitter?.value==="cancel"){$("#taskEditor").close();return}const task=db.tasks.find(item=>item.id===$("#editTaskId").value);if(!task)return;const estimate=Number($("#editTaskEstimate").value),status=$("#editTaskStatus").value,completedDate=$("#editTaskCompletedDate").value,dayPeriod=$("#editTaskDayPeriod").value,weekPeriod=$("#editTaskWeekPeriod").value,monthPeriod=$("#editTaskMonthPeriod").value,todayDate=status==="open"?(dayPeriod==="current"?currentDay():dayPeriod==="next"?tomorrowDay():null):null,completionDay=completedDate||currentDay();trackTaskPlanChange(task,todayDate,{keepPrevious:status==="done"&&task.todayDate===completionDay});Data.updateTask(task,{title:$("#editTaskTitle").value.trim(),description:$("#editTaskDescription").value.trim(),status,todayDate,weekStatusKey:weekPeriod==="current"?currentWeek():weekPeriod==="next"?nextWeekKey():null,monthStatusKey:monthPeriod==="current"?currentMonth():monthPeriod==="next"?nextMonthKey():null,startDate:$("#editTaskStartDate").value||null,dueDate:$("#editTaskDueDate").value||null,categoryId:$("#editTaskCategory").value,projectId:$("#editTaskProject").value,priority:$("#editTaskPriority").value,estimateMinutes:Number.isInteger(estimate)&&estimate>0?estimate:null,completedAt:status==="done"?completionDay+"T12:00:00.000Z":null},"user");await persist();$("#taskEditor").close();renderAll()};
$("#editTaskProject").onchange=e=>{const project=db.projects.find(p=>p.id===e.target.value);if(project)$("#editTaskCategory").value=project.categoryId||""};$("#editTaskCategory").onchange=e=>{$("#editTaskProject").innerHTML=projectOptions(e.target.value,"")};
$("#moveTaskToWish").onclick=()=>{const task=db.tasks.find(item=>item.id===$("#editTaskId").value&&approved(item));if(!task)return;$("#taskEditor").close();openWishConversion([task.id])};
$("#taskToProject").onclick=()=>{const task=db.tasks.find(item=>item.id===$("#editTaskId").value&&approved(item));if(!task)return;$("#taskEditor").close();openProjectConversion([task.id])};
$("#makeTaskRecurring").onclick=()=>{const task=db.tasks.find(item=>item.id===$("#editTaskId").value&&approved(item));if(!task)return;const existingRule=db.recurringRules.find(rule=>isLive(rule)&&rule.id===task.recurrenceRuleId);$("#taskEditor").close();if(existingRule){openRecurringEditor(existingRule.id);return}const estimate=Number($("#editTaskEstimate").value),draft={...task,title:$("#editTaskTitle").value.trim(),description:$("#editTaskDescription").value.trim(),categoryId:$("#editTaskCategory").value,projectId:$("#editTaskProject").value,priority:$("#editTaskPriority").value,estimateMinutes:Number.isInteger(estimate)&&estimate>0?estimate:null,startDate:$("#editTaskStartDate").value||task.startDate};openRecurringEditor("",draft)};
$("#moveToWishForm").onsubmit=async e=>{e.preventDefault();if(e.submitter?.value==="cancel"){pendingWishTaskIds=[];$("#moveToWishDialog").close();return}const listId=$("#moveToWishList").value,tasks=pendingWishTaskIds.map(id=>db.tasks.find(item=>item.id===id&&approved(item))).filter(Boolean);if(!tasks.length)return;tasks.forEach(task=>convertTaskToWish(task,listId));pendingWishTaskIds=[];clearSelectionModes();await persist();$("#moveToWishDialog").close();renderAll()};
$("#projectizeName").oninput=e=>e.target.setCustomValidity("");
$("#projectizeMode").onchange=e=>setProjectizeMode(e.target.value);
$("#projectizeNewCategory").oninput=e=>{$("#projectizeCategory").disabled=Boolean(e.target.value.trim())};
$("#projectizeForm").onsubmit=async e=>{
 e.preventDefault();if(e.submitter?.value==="cancel"){pendingProjectItemIds=[];$("#projectizeDialog").close();return}
 const mode=$("#projectizeMode").value,items=pendingProjectItemIds.map(id=>db.tasks.find(item=>item.id===id&&(approved(item)||isWish(item)))).filter(Boolean);if(!items.length)return;
 let project,categoryId="";
 if(mode==="existing"){
  project=db.projects.find(item=>item.id===$("#projectizeExistingProject").value&&isLive(item));if(!project)return;categoryId=project.categoryId||"";
 }else{
  const name=$("#projectizeName").value.trim(),input=$("#projectizeName"),newCategory=$("#projectizeNewCategory").value.trim();if(!name)return;
  if(db.projects.some(item=>isLive(item)&&item.name.toLowerCase()===name.toLowerCase())){input.setCustomValidity("同じ名前のプロジェクトがあります。既存プロジェクトへの登録を選んでください。");input.reportValidity();return}
  categoryId=newCategory?ensureName("categories",newCategory):$("#projectizeCategory").value;
  const stamp=now();project={id:uid(),name,description:"",categoryId,status:"active",startDate:null,dueDate:null,completionCondition:"",displayOrder:Math.max(0,...orderedProjects(categoryId).map(item=>item.displayOrder||0))+1,createdAt:stamp,updatedAt:stamp,deletedAt:null};db.projects.push(project)
 }
 items.forEach(item=>{trackTaskPlanChange(item,null);Data.updateTask(item,{categoryId,projectId:project.id,todayDate:null},"user")});pendingProjectItemIds=[];clearSelectionModes();await persist();$("#projectizeDialog").close();renderAll()
};
$("#wishForm").onsubmit=async e=>{e.preventDefault();const title=$("#wishTitle").value.trim();if(!title)return;await addTask({title,recordKind:"wish",wishListId:$("#wishListForNew").value});e.target.reset();renderAll()};
$("#wishListForm").onsubmit=async e=>{e.preventDefault();const name=$("#wishListName").value.trim();if(!name||db.wishLists.some(list=>isLive(list)&&list.name.toLowerCase()===name.toLowerCase()))return;const stamp=now();db.wishLists.push({id:uid(),type:"wish_list",name,displayOrder:Math.max(0,...orderedWishLists().map(list=>list.displayOrder||0))+1,createdAt:stamp,updatedAt:stamp,deletedAt:null});e.target.reset();await persist();renderAll()};
$("#wishEditorForm").onsubmit=async e=>{e.preventDefault();if(e.submitter?.value==="cancel"){$("#wishEditor").close();return}const wish=db.tasks.find(item=>item.id===$("#editWishId").value&&isWish(item));if(!wish)return;const selectedDate=$("#editWishCreatedDate").value,createdAt=selectedDate?selectedDate+wish.createdAt.slice(10):wish.createdAt,weekPeriod=$("#editWishWeekPeriod").value,monthPeriod=$("#editWishMonthPeriod").value;Data.updateTask(wish,{title:$("#editWishTitle").value.trim(),description:$("#editWishDescription").value.trim(),wishListId:$("#editWishList").value,categoryId:$("#editWishCategory").value,projectId:$("#editWishProject").value,weekStatusKey:weekPeriod==="current"?currentWeek():weekPeriod==="next"?nextWeekKey():null,monthStatusKey:monthPeriod==="current"?currentMonth():monthPeriod==="next"?nextMonthKey():null,createdAt,createdDate:selectedDate},"user");await persist();$("#wishEditor").close();renderAll()};
$("#editWishProject").onchange=e=>{const project=db.projects.find(p=>p.id===e.target.value);if(project)$("#editWishCategory").value=project.categoryId||""};$("#editWishCategory").onchange=e=>{$("#editWishProject").innerHTML=projectOptions(e.target.value,"")};
$("#wishEditorToTask").onclick=async()=>{const wish=db.tasks.find(item=>item.id===$("#editWishId").value&&isWish(item));if(!wish)return;convertWishToTask(wish);await persist();$("#wishEditor").close();renderAll()};
$("#wishToProject").onclick=()=>{const wish=db.tasks.find(item=>item.id===$("#editWishId").value&&isWish(item));if(!wish)return;$("#wishEditor").close();openProjectConversion([wish.id])};
$("#deleteWish").onclick=async()=>{const wish=db.tasks.find(item=>item.id===$("#editWishId").value&&isWish(item));if(!wish||!confirm("このWishを削除しますか？"))return;Data.updateTask(wish,{deletedAt:now()},"user");await persist();$("#wishEditor").close();renderAll()};
document.body.addEventListener("click",async e=>{const tab=e.target.closest("[data-wish-list-tab]");if(tab){selectedWishListTab=tab.dataset.wishListTab;renderWishlist();return}const view=e.target.closest("[data-wish-view]");if(view){db.settings.wishView=view.dataset.wishView;await persist();renderWishlist();return}const button=e.target.closest("[data-action]"),action=button?.dataset.action;if(!["edit-wish","wish-to-task","delete-wish","rename-wish-list","delete-wish-list"].includes(action))return;e.stopImmediatePropagation();if(["edit-wish","wish-to-task","delete-wish"].includes(action)){const wish=db.tasks.find(item=>item.id===button.closest("[data-task-id]")?.dataset.taskId&&isWish(item));if(!wish)return;if(action==="edit-wish"){openWishEditor(wish.id);return}if(action==="wish-to-task")convertWishToTask(wish);if(action==="delete-wish")Data.updateTask(wish,{deletedAt:now()},"user")}else{const list=db.wishLists.find(item=>item.id===button.closest("[data-wish-list-id]")?.dataset.wishListId&&isLive(item));if(!list)return;if(action==="rename-wish-list"){const value=prompt("Wishリスト名",list.name);if(!value?.trim()||db.wishLists.some(item=>isLive(item)&&item.id!==list.id&&item.name.toLowerCase()===value.trim().toLowerCase()))return;list.name=value.trim();list.updatedAt=now()}if(action==="delete-wish-list"){if(!confirm(`「${list.name}」を削除しますか？\n中のWishは「リスト未設定」へ移ります。`))return;list.deletedAt=now();list.updatedAt=list.deletedAt;db.tasks.filter(wish=>isWish(wish)&&wish.wishListId===list.id).forEach(wish=>Data.updateTask(wish,{wishListId:""},"user"))}}await persist();renderAll()});
$("#addRecurringRule").onclick=()=>openRecurringEditor();$("#editRecurringFrequency").onchange=updateRecurringFields;$("#editRecurringCategory").onchange=e=>{$("#editRecurringProject").innerHTML=projectOptions(e.target.value,"")};$("#editRecurringProject").onchange=e=>{const project=db.projects.find(item=>item.id===e.target.value);if(project)$("#editRecurringCategory").value=project.categoryId||""};
$("#recurringEditorForm").onsubmit=async e=>{e.preventDefault();if(e.submitter?.value==="cancel"){ $("#recurringEditor").close();return}const ruleId=$("#editRecurringId").value,sourceTask=db.tasks.find(item=>item.id===$("#editRecurringSourceTaskId").value&&approved(item)),existing=db.recurringRules.find(item=>item.id===ruleId),source=recurringSourceDraft||sourceTask,value={...(existing||{}),id:existing?.id||uid(),title:$("#editRecurringTitle").value.trim(),description:existing?.description||source?.description||"",categoryId:$("#editRecurringCategory").value,projectId:$("#editRecurringProject").value,priority:existing?.priority||source?.priority||"none",estimateMinutes:existing?.estimateMinutes||source?.estimateMinutes||null,frequency:$("#editRecurringFrequency").value,interval:Number($("#editRecurringInterval").value)||1,daysOfWeek:$$('#recurringWeekdays input:checked').map(input=>Number(input.value)),dayOfMonth:Number($("#editRecurringDayOfMonth").value)||1,startDate:$("#editRecurringStartDate").value,endDate:$("#editRecurringEndDate").value||null,active:existing?.active!==false,updatedAt:now(),updatedBy:"user",version:(existing?.version||0)+1};const normalized=Data.normalizeRecurringRule(value);if(existing)Object.assign(existing,normalized);else db.recurringRules.push(normalized);if(sourceTask&&!existing){Data.updateTask(sourceTask,{title:normalized.title,description:normalized.description,categoryId:normalized.categoryId,projectId:normalized.projectId,priority:normalized.priority,estimateMinutes:normalized.estimateMinutes,recurrenceRuleId:normalized.id,occurrenceDate:normalized.startDate},"user")}Data.generateDueTasks(db,currentDay());await persist();$("#recurringEditor").close();renderAll()};
document.body.addEventListener("click",e=>{const button=e.target.closest("[data-capture-kind]"),form=button?.closest("[data-quick-capture]");if(!button||!form)return;setQuickCaptureMode(form,button.dataset.captureKind);form.querySelector("[data-capture-title]")?.focus()});
$("#taskForm").onsubmit=async e=>{e.preventDefault();await submitQuickCapture(e.currentTarget)};$("#todayTaskForm").onsubmit=async e=>{e.preventDefault();await submitQuickCapture(e.currentTarget)};$("#todayThemeAddForm").onsubmit=async e=>{e.preventDefault();const theme=db.themes.find(item=>item.id===$("#todayThemeAddSelect").value&&isLive(item));if(!theme)return;theme.showDates=[...new Set([...(theme.showDates||[]),modeDay()])];theme.updatedAt=now();await persist();renderAll()};$("#journalForm").onsubmit=async e=>{e.preventDefault();db.journals.push({id:uid(),type:"journal",journalKind:"standard",text:$("#journalText").value.trim(),entryDate:$("#reviewDate").value||currentDay(),themeId:"",journalCategoryId:"",createdAt:now(),updatedAt:now(),deletedAt:null,source:"manual"});await persist();$("#journalText").value="";renderAll()};$("#oneLineForm").onsubmit=async e=>{e.preventDefault();const text=$("#oneLineText").value.trim(),journalCategoryId=$("#oneLineCategory").value;if(!text||!journalCategoryId)return;const stamp=now();db.journals.push({id:uid(),type:"journal",journalKind:"one_line",text,entryDate:$("#reviewDate").value||currentDay(),themeId:"",journalCategoryId,createdAt:stamp,updatedAt:stamp,deletedAt:null,source:"manual"});$("#oneLineText").value="";await persist();renderAll()};$("#journalCategoryForm").onsubmit=async e=>{e.preventDefault();const name=$("#journalCategoryName").value.trim();if(!name||db.journalCategories.some(category=>isLive(category)&&category.name.toLowerCase()===name.toLowerCase()))return;const stamp=now();db.journalCategories.push({id:uid(),type:"journal_category",name,active:true,createdAt:stamp,updatedAt:stamp,deletedAt:null});e.target.reset();await persist();renderAll()};
document.body.addEventListener("click",async e=>{const button=e.target.closest('[data-action="rename-journal-category"],[data-action="delete-journal-category"]');if(!button)return;e.stopImmediatePropagation();const category=db.journalCategories.find(item=>item.id===button.closest("[data-journal-category-id]")?.dataset.journalCategoryId&&isLive(item));if(!category)return;if(button.dataset.action==="rename-journal-category"){const value=prompt("ひとこと日記のテーマ名",category.name);if(!value?.trim()||db.journalCategories.some(item=>isLive(item)&&item.id!==category.id&&item.name.toLowerCase()===value.trim().toLowerCase()))return;category.name=value.trim();category.updatedAt=now()}else{if(!confirm(`「${category.name}」を終了しますか？\n過去のひとこと日記は残り、振り返りから見られます。`))return;category.active=false;category.deletedAt=now();category.updatedAt=category.deletedAt}await persist();renderAll()});
document.body.addEventListener("click",async e=>{const button=e.target.closest("[data-action]"),action=button?.dataset.action;if(!["toggle-theme-check","theme-note"].includes(action))return;e.stopImmediatePropagation();const row=button.closest("[data-theme-id]"),theme=db.themes.find(item=>item.id===row?.dataset.themeId&&isLive(item));if(!theme)return;if(action==="theme-note"){openQuickJournal(theme.id);return}const existing=themeCheck(theme.id);if(existing)existing.deletedAt=now();else{const stamp=now();db.themeChecks.push({id:uid(),type:"theme_check",themeId:theme.id,businessDate:modeDay(),note:"",minutes:null,count:null,journalId:"",checkedAt:stamp,createdAt:stamp,updatedAt:stamp,deletedAt:null})}await persist();renderAll()});$("#quickJournalClose").onclick=()=>$("#quickJournalDialog").close();$("#quickJournalForm").onsubmit=async e=>{e.preventDefault();const themeId=$("#quickJournalThemeId").value,text=$("#quickJournalText").value.trim(),existing=themeCheck(themeId),stamp=now();if(existing){existing.note=text;existing.updatedAt=stamp}else db.themeChecks.push({id:uid(),type:"theme_check",themeId,businessDate:modeDay(),note:text,minutes:null,count:null,journalId:"",checkedAt:stamp,createdAt:stamp,updatedAt:stamp,deletedAt:null});await persist();$("#quickJournalDialog").close();renderAll()};
document.body.addEventListener("click",e=>{const button=e.target.closest("[data-action]"),action=button?.dataset.action;if(!["close-manage-section","edit-one-line"].includes(action))return;e.stopImmediatePropagation();if(action==="close-manage-section"){const details=button.closest("details");details.open=false;details.scrollIntoView({behavior:"smooth",block:"start"});return}openOneLineEditor(button.closest("[data-journal-id]")?.dataset.journalId)});
$("#oneLineEditorForm").onsubmit=async e=>{e.preventDefault();if(e.submitter?.value==="cancel"){$("#oneLineEditor").close();return}const journal=db.journals.find(j=>j.id===$("#editOneLineId").value);if(!journal)return;journal.entryDate=$("#editOneLineDate").value;journal.journalCategoryId=$("#editOneLineCategory").value;journal.text=$("#editOneLineText").value.trim();journal.updatedAt=now();await persist();$("#oneLineEditor").close();renderAll()};$("#deleteOneLine").onclick=async()=>{const journal=db.journals.find(j=>j.id===$("#editOneLineId").value);if(!journal||!confirm("このひとこと日記を削除しますか？"))return;journal.deletedAt=now();journal.updatedAt=journal.deletedAt;await persist();$("#oneLineEditor").close();renderAll()};
$("#patrolPlaceForm").onsubmit=async e=>{e.preventDefault();const name=$("#patrolPlaceName").value.trim();if(!name||db.patrolPlaces.some(p=>isLive(p)&&p.name.toLowerCase()===name.toLowerCase()))return;const order=Math.max(0,...db.patrolPlaces.filter(isLive).map(p=>p.order||0))+1,stamp=now();db.patrolPlaces.push({id:uid(),type:"patrol_place",name,order,active:true,createdAt:stamp,updatedAt:stamp,deletedAt:null});e.target.reset();await persist();renderAll()};$("#previousPatrolWeek").onclick=()=>{patrolHistoryWeek=addDays(patrolHistoryWeek||currentWeek(),-7);renderPatrolManage()};$("#nextPatrolWeek").onclick=()=>{if((patrolHistoryWeek||currentWeek())<currentWeek())patrolHistoryWeek=addDays(patrolHistoryWeek||currentWeek(),7);renderPatrolManage()};
document.body.addEventListener("click",async e=>{const button=e.target.closest("[data-action]"),action=button?.dataset.action;if(!["toggle-patrol","toggle-patrol-date","move-patrol-up","move-patrol-down","rename-patrol","toggle-patrol-active","delete-patrol"].includes(action))return;e.stopImmediatePropagation();const placeId=button.dataset.id||button.closest("[data-patrol-id]")?.dataset.patrolId,place=db.patrolPlaces.find(p=>p.id===placeId);if(!place)return;if(action==="toggle-patrol"||action==="toggle-patrol-date"){const day=action==="toggle-patrol-date"?button.dataset.day:modeDay(),backfilled=day<currentDay(),existing=patrolCheck(place.id,day);if(action==="toggle-patrol-date"&&backfilled&&!existing?.checked&&!confirm(`${day} の「${place.name}」を確認済みにしますか？`))return;const stamp=now();if(existing){existing.checked=!existing.checked;existing.checkedAt=existing.checked?stamp:null;existing.uncheckedAt=existing.checked?null:stamp;existing.backfilled=existing.checked&&backfilled;existing.updatedAt=stamp}else db.patrolChecks.push({id:uid(),type:"patrol_check",patrolPlaceId:place.id,businessDate:day,checked:true,checkedAt:stamp,uncheckedAt:null,backfilled,createdAt:stamp,updatedAt:stamp})}if(action==="rename-patrol"){const value=prompt("巡回場所の名前",place.name);if(value?.trim()&&!db.patrolPlaces.some(p=>isLive(p)&&p.id!==place.id&&p.name.toLowerCase()===value.trim().toLowerCase())){place.name=value.trim();place.updatedAt=now()}}if(action==="toggle-patrol-active"){place.active=!place.active;place.updatedAt=now()}if(action==="delete-patrol"&&!db.patrolChecks.some(c=>c.patrolPlaceId===place.id)){place.deletedAt=now();place.active=false}if(action==="move-patrol-up"||action==="move-patrol-down"){const places=patrolPlaces(),index=places.indexOf(place),other=places[index+(action==="move-patrol-up"?-1:1)];if(other){const order=place.order;place.order=other.order;other.order=order;place.updatedAt=other.updatedAt=now()}}await persist();renderAll()});
$("#previousDay").onclick=()=>shiftReview(-1);
$("#nextDay").onclick=()=>shiftReview(1);
$("#previousMonth").onclick=()=>shiftMonth(-1);
$("#nextMonth").onclick=()=>shiftMonth(1);
$("#reviewDate").onchange=renderReview;
$("#reviewOneLineThemeFilter").onchange=renderOneLineReview;
$("#reviewOneLinePeriod").onchange=renderOneLineReview;
$("#reviewCalendar").onclick=event=>{
 const day=event.target.closest("[data-date]")?.dataset.date;
 if(!day)return;
 $("#reviewDate").value=day;
 renderReview();
};
for(const kind of ["category","project"])$("#"+kind+"Form").onsubmit=async e=>{e.preventDefault();const input=$("#"+kind+"Name");ensureName(kind==="category"?"categories":"projects",input.value);input.value="";await persist();renderAll()};$("#themeFrequency").onchange=e=>{$("#themeWeekdays").hidden=e.target.value!=="weekdays";$("#themeWeeklyTargetField").hidden=e.target.value!=="weekly"};$("#themeCategory").onchange=e=>{$("#themeProject").innerHTML=projectOptions(e.target.value,"")};$("#themeProject").onchange=e=>{const project=db.projects.find(item=>item.id===e.target.value);if(project)$("#themeCategory").value=project.categoryId||""};$("#themeForm").onsubmit=async e=>{e.preventDefault();const name=$("#themeName").value.trim(),frequency=$("#themeFrequency").value;if(name&&!db.themes.some(t=>isLive(t)&&t.name.toLowerCase()===name.toLowerCase())){const stamp=now();db.themes.push({id:uid(),type:"theme",name,description:"",categoryId:$("#themeCategory").value,projectId:$("#themeProject").value,frequency,daysOfWeek:frequency==="weekdays"?$$('#themeWeekdays input:checked').map(input=>Number(input.value)):[],weeklyTarget:frequency==="weekly"?Number($("#themeWeeklyTarget").value)||1:null,active:true,createdAt:stamp,updatedAt:stamp,endedAt:null,deletedAt:null})}e.target.reset();$("#themeWeekdays").hidden=true;$("#themeWeeklyTargetField").hidden=true;await persist();renderAll()};$("#editThemeFrequency").onchange=updateThemeEditorFields;$("#editThemeCategory").onchange=e=>{$("#editThemeProject").innerHTML=projectOptions(e.target.value,"")};$("#editThemeProject").onchange=e=>{const project=db.projects.find(item=>item.id===e.target.value);if(project)$("#editThemeCategory").value=project.categoryId||""};$("#themeEditorForm").onsubmit=async e=>{e.preventDefault();if(e.submitter?.value==="cancel"){$("#themeEditor").close();return}const theme=db.themes.find(item=>item.id===$("#editThemeId").value&&isLive(item));if(!theme)return;const frequency=$("#editThemeFrequency").value,active=$("#editThemeActive").checked;Object.assign(theme,{name:$("#editThemeName").value.trim(),description:$("#editThemeDescription").value.trim(),categoryId:$("#editThemeCategory").value,projectId:$("#editThemeProject").value,frequency,daysOfWeek:frequency==="weekdays"?$$('#editThemeWeekdays input:checked').map(input=>Number(input.value)):[],weeklyTarget:frequency==="weekly"?Number($("#editThemeWeeklyTarget").value)||1:null,active,endedAt:active?null:theme.endedAt||now(),updatedAt:now()});await persist();$("#themeEditor").close();renderAll()};$("#deleteThemeFromEditor").onclick=async()=>{const theme=db.themes.find(item=>item.id===$("#editThemeId").value&&isLive(item));if(!theme||!confirm("この継続テーマを削除しますか？\n過去のチェック記録は保持されます。"))return;theme.deletedAt=now();theme.active=false;theme.endedAt=theme.endedAt||theme.deletedAt;await persist();$("#themeEditor").close();renderAll()};
document.body.addEventListener("click",e=>{const button=e.target.closest('[data-action="edit-theme"]');if(!button)return;e.stopImmediatePropagation();openThemeEditor(button.dataset.id||button.closest("[data-theme-id]")?.dataset.themeId)});
$("#classificationTasks").onchange=async e=>{const row=e.target.closest("[data-task-id]"),task=db.tasks.find(t=>t.id===row?.dataset.taskId),field=e.target.dataset.field;if(!task||!field)return;if(field==="projectId"){const project=db.projects.find(p=>p.id===e.target.value);Data.updateTask(task,{projectId:e.target.value,categoryId:project?.categoryId||task.categoryId},"user")}else if(task.projectId)Data.updateTask(task,{categoryId:e.target.value,projectId:""},"user");else Data.updateTask(task,{categoryId:e.target.value},"user");await persist();renderAll()};
$("#hierarchyAdminList").onchange=async e=>{if(e.target.dataset.field!=="project-status")return;const project=db.projects.find(item=>item.id===e.target.closest("[data-project-id]")?.dataset.projectId);if(!project)return;project.status=e.target.value;project.updatedAt=now();await persist();renderAll()};
$("#hierarchyAdminList").onclick=e=>{const button=e.target.closest('[data-action="edit-project-details"]');if(button)openProjectEditor(button.dataset.id)};$("#projectEditorForm").onsubmit=async e=>{e.preventDefault();if(e.submitter?.value==="cancel"){ $("#projectEditor").close();return}const project=db.projects.find(item=>item.id===$("#editProjectId").value&&isLive(item));if(!project)return;const categoryId=$("#editProjectCategory").value,categoryChanged=(project.categoryId||"")!==categoryId;Object.assign(project,{name:$("#editProjectName").value.trim(),description:$("#editProjectDescription").value.trim(),categoryId,status:$("#editProjectStatus").value,startDate:$("#editProjectStart").value||null,dueDate:$("#editProjectDue").value||null,completionCondition:$("#editProjectCompletion").value.trim(),updatedAt:now()});if(categoryChanged)db.tasks.filter(task=>task.projectId===project.id).forEach(task=>Data.updateTask(task,{categoryId},"user"));db.themes.filter(theme=>theme.projectId===project.id).forEach(theme=>{theme.categoryId=categoryId;theme.updatedAt=now()});await persist();$("#projectEditor").close();renderAll()};
$("#projectBrowseView").onsubmit=async e=>{const form=e.target.closest(".context-note-form");if(!form)return;e.preventDefault();const input=form.querySelector("input"),text=input.value.trim();if(!text)return;const stamp=now();db.contextNotes.push({id:uid(),type:"context_note",targetType:form.dataset.targetType,targetId:form.dataset.targetId,text,createdAt:stamp,updatedAt:stamp,deletedAt:null});input.value="";await persist();renderAll()};$("#projectBrowseView").addEventListener("click",async e=>{const button=e.target.closest('[data-action="delete-context-note"]');if(!button)return;e.stopImmediatePropagation();const note=db.contextNotes.find(item=>item.id===button.closest("[data-note-id]")?.dataset.noteId);if(!note)return;note.deletedAt=now();note.updatedAt=note.deletedAt;await persist();renderAll()});
$("#projectBrowseView").addEventListener("submit",async e=>{const form=e.target.closest(".project-quick-task-form");if(!form)return;e.preventDefault();e.stopImmediatePropagation();const project=db.projects.find(item=>item.id===form.dataset.projectId&&isLive(item)),input=form.querySelector("input"),title=input.value.trim();if(!project||!title)return;await addTask({title,categoryId:project.categoryId||"",projectId:project.id});input.value="";renderAll()},true);
document.body.addEventListener("click",e=>{const open=e.target.closest('[data-action="open-project-add"]');if(open){e.preventDefault();e.stopImmediatePropagation();openProjectAddDialog(open.dataset.id);return}if(e.target.closest('[data-action="toggle-hierarchy"]'))queueMicrotask(enhanceProjectAssignmentControls)},true);
$("#closeProjectAddDialog").onclick=()=>$("#projectAddDialog").close();$("#projectAssignmentSearch").oninput=renderProjectAssignmentCandidates;
$("#projectQuickThemeForm").onsubmit=async e=>{e.preventDefault();const project=db.projects.find(item=>item.id===$("#projectAddProjectId").value&&isLive(item)),name=$("#projectQuickThemeName").value.trim(),frequency=$("#projectQuickThemeFrequency").value;if(!project||!name||db.themes.some(theme=>isLive(theme)&&theme.name.toLowerCase()===name.toLowerCase()))return;const stamp=now();db.themes.push({id:uid(),type:"theme",name,description:"",categoryId:project.categoryId||"",projectId:project.id,frequency,daysOfWeek:frequency==="weekdays"?[1,2,3,4,5]:[],weeklyTarget:frequency==="weekly"?3:null,showDates:[],active:true,createdAt:stamp,updatedAt:stamp,endedAt:null,deletedAt:null});e.target.reset();await persist();renderProjectAssignmentCandidates();renderAll()};
$("#applyProjectAssignments").onclick=async()=>{const project=db.projects.find(item=>item.id===$("#projectAddProjectId").value&&isLive(item));if(!project)return;const selected=$$("#projectAssignmentList input:checked");if(!selected.length)return;const moving=selected.some(input=>{const item=input.dataset.kind==="task"?db.tasks.find(row=>row.id===input.value):db.themes.find(row=>row.id===input.value);return Boolean(item?.projectId&&item.projectId!==project.id)});if(moving&&!confirm(`別のプロジェクトにある項目を「${project.name}」へ移動しますか？`))return;for(const input of selected){if(input.dataset.kind==="task"){const task=db.tasks.find(item=>item.id===input.value&&approved(item));if(task)Data.updateTask(task,{categoryId:project.categoryId||"",projectId:project.id},"user")}else{const theme=db.themes.find(item=>item.id===input.value&&isLive(item));if(theme)Object.assign(theme,{categoryId:project.categoryId||"",projectId:project.id,updatedAt:now()})}}await persist();$("#projectAddDialog").close();renderAll()};
$("#weekStartsOn").onchange=async e=>{db.settings.weekStartsOn=Number(e.target.value);patrolHistoryWeek=currentWeek();reconcilePeriodStatuses();await persist();renderAll()};
$("#outlook").onclick=async e=>{const view=e.target.closest("[data-outlook-view]");if(view){outlookView=view.dataset.outlookView;renderPeriodTasks();renderRecordViews();return}const remove=e.target.closest('[data-action="delete-focus"]');if(remove){const focus=db.monthlyFocuses.find(item=>item.id===remove.closest("[data-focus-id]")?.dataset.focusId);if(focus){focus.deletedAt=now();focus.updatedAt=focus.deletedAt;await persist();renderAll()}}};$("#outlookThemeFilter").onchange=()=>{renderPeriodTasks();renderRecordViews()};$("#monthlyFocusForm").onsubmit=async e=>{e.preventDefault();const [targetType,targetId]=$("#monthlyFocusTarget").value.split(":"),intention=$("#monthlyFocusIntention").value.trim();if(!targetId)return;const existing=db.monthlyFocuses.find(focus=>isLive(focus)&&focus.monthKey===currentMonth()&&focus.targetType===targetType&&focus.targetId===targetId);if(existing)existing.intention=intention;else{const stamp=now();db.monthlyFocuses.push({id:uid(),type:"monthly_focus",monthKey:currentMonth(),targetType,targetId,intention,reflection:"",carryForward:false,createdAt:stamp,updatedAt:stamp,deletedAt:null})}e.target.reset();await persist();renderAll()};
$("#dayRolloverTime").onchange=async e=>{db.settings.dayRolloverTime=e.target.value;reconcilePeriodStatuses();reconcileRoutines();lastToday=currentDay();await persist();renderAll()};
$("#purgeAllDeleted").onclick=async()=>{const count=db.tasks.filter(x=>x.deletedAt).length+db.journals.filter(x=>x.deletedAt).length+db.contextNotes.filter(x=>x.deletedAt).length;if(!count||!confirm(`削除済みの記録 ${count}件をすべて完全に削除しますか？\nこの操作は元に戻せません。`))return;db.tasks=db.tasks.filter(x=>!x.deletedAt);db.journals=db.journals.filter(x=>!x.deletedAt);db.contextNotes=db.contextNotes.filter(x=>!x.deletedAt);await persist();renderAll()};
document.body.addEventListener("click",async e=>{const button=e.target.closest("[data-action]"),action=button?.dataset.action,row=button?.closest('[data-kind="contextNote"]');if(!row||!["restore","purge"].includes(action))return;e.stopImmediatePropagation();const index=db.contextNotes.findIndex(note=>note.id===row.dataset.id);if(index<0)return;if(action==="restore")db.contextNotes[index].deletedAt=null;else if(confirm("このメモを完全に削除しますか？"))db.contextNotes.splice(index,1);else return;await persist();renderAll()});
document.body.addEventListener("click",async e=>{const a=e.target.dataset.action;if(!a)return;if(a==="edit-task"){openTaskEditor(e.target.closest("[data-task-id]")?.dataset.taskId);return}if(a==="edit-recurring"){openRecurringEditor(e.target.closest("[data-rule-id]")?.dataset.ruleId);return}if(a==="toggle-recurring"){const rule=db.recurringRules.find(item=>item.id===e.target.closest("[data-rule-id]")?.dataset.ruleId);if(rule){rule.active=!rule.active;rule.updatedAt=now();rule.updatedBy="user";rule.version=(rule.version||1)+1}}if(a==="menu"){const p=e.target.nextElementSibling;$$(".menu-panel").forEach(x=>{if(x!==p)x.hidden=true});p.hidden=!p.hidden;return}if(["star","complete","delete","change-date"].includes(a))return actTask(e.target,a);if(a==="delete-journal"){const j=db.journals.find(x=>x.id===e.target.closest("[data-journal-id]")?.dataset.journalId);if(j)j.deletedAt=now()}if(a==="rename-class"){const item=db[e.target.dataset.kind].find(x=>x.id===e.target.dataset.id),value=prompt("新しい名前",item?.name);if(item&&value?.trim())item.name=value.trim()}if(a==="delete-class"){const kind=e.target.dataset.kind,id=e.target.dataset.id,item=db[kind].find(x=>x.id===id);if(item){item.deletedAt=now();const field=kind==="categories"?"categoryId":"projectId";db.tasks.forEach(t=>{if(t[field]===id)Data.updateTask(t,{[field]:""},"user")})}}if(a==="rename-theme"){const item=db.themes.find(t=>t.id===e.target.dataset.id),value=prompt("新しいテーマ名",item?.name);if(item&&value?.trim())item.name=value.trim()}if(a==="toggle-theme"){const item=db.themes.find(t=>t.id===e.target.dataset.id);if(item){item.active=!item.active;item.endedAt=item.active?null:now()}}if(a==="restore"||a==="purge"){const row=e.target.closest("[data-kind]"),list=row.dataset.kind==="task"?db.tasks:db.journals,index=list.findIndex(x=>x.id===row.dataset.id);if(a==="restore")list[index].deletedAt=null;else if(confirm("完全に削除しますか？"))list.splice(index,1)}await persist();renderAll()});
$("#exportBackup").onclick=()=>{const blob=new Blob([JSON.stringify(db,null,2)],{type:"application/json"}),a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="simple-step-v2-"+dateKey()+".json";a.click();URL.revokeObjectURL(a.href)};$("#importBackup").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const value=Data.migrate(JSON.parse(await f.text()));if(!confirm("現在のVer.2データを、バックアップの内容に置き換えますか？"))return;db=value;await persist();renderAll()}catch{alert("有効なバックアップではありません。")}e.target.value=""}
}
async function initialize(){await window.SimpleStepCloud?.ready;db=await Data.repository.load();lastToday=currentDay();activeDate=lastToday;calendarMonth=activeDate.slice(0,7);reconcilePeriodStatuses();reconcileRoutines();Data.generateDueTasks(db,lastToday);await persist();$("#reviewDate").value=activeDate;setupRoutinePage();setupProjectViews();setupHierarchyManagement();setupManageAccordions();setupEvents();renderAll();const settingsGrid=$("#settings .settings-grid");if(settingsGrid&&!$("#cloudAccountCard")){const card=document.createElement("section");card.id="cloudAccountCard";card.className="card";card.innerHTML=`<h2>オンライン保存</h2><p>Supabaseにログイン中です。PCとスマートフォンで同じデータを利用できます。</p><button id="cloudSignOut" class="secondary-button" type="button">ログアウト</button>`;settingsGrid.append(card);$("#cloudSignOut").onclick=()=>window.SimpleStepCloud.signOut()}if(localStorage.getItem(LEGACY_KEY)&&!localStorage.getItem(Data.STORAGE_KEY+"-legacy-noted"))localStorage.setItem(Data.STORAGE_KEY+"-legacy-noted",now());setInterval(async()=>{const day=currentDay();if(day!==lastToday){if($("#reviewDate").value===lastToday)$("#reviewDate").value=day;lastToday=day;reconcilePeriodStatuses();reconcileRoutines();Data.generateDueTasks(db,lastToday);renderAll();await persist().catch(error=>console.error("Day rollover save failed",error))}},60000);document.addEventListener("visibilitychange",async()=>{if(document.visibilityState!=="visible")return;try{const fresh=await Data.repository.refresh();if(fresh){db=fresh;const day=currentDay();if($("#reviewDate").value===lastToday)$("#reviewDate").value=day;lastToday=day;reconcilePeriodStatuses();reconcileRoutines();renderAll()}}catch(error){console.error("Cloud refresh failed",error)}})}
initialize().catch(err=>{console.error(err);alert("データの読み込みに失敗しました。")});
