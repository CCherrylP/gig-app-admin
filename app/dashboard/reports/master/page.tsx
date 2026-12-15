"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Download04Icon,
  Edit02Icon,
  Invoice01Icon,
  Money03Icon,
  Task01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";

import { ReportsTabs } from "@/components/dashboard/section-tabs";
import { EmptyState, PageHeader, SearchInput, StatCard } from "@/components/dashboard/data-views";
import { DialogBody, FormField, FormNote, filterSelectClass, selectClass } from "@/components/dashboard/form";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  assignTaShare,
  downloadMasterXlsx,
  figuresOf,
  getMasterReport,
  periodText,
  saveMasterRow,
  totalsOf,
  type MasterReport,
  type MasterReportInputs,
  type MasterReportRow,
} from "@/lib/master-report";
import { currentMonth, monthLabel, recentMonths } from "@/lib/reports";
import { createReferral, listReferralStaff } from "@/lib/referrals";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

// REPORTS · MASTER REPORT. The accounts sheet: one row per worker per job in a
// month — the days and pay the system recorded, the invoice amount and names an
// admin types in, and the profit and commission split worked out from both.
//
// Typing happens in a small form per row rather than in the table, so the table
// stays readable at a glance and each row's sums can be checked before saving.

const rowKey = (row: MasterReportRow) => `${row.gigId}:${row.candidateId}`;

/** A money cell: blank as a dash, losses in red. */
function Cash({ cents, strong }: { cents: number | null; strong?: boolean }) {
  if (cents == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className={cn("tabular-nums", strong && "font-bold", cents < 0 && "text-destructive")}>
      {money(cents)}
    </span>
  );
}

/** A name with its amount under it, for the BD and TA columns. */
function Share({
  name,
  cents,
  missing = "No name yet",
}: {
  name: string | null;
  cents: number | null;
  /** What to say when there is no name. */
  missing?: string;
}) {
  if (!name && cents == null) return <span className="text-muted-foreground">—</span>;
  return (
    <div className="flex flex-col">
      <span className={cn("truncate", !name && "text-[#8F4A00]")}>{name || missing}</span>
      <span className="text-xs text-muted-foreground">
        <Cash cents={cents} />
      </span>
    </div>
  );
}

export default function MasterReportPage() {
  const [month, setMonth] = useState(currentMonth);
  const [search, setSearch] = useState("");
  // The KEY, not the row, so the open form sees the row as it is after a refetch
  // (e.g. once a TA is tied to the worker from inside it).
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const months = useMemo(() => recentMonths(13), []);

  const { data, isLoading } = useQuery({
    queryKey: ["reports", "master", month],
    queryFn: () => getMasterReport(month),
    placeholderData: keepPreviousData,
  });

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const all = data?.rows ?? [];
    if (!needle) return all;
    return all.filter((row) => {
      const f = figuresOf(row);
      return [
        f.projectName,
        f.employeeName,
        row.companyName,
        f.bd1Name,
        f.bd2Name,
        f.taPayrollName,
        f.taHolderName,
      ].some((value) => value?.toLowerCase().includes(needle));
    });
  }, [data, search]);

  const editing = data?.rows.find((row) => rowKey(row) === editingKey) ?? null;

  const figures = useMemo(() => rows.map((row) => figuresOf(row)), [rows]);
  const totals = useMemo(() => totalsOf(figures), [figures]);

  const [downloading, setDownloading] = useState(false);
  const download = async () => {
    if (!data) return;
    setDownloading(true);
    try {
      await downloadMasterXlsx({ ...data, rows });
    } catch {
      toast.error("Could not build the spreadsheet");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6">
      <ReportsTabs />

      <PageHeader
        title="Master report"
        description="Every worker on every job this month: days, pay, what the client was invoiced, and how the profit splits."
      >
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Month"
            className={filterSelectClass}
            value={month}
            onChange={(event) => setMonth(event.target.value)}
          >
            {months.map((value) => (
              <option key={value} value={value}>
                {monthLabel(value)}
              </option>
            ))}
          </select>
          <Button onClick={download} disabled={!data || rows.length === 0 || downloading}>
            <HugeiconsIcon icon={Download04Icon} strokeWidth={2} />
            {downloading ? "Preparing…" : "Download Excel"}
          </Button>
        </div>
      </PageHeader>

      {isLoading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, n) => (
            <Skeleton key={n} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Invoiced"
            count={money(totals.invoiceCents)}
            icon={Invoice01Icon}
            hint={`${rows.length - totals.missingInvoice} of ${rows.length} rows have an invoice`}
          />
          <StatCard
            label="Total cost"
            count={money(totals.costCents)}
            icon={Wallet01Icon}
            cls="text-[#1F5FA8]"
            hint="Everything paid to workers this month"
          />
          <StatCard
            label="Net profit"
            count={money(totals.netProfitCents)}
            icon={Money03Icon}
            cls={totals.netProfitCents < 0 ? "text-destructive" : "text-[#16704A]"}
            hint={
              totals.marginPercent == null
                ? "Add invoice amounts to see profit"
                : `${totals.marginPercent}% margin on invoiced rows`
            }
          />
          <StatCard
            label="Missing invoice"
            count={totals.missingInvoice}
            icon={Alert02Icon}
            cls={totals.missingInvoice > 0 ? "text-[#8F4A00]" : "text-[#16704A]"}
            hint={totals.missingInvoice > 0 ? "Rows with no invoice amount yet" : "Every row is filled in"}
          />
        </div>
      )}

      <Card className="gap-0 overflow-hidden py-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3">
          <p className="text-sm text-muted-foreground">
            Gross salary, nett salary and total cost are the same: what the worker earned. Click{" "}
            <span className="font-semibold text-foreground">Fill in</span> to add the invoice and names.
          </p>
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search project, worker, BD, TA…"
            className="w-full sm:w-72"
          />
        </div>

        {isLoading && !data ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }, (_, n) => (
              <Skeleton key={n} className="h-12 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={Task01Icon}
            message={
              search
                ? "Nothing matches that search."
                : `No completed shifts in ${data ? monthLabel(data.month) : "this month"}.`
            }
          />
        ) : (
          <MasterTable rows={rows} totals={totals} onEdit={(row) => setEditingKey(rowKey(row))} />
        )}
      </Card>

      <EditDialog month={month} row={editing} onClose={() => setEditingKey(null)} />
    </div>
  );
}

// ─── The table ────────────────────────────────────────────────────────────────

const TH = "whitespace-nowrap px-3 py-2.5 text-left text-xs font-bold text-muted-foreground";
const TD = "whitespace-nowrap px-3 py-3 align-top";
const NUM = "text-right";

/** The four column groups, so twenty columns read as four ideas. */
const GROUPS = [
  { label: "Work", span: 5, tint: "" },
  { label: "Pay", span: 4, tint: "bg-[#EAF3FF] dark:bg-sky-950/30" },
  { label: "Profit", span: 5, tint: "bg-[#E9F8EF] dark:bg-emerald-950/30" },
  { label: "Commission", span: 4, tint: "bg-[#F1ECFF] dark:bg-violet-950/30" },
];

function MasterTable({
  rows,
  totals,
  onEdit,
}: {
  rows: MasterReportRow[];
  totals: ReturnType<typeof totalsOf>;
  onEdit: (row: MasterReportRow) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[110rem] border-collapse text-sm">
        <thead>
          <tr className="border-b">
            <th className="sticky left-0 z-10 bg-card" />
            {GROUPS.map((group) => (
              <th
                key={group.label}
                colSpan={group.span}
                className={cn("px-3 pt-2.5 pb-1 text-left text-xs font-extrabold uppercase tracking-wide", group.tint)}
              >
                {group.label}
              </th>
            ))}
            <th />
          </tr>
          <tr className="border-b bg-muted/40">
            <th className={cn(TH, "sticky left-0 z-10 min-w-60 bg-muted")}>Project · Employee</th>
            <th className={TH}>Company</th>
            <th className={TH}>Shift</th>
            <th className={cn(TH, NUM)}>Days</th>
            <th className={TH}>Period</th>
            <th className={cn(TH, NUM)}>Daily pay</th>
            <th className={cn(TH, NUM)}>Gross salary</th>
            <th className={cn(TH, NUM)}>Nett salary</th>
            <th className={cn(TH, NUM)}>Total cost</th>
            <th className={cn(TH, NUM)}>Invoice</th>
            <th className={cn(TH, NUM)}>Gross profit</th>
            <th className={cn(TH, NUM)}>Acc. processing</th>
            <th className={cn(TH, NUM)}>Net profit</th>
            <th className={cn(TH, NUM)}>Margin</th>
            <th className={TH}>BD 1</th>
            <th className={TH}>BD 2</th>
            <th className={TH}>TA (payroll)</th>
            <th className={TH}>TA (candidate holder)</th>
            <th className={TH} />
          </tr>
        </thead>

        <tbody className="divide-y">
          {rows.map((row) => {
            const f = figuresOf(row);
            const missing = f.invoiceCents == null;
            return (
              <tr key={rowKey(row)} className="group hover:bg-muted/40">
                <td className={cn(TD, "sticky left-0 z-10 max-w-72 bg-card group-hover:bg-muted")}>
                  <div className="flex flex-col">
                    <span className="truncate font-semibold">{f.projectName}</span>
                    <span className="truncate text-muted-foreground">{f.employeeName}</span>
                  </div>
                </td>
                <td className={cn(TD, "max-w-56 truncate")}>{row.companyName}</td>
                <td className={TD}>
                  <div className="flex flex-col">
                    {row.shiftTimes.map((time) => (
                      <span key={time} className="tabular-nums">
                        {time}
                      </span>
                    ))}
                  </div>
                </td>
                <td className={cn(TD, NUM, "font-semibold tabular-nums")}>{row.days}</td>
                <td className={TD}>{periodText(row.firstDay, row.lastDay)}</td>
                <td className={cn(TD, NUM)}>
                  <Cash cents={f.dailyPayCents} />
                </td>
                <td className={cn(TD, NUM)}>
                  <Cash cents={f.costCents} />
                </td>
                <td className={cn(TD, NUM)}>
                  <Cash cents={f.costCents} />
                </td>
                <td className={cn(TD, NUM)}>
                  <Cash cents={f.costCents} strong />
                </td>
                <td className={cn(TD, NUM)}>
                  {missing ? (
                    <span className="rounded-full bg-[#FFF1DC] px-2 py-0.5 text-xs font-bold text-[#8F4A00]">
                      Not filled
                    </span>
                  ) : (
                    <Cash cents={f.invoiceCents} strong />
                  )}
                </td>
                <td className={cn(TD, NUM)}>
                  <Cash cents={f.grossProfitCents} />
                </td>
                <td className={cn(TD, NUM)}>
                  <Cash cents={f.accountsCents} />
                </td>
                <td className={cn(TD, NUM)}>
                  <Cash cents={f.netProfitCents} strong />
                </td>
                <td className={cn(TD, NUM, "tabular-nums")}>
                  {f.marginPercent == null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <span className={cn("font-semibold", f.marginPercent < 0 && "text-destructive")}>
                      {f.marginPercent}%
                    </span>
                  )}
                </td>
                <td className={cn(TD, "max-w-44")}>
                  <Share name={f.bd1Name} cents={f.bd1Cents} />
                </td>
                <td className={cn(TD, "max-w-44")}>
                  <Share name={f.bd2Name} cents={f.bd2Cents} />
                </td>
                <td className={cn(TD, "max-w-44")}>
                  <Share
                    name={f.taPayrollName}
                    cents={f.taPayrollCents}
                    missing={row.taSplit?.held ? "Held: pick a TA" : "No TA referral"}
                  />
                </td>
                <td className={cn(TD, "max-w-44")}>
                  <Share
                    name={f.taHolderName}
                    cents={f.taHolderCents}
                    missing={row.taSplit?.held ? "Held: pick a TA" : "No TA referral"}
                  />
                </td>
                <td className={cn(TD, "text-right")}>
                  <Button size="sm" variant={missing ? "default" : "outline"} onClick={() => onEdit(row)}>
                    <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} />
                    {missing ? "Fill in" : "Edit"}
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>

        <tfoot>
          <tr className="border-t-2 bg-muted/40 font-bold">
            <td className={cn(TD, "sticky left-0 z-10 bg-muted")}>
              Total · {rows.length} {rows.length === 1 ? "row" : "rows"}
            </td>
            <td className={TD} colSpan={5} />
            <td className={cn(TD, NUM)}>
              <Cash cents={totals.costCents} />
            </td>
            <td className={cn(TD, NUM)}>
              <Cash cents={totals.costCents} />
            </td>
            <td className={cn(TD, NUM)}>
              <Cash cents={totals.costCents} />
            </td>
            <td className={cn(TD, NUM)}>
              <Cash cents={totals.invoiceCents} />
            </td>
            <td className={cn(TD, NUM)}>
              <Cash cents={totals.grossProfitCents} />
            </td>
            <td className={cn(TD, NUM)}>
              <Cash cents={totals.accountsCents} />
            </td>
            <td className={cn(TD, NUM)}>
              <Cash cents={totals.netProfitCents} />
            </td>
            <td className={cn(TD, NUM, "tabular-nums")}>
              {totals.marginPercent == null ? "—" : `${totals.marginPercent}%`}
            </td>
            <td className={TD}>
              <Cash cents={totals.bd1Cents} />
            </td>
            <td className={TD}>
              <Cash cents={totals.bd2Cents} />
            </td>
            <td className={TD}>
              <Cash cents={totals.taPayrollCents} />
            </td>
            <td className={TD}>
              <Cash cents={totals.taHolderCents} />
            </td>
            <td className={TD} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

// ─── Filling in one row ───────────────────────────────────────────────────────

interface Draft {
  projectName: string;
  employeeName: string;
  invoice: string;
  bd1Name: string;
  bd2Name: string;
}

const draftOf = (row: MasterReportRow): Draft => ({
  projectName: row.inputs.projectName ?? "",
  employeeName: row.inputs.employeeName ?? "",
  invoice: row.inputs.invoiceCents == null ? "" : (row.inputs.invoiceCents / 100).toFixed(2),
  bd1Name: row.inputs.bd1Name ?? "",
  bd2Name: row.inputs.bd2Name ?? "",
});

/** '1,250.50' → 125050 cents. Blank is null; anything else unreadable is undefined. */
function centsFrom(text: string): number | null | undefined {
  const clean = text.replace(/[$,\s]/g, "");
  if (!clean) return null;
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return undefined;
  return Math.round(Number(clean) * 100);
}

const orNull = (value: string) => (value.trim() ? value.trim() : null);

function EditDialog({
  month,
  row,
  onClose,
}: {
  month: string;
  row: MasterReportRow | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [prevKey, setPrevKey] = useState<string | null>(null);

  // A different row starts from what that row has saved.
  const key = row ? rowKey(row) : null;
  if (key !== prevKey) {
    setPrevKey(key);
    setDraft(row ? draftOf(row) : null);
  }

  const invoiceCents = draft ? centsFrom(draft.invoice) : null;
  const inputs: MasterReportInputs | null =
    draft && invoiceCents !== undefined
      ? {
          projectName: orNull(draft.projectName),
          employeeName: orNull(draft.employeeName),
          invoiceCents,
          bd1Name: orNull(draft.bd1Name),
          bd2Name: orNull(draft.bd2Name),
          // Not typed: both TA columns come from the worker's referral.
          taPayrollName: null,
          taHolderName: null,
        }
      : null;

  const save = useMutation({
    mutationFn: () => saveMasterRow(month, row!, inputs!),
    onSuccess: (saved) => {
      queryClient.setQueryData<MasterReport>(["reports", "master", month], (report) =>
        report
          ? {
              ...report,
              rows: report.rows.map((r) => (rowKey(r) === key ? { ...r, inputs: saved } : r)),
            }
          : report,
      );
      toast.success("Saved");
      onClose();
    },
    onError: (error: Error) => toast.error(error.message || "Could not save that row"),
  });

  // The BD staff, for the two BD dropdowns. Same list as Referrals > Staff.
  const { data: staff } = useQuery({
    queryKey: ["referrals", "staff"],
    queryFn: listReferralStaff,
    enabled: !!row,
  });
  const bdNames = [
    ...new Set(
      (staff ?? [])
        .filter((person) => person.team === "bd" && person.name)
        .map((person) => person.name as string),
    ),
  ].sort((a, b) => a.localeCompare(b));
  /** The list, plus a name saved before it was on the list, so it is not silently lost. */
  const bdOptions = (current: string) =>
    current && !bdNames.includes(current) ? [current, ...bdNames] : bdNames;

  const set = (field: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft((current) => (current ? { ...current, [field]: event.target.value } : current));

  const preview = row && inputs ? figuresOf(row, inputs) : null;

  return (
    <Dialog open={!!row} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{row ? figuresOf(row).employeeName : "Row"}</DialogTitle>
          <DialogDescription>
            {row &&
              `${row.companyName} · ${row.days} ${row.days === 1 ? "day" : "days"}, ${periodText(row.firstDay, row.lastDay)} · ${money(row.payCents)} total cost`}
          </DialogDescription>
        </DialogHeader>

        {row && draft && (
          <DialogBody>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Project name" htmlFor="m-project" hint="Leave blank to use the job name.">
                <Input
                  id="m-project"
                  value={draft.projectName}
                  onChange={set("projectName")}
                  placeholder={row.suggestedProject}
                />
              </FormField>
              <FormField label="Employee name" htmlFor="m-employee" hint="Leave blank to use their account name.">
                <Input
                  id="m-employee"
                  value={draft.employeeName}
                  onChange={set("employeeName")}
                  placeholder={row.suggestedEmployee}
                />
              </FormField>
            </div>

            <FormField
              label="Invoice amount (S$)"
              htmlFor="m-invoice"
              error={invoiceCents === undefined ? "Enter an amount like 1250 or 1250.50" : undefined}
              hint="What the client is billed for this worker this month."
            >
              <Input
                id="m-invoice"
                inputMode="decimal"
                value={draft.invoice}
                onChange={set("invoice")}
                placeholder="0.00"
              />
            </FormField>

            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                label="BD 1"
                htmlFor="m-bd1"
                hint={
                  row.suggestedBd1
                    ? `Default is ${row.suggestedBd1}, who referred this company.`
                    : "Nobody is recorded as referring this company."
                }
              >
                <select id="m-bd1" className={selectClass} value={draft.bd1Name} onChange={set("bd1Name")}>
                  <option value="">
                    {row.suggestedBd1 ? `${row.suggestedBd1} (company referral)` : "No BD"}
                  </option>
                  {bdOptions(draft.bd1Name)
                    .filter((name) => name !== row.suggestedBd1)
                    .map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                </select>
              </FormField>
              <FormField label="BD 2" htmlFor="m-bd2" hint="Only if two BDs share it. Each then gets half.">
                <select id="m-bd2" className={selectClass} value={draft.bd2Name} onChange={set("bd2Name")}>
                  <option value="">No second BD</option>
                  {bdOptions(draft.bd2Name)
                    // Not the same person twice.
                    .filter((name) => name !== (draft.bd1Name || row.suggestedBd1))
                    .map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>

            {row.taSplit ? <AgencyTaSplit month={month} row={row} /> : <TieTa row={row} />}

            {preview && preview.invoiceCents != null ? (
              <div className="rounded-lg border bg-muted/40 p-4">
                <p className="mb-3 text-sm font-bold">What this works out to</p>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
                  <PreviewLine label="Gross profit" hint="Invoice − total cost" cents={preview.grossProfitCents} />
                  <PreviewLine label="Accounts processing" hint="10% of gross profit" cents={preview.accountsCents} />
                  <PreviewLine label="Net profit" hint="Gross profit − accounts" cents={preview.netProfitCents} strong />
                  <div className="flex items-baseline justify-between gap-2">
                    <dt>
                      Profit margin
                      <span className="block text-xs text-muted-foreground">Net profit ÷ invoice</span>
                    </dt>
                    <dd className="font-bold tabular-nums">
                      {preview.marginPercent == null ? "—" : `${preview.marginPercent}%`}
                    </dd>
                  </div>
                  <PreviewLine
                    label={preview.bd1Name || "BD 1"}
                    hint={preview.bd2Cents == null ? "50% of net profit" : "25% of net profit (half of 50%)"}
                    cents={preview.bd1Cents}
                  />
                  {preview.bd2Cents != null && (
                    <PreviewLine
                      label={preview.bd2Name || "BD 2"}
                      hint="25% of net profit (half of 50%)"
                      cents={preview.bd2Cents}
                    />
                  )}
                  <PreviewLine
                    label={preview.taPayrollName || "TA (payroll)"}
                    hint="10% of net profit"
                    cents={preview.taPayrollCents}
                  />
                  <PreviewLine
                    label={preview.taHolderName || "TA (candidate holder)"}
                    hint="40% of net profit"
                    cents={preview.taHolderCents}
                  />
                </dl>
              </div>
            ) : (
              <FormNote>Type the invoice amount to see the profit and each person&rsquo;s share.</FormNote>
            )}
          </DialogBody>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!inputs || save.isPending} onClick={() => save.mutate()}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewLine({
  label,
  hint,
  cents,
  strong,
}: {
  label: string;
  hint: string;
  cents: number | null;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="min-w-0">
        <span className="block truncate">{label}</span>
        <span className="block text-xs text-muted-foreground">{hint}</span>
      </dt>
      <dd className={cn("tabular-nums", strong && "font-bold")}>
        <Cash cents={cents} />
      </dd>
    </div>
  );
}

/** Agency TAs: those on the job's project share the TA share equally. With none on it,
 *  the row is held and an admin picks from the worker's TAs. */
function AgencyTaSplit({ month, row }: { month: string; row: MasterReportRow }) {
  const queryClient = useQueryClient();
  const split = row.taSplit!;
  const [picked, setPicked] = useState<string[]>(split.assigned ? split.referralIds : []);
  const [changing, setChanging] = useState(false);

  const save = useMutation({
    mutationFn: (ids: string[]) => assignTaShare(month, row, ids),
    onSuccess: async () => {
      setChanging(false);
      await queryClient.invalidateQueries({ queryKey: ["reports", "master"] });
      toast.success("TA share saved");
    },
    onError: (error: Error) => toast.error(error.message || "Could not save the TA share"),
  });

  const toggle = (id: string) =>
    setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  if (!split.held && !changing) {
    return (
      <FormNote>
        <span className="font-semibold text-foreground">TA: {split.names.join(" / ")}</span>
        {split.assigned ? ", picked by an admin." : ", on this job's project."}
        {split.names.length > 1 && " They split the TA share equally."}{" "}
        <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setChanging(true)}>
          Change
        </button>
      </FormNote>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
        {split.held ? "TA share held" : "Pick who gets the TA share"}
      </p>
      <p className="text-sm text-amber-900/80 dark:text-amber-200/80">
        {split.held
          ? "None of the TAs who referred this worker is on this job's project. Pick who gets it. "
          : ""}
        Everyone picked splits it equally.
      </p>
      <div className="flex flex-col gap-1.5">
        {split.options.map((option) => (
          <label key={option.referralId} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={picked.includes(option.referralId)}
              onChange={() => toggle(option.referralId)}
            />
            {option.name}
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={picked.length === 0 || save.isPending} onClick={() => save.mutate(picked)}>
          {save.isPending ? "Saving…" : "Save TA"}
        </Button>
        {split.assigned && (
          <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => save.mutate([])}>
            Use the project rule
          </Button>
        )}
        {changing && (
          <Button size="sm" variant="ghost" onClick={() => setChanging(false)}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}

/** The worker's TA, from their referral, and a way to tie one right here.
 *  Both TA columns on the report read this referral, so it is the only TA input. */
function TieTa({ row }: { row: MasterReportRow }) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState("");
  const [changing, setChanging] = useState(false);

  const { data: staff } = useQuery({ queryKey: ["referrals", "staff"], queryFn: listReferralStaff });
  const tas = (staff ?? [])
    // A referral is set by code, so a TA without one cannot be picked yet.
    .filter((person) => person.team === "ta" && person.code)
    .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));

  const tie = useMutation({
    mutationFn: () => createReferral({ code: picked, candidateId: row.candidateId }),
    onSuccess: async () => {
      setPicked("");
      setChanging(false);
      // Every month's report and the Referrals page show this tie.
      await queryClient.invalidateQueries({ queryKey: ["reports", "master"] });
      void queryClient.invalidateQueries({ queryKey: ["referrals"] });
      toast.success("TA tied to this worker");
    },
    onError: (error: Error) => toast.error(error.message || "Could not tie that TA"),
  });

  if (row.suggestedTaHolder && !changing) {
    return (
      <FormNote>
        <span className="font-semibold text-foreground">TA: {row.suggestedTaHolder}</span>, who referred this
        worker. They are both the TA (payroll) and the TA (candidate holder).{" "}
        <button type="button" className="font-semibold text-primary hover:underline" onClick={() => setChanging(true)}>
          Change TA
        </button>
      </FormNote>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/40">
      <p className="text-sm font-semibold text-amber-900 dark:text-amber-200">
        {changing ? "Tie this worker to a different TA" : "No TA is tied to this worker yet"}
      </p>
      <p className="text-sm text-amber-900/80 dark:text-amber-200/80">
        Pick the TA who referred them. They become both TA (payroll) and TA (candidate holder) on every month&rsquo;s
        report.{changing && " This replaces the current TA, and their referral rewards count from today."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="TA"
          className={cn(selectClass, "w-auto min-w-56 bg-background")}
          value={picked}
          onChange={(event) => setPicked(event.target.value)}
        >
          <option value="">{tas.length ? "Choose a TA…" : "No TA staff yet"}</option>
          {tas.map((person) => (
            <option key={person.userId} value={person.code}>
              {person.name ?? person.email ?? person.code}
            </option>
          ))}
        </select>
        <Button size="sm" disabled={!picked || tie.isPending} onClick={() => tie.mutate()}>
          {tie.isPending ? "Saving…" : "Tie to TA"}
        </Button>
        {changing && (
          <Button size="sm" variant="ghost" onClick={() => setChanging(false)}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}