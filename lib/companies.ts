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
