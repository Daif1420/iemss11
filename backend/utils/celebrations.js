const db = require('../database/init');
const { getSystemConfig } = require('./systemSettings');

const CELEBRATION_SETTINGS_KEY = 'celebration_honors';
const CELEBRATION_ACK_KEY_PREFIX = 'celebration_ack_';
const DEFAULT_CELEBRATION_MESSAGE =
  'نشكركم على تميزكم والتزامكم وجهودكم الملموسة، ونتمنى لكم دوام التألق والنجاح.';

function payrollCycleForDate(dateStr, startDay = 21, endDay = 20, monthDaysCount = 'auto') {
  const sDay = Math.min(28, Math.max(1, Math.round(Number(startDay) || 21)));
  const eDay = Math.min(31, Math.max(1, Math.round(Number(endDay) || 20)));
  const d = new Date(`${dateStr}T00:00:00Z`);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();

  if (sDay === 1 && eDay >= 28) {
    const start = new Date(Date.UTC(y, m, 1));
    const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    const cap = monthDaysCount === '30' ? Math.min(30, lastDay) : lastDay;
    const end = new Date(Date.UTC(y, m, Math.min(eDay, cap)));
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  }

  const start = new Date(
    Date.UTC(day >= sDay ? y : m === 0 ? y - 1 : y, day >= sDay ? m : m === 0 ? 11 : m - 1, sDay)
  );
  const nextMonthLast = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 2, 0)
  ).getUTCDate();
  const capNext = monthDaysCount === '30' ? Math.min(30, nextMonthLast) : nextMonthLast;
  const end = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, Math.min(eDay, capNext))
  );
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function parseValueJson(row) {
  let val = row?.value_json;
  if (typeof val === 'string') {
    try {
      val = JSON.parse(val);
    } catch {
      val = null;
    }
  }
  return val && typeof val === 'object' ? val : {};
}

function normalizeEntry(raw) {
  const employeeId = Number(raw?.employeeId ?? raw?.employee_id);
  if (!Number.isInteger(employeeId) || employeeId <= 0) return null;

  let customRank = null;
  if (raw?.customRank !== null && raw?.customRank !== undefined && String(raw.customRank).trim() !== '') {
    const parsedRank = Number(raw.customRank);
    if (Number.isInteger(parsedRank) && parsedRank >= 1 && parsedRank <= 99) {
      customRank = parsedRank;
    }
  }

  const stageLabel = String(raw?.stageLabel ?? '').trim().slice(0, 120);
  const message = String(raw?.message ?? '').trim().slice(0, 500);
  const updatedAt = raw?.updatedAt ? String(raw.updatedAt).slice(0, 40) : new Date().toISOString();

  return {
    employeeId,
    customRank,
    stageLabel,
    message,
    updatedAt,
  };
}

function normalizeCelebrationConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const enabled = src.enabled !== false;
  const enableForTop5 = src.enableForTop5 !== false;
  const defaultMessage =
    String(src.defaultMessage ?? '').trim().slice(0, 500) || DEFAULT_CELEBRATION_MESSAGE;

  const seen = new Set();
  const entries = [];
  if (Array.isArray(src.entries)) {
    for (const item of src.entries.slice(0, 200)) {
      const clean = normalizeEntry(item);
      if (!clean || seen.has(clean.employeeId)) continue;
      seen.add(clean.employeeId);
      entries.push(clean);
    }
  }

  return {
    enabled,
    enableForTop5,
    defaultMessage,
    entries,
  };
}

async function getCelebrationConfig() {
  const row = await db
    .prepare('SELECT value_json FROM system_settings WHERE key = ?')
    .get(CELEBRATION_SETTINGS_KEY);
  return normalizeCelebrationConfig(parseValueJson(row));
}

async function saveCelebrationConfig(input, actorId) {
  const clean = normalizeCelebrationConfig(input);
  await db
    .prepare(
      `INSERT INTO system_settings (key, value_json, updated_by)
       VALUES (?, ?::jsonb, ?)
       ON CONFLICT (key) DO UPDATE SET
         value_json = EXCLUDED.value_json,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP`
    )
    .run(CELEBRATION_SETTINGS_KEY, JSON.stringify(clean), actorId ? Number(actorId) : null);
  return clean;
}

async function getEmployeeCelebrationAck(employeeId) {
  const empId = Number(employeeId);
  if (!Number.isInteger(empId) || empId <= 0) return null;
  const row = await db
    .prepare('SELECT value_json FROM system_settings WHERE key = ?')
    .get(`${CELEBRATION_ACK_KEY_PREFIX}${empId}`);
  const parsed = parseValueJson(row);
  if (typeof parsed.celebrationKey === 'string' && parsed.celebrationKey.trim()) {
    return {
      celebrationKey: parsed.celebrationKey.trim(),
      acknowledgedAt: parsed.acknowledgedAt || null,
    };
  }
  return null;
}

async function acknowledgeEmployeeCelebration(employeeId, celebrationKey) {
  const empId = Number(employeeId);
  const cleanKey = String(celebrationKey ?? '').trim().slice(0, 200);
  if (!Number.isInteger(empId) || empId <= 0 || !cleanKey) {
    return false;
  }
  const payload = {
    celebrationKey: cleanKey,
    acknowledgedAt: new Date().toISOString(),
  };
  await db
    .prepare(
      `INSERT INTO system_settings (key, value_json, updated_by)
       VALUES (?, ?::jsonb, ?)
       ON CONFLICT (key) DO UPDATE SET
         value_json = EXCLUDED.value_json,
         updated_by = EXCLUDED.updated_by,
         updated_at = CURRENT_TIMESTAMP`
    )
    .run(`${CELEBRATION_ACK_KEY_PREFIX}${empId}`, JSON.stringify(payload), empId);
  return true;
}

async function computeEmployeeCelebration(
  employeeId,
  { computeTop5ByStage, previewMode = false } = {}
) {
  const empId = Number(employeeId);
  if (!Number.isInteger(empId) || empId <= 0) {
    return { eligible: false };
  }

  const emp = await db
    .prepare(
      'SELECT id, name, role, company, shift, department, status FROM employees WHERE id = ?'
    )
    .get(empId);
  if (!emp) {
    return { eligible: false };
  }
  if (!previewMode && (emp.role !== 'employee' || (emp.status || 'active') !== 'active')) {
    return { eligible: false };
  }

  const [honorsCfg, sysCfg] = await Promise.all([getCelebrationConfig(), getSystemConfig()]);
  if (!previewMode && !honorsCfg.enabled) {
    return { eligible: false };
  }

  // Match the exact latest payroll cycle shown on HomePage
  let from = null;
  let to = null;
  let canonicalCycleKey = 'no-cycle';
  const dateRows = await db
    .prepare('SELECT DISTINCT entry_date FROM stage_daily WHERE entry_date IS NOT NULL ORDER BY entry_date')
    .all();
  if (dateRows.length > 0) {
    const first = String(dateRows[0].entry_date).slice(0, 10);
    const last = String(dateRows[dateRows.length - 1].entry_date).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(last)) {
      const cycle = payrollCycleForDate(
        last,
        sysCfg.payroll?.cycleStartDay,
        sysCfg.payroll?.cycleEndDay,
        sysCfg.reportsAndSheets?.monthDaysCount
      );
      canonicalCycleKey = `${cycle.start}_${cycle.end}`;
      from = cycle.start < first ? first : cycle.start;
      to = cycle.end > last ? last : cycle.end;
    }
  }

  let top5Ranks = [];
  const allowTop5 =
    typeof computeTop5ByStage === 'function' &&
    honorsCfg.enableForTop5 &&
    sysCfg.displayAndFeatures?.showTop5ToEmployees !== false;

  if (allowTop5) {
    const { top5ByStage } = await computeTop5ByStage(from, to, null, []);
    for (const [stage, rows] of Object.entries(top5ByStage || {})) {
      const hit = rows.find((r) => Number(r.id) === empId);
      if (hit) {
        top5Ranks.push({
          stage,
          rank: Number(hit.rank),
          achieved: Number(hit.achieved || 0),
        });
      }
    }
    top5Ranks.sort((a, b) => a.rank - b.rank || a.stage.localeCompare(b.stage, 'ar'));
  }

  const customEntry = honorsCfg.entries.find((e) => Number(e.employeeId) === empId) || null;
  const isTop5 = top5Ranks.length > 0;
  const isAdminSelected = Boolean(customEntry);
  const eligible = previewMode ? true : isTop5 || isAdminSelected;

  if (!eligible) {
    return { eligible: false };
  }

  const keyParts = [];
  if (isTop5) keyParts.push(`top5:${canonicalCycleKey}`);
  if (customEntry) keyParts.push(`custom:${customEntry.updatedAt}`);
  const celebrationKey = keyParts.join('|') || (previewMode ? `preview:${empId}` : '');

  if (!previewMode && celebrationKey) {
    const ack = await getEmployeeCelebrationAck(empId);
    if (ack && ack.celebrationKey === celebrationKey) {
      return { eligible: false };
    }
  }

  const candidateRanks = [];
  if (top5Ranks.length) candidateRanks.push(top5Ranks[0].rank);
  if (customEntry?.customRank) candidateRanks.push(customEntry.customRank);
  const primaryRank = candidateRanks.length ? Math.min(...candidateRanks) : null;

  return {
    eligible: true,
    celebrationKey,
    isTop5,
    isAdminSelected,
    primaryRank,
    top5Ranks,
    customHonor: customEntry
      ? {
          customRank: customEntry.customRank,
          stageLabel: customEntry.stageLabel || 'تكريم التميز الخاص',
          message: customEntry.message || '',
        }
      : null,
    defaultThankYou: honorsCfg.defaultMessage || DEFAULT_CELEBRATION_MESSAGE,
    cycleRange: { from, to },
    employee: {
      id: emp.id,
      name: emp.name,
      company: emp.company,
      shift: emp.shift,
      department: emp.department,
    },
  };
}

module.exports = {
  CELEBRATION_SETTINGS_KEY,
  DEFAULT_CELEBRATION_MESSAGE,
  getCelebrationConfig,
  saveCelebrationConfig,
  computeEmployeeCelebration,
  normalizeCelebrationConfig,
  getEmployeeCelebrationAck,
  acknowledgeEmployeeCelebration,
};
