"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  ArrowLeft01Icon,
  ArrowRight01Icon,
  BankIcon,
} from "@hugeicons/core-free-icons";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  bankFilePlan,
  batchId,
  downloadBankFile,
  exportedBefore,
  lastBankFileDownload,
  nextMonday,
  rowIdsFor,
  splitBankFile,
  stampBankExport,
  valueDateProblem,
  type BankFileLine,
} from "@/lib/bank-file";
import { FormField } from "@/components/dashboard/form";
import { money } from "@/lib/format";
import { today, type PayrollRow } from "@/lib/reports";
import { getSettings, updateSettings, type PlatformSettingsPatch } from "@/lib/settings";
import { cn } from "@/lib/utils";

/** "27 Oct, 5:11 pm" in Singapore time. */
const when = (iso: string) =>
  new Date(iso).toLocaleString("en-SG", {
    timeZone: "Asia/Singapore",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

/** 'YYYY-MM-DD' as a UTC date, so no time zone moves the day. */
const utcDate = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** "Monday, 22 Dec 2026". */
const longDate = (day: string) =>
  utcDate(day).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** One numbered part of the dialog: a heading, then its content. */
function Step({
  n,
  title,
  aside,
  children,
}: {
  n: number;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
            {n}
          </span>
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** One name and amount in a list. */
function PersonRow({ name, note, cents }: { name: string; note?: string; cents: number }) {
  return (
    <li className="flex items-start justify-between gap-4 py-2">
      <div className="min-w-0">
        <p className="truncate text-sm">{name}</p>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      <span className="shrink-0 text-sm tabular-nums">{money(cents)}</span>
    </li>
  );
}

/** The people in one of the two files, with its count and total. */
function FileGroup({ title, lines }: { title: string; lines: BankFileLine[] }) {
  if (lines.length === 0) return null;
  const total = lines.reduce((sum, line) => sum + line.cents, 0);
  return (
    <div className="space-y-1.5">
      <p className="flex justify-between gap-3 text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-muted-foreground">
          {people(lines.length)} · <span className="tabular-nums">{money(total)}</span>
        </span>
      </p>
      <ul className="divide-y rounded-lg border px-4">
        {lines.map((line) => (
          <PersonRow key={line.candidateId} name={line.name} cents={line.cents} />
        ))}
      </ul>
    </div>
  );
}

/** "Already exported by Siti at 18 Oct, 14:05" for one person's earlier rows. */
const exportedLine = (rows: PayrollRow[]) => {
  const latest = rows.reduce<PayrollRow | null>(
    (best, row) => (!best || (row.bankExportedAt ?? "") > (best.bankExportedAt ?? "") ? row : best),
    null,
  );
  const at = latest?.bankExportedAt
    ? new Date(latest.bankExportedAt).toLocaleString("en-SG", { timeZone: "Asia/Singapore" })
    : "an earlier time";
  const by = `${latest?.bankExportedByName ?? "another admin"} at ${at}`;
  return latest?.bankBatch != null
    ? `Batch ${batchId(latest.bankBatch)}, exported by ${by}`
    : `Already exported by ${by}`;
};

/** Earlier-exported rows, one entry per person. */
const exportedPeople = (rows: PayrollRow[]) => {
  const byPerson = new Map<string, PayrollRow[]>();
  for (const row of exportedBefore(rows)) {
    byPerson.set(row.candidateId, [...(byPerson.get(row.candidateId) ?? []), row]);
  }
  return [...byPerson.entries()].map(([candidateId, list]) => ({
    candidateId,
    name: list[0]?.candidateName ?? "Unnamed candidate",
    cents: list.reduce((sum, row) => sum + (row.amountCents ?? 0), 0),
    line: exportedLine(list),
  }));
};

/** The company and account the bank file pays from. Saved for every admin. */
function PayerStep({ onEditingChange }: { onEditingChange: (editing: boolean) => void }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["settings"], queryFn: getSettings });
  const [draft, setDraft] = useState<{ name: string; account: string; orgId: string } | null>(null);

  const setEditing = (next: typeof draft) => {
    setDraft(next);
    onEditingChange(next !== null);
  };

  const save = useMutation({
    mutationFn: (patch: PlatformSettingsPatch) => updateSettings(patch),
    onSuccess: (settings) => {
      queryClient.setQueryData(["settings"], settings);
      setEditing(null);
      toast.success("Paying account saved.");
    },
    onError: (error: Error) => toast.error(error.message || "Could not save the paying account."),
  });

  const editButton = data && !draft && (
    <Button
      variant="outline"
      size="sm"
      onClick={() =>
        setEditing({ name: data.bankPayerName, account: data.bankPayerAccount, orgId: data.bankPayerOrgId })
      }
    >
      Edit
    </Button>
  );

  if (isLoading || !data) {
    return (
      <Step n={1} title="Paying from">
        <p className="text-sm text-muted-foreground">Loading…</p>
      </Step>
    );
  }

  if (!draft) {
    return (
      <Step n={1} title="Paying from" aside={editButton}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded-lg bg-muted/50 px-4 py-3 text-sm">
          <dt className="text-muted-foreground">Company</dt>
          <dd className="font-medium">{data.bankPayerName}</dd>
          <dt className="text-muted-foreground">Account</dt>
          <dd className="tabular-nums">{data.bankPayerAccount}</dd>
          <dt className="text-muted-foreground">Org ID</dt>
          <dd>{data.bankPayerOrgId}</dd>
        </dl>
      </Step>
    );
  }

  // Only what changed, so a save never overwrites another admin's edit to a field left alone.
  const patch: PlatformSettingsPatch = {};
  if (draft.name.trim() !== data.bankPayerName) patch.bankPayerName = draft.name;
  if (draft.account.trim() !== data.bankPayerAccount) patch.bankPayerAccount = draft.account;
  if (draft.orgId.trim() !== data.bankPayerOrgId) patch.bankPayerOrgId = draft.orgId;
  const changed = Object.keys(patch).length > 0;

  return (
    <Step n={1} title="Paying from">
      <div className="space-y-3 rounded-lg border px-4 py-3">
        <FormField label="Company name" htmlFor="payer-name">
          <Input
            id="payer-name"
            value={draft.name}
            onChange={(event) => setDraft({ ...draft, name: event.target.value })}
          />
        </FormField>
        <FormField label="Bank account number" htmlFor="payer-account" hint="Dashes are taken out.">
          <Input
            id="payer-account"
            inputMode="numeric"
            value={draft.account}
            onChange={(event) => setDraft({ ...draft, account: event.target.value })}
          />
        </FormField>
        <FormField label="Organisation ID" htmlFor="payer-org" hint="The company ID the bank gave you.">
          <Input
            id="payer-org"
            value={draft.orgId}
            onChange={(event) => setDraft({ ...draft, orgId: event.target.value })}
          />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setEditing(null)} disabled={save.isPending}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => save.mutate(patch)} disabled={!changed || save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </Step>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** A month grid to pick the payment date. Weekends and past days can't be picked. */
function DateCalendar({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const now = today();
  const [month, setMonth] = useState(() => value.slice(0, 7) || now.slice(0, 7));

  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  // Monday-led week: Sunday (0) sits in the last column.
  const blanks = (first.getUTCDay() + 6) % 7;
  const label = first.toLocaleDateString("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });

  const shift = (by: number) => {
    const next = new Date(Date.UTC(y, m - 1 + by, 1));
    setMonth(next.toISOString().slice(0, 7));
  };

  const days = Array.from({ length: daysInMonth }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);

  return (
    <div className="w-full max-w-xs rounded-lg border p-3">
      <div className="mb-2 flex items-center justify-between">
        <Button variant="ghost" size="icon" className="size-8" onClick={() => shift(-1)} aria-label="Previous month">
          <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={1.8} className="size-4" />
        </Button>
        <p className="text-sm font-medium">{label}</p>
        <Button variant="ghost" size="icon" className="size-8" onClick={() => shift(1)} aria-label="Next month">
          <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={1.8} className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((day) => (
          <span key={day} className="py-1 text-xs text-muted-foreground">
            {day}
          </span>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {days.map((day) => {
          const disabled = valueDateProblem(day, now) !== null;
          const selected = day === value;
          return (
            <button
              key={day}
              type="button"
              disabled={disabled}
              onClick={() => onChange(day)}
              className={cn(
                "h-8 rounded-md text-sm tabular-nums transition-colors",
                selected
                  ? "bg-primary font-medium text-primary-foreground"
                  : disabled
                    ? "cursor-not-allowed text-muted-foreground/40"
                    : "hover:bg-muted",
                day === now && !selected && "ring-1 ring-border",
              )}
            >
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** THE BANK UPLOAD FILE, on both payroll pages. Behind a dialog so the payment
 *  date and who is NOT in the file are seen before money moves. */
export function BankFileButton({ rows }: { rows: PayrollRow[] }) {
  const [open, setOpen] = useState(false);
  const [valueDate, setValueDate] = useState("");
  const [last, setLast] = useState<ReturnType<typeof lastBankFileDownload>>(null);
  const [understood, setUnderstood] = useState(false);
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editingPayer, setEditingPayer] = useState(false);

  // Rows an earlier file had are left out unless "Add them again" is ticked.
  const fresh = useMemo(() => rows.filter((row) => !row.bankExportedAt), [rows]);
  const earlier = useMemo(() => exportedPeople(rows), [rows]);
  const plan = useMemo(() => bankFilePlan(again ? rows : fresh), [again, rows, fresh]);
  const total = plan.lines.reduce((sum, line) => sum + line.cents, 0);
  const split = useMemo(() => splitBankFile(plan.lines), [plan.lines]);
  const everyone = useMemo(() => bankFilePlan(rows), [rows]);
  const anyReady = everyone.lines.length + everyone.skipped.length > 0;
  const dateProblem = valueDate ? valueDateProblem(valueDate) : "Pick a payment date.";

  // The default date and the last download are read when the dialog opens, not when the page loads.
  const openDialog = () => {
    setValueDate(nextMonday());
    setLast(lastBankFileDownload());
    setUnderstood(false);
    setAgain(false);
    setEditingPayer(false);
    setOpen(true);
  };

  // The server stamps the rows first and says which ones this file may pay.
  const download = async () => {
    setBusy(true);
    try {
      const ids = rowIdsFor(again ? rows : fresh, plan.lines);
      const answer = await stampBankExport(ids, again);
      const final = bankFilePlan(answer.rows);

      if (!again && answer.alreadyExported.length > 0) {
        toast.warning(
          `${exportedPeople(answer.alreadyExported).length} left out. Another admin exported them a moment ago.`,
        );
      }

      if (final.lines.length === 0) {
        toast.error("No one is left to include in the file. Reload the page to see who was exported.");
        return;
      }
      if (!answer.batches) {
        toast.error("The server needs an update before it can make the DBS and FAST files.");
        return;
      }

      try {
        await downloadBankFile(final.lines, valueDate, answer.batches, answer.payer);
      } catch {
        toast.error("The rows are marked as exported but the file did not download. Download it again.");
        return;
      }
      const numbers = [answer.batches.dbs, answer.batches.fast].filter((n) => n != null).map((n) => batchId(n));
      toast.success(`Downloaded ${numbers.length === 1 ? "batch" : "batches"} ${numbers.join(" and ")}.`);
      if (again) toast.warning("This file includes people from an earlier file. Upload only one of them.");
      setOpen(false);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not prepare the bank file.");
    } finally {
      setBusy(false);
    }
  };

  const blocker =
    plan.lines.length === 0
      ? "No one to put in the file."
      : editingPayer
        ? "Save or cancel the paying account first."
        : dateProblem
          ? dateProblem
          : !understood
            ? "Tick the check in step 4 to continue."
            : null;

  return (
    <>
      <Button onClick={openDialog} disabled={!anyReady}>
        <HugeiconsIcon icon={BankIcon} strokeWidth={1.5} className="size-4" />
        Download bank file
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Download bank file</DialogTitle>
            <DialogDescription>
              You get one zip with a DBS file and a FAST file, each as CSV and Excel. Send it to
              accounts to upload to the bank. Mark people as paid here once accounts confirm.
            </DialogDescription>
          </DialogHeader>

          <div className="max-h-[65vh] space-y-6 overflow-y-auto px-6 pb-6">
            <PayerStep onEditingChange={setEditingPayer} />

            <hr />

            <Step n={2} title="Payment date">
              <p className="text-sm">
                {valueDate ? (
                  <span className="font-medium">{longDate(valueDate)}</span>
                ) : (
                  <span className="text-muted-foreground">No date picked</span>
                )}
                <span className="text-muted-foreground"> · the day the money reaches their bank</span>
              </p>
              <DateCalendar value={valueDate} onChange={setValueDate} />
              <p className="text-xs text-muted-foreground">
                Set to next Monday. If it&apos;s a public holiday, pick the next working day.
              </p>
            </Step>

            <hr />

            <Step
              n={3}
              title="Who gets paid"
              aside={
                <span className="text-sm text-muted-foreground">
                  {people(plan.lines.length)} ·{" "}
                  <span className="font-semibold text-foreground tabular-nums">{money(total)}</span>
                </span>
              }
            >
              {plan.lines.length > 0 ? (
                <div className="space-y-4">
                  <FileGroup title="DBS file (DBS and POSB accounts)" lines={split.dbs} />
                  <FileGroup title="FAST file (other banks)" lines={split.fast} />
                </div>
              ) : (
                <p className="rounded-lg border px-4 py-3 text-sm text-muted-foreground">
                  No one can go in the file right now.
                </p>
              )}

              {plan.skipped.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 dark:border-amber-800 dark:bg-amber-950/40">
                  <p className="text-sm font-medium">Not in the file: pay these yourself</p>
                  <ul className="divide-y divide-amber-200 dark:divide-amber-900">
                    {plan.skipped.map((person) => (
                      <PersonRow
                        key={person.candidateId}
                        name={person.name}
                        note={person.reason}
                        cents={person.cents}
                      />
                    ))}
                  </ul>
                </div>
              )}

              {earlier.length > 0 && (
                <div className="space-y-1.5 rounded-lg border bg-muted/50 px-4 py-3">
                  <p className="text-sm font-medium">Already in an earlier file</p>
                  <p className="text-xs text-muted-foreground">
                    {again ? "They will be added to this file too." : "Left out, so they aren't paid twice."}
                  </p>
                  <ul className="divide-y">
                    {earlier.map((person) => (
                      <PersonRow
                        key={person.candidateId}
                        name={person.name}
                        note={person.line}
                        cents={person.cents}
                      />
                    ))}
                  </ul>
                  <label className="flex items-start gap-2 pt-1 text-sm">
                    <input
                      type="checkbox"
                      className="mt-0.5 size-4 accent-primary"
                      checked={again}
                      onChange={(event) => setAgain(event.target.checked)}
                    />
                    Add them again. Only if that file was never sent to accounts.
                  </label>
                </div>
              )}
            </Step>

            <hr />

            <Step n={4} title="Check before you download">
              <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
                <div className="flex gap-2 text-sm">
                  <HugeiconsIcon
                    icon={Alert02Icon}
                    strokeWidth={1.8}
                    className="mt-0.5 size-4 shrink-0 text-destructive"
                  />
                  <p className="text-muted-foreground">
                    {last
                      ? `You last downloaded a file on ${when(last.at)} (${people(last.people)}, ${money(last.cents)}). If it was sent to accounts, the same people could be paid twice.`
                      : "You haven't downloaded a file in this browser. Another admin may have, so check before you send it."}
                  </p>
                </div>
                <label className="flex items-start gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 accent-primary"
                    checked={understood}
                    onChange={(event) => setUnderstood(event.target.checked)}
                  />
                  I checked. No one here was in a file already sent to accounts.
                </label>
              </div>
            </Step>
          </div>

          <DialogFooter className="items-center justify-between">
            <p className="text-xs text-muted-foreground">{blocker ?? ""}</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button disabled={busy || blocker !== null} onClick={download}>
                <HugeiconsIcon icon={BankIcon} strokeWidth={1.5} className="size-4" />
                {busy ? "Preparing…" : again ? "Download again" : "Download file"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
