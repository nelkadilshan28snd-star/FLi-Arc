export type PriorityCode = 'P1' | 'P2' | 'P3' | 'P4';

export type ActivityStatus =
  | 'Not started'
  | 'On track'
  | 'At risk'
  | 'Delayed'
  | 'Completed';

export type FrequencyType =
  | 'Daily'
  | 'Weekly'
  | 'Monthly'
  | 'One-off'
  | 'As per LRA schedule';

export type RatingGrade = 'A+' | 'A' | 'B' | 'C';

export type TabKey = 'dashboard' | 'master' | 'member' | 'reports';

export interface GpsActivity {
  ref: string;
  p: PriorityCode;
  strategy: string;
  activity: string;
  owner: string;
  freq: FrequencyType;
  due: string;
  kpi: string;
  evidence: string;
  verified: boolean;
  evidenceRef: string;
  status: ActivityStatus;
  q3: number;
  q4: number;
}

export interface PriorityMeta {
  code: PriorityCode;
  shortTitle: string;
  fullTitle: string;
  strategies: string[];
}

export interface MemberCompliance {
  member: string;
  total: number;
  daily: number;
  weekly: number;
  monthly: number;
  oneoff: number;
  completed: number;
  onTrack: number;
  atRisk: number;
  delayed: number;
  notStarted: number;
  avgStatusPoints: number;
  avgProg: number;
  evRate: number;
  score: number;
  grade: RatingGrade;
  label: string;
  rows: GpsActivity[];
}
