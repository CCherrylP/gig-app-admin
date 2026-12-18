import { fetchWithAuth } from "./api";

// GET /admin/reports/master — one row per worker per job in a month.
//
// Shapes copied from gig-app-api's contract/reports.ts (MasterReport). The
// repos share no package; keep them in step.
//
// The API sends what was worked and what an admin typed in. Everything else on
// the page — profit, accounts processing, margin, BD and TA shares — is worked
// out here by figuresOf, so the rates live in one place.

/** What an admin types in for one row. Every field may be empty. */
export interface MasterReportInputs {
  projectName: string | null;
  employeeName: string | null;
  invoiceCents: number | null;
  bd1Name: string | null;
  bd2Name: string | null;
  taPayrollName: string | null;
  taHolderName: string | null;
}

export interface MasterReportRow {
  gigId: string;
  candidateId: string;
  companyName: string;
  suggestedProject: string;
  suggestedEmployee: string;
  /** The TA who referred this worker. Agency TAs on the job's project, joined with " / " when they split it. */
  suggestedTaHolder: string | null;
  /** Agency TAs only: who shares the TA share. Missing on rows with no agency TA. */
  taSplit?: TaSplit;
  /** The BD who brought in the company, from the referrals list. */
  suggestedBd1: string | null;
  /** e.g. ['09:00–18:00']. */
  shiftTimes: string[];
  days: number;
  firstDay: string;
  lastDay: string;
  /** Total pay for the month. Gross salary, nett salary and total cost are all this. */
  payCents: number;
  inputs: MasterReportInputs;
}

export interface MasterReport {
  month: string;
  rows: MasterReportRow[];
}

/** Agency TAs who share one row's TA share equally. */
export interface TaSplit {
  names: string[];
  /** None of the worker's TAs is on the job's project, so an admin picks. */
  held: boolean;
  /** An admin picked them. */
  assigned: boolean;
  /** Every agency TA who referred the worker. */
  options: { referralId: string; name: string }[];
  referralIds: string[];
}

/** Picks who shares a row's TA share. An empty list goes back to the project rule. */
export function assignTaShare(month: string, row: MasterReportRow, referralIds: string[]) {
  return fetchWithAuth<TaSplit>(`/admin/reports/master/${month}/${row.gigId}/${row.candidateId}/ta`, {
    method: "PUT",
    body: JSON.stringify({ referralIds }),
  });
}

export function getMasterReport(month: string) {
  return fetchWithAuth<MasterReport>(`/admin/reports/master?month=${encodeURIComponent(month)}`);
}

export function saveMasterRow(month: string, row: MasterReportRow, inputs: MasterReportInputs) {
  return fetchWithAuth<MasterReportInputs>(
    `/admin/reports/master/${month}/${row.gigId}/${row.candidateId}`,
    { method: "PUT", body: JSON.stringify(inputs) },
  );
}

// --- the sums -------------------------------------------------------------------

/** The rates, as the accounts team set them. */
export const RATES = {
  /** Accounts processing: 10% of gross profit. */
  accounts: 0.1,
  /** BDs share 50% of net profit, split evenly when there are two. */
  bd: 0.5,
  /** TA (payroll): 10% of net profit. */
  taPayroll: 0.1,
  /** TA (candidate holder): 40% of net profit. */
  taHolder: 0.4,
} as const;

export interface MasterFigures {
  projectName: string;
  employeeName: string;
  /** The names after falling back to the referrals list. */
  bd1Name: string | null;
  bd2Name: string | null;
  taPayrollName: string | null;
  taHolderName: string | null;
  dailyPayCents: number;
  /** Gross salary = nett salary = total cost. */
  costCents: number;
  invoiceCents: number | null;
  /** Everything below is null until the invoice amount is filled in. */
  grossProfitCents: number | null;
  accountsCents: number | null;
  netProfitCents: number | null;
  /** Whole percent. */
  marginPercent: number | null;
  bd1Cents: number | null;
  /** Null when there is only one BD, who then takes the whole BD share. */
  bd2Cents: number | null;
  taPayrollCents: number | null;
  taHolderCents: number | null;
}

const filled = (value: string | null | undefined) => Boolean(value && value.trim());

/** Every figure on one row, in cents, rounded to the cent at each step. */
export function figuresOf(row: MasterReportRow, inputs: MasterReportInputs = row.inputs): MasterFigures {
  const cost = row.payCents;
  const invoice = inputs.invoiceCents;

  const bd1Name = inputs.bd1Name?.trim() || row.suggestedBd1 || null;
  const bd2Name = inputs.bd2Name?.trim() || null;

  const base = {
    projectName: inputs.projectName?.trim() || row.suggestedProject,
    employeeName: inputs.employeeName?.trim() || row.suggestedEmployee,
    bd1Name,
    bd2Name,
    // BOTH TA columns are the TA tied to the worker by a referral, never typed:
    // the TA who brought the worker in is the one who holds and pays them.
    taPayrollName: row.suggestedTaHolder,
    taHolderName: row.suggestedTaHolder,
    dailyPayCents: row.days > 0 ? Math.round(cost / row.days) : 0,
    costCents: cost,
    invoiceCents: invoice,
  };

  if (invoice == null) {
    return {
      ...base,
      grossProfitCents: null,
      accountsCents: null,
      netProfitCents: null,
      marginPercent: null,
      bd1Cents: null,
      bd2Cents: null,
      taPayrollCents: null,
      taHolderCents: null,
    };
  }

  const grossProfit = invoice - cost;
  const accounts = Math.round(grossProfit * RATES.accounts);
  const net = grossProfit - accounts;

  const bdShare = Math.round(net * RATES.bd);
  const twoBds = filled(bd1Name) && filled(bd2Name);
  const bd1 = twoBds ? Math.round(bdShare / 2) : bdShare;

  return {
    ...base,
    grossProfitCents: grossProfit,
    accountsCents: accounts,
    netProfitCents: net,
    marginPercent: invoice > 0 ? Math.round((net / invoice) * 100) : null,
    bd1Cents: bd1,
    // The other half, so the two always add up to the share exactly.
    bd2Cents: twoBds ? bdShare - bd1 : null,
    taPayrollCents: Math.round(net * RATES.taPayroll),
    taHolderCents: Math.round(net * RATES.taHolder),
  };
}

/** Totals across rows. Profit totals count only rows with an invoice. */
export function totalsOf(figures: MasterFigures[]) {
  const sum = (pick: (f: MasterFigures) => number | null) =>
    figures.reduce((total, f) => total + (pick(f) ?? 0), 0);

  const invoiced = figures.filter((f) => f.invoiceCents != null);
  const invoice = sum((f) => f.invoiceCents);
  const net = sum((f) => f.netProfitCents);

  return {
    costCents: sum((f) => f.costCents),
    invoicedCostCents: invoiced.reduce((total, f) => total + f.costCents, 0),
    invoiceCents: invoice,
    grossProfitCents: sum((f) => f.grossProfitCents),
    accountsCents: sum((f) => f.accountsCents),
    netProfitCents: net,
    marginPercent: invoice > 0 ? Math.round((net / invoice) * 100) : null,
    bd1Cents: sum((f) => f.bd1Cents),
    bd2Cents: sum((f) => f.bd2Cents),
    taPayrollCents: sum((f) => f.taPayrollCents),
    taHolderCents: sum((f) => f.taHolderCents),
    missingInvoice: figures.length - invoiced.length,
  };
}

/** '3 Nov – 28 Nov', or one day. */
export function periodText(first: string, last: string) {
  const fmt = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-SG", {
      timeZone: "UTC",
      day: "numeric",
      month: "short",
    });
  };
  return first === last ? fmt(first) : `${fmt(first)} – ${fmt(last)}`;
}

// --- the spreadsheet ------------------------------------------------------------

/** The whole month as an .xlsx, the same columns as the screen. */
export async function downloadMasterXlsx(report: MasterReport) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");

  const MONEY = '"$"#,##0.00';
  const cash = (cents: number | null) =>
    cents == null ? { value: "" } : { value: cents / 100, type: Number, format: MONEY };
  const text = (value: string | null | undefined) => ({ value: value ?? "" });

  const headers = [
    "Project",
    "Company",
    "Employee",
    "Shift",
    "Days worked",
    "Period",
    "Daily pay",
    "Gross salary",
    "Nett salary",
    "Total cost",
    "Invoice",
    "Gross profit",
    "Accounts processing",
    "Net profit",
    "Profit margin %",
    "BD 1",
    "BD 1 share",
    "BD 2",
    "BD 2 share",
    "TA (payroll)",
    "TA (payroll) share",
    "TA (candidate holder)",
    "TA (candidate holder) share",
  ];

  const data = [
    headers.map((value) => ({ value, fontWeight: "bold" as const })),
    ...report.rows.map((row) => {
      const f = figuresOf(row);
      return [
        text(f.projectName),
        text(row.companyName),
        text(f.employeeName),
        text(row.shiftTimes.join(", ")),
        { value: row.days, type: Number },
        text(periodText(row.firstDay, row.lastDay)),
        cash(f.dailyPayCents),
        cash(f.costCents),
        cash(f.costCents),
        cash(f.costCents),
        cash(f.invoiceCents),
        cash(f.grossProfitCents),
        cash(f.accountsCents),
        cash(f.netProfitCents),
        f.marginPercent == null ? { value: "" } : { value: f.marginPercent, type: Number },
        text(f.bd1Name),
        cash(f.bd1Cents),
        text(f.bd2Name),
        cash(f.bd2Cents),
        text(f.taPayrollName),
        cash(f.taPayrollCents),
        text(f.taHolderName),
        cash(f.taHolderCents),
      ];
    }),
  ];

  const columns = headers.map((header) => ({ width: Math.max(12, header.length + 2) }));
  columns[0].width = 30;
  columns[1].width = 26;
  columns[2].width = 24;

  await writeXlsxFile(data, { columns, stickyRowsCount: 1 }).toFile(
    `adhoc-master-report-${report.month}.xlsx`,
  );
}
