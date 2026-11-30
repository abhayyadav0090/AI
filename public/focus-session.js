/* NexOS 5.1.0 — shared, deterministic Focus session accounting helpers. */
(function (root) {
  'use strict';

  function formatMinutes(value) {
    const minutes = Number(value);
    if (!Number.isFinite(minutes)) return '0';
    return String(Number(minutes.toFixed(2)));
  }

  function localDateKey(timestamp) {
    const d = new Date(timestamp);
    if (!Number.isFinite(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function splitIntervalByLocalDay(startAt, endAt) {
    let cursor = Number(startAt);
    const end = Number(endAt);
    const totals = new Map();
    if (!Number.isFinite(cursor) || !Number.isFinite(end) || end <= cursor) return totals;
    // A running interval is split at each local midnight. Date arithmetic is
    // intentionally local (not UTC) so dashboard day keys match today().
    while (cursor < end) {
      const d = new Date(cursor);
      const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
      const boundary = Math.min(end, next > cursor ? next : end);
      const key = localDateKey(cursor);
      totals.set(key, (totals.get(key) || 0) + (boundary - cursor));
      cursor = boundary;
    }
    return totals;
  }

  function dailyEntries(session, now = Date.now()) {
    const totals = new Map();
    if (!session || !Array.isArray(session.segments)) return [];
    session.segments.forEach((segment) => {
      if (!segment) return;
      splitIntervalByLocalDay(segment.startAt, segment.endAt).forEach((ms, key) => totals.set(key, (totals.get(key) || 0) + ms));
    });
    if (session.running && Number(session.activeSince) > 0) {
      splitIntervalByLocalDay(session.activeSince, now).forEach((ms, key) => totals.set(key, (totals.get(key) || 0) + ms));
    }
    return [...totals.entries()].filter(([, ms]) => ms > 0).map(([date, ms]) => ({
      date,
      minutes: Math.round((ms / 60000) * 100) / 100,
      ...(session.taskId ? { taskId: String(session.taskId).slice(0, 80) } : {}),
      sessionId: String(session.id),
      updatedAt: now,
      completed: !!session.completed
    })).sort((a, b) => a.date.localeCompare(b.date));
  }

  function elapsedMs(session, now = Date.now()) {
    if (!session) return 0;
    const closed = (Array.isArray(session.segments) ? session.segments : []).reduce((sum, s) => {
      const start = Number(s && s.startAt), end = Number(s && s.endAt);
      return sum + (Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : 0);
    }, 0);
    const active = session.running && Number(session.activeSince) > 0 ? Math.max(0, now - Number(session.activeSince)) : 0;
    return Math.max(0, closed + active);
  }

  function completedSessionCount(rows) {
    const items = Array.isArray(rows) ? rows : [];
    return new Set(items.filter(x => x && (!x.sessionId || x.completed === true)).map(x =>
      x.sessionId ? String(x.sessionId) : `legacy_${x.date}_${x.minutes}_${x.taskId || ''}`
    )).size;
  }

  function upsertEntries(existing, replacements) {
    const incoming = Array.isArray(replacements) ? replacements : [];
    const ids = new Set(incoming.map(x => `${x.sessionId}|${x.date}`));
    const kept = (Array.isArray(existing) ? existing : []).filter(x => !x || !x.sessionId || !ids.has(`${x.sessionId}|${x.date}`));
    return [...kept, ...incoming].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.sessionId || '').localeCompare(String(b.sessionId || '')));
  }

  function mergeLogs(remote, local, base) {
    const legacyKey = l => `${l.date}|${l.minutes}|${l.taskId || ''}`;
    const remoteRows = Array.isArray(remote) ? remote : [];
    const localRows = Array.isArray(local) ? local : [];
    const baseRows = Array.isArray(base) ? base : [];
    const sessionMap = new Map();
    const legacyRemote = remoteRows.filter(x => x && !x.sessionId);
    const mergeSessionRow = (x) => {
      const key = `${x.sessionId}|${x.date}`;
      const old = sessionMap.get(key);
      if (!old) { sessionMap.set(key, x); return; }
      const preferred = Number(x.minutes) > Number(old.minutes) ? x
        : Number(x.minutes) < Number(old.minutes) ? old
          : Number(x.updatedAt) >= Number(old.updatedAt) ? x : old;
      sessionMap.set(key, { ...preferred,
        minutes: Math.max(Number(old.minutes) || 0, Number(x.minutes) || 0),
        updatedAt: Math.max(Number(old.updatedAt) || 0, Number(x.updatedAt) || 0),
        completed: !!(old.completed || x.completed)
      });
    };
    remoteRows.filter(x => x && x.sessionId).forEach(mergeSessionRow);
    localRows.filter(x => x && x.sessionId).forEach(mergeSessionRow);
    const baseCounts = new Map();
    baseRows.filter(x => x && !x.sessionId).forEach(x => baseCounts.set(legacyKey(x), (baseCounts.get(legacyKey(x)) || 0) + 1));
    const seen = new Map(), legacyAdded = [];
    localRows.filter(x => x && !x.sessionId).forEach(x => {
      const key = legacyKey(x), count = (seen.get(key) || 0) + 1;
      seen.set(key, count);
      if (count > (baseCounts.get(key) || 0)) legacyAdded.push(x);
    });
    return [...legacyRemote, ...legacyAdded, ...sessionMap.values()];
  }

  root.NexFocusSession = Object.freeze({ formatMinutes, localDateKey, splitIntervalByLocalDay, dailyEntries, elapsedMs, completedSessionCount, upsertEntries, mergeLogs });
})(typeof window !== 'undefined' ? window : globalThis);
