function toMs(value) {
  if (!value) return null;
  const date = value?.toDate ? value.toDate() : new Date(value);
  const ms = date.getTime();
  return Number.isNaN(ms) ? null : ms;
}

function inferMainBranchId(sales, arqueos, explicitMainBranchId) {
  if (explicitMainBranchId) return explicitMainBranchId;
  const ids = new Set();
  for (const arqueo of arqueos || []) {
    const id = arqueo?.branch_id || arqueo?.branchId;
    if (id) ids.add(id);
  }
  for (const sale of sales || []) {
    const id = sale?.branch_id || sale?.branchId;
    if (id) ids.add(id);
  }
  return ids.size === 1 ? [...ids][0] : null;
}

function resolveBranchKey(branchId, mainBranchId) {
  return branchId || mainBranchId || '__default__';
}

export function buildSaleNumberMap(sales = [], arqueos = [], { mainBranchId = null } = {}) {
  const effectiveMainBranchId = inferMainBranchId(sales, arqueos, mainBranchId);

  const closedTimesByBranch = new Map();
  for (const arqueo of arqueos || []) {
    const closedMs = toMs(arqueo?.closed_at || arqueo?.closedAt);
    if (closedMs === null) continue;
    const branchKey = resolveBranchKey(arqueo?.branch_id || arqueo?.branchId, effectiveMainBranchId);
    if (!closedTimesByBranch.has(branchKey)) closedTimesByBranch.set(branchKey, []);
    closedTimesByBranch.get(branchKey).push(closedMs);
  }
  for (const times of closedTimesByBranch.values()) {
    times.sort((a, b) => a - b);
  }

  const salesByBranch = new Map();
  for (const sale of sales || []) {
    if (!sale?.id) continue;
    const branchKey = resolveBranchKey(sale.branch_id || sale.branchId, effectiveMainBranchId);
    if (!salesByBranch.has(branchKey)) salesByBranch.set(branchKey, []);
    salesByBranch.get(branchKey).push(sale);
  }

  const map = {};
  for (const [branchKey, branchSales] of salesByBranch.entries()) {
    const ordered = branchSales.slice().sort((a, b) => {
      const diff = (toMs(a.created_at || a.createdAt) ?? 0) - (toMs(b.created_at || b.createdAt) ?? 0);
      if (diff !== 0) return diff;
      return String(a.id).localeCompare(String(b.id));
    });
    const closedTimes = closedTimesByBranch.get(branchKey) || [];
    let arqueoIdx = 0;
    let counter = 0;

    for (const sale of ordered) {
      const saleMs = toMs(sale.created_at || sale.createdAt) ?? 0;
      let crossedClosing = false;
      while (arqueoIdx < closedTimes.length && saleMs > closedTimes[arqueoIdx]) {
        arqueoIdx += 1;
        crossedClosing = true;
      }
      if (crossedClosing) {
        counter = 0;
      }
      counter += 1;
      map[sale.id] = counter;
    }
  }

  return map;
}

export function getLatestCashCloseMsForBranch(arqueos = [], branchId = null, mainBranchId = null) {
  const effectiveMainBranchId = inferMainBranchId([], arqueos, mainBranchId);
  const targetKey = resolveBranchKey(branchId, effectiveMainBranchId);
  let latest = null;
  for (const arqueo of arqueos || []) {
    const branchKey = resolveBranchKey(arqueo?.branch_id || arqueo?.branchId, effectiveMainBranchId);
    if (branchKey !== targetKey) continue;
    const closedMs = toMs(arqueo?.closed_at || arqueo?.closedAt);
    if (closedMs !== null && (latest === null || closedMs > latest)) {
      latest = closedMs;
    }
  }
  return latest;
}
