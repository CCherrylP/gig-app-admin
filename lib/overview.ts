import { fetchWithAuth } from "./api";
import type { DateRange } from "./reports";

// GET /admin/reports/overview — how the business is doing over a range.
//
// Shapes copied from gig-app-api's contract/reports.ts (OverviewReport). The
// repos share no package; keep them in step.
//
// NOT A MONEY REPORT. Counts and sums of what already happened — seats,
// bookings, minutes, sign-ups. Nothing here is an amount anybody transfers;
// that is payroll's job.

export interface OverviewDay {
  /** 'YYYY-MM-DD'. */
  date: string;
  seats: number;
  filled: number;
  workedMinutes: number;
  earnedCents: number;
}

export interface OverviewWorker {
  candidateId: string;
  name: string | null;
  shifts: number;
  workedMinutes: number;
  earnedCents: number;
}

export interface OverviewCompany {
  companyId: string;
  name: string;
  shifts: number;
  workedMinutes: number;
  earnedCents: number;
}

export interface OverviewReport {
  from: string;
  to: string;
  shifts: { seats: number; filled: number; fillRate: number | null };
  work: { shiftsWorked: number; workers: number; workedMinutes: number; earnedCents: number };
  /** Applications on shifts in the range, keyed by status. */
  applications: Record<string, number>;
  attendance: { noShows: number; lateCancels: number; cancels: number; released: number };
  signups: { candidates: number; employers: number; companies: number };
  days: OverviewDay[];
  topWorkers: OverviewWorker[];
  topCompanies: OverviewCompany[];
}

export function getOverview(range: DateRange) {
  const query = new URLSearchParams({ from: range.from, to: range.to });
  return fetchWithAuth<OverviewReport>(`/admin/reports/overview?${query}`);
}
