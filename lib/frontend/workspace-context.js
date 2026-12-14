/* NexOS 5.1.3 — canonical time-scoped workspace context & Live Insights grounding, shared by Classic, Enterprise, and server.js. */
(function (root) {
  'use strict';

  const DAY_MS = 86400000;
  const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const LECTURE_STUDY_RE = /\b(lecture|lectures|lec|class|classes|course|courses|module|modules|lesson|lessons|chapter|chapters|tutorial|tutorials|seminar|syllabus|study|studying|revise|revision|exam|exams|quiz|quizzes|assignment|assignments|homework|lab|labs|notes)\b/i;

  function resolveHabitsApi() {
    if (root && root.NexHabits && typeof root.NexHabits.stats === 'function') return root.NexHabits;
    if (typeof require === 'function') {
      try { return require('./habits'); } catch (_) {}
    }
    return null;
  }

  function resolveFocusApi() {
    if (root && root.NexFocusSession && typeof root.NexFocusSession.formatMinutes === 'function') return root.NexFocusSession;
    if (typeof require === 'function') {
      try { return require('./focus-session'); } catch (_) {}
    }
    return null;
  }

  function cleanText(value, fallback = '', maxLen = 120) {
    const cleaned = String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return fallback;
    return cleaned.slice(0, maxLen);
  }

  function formatMinutes(value) {
    const focusApi = resolveFocusApi();
    if (focusApi && typeof focusApi.formatMinutes === 'function') return Number(focusApi.formatMinutes(value));
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
  }

  function validTimeZone(tz) {
    if (typeof tz !== 'string' || !tz.trim() || tz.length > 64) return false;
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
      return true;
    } catch (_) {
      return false;
    }
  }

  function isValidDateKey(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || '').trim());
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  }

  function parseTimestamp(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null;
    if (value instanceof Date) {
      const ms = value.getTime();
      return Number.isFinite(ms) && ms > 0 ? ms : null;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return null;
      if (/^\d{10,16}$/.test(trimmed)) {
        const num = Number(trimmed);
        return Number.isFinite(num) && num > 0 ? num : null;
      }
      const parsed = Date.parse(trimmed);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
  }

  function localDateKey(input, timeZone) {
    if (typeof input === 'string' && isValidDateKey(input)) return input.trim();
    const d = input == null ? new Date() : (input instanceof Date ? input : new Date(input));
    if (!Number.isFinite(d.getTime())) return '';
    if (validTimeZone(timeZone)) {
      try {
        const parts = new Intl.DateTimeFormat('en-CA', {
          timeZone: timeZone.trim(),
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).formatToParts(d).reduce((out, p) => {
          if (p.type !== 'literal') out[p.type] = p.value;
          return out;
        }, {});
        const key = `${parts.year}-${parts.month}-${parts.day}`;
        if (isValidDateKey(key)) return key;
      } catch (_) {}
    }
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function dayNum(key) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || '').trim());
    if (!m) return NaN;
    return Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY_MS;
  }

  function keyFromDayNum(n) {
    if (!Number.isFinite(n)) return '';
    return new Date(Math.round(n) * DAY_MS).toISOString().slice(0, 10);
  }

  function weekBounds(todayKey) {
    const todayN = dayNum(todayKey);
    if (!Number.isFinite(todayN)) {
      return { todayKey, weekStartKey: todayKey, weekEndKey: todayKey, daysRemainingInWeek: 1, todayNum: NaN };
    }
    const mondayOffset = (todayN + 3) % 7; // 0 = Monday .. 6 = Sunday (matches habits.js)
    const weekStartNum = todayN - mondayOffset;
    return {
      todayKey,
      weekStartKey: keyFromDayNum(weekStartNum),
      weekEndKey: keyFromDayNum(weekStartNum + 6),
      daysRemainingInWeek: 7 - mondayOffset,
      todayNum: todayN,
    };
  }

  function fallbackHabitStats(habit, todayKey) {
    const todayN = dayNum(todayKey);
    const rawGoal = Math.round(Number(habit && habit.goal));
    const goal = rawGoal >= 1 && rawGoal <= 7 ? rawGoal : 7;
    const mode = goal === 7 ? 'day' : 'week';
    const checks = (habit && habit.checks && typeof habit.checks === 'object') ? habit.checks : {};
    const days = Object.keys(checks).filter((k) => checks[k]).map(dayNum).filter((n) => !Number.isNaN(n) && n <= todayN).sort((a, b) => a - b);
    const set = new Set(days);
    const weekOf = (n) => Math.floor((n + 3) / 7);
    const weekCounts = new Map();
    days.forEach((n) => weekCounts.set(weekOf(n), (weekCounts.get(weekOf(n)) || 0) + 1));
    const met = (w) => (weekCounts.get(w) || 0) >= goal;
    let current = 0;
    let best = 0;
    const run = (nums) => {
      let b = 0, cur = 0, prev = NaN;
      nums.forEach((n) => { cur = n === prev + 1 ? cur + 1 : 1; if (cur > b) b = cur; prev = n; });
      return b;
    };
    if (mode === 'day') {
      let d = set.has(todayN) ? todayN : todayN - 1;
      while (set.has(d)) { current++; d--; }
      best = run(days);
    } else {
      let w = weekOf(todayN);
      if (!met(w)) w--;
      while (met(w)) { current++; w--; }
      best = run([...weekCounts.keys()].filter(met).sort((a, b) => a - b));
    }
    best = Math.max(best, current);
    return {
      mode,
      goal,
      current,
      best,
      total: days.length,
      doneToday: set.has(todayN),
      weekDone: weekCounts.get(weekOf(todayN)) || 0,
      lastDoneDaysAgo: days.length ? todayN - days[days.length - 1] : null,
    };
  }

  function normalizeStage(task) {
    const raw = String((task && (task.stage || task.col || task.status)) || 'todo').toLowerCase().trim();
    if (raw === 'in_progress' || raw === 'in-progress' || raw === 'in progress') return 'inprogress';
    return ['todo', 'inprogress', 'review', 'done'].includes(raw) ? raw : 'todo';
  }

  function summarizeTasks(tasks, opts) {
    const list = Array.isArray(tasks) ? tasks.filter((t) => t && typeof t === 'object') : [];
    const { todayKey, weekStartKey, timeZone } = opts;
    const rank = { high: 0, medium: 1, low: 2 };
    const completedToday = [];
    const completedThisWeek = [];
    const completedLifetime = [];
    const completedUndated = [];
    const pending = [];
    const byStage = { todo: 0, inprogress: 0, review: 0 };

    for (const t of list) {
      const stage = normalizeStage(t);
      const title = cleanText(t.title, 'Untitled task', 120);
      const id = t.id != null ? String(t.id).slice(0, 80) : '';
      const priority = ['high', 'medium', 'low'].includes(String(t.priority || '').toLowerCase())
        ? String(t.priority).toLowerCase()
        : 'medium';
      const dueRaw = String(t.due || t.dueDate || '').trim();
      const due = DATE_KEY_RE.test(dueRaw) && isValidDateKey(dueRaw) ? dueRaw : '';

      if (stage === 'done') {
        const doneAtMs = parseTimestamp(t.doneAt ?? t.completedAt);
        const doneDateKey = doneAtMs !== null ? localDateKey(doneAtMs, timeZone) : '';
        const item = { id, title, priority, due, doneAt: doneAtMs, doneDateKey };
        completedLifetime.push(item);
        if (!doneDateKey) {
          completedUndated.push(item);
        } else {
          if (doneDateKey === todayKey) completedToday.push(item);
          if (doneDateKey >= weekStartKey && doneDateKey <= todayKey) completedThisWeek.push(item);
        }
        continue;
      }

      if (Object.prototype.hasOwnProperty.call(byStage, stage)) byStage[stage]++;
      const isOverdue = Boolean(due && due < todayKey);
      const isDueToday = Boolean(due && due === todayKey);
      pending.push({
        id,
        title,
        stage,
        priority,
        due,
        created: Number.isFinite(Number(t.created)) ? Number(t.created) : 0,
        tags: Array.isArray(t.tags) ? t.tags.map((x) => cleanText(x, '', 32)).filter(Boolean) : [],
        isOverdue,
        isDueToday,
      });
    }

    pending.sort((a, b) => {
      const bucket = (x) => (x.isOverdue ? 0 : x.isDueToday ? 1 : 2);
      const bd = bucket(a) - bucket(b);
      if (bd) return bd;
      const pd = (rank[a.priority] ?? 1) - (rank[b.priority] ?? 1);
      if (pd) return pd;
      if (a.due && b.due && a.due !== b.due) return a.due.localeCompare(b.due);
      if (a.due && !b.due) return -1;
      if (!a.due && b.due) return 1;
      return (a.created || 0) - (b.created || 0);
    });

    completedToday.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    completedThisWeek.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));
    completedLifetime.sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0));

    const overdue = pending.filter((t) => t.isOverdue);
    const dueToday = pending.filter((t) => t.isDueToday);

    return {
      totalCount: list.length,
      completedTodayCount: completedToday.length,
      completedToday,
      completedThisWeekCount: completedThisWeek.length,
      completedThisWeek,
      completedBeforeTodayCount: completedLifetime.length - completedToday.length,
      completedLifetimeCount: completedLifetime.length,
      completedUndatedCount: completedUndated.length,
      activeCount: pending.length,
      pendingCount: pending.length,
      byStage,
      overdueCount: overdue.length,
      overdue,
      dueTodayCount: dueToday.length,
      dueToday,
      pending,
    };
  }

  function summarizeHabits(habits, opts) {
    const habitsApi = resolveHabitsApi();
    const list = Array.isArray(habits) ? habits.filter((h) => h && typeof h === 'object') : [];
    const { todayKey, daysRemainingInWeek } = opts;
    const active = [];
    const paused = [];
    const completedToday = [];
    const pendingToday = [];
    const pendingRequired = [];
    const optionalWeeklyRestDay = [];
    const streaksAtRisk = [];

    for (const h of list) {
      const id = h.id != null ? String(h.id).slice(0, 80) : '';
      const name = cleanText(h.name, 'Untitled habit', 100);
      const st = habitsApi ? habitsApi.stats(h, todayKey) : fallbackHabitStats(h, todayKey);
      if (h.archived) {
        paused.push({ id, name, goal: st.goal, mode: st.mode, currentStreak: st.current, bestStreak: st.best });
        continue;
      }
      const weeklyGoalMet = st.mode === 'week' ? st.weekDone >= st.goal : st.doneToday;
      const remainingThisWeek = st.mode === 'week' ? Math.max(0, st.goal - st.weekDone) : (st.doneToday ? 0 : 1);
      const streakAtRiskToday = st.mode === 'day'
        ? (st.current > 0 && !st.doneToday)
        : (st.current > 0 && !weeklyGoalMet && daysRemainingInWeek <= remainingThisWeek);

      const entry = {
        id,
        name,
        goal: st.goal,
        mode: st.mode,
        unit: st.mode === 'week' ? 'weeks' : 'days',
        doneToday: Boolean(st.doneToday),
        weekDone: st.weekDone,
        weeklyGoalMet,
        remainingThisWeek,
        currentStreak: st.current,
        bestStreak: st.best,
        streakAtRiskToday,
        remindAt: typeof h.remindAt === 'string' ? h.remindAt : '',
        status: st.doneToday ? 'completed_today' : (weeklyGoalMet ? 'weekly_goal_met' : 'pending'),
      };
      active.push(entry);
      if (entry.doneToday) {
        completedToday.push(entry);
      } else {
        pendingToday.push(entry);
        if (entry.mode === 'week' && entry.weeklyGoalMet) optionalWeeklyRestDay.push(entry);
        else pendingRequired.push(entry);
        if (entry.streakAtRiskToday) streaksAtRisk.push(entry);
      }
    }

    // Order actionable pending items by streak at risk first, then daily/remaining items.
    pendingRequired.sort((a, b) => Number(b.streakAtRiskToday) - Number(a.streakAtRiskToday) || b.currentStreak - a.currentStreak);

    return {
      totalCount: list.length,
      activeCount: active.length,
      pausedCount: paused.length,
      paused,
      completedTodayCount: completedToday.length,
      completedToday,
      pendingTodayCount: pendingToday.length,
      pendingToday,
      pendingActionableCount: pendingRequired.length,
      pendingActionable: pendingRequired,
      optionalWeeklyRestDayCount: optionalWeeklyRestDay.length,
      optionalWeeklyRestDay,
      streaksAtRiskCount: streaksAtRisk.length,
      streaksAtRisk,
      hasAnyActiveStreak: active.some((h) => h.currentStreak > 0),
      active,
    };
  }

  function calcFocusStreak(log, todayKey) {
    const daySet = new Set();
    for (const l of Array.isArray(log) ? log : []) {
      if (!l || !isValidDateKey(l.date) || !(Number(l.minutes) > 0)) continue;
      if (l.date <= todayKey) daySet.add(l.date);
    }
    const todayN = dayNum(todayKey);
    if (!Number.isFinite(todayN)) return { current: 0, longest: 0 };
    let d = daySet.has(todayKey) ? todayN : todayN - 1;
    let current = 0;
    while (daySet.has(keyFromDayNum(d))) { current++; d--; }

    const sorted = [...daySet].map(dayNum).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    let longest = 0, run = 0, prev = NaN;
    for (const n of sorted) {
      run = n === prev + 1 ? run + 1 : 1;
      if (run > longest) longest = run;
      prev = n;
    }
    return { current, longest };
  }

  function summarizeFocus(pomodoroLog, pomodoroStats, opts) {
    const focusApi = resolveFocusApi();
    const { todayKey, weekStartKey, configFocusMinutes } = opts;
    const rawLog = Array.isArray(pomodoroLog) ? pomodoroLog : [];
    const log = rawLog.filter((l) => l && isValidDateKey(l.date) && Number.isFinite(Number(l.minutes)) && Number(l.minutes) >= 0);

    const completedCount = (rows) => {
      if (focusApi && typeof focusApi.completedSessionCount === 'function') return focusApi.completedSessionCount(rows);
      return new Set(rows.filter((x) => x && (!x.sessionId || x.completed === true)).map((x) =>
        x.sessionId ? String(x.sessionId) : `legacy_${x.date}_${x.minutes}_${x.taskId || ''}`
      )).size;
    };

    const todayLogs = log.filter((l) => l.date === todayKey);
    const weekLogs = log.filter((l) => l.date >= weekStartKey && l.date <= todayKey);
    const allPositiveLogs = log.filter((l) => Number(l.minutes) > 0);
    const stats = pomodoroStats && typeof pomodoroStats === 'object' ? pomodoroStats : {};
    const logAllMins = log.reduce((s, l) => s + Math.max(0, Number(l.minutes) || 0), 0);
    const todayMinutes = formatMinutes(todayLogs.reduce((s, l) => s + Math.max(0, Number(l.minutes) || 0), 0));
    const weekMinutes = formatMinutes(weekLogs.reduce((s, l) => s + Math.max(0, Number(l.minutes) || 0), 0));
    const lifetimeMinutes = formatMinutes(Math.max(logAllMins, Number(stats.totalMins) || 0));
    const todaySessions = completedCount(todayLogs.filter((l) => Number(l.minutes) > 0 || l.completed));
    const weekSessions = completedCount(weekLogs.filter((l) => Number(l.minutes) > 0 || l.completed));
    const lifetimeSessions = Math.max(completedCount(allPositiveLogs), Number(stats.sessions) || 0);
    const streakInfo = calcFocusStreak(log, todayKey);
    const longestFocusStreakDays = Math.max(streakInfo.longest, Number(stats.longestStreak ?? stats.streak) || 0);
    const focusStreakAtRiskToday = streakInfo.current > 0 && todayMinutes === 0;
    const focusBlockMinutes = Number(configFocusMinutes) > 0 ? Math.round(Number(configFocusMinutes)) : 25;

    return {
      todayMinutes,
      todaySessions,
      thisWeekMinutes: weekMinutes,
      thisWeekSessions: weekSessions,
      lifetimeMinutes,
      lifetimeSessions,
      currentFocusStreakDays: streakInfo.current,
      longestFocusStreakDays,
      focusStreakAtRiskToday,
      configuredBlockMinutes: focusBlockMinutes,
      reconciledTotals: {
        totalMins: lifetimeMinutes,
        sessions: lifetimeSessions,
        streak: Math.max(0, Number(stats.streak) || streakInfo.current || 0),
        todayMins: todayMinutes,
        todaySessions,
      },
    };
  }

  function looksLikeLectureOrStudy(text, tags) {
    if (LECTURE_STUDY_RE.test(String(text || ''))) return true;
    if (Array.isArray(tags) && tags.some((tag) => LECTURE_STUDY_RE.test(String(tag || '')))) return true;
    return false;
  }

  function summarizeStudy(study, tasksSummary, habitsSummary, opts) {
    const raw = study && typeof study === 'object' ? study : null;
    const available = Boolean(raw && raw.available === true);
    const { nowMs, todayKey, timeZone } = opts;

    const reviews = available && Array.isArray(raw.reviews) ? raw.reviews.filter((r) => r && typeof r === 'object') : [];
    const examPlans = available && Array.isArray(raw.examPlans) ? raw.examPlans.filter((p) => p && typeof p === 'object') : [];
    const documents = available && Array.isArray(raw.documents) ? raw.documents.filter((d) => d && typeof d === 'object') : [];

    const dueRevisions = [];
    const upcomingRevisions = [];
    for (const r of reviews) {
      const dueMs = parseTimestamp(r.dueAt);
      const item = {
        id: r.id != null ? String(r.id) : (r._id != null ? String(r._id) : ''),
        topic: cleanText(r.topic, 'Untitled topic', 120),
        dueAt: dueMs,
        dueDateKey: dueMs !== null ? localDateKey(dueMs, timeZone) : '',
        sourcePage: r.sourcePage || null,
      };
      if (dueMs !== null && dueMs <= nowMs) dueRevisions.push(item);
      else upcomingRevisions.push(item);
    }

    const pendingExamTopics = [];
    const activeExamPlans = [];
    for (const p of examPlans) {
      const topics = Array.isArray(p.topics) ? p.topics.map((x) => cleanText(x, '', 120)).filter(Boolean) : [];
      const doneSet = new Set((Array.isArray(p.completedTopics) ? p.completedTopics : []).map((x) => cleanText(x, '', 120).toLowerCase()));
      const pendingTopics = topics.filter((topic) => !doneSet.has(topic.toLowerCase()));
      const examMs = parseTimestamp(p.examDate);
      const examDateKey = examMs !== null ? localDateKey(examMs, timeZone) : '';
      const daysLeft = examDateKey && isValidDateKey(todayKey) ? Math.max(0, dayNum(examDateKey) - dayNum(todayKey)) : null;
      const planTitle = cleanText(p.title, 'Exam Plan', 100);
      const subject = cleanText(p.subject, '', 60);
      activeExamPlans.push({
        title: planTitle,
        subject,
        examDateKey,
        daysLeft,
        dailyMinutes: Number(p.dailyMinutes) || 60,
        totalTopicsCount: topics.length,
        pendingTopicsCount: pendingTopics.length,
        pendingTopics,
      });
      for (const topic of pendingTopics) {
        pendingExamTopics.push({ source: 'study_plan_topic', title: topic, planTitle, subject, examDateKey, daysLeft });
      }
    }

    const docs = documents.map((d) => ({
      id: d.id != null ? String(d.id) : (d._id != null ? String(d._id) : ''),
      title: cleanText(d.title || d.originalName || d.name, 'Study document', 120),
      subject: cleanText(d.subject, '', 60),
    }));

    // Include pending tasks & actionable pending habits explicitly related to lectures/study (verbatim titles, no substitution).
    const pendingLectureItems = [];
    const seenKeys = new Set();
    const pushLecture = (entry) => {
      const dedupeKey = `${entry.source}:${entry.title.toLowerCase()}`;
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);
      pendingLectureItems.push(entry);
    };

    for (const r of dueRevisions) pushLecture({ source: 'study_review', title: r.topic, dueDateKey: r.dueDateKey, isDueNow: true });
    for (const pt of pendingExamTopics) pushLecture(pt);
    for (const t of tasksSummary.pending) {
      if (looksLikeLectureOrStudy(t.title, t.tags) || docs.some((d) => t.title.toLowerCase().includes(d.title.toLowerCase()))) {
        pushLecture({ source: 'task', title: t.title, stage: t.stage, priority: t.priority, due: t.due, isOverdue: t.isOverdue, isDueToday: t.isDueToday });
      }
    }
    for (const h of habitsSummary.pendingActionable) {
      if (looksLikeLectureOrStudy(h.name) || docs.some((d) => h.name.toLowerCase().includes(d.title.toLowerCase()))) {
        pushLecture({ source: 'habit', title: h.name, mode: h.mode, streakAtRiskToday: h.streakAtRiskToday, currentStreak: h.currentStreak });
      }
    }

    return {
      available,
      reason: available ? 'ok' : cleanText(raw && raw.reason, 'Study Studio data unavailable', 120),
      dueRevisionsCount: dueRevisions.length,
      dueRevisions,
      upcomingRevisionsCount: upcomingRevisions.length,
      examPlansCount: activeExamPlans.length,
      examPlans: activeExamPlans,
      pendingExamTopicsCount: pendingExamTopics.length,
      pendingExamTopics,
      documentsCount: docs.length,
      documents: docs,
      pendingLectureItemsCount: pendingLectureItems.length,
      pendingLectureItems,
      hasAnyStudyItems: dueRevisions.length > 0 || upcomingRevisions.length > 0 || activeExamPlans.length > 0 || docs.length > 0 || pendingLectureItems.length > 0,
    };
  }

  function listNames(items, key, maxShown) {
    if (!items.length) return 'None';
    const shown = items.slice(0, maxShown).map((x) => x[key]);
    const omitted = items.length - shown.length;
    return omitted > 0 ? `${shown.join(', ')} (+${omitted} more of ${items.length} total)` : shown.join(', ');
  }

  function buildWorkspaceContext(input = {}) {
    const rawState = input.state && typeof input.state === 'object' ? input.state : {};
    const timeZone = validTimeZone(input.timeZone) ? input.timeZone.trim() : '';
    const nowMs = parseTimestamp(input.now) ?? Date.now();
    const resolvedTodayKey = isValidDateKey(input.todayKey) ? input.todayKey.trim() : localDateKey(nowMs, timeZone);
    const bounds = weekBounds(resolvedTodayKey);

    const dataStatusInput = input.dataStatus && typeof input.dataStatus === 'object' ? input.dataStatus : {};
    const stateAvailable = dataStatusInput.stateAvailable !== undefined ? Boolean(dataStatusInput.stateAvailable) : Boolean(input.state && typeof input.state === 'object');
    const tasksAvailable = dataStatusInput.tasksAvailable !== undefined ? Boolean(dataStatusInput.tasksAvailable) : (stateAvailable && Array.isArray(rawState.tasks));
    const habitsAvailable = dataStatusInput.habitsAvailable !== undefined ? Boolean(dataStatusInput.habitsAvailable) : (stateAvailable && Array.isArray(rawState.habits));
    const focusAvailable = dataStatusInput.focusAvailable !== undefined ? Boolean(dataStatusInput.focusAvailable) : (stateAvailable && (Array.isArray(rawState.pomodoroLog) || Boolean(rawState.pomodoroStats)));

    const tasks = summarizeTasks(rawState.tasks, { todayKey: resolvedTodayKey, weekStartKey: bounds.weekStartKey, timeZone });
    const habits = summarizeHabits(rawState.habits, { todayKey: resolvedTodayKey, daysRemainingInWeek: bounds.daysRemainingInWeek });
    const focus = summarizeFocus(rawState.pomodoroLog, rawState.pomodoroStats, {
      todayKey: resolvedTodayKey,
      weekStartKey: bounds.weekStartKey,
      configFocusMinutes: input.focusConfigMinutes,
    });
    const study = summarizeStudy(input.study, tasks, habits, {
      nowMs,
      todayKey: resolvedTodayKey,
      timeZone,
    });

    const notesRaw = Array.isArray(rawState.notes) ? rawState.notes.filter((n) => n && typeof n === 'object') : [];
    const notesSorted = [...notesRaw].sort((a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0));
    const notes = {
      available: stateAvailable && Array.isArray(rawState.notes),
      totalCount: notesRaw.length,
      recent: notesSorted.slice(0, 4).map((n) => ({
        title: cleanText(n.title, 'Untitled Note', 100),
        excerpt: cleanText(n.content, '', 140),
      })),
    };

    const dataStatus = {
      stateAvailable,
      tasksAvailable,
      habitsAvailable,
      focusAvailable,
      studyAvailable: study.available,
      missingSources: [
        ...(!stateAvailable ? ['workspace'] : []),
        ...(stateAvailable && !tasksAvailable ? ['tasks'] : []),
        ...(stateAvailable && !habitsAvailable ? ['habits'] : []),
        ...(stateAvailable && !focusAvailable ? ['focus'] : []),
        ...(!study.available ? ['study_studio'] : []),
      ],
    };

    const streaks = {
      hasAnyActiveHabitStreak: habits.hasAnyActiveStreak,
      habitStreaksAtRiskCount: habits.streaksAtRiskCount,
      habitStreaksAtRisk: habits.streaksAtRisk.map((h) => ({
        name: h.name,
        currentStreak: h.currentStreak,
        unit: h.unit,
        mode: h.mode,
      })),
      currentFocusStreakDays: focus.currentFocusStreakDays,
      focusStreakAtRiskToday: focus.focusStreakAtRiskToday,
      focusSessionsProtectHabitStreaks: false,
    };

    let localNowDisplay = resolvedTodayKey;
    try {
      localNowDisplay = new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'full',
        timeStyle: 'short',
        ...(timeZone ? { timeZone } : {}),
      }).format(new Date(nowMs));
    } catch (_) {}

    const sourceTokens = new Set();
    const collectSource = (s) => {
      const cleaned = cleanText(s, '', 180).toLowerCase();
      if (!cleaned) return;
      sourceTokens.add(cleaned);
      cleaned.split(/[^a-z0-9+#._-]+/i).filter(Boolean).forEach((w) => sourceTokens.add(w));
    };
    (Array.isArray(rawState.tasks) ? rawState.tasks : []).forEach((t) => collectSource(t && t.title));
    (Array.isArray(rawState.habits) ? rawState.habits : []).forEach((h) => collectSource(h && h.name));
    study.documents.forEach((d) => { collectSource(d.title); collectSource(d.subject); });
    study.dueRevisions.forEach((r) => collectSource(r.topic));
    study.pendingExamTopics.forEach((p) => { collectSource(p.title); collectSource(p.planTitle); collectSource(p.subject); });
    study.pendingLectureItems.forEach((l) => collectSource(l.title));

    const pendingTaskLines = tasks.pending.slice(0, 45).map((t) => {
      const flags = [t.priority, t.stage];
      if (t.isOverdue) flags.push(`OVERDUE due ${t.due}`);
      else if (t.isDueToday) flags.push('DUE TODAY');
      else if (t.due) flags.push(`due ${t.due}`);
      return `"${t.title}" [${flags.join('/')}]`;
    });
    const pendingTaskSummary = tasks.pending.length
      ? pendingTaskLines.join(', ') + (tasks.pending.length > 45 ? ` (+${tasks.pending.length - 45} more of ${tasks.pending.length} active total)` : '')
      : 'None';

    const pendingHabitLines = habits.pendingActionable.slice(0, 50).map((h) => {
      const parts = [h.mode === 'week' ? `${h.weekDone}/${h.goal} wk` : 'daily'];
      if (h.currentStreak > 0) parts.push(`streak ${h.currentStreak}${h.unit === 'weeks' ? 'w' : 'd'}${h.streakAtRiskToday ? ' AT RISK TODAY' : ''}`);
      else parts.push('streak 0');
      return `"${h.name}" [${parts.join(', ')}]`;
    });
    const pendingHabitSummary = habits.pendingActionable.length
      ? pendingHabitLines.join(', ') + (habits.pendingActionable.length > 50 ? ` (+${habits.pendingActionable.length - 50} more of ${habits.pendingActionable.length} pending total)` : '')
      : 'None';

    const optionalRestNames = habits.optionalWeeklyRestDay.slice(0, 20).map((h) => `"${h.name}" (${h.weekDone}/${h.goal} wk met)`).join(', ');
    const studyLines = [];
    if (!study.available) {
      studyLines.push(`- Study Studio status: UNAVAILABLE (${study.reason}). Do NOT invent due revisions, flashcards, or Study Studio progress.`);
    } else {
      studyLines.push(`- Due Study revisions (${study.dueRevisionsCount}): ${study.dueRevisions.slice(0, 30).map((r) => `"${r.topic}"`).join(', ') || 'None'}`);
      studyLines.push(`- Pending Exam Plan topics (${study.pendingExamTopicsCount}): ${study.pendingExamTopics.slice(0, 30).map((p) => `"${p.title}" (${p.planTitle}${p.daysLeft !== null ? `, ${p.daysLeft}d left` : ''})`).join(', ') || 'None'}`);
      studyLines.push(`- Uploaded Study Studio library documents (${study.documentsCount}): ${study.documents.slice(0, 20).map((d) => `"${d.title}"`).join(', ') || 'None'}`);
    }
    studyLines.push(`- Lecture/study items pending across workspace (${study.pendingLectureItemsCount}): ${study.pendingLectureItems.slice(0, 40).map((l) => `"${l.title}" [${l.source}]`).join(', ') || 'None'}`);

    const promptSummary = [
      `AUTHORITATIVE TIME BOUNDARY:`,
      `- Local date/time: ${localNowDisplay}${timeZone ? ` (${timeZone})` : ''}`,
      `- Local today date key: ${resolvedTodayKey}`,
      `- Current calendar week (Mon-Sun): ${bounds.weekStartKey} to ${resolvedTodayKey} (week ends ${bounds.weekEndKey}, ${bounds.daysRemainingInWeek} day(s) left including today)`,
      `- Data availability: ${dataStatus.missingSources.length ? `Partial (unavailable: ${dataStatus.missingSources.join(', ')})` : 'Complete'}`,
      ``,
      `TASKS (EXPLICIT TIME SCOPES - DO NOT CONFLATE TODAY VS WEEK VS LIFETIME):`,
      `- Completed TODAY (${resolvedTodayKey}): ${tasksAvailable ? tasks.completedTodayCount : 'UNAVAILABLE'}${tasksAvailable && tasks.completedTodayCount ? ` (${listNames(tasks.completedToday, 'title', 10)})` : ''}`,
      `- Completed THIS WEEK (${bounds.weekStartKey}..${resolvedTodayKey}): ${tasksAvailable ? tasks.completedThisWeekCount : 'UNAVAILABLE'}`,
      `- Completed ALL-TIME (lifetime account history, NOT today): ${tasksAvailable ? tasks.completedLifetimeCount : 'UNAVAILABLE'}${tasks.completedUndatedCount ? ` (includes ${tasks.completedUndatedCount} older/undated completions never counted in today)` : ''}`,
      `- Active / pending tasks (${tasks.activeCount} total: ${tasks.byStage.todo} todo, ${tasks.byStage.inprogress} in progress, ${tasks.byStage.review} review; ${tasks.overdueCount} overdue, ${tasks.dueTodayCount} due today): ${pendingTaskSummary}`,
      ``,
      `FOCUS SESSIONS (EXPLICIT TIME SCOPES):`,
      `- Focused TODAY (${resolvedTodayKey}): ${focusAvailable ? `${focus.todayMinutes} min across ${focus.todaySessions} completed session(s)` : 'UNAVAILABLE'}`,
      `- Focused THIS WEEK: ${focusAvailable ? `${focus.thisWeekMinutes} min across ${focus.thisWeekSessions} session(s)` : 'UNAVAILABLE'}`,
      `- Focused ALL-TIME (lifetime): ${focusAvailable ? `${focus.lifetimeMinutes} min across ${focus.lifetimeSessions} session(s)` : 'UNAVAILABLE'}`,
      `- Current active focus streak: ${focus.currentFocusStreakDays} day(s)${focus.focusStreakAtRiskToday ? ' (AT RISK today because today focus is 0)' : ''}`,
      `- Configured Focus block length: ${focus.configuredBlockMinutes} min`,
      ``,
      `HABITS (TODAY ${resolvedTodayKey}):`,
      `- Completed TODAY (${habits.completedTodayCount} of ${habits.activeCount} active): ${habits.completedToday.length ? habits.completedToday.slice(0, 30).map((h) => `"${h.name}"`).join(', ') : 'None yet'}`,
      `- Actionable pending habits TODAY (${habits.pendingActionableCount} of ${habits.activeCount} active): ${pendingHabitSummary}`,
      ...(habits.optionalWeeklyRestDayCount ? [`- Unchecked today but weekly goal ALREADY MET (${habits.optionalWeeklyRestDayCount}): ${optionalRestNames}`] : []),
      ...(habits.pausedCount ? [`- Paused/skipped habits (${habits.pausedCount}): ${habits.paused.slice(0, 20).map((h) => `"${h.name}"`).join(', ')}`] : []),
      `- Active habit streaks genuinely at risk today (${streaks.habitStreaksAtRiskCount}): ${streaks.habitStreaksAtRisk.length ? streaks.habitStreaksAtRisk.map((h) => `"${h.name}" (${h.currentStreak} ${h.unit})`).join(', ') : 'None (0 habit streaks at risk)'}`,
      ``,
      `PENDING LECTURES & STUDY STUDIO:`,
      ...studyLines,
      ``,
      `NOTES (${notes.totalCount} total):`,
      `- Recent: ${notes.recent.length ? notes.recent.map((n) => `"${n.title}"`).join(', ') : 'None'}`,
      ``,
      `FACTUAL & STREAK RULES:`,
      `- Focus/Pomodoro sessions NEVER mark habits done or protect habit streaks; Pomodoro ONLY logs focus time and focus streak.`,
      `- Never label lifetime completed tasks (${tasks.completedLifetimeCount}) or weekly completed tasks (${tasks.completedThisWeekCount}) as completed today (${tasks.completedTodayCount}).`,
      `- Keep exact verbatim lecture/task/habit names (never alter abbreviations like JS/TSI). If listing highlights from >2 pending habits/items, cite the true total count and acknowledge the rest.`,
      `- If any source is marked UNAVAILABLE, do NOT guess or invent metrics from it.`,
    ].join('\n');

    return {
      meta: {
        nowMs,
        todayKey: resolvedTodayKey,
        weekStartKey: bounds.weekStartKey,
        weekEndKey: bounds.weekEndKey,
        daysRemainingInWeek: bounds.daysRemainingInWeek,
        timeZone: timeZone || '',
        localNowDisplay,
      },
      dataStatus,
      tasks,
      habits,
      focus,
      study,
      notes,
      streaks,
      sourceTokens: [...sourceTokens],
      promptSummary,
    };
  }

  function buildGroundedLocalInsight(ctxOrState, maybeTodayKey, maybeFocusMin) {
    const ctx = (ctxOrState && ctxOrState.tasks && ctxOrState.habits && ctxOrState.focus)
      ? ctxOrState
      : buildWorkspaceContext({ state: ctxOrState || {}, todayKey: maybeTodayKey, focusConfigMinutes: maybeFocusMin });
    const { tasks, habits, focus, study, streaks, meta, dataStatus } = ctx;

    if (dataStatus && !dataStatus.stateAvailable) {
      if (study && study.available && study.hasAnyStudyItems) {
        return `Workspace tasks and habits are currently unavailable, while Study Studio shows ${study.pendingLectureItemsCount} pending study/lecture item${study.pendingLectureItemsCount === 1 ? '' : 's'}.`;
      }
      return 'Workspace data is currently unavailable, so today\'s task, habit, and focus metrics cannot be verified right now.';
    }

    if (!tasks.totalCount && !habits.activeCount && !study.hasAnyStudyItems) {
      return 'No tasks, habits, or study items are tracked yet. Add your first task or habit to get tailored guidance.';
    }

    const parts = [];
    if (tasks.completedTodayCount > 0) {
      parts.push(`Today (${meta.todayKey}) you completed ${tasks.completedTodayCount} task${tasks.completedTodayCount === 1 ? '' : 's'}`);
    } else if (tasks.completedLifetimeCount > 0) {
      parts.push(`0 tasks completed today (all ${tasks.completedLifetimeCount} completed tasks are from earlier days)`);
    } else {
      parts.push('0 tasks completed today');
    }

    if (focus.todayMinutes > 0) {
      parts.push(`${focus.todayMinutes}m focused today`);
    } else {
      parts.push('0m focused today');
    }

    const openTotal = tasks.activeCount + habits.pendingActionableCount + study.dueRevisionsCount + study.pendingExamTopicsCount;
    const summaryLead = parts.join(' with ') + '.';

    if (tasks.overdueCount > 0) {
      const top = tasks.overdue[0];
      return `${summaryLead} ${tasks.overdueCount} task${tasks.overdueCount === 1 ? ' is' : 's are'} overdue (starting with "${top.title}") — clear that first${habits.pendingActionableCount ? `, plus ${habits.pendingActionableCount} pending habit${habits.pendingActionableCount === 1 ? '' : 's'}` : ''}.`;
    }

    if (streaks.habitStreaksAtRiskCount > 0) {
      const topHabit = streaks.habitStreaksAtRisk[0];
      const otherHabits = habits.pendingActionableCount - 1;
      const moreTxt = otherHabits > 0 ? ` (${habits.pendingActionableCount} habits pending total)` : '';
      return `${summaryLead} Check off "${topHabit.name}" to protect its ${topHabit.currentStreak}-${topHabit.unit === 'weeks' ? 'week' : 'day'} streak${moreTxt}.`;
    }

    if (study.pendingLectureItemsCount > 0) {
      const names = study.pendingLectureItems.slice(0, 2).map((x) => `"${x.title}"`).join(' and ');
      const extraLectures = study.pendingLectureItemsCount > 2 ? ` (+${study.pendingLectureItemsCount - 2} more study items)` : '';
      const otherHabits = habits.pendingActionable.filter((h) => !study.pendingLectureItems.some((l) => l.source === 'habit' && l.title === h.name));
      const habitTail = otherHabits.length ? ` alongside ${otherHabits.length} other pending habit${otherHabits.length === 1 ? '' : 's'}` : '';
      return `${summaryLead} Pending study work includes ${names}${extraLectures}${habitTail}${tasks.activeCount ? ` across ${openTotal} total open items` : ''}.`;
    }

    if (tasks.activeCount > 0 && habits.pendingActionableCount > 0) {
      return `${summaryLead} Start with "${tasks.pending[0].title}" (${tasks.activeCount} active task${tasks.activeCount === 1 ? '' : 's'}, ${habits.pendingActionableCount} pending habit${habits.pendingActionableCount === 1 ? '' : 's'}).`;
    }
    if (tasks.activeCount > 0) {
      return `${summaryLead} Next priority task: "${tasks.pending[0].title}" (${tasks.activeCount} active).`;
    }
    if (habits.pendingActionableCount > 0) {
      return `${summaryLead} ${habits.pendingActionableCount} of ${habits.activeCount} active habits remain pending today (${habits.pendingActionable.slice(0, 3).map((h) => `"${h.name}"`).join(', ')}${habits.pendingActionableCount > 3 ? ', …' : ''}).`;
    }
    return `${summaryLead} All active tasks and today's habits are caught up.`;
  }

  function hasSourceToken(token, ctx) {
    const clean = cleanText(token, '', 80).toLowerCase();
    if (!clean) return true;
    const set = new Set(Array.isArray(ctx.sourceTokens) ? ctx.sourceTokens : []);
    if (set.has(clean)) return true;
    const aliases = {
      js: ['javascript'],
      javascript: ['js'],
      ts: ['typescript'],
      typescript: ['ts'],
      py: ['python'],
      python: ['py'],
    };
    for (const alt of aliases[clean] || []) {
      if (set.has(alt)) return true;
    }
    return false;
  }

  function validateInsightText(text, ctx) {
    const raw = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    const reasons = [];
    if (!raw || raw.length < 12) {
      return { valid: false, reasons: ['EMPTY_OR_TOO_SHORT'] };
    }

    const { tasks, habits, focus, streaks, study } = ctx;
    const sentences = raw.split(/(?<=[.!?])\s+/);

    // 1. Lifetime or weekly completed task count must NEVER be described as completed today.
    const life = tasks.completedLifetimeCount;
    const todayC = tasks.completedTodayCount;
    const weekC = tasks.completedThisWeekCount;

    const todayDoneNumRe = /\b(?:completed|finished|knocked\s+out|done\s+with|checked\s+off)\s+(?:an?\s+\w+\s+)?(\d+)\s+tasks?\b[^.?!]{0,40}\btoday\b|\b(\d+)\s+tasks?\s+(?:completed|finished|done)\s+today\b|\btoday[^.?!]{0,40}\b(\d+)\s+tasks?\s+(?:completed|finished|knocked\s+out|done)\b/ig;
    let m;
    while ((m = todayDoneNumRe.exec(raw)) !== null) {
      const n = Number(m[1] || m[2] || m[3]);
      if (Number.isFinite(n) && n !== todayC) {
        if (n === life && life > todayC) reasons.push(`LIFETIME_COUNT_ATTRIBUTED_TO_TODAY:${life}`);
        else if (n === weekC && weekC > todayC) reasons.push(`WEEKLY_COUNT_ATTRIBUTED_TO_TODAY:${weekC}`);
        else if (todayC === 0 && n > 0) reasons.push(`NONZERO_TASKS_CLAIMED_TODAY:${n}`);
      }
    }
    for (const s of sentences) {
      if (life > todayC && life > 0 && new RegExp(`\\b${life}\\b`).test(s)
        && /\btoday\b|\bthis morning\b|\bso far today\b/i.test(s)
        && /\btasks?\b|\bcompleted\b|\bknocked out\b|\bfinished\b|\bdone\b/i.test(s)
        && !/\b(?:all[- ]time|history|lifetime|total across|previously|before today|prior days?|earlier|overall|past|across your account|account total)\b/i.test(s)
        && life !== focus.todayMinutes && life !== tasks.activeCount) {
        if (!reasons.some((r) => r.startsWith('LIFETIME_COUNT_ATTRIBUTED_TO_TODAY'))) {
          reasons.push(`LIFETIME_COUNT_ATTRIBUTED_TO_TODAY:${life}`);
        }
      }
    }

    // 1b. Do not claim only 2 pending habits exist when more are pending.
    if (habits.pendingActionableCount > 2 && /\bonly\s+(?:those|these|the\s+)?(?:2|two)\s+(?:pending\s+|open\s+)?habits?\b/i.test(raw)) {
      reasons.push(`UNDERCOUNTED_PENDING_HABITS:${habits.pendingActionableCount}`);
    }

    // 2. Focus time today accuracy when today focus is 0 (allow recommending future focus block, reject claiming already logged > 0 today).
    if (focus.todayMinutes === 0) {
      const loggedFocusTodayRe = /\b(?:logged|focused|completed|spent)\s+(?:for\s+)?(\d+(?:\.\d+)?)\s*(?:m|min|mins|minutes)\b[^.?!]{0,35}\btoday\b/i;
      const fm = loggedFocusTodayRe.exec(raw);
      if (fm && Number(fm[1]) > 0) reasons.push(`FOCUS_TODAY_MISMATCH:${fm[1]}`);
    }

    // 3. Unsupported streak protection claims.
    const hasAnyActiveStreak = Boolean(streaks.hasAnyActiveHabitStreak || focus.currentFocusStreakDays > 0);
    const mentionsHabitStreakProtect = /\b(?:protect|save|preserve|keep|maintain)\b[^.?!]{0,45}\bhabit\s+streaks?\b|\bhabit\s+streaks?\b[^.?!]{0,45}\b(?:protect|save|preserve)\b/i.test(raw);
    const mentionsGenericStreakProtect = /\b(?:protect|save|preserve|keep|maintain)\b[^.?!]{0,45}\b(?:active\s+)?streaks?\b/i.test(raw);
    const linksPomodoroToStreak = /\b(?:pomodoro|focus\s+(?:session|block|timer))\b[^.?!]{0,80}\b(?:protect|save|preserve|keep|maintain)[^.?!]{0,30}\b(?:active\s+|habit\s+)?streaks?\b/i.test(raw);

    if (!hasAnyActiveStreak && (mentionsGenericStreakProtect || mentionsHabitStreakProtect || /\bactive\s+streaks?\b/i.test(raw))) {
      reasons.push('UNSUPPORTED_STREAK_CLAIM_NO_ACTIVE_STREAKS');
    } else {
      if (linksPomodoroToStreak && (!focus.focusStreakAtRiskToday || /\bhabit\b/i.test(raw))) {
        reasons.push('POMODORO_CANNOT_PROTECT_HABIT_STREAKS');
      }
      if (mentionsGenericStreakProtect && streaks.habitStreaksAtRiskCount === 0 && !focus.focusStreakAtRiskToday) {
        reasons.push('NO_STREAKS_AT_RISK_TODAY');
      }
    }

    // 4. Ungrounded lecture/topic replacement (e.g. inventing DSA when only TSI exists).
    const pairLectureRe = /\b([A-Za-z0-9+#._-]{2,24})\s+(?:and|&|,)\s+([A-Za-z0-9+#._-]{2,24})\s+lectures?\b/ig;
    let pm;
    while ((pm = pairLectureRe.exec(raw)) !== null) {
      const stop = new Set(['your', 'remaining', 'pending', 'open', 'other', 'two', 'more', 'both', 'missed', 'upcoming', 'today', 'recorded', 'video', 'live']);
      for (const tok of [pm[1], pm[2]]) {
        if (!stop.has(tok.toLowerCase()) && !hasSourceToken(tok, ctx)) {
          reasons.push(`UNGROUNDED_LECTURE_NAME:${tok}`);
        }
      }
    }
    const singleLectureRe = /\b([A-Za-z0-9+#._-]{2,24})\s+lectures?\b/ig;
    let sm;
    while ((sm = singleLectureRe.exec(raw)) !== null) {
      const stop = new Set(['your', 'remaining', 'pending', 'open', 'other', 'two', 'more', 'both', 'missed', 'upcoming', 'today', 'recorded', 'video', 'live', 'those', 'these', 'the', 'any', 'all', 'daily', 'study']);
      const tok = sm[1];
      if (!stop.has(tok.toLowerCase()) && !/^\d+$/.test(tok) && !hasSourceToken(tok, ctx)) {
        reasons.push(`UNGROUNDED_LECTURE_NAME:${tok}`);
      }
    }

    // 5. Claiming unavailable Study Studio facts as observed numbers when study is unavailable.
    if (!study.available && /\bStudy Studio\b[^.?!]{0,40}\b\d+\s+(?:due|pending|reviews?|flashcards?|plans?)\b/i.test(raw)) {
      reasons.push('UNAVAILABLE_STUDY_INVENTED');
    }

    const uniqueReasons = [...new Set(reasons)];
    return { valid: uniqueReasons.length === 0, reasons: uniqueReasons };
  }

  function buildInsightPrompt(ctx) {
    return {
      system: [
        'You are the NexOS Live Insights engine.',
        'Return ONE concise, accurate, actionable insight in 1-2 short sentences (max 55 words, plain text, no bullet lists or markdown headings).',
        'STRICT GROUNDING RULES:',
        '1. Use ONLY numbers and names explicitly present in the structured workspace snapshot.',
        '2. NEVER present lifetime completed tasks or weekly completed tasks as tasks completed today.',
        '3. Report exact time periods explicitly when citing counts (today vs this week vs all-time).',
        '4. Preserve verbatim titles and abbreviations for lectures, tasks, and habits (e.g. never alter "TSI" to "DSA").',
        '5. If multiple pending habits/lectures/tasks exist, cite the real pending count or encompass remaining open items accurately instead of implying only two exist.',
        '6. Pomodoro/focus sessions NEVER complete habits or protect habit streaks. Mention protecting a streak ONLY if streaksAtRisk lists a streak > 0 and reference the exact action that protects it.',
        '7. Do NOT force a Pomodoro recommendation if focus isn\'t the bottleneck or nothing actionable supports it.',
        '8. If any data source is marked UNAVAILABLE, do NOT guess or claim metrics from it.',
      ].join('\n'),
      prompt: `Generate a grounded 1-2 sentence Live Insight from this verified NexOS snapshot:\n\n${ctx.promptSummary}`,
    };
  }

  const api = Object.freeze({
    validTimeZone,
    isValidDateKey,
    parseTimestamp,
    localDateKey,
    weekBounds,
    summarizeTasks,
    summarizeHabits,
    summarizeFocus,
    summarizeStudy,
    buildWorkspaceContext,
    buildGroundedLocalInsight,
    validateInsightText,
    buildInsightPrompt,
  });

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NexWorkspaceContext = api;
})(typeof window !== 'undefined' ? window : globalThis);
