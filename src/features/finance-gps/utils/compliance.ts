import { PRIORITIES, STATUS_OPTIONS } from '../data/defaultGpsData';
import {
  ActivityStatus,
  GpsActivity,
  MemberCompliance,
  PriorityCode,
  RatingGrade,
} from '../types/gps';

export function splitOwners(ownerField: string): string[] {
  return ownerField
    .split('/')
    .map((x) => x.trim())
    .filter(Boolean);
}

export function getAllMembers(activities: GpsActivity[]): string[] {
  const set = new Set<string>();
  activities.forEach((a) => {
    splitOwners(a.owner).forEach((m) => set.add(m));
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function statusPoints(status: ActivityStatus): number {
  switch (status) {
    case 'Completed':
      return 100;
    case 'On track':
      return 80;
    case 'At risk':
      return 45;
    case 'Delayed':
      return 20;
    case 'Not started':
    default:
      return 0;
  }
}

export function getGradeInfo(score: number): {
  grade: RatingGrade;
  label: string;
} {
  if (score >= 90) {
    return { grade: 'A+', label: 'Exemplary Compliance' };
  }
  if (score >= 75) {
    return { grade: 'A', label: 'Compliant / On Track' };
  }
  if (score >= 60) {
    return { grade: 'B', label: 'Needs Monitoring' };
  }
  return { grade: 'C', label: 'Action Required' };
}

export function calcMemberCompliance(
  activities: GpsActivity[],
  member: string
): MemberCompliance {
  const mine = activities.filter((a) => splitOwners(a.owner).includes(member));
  const total = mine.length;

  if (total === 0) {
    return {
      member,
      total: 0,
      daily: 0,
      weekly: 0,
      monthly: 0,
      oneoff: 0,
      completed: 0,
      onTrack: 0,
      atRisk: 0,
      delayed: 0,
      notStarted: 0,
      avgStatusPoints: 0,
      avgProg: 0,
      evRate: 0,
      score: 0,
      grade: 'C',
      label: 'Action Required',
      rows: [],
    };
  }

  let daily = 0;
  let weekly = 0;
  let monthly = 0;
  let oneoff = 0;
  let completed = 0;
  let onTrack = 0;
  let atRisk = 0;
  let delayed = 0;
  let notStarted = 0;
  let sumStatus = 0;
  let sumProg = 0;
  let verifiedCnt = 0;

  mine.forEach((a) => {
    if (a.freq === 'Daily') daily++;
    else if (a.freq === 'Weekly') weekly++;
    else if (a.freq === 'Monthly') monthly++;
    else oneoff++;

    if (a.status === 'Completed') completed++;
    else if (a.status === 'On track') onTrack++;
    else if (a.status === 'At risk') atRisk++;
    else if (a.status === 'Delayed') delayed++;
    else notStarted++;

    sumStatus += statusPoints(a.status);
    sumProg += (Number(a.q3 || 0) + Number(a.q4 || 0)) / 2;
    if (a.verified) verifiedCnt++;
  });

  const avgStatusPoints = Math.round(sumStatus / total);
  const avgProg = Math.round(sumProg / total);
  const evRate = Math.round((verifiedCnt / total) * 100);
  const score = Math.round(
    (sumStatus / total) * 0.5 + (sumProg / total) * 0.3 + evRate * 0.2
  );
  const { grade, label } = getGradeInfo(score);

  return {
    member,
    total,
    daily,
    weekly,
    monthly,
    oneoff,
    completed,
    onTrack,
    atRisk,
    delayed,
    notStarted,
    avgStatusPoints,
    avgProg,
    evRate,
    score,
    grade,
    label,
    rows: mine,
  };
}

export function calcStatusBreakdown(activities: GpsActivity[]) {
  const total = activities.length || 1;
  return STATUS_OPTIONS.map((status) => {
    const count = activities.filter((a) => a.status === status).length;
    return {
      status,
      count,
      pct: Math.round((count / total) * 100),
    };
  });
}

export function calcPriorityStats(activities: GpsActivity[]) {
  return (Object.keys(PRIORITIES) as PriorityCode[]).map((code) => {
    const rows = activities.filter((a) => a.p === code);
    const total = rows.length;
    const statusAvg = total
      ? Math.round(
          rows.reduce((sum, a) => sum + statusPoints(a.status), 0) / total
        )
      : 0;
    const q3q4Avg = total
      ? Math.round(
          rows.reduce((sum, a) => sum + (a.q3 + a.q4) / 2, 0) / total
        )
      : 0;
    const verifiedCount = rows.filter((a) => a.verified).length;
    const completedCount = rows.filter((a) => a.status === 'Completed').length;

    const strategyBreakdown = PRIORITIES[code].strategies.map((strat) => {
      const sRows = rows.filter((r) => r.strategy === strat);
      const sAvg = sRows.length
        ? Math.round(
            sRows.reduce((sum, r) => sum + statusPoints(r.status), 0) /
              sRows.length
          )
        : 0;
      return {
        strategy: strat,
        count: sRows.length,
        progress: sAvg,
      };
    });

    return {
      meta: PRIORITIES[code],
      total,
      statusAvg,
      q3q4Avg,
      verifiedCount,
      completedCount,
      strategyBreakdown,
    };
  });
}

export function calcGoalProgress(activities: GpsActivity[]) {
  const total = activities.length || 1;
  const statusAvg = Math.round(
    activities.reduce((sum, a) => sum + statusPoints(a.status), 0) / total
  );
  const avgQ3 = Math.round(
    activities.reduce((sum, a) => sum + Number(a.q3 || 0), 0) / total
  );
  const avgQ4 = Math.round(
    activities.reduce((sum, a) => sum + Number(a.q4 || 0), 0) / total
  );
  const evidenceRate = Math.round(
    (activities.filter((a) => a.verified).length / total) * 100
  );
  const members = getAllMembers(activities);
  const memberRatings = members.map((m) => calcMemberCompliance(activities, m));
  const avgDeptCompliance = Math.round(
    memberRatings.reduce((sum, r) => sum + r.score, 0) /
      (memberRatings.length || 1)
  );
  const totalMemberLinks = memberRatings.reduce((sum, r) => sum + r.total, 0);

  return {
    statusAvg,
    avgQ3,
    avgQ4,
    evidenceRate,
    avgDeptCompliance,
    totalActivities: activities.length,
    totalMembers: members.length,
    totalMemberLinks,
  };
}
