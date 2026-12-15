"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  BuildingIcon,
  Edit02Icon,
  Link01Icon,
  Search01Icon,
  Shield01Icon,
  UserGroupIcon,
} from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogBody, FormField, FormNote } from "@/components/dashboard/form";
import { EmptyState, PageHeader, TableShell, TableSkeleton } from "@/components/dashboard/data-views";
import {
  FEE_BOUNDS,
  listCompanies,
  listCompanyGroups,
  updateCompanyFees,
  updateCompanyGroup,
  updateCompanyAccess,
  ACCESS_SECTIONS,
  type AccessRole,
  type AdminCompaniesResponse,
  type AdminCompany,
  type RoleAccess,
} from "@/lib/companies";
import { coins, money } from "@/lib/format";
import { NewCompanyDialog } from "./new-company-dialog";
import { TeamDialog } from "./team-dialog";

type Defaults = AdminCompaniesResponse["defaults"];

/** The platform fee a company falls back to when it has none of its own. */
const defaultFee = (company: AdminCompany, defaults: Defaults) =>
  company.isAgency ? defaults.agencyFeeCents : defaults.placementFeeCents;

/** Every company, its fees and its team. Staff can also set up a new company here. */
export default function CompaniesPage() {
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<AdminCompany | null>(null);
  const [team, setTeam] = useState<AdminCompany | null>(null);
  // A company to link, or "new" to pick both.
  const [linking, setLinking] = useState<LinkTarget | "new" | null>(null);
  const [access, setAccess] = useState<AdminCompany | null>(null);
  const [creating, setCreating] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["companies", search.trim()],
    queryFn: () => listCompanies(search),
    placeholderData: keepPreviousData,
  });
  const companies = data?.companies ?? [];
  const defaults = data?.defaults;

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="Companies"
        description="Set up a company, add people to it, and set its own fees. A blank fee uses the platform fee. Fee changes only apply to new listings."
      >
        <Button size="sm" onClick={() => setCreating(true)}>
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
          New company
        </Button>
      </PageHeader>

      <LinkedCompanies onLink={(company) => setLinking(company ?? "new")} />

      <div className="relative max-w-sm">
        <HugeiconsIcon
          icon={Search01Icon}
          strokeWidth={2}
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name or UEN"
          className="pl-9"
        />
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <TableSkeleton />
          ) : isError || !defaults ? (
            <EmptyState icon={BuildingIcon} message="Could not load the companies. Try again." />
          ) : companies.length === 0 ? (
            <EmptyState icon={BuildingIcon} message="No companies found." />
          ) : (
            <TableShell
              headers={["Company", "Status", "Coins", "Fee per hour", "Urgent fee per hour", ""]}
              widths={["w-[28%]", "w-[10%]", "w-[10%]", "w-[15%]", "w-[15%]", "w-[22%]"]}
            >
              {companies.map((company) => (
                <tr key={company.id} className="align-middle">
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">
                        {company.name}
                        {company.isAgency && (
                          <span className="ml-1.5 text-xs text-muted-foreground">(Agency)</span>
                        )}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {company.uen} · {company.employers} login{company.employers === 1 ? "" : "s"}
                      </span>
                      {!!company.linkedWith?.length && (
                        <span className="truncate text-xs text-muted-foreground">
                          Linked with {company.linkedWith.map((c) => c.name).join(", ")}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs capitalize">{company.verificationStatus}</td>
                  <td className="px-4 py-3 text-xs tabular-nums">{coins(company.coinBalance)}</td>
                  <td className="px-4 py-3">
                    <FeeCell own={company.feePerHourCents} fallback={defaultFee(company, defaults)} />
                  </td>
                  <td className="px-4 py-3">
                    <FeeCell own={company.urgentFeePerHourCents} fallback={defaults.urgentFeeCents} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button variant="outline" size="xs" onClick={() => setTeam(company)}>
                        <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} />
                        Team
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => setLinking(company)}>
                        <HugeiconsIcon icon={Link01Icon} strokeWidth={2} />
                        Link
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => setAccess(company)}>
                        <HugeiconsIcon icon={Shield01Icon} strokeWidth={2} />
                        Access
                      </Button>
                      <Button variant="outline" size="xs" onClick={() => setEditing(company)}>
                        <HugeiconsIcon icon={Edit02Icon} strokeWidth={2} />
                        Edit fees
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </TableShell>
          )}
        </CardContent>
      </Card>

      {editing && defaults && (
        <EditFeesDialog company={editing} defaults={defaults} onClose={() => setEditing(null)} />
      )}
      {team && <TeamDialog company={team} onClose={() => setTeam(null)} />}
      {linking && (
        <LinkDialog company={linking === "new" ? undefined : linking} onClose={() => setLinking(null)} />
      )}
      {access && <AccessDialog company={access} onClose={() => setAccess(null)} />}
      {creating && <NewCompanyDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

const ROLES: Array<{ key: AccessRole; label: string }> = [
  { key: "leader", label: "Team leader" },
  { key: "member", label: "Member" },
];

/** What team leaders and members can see. Ticked = on. Master admins always see everything. */
function AccessDialog({ company, onClose }: { company: AdminCompany; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [hidden, setHidden] = useState<RoleAccess>(() => ({
    leader: company.roleAccess?.leader ?? [],
    member: company.roleAccess?.member ?? [],
  }));

  const toggle = (role: AccessRole, key: string) =>
    setHidden((was) => ({
      ...was,
      [role]: was[role].includes(key) ? was[role].filter((k) => k !== key) : [...was[role], key],
    }));

  const save = useMutation({
    mutationFn: () => updateCompanyAccess(company.id, hidden),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["companies"] });
      toast.success(`Access saved for ${company.name}.`);
      onClose();
    },
    onError: (error: Error) => toast.error(error.message || "Could not save. Try again."),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Access for {company.name}</DialogTitle>
          <DialogDescription>
            Untick a section to hide it from that role. Master admins always see everything.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          <div className="max-h-[60vh] overflow-y-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-background">
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">Section</th>
                  {ROLES.map((role) => (
                    <th key={role.key} className="w-24 px-2 py-2 text-center font-medium">
                      {role.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ACCESS_SECTIONS.map((section) => (
                  <tr key={section.key} className="border-b last:border-0">
                    <td className="px-3 py-2">
                      <div className="font-medium">{section.label}</div>
                      <div className="text-xs text-muted-foreground">{section.hint}</div>
                    </td>
                    {ROLES.map((role) => (
                      <td key={role.key} className="px-2 py-2 text-center">
                        <input
                          type="checkbox"
                          className="size-4 cursor-pointer accent-primary"
                          aria-label={`${section.label} for ${role.label}`}
                          checked={!hidden[role.key].includes(section.key)}
                          onChange={() => toggle(role.key, section.key)}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <FormNote>
            Hiding a section never gives anyone extra powers. Top ups, invoices and adding master admins always stay
            with master admins.
          </FormNote>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type LinkTarget = { id: string; name: string; linkedWith?: Array<{ id: string; name: string }> };

/** Search box with a short list of matching companies to pick from. */
function CompanySearch({
  label,
  exclude,
  pick,
  onPick,
  autoFocus,
}: {
  label: string;
  exclude: string[];
  pick: AdminCompany | null;
  onPick: (company: AdminCompany) => void;
  autoFocus?: boolean;
}) {
  const [search, setSearch] = useState("");
  const { data } = useQuery({
    queryKey: ["companies", search.trim()],
    queryFn: () => listCompanies(search),
    enabled: search.trim().length >= 2,
  });
  const options = (data?.companies ?? []).filter((c) => !exclude.includes(c.id));

  return (
    <>
      <FormField label={label} hint={pick ? `Picked: ${pick.name}` : "Search by name or UEN."}>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. MCI" autoFocus={autoFocus} />
      </FormField>
      {options.length > 0 && (
        <div className="flex max-h-40 flex-col overflow-y-auto rounded-md border">
          {options.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => onPick(c)}
              className={`px-3 py-2 text-left text-sm hover:bg-muted ${pick?.id === c.id ? "bg-muted font-medium" : ""}`}
            >
              {c.name}
              <span className="ml-2 text-xs text-muted-foreground">{c.uen}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** Links two companies so their master admins can switch between them on the web.
 *  With no company given, staff pick both. */
function LinkDialog({ company, onClose }: { company?: LinkTarget; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [first, setFirst] = useState<AdminCompany | null>(null);
  const [pick, setPick] = useState<AdminCompany | null>(null);
  const source: LinkTarget | null = company ?? first;
  const linked = source?.linkedWith ?? [];

  const save = useMutation({
    // Already in a group: the picked company joins it. Otherwise this one joins the picked company.
    mutationFn: (linkTo: string | null) =>
      linkTo && linked.length > 0 ? updateCompanyGroup(linkTo, source!.id) : updateCompanyGroup(source!.id, linkTo),
    onSuccess: (_row, linkTo) => {
      queryClient.invalidateQueries({ queryKey: ["companies"] });
      queryClient.invalidateQueries({ queryKey: ["company-groups"] });
      toast.success(
        linkTo
          ? `${source!.name} and ${pick?.name ?? "the other company"} are now linked.`
          : `${source!.name} is no longer linked.`,
      );
      onClose();
    },
    onError: (error: Error) => toast.error(error.message || "Could not save. Try again."),
  });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{company ? `Link ${company.name}` : "Link two companies"}</DialogTitle>
          <DialogDescription>
            Master admins of linked companies can switch between them on the web. Each company keeps its own jobs,
            coins and invoices.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {!company && (
            <CompanySearch
              label="First company"
              exclude={pick ? [pick.id] : []}
              pick={first}
              onPick={setFirst}
              autoFocus
            />
          )}
          {linked.length > 0 && <FormNote>Linked with {linked.map((c) => c.name).join(", ")}.</FormNote>}
          <CompanySearch
            label={company ? "Link with" : "Second company"}
            exclude={[...(source ? [source.id] : []), ...linked.map((l) => l.id)]}
            pick={pick}
            onPick={setPick}
            autoFocus={Boolean(company)}
          />
        </DialogBody>

        <DialogFooter>
          {company && linked.length > 0 && (
            <Button variant="outline" size="sm" onClick={() => save.mutate(null)} disabled={save.isPending}>
              Unlink
            </Button>
          )}
          <Button
            size="sm"
            onClick={() => pick && save.mutate(pick.id)}
            disabled={!source || !pick || save.isPending}
          >
            {save.isPending ? "Saving…" : pick ? `Link with ${pick.name}` : "Link"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Every set of linked companies, with a way to add, remove and start new links. */
function LinkedCompanies({ onLink }: { onLink: (company?: LinkTarget) => void }) {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ["company-groups"], queryFn: listCompanyGroups });
  const groups = data?.groups ?? [];

  const unlink = useMutation({
    mutationFn: (company: { id: string; name: string }) => updateCompanyGroup(company.id, null),
    onSuccess: (_row, company) => {
      queryClient.invalidateQueries({ queryKey: ["companies"] });
      queryClient.invalidateQueries({ queryKey: ["company-groups"] });
      toast.success(`${company.name} is no longer linked.`);
    },
    onError: (error: Error) => toast.error(error.message || "Could not unlink. Try again."),
  });

  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium">Linked companies</p>
            <p className="text-xs text-muted-foreground">
              Master admins of linked companies can switch between them on the website. Each keeps its own jobs, coins
              and invoices.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => onLink()}>
            <HugeiconsIcon icon={Link01Icon} strokeWidth={2} />
            Link two companies
          </Button>
        </div>

        {isLoading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : groups.length === 0 ? (
          <p className="text-xs text-muted-foreground">No companies are linked yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {groups.map((group) => (
              <li key={group.id} className="flex flex-wrap items-center gap-2 rounded-md border px-3 py-2">
                {group.companies.map((c) => (
                  <span key={c.id} className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs">
                    {c.name}
                    <button
                      type="button"
                      aria-label={`Unlink ${c.name}`}
                      title={`Unlink ${c.name}`}
                      disabled={unlink.isPending}
                      onClick={() => {
                        if (window.confirm(`Unlink ${c.name}? Its master admins can no longer switch to the others.`))
                          unlink.mutate(c);
                      }}
                      className="ml-0.5 text-muted-foreground hover:text-destructive"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    const [main, ...rest] = group.companies;
                    onLink({ id: main.id, name: main.name, linkedWith: rest });
                  }}
                >
                  <HugeiconsIcon icon={Add01Icon} strokeWidth={2} />
                  Add company
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function FeeCell({ own, fallback }: { own: number | null; fallback: number }) {
  if (own === null) {
    return <span className="text-xs text-muted-foreground tabular-nums">{money(fallback)} (default)</span>;
  }
  return <span className="text-xs font-medium tabular-nums">{money(own)}</span>;
}

/** Blank means "use the default". Otherwise a whole number of cents in range. */
function parseFee(text: string): { cents: number | null; problem: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { cents: null, problem: null };
  const cents = Number(trimmed);
  if (!Number.isInteger(cents) || cents < FEE_BOUNDS.min || cents > FEE_BOUNDS.max) {
    return { cents: null, problem: `Enter whole cents from ${FEE_BOUNDS.min} to ${FEE_BOUNDS.max}.` };
  }
  return { cents, problem: null };
}

function EditFeesDialog({
  company,
  defaults,
  onClose,
}: {
  company: AdminCompany;
  defaults: Defaults;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [fee, setFee] = useState(company.feePerHourCents?.toString() ?? "");
  const [urgent, setUrgent] = useState(company.urgentFeePerHourCents?.toString() ?? "");

  const feeParsed = parseFee(fee);
  const urgentParsed = parseFee(urgent);
  const hasProblem = !!feeParsed.problem || !!urgentParsed.problem;

  const save = useMutation({
    mutationFn: () =>
      updateCompanyFees(company.id, {
        feePerHourCents: feeParsed.cents,
        urgentFeePerHourCents: urgentParsed.cents,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["companies"] });
      toast.success(`Fees saved for ${company.name}.`);
      onClose();
    },
    onError: (error: Error) => toast.error(error.message || "Could not save the fees. Try again."),
  });

  const fallback = defaultFee(company, defaults);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Fees for {company.name}</DialogTitle>
          <DialogDescription>In cents per hour of shift. Leave blank to use the default.</DialogDescription>
        </DialogHeader>

        <DialogBody>
          <FormField
            label="Fee per hour"
            error={feeParsed.problem}
            hint={`Default: ${fallback} cents (${money(fallback)})${company.isAgency ? ", the agency fee" : ""}.`}
          >
            <Input
              inputMode="numeric"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              placeholder={String(fallback)}
              autoFocus
            />
          </FormField>
          <FormField
            label="Urgent fee per hour"
            error={urgentParsed.problem}
            hint={`Added on top for urgent listings. Default: ${defaults.urgentFeeCents} cents (${money(defaults.urgentFeeCents)}).`}
          >
            <Input
              inputMode="numeric"
              value={urgent}
              onChange={(e) => setUrgent(e.target.value)}
              placeholder={String(defaults.urgentFeeCents)}
            />
          </FormField>
          <FormNote>Only new listings use these fees. Listings already posted keep their old rate.</FormNote>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={hasProblem || save.isPending}>
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
