(function () {
  "use strict";

  const STORAGE_KEY = "simple-step-v2-db";
  const SCHEMA_VERSION = 13;
  const PRIORITIES = ["none", "low", "medium", "high", "urgent"];
  const COLLECTION_TYPES = Object.freeze({
    categories: "category", projects: "project", themes: "theme", themeChecks: "theme_check",
    monthlyFocuses: "monthly_focus", contextNotes: "context_note", tasks: "task", taskDayPlans: "task_day_plan",
    wishLists: "wish_list", journals: "journal", journalCategories: "journal_category",
    recurringRules: "recurring_rule", routines: "routine", routineChecks: "routine_check",
    patrolPlaces: "patrol_place", patrolChecks: "patrol_check", aiChanges: "ai_change",
    importHistory: "import_history"
  });

  const now = () => new Date().toISOString();
  const id = () => crypto.randomUUID();
  const dateKey = (value = new Date()) => {
    const date = new Date(value);
    return [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0")
    ].join("-");
  };

  function businessDateKey(settings = {}, value = new Date()) {
    const date = new Date(value);
    const [hour, minute] = String(settings.dayRolloverTime || "00:00").split(":").map(Number);
    const boundaryMinutes = (Number.isInteger(hour) ? hour : 0) * 60 + (Number.isInteger(minute) ? minute : 0);
    if (date.getHours() * 60 + date.getMinutes() < boundaryMinutes) date.setDate(date.getDate() - 1);
    return dateKey(date);
  }

  function weekKey(value, weekStartsOn = 1) {
    const date = new Date(String(value).slice(0, 10) + "T12:00:00");
    const start = Number.isInteger(Number(weekStartsOn)) ? Number(weekStartsOn) : 1;
    date.setDate(date.getDate() - (date.getDay() - start + 7) % 7);
    return dateKey(date);
  }

  const monthKey = value => String(value).slice(0, 7);

  function reviewPeriodFor(unit, day, weekStartsOn) {
    if (unit === "week") {
      const start = weekKey(day, weekStartsOn);
      const end = new Date(start + "T12:00:00");
      end.setDate(end.getDate() + 6);
      return { unit, start, end: dateKey(end) };
    }
    const start = monthKey(day) + "-01";
    const end = new Date(start + "T12:00:00");
    end.setMonth(end.getMonth() + 1);
    end.setDate(0);
    return { unit, start, end: dateKey(end) };
  }

  function reviewJournalKind(period) {
    const dayKey = /^\d{4}-\d{2}-\d{2}$/;
    if (!period || !dayKey.test(period.start) || !dayKey.test(period.end) || period.start > period.end) return "";
    if (period.unit === "week") return "weekly_review";
    if (period.unit === "month") return "monthly_review";
    return "";
  }

  function createEmptyDatabase() {
    return {
      schemaVersion: SCHEMA_VERSION,
      categories: [],
      projects: [],
      themes: [],
      themeChecks: [],
      monthlyFocuses: [],
      contextNotes: [],
      tasks: [],
      taskDayPlans: [],
      wishLists: [],
      journals: [],
      journalCategories: [],
      recurringRules: [],
      routines: [],
      routineChecks: [],
      patrolPlaces: [],
      patrolChecks: [],
      aiChanges: [],
      importHistory: [],
      settings: { timeZone: "Asia/Tokyo", weekStartsOn: 1, dayRolloverTime: "00:00", backlogView: "newest", wishView: "newest" }
    };
  }

  function normalizeTask(task) {
    const createdAt = task.createdAt || now();
    return {
      id: task.id || id(),
      type: "task",
      recordKind: task.recordKind === "wish" ? "wish" : "task",
      wishListId: task.wishListId || "",
      title: String(task.title || "").trim(),
      description: String(task.description || ""),
      categoryId: task.categoryId || "",
      projectId: task.projectId || "",
      status: task.status === "done" ? "done" : "open",
      approvalStatus: task.approvalStatus || "approved",
      todayDate: task.todayDate || null,
      weekStatusKey: task.weekStatusKey || null,
      monthStatusKey: task.monthStatusKey || null,
      startDate: task.startDate || null,
      dueDate: task.dueDate || null,
      priority: PRIORITIES.includes(task.priority) ? task.priority : "none",
      estimateMinutes: Number.isInteger(task.estimateMinutes) && task.estimateMinutes > 0
        ? task.estimateMinutes
        : null,
      recurrenceRuleId: task.recurrenceRuleId || null,
      occurrenceDate: task.occurrenceDate || null,
      pendingRecurrence: task.pendingRecurrence && typeof task.pendingRecurrence === "object"
        ? { ...task.pendingRecurrence }
        : null,
      createdAt,
      createdDate: task.createdDate || dateKey(createdAt),
      updatedAt: task.updatedAt || createdAt,
      completedAt: task.completedAt || null,
      deletedAt: task.deletedAt || null,
      source: task.source || "manual",
      requestId: task.requestId || "",
      updatedBy: task.updatedBy || (task.source === "ai" ? "ai" : "user"),
      version: Number.isInteger(task.version) && task.version > 0 ? task.version : 1
    };
  }

  function normalizeRecurringRule(rule) {
    return {
      id: rule.id || id(),
      type: "recurring_rule",
      title: String(rule.title || "").trim(),
      description: String(rule.description || ""),
      categoryId: rule.categoryId || "",
      projectId: rule.projectId || "",
      priority: PRIORITIES.includes(rule.priority) ? rule.priority : "none",
      estimateMinutes: Number.isInteger(rule.estimateMinutes) && rule.estimateMinutes > 0
        ? rule.estimateMinutes
        : null,
      frequency: ["daily", "weekly", "monthly", "interval"].includes(rule.frequency)
        ? rule.frequency
        : "daily",
      interval: Number.isInteger(rule.interval) && rule.interval > 0 ? rule.interval : 1,
      daysOfWeek: Array.isArray(rule.daysOfWeek) ? rule.daysOfWeek.map(Number) : [],
      dayOfMonth: Number.isInteger(rule.dayOfMonth) ? rule.dayOfMonth : null,
      startDate: rule.startDate || dateKey(),
      endDate: rule.endDate || null,
      active: rule.active !== false,
      approvalStatus: rule.approvalStatus || "approved",
      createdAt: rule.createdAt || now(),
      updatedAt: rule.updatedAt || rule.createdAt || now(),
      deletedAt: rule.deletedAt || null,
      source: rule.source || "manual",
      updatedBy: rule.updatedBy || "user",
      version: Number.isInteger(rule.version) && rule.version > 0 ? rule.version : 1
    };
  }

  function normalizeRoutine(routine, index = 0) {
    const createdAt = routine.createdAt || now();
    return {
      id: routine.id || id(), type: "routine", itemType: routine.itemType === "category" ? "category" : "routine",
      categoryId: routine.categoryId || "", title: String(routine.title || "").trim(),
      description: String(routine.description || ""), idealOrder: Number.isInteger(routine.idealOrder) ? routine.idealOrder : index + 1,
      active: routine.active !== false, dailyDate: routine.dailyDate || null,
      dailyState: ["selected", "completed", "skipped"].includes(routine.dailyState) ? routine.dailyState : "undecided",
      dailyOrder: Number.isInteger(routine.dailyOrder) && routine.dailyOrder > 0 ? routine.dailyOrder : null,
      createdAt, updatedAt: routine.updatedAt || createdAt, deletedAt: routine.deletedAt || null
    };
  }

  function migrate(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const db = { ...createEmptyDatabase(), ...source, schemaVersion: SCHEMA_VERSION };
    for (const key of [
      "categories", "projects", "themes", "themeChecks", "monthlyFocuses", "contextNotes", "tasks", "taskDayPlans", "wishLists", "journals", "journalCategories",
      "recurringRules", "routines", "routineChecks", "patrolPlaces", "patrolChecks", "aiChanges", "importHistory"
    ]) {
      db[key] = Array.isArray(db[key]) ? db[key] : [];
    }
    db.tasks = db.tasks.map(normalizeTask);
    db.taskDayPlans = db.taskDayPlans.map(plan => {
      const createdAt = plan.createdAt || plan.selectedAt || now();
      return {
        id: plan.id || `${plan.taskId}:${plan.businessDate}`,
        type: "task_day_plan",
        taskId: plan.taskId || "",
        businessDate: plan.businessDate || dateKey(createdAt),
        selectedAt: plan.selectedAt || createdAt,
        createdAt,
        updatedAt: plan.updatedAt || createdAt
      };
    }).filter(plan => plan.taskId && /^\d{4}-\d{2}-\d{2}$/.test(plan.businessDate));
    const knownTaskPlans = new Set(db.taskDayPlans.map(plan => `${plan.taskId}:${plan.businessDate}`));
    for (const task of db.tasks) {
      if (!task.todayDate || knownTaskPlans.has(`${task.id}:${task.todayDate}`)) continue;
      const stamp = task.updatedAt || task.createdAt || now();
      db.taskDayPlans.push({ id: `${task.id}:${task.todayDate}`, type: "task_day_plan", taskId: task.id, businessDate: task.todayDate, selectedAt: stamp, createdAt: stamp, updatedAt: stamp });
    }
    db.wishLists = db.wishLists.map((list, index) => { const createdAt = list.createdAt || now(); return { id: list.id || id(), type: "wish_list", name: String(list.name || "").trim(), displayOrder: Number.isInteger(list.displayOrder) ? list.displayOrder : index + 1, createdAt, updatedAt: list.updatedAt || createdAt, deletedAt: list.deletedAt || null }; }).filter(list => list.name);
    db.journals = db.journals.map(journal => ({
      ...journal,
      journalKind: reviewJournalKind(journal.reviewPeriod) ||
        (["one_line", "activity_log"].includes(journal.journalKind) ? journal.journalKind : "standard"),
      journalCategoryId: journal.journalCategoryId || ""
    }));
    db.journalCategories = db.journalCategories.map(category => { const createdAt = category.createdAt || now(); return { id: category.id || id(), type: "journal_category", name: String(category.name || "").trim(), active: category.active !== false, createdAt, updatedAt: category.updatedAt || createdAt, deletedAt: category.deletedAt || null }; }).filter(category => category.name);
    db.categories = db.categories.map((category, index) => ({ ...category, description: String(category.description || ""), displayOrder: Number.isInteger(category.displayOrder) ? category.displayOrder : index + 1 }));
    db.projects = db.projects.map((project, index) => ({
      ...project,
      categoryId: project.categoryId || "",
      description: String(project.description || ""),
      status: ["active", "paused", "done", "cancelled"].includes(project.status) ? project.status : "active",
      startDate: project.startDate || null,
      dueDate: project.dueDate || null,
      completionCondition: String(project.completionCondition || ""),
      displayOrder: Number.isInteger(project.displayOrder) ? project.displayOrder : index + 1
    }));
    for (const project of db.projects) {
      if (project.categoryId) continue;
      const categoryIds = [...new Set(db.tasks.filter(task => task.projectId === project.id && task.categoryId).map(task => task.categoryId))];
      if (categoryIds.length === 1) project.categoryId = categoryIds[0];
    }
    db.recurringRules = db.recurringRules.map(normalizeRecurringRule);
    db.routines = db.routines.map(normalizeRoutine);
    db.routineChecks = db.routineChecks.map(check => { const createdAt = check.createdAt || check.checkedAt || now(); return { id: check.id || id(), type: "routine_check", routineId: check.routineId || "", businessDate: check.businessDate || dateKey(createdAt), checked: check.checked !== false, checkedAt: check.checked === false ? null : (check.checkedAt || createdAt), createdAt, updatedAt: check.updatedAt || createdAt }; }).filter(check => check.routineId);
    db.patrolPlaces = db.patrolPlaces.map((place, index) => { const createdAt = place.createdAt || now(); return { id: place.id || id(), type: "patrol_place", name: String(place.name || "").trim(), order: Number.isInteger(place.order) ? place.order : index + 1, active: place.active !== false, createdAt, updatedAt: place.updatedAt || createdAt, deletedAt: place.deletedAt || null }; }).filter(place => place.name);
    db.patrolChecks = db.patrolChecks.map(check => { const createdAt = check.createdAt || check.checkedAt || now(); return { id: check.id || id(), type: "patrol_check", patrolPlaceId: check.patrolPlaceId || "", businessDate: check.businessDate || dateKey(createdAt), checked: check.checked !== false, checkedAt: check.checked === false ? null : (check.checkedAt || createdAt), uncheckedAt: check.uncheckedAt || null, backfilled: Boolean(check.backfilled), createdAt, updatedAt: check.updatedAt || createdAt }; }).filter(check => check.patrolPlaceId);
    db.aiChanges = db.aiChanges.map(change => ({
      ...change,
      fromValue: change.fromValue ?? change.fromId ?? null,
      toValue: change.toValue ?? change.toId ?? null
    }));
    db.themes = db.themes.map(theme => {
      const createdAt = theme.createdAt || now();
      return {
        ...theme,
        type: "theme",
        name: String(theme.name || "").trim(),
        description: String(theme.description || ""),
        categoryId: theme.categoryId || "",
        projectId: theme.projectId || "",
        frequency: ["daily", "weekdays", "weekly", "focus", "manual"].includes(theme.frequency) ? theme.frequency : "daily",
        daysOfWeek: Array.isArray(theme.daysOfWeek) ? theme.daysOfWeek.map(Number).filter(day => day >= 0 && day <= 6) : [],
        showDates: Array.isArray(theme.showDates) ? [...new Set(theme.showDates.filter(value => /^\d{4}-\d{2}-\d{2}$/.test(value)))] : [],
        weeklyTarget: Number.isInteger(theme.weeklyTarget) && theme.weeklyTarget > 0 ? Math.min(7, theme.weeklyTarget) : null,
        active: theme.active !== false,
        createdAt,
        updatedAt: theme.updatedAt || createdAt,
        endedAt: theme.endedAt || null,
        deletedAt: theme.deletedAt || null
      };
    }).filter(theme => theme.name);
    db.themeChecks = db.themeChecks.map(check => {
      const createdAt = check.createdAt || check.checkedAt || now();
      return {
        id: check.id || id(), type: "theme_check", themeId: check.themeId || "",
        businessDate: check.businessDate || dateKey(createdAt), note: String(check.note || ""),
        minutes: Number.isInteger(check.minutes) && check.minutes > 0 ? check.minutes : null,
        count: Number.isFinite(check.count) && check.count > 0 ? check.count : null,
        journalId: check.journalId || "", checkedAt: check.checkedAt || createdAt,
        createdAt, updatedAt: check.updatedAt || createdAt, deletedAt: check.deletedAt || null
      };
    }).filter(check => check.themeId);
    const knownLegacyJournals = new Set(db.themeChecks.map(check => check.journalId).filter(Boolean));
    for (const journal of db.journals) {
      if (!journal.themeId || journal.deletedAt || knownLegacyJournals.has(journal.id)) continue;
      db.themeChecks.push({
        id: `journal-${journal.id}`, type: "theme_check", themeId: journal.themeId,
        businessDate: journal.entryDate || dateKey(journal.createdAt), note: journal.text || "",
        minutes: null, count: null, journalId: journal.id, checkedAt: journal.createdAt,
        createdAt: journal.createdAt, updatedAt: journal.updatedAt || journal.createdAt, deletedAt: null
      });
    }
    db.monthlyFocuses = db.monthlyFocuses.map(focus => {
      const createdAt = focus.createdAt || now();
      return {
        id: focus.id || id(), type: "monthly_focus", monthKey: focus.monthKey || monthKey(dateKey()),
        targetType: ["category", "project", "theme"].includes(focus.targetType) ? focus.targetType : "category",
        targetId: focus.targetId || "", intention: String(focus.intention || ""),
        reflection: String(focus.reflection || ""), carryForward: Boolean(focus.carryForward),
        createdAt, updatedAt: focus.updatedAt || createdAt, deletedAt: focus.deletedAt || null
      };
    }).filter(focus => focus.targetId);
    db.contextNotes = db.contextNotes.map(note => {
      const createdAt = note.createdAt || now();
      return {
        id: note.id || id(), type: "context_note",
        targetType: note.targetType === "project" ? "project" : "category",
        targetId: note.targetId || "", text: String(note.text || "").trim(),
        createdAt, updatedAt: note.updatedAt || createdAt, deletedAt: note.deletedAt || null
      };
    }).filter(note => note.targetId && note.text);
    db.settings = { timeZone: "Asia/Tokyo", weekStartsOn: 1, dayRolloverTime: "00:00", backlogView: "newest", wishView: "newest", ...(db.settings || {}) };
    db.settings.weekStartsOn = Math.min(6, Math.max(0, Number(db.settings.weekStartsOn) || 0));
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(db.settings.dayRolloverTime)) db.settings.dayRolloverTime = "00:00";
    if (!["newest", "hierarchy"].includes(db.settings.backlogView)) db.settings.backlogView = "newest";
    if (!["newest", "hierarchy"].includes(db.settings.wishView)) db.settings.wishView = "newest";
    return db;
  }

  function createTask(input = {}) {
    return normalizeTask({
      ...input,
      id: input.id || id(),
      createdAt: input.createdAt || now(),
      updatedAt: input.updatedAt || now(),
      version: input.version || 1
    });
  }

  function updateTask(task, changes, actor = "user") {
    Object.assign(task, changes, {
      updatedAt: now(),
      updatedBy: actor,
      version: (task.version || 1) + 1
    });
    return task;
  }

  function dayDifference(from, to) {
    return Math.round((new Date(to + "T12:00:00") - new Date(from + "T12:00:00")) / 86400000);
  }

  function isRuleDue(rule, targetDate) {
    if (!rule.active || rule.deletedAt || rule.approvalStatus === "pending") return false;
    if (targetDate < rule.startDate || (rule.endDate && targetDate > rule.endDate)) return false;
    const date = new Date(targetDate + "T12:00:00");
    const elapsed = dayDifference(rule.startDate, targetDate);
    if (rule.frequency === "daily") return true;
    if (rule.frequency === "interval") return elapsed % rule.interval === 0;
    if (rule.frequency === "weekly") {
      const week = Math.floor(elapsed / 7);
      return week % rule.interval === 0 && rule.daysOfWeek.includes(date.getDay());
    }
    if (rule.frequency === "monthly") {
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      return date.getDate() === Math.min(rule.dayOfMonth || 1, lastDay);
    }
    return false;
  }

  function generateDueTasks(db, targetDate = dateKey()) {
    const generated = [];
    for (const rule of db.recurringRules) {
      if (!isRuleDue(rule, targetDate)) continue;
      const exists = db.tasks.some(task =>
        task.recurrenceRuleId === rule.id && task.occurrenceDate === targetDate
      );
      if (exists) continue;
      const task = createTask({
        title: rule.title,
        description: rule.description,
        categoryId: rule.categoryId,
        projectId: rule.projectId,
        priority: rule.priority,
        estimateMinutes: rule.estimateMinutes,
        recurrenceRuleId: rule.id,
        occurrenceDate: targetDate,
        todayDate: targetDate,
        startDate: targetDate,
        source: "system",
        updatedBy: "system"
      });
      db.tasks.push(task);
      generated.push(task);
    }
    return generated;
  }

  let syncedSnapshot = new Map();

  const recordKey = record => `${record.record_type}:${record.record_id}`;
  const itemId = (item, type) => String(item.id || (type === "import_history" ? item.requestId : "") || id());
  function databaseRows(db, userId) {
    const rows = [];
    for (const [collection, recordType] of Object.entries(COLLECTION_TYPES)) {
      for (const item of db[collection]) {
        if (!item.id && recordType !== "import_history") item.id = id();
        rows.push({ user_id: userId, record_type: recordType, record_id: itemId(item, recordType), payload: item });
      }
    }
    rows.push({ user_id: userId, record_type: "settings", record_id: "main", payload: db.settings });
    return rows;
  }

  function rowsDatabase(rows) {
    const db = createEmptyDatabase();
    const typeCollections = Object.fromEntries(Object.entries(COLLECTION_TYPES).map(([key, value]) => [value, key]));
    for (const row of rows || []) {
      if (row.record_type === "settings") db.settings = row.payload || db.settings;
      else if (typeCollections[row.record_type]) db[typeCollections[row.record_type]].push(row.payload);
    }
    return migrate(db);
  }

  function remember(rows) {
    syncedSnapshot = new Map(rows.map(row => [recordKey(row), JSON.stringify(row.payload)]));
  }

  async function fetchCloudRows() {
    const cloud = window.SimpleStepCloud;
    const user = cloud?.getUser();
    if (!cloud?.client || !user) return null;
    const rows = [], pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await cloud.client.from("simple_step_records")
        .select("record_type,record_id,payload,updated_at")
        .order("record_type")
        .order("record_id")
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      const page = data || [];
      rows.push(...page);
      if (page.length < pageSize) return rows;
    }
  }

  async function saveCloud(db) {
    const cloud = window.SimpleStepCloud;
    const user = cloud?.getUser();
    if (!cloud?.client || !user) return;
    const rows = databaseRows(db, user.id);
    const nextKeys = new Set(rows.map(recordKey));
    const changed = rows.filter(row => syncedSnapshot.get(recordKey(row)) !== JSON.stringify(row.payload));
    const removed = [...syncedSnapshot.keys()].filter(key => !nextKeys.has(key));
    if (changed.length) {
      const { error } = await cloud.client.from("simple_step_records").upsert(changed, {
        onConflict: "user_id,record_type,record_id"
      });
      if (error) throw error;
    }
    for (const key of removed) {
      const split = key.indexOf(":");
      const { error } = await cloud.client.from("simple_step_records").delete()
        .eq("record_type", key.slice(0, split)).eq("record_id", key.slice(split + 1));
      if (error) throw error;
    }
    remember(rows);
  }

  const repository = {
    async load() {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw && !localStorage.getItem(`${STORAGE_KEY}-pre-cloud-backup`)) {
        localStorage.setItem(`${STORAGE_KEY}-pre-cloud-backup`, raw);
      }
      const localDb = migrate(raw ? JSON.parse(raw) : null);
      const cloudRows = await fetchCloudRows();
      if (cloudRows === null) return localDb;
      const cloudContentCount = cloudRows.filter(row => row.record_type !== "settings").length;
      const localCount = Object.keys(COLLECTION_TYPES).reduce((count, key) => count + localDb[key].length, 0);
      if (cloudContentCount) {
        remember(cloudRows);
        localStorage.setItem(`${STORAGE_KEY}-cloud-cache`, JSON.stringify(rowsDatabase(cloudRows)));
        return rowsDatabase(cloudRows);
      }
      if (localCount && confirm(`この端末にSimpleStepの記録が ${localCount}件あります。\nSupabaseへ移行して、PCとスマートフォンで共有しますか？`)) {
        remember(cloudRows);
        await saveCloud(localDb);
        localStorage.setItem(`${STORAGE_KEY}-migration-backup`, JSON.stringify(localDb));
        return localDb;
      }
      remember(cloudRows);
      return createEmptyDatabase();
    },
    async save(db) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      await saveCloud(db);
      localStorage.setItem(`${STORAGE_KEY}-cloud-cache`, JSON.stringify(db));
    },
    async reviewProjectProposal(proposalId, selectedTaskIds, { name = null, categoryId = null } = {}) {
      const cloud = window.SimpleStepCloud;
      if (!cloud?.client || !cloud.getUser()) throw new Error("SIMPLESTEP_BROWSER_SESSION_REQUIRED");
      const { error } = await cloud.client.rpc("review_simple_step_project_proposal", {
        proposal_id: proposalId,
        selected_task_ids: selectedTaskIds,
        new_project_name: name,
        new_category_id: categoryId
      });
      if (error) throw error;
      return this.refresh();
    },
    async refresh() {
      const rows = await fetchCloudRows();
      if (rows === null) return null;
      remember(rows);
      const value = rowsDatabase(rows);
      localStorage.setItem(`${STORAGE_KEY}-cloud-cache`, JSON.stringify(value));
      return value;
    }
  };

  window.SimpleStepData = {
    STORAGE_KEY,
    SCHEMA_VERSION,
    PRIORITIES,
    repository,
    createEmptyDatabase,
    createTask,
    updateTask,
    normalizeRecurringRule,
    normalizeRoutine,
    migrate,
    generateDueTasks,
    dateKey,
    businessDateKey,
    weekKey,
    monthKey,
    reviewPeriodFor,
    reviewJournalKind,
    now,
    id
  };
}());
