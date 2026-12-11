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

/** Only new listings use the new fees. Posted listings keep their rate. */
export function updateCompanyFees(id: string, fees: CompanyFees) {
  return fetchWithAuth<AdminCompany>(`/admin/companies/${id}/fees`, {
    method: "PATCH",
    body: JSON.stringify(fees),
  });
}
