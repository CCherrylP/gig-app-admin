import { fetchWithAuth } from "./api";

/** One company and its own fees. Null fee = uses the platform default. */
export interface AdminCompany {
  id: string;
  name: string;
  uen: string;
  isAgency: boolean;
  verificationStatus: string;
  coinBalance: number;
  employers: number;
  feePerHourCents: number | null;
  urgentFeePerHourCents: number | null;
  /** Other companies linked with this one. Missing on an older API. */
  linkedWith?: Array<{ id: string; name: string }>;
  /** Sections hidden from team leaders and members. Missing on an older API. */
  roleAccess?: RoleAccess;
}

export type AccessRole = "leader" | "member";
export type RoleAccess = Record<AccessRole, string[]>;

/** Every section a company can hide, in the order the settings show them. Keys match the API. */
export const ACCESS_SECTIONS: Array<{ key: string; label: string; hint: string }> = [
  { key: "postJob", label: "Post job", hint: "Post new jobs and copy old ones" },
  { key: "editJob", label: "Edit job", hint: "Change a posted job and its shifts" },
  { key: "applicants", label: "Applicants and invites", hint: "The Applicants tab, and inviting people" },
  { key: "schedule", label: "Schedule, shifts and QR", hint: "The Schedule tab and clock-in codes" },
  { key: "reviews", label: "Reviews", hint: "The Reviews tab" },
  { key: "attendance", label: "Attendance sheets", hint: "Who worked each shift, and their hours" },
  { key: "spending", label: "Spending reports", hint: "Spending by job and by month" },
  { key: "coins", label: "Coins and billing", hint: "The coin balance and activity" },
  { key: "team", label: "Team", hint: "The Team page and team changes" },
  { key: "projects", label: "Projects", hint: "Making projects and adding people to them" },
  { key: "savedRoles", label: "Saved roles", hint: "Saved roles for the job form" },
  { key: "business", label: "Business details", hint: "Main outlet, shift details and directions" },
  { key: "crews", label: "Crews", hint: "Saved groups of workers" },
  { key: "blocked", label: "Blocked list", hint: "Workers the company won't hire again" },
  { key: "referrals", label: "Company referrals", hint: "Who the team referred" },
];

/** Saves which sections leaders and members can't see. Master admins always see everything. */
export function updateCompanyAccess(id: string, access: RoleAccess) {
  return fetchWithAuth<AdminCompany>(`/admin/companies/${id}/access`, {
    method: "PATCH",
    body: JSON.stringify(access),
  });
}

export interface AdminCompaniesResponse {
  companies: AdminCompany[];
  defaults: { placementFeeCents: number; agencyFeeCents: number; urgentFeeCents: number };
}

export interface CompanyFees {
  feePerHourCents: number | null;
  urgentFeePerHourCents: number | null;
}

/** Same range the API accepts. */
export const FEE_BOUNDS = { min: 0, max: 5000 } as const;

export function listCompanies(q: string) {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : "";
  return fetchWithAuth<AdminCompaniesResponse>(`/admin/companies${query}`);
}

/** What the register says about one UEN. Address and industry can be null. */
export interface CompanyLookup {
  uen: string;
  name: string;
  address: string | null;
  industry: string | null;
}

/** One industry from the register (SSIC code and its name). */
export interface Industry {
  code: string;
  description: string;
  entities: number;
}

/** Every industry on the register, most used first. */
export function listIndustries() {
  return fetchWithAuth<{ activities: Industry[] }>("/ssic");
}

/** "FAST FOOD OUTLETS" → "Fast food outlets". Wording that isn't all capitals is kept as it is. */
export const industryLabel = (description: string) => {
  const text = description.trim();
  if (text !== text.toUpperCase()) return text;
  const lower = text.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
};

export function lookupUen(uen: string) {
  return fetchWithAuth<CompanyLookup>(`/companies/${encodeURIComponent(uen.trim().toUpperCase())}`);
}

export interface PersonInput {
  name: string;
  email: string;
  phone?: string | null;
  jobTitle?: string | null;
}

export interface NewCompanyInput {
  uen: string;
  name?: string;
  industry?: string | null;
  address?: string | null;
  isAgency?: boolean;
  eaLicenceNo?: string;
  admin: PersonInput;
}

/** Makes the company, verified, with its first admin login. */
export function createCompany(input: NewCompanyInput) {
  return fetchWithAuth<{ company: AdminCompany; emailError: string | null }>("/admin/companies", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export type CompanyRole = "admin" | "member";

export interface CompanyMember {
  userId: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  jobTitle: string | null;
  companyRole: CompanyRole;
  status: "pending" | "approved" | "rejected";
  hasLoggedIn: boolean;
  /** Names of the teams they lead. Missing on an older API. */
  leads?: string[];
}

export interface CompanyTeamGroup {
  id: string;
  name: string;
}

export function getCompanyTeam(id: string) {
  return fetchWithAuth<{
    company: { id: string; name: string; uen: string };
    members: CompanyMember[];
    teams?: CompanyTeamGroup[];
  }>(`/admin/companies/${id}/team`);
}

/** Makes them leader of an existing team, or of a new one by name. */
export type LeaderOf = { teamId: string } | { newTeam: string };

/** Adds an approved login. If they're already here but never logged in, the email is sent again. */
export function addCompanyMember(
  id: string,
  input: PersonInput & { companyRole: CompanyRole; leaderOf?: LeaderOf },
) {
  return fetchWithAuth<{ member: CompanyMember; resent: boolean; emailError: string | null }>(
    `/admin/companies/${id}/team`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

/** A set of linked companies. Their master admins can switch between them. */
export interface CompanyGroup {
  id: string;
  companies: Array<{ id: string; name: string; uen: string }>;
}

export function listCompanyGroups() {
  return fetchWithAuth<{ groups: CompanyGroup[] }>("/admin/company-groups");
}

/** Links this company with another (joins its group), or unlinks it with null. */
export function updateCompanyGroup(id: string, linkTo: string | null) {
  return fetchWithAuth<AdminCompany>(`/admin/companies/${id}/group`, {
    method: "PATCH",
    body: JSON.stringify({ linkTo }),
  });
}

/** Only new listings use the new fees. Posted listings keep their rate. */
export function updateCompanyFees(id: string, fees: CompanyFees) {
  return fetchWithAuth<AdminCompany>(`/admin/companies/${id}/fees`, {
    method: "PATCH",
    body: JSON.stringify(fees),
  });
}
