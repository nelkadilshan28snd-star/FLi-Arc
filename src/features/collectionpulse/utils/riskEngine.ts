import type {
  BranchMetric,
  RankedBranchMetric,
  RiskLevel,
} from '../types/report';
import { formatAmount, formatCount, formatPercent } from './formatters';

export interface RiskSummaryBucket {
  level: RiskLevel;
  thresholdLabel: string;
  count: number;
  dueAmt: number;
  paidAmt: number;
  notPaidAmt: number;
  underpaidBal: number;
  description: string;
}

export interface RiskCategoryDecisionPlan {
  level: RiskLevel;
  thresholdLabel: string;
  branchCount: number;
  totalDue: number;
  totalPaid: number;
  totalNotPaid: number;
  totalUnderpaid: number;
  avgColRatio: number;
  managementDecision: string;
  collectionActions: string[];
  branches: RankedBranchMetric[];
}

export interface CollectionSuggestion {
  id: string;
  priority: 'Immediate' | 'High' | 'Medium';
  title: string;
  insight: string;
  action: string;
  targetBranches?: string[];
}

/**
 * User-defined risk classification based on Collection Ratio (No OP):
 * - 80%+        -> Low Risk
 * - 70% - 79.9% -> Moderate Risk
 * - 60% - 69.9% -> High Risk
 * - < 60%       -> Critical Risk
 */
export function classifyRiskLevel(colRatioNoOP: number): RiskLevel {
  if (colRatioNoOP >= 80) return 'Low Risk';
  if (colRatioNoOP >= 70) return 'Moderate Risk';
  if (colRatioNoOP >= 60) return 'High Risk';
  return 'Critical Risk';
}

export function rankAndScoreBranches(branches: BranchMetric[]): RankedBranchMetric[] {
  if (branches.length === 0) return [];

  const totalNotPaid = branches.reduce((sum, b) => sum + Math.max(0, b.notPaidAmt), 0);

  const scored = branches.map((b) => {
    const underpaidRatio = b.dueAmt > 0 ? (b.underpaidBal / b.dueAmt) * 100 : 0;
    const arrearsSharePct =
      totalNotPaid > 0 ? (Math.max(0, b.notPaidAmt) / totalNotPaid) * 100 : 0;

    const shortfall = Math.max(0, 100 - b.colRatioNoOP);
    const riskScore = Math.round(
      Math.min(100, Math.max(0, shortfall * 1.4 + b.notPaidRatio * 0.4))
    );

    const riskLevel = classifyRiskLevel(b.colRatioNoOP);

    return {
      ...b,
      performanceRank: 0,
      riskRank: 0,
      riskScore,
      riskLevel,
      underpaidRatio,
      arrearsSharePct,
    };
  });

  // Performance Rank: #1 = highest Collection Ratio (No OP), tie-break by lowest Not Paid %
  const byPerformance = [...scored].sort((a, b) => {
    if (Math.abs(b.colRatioNoOP - a.colRatioNoOP) > 0.01) {
      return b.colRatioNoOP - a.colRatioNoOP;
    }
    if (Math.abs(a.notPaidRatio - b.notPaidRatio) > 0.01) {
      return a.notPaidRatio - b.notPaidRatio;
    }
    return b.paidAmt - a.paidAmt;
  });
  const perfRankMap = new Map<string, number>();
  byPerformance.forEach((b, idx) => perfRankMap.set(b.branch, idx + 1));

  // Risk Rank: #1 = lowest Collection Ratio / highest risk
  const byRisk = [...byPerformance].reverse();
  const riskRankMap = new Map<string, number>();
  byRisk.forEach((b, idx) => riskRankMap.set(b.branch, idx + 1));

  return scored.map((b) => ({
    ...b,
    performanceRank: perfRankMap.get(b.branch) ?? 1,
    riskRank: riskRankMap.get(b.branch) ?? 1,
  }));
}

export function buildRiskSummaryBuckets(
  ranked: RankedBranchMetric[]
): RiskSummaryBucket[] {
  const definitions: Array<{
    level: RiskLevel;
    thresholdLabel: string;
    description: string;
  }> = [
    {
      level: 'Low Risk',
      thresholdLabel: '80%+',
      description: 'Col. Ratio >= 80% · Healthy',
    },
    {
      level: 'Moderate Risk',
      thresholdLabel: '70%–79.9%',
      description: 'Col. Ratio 70%–79.9% · Monitor',
    },
    {
      level: 'High Risk',
      thresholdLabel: '60%–69.9%',
      description: 'Col. Ratio 60%–69.9% · Action Needed',
    },
    {
      level: 'Critical Risk',
      thresholdLabel: '< 60%',
      description: 'Col. Ratio < 60% · Urgent Recovery',
    },
  ];

  return definitions.map((def) => {
    const matching = ranked.filter((b) => b.riskLevel === def.level);
    return {
      level: def.level,
      thresholdLabel: def.thresholdLabel,
      count: matching.length,
      dueAmt: matching.reduce((s, b) => s + b.dueAmt, 0),
      paidAmt: matching.reduce((s, b) => s + b.paidAmt, 0),
      notPaidAmt: matching.reduce((s, b) => s + b.notPaidAmt, 0),
      underpaidBal: matching.reduce((s, b) => s + b.underpaidBal, 0),
      description: def.description,
    };
  });
}

export function buildRiskCategoryDecisionPlans(
  ranked: RankedBranchMetric[]
): RiskCategoryDecisionPlan[] {
  const tiers: Array<{
    level: RiskLevel;
    thresholdLabel: string;
  }> = [
    { level: 'Critical Risk', thresholdLabel: 'Below 60% (< 60%)' },
    { level: 'High Risk', thresholdLabel: '60% to 69.9% (60+)' },
    { level: 'Moderate Risk', thresholdLabel: '70% to 79.9% (70+)' },
    { level: 'Low Risk', thresholdLabel: '80% and Above (80+)' },
  ];

  return tiers.map((tier) => {
    const branches = ranked
      .filter((b) => b.riskLevel === tier.level)
      .sort((a, b) => a.colRatioNoOP - b.colRatioNoOP);

    const totalDue = branches.reduce((s, b) => s + b.dueAmt, 0);
    const totalPaid = branches.reduce((s, b) => s + b.paidAmt, 0);
    const totalNotPaid = branches.reduce((s, b) => s + b.notPaidAmt, 0);
    const totalUnderpaid = branches.reduce((s, b) => s + b.underpaidBal, 0);
    const totalNotPaidLoans = branches.reduce((s, b) => s + b.notPaidLoans, 0);
    const avgColRatio = totalDue > 0 ? (totalPaid / totalDue) * 100 : 0;

    let managementDecision = '';
    let collectionActions: string[] = [];

    if (tier.level === 'Critical Risk') {
      managementDecision =
        branches.length > 0
          ? `Urgent Executive Intervention: ${branches.length} branches below 60% hold ${formatAmount(
              totalNotPaid
            )} in unpaid arrears. Restrict new loan disbursements and deploy Head Office recovery taskforces.`
          : 'No branches currently fall below 60%. Maintain existing controls.';
      collectionActions = [
        'Freeze discretionary approvals and conduct daily branch recovery reviews.',
        `Deploy special recovery teams to recover ${formatAmount(totalNotPaid)} across ${formatCount(
          totalNotPaidLoans
        )} unpaid accounts.`,
        `Prioritize ${formatAmount(totalUnderpaid)} in underpaid balances for immediate 48-hour settlement.`,
      ];
    } else if (tier.level === 'High Risk') {
      managementDecision =
        branches.length > 0
          ? `Supervisory Recovery Drive: ${branches.length} branches (60%–69.9%) show ${formatAmount(
              totalNotPaid
            )} unpaid. Assign regional managers to audit field routes and enforce weekly targets.`
          : 'No branches currently in High Risk (60%–69.9%).';
      collectionActions = [
        'Mandate physical doorstep follow-ups on the top 25 overdue accounts per branch.',
        `Convert ${formatAmount(totalUnderpaid)} of partial payers via same-week follow-up visits.`,
        'Track daily field officer collection targets vs. branch demand.',
      ];
    } else if (tier.level === 'Moderate Risk') {
      managementDecision =
        branches.length > 0
          ? `Targeted Push to 80%+: ${branches.length} branches (70%–79.9%) are close to benchmark. Focused follow-up on ${formatAmount(
              totalNotPaid
            )} arrears can lift them into Low Risk.`
          : 'No branches currently in Moderate Risk (70%–79.9%).';
      collectionActions = [
        'Trigger automated SMS/call reminders 48 hours after missed due dates.',
        'Coach collectors on closing partial-payment balances before month-end.',
        'Monitor No-OP collection ratio separately from overpayments.',
      ];
    } else {
      managementDecision =
        branches.length > 0
          ? `Benchmark Leaders (80%+): ${branches.length} branches average ${formatPercent(
              avgColRatio
            )} recovery. Replicate their pre-due reminder workflow across High and Critical branches.`
          : 'No branches have reached 80%+ yet; use top Moderate branches as interim benchmarks.';
      collectionActions = [
        'Maintain 3-day pre-due customer reminder cadence and morning route discipline.',
        'Use branch managers from this tier to mentor Critical/High Risk units.',
        'Continue monitoring minimal residual arrears to prevent roll-forward.',
      ];
    }

    return {
      level: tier.level,
      thresholdLabel: tier.thresholdLabel,
      branchCount: branches.length,
      totalDue,
      totalPaid,
      totalNotPaid,
      totalUnderpaid,
      avgColRatio,
      managementDecision,
      collectionActions,
      branches,
    };
  });
}

export function generateBranchSuggestions(
  branch: RankedBranchMetric,
  companyAvgColRatio: number
): CollectionSuggestion[] {
  const suggestions: CollectionSuggestion[] = [];
  const gapVsAvg = branch.colRatioNoOP - companyAvgColRatio;

  if (branch.notPaidAmt > 0) {
    const avgLoanDue =
      branch.notPaidLoans > 0 ? branch.notPaidAmt / branch.notPaidLoans : 0;
    suggestions.push({
      id: 'branch-arrears',
      priority:
        branch.riskLevel === 'Critical Risk' || branch.riskLevel === 'High Risk'
          ? 'Immediate'
          : 'Medium',
      title: 'Direct Recovery on Unpaid Installments',
      insight: `${formatAmount(branch.notPaidAmt)} remains unpaid (${formatPercent(
        branch.notPaidRatio
      )} of due)${
        branch.notPaidLoans > 0
          ? ` across ${formatCount(branch.notPaidLoans)} loans (avg ${formatAmount(
              avgLoanDue
            )}/loan)`
          : ''
      }.`,
      action:
        branch.riskLevel === 'Critical Risk' || branch.riskLevel === 'High Risk'
          ? 'Escalate to regional supervisor, conduct daily review of top overdue loans, and assign field officers to visit every unpaid account within 72 hours.'
          : 'Send structured reminder calls 48 hours post-due and route collectors to remaining unpaid customers.',
    });
  }

  if (branch.underpaidBal > 0) {
    suggestions.push({
      id: 'branch-underpaid',
      priority: branch.underpaidRatio >= 4 ? 'High' : 'Medium',
      title: 'Close Underpaid Partial Balances',
      insight: `${formatAmount(branch.underpaidBal)} (${formatPercent(
        branch.underpaidRatio
      )} of due) is sitting in partial/underpaid accounts.`,
      action:
        'Contact partial-payment customers immediately to collect the remaining balance before the next cycle.',
    });
  }

  if (gapVsAvg < -2) {
    suggestions.push({
      id: 'branch-benchmark-gap',
      priority: 'High',
      title: 'Close Gap vs. Company Average',
      insight: `Collection Ratio (${formatPercent(
        branch.colRatioNoOP
      )}) trails the company average (${formatPercent(
        companyAvgColRatio
      )}) by ${Math.abs(gapVsAvg).toFixed(2)} percentage points.`,
      action:
        'Audit collector route coverage and shift early-morning collection visits to high-balance customer clusters.',
    });
  } else {
    suggestions.push({
      id: 'branch-maintain',
      priority: 'Medium',
      title: 'Sustain Recovery Momentum',
      insight: `Collection Ratio (${formatPercent(
        branch.colRatioNoOP
      )}) is ${gapVsAvg >= 0 ? 'ahead of' : 'near'} the company average (${formatPercent(
        companyAvgColRatio
      )}).`,
      action:
        'Maintain pre-due reminders 3 days ahead of installment dates and keep full-paid customer retention high.',
    });
  }

  return suggestions;
}
