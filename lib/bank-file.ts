import { fetchWithAuth } from "./api";
import { getAccessToken } from "./auth";
import {
  addDays,
  byCandidate,
  saveBlob,
  today,
  type PayoutVerification,
  type PayrollRow,
} from "./reports";

/** What the server says the file may pay. Shapes match gig-app-api contract/reports.ts. */
export interface BankExportResponse {
  /** The rows to build the file from. Only newly stamped ones, unless `again`. */
  rows: PayrollRow[];
  /** Ready rows an earlier file already had. */
  alreadyExported: PayrollRow[];
  /** This file's running batch number from the server (1, 2, 3...). Null when `rows` is empty. */
  batch: number | null;
  /** Who pays, as saved in admin settings. */
  payer: BankFilePayer;
}

/** Stamp these rows as exported on the server, and get back the ones this file may pay. */
export function stampBankExport(applicationIds: string[], again = false) {
  return fetchWithAuth<BankExportResponse>("/admin/reports/payroll/bank-export", {
    method: "POST",
    body: JSON.stringify({ applicationIds, again }),
  });
}

/** Ready rows that an earlier bank file already had. */
export const exportedBefore = (rows: PayrollRow[]) =>
  rows.filter((row) => row.status === "ready" && Boolean(row.bankExportedAt));

/** The ready rows behind the people in a file, which is what the server stamps. */
export const rowIdsFor = (rows: PayrollRow[], lines: BankFileLine[]) => {
  const people = new Set(lines.map((line) => line.candidateId));
  return rows
    .filter((row) => row.status === "ready" && people.has(row.candidateId))
    .map((row) => row.applicationId);
};

/** Why an unchecked account is left out of the file. */
const NOT_VERIFIED: Partial<Record<PayoutVerification, string>> = {
  pending: "Account not checked yet",
  rejected: "Account did not match, fix it first",
  unverified: "No account proof sent",
};

// The bulk-payment CSV, laid out like the sample accounts sent (2026-12-17):
//   HEADER,<created DDMMYYYY>,<org id>,<our name>
//   PAYMENT,GPP,<our account>,SGD,<reference>,SGD,<batch>,<pay date>,<name>,<account>,<swift>,<amount>,22,SALA
//   TRAILER,<count>,<total>
// No title row, no quotes. Values never hold a comma, so nothing needs escaping.

/** Who is paying. Saved in admin settings and edited in the bank file dialog. */
export interface BankFilePayer {
  orgId: string;
  account: string;
  name: string;
}

/** Batch 7 is "00007" in its own column. */
export const batchId = (batch: number) => String(batch).padStart(5, "0");

/** "ADHOC2026120007": app name, pay month, batch. Letters and digits only, 15 characters. */
export const batchReference = (batch: number, payDate: string) =>
  `ADHOC${payDate.slice(0, 7).replace("-", "")}${String(batch).padStart(4, "0")}`;

/** The banks the app offers (gig-app PayoutDetails) to their SWIFT codes. Retail
 *  codes where a bank has two — these are personal accounts. */
const SWIFT: Record<string, string> = {
  "DBS / POSB": "DBSSSGSGXXX",
  OCBC: "OCBCSGSGXXX",
  UOB: "UOVBSGSGXXX",
  Maybank: "MBBESGS2XXX",
  "Standard Chartered": "SCBLSG22XXX",
  HSBC: "HSBCSGS2XXX",
  CIMB: "CIBBSGSGXXX",
  Trust: "TRUTSGSGXXX",
};

/** A bank name's SWIFT code, or null if the bank file can't pay it. */
export const bankCode = (bank: string | null) => (bank && SWIFT[bank]) || null;

export interface BankFileLine {
  candidateId: string;
  name: string;
  swift: string;
  account: string;
  cents: number;
}

export interface BankFileSkip {
  candidateId: string;
  name: string;
  cents: number;
  reason: string;
}

/** Who goes in the file and who cannot, from the payroll rows on screen.
 *
 *  Ready money only, one line per person — the same rule as every other
 *  export here. PayNow people are left out rather than guessed at: this file
 *  pays account numbers, and a mobile in the account field pays nobody. */
export function bankFilePlan(rows: PayrollRow[]) {
  const lines: BankFileLine[] = [];
  const skipped: BankFileSkip[] = [];

  for (const person of byCandidate(rows)) {
    if (person.readyCents <= 0) continue;

    const skip = (reason: string) =>
      skipped.push({
        candidateId: person.candidateId,
        name: person.name,
        cents: person.readyCents,
        reason,
      });

    const payout = person.payout;

    if (!payout) {
      skip("No account");
      continue;
    }
    if (payout.kind === "paynow") {
      skip("PayNow, pay by hand");
      continue;
    }
    // Only accounts an admin has checked go in a file that moves money.
    if (payout.verification !== "verified") {
      skip(NOT_VERIFIED[payout.verification] ?? "Account not checked yet");
      continue;
    }

    const swift = SWIFT[payout.method];
    if (!swift) {
      skip(`Unknown bank "${payout.method}"`);
      continue;
    }

    // Digits only. People type '501-123456-001' and the bank wants the digits.
    const account = payout.number.replace(/\D/g, "");
    if (!account) {
      skip("Account number has no digits");
      continue;
    }

    const name = clean(payout.holder || person.name);
    if (!name) {
      skip("Account name can't be written in the bank file");
      continue;
    }

    lines.push({
      candidateId: person.candidateId,
      name,
      swift,
      account,
      cents: person.readyCents,
    });
  }

  return { lines, skipped };
}

/** Download the file as Excel, built by the API with every cell as text,
 *  so account numbers never turn into "4E+11" and keep every digit. */
export async function downloadBankFile(
  lines: BankFileLine[],
  valueDate: string,
  batch: number,
  payer: BankFilePayer,
) {
  const name = `bank-payroll-${batchId(batch)}-${valueDate}`;
  const token = await getAccessToken();
  if (!token) throw new Error("Session ended");

  const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/admin/reports/payroll/bank-file.xlsx`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ rows: bankFileRows(lines, valueDate, batch, payer), name }),
  });
  if (!res.ok) throw new Error("Could not build the bank file. Try again.");

  saveBlob(`${name}.xlsx`, await res.blob());
  rememberBankFileDownload(
    lines.length,
    lines.reduce((sum, line) => sum + line.cents, 0),
  );
}

/** 0 is Sunday, 6 is Saturday, for a 'YYYY-MM-DD' day. */
const weekdayOf = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

/** The next weekday after today — a sensible default value date. */
export function nextWorkingDay(from = today()) {
  let day = addDays(from, 1);
  while (weekdayOf(day) === 0 || weekdayOf(day) === 6) day = addDays(day, 1);
  return day;
}

/** The next Monday after today, the usual payday. Public holidays are not moved. */
export function nextMonday(from = today()) {
  const ahead = ((8 - weekdayOf(from)) % 7) || 7;
  return addDays(from, ahead);
}

/** Why a value date can't be used, or null when it is fine. Public holidays are not checked. */
export function valueDateProblem(day: string, now = today()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "Pick a value date.";
  if (day < now) return "The value date is in the past.";
  if (weekdayOf(day) === 0 || weekdayOf(day) === 6) return "The value date is a weekend. Banks don't pay on weekends.";
  return null;
}

const LAST_DOWNLOAD_KEY = "adhoc.bankFile.lastDownload";

/** When this browser last downloaded a bank file, or null. */
export function lastBankFileDownload(): { at: string; people: number; cents: number } | null {
  try {
    const raw = window.localStorage.getItem(LAST_DOWNLOAD_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function rememberBankFileDownload(people: number, cents: number) {
  try {
    window.localStorage.setItem(
      LAST_DOWNLOAD_KEY,
      JSON.stringify({ at: new Date().toISOString(), people, cents }),
    );
  } catch {
    // Storage blocked. The warning in the dialog still shows.
  }
}

/** The file as CSV text. `valueDate` is 'YYYY-MM-DD', the day the money lands. */
export function bankFile(
  lines: BankFileLine[],
  valueDate: string,
  batch: number,
  payer: BankFilePayer,
  now = new Date(),
) {
  return bankFileRows(lines, valueDate, batch, payer, now).map((row) => row.join(",")).join("\r\n") + "\r\n";
}

/** The file's rows and cells, the same for the CSV and the Excel file. */
export function bankFileRows(
  lines: BankFileLine[],
  valueDate: string,
  batch: number,
  payer: BankFilePayer,
  now = new Date(),
): string[][] {
  const sg = (options: Intl.DateTimeFormatOptions) =>
    now.toLocaleString("en-GB", { timeZone: "Asia/Singapore", ...options });
  const created = sg({ day: "2-digit" }) + sg({ month: "2-digit" }) + sg({ year: "numeric" });

  const reference = batchReference(batch, valueDate);
  const total = lines.reduce((sum, line) => sum + line.cents, 0);

  const rows = [
    ["HEADER", created, payer.orgId, clean(payer.name)],
    ...lines.map((line) => [
      "PAYMENT",
      "GPP",
      payer.account,
      "SGD",
      reference,
      "SGD",
      batchId(batch),
      ddmmyyyy(valueDate),
      clean(line.name),
      line.account,
      line.swift,
      dollars(line.cents),
      "22",
      "SALA",
    ]),
    ["TRAILER", String(lines.length), dollars(total)],
  ];

  return rows;
}

/** 17550 -> "175.50". Whole cents, so no float rounding. */
const dollars = (cents: number) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

/** 'YYYY-MM-DD' -> 'DDMMYYYY'. */
const ddmmyyyy = (day: string) => day.split("-").reverse().join("");

/** Upper case, and only what the bank takes in a name. No commas: they would split the column. */
const clean = (name: string) =>
  name
    .normalize("NFKD")
    .toUpperCase()
    .replace(/[^A-Z0-9 /\-?:().'+]/g, "")
    .replace(/\s+/g, " ")
    .trim();
