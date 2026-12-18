import { toLocalISODate } from './dateRanges';

const MAX_OPERATIONAL_SHIFT_MS = 24 * 60 * 60 * 1000;

function toDate(value) {
  if (!value) return null;
  const date = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  return date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;
}

export function getSessionEntryDate(session) {
  return toDate(session?.opened_at || session?.check_in_at);
}

export function getSessionEndDate(session, now = new Date()) {
  if (!session) return null;
  if (session.status === 'open') return toDate(now) || new Date();
  return toDate(session.closed_at || session.check_out_at) || toDate(now) || new Date();
}

export function findSessionForTimestamp({
  timestamp,
  branchId = null,
  cashSessions = [],
  mainBranchId = null,
  now = new Date(),
}) {
  const target = toDate(timestamp);
  if (!target || !Array.isArray(cashSessions) || cashSessions.length === 0) return null;
  const targetMs = target.getTime();
  const effectiveBranchId = branchId || mainBranchId;

  let bestMatch = null;
  let bestStartMs = -Infinity;

  for (const session of cashSessions) {
    if (!session) continue;
    if (effectiveBranchId && session.branch_id && session.branch_id !== effectiveBranchId) continue;
    const start = getSessionEntryDate(session);
    const end = getSessionEndDate(session, now);
    if (!start || !end) continue;
    const startMs = start.getTime();
    const endMs = end.getTime();
    if (endMs - startMs > MAX_OPERATIONAL_SHIFT_MS) continue;
    if (targetMs >= startMs && targetMs <= endMs && startMs > bestStartMs) {
      bestMatch = session;
      bestStartMs = startMs;
    }
  }
  return bestMatch;
}

export function getOperationalDateForTimestamp({
  timestamp,
  branchId = null,
  cashSessions = [],
  mainBranchId = null,
  now = new Date(),
}) {
  const target = toDate(timestamp);
  if (!target) return null;
  const session = findSessionForTimestamp({
    timestamp: target,
    branchId,
    cashSessions,
    mainBranchId,
    now,
  });
  if (session) {
    const entryDate = getSessionEntryDate(session);
    if (entryDate) return toLocalISODate(entryDate);
  }
  return toLocalISODate(target);
}

export function belongsToOperationalDay({
  timestamp,
  branchId = null,
  selectedDate,
  cashSessions = [],
  mainBranchId = null,
  now = new Date(),
}) {
  if (!selectedDate) return false;
  return getOperationalDateForTimestamp({
    timestamp,
    branchId,
    cashSessions,
    mainBranchId,
    now,
  }) === selectedDate;
}

export function getExtraSyncDatesForOperationalDay({
  selectedDate,
  cashSessions = [],
  now = new Date(),
}) {
  if (!selectedDate || !Array.isArray(cashSessions)) return [];
  const extra = new Set();
  for (const session of cashSessions) {
    const entry = getSessionEntryDate(session);
    if (!entry) continue;
    if (toLocalISODate(entry) !== selectedDate) continue;
    const end = getSessionEndDate(session, now);
    if (!end) continue;
    if (end.getTime() - entry.getTime() > MAX_OPERATIONAL_SHIFT_MS) continue;
    const endISO = toLocalISODate(end);
    if (endISO && endISO > selectedDate) {
      extra.add(endISO);
    }
  }
  return [...extra];
}
