import { fetchWithAuth } from "./api";
import { coins, money } from "./format";
import { csvCell } from "./csv";

// Referral staff, referrals and commissions. Types copied from the API's
// src/contract/referral.ts. Only candidate accounts refer; rewards are coins
// (1 coin = 1 cent) that an admin cashes out.

export type ReferralKind =
  | "client"
  | "staff_candidate"
  | "candidate"
  /** An employment agency referred someone. Paid in cash. */
  | "agency_candidate"
  | "agency_client"
  /** Old: employers can no longer refer. */
  | "employer_candidate"
  | "employer_client";
export type StaffTeam = "bd" | "ta";

/** GET /admin/referrals/staff. BD/TA staff plus anyone else who has referred someone. */
export interface ReferralStaff {
  userId: string;
  name: string | null;
  email: string | null;
  /** Null for an agency or candidate referrer. */
  team: StaffTeam | null;
  /** The agency's name when the referrer works at one. */
  agency?: string | null;
  code: string;
  referrals: number;
  activeReferrals: number;
  pendingCents: number;
  paidCents: number;
}

/** PUT /admin/referrals/staff. `team: null` removes someone from staff. */
export interface SetReferralStaffBody {
  email: string;
  team: StaffTeam | null;
}

/** GET /admin/referrals */
export interface AdminReferral {
  id: string;
  kind: ReferralKind;
  referrer: { id: string; name: string | null; code: string | null; team: StaffTeam | null };
  /** The company for `client`, the candidate otherwise. */
  referred: { id: string; name: string | null; type: "company" | "candidate" };
  startedAt: string;
  endsAt: string;
  active: boolean;
  /** Set by an admin rather than a code at sign-up. */
  manual: boolean;
  shifts: number;
  earnedCents: number;
}

/** POST /admin/referrals. Replaces any existing referrer. */
export interface CreateReferralBody {
  code: string;
  /** Exactly one of these. */
  companyUen?: string;
  candidateEmail?: string;
  /** The candidate's user id, where a screen has it instead of an email. */
  candidateId?: string;
}

export interface AdminCommission {
  id: string;
  kind: ReferralKind;
  referrer: { id: string; name: string | null; team: StaffTeam | null };
  referredName: string | null;
  roleName: string;
  companyName: string;
  /** YYYY-MM-DD, the shift date. */
  shiftDate: string;
  feeCents: number;
  ratePct: number;
  amountCents: number;
  /** Coins earned. Null only on rows from an older API. */
  coins: number | null;
  createdAt: string;
  paidAt: string | null;
}

export interface CommissionReferrerLine {
  referrerId: string;
  name: string | null;
  team: StaffTeam | null;
  shifts: number;
  amountCents: number;
  pendingCents: number;
}

/** GET /admin/referrals/commissions */
export interface AdminCommissionReport {
  month: string;
  rows: AdminCommission[];
  /** One line per referrer, in cash. */
  byReferrer: CommissionReferrerLine[];
}

export type CommissionStatus = "pending" | "paid" | "all";

export const KIND_LABEL: Record<ReferralKind, string> = {
  client: "Business",
  staff_candidate: "Worker (TA)",
  candidate: "Worker",
  agency_candidate: "Worker (agency)",
  agency_client: "Business (agency)",
  employer_candidate: "Employer (old)",
  employer_client: "Employer (old)",
};

/** A reward as coins and what they cash out to, e.g. "800 coins · $8.00". Agency rewards are cash only. */
export function rewardLabel(
  row: { kind?: ReferralKind; coins: number | null; amountCents: number },
  /** Today's coin price, from GET /admin/settings, when the caller has it. */
  coinPriceCents?: number | null,
) {
  if (row.kind === "agency_candidate" || row.kind === "agency_client") return `${money(row.amountCents)} cash`;
  // AN OLDER ROW WITHOUT COINS is derived from its cash at the coin price. The
  // price is 1c a coin today, so the default reads the cents as coins — but
  // that is a fact about the setting, not about the arithmetic, and dividing
  // keeps this right if the price ever moves again. A row that carries `coins`
  // is never recomputed: it is what was actually credited.
  const price = coinPriceCents && coinPriceCents > 0 ? coinPriceCents : 1;
  const count = row.coins ?? Math.round(row.amountCents / price);
  return `${coins(count)} coin${count === 1 ? "" : "s"} · ${money(row.amountCents)}`;
}

export const TEAM_LABEL: Record<StaffTeam, string> = {
  bd: "BD",
  ta: "TA",
};

/** BD or TA for our staff, the agency name for agency employers, else Candidate. */
export function referrerLabel(person: ReferralStaff) {
  if (person.team) return TEAM_LABEL[person.team];
  return person.agency ? `${person.agency} (agency)` : "Candidate";
}

/** Only an agency or BD staff can refer a company. */
export const canReferCompany = (person: ReferralStaff) => person.team === "bd" || !!person.agency;

export function listReferralStaff() {
  return fetchWithAuth<ReferralStaff[]>("/admin/referrals/staff");
}

export function setReferralStaff(body: SetReferralStaffBody) {
  return fetchWithAuth<unknown>("/admin/referrals/staff", {
    method: "PUT",
    body: JSON.stringify(body),
  });
}

export function listReferrals() {
  return fetchWithAuth<AdminReferral[]>("/admin/referrals");
}

export function createReferral(body: CreateReferralBody) {
  return fetchWithAuth<unknown>("/admin/referrals", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function deleteReferral(id: string) {
  return fetchWithAuth<unknown>(`/admin/referrals/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function listCommissions(month: string, status: CommissionStatus) {
  const params = new URLSearchParams({ month, status });
  return fetchWithAuth<AdminCommissionReport>(
    `/admin/referrals/commissions?${params}`,
  );
}

export function markCommissionsPaid(ids: string[]) {
  return fetchWithAuth<unknown>("/admin/referrals/commissions/paid", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
}

/** Payroll summary as CSV. Amounts are plain dollars so a spreadsheet can sum them. */
export function byReferrerCsv(lines: CommissionReferrerLine[]) {
  const header = ["Referrer", "Team", "Shifts", "Total (SGD)", "Unpaid (SGD)"];
  const rows = lines.map((line) => [
    line.name ?? "",
    line.team ? TEAM_LABEL[line.team] : "Candidate",
    String(line.shifts),
    (line.amountCents / 100).toFixed(2),
    (line.pendingCents / 100).toFixed(2),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
