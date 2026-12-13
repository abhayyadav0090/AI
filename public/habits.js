/* NexOS 4.2.0 — habit statistics, shared by Classic and Enterprise.
   Pure functions over a habit's `checks` map ({ "YYYY-MM-DD": true }) and an optional `goal` (days per week, 1 to 7, default 7).
   Daily habits (goal 7) count day streaks. Habits with a weekly goal count weeks in a row (Monday to Sunday) that reached the goal,
   so a "3 days a week" habit is not punished for rest days. Nothing here writes data: the stored `streak` field is left alone. */
(function (root) {
  'use strict';
  const DAY = 86400000;
  const dayNum = (key) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY : NaN;
  };
  const weekOf = (n) => Math.floor((n + 3) / 7); // Monday-based week index
  const goalOf = (h) => { const g = Math.round(Number(h && h.goal)); return g >= 1 && g <= 7 ? g : 7; };
  const GOAL_OPTIONS = [7, 6, 5, 4, 3, 2, 1].map((n) => ({ value: n, label: n === 7 ? 'Every day' : n + (n === 1 ? ' day a week' : ' days a week') }));

  function createdDayNum(habit) {
    const fromKey = dayNum(habit && habit.createdKey);
    if (!isNaN(fromKey)) return fromKey;
    const raw = habit && habit.created;
    let ts = typeof raw === 'number' ? raw : NaN;
    if (isNaN(ts) && typeof raw === 'string' && raw.trim()) {
      ts = /^\d+$/.test(raw.trim()) ? Number(raw) : Date.parse(raw);
    }
    if (!isFinite(ts) || ts <= 0) return NaN;
    const d = new Date(ts);
    return isNaN(d.getTime()) ? NaN : Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;
  }

  function run(sortedNums) { // longest run of consecutive integers in an ascending, de-duplicated list
    let best = 0, cur = 0, prev = NaN;
    sortedNums.forEach((n) => { cur = n === prev + 1 ? cur + 1 : 1; if (cur > best) best = cur; prev = n; });
    return best;
  }

  function missRuns(startVal, endVal, hitSorted) { // worst and current consecutive uncompleted span in [startVal .. endVal]
    if (isNaN(startVal) || isNaN(endVal) || endVal < startVal) return { worst: 0, current: 0 };
    if (!hitSorted.length) {
      const span = endVal - startVal + 1;
      return { worst: span, current: span };
    }
    let worst = Math.max(0, hitSorted[0] - startVal);
    for (let i = 1; i < hitSorted.length; i++) {
      const gap = hitSorted[i] - hitSorted[i - 1] - 1;
      if (gap > worst) worst = gap;
    }
    const tail = Math.max(0, endVal - hitSorted[hitSorted.length - 1]);
    if (tail > worst) worst = tail;
    return { worst, current: tail };
  }

  function stats(habit, todayKey) {
    const today = dayNum(todayKey);
    const goal = goalOf(habit);
    const mode = goal === 7 ? 'day' : 'week';
    const checks = (habit && habit.checks && typeof habit.checks === 'object') ? habit.checks : {};
    const days = !isNaN(today) ? [...new Set(
      Object.keys(checks).filter((k) => checks[k]).map(dayNum).filter((n) => !isNaN(n) && n <= today)
    )].sort((a, b) => a - b) : [];
    const set = new Set(days);
    const weekCounts = new Map();
    days.forEach((n) => weekCounts.set(weekOf(n), (weekCounts.get(weekOf(n)) || 0) + 1));
    const met = (w) => (weekCounts.get(w) || 0) >= goal;

    let current = 0, best = 0;
    if (!isNaN(today)) {
      if (mode === 'day') {
        let d = set.has(today) ? today : today - 1; // today not ticked yet: the streak is still alive from yesterday
        while (set.has(d)) { current++; d--; }
        best = run(days);
      } else {
        let w = weekOf(today);
        if (!met(w)) w--; // this week is still in progress
        while (met(w)) { current++; w--; }
        best = run([...weekCounts.keys()].filter(met).sort((a, b) => a - b));
      }
      best = Math.max(best, current);
    }

    const createdDay = !isNaN(today) ? createdDayNum(habit) : NaN;
    const startCandidates = [];
    if (!isNaN(createdDay) && createdDay <= today) startCandidates.push(createdDay);
    if (days.length) startCandidates.push(days[0]);
    const startDay = startCandidates.length ? Math.min(...startCandidates) : NaN;
    const startedKnown = !isNaN(startDay) && !isNaN(today);
    const endDay = !isNaN(today) ? (set.has(today) ? today : today - 1) : NaN;
    const pendingToday = !!(startedKnown && !set.has(today));
    const trackedDays = startedKnown && endDay >= startDay ? (endDay - startDay + 1) : 0;
    const completedDays = days.length;
    const missedDays = trackedDays > 0 ? Math.max(0, trackedDays - completedDays) : 0;

    let worstMiss = 0, currentMiss = 0, weeksTracked = 0, weeksMet = 0, weeksMissed = 0;
    if (startedKnown) {
      if (mode === 'day') {
        const mr = missRuns(startDay, endDay, days);
        worstMiss = mr.worst;
        currentMiss = mr.current;
      } else {
        const startWeek = weekOf(startDay);
        const remainingInFirstWeek = (startWeek * 7 + 3) - startDay + 1;
        const effectiveStartWeek = remainingInFirstWeek < goal && !met(startWeek) ? startWeek + 1 : startWeek;
        const curWeek = weekOf(today);
        const endWeek = met(curWeek) ? curWeek : curWeek - 1;
        if (endWeek >= effectiveStartWeek) {
          weeksTracked = endWeek - effectiveStartWeek + 1;
          const metWeeks = [...weekCounts.keys()]
            .filter((w) => w >= effectiveStartWeek && w <= endWeek && met(w))
            .sort((a, b) => a - b);
          weeksMet = metWeeks.length;
          weeksMissed = Math.max(0, weeksTracked - weeksMet);
          const mr = missRuns(effectiveStartWeek, endWeek, metWeeks);
          worstMiss = mr.worst;
          currentMiss = mr.current;
        }
      }
    }

    const missedCount = mode === 'day' ? missedDays : weeksMissed;
    const sinceStartRate = mode === 'day'
      ? (trackedDays > 0 ? Math.min(100, Math.round((completedDays / trackedDays) * 100)) : 0)
      : (weeksTracked > 0 ? Math.min(100, Math.round((weeksMet / weeksTracked) * 100)) : (startedKnown && days.length ? Math.min(100, Math.round((days.length / goal) * 100)) : 0));

    let rate30 = 0;
    if (days.length) {
      const span = Math.min(30, Math.max(7, today - days[0] + 1));
      const recent = days.filter((n) => n > today - span).length;
      const expected = mode === 'day' ? span : (goal * span) / 7;
      rate30 = Math.min(100, Math.round((recent / expected) * 100));
    }
    const marks = mode === 'day' ? [365, 200, 100, 60, 30, 14, 7] : [52, 26, 12, 4];
    const milestone = marks.find((t) => best >= t) || 0;
    return {
      mode, goal, current, best, rate30, total: completedDays, doneToday: set.has(today),
      weekDone: !isNaN(today) ? (weekCounts.get(weekOf(today)) || 0) : 0, milestone,
      lastDoneDaysAgo: days.length ? today - days[days.length - 1] : null,
      startedKnown, startKey: startedKnown ? keyOf(startDay) : '', pendingToday,
      trackedDays, completedDays, missedDays, missedCount, sinceStartRate,
      worstMiss, currentMiss, weeksTracked, weeksMet, weeksMissed
    };
  }

  function labels(st) {
    const unit = st.mode === 'day' ? 'day' : 'week';
    const streak = st.current > 0 ? `\uD83D\uDD25 ${st.current} ${unit} streak` : 'No streak yet';
    const best = st.best > 0 ? (st.current >= st.best && st.current >= 2 ? ' \u00B7 personal best \uD83C\uDFC6' : ` \u00B7 best ${st.best}`) : '';
    const week = st.mode === 'week' ? ` \u00B7 ${st.weekDone}/${st.goal} this week` : '';
    const missMeta = st.startedKnown ? ` \u00B7 ${st.missedCount} ${st.mode === 'week' ? (st.missedCount === 1 ? 'wk missed' : 'wks missed') : 'missed'}` : '';
    const meta = `${st.rate30}% last 30 days \u00B7 ${st.total} total${missMeta}${week}`;
    const milestone = st.milestone ? `\uD83C\uDFC5 ${st.milestone}-${unit} club` : '';
    const missInfo = st.startedKnown
      ? ` Completed: ${st.completedDays}${st.mode === 'day' ? ` of ${st.trackedDays} days (${st.missedDays} missed)` : ` check-ins (${st.weeksMissed} of ${st.weeksTracked} weeks missed)`}. Worst miss streak: ${st.worstMiss} ${unit}${st.worstMiss === 1 ? '' : 's'}.`
      : '';
    const title = `Current streak: ${st.current} ${unit}${st.current === 1 ? '' : 's'}. Best streak: ${st.best}. Last 30 days: ${st.rate30}%. Total check-ins: ${st.total}.${missInfo}` + (st.mode === 'week' ? ` Goal: ${st.goal} days a week; ${st.weekDone} done this week.` : '');
    return { streak: streak + best, meta, milestone, title };
  }

  function rowSummaryHtml(habit, todayKey) {
    const st = stats(habit, todayKey);
    const unit = st.mode === 'day' ? 'day' : 'week';
    const current = st.current > 0 ? `\uD83D\uDD25 ${st.current}-${unit} streak` : 'No current streak';
    const best = st.best > 0 ? `Best: ${st.best} ${unit}${st.best === 1 ? '' : 's'}` : '';
    const worstGap = st.worstMiss > 0
      ? `<span class="habit-row-worst-miss">Worst gap: ${st.worstMiss} ${unit}${st.worstMiss === 1 ? '' : 's'}</span>`
      : (st.startedKnown && (st.trackedDays > 0 || st.weeksTracked > 0) ? '<span class="habit-row-perfect">0 missed</span>' : '');
    const curMiss = st.currentMiss >= 2
      ? `<span class="habit-row-miss">${st.currentMiss} ${unit}s missed in a row</span>`
      : '';
    const weekly = st.mode === 'week' ? `<span class="habit-row-week-goal">${st.weekDone}/${st.goal} this week</span>` : '';
    const milestone = st.milestone ? `<span class="habit-row-milestone">\uD83C\uDFC5 ${st.milestone}-${unit} club</span>` : '';
    const percent = Math.max(0, Math.min(100, Math.round(Number(st.rate30) || 0)));
    const total = Number(st.total) || 0;
    const missedSuffix = st.startedKnown && (st.trackedDays > 0 || st.weeksTracked > 0)
      ? `<span class="habit-row-missed-count${st.missedCount > 0 ? ' has-misses' : ''}"> \u00B7 ${st.missedCount} ${st.mode === 'week' ? (st.missedCount === 1 ? 'wk missed' : 'wks missed') : 'missed'}</span>`
      : '';
    return `<div class="habit-row-stats" title="${escHtml(labels(st).title)}">
      <div class="habit-row-streaks">
        <span class="habit-row-current-streak">${escHtml(current)}</span>
        ${best ? `<span class="habit-row-best-streak">${escHtml(best)}</span>` : ''}
        ${worstGap}${curMiss}${weekly}${milestone}
      </div>
      <div class="habit-row-progress">
        <div class="habit-row-progress-copy">
          <span class="habit-row-rate"><strong>${percent}%</strong><span>last 30 days</span></span>
          <span class="habit-row-counts"><span class="habit-row-total">${total} ${total === 1 ? 'check-in' : 'check-ins'}</span>${missedSuffix}</span>
        </div>
        <div class="habit-row-progress-track" role="progressbar" aria-label="Completion rate over the last 30 days" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}">
          <span style="width:${percent}%"></span>
        </div>
      </div>
    </div>`;
  }

  function summary(habits, todayKey) {
    const list = (Array.isArray(habits) ? habits : []).map((h) => stats(h, todayKey));
    const started = list.filter((s) => s.total > 0);
    return {
      active: list.length,
      doneToday: list.filter((s) => s.doneToday).length,
      bestCurrent: list.reduce((m, s) => Math.max(m, s.current), 0),
      rate30: started.length ? Math.round(started.reduce((a, s) => a + s.rate30, 0) / started.length) : 0,
      total: list.reduce((a, s) => a + s.total, 0)
    };
  }

  function overallSummary(habits, todayKey) {
    const list = (Array.isArray(habits) ? habits : []).map((h) => stats(h, todayKey));
    const daily = list.filter((s) => s.mode === 'day');
    const weekly = list.filter((s) => s.mode === 'week');
    const dailyMissed = daily.reduce((a, s) => a + s.missedDays, 0);
    const weeklyMissed = weekly.reduce((a, s) => a + s.weeksMissed, 0);
    let worstUnit = 'd', worstValue = 0;
    list.forEach((s) => {
      if (s.mode === 'day' && s.worstMiss > worstValue) { worstValue = s.worstMiss; worstUnit = 'd'; }
    });
    if (!daily.length && weekly.length) {
      worstUnit = 'w';
      weekly.forEach((s) => { if (s.worstMiss > worstValue) worstValue = s.worstMiss; });
    } else if (worstValue === 0 && weekly.length) {
      const maxWk = weekly.reduce((m, s) => Math.max(m, s.worstMiss), 0);
      if (maxWk > 0) { worstValue = maxWk; worstUnit = 'w'; }
    }
    return { dailyCount: daily.length, weeklyCount: weekly.length, dailyMissed, weeklyMissed, worstValue, worstUnit };
  }

  function summaryHtml(sum, extra) {
    const card = (value, label) => `<div class="habit-stat"><b>${value}</b><span>${label}</span></div>`;
    let html = card(`${sum.doneToday}/${sum.active}`, 'Done today') + card(sum.bestCurrent, 'Longest current streak') + card(sum.rate30 + '%', 'Last 30 days') + card(sum.total, 'Total check-ins');
    if (extra && (extra.dailyCount || extra.weeklyCount)) {
      const missedVal = extra.dailyCount ? extra.dailyMissed : `${extra.weeklyMissed} wk${extra.weeklyMissed === 1 ? '' : 's'}`;
      const missedLbl = extra.dailyCount ? 'Days missed' : 'Weeks missed';
      const worstVal = extra.worstValue > 0 ? `${extra.worstValue}${extra.worstUnit}` : '0';
      html += card(missedVal, missedLbl) + card(worstVal, 'Worst miss streak');
    }
    return html;
  }

  /* Keep the stats strip above the list in step with the habits (creates it on first use). */
  function renderSummary(habits, todayKey, anchor) {
    if (!anchor || !anchor.parentNode) return;
    let el = document.getElementById('habit-summary');
    if (!habits.length) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement('div'); el.id = 'habit-summary'; el.className = 'habit-summary'; anchor.parentNode.insertBefore(el, anchor); }
    el.innerHTML = summaryHtml(summary(habits, todayKey), overallSummary(habits, todayKey));
  }

  /* ---- 4.3.0: pause, reorder, per-habit heatmap and insights, reminder field ---- */
  const isActive = (h) => !(h && h.archived);
  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const keyOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const safeColor = (c) => (/^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\))$/i.test(String(c || '')) ? c : '#4285F4');
  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* Move an active habit up (-1) or down (+1) past its neighbouring active habit. Paused habits keep their place. */
  function move(list, id, dir) {
    const i = list.findIndex((h) => h && String(h.id) === String(id));
    if (i < 0 || (dir !== -1 && dir !== 1)) return false;
    let j = i + dir;
    while (list[j] && !isActive(list[j])) j += dir;
    if (!list[j]) return false;
    [list[i], list[j]] = [list[j], list[i]];
    return true;
  }

  /* Last 12 weeks as a small grid (columns are weeks, rows Monday to Sunday, today's week last). */
  function heatmapHtml(habit, todayKey, color) {
    const today = dayNum(todayKey);
    if (isNaN(today)) return '';
    const st = stats(habit, todayKey);
    const checks = (habit && habit.checks && typeof habit.checks === 'object') ? habit.checks : {};
    const startDay = st.startKey ? dayNum(st.startKey) : NaN;
    const endDay = st.pendingToday ? today - 1 : today;
    const weekCounts = new Map();
    if (st.mode === 'week') {
      Object.keys(checks).forEach((k) => {
        if (!checks[k]) return;
        const n = dayNum(k);
        if (!isNaN(n) && n <= today) weekCounts.set(weekOf(n), (weekCounts.get(weekOf(n)) || 0) + 1);
      });
    }
    const curWeek = weekOf(today);
    const startWeek = !isNaN(startDay) ? weekOf(startDay) : NaN;
    const monday = today - ((today + 3) % 7);
    const first = monday - 11 * 7;
    const c = safeColor(color);
    let cells = '';
    for (let w = 0; w < 12; w++) {
      for (let d = 0; d < 7; d++) {
        const n = first + w * 7 + d;
        const key = keyOf(n);
        if (n > today) {
          cells += '<i class="hm-future"></i>';
        } else if (checks[key]) {
          cells += `<i class="hm-on" style="background:${c}" title="${key}"></i>`;
        } else if (isNaN(startDay) || n < startDay) {
          cells += `<i class="hm-pre" title="${key}"></i>`;
        } else if (st.mode === 'day' && n <= endDay) {
          cells += `<i class="hm-miss" title="${key}"></i>`;
        } else if (st.mode === 'week') {
          const wk = weekOf(n);
          const wkDone = weekCounts.get(wk) || 0;
          const remainingFirst = !isNaN(startWeek) && wk === startWeek ? ((startWeek * 7 + 3) - startDay + 1) : 7;
          if (wk < curWeek && wkDone < st.goal && remainingFirst >= st.goal) {
            cells += `<i class="hm-miss" title="${key}"></i>`;
          } else {
            cells += `<i title="${key}"></i>`;
          }
        } else {
          cells += `<i title="${key}"></i>`;
        }
      }
    }
    return `<div class="habit-hm" role="img" aria-label="Check-ins over the last 12 weeks">${cells}</div>`;
  }

  /* Which weekday the habit is done most/missed most, how long ago it was last done, and when it started. */
  function insights(habit, todayKey) {
    const today = dayNum(todayKey);
    const st = stats(habit, todayKey);
    const checks = (habit && habit.checks && typeof habit.checks === 'object') ? habit.checks : {};
    const days = !isNaN(today) ? [...new Set(
      Object.keys(checks).filter((k) => checks[k]).map(dayNum).filter((n) => !isNaN(n) && n <= today)
    )].sort((a, b) => a - b) : [];
    const counts = [0, 0, 0, 0, 0, 0, 0];
    days.forEach((n) => { counts[((n + 3) % 7 + 7) % 7]++; });
    const top = Math.max(...counts);
    const bestWeekday = top > 0 && days.length >= 3 ? WEEKDAYS[counts.indexOf(top)] : '';

    let weakestWeekday = '', weakestMisses = 0;
    if (st.mode === 'day' && st.trackedDays >= 7 && st.missedDays >= 2 && st.startKey) {
      const startDay = dayNum(st.startKey);
      const endDay = st.pendingToday ? today - 1 : today;
      const len = endDay - startDay + 1;
      if (len >= 7) {
        const opp = [0, 0, 0, 0, 0, 0, 0];
        const base = Math.floor(len / 7);
        const rem = len % 7;
        for (let i = 0; i < 7; i++) opp[i] = base;
        for (let r = 0; r < rem; r++) opp[((startDay + r + 3) % 7 + 7) % 7]++;
        let worstRate = 2, worstMissCount = 0, worstIdx = -1;
        for (let i = 0; i < 7; i++) {
          if (opp[i] <= 0) continue;
          const m = Math.max(0, opp[i] - counts[i]);
          const r = counts[i] / opp[i];
          if (m >= 2 && (r < worstRate || (r === worstRate && m > worstMissCount))) {
            worstRate = r; worstMissCount = m; worstIdx = i;
          }
        }
        const bestIdx = bestWeekday ? WEEKDAYS.indexOf(bestWeekday) : -1;
        const bestRate = bestIdx >= 0 && opp[bestIdx] > 0 ? counts[bestIdx] / opp[bestIdx] : 1;
        if (worstIdx >= 0 && worstRate < 1 && (bestIdx < 0 || worstRate < bestRate)) {
          weakestWeekday = WEEKDAYS[worstIdx];
          weakestMisses = worstMissCount;
        }
      }
    }

    return {
      counts, bestWeekday, weakestWeekday, weakestMisses,
      lastDoneDaysAgo: days.length ? today - days[days.length - 1] : null,
      firstKey: days.length ? keyOf(days[0]) : ''
    };
  }

  function habitAdvice(st, ins) {
    const unit = st.mode === 'day' ? 'day' : 'week';
    if (!st.startedKnown) return 'Tick once to start tracking streaks, completed days, and missed gaps.';
    if (st.mode === 'day' && st.trackedDays === 0 && st.pendingToday) return 'Added today \u2014 tick whenever you finish to start Day 1.';
    if (st.currentMiss >= 2) {
      if (st.worstMiss > 0 && st.currentMiss >= st.worstMiss) {
        return `New longest miss streak (${st.currentMiss} ${unit}s in a row) \u2014 tick ${st.mode === 'day' ? 'today' : 'this week'} to break the slide.`;
      }
      return `${st.currentMiss} ${unit}s missed in a row \u2014 tick ${st.mode === 'day' ? 'today' : 'this week'} before matching your worst gap (${st.worstMiss} ${unit}s).`;
    }
    if (st.current > 0 && st.best > st.current && st.best - st.current <= 3) {
      const left = st.best - st.current;
      return `Only ${left} ${unit}${left === 1 ? '' : 's'} away from tying your best streak (${st.best}).`;
    }
    if (st.current >= 3 && st.current >= st.best) {
      return `Active personal-best streak (${st.current} ${unit}s) \u2014 ${st.sinceStartRate}% consistency since ${st.startKey}.`;
    }
    if (ins.weakestWeekday && ins.bestWeekday) {
      return `Strongest on ${ins.bestWeekday}s; most skips fall on ${ins.weakestWeekday}s (${ins.weakestMisses} missed).`;
    }
    if (st.missedCount === 0 && (st.trackedDays > 0 || st.weeksTracked > 0)) {
      return `100% consistent since ${st.startKey} with zero misses.`;
    }
    return `Overall consistency: ${st.sinceStartRate}% since ${st.startKey}.`;
  }

  function detailHtml(habit, todayKey, color) {
    const st = stats(habit, todayKey), ins = insights(habit, todayKey), L = labels(st);
    const unit = st.mode === 'day' ? 'day' : 'week';
    const ago = ins.lastDoneDaysAgo;
    const last = ago === null ? 'not yet' : ago === 0 ? 'today' : ago === 1 ? 'yesterday' : ago + ' days ago';
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const kpi = (label, value, sub, tone) =>
      `<div class="habit-detail-kpi${tone ? ' ' + tone : ''}"><span>${escHtml(label)}</span><b>${escHtml(value)}</b><small>${escHtml(sub)}</small></div>`;
    const completedSub = st.startKey
      ? `${st.sinceStartRate}% since ${st.startKey}`
      : 'No check-ins yet';
    const missedVal = st.mode === 'day' ? plural(st.missedDays, 'day') : plural(st.weeksMissed, 'wk');
    const missedSub = !st.startedKnown
      ? 'Starts on first check-in'
      : st.mode === 'day'
        ? (st.trackedDays ? `out of ${plural(st.trackedDays, 'day')}${st.pendingToday ? ' · today pending' : ''}` : 'Added today · pending')
        : (st.weeksTracked ? `${st.weeksMet}/${plural(st.weeksTracked, 'week')} hit ${st.goal}d` : `First week in progress (${st.weekDone}/${st.goal})`);
    const bestSub = `Current: ${plural(st.current, unit)}`;
    const worstSub = st.currentMiss > 0
      ? `Current gap: ${plural(st.currentMiss, unit)}`
      : (st.current > 0 ? 'Streak active' : 'No active miss streak');
    const kpis = `<div class="habit-detail-kpis">`
      + kpi('Completed', plural(st.total, 'day'), completedSub, 'tone-good')
      + kpi(st.mode === 'day' ? 'Missed' : 'Missed weeks', missedVal, missedSub, st.missedCount > 0 ? 'tone-warn' : '')
      + kpi('Best streak', plural(st.best, unit), bestSub, 'tone-accent')
      + kpi('Worst miss streak', plural(st.worstMiss, unit), worstSub, st.worstMiss > 0 ? 'tone-miss' : '')
      + `</div>`;
    const legend = `<div class="habit-hm-legend" aria-hidden="true"><span><i class="hm-on" style="background:${safeColor(color)}"></i>Done</span><span><i class="hm-miss"></i>Missed</span><span><i class="hm-pre"></i>Before start / off-day</span></div>`;
    const advice = `<div class="habit-detail-insight">${escHtml(habitAdvice(st, ins))}</div>`;
    const facts = [
      `Last done: ${last}`,
      st.startKey ? `Tracked since ${st.startKey}` : '',
      ins.bestWeekday ? `Most often on ${ins.bestWeekday}s` : '',
      ins.weakestWeekday ? `Most missed on ${ins.weakestWeekday}s (${ins.weakestMisses})` : '',
      st.mode === 'week' ? `${st.weekDone}/${st.goal} this week` : '',
      habit.remindAt && TIME.test(habit.remindAt) ? `\uD83D\uDD14 Reminder ${habit.remindAt}` : ''
    ].filter(Boolean).map((f) => `<span>${escHtml(f)}</span>`).join('');
    const spanHead = st.startKey ? `Since ${st.startKey}` : 'Last 12 weeks';
    return `<div class="habit-detail"><div class="habit-detail-head"><b>${escHtml(spanHead)} \u00B7 12-week view</b><span>${escHtml(L.meta)}</span></div>${kpis}${heatmapHtml(habit, todayKey, color)}${legend}${advice}<div class="habit-detail-facts">${facts}</div></div>`;
  }

  const PALETTE = [
    { hex: '#4285F4', name: 'Cobalt' },
    { hex: '#34A853', name: 'Emerald' },
    { hex: '#F9AB00', name: 'Marigold' },
    { hex: '#EA4335', name: 'Coral' },
    { hex: '#A142F4', name: 'Violet' }
  ];
  const colorName = (c) => {
    const low = String(c || '').trim().toLowerCase();
    const hit = PALETTE.find((p) => p.hex.toLowerCase() === low);
    return hit ? hit.name : (low.startsWith('#') ? 'Custom' : 'Default');
  };
  const normHexColor = (c, fb = '#4285F4') => {
    const raw = String(c || '').trim();
    const s = raw.startsWith('#') ? raw : ('#' + raw);
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toUpperCase();
    if (/^#[0-9a-f]{3}$/i.test(s)) return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toUpperCase();
    return fb;
  };
  function hexToRgb(hex) {
    const h = normHexColor(hex).slice(1);
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function rgbToHex(r, g, b) {
    const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0').toUpperCase();
    return '#' + c(r) + c(g) + c(b);
  }
  function rgbToHsv(r, g, b) {
    const rn = r / 255, gn = g / 255, bn = b / 255;
    const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn), d = max - min;
    let h = 0;
    if (d > 0) {
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    const s = max === 0 ? 0 : d / max;
    return { h, s, v: max };
  }
  function hsvToRgb(h, s, v) {
    const hh = ((Number(h) % 360) + 360) % 360;
    const ss = Math.max(0, Math.min(1, Number(s) || 0));
    const vv = Math.max(0, Math.min(1, Number(v) || 0));
    const c = vv * ss, x = c * (1 - Math.abs(((hh / 60) % 2) - 1)), m = vv - c;
    let rp = 0, gp = 0, bp = 0;
    if (hh < 60) { rp = c; gp = x; }
    else if (hh < 120) { rp = x; gp = c; }
    else if (hh < 180) { gp = c; bp = x; }
    else if (hh < 240) { gp = x; bp = c; }
    else if (hh < 300) { rp = x; bp = c; }
    else { rp = c; bp = x; }
    return { r: Math.round((rp + m) * 255), g: Math.round((gp + m) * 255), b: Math.round((bp + m) * 255) };
  }

  function detailBtnContent(expanded) {
    return '<svg class="habit-detail-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<rect x="3" y="12" width="4" height="9" rx="1"/><rect x="10" y="7" width="4" height="14" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/>'
      + '</svg><span class="habit-detail-lbl">' + (expanded ? 'Hide' : 'Stats') + '</span>';
  }

  function colorSwatchesHtml(selected, onPickFn, customId) {
    const cur = String(selected || '').trim().toLowerCase();
    const isPreset = PALETTE.some((p) => p.hex.toLowerCase() === cur);
    const customHex = normHexColor(selected);
    const customActive = !isPreset && /^#[0-9a-f]{6}$/i.test(cur);
    const pills = PALETTE.map((p) => {
      const active = p.hex.toLowerCase() === cur;
      return `<button type="button" class="habit-swatch${active ? ' active' : ''}" data-habit-hex="${p.hex}" style="--sw:${p.hex}" title="${escHtml(p.name)} (${p.hex})" aria-label="${escHtml(p.name)}" aria-pressed="${active}" onclick="${onPickFn}('${p.hex}')"></button>`;
    }).join('');
    const customBtn = `<button type="button" class="habit-swatch-custom${customActive ? ' active has-custom' : ''}" ${customId ? `id="${escHtml(customId)}"` : ''} data-habit-custom-btn="1" data-habit-hex="${customHex}" style="--custom-pick:${customHex}" title="Custom colour picker" aria-label="Custom colour picker" aria-haspopup="dialog" aria-pressed="${customActive}" onclick="if(window.NexHabits&&NexHabits._openFromBtn)NexHabits._openFromBtn(this)"><span class="habit-swatch-wheel" aria-hidden="true"></span></button>`;
    return `<div class="habit-swatch-grid" data-pick-fn="${escHtml(onPickFn)}">${pills}${customBtn}</div>`;
  }

  function colorPreviewHtml(selected, sampleName, opts) {
    const c = safeColor(selected);
    const compact = Boolean(opts && opts.compact);
    const title = String(sampleName || '').trim().slice(0, 48) || 'Daily habit';
    const label = colorName(selected);
    if (compact) {
      return `<div class="habit-color-preview is-compact" title="Live preview (${escHtml(label)})" aria-label="Live habit colour preview">`
        + `<div class="habit-color-preview-checks" aria-hidden="true">`
        + `<span class="habit-preview-box checked" data-habit-preview-check="1" style="background:${c};border-color:${c}">✓</span>`
        + `<span class="habit-preview-box checked" data-habit-preview-check="1" style="background:${c};border-color:${c}">✓</span>`
        + `<span class="habit-preview-box" data-habit-preview-uncheck="1" style="border-color:${c}"></span>`
        + `</div></div>`;
    }
    return `<div class="habit-color-preview" aria-label="Habit colour preview">`
      + `<div class="habit-color-preview-left">`
      + `<span class="habit-color-preview-dot" data-habit-preview-dot="1" style="background:${c}"></span>`
      + `<span class="habit-color-preview-copy"><strong data-habit-preview-name="1">${escHtml(title)}</strong><small data-habit-preview-label="1">${escHtml(label)}</small></span>`
      + `</div>`
      + `<div class="habit-color-preview-checks" aria-hidden="true">`
      + `<span class="habit-preview-box checked" data-habit-preview-check="1" style="background:${c};border-color:${c}">✓</span>`
      + `<span class="habit-preview-box checked" data-habit-preview-check="1" style="background:${c};border-color:${c}">✓</span>`
      + `<span class="habit-preview-box" data-habit-preview-uncheck="1" style="border-color:${c}"></span>`
      + `</div></div>`;
  }

  /* Update swatches & preview surgically in-place without rebuilding DOM (preserves active pickers/focus). */
  function syncPaletteUi(container, hex, sampleName) {
    if (!container || typeof container.querySelectorAll !== 'function') return;
    const norm = normHexColor(hex);
    const cLow = norm.toLowerCase();
    const isPreset = PALETTE.some((p) => p.hex.toLowerCase() === cLow);
    container.querySelectorAll('.habit-swatch[data-habit-hex]').forEach((btn) => {
      const on = String(btn.dataset.habitHex || '').toLowerCase() === cLow;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
    const customBtn = container.querySelector('[data-habit-custom-btn]');
    if (customBtn) {
      customBtn.dataset.habitHex = norm;
      customBtn.style.setProperty('--custom-pick', norm);
      customBtn.classList.toggle('active', !isPreset);
      customBtn.classList.toggle('has-custom', !isPreset);
      customBtn.setAttribute('aria-pressed', String(!isPreset));
    }
    const c = safeColor(norm);
    container.querySelectorAll('[data-habit-preview-dot]').forEach((el) => { el.style.background = c; });
    container.querySelectorAll('[data-habit-preview-check]').forEach((el) => {
      el.style.background = c;
      el.style.borderColor = c;
    });
    container.querySelectorAll('[data-habit-preview-uncheck]').forEach((el) => { el.style.borderColor = c; });
    if (sampleName !== undefined) {
      const nameEl = container.querySelector('[data-habit-preview-name]');
      if (nameEl) nameEl.textContent = String(sampleName || '').trim().slice(0, 48) || 'Daily habit';
    }
    const lblEl = container.querySelector('[data-habit-preview-label]');
    if (lblEl) lblEl.textContent = colorName(norm);
  }

  /* Floating interactive HSV + Hue + Hex + Eyedropper colour picker (singleton, zero DOM tear-down). */
  let cpState = { pop: null, anchor: null, onPick: null, h: 217, s: 0.73, v: 0.96, hex: '#4285F4', pickingScreen: false, dragging: false };

  function ensureColorPopover() {
    if (typeof document === 'undefined' || !document.body) return null;
    if (cpState.pop && document.body.contains(cpState.pop)) return cpState.pop;
    const pop = document.createElement('div');
    pop.id = 'nexos-habit-color-popover';
    pop.className = 'nh-color-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Custom colour picker');
    pop.hidden = true;
    const canEye = typeof window !== 'undefined' && typeof window.EyeDropper === 'function';
    pop.innerHTML = `<div class="nh-cp-head">
      <div class="nh-cp-head-left"><span class="nh-cp-chip"></span><strong>Custom colour</strong></div>
      <div class="nh-cp-head-actions">
        ${canEye ? '<button type="button" class="nh-cp-icon-btn nh-cp-eyedropper" title="Sample colour from anywhere on screen" aria-label="Pick colour from screen"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 22 1-1h3l9-9"/><path d="M3 21v-3l9-9"/><path d="m15 6 3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3l.4.4Z"/></svg></button>' : ''}
        <button type="button" class="nh-cp-icon-btn nh-cp-close" title="Close colour picker" aria-label="Close colour picker">✕</button>
      </div>
    </div>
    <div class="nh-cp-sv" tabindex="0" aria-label="Saturation and brightness">
      <div class="nh-cp-sv-white"></div>
      <div class="nh-cp-sv-black"></div>
      <span class="nh-cp-cursor" aria-hidden="true"></span>
    </div>
    <div class="nh-cp-hue" tabindex="0" aria-label="Hue slider">
      <span class="nh-cp-hue-thumb" aria-hidden="true"></span>
    </div>
    <div class="nh-cp-shades" aria-label="Quick shades of selected hue"></div>
    <div class="nh-cp-foot">
      <span class="nh-cp-hex-prefix" aria-hidden="true">#</span>
      <input type="text" class="nh-cp-hex-input" maxlength="7" aria-label="Hex colour code" placeholder="#4285F4">
      <button type="button" class="nh-cp-done">Done</button>
    </div>`;
    document.body.appendChild(pop);

    const svEl = pop.querySelector('.nh-cp-sv');
    const hueEl = pop.querySelector('.nh-cp-hue');
    const shadesEl = pop.querySelector('.nh-cp-shades');
    const hexInput = pop.querySelector('.nh-cp-hex-input');
    const closeBtn = pop.querySelector('.nh-cp-close');
    const doneBtn = pop.querySelector('.nh-cp-done');
    const eyeBtn = pop.querySelector('.nh-cp-eyedropper');

    const updateView = (emit) => {
      const rgb = hsvToRgb(cpState.h, cpState.s, cpState.v);
      const hex = rgbToHex(rgb.r, rgb.g, rgb.b);
      cpState.hex = hex;
      const pure = hsvToRgb(cpState.h, 1, 1);
      svEl.style.backgroundColor = `rgb(${pure.r},${pure.g},${pure.b})`;
      const cursor = pop.querySelector('.nh-cp-cursor');
      if (cursor) {
        cursor.style.left = `${(cpState.s * 100).toFixed(2)}%`;
        cursor.style.top = `${((1 - cpState.v) * 100).toFixed(2)}%`;
        cursor.style.background = hex;
      }
      const thumb = pop.querySelector('.nh-cp-hue-thumb');
      if (thumb) {
        thumb.style.left = `${((cpState.h / 360) * 100).toFixed(2)}%`;
        thumb.style.background = `rgb(${pure.r},${pure.g},${pure.b})`;
      }
      const chip = pop.querySelector('.nh-cp-chip');
      if (chip) chip.style.background = hex;
      if (document.activeElement !== hexInput) hexInput.value = hex;
      const stops = [[0.28, 1], [0.55, 0.96], [0.85, 0.92], [0.92, 0.72], [0.95, 0.48]];
      shadesEl.innerHTML = stops.map(([ss, vv]) => {
        const sr = hsvToRgb(cpState.h, ss, vv);
        const sh = rgbToHex(sr.r, sr.g, sr.b);
        return `<button type="button" class="nh-cp-shade${sh === hex ? ' active' : ''}" data-shade="${sh}" style="background:${sh}" title="${sh}" aria-label="Shade ${sh}"></button>`;
      }).join('');
      if (emit && typeof cpState.onPick === 'function') cpState.onPick(hex);
    };
    pop._updateView = updateView;

    const applySvPoint = (clientX, clientY) => {
      const rect = svEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      cpState.s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      cpState.v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
      updateView(true);
    };
    const applyHuePoint = (clientX) => {
      const rect = hueEl.getBoundingClientRect();
      if (!rect.width) return;
      const pct = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      cpState.h = pct * 360;
      updateView(true);
    };

    svEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      cpState.dragging = true;
      try { svEl.setPointerCapture(e.pointerId); } catch (_) {}
      applySvPoint(e.clientX, e.clientY);
    });
    svEl.addEventListener('pointermove', (e) => {
      if (!cpState.dragging) return;
      applySvPoint(e.clientX, e.clientY);
    });
    const endSvDrag = (e) => {
      cpState.dragging = false;
      try { svEl.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    svEl.addEventListener('pointerup', endSvDrag);
    svEl.addEventListener('pointercancel', endSvDrag);

    let hueDragging = false;
    hueEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      hueDragging = true;
      cpState.dragging = true;
      try { hueEl.setPointerCapture(e.pointerId); } catch (_) {}
      applyHuePoint(e.clientX);
    });
    hueEl.addEventListener('pointermove', (e) => {
      if (!hueDragging) return;
      applyHuePoint(e.clientX);
    });
    const endHueDrag = (e) => {
      hueDragging = false;
      cpState.dragging = false;
      try { hueEl.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    hueEl.addEventListener('pointerup', endHueDrag);
    hueEl.addEventListener('pointercancel', endHueDrag);

    shadesEl.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-shade]');
      if (!btn) return;
      const rgb = hexToRgb(btn.dataset.shade);
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      cpState.s = hsv.s;
      cpState.v = hsv.v;
      updateView(true);
    });

    hexInput.addEventListener('input', () => {
      const raw = String(hexInput.value || '').trim();
      const candidate = raw.startsWith('#') ? raw : ('#' + raw);
      if (/^#[0-9a-f]{6}$/i.test(candidate)) {
        const rgb = hexToRgb(candidate);
        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        if (hsv.s > 0.01) cpState.h = hsv.h;
        cpState.s = hsv.s;
        cpState.v = hsv.v;
        updateView(true);
      }
    });
    hexInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); closeColorPicker(); }
    });

    if (eyeBtn) {
      eyeBtn.addEventListener('click', async () => {
        if (typeof window.EyeDropper !== 'function') return;
        cpState.pickingScreen = true;
        try {
          const res = await new window.EyeDropper().open();
          if (res && res.sRGBHex) {
            const norm = normHexColor(res.sRGBHex);
            const rgb = hexToRgb(norm);
            const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
            if (hsv.s > 0.01) cpState.h = hsv.h;
            cpState.s = hsv.s;
            cpState.v = hsv.v;
            updateView(true);
          }
        } catch (_) { /* user pressed Esc to cancel eyedropper */ }
        finally { setTimeout(() => { cpState.pickingScreen = false; }, 60); }
      });
    }

    const onCloseClick = () => closeColorPicker();
    closeBtn.addEventListener('click', onCloseClick);
    doneBtn.addEventListener('click', onCloseClick);

    document.addEventListener('pointerdown', (e) => {
      if (pop.hidden || cpState.dragging || cpState.pickingScreen) return;
      if (pop.contains(e.target)) return;
      if (cpState.anchor && cpState.anchor.contains(e.target)) return;
      closeColorPicker();
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !pop.hidden && !cpState.pickingScreen) {
        e.stopPropagation();
        closeColorPicker();
      }
    }, true);
    cpState.pop = pop;
    return pop;
  }

  function closeColorPicker() {
    if (cpState.pop) cpState.pop.hidden = true;
    cpState.anchor = null;
    cpState.dragging = false;
  }

  function openColorPicker(anchorEl, opts) {
    const pop = ensureColorPopover();
    if (!pop) return;
    if (!pop.hidden && cpState.anchor === anchorEl) {
      closeColorPicker();
      return;
    }
    const initHex = normHexColor(opts && opts.hex);
    const rgb = hexToRgb(initHex);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    cpState.h = hsv.s > 0.01 ? hsv.h : cpState.h;
    cpState.s = hsv.s;
    cpState.v = hsv.v;
    cpState.hex = initHex;
    cpState.anchor = anchorEl || null;
    cpState.onPick = (opts && typeof opts.onPick === 'function') ? opts.onPick : null;
    pop.hidden = false;
    pop._updateView(false);

    const rect = anchorEl && typeof anchorEl.getBoundingClientRect === 'function'
      ? anchorEl.getBoundingClientRect()
      : { left: 24, right: 48, top: 80, bottom: 108 };
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
    const pw = Math.min(248, Math.max(212, vw - 24));
    pop.style.width = pw + 'px';
    const ph = pop.offsetHeight || 296;
    const left = Math.max(12, Math.min(vw - pw - 12, rect.left - pw / 2 + (rect.width || 24) / 2));
    const spaceBelow = vh - rect.bottom - 12;
    const top = spaceBelow >= ph || rect.top < ph + 16
      ? Math.min(vh - ph - 12, rect.bottom + 8)
      : Math.max(12, rect.top - ph - 8);
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
  }

  function _openFromBtn(btn) {
    if (!btn || typeof btn.closest !== 'function') return;
    const grid = btn.closest('.habit-swatch-grid');
    const fnName = grid && grid.dataset ? grid.dataset.pickFn : '';
    const fn = fnName && typeof window !== 'undefined' && typeof window[fnName] === 'function' ? window[fnName] : null;
    openColorPicker(btn, { hex: btn.dataset.habitHex || '#4285F4', onPick: fn });
  }

  /* Extra controls for the edit bar: reminder time, move up/down, pause. Pages provide moveHabit() and archiveHabit(). */
  function editExtrasHtml(habit, o) {
    const id = escHtml(habit.id);
    const remind = TIME.test(String(habit.remindAt || '')) ? habit.remindAt : '';
    return `<label class="habit-edit-remind" title="Needs notifications turned on in Settings"><span>Remind at</span><input type="time" id="habit-edit-remind" class="${o.input}" value="${remind}" aria-label="Reminder time, leave empty for none"></label>`
      + `<span class="habit-edit-order"><button type="button" class="${o.btn}" onclick="moveHabit('${id}',-1)" aria-label="Move habit up">\u2191 Up</button><button type="button" class="${o.btn}" onclick="moveHabit('${id}',1)" aria-label="Move habit down">\u2193 Down</button></span>`
      + `<button type="button" class="${o.btn}" onclick="archiveHabit('${id}')" title="Hide it from your day without losing its history">Pause</button>`;
  }

  const api = {
    stats, labels, rowSummaryHtml, summary, overallSummary, summaryHtml, renderSummary,
    goalOf, GOAL_OPTIONS, dayNum, isActive, move, heatmapHtml, insights, detailHtml, editExtrasHtml,
    TIME, PALETTE, colorName, normHexColor, hexToRgb, rgbToHex, rgbToHsv, hsvToRgb,
    detailBtnContent, colorSwatchesHtml, colorPreviewHtml, syncPaletteUi,
    openColorPicker, closeColorPicker, _openFromBtn
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NexHabits = api;
  /* Pages draw habits on first load before this deferred script runs; redraw once so the stats appear. */
  if (typeof window !== 'undefined') window.addEventListener('load', () => { try { if (typeof window.renderHabits === 'function') window.renderHabits(); } catch (_) { /* page not ready yet */ } });
})(typeof window !== 'undefined' ? window : globalThis);
