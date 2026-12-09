import { PRIORITIES, STATUS_OPTIONS } from '../data/defaultGpsData';
import { ActivityStatus, GpsActivity } from '../types/gps';
import { calcMemberCompliance, getAllMembers, splitOwners } from './compliance';

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  return `"${str.replace(/"/g, '""')}"`;
}

function downloadCsv(filename: string, rows: unknown[][]): void {
  const bom = '\uFEFF';
  const csv = rows
    .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');
  const blob = new Blob([bom + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportGPSReport(activities: GpsActivity[]): void {
  const header = [
    'No',
    'Priority',
    'Strategy',
    'Activities',
    'Person Responsible',
    'Frequency',
    'Date of Completion',
    'Measure / Target (KPI)',
    'Report / Evidence',
    'Evidence Submitted',
    'Evidence Reference',
    'Status',
    'Q3 Progress (Oct-Dec)',
    'Q4 Progress (Jan-Mar)',
  ];

  const rows = [
    header,
    ...activities.map((a) => [
      a.ref,
      PRIORITIES[a.p].fullTitle,
      a.strategy,
      a.activity,
      a.owner,
      a.freq,
      a.due,
      a.kpi,
      a.evidence,
      a.verified ? 'Yes' : 'No',
      a.evidenceRef || '',
      a.status,
      `${a.q3}%`,
      `${a.q4}%`,
    ]),
  ];

  downloadCsv('Finance_Department_1414_GPS_2026-27_Report.csv', rows);
}

export function exportMemberWorkplanReport(activities: GpsActivity[]): void {
  const header = [
    'Member',
    'Ref',
    'Priority',
    'Strategy',
    'Activity',
    'Frequency',
    'Date of Completion',
    'Measure / Target (KPI)',
    'Report / Evidence',
    'Evidence Submitted',
    'Evidence Reference',
    'Status (from GPS)',
    'Q3 %',
    'Q4 %',
  ];

  const rows: unknown[][] = [header];
  getAllMembers(activities).forEach((member) => {
    activities
      .filter((a) => splitOwners(a.owner).includes(member))
      .forEach((a) => {
        rows.push([
          member,
          a.ref,
          PRIORITIES[a.p].fullTitle,
          a.strategy,
          a.activity,
          a.freq,
          a.due,
          a.kpi,
          a.evidence,
          a.verified ? 'Yes' : 'No',
          a.evidenceRef || '',
          a.status,
          `${a.q3}%`,
          `${a.q4}%`,
        ]);
      });
  });

  downloadCsv('Finance_Member_Workplan_2026-27.csv', rows);
}

export function exportSingleMemberCSV(
  activities: GpsActivity[],
  member: string
): void {
  const header = [
    'Member',
    'Ref',
    'Priority',
    'Strategy',
    'Activity',
    'Frequency',
    'Date of Completion',
    'KPI',
    'Report / Evidence',
    'Evidence Submitted',
    'Evidence Reference',
    'Status',
    'Q3 %',
    'Q4 %',
  ];

  const rows: unknown[][] = [header];
  activities
    .filter((a) => splitOwners(a.owner).includes(member))
    .forEach((a) => {
      rows.push([
        member,
        a.ref,
        PRIORITIES[a.p].fullTitle,
        a.strategy,
        a.activity,
        a.freq,
        a.due,
        a.kpi,
        a.evidence,
        a.verified ? 'Yes' : 'No',
        a.evidenceRef || '',
        a.status,
        `${a.q3}%`,
        `${a.q4}%`,
      ]);
    });

  downloadCsv(
    `Workplan_${member.replace(/\s+/g, '_')}_2026-27.csv`,
    rows
  );
}

export function exportComplianceSummaryReport(
  activities: GpsActivity[],
  managerNotes: Record<string, string>
): void {
  const header = [
    'Member',
    'Total Activities',
    'Daily',
    'Weekly',
    'Monthly',
    'One-off / LRA',
    'Completed',
    'Avg Q3-Q4 Progress %',
    'Evidence Submission %',
    'Compliance Score %',
    'Strategy Rating Grade',
    'Rating Status',
    'Manager Review Notes',
  ];

  const rows = [
    header,
    ...getAllMembers(activities).map((member) => {
      const c = calcMemberCompliance(activities, member);
      return [
        c.member,
        c.total,
        c.daily,
        c.weekly,
        c.monthly,
        c.oneoff,
        c.completed,
        `${c.avgProg}%`,
        `${c.evRate}%`,
        `${c.score}%`,
        c.grade,
        c.label,
        managerNotes[member] || '',
      ];
    }),
  ];

  downloadCsv(
    'Finance_Strategy_Compliance_Rating_Summary_2026-27.csv',
    rows
  );
}

export function parseCsvRows(csvText: string): string[][] {
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const ch = cleanText[i];
    const next = cleanText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(current.trim());
        current = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(current.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        current = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(current.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }

  row.push(current.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  return rows;
}

function clampPct(raw: string, fallback: number): number {
  const parsed = parseInt(raw.replace('%', '').trim(), 10);
  if (Number.isNaN(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
}

function normalizeStatus(raw: string, fallback: ActivityStatus): ActivityStatus {
  const found = STATUS_OPTIONS.find(
    (s) => s.toLowerCase() === raw.trim().toLowerCase()
  );
  return found ?? fallback;
}

export interface CsvImportResult {
  updatedActivities: GpsActivity[];
  updatedCount: number;
  skippedCount: number;
}

export function importGPSCSVText(
  csvText: string,
  currentActivities: GpsActivity[]
): CsvImportResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { updatedActivities: currentActivities, updatedCount: 0, skippedCount: 0 };
  }

  const header = rows[0].map((h) => h.toLowerCase());
  const hasEvidenceRefCol = header.some((h) => h.includes('reference'));

  const nextActivities = currentActivities.map((a) => ({ ...a }));
  let updatedCount = 0;
  let skippedCount = 0;

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    if (cols.length < 12) {
      skippedCount++;
      continue;
    }

    const ref = cols[0];
    const target = nextActivities.find((a) => a.ref === ref);
    if (!target) {
      skippedCount++;
      continue;
    }

    if (hasEvidenceRefCol && cols.length >= 14) {
      target.verified = cols[9].toLowerCase() === 'yes';
      target.evidenceRef = cols[10] ?? target.evidenceRef;
      target.status = normalizeStatus(cols[11], target.status);
      target.q3 = clampPct(cols[12], target.q3);
      target.q4 = clampPct(cols[13], target.q4);
    } else if (cols.length >= 13) {
      target.verified = cols[9].toLowerCase() === 'yes';
      target.status = normalizeStatus(cols[10], target.status);
      target.q3 = clampPct(cols[11], target.q3);
      target.q4 = clampPct(cols[12], target.q4);
    } else {
      skippedCount++;
      continue;
    }

    updatedCount++;
  }

  return { updatedActivities: nextActivities, updatedCount, skippedCount };
}
