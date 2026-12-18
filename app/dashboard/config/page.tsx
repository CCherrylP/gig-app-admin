"use client";

import { useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Alert02Icon,
  Cancel01Icon,
  Clock01Icon,
  Coins01Icon,
  Link01Icon,
  UserAdd01Icon,
} from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/dashboard/data-views";
import { selectClass } from "@/components/dashboard/form";
import {
  BOUNDS,
  LINK_BASE_MAX,
  MIN_CAP_MINUTES,
  capLabel,
  getSettings,
  toHours,
  toMinutes,
  updateSettings,
  type PlatformSettings,
  type PlatformSettingsPatch,
} from "@/lib/settings";
import { dateTime, money } from "@/lib/format";
import { cn } from "@/lib/utils";

// The decisions that are not about one row.
//
// Everything else an admin decides on this platform is about a single thing —
// whether a certificate is real, whether a business exists — and belongs on the
// queue where that decision gets made. What is here is different: it applies to
// everybody at once, and every number on this page was once a constant compiled
// into two codebases, which meant changing one needed an App Store release and a
// week of two answers being live.
//
// TWO GROUPS, AND THEY ARE NOT THE SAME KIND OF SETTING, which is why the page
// says so rather than showing five boxes in a row:
//
//   money   prices the NEXT invoice and the NEXT shift posted. Nothing already
//           written down moves.
//   hours   refuses the NEXT booking anybody attempts. Nothing already booked
//           moves either — a cap that cancelled somebody's Saturday would be a
//           worse outcome than the week it was meant to prevent.

/** The plain integer settings. `roleTypeCaps` is deliberately NOT one of these:
 *  it is a map, it is edited as rows, and folding it into the same loop would
 *  mean a field whose "value" is an object pretending to be a number. */
type NumericKey = Exclude<
  keyof PlatformSettingsPatch,
  | "roleTypeCaps"
  | "referralLinkBase"
  | "freeTopUpOn"
  // Edited in the payroll bank file dialog, not here.
  | "bankPayerOrgId"
  | "bankPayerAccount"
  | "bankPayerName"
>;

const FIELDS: {
  key: NumericKey;
  group: "money" | "topup" | "hours" | "referral";
  label: string;
  help: string;
  /** What sits beside the box. The unit somebody TYPES, which for the caps is
   *  hours even though the wire and the database are in minutes. */
  unit: string;
  /** Typed → stored. Identity for the money fields; hours to minutes for the
   *  caps, which is the only conversion on this page. */
  toStored: (typed: number) => number;
  /** Stored → typed, the same conversion backwards. */
  toTyped: (stored: number) => number;
  /** How the stored value reads back as a sentence. */
  format: (stored: number) => string;
  /** The API's own rule, repeated so the form can refuse before a round trip
   *  rather than after one. Returns the sentence to show, or null. The API is
   *  the authority — this exists to explain the rule, not to be it. */
  invalid: (stored: number) => string | null;
  /** For the number input. Hours are typed in halves; cents are not. */
  step?: string;
}[] = [
  {
    key: "coinPriceCents",
    group: "money",
    label: "Coin price",
    help: "The price of one coin, in cents. It is the same for every company, with no packs, bonus coins or negotiated rates. Shift wages are also converted into coins at this price, so changing it affects both. Balances that companies have already paid for do not change.",
    unit: "cents",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) => `${money(value)} per coin`,
    invalid: (value) => boundsError("coinPriceCents", value),
  },
  {
    key: "placementFeeCents",
    group: "money",
    label: "Platform fee",
    help: "A flat charge per hour of every shift created. It is set in money, not coins, so it does not change when the coin price changes. It is flat rather than a percentage of wages, so employers who pay more are not charged more.",
    unit: "cents / hour",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) =>
      value === 0
        ? "No platform fee, free to post"
        : `${money(value)} per hour of shift`,
    invalid: (value) => boundsError("placementFeeCents", value),
  },
  {
    key: "agencyFeeCents",
    group: "money",
    label: "Agency platform fee",
    help: "The platform fee for employment agencies, used instead of the fee above. Urgent listings still add the urgent fee.",
    unit: "cents / hour",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) =>
      value === 0
        ? "No platform fee for agencies"
        : `${money(value)} per hour of shift`,
    invalid: (value) => boundsError("agencyFeeCents", value),
  },
  {
    key: "urgentFeeCents",
    group: "money",
    label: "Urgent fee",
    help: "Added per hour on top of the platform fee when a listing is marked urgent. A company can have its own fees under Companies.",
    unit: "cents / hour",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) =>
      value === 0
        ? "Urgent listings cost nothing extra"
        : `${money(value)} extra per hour of shift`,
    invalid: (value) => boundsError("urgentFeeCents", value),
  },
  {
    key: "invoiceTermsDays",
    group: "money",
    label: "Invoice terms",
    help: "The number of days a company has to pay an invoiced top-up. This is not credit. Coins are only added after payment, so this sets the payment due date.",
    unit: "days",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) => `Due ${value} day${value === 1 ? "" : "s"} after issue`,
    invalid: (value) => boundsError("invoiceTermsDays", value),
  },
  {
    key: "freeTopUpBelowCoins",
    group: "topup",
    label: "Top up when below",
    help: "When someone presses Post job and the company balance is under this, free coins are added first. They are also added when the balance is too low for the job.",
    unit: "coins",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) => `Under ${value.toLocaleString("en-SG")} coins`,
    invalid: (value) => boundsError("freeTopUpBelowCoins", value),
  },
  {
    key: "freeTopUpCoins",
    group: "topup",
    label: "Free top-up amount",
    help: "How many coins each free top-up adds. If one is not enough for the job, it repeats until the balance is enough.",
    unit: "coins",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) => `${value.toLocaleString("en-SG")} coins each time`,
    invalid: (value) => boundsError("freeTopUpCoins", value),
  },
  {
    key: "maxDailyMinutes",
    group: "hours",
    label: "Maximum hours per day",
    help: "Counts the paid hours of all of a person's bookings on one calendar day (booked time minus unpaid breaks). An overnight shift counts on the day it starts. The default is 12 hours, as set by the Employment Act.",
    unit: "hours a day",
    toStored: toMinutes,
    toTyped: toHours,
    format: (minutes) =>
      minutes === 0
        ? "No daily limit. Any length of day can be booked."
        : `${capLabel(minutes)} in one day`,
    invalid: (minutes) => capError("maxDailyMinutes", minutes),
    step: "0.5",
  },
  {
    key: "maxWeeklyMinutes",
    group: "hours",
    label: "Maximum hours per week",
    help: "Monday to Sunday, Singapore time. This catches long runs of shifts that pass the daily limit, such as six 12-hour shifts in a row. The default is 44 hours, as set by the Employment Act.",
    unit: "hours a week",
    toStored: toMinutes,
    toTyped: toHours,
    format: (minutes) =>
      minutes === 0
        ? "No weekly limit"
        : `${capLabel(minutes)} in one week`,
    invalid: (minutes) => capError("maxWeeklyMinutes", minutes),
    step: "0.5",
  },
  // The % referral rates are gone: every referral now pays $1 per paid hour (set in the API).
  {
    key: "referralMonths",
    group: "referral",
    label: "Referral length",
    help: "How long a referral earns, from the day it starts. Changes apply to new referrals only. Existing referrals keep their end date.",
    unit: "months",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) => `${value} month${value === 1 ? "" : "s"}`,
    invalid: (value) => boundsError("referralMonths", value),
  },
  {
    key: "referralActiveDays",
    group: "referral",
    label: "Active candidate rule",
    help: "A candidate referrer only earns if they completed a shift of their own within this many days. Staff always earn.",
    unit: "days",
    toStored: (typed) => typed,
    toTyped: (stored) => stored,
    format: (value) => `Worked in the last ${value} day${value === 1 ? "" : "s"}`,
    invalid: (value) => boundsError("referralActiveDays", value),
  },
];

/** Hours-as-typed for a per-kind cap row, keyed by industry id. */
type CapDraft = Record<string, string>;

export default function ConfigPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["settings"],
    queryFn: getSettings,
  });

  // Only the fields somebody has actually typed in. Sending the whole row back
  // would mean a reviewer changing the terms could silently revert a coin price
  // another admin set while this page was open.
  const [draft, setDraft] = useState<Partial<Record<NumericKey, string>>>({});

  // NULL MEANS UNTOUCHED, which an empty object cannot say: `{}` is a real
  // instruction here — "no per-kind caps at all" — and the API takes the whole
  // map rather than merging, so the two have to be told apart or opening this
  // page and saving something else would delete every per-kind cap.
  const [caps, setCaps] = useState<CapDraft | null>(null);

  // Referral link base as typed. Null means untouched.
  const [link, setLink] = useState<string | null>(null);

  // Free top-up switch as picked. Null means untouched.
  const [freeOn, setFreeOn] = useState<boolean | null>(null);

  const mutation = useMutation({
    mutationFn: (patch: PlatformSettingsPatch) => updateSettings(patch),
    onSuccess: (settings) => {
      queryClient.setQueryData(["settings"], settings);
      setDraft({});
      setCaps(null);
      setLink(null);
      setFreeOn(null);
      toast.success("Platform settings updated.");
    },
    onError: (error: Error) => {
      toast.error(error.message || "Could not save the settings.");
    },
  });

  if (isLoading || !data) {
    return (
      <div className="flex flex-col gap-6 p-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-4 w-96" />
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-52 rounded-xl" />
          ))}
        </div>
      </div>
    );
  }

  const patch = buildPatch(draft, caps, link, data);
  if (freeOn !== null && freeOn !== data.freeTopUpOn) patch.freeTopUpOn = freeOn;
  const linkInvalid = link === null ? null : linkError(link);
  const errors = FIELDS.map((field) => storedFrom(draft, field))
    .map((value, i) => (value === null ? null : FIELDS[i].invalid(value)))
    .filter(Boolean);

  const capErrors = caps
    ? Object.values(caps).filter((typed) => {
        if (typed.trim() === "") return true;
        const minutes = toMinutes(Number(typed));
        return !Number.isFinite(minutes) || capError("maxWeeklyMinutes", minutes) !== null;
      })
    : [];

  const dirty = Object.keys(patch).length > 0;
  const blocked = errors.length > 0 || capErrors.length > 0 || linkInvalid !== null;

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="Settings"
        description="Prices, free top-up, hours limits and referral rates for the whole platform."
      />

      {/* --- money ------------------------------------------------------- */}

      <SectionHeading title="Prices" description="Used for the next invoice and the next job posted." />

      <Note tone="amber">
        Changes only apply from now on. Invoices and jobs that already exist keep
        their old prices.
      </Note>

      <div className="grid gap-4 lg:grid-cols-3">
        {FIELDS.filter((field) => field.group === "money").map((field) => (
          <SettingCard
            key={field.key}
            field={field}
            data={data}
            draft={draft}
            onChange={(value) =>
              setDraft((d) => ({ ...d, [field.key]: value }))
            }
          />
        ))}
      </div>

      {/* --- free top-up ------------------------------------------------- */}

      <SectionHeading
        title="Free top-up"
        description="Adds free coins to a company when someone presses Post job."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        <FreeTopUpCard
          current={data.freeTopUpOn}
          picked={freeOn}
          onChange={setFreeOn}
        />
        {FIELDS.filter((field) => field.group === "topup").map((field) => (
          <SettingCard
            key={field.key}
            field={field}
            data={data}
            draft={draft}
            onChange={(value) =>
              setDraft((d) => ({ ...d, [field.key]: value }))
            }
          />
        ))}
      </div>

      {/* --- hours ------------------------------------------------------- */}

      <SectionHeading title="Hours limits" description="The maximum hours one person can work." />

      <Note tone="amber">
        A new limit only applies to new bookings. Existing bookings are not
        affected. Set a limit to <span className="font-medium">0</span> to turn it off.
      </Note>

      <div className="grid gap-4 lg:grid-cols-2">
        {FIELDS.filter((field) => field.group === "hours").map((field) => (
          <SettingCard
            key={field.key}
            field={field}
            data={data}
            draft={draft}
            onChange={(value) =>
              setDraft((d) => ({ ...d, [field.key]: value }))
            }
          />
        ))}
      </div>

      <RoleTypeCaps
        settings={data}
        caps={caps ?? toCapDraft(data.roleTypeCaps)}
        onChange={setCaps}
      />

      {/* --- referrals --------------------------------------------------- */}

      <SectionHeading title="Referrals" description="What referrers earn, and for how long." />

      <Note tone="amber">
        Every referrer earns $1 for each hour the referred worker is paid for. This
        is the same for candidates, TA, BD and agencies. Candidates and staff get
        coins (1 coin = 1 cent), cashed out by an admin. Agencies get cash. A new
        referral length only applies to new referrals.
      </Note>

      <div className="grid gap-4 lg:grid-cols-3">
        {FIELDS.filter((field) => field.group === "referral").map((field) => (
          <SettingCard
            key={field.key}
            field={field}
            data={data}
            draft={draft}
            onChange={(value) =>
              setDraft((d) => ({ ...d, [field.key]: value }))
            }
          />
        ))}
        <LinkBaseCard
          current={data.referralLinkBase}
          typed={link}
          error={linkInvalid}
          onChange={setLink}
        />
      </div>

      {/* --- saving ------------------------------------------------------ */}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
        <p className="text-xs text-muted-foreground">
          Last changed {dateTime(data.updatedAt)}
          {data.updatedById ? "" : " (never edited from this dashboard)"}
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={!dirty || mutation.isPending}
            onClick={() => {
              setDraft({});
              setCaps(null);
              setLink(null);
              setFreeOn(null);
            }}
          >
            Discard
          </Button>
          <Button
            size="sm"
            disabled={!dirty || blocked || mutation.isPending}
            onClick={() => mutation.mutate(patch)}
          >
            {mutation.isPending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>
    </div>
  );
}

function SectionHeading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 border-t pt-5">
      <h2 className="font-heading text-lg font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function Note({
  tone,
  children,
}: {
  tone: "amber";
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl border p-4 text-sm",
        tone === "amber" &&
          "border-amber-500/30 bg-amber-50 text-amber-900 dark:bg-amber-900/15 dark:text-amber-200",
      )}
    >
      <HugeiconsIcon
        icon={Alert02Icon}
        strokeWidth={2}
        className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400"
      />
      <p>{children}</p>
    </div>
  );
}

function SettingCard({
  field,
  data,
  draft,
  onChange,
}: {
  field: (typeof FIELDS)[number];
  data: PlatformSettings;
  draft: Partial<Record<NumericKey, string>>;
  onChange: (value: string) => void;
}) {
  const current = data[field.key];
  const typed = draft[field.key];
  const value = typed ?? String(field.toTyped(current));

  const stored = storedFrom(draft, field);
  const error = stored === null ? null : field.invalid(stored);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardDescription>{field.label}</CardDescription>
          <HugeiconsIcon
            icon={
              field.group === "hours"
                ? Clock01Icon
                : field.group === "referral"
                  ? UserAdd01Icon
                  : Coins01Icon
            }
            strokeWidth={1.5}
            className={cn(
              "size-5",
              field.group === "hours" ? "text-amber-600 dark:text-amber-400" : "text-primary",
            )}
          />
        </div>
        <CardTitle className="text-lg font-semibold">
          {field.format(current)}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-xs leading-relaxed text-muted-foreground">{field.help}</p>
        <div className="flex items-center gap-2">
          <Input
            type="number"
            inputMode="decimal"
            value={value}
            step={field.step}
            aria-invalid={!!error}
            onChange={(e) => onChange(e.target.value)}
            className="h-9 w-32 tabular-nums"
          />
          <span className="text-xs text-muted-foreground">{field.unit}</span>
        </div>
        <p
          className={
            error
              ? "text-xs font-medium text-destructive"
              : "text-xs text-muted-foreground"
          }
        >
          {error ?? allowedText(field)}
        </p>
      </CardContent>
    </Card>
  );
}

/** The on/off switch for the free top-up. */
function FreeTopUpCard({
  current,
  picked,
  onChange,
}: {
  current: boolean;
  picked: boolean | null;
  onChange: (value: boolean) => void;
}) {
  const value = picked ?? current;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardDescription>Free top-up</CardDescription>
          <HugeiconsIcon
            icon={Coins01Icon}
            strokeWidth={1.5}
            className="size-5 text-primary"
          />
        </div>
        <CardTitle className="text-lg font-semibold">
          {current ? "On" : "Off"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          When on, companies never need to buy coins to post a job. Free coins
          show as &quot;Free top-up&quot; in their coin history and last a year.
        </p>
        <select
          value={value ? "on" : "off"}
          onChange={(e) => onChange(e.target.value === "on")}
          className={cn(selectClass, "sm:w-32")}
        >
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
      </CardContent>
    </Card>
  );
}

/** The web address shared referral links are built on. */
function LinkBaseCard({
  current,
  typed,
  error,
  onChange,
}: {
  current: string | null;
  typed: string | null;
  error: string | null;
  onChange: (value: string) => void;
}) {
  const value = typed ?? current ?? "";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardDescription>Referral link</CardDescription>
          <HugeiconsIcon
            icon={Link01Icon}
            strokeWidth={1.5}
            className="size-5 text-primary"
          />
        </div>
        <CardTitle className="truncate text-lg font-semibold">
          {current ? `${current}/r/CODE` : "Code only, no link"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-xs leading-relaxed text-muted-foreground">
          The web address people share. Each link is this address, then /r/,
          then their code. Leave it empty to share the code only.
        </p>
        <Input
          type="url"
          inputMode="url"
          placeholder="https://adhoc.sg"
          value={value}
          aria-invalid={!!error}
          onChange={(e) => onChange(e.target.value)}
          className="h-9"
        />
        <p
          className={
            error
              ? "text-xs font-medium text-destructive"
              : "text-xs text-muted-foreground"
          }
        >
          {error ?? "Must start with https://"}
        </p>
      </CardContent>
    </Card>
  );
}

/** Weekly caps for one kind of work.
 *
 *  THE KEYS COME FROM THE BOARD, never a text box, and that is the whole design
 *  of this control. `roleTypeCaps` is keyed on the industry id a role carries,
 *  and a cap filed under 'warehouse' when every role says 'warehouse-logistics'
 *  enforces nothing while looking exactly like one that works — the kind of
 *  mistake nobody finds for months. So the picker offers the ids the roles
 *  themselves report, with their counts. */
function RoleTypeCaps({
  settings,
  caps,
  onChange,
}: {
  settings: PlatformSettings;
  caps: CapDraft;
  onChange: (caps: CapDraft) => void;
}) {
  const [adding, setAdding] = useState("");

  const capped = Object.keys(caps);
  const available = settings.roleTypes.filter(
    (type) => !capped.includes(type.industryId),
  );

  const rolesFor = (industryId: string) =>
    settings.roleTypes.find((type) => type.industryId === industryId)?.roles ?? 0;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Weekly limit by type of work</CardTitle>
          <HugeiconsIcon
            icon={Clock01Icon}
            strokeWidth={1.5}
            className="size-5 text-amber-600 dark:text-amber-400"
          />
        </div>
        <CardDescription>
          Optional. Applies in addition to the weekly limit above, and the
          stricter limit is used. Use it for demanding work, since 44 hours of
          warehouse picking is harder than 44 hours of cashier shifts.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {capped.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No limits by type of work. All work counts only against the daily
            and weekly limits above.
          </p>
        ) : (
          <div className="flex flex-col divide-y">
            {capped.map((industryId) => {
              const typed = caps[industryId];
              const minutes = typed.trim() === "" ? null : toMinutes(Number(typed));
              const error =
                minutes === null
                  ? "Enter the number of hours"
                  : capError("maxWeeklyMinutes", minutes);
              const roles = rolesFor(industryId);

              return (
                <div
                  key={industryId}
                  className="flex flex-wrap items-center gap-3 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">
                      {industryId}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {roles === 0
                        ? // A cap on a kind the board has no roles for. Not an
                          // error — a listing of that kind may be posted
                          // tomorrow — but worth saying, because it is what a
                          // typo looks like from here.
                          "No roles on the board use this type. Check the spelling."
                        : `${roles} role${roles === 1 ? "" : "s"} on the board`}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="number"
                      inputMode="decimal"
                      step="0.5"
                      value={typed}
                      aria-invalid={!!error}
                      onChange={(e) =>
                        onChange({ ...caps, [industryId]: e.target.value })
                      }
                      className="h-9 w-24 tabular-nums"
                    />
                    <span className="w-24 text-xs text-muted-foreground">
                      hours a week
                    </span>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove the limit on ${industryId}`}
                      onClick={() => {
                        const next = { ...caps };
                        delete next[industryId];
                        onChange(next);
                      }}
                    >
                      <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
                    </Button>
                  </div>
                  {error && (
                    <p className="w-full text-xs font-medium text-destructive">
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <select
            value={adding}
            onChange={(e) => setAdding(e.target.value)}
            disabled={available.length === 0}
            className={cn(selectClass, "sm:w-auto")}
          >
            <option value="">
              {available.length === 0
                ? "Every type of work already has a limit"
                : "Add a type of work…"}
            </option>
            {available.map((type) => (
              <option key={type.industryId} value={type.industryId}>
                {type.industryId} ({type.roles})
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            size="sm"
            disabled={!adding}
            onClick={() => {
              // Seeded from the weekly total rather than blank, so the row
              // starts at a number that is already legal and the only edit
              // needed is downwards.
              onChange({
                ...caps,
                [adding]: String(toHours(settings.maxWeeklyMinutes || 2640)),
              });
              setAdding("");
            }}
          >
            Add limit
          </Button>
          {settings.roleTypes.length === 0 && (
            <p className="text-xs text-muted-foreground">
              No roles on the board have an industry yet, so there is nothing to
              limit by type. Older roles have no industry and only count against
              the daily and weekly limits.
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// --- the arithmetic -----------------------------------------------------------

function boundsError(key: keyof typeof BOUNDS, value: number) {
  if (!Number.isInteger(value)) return "Whole numbers only";
  const bound = BOUNDS[key];
  if (value < bound.min || value > bound.max) {
    return `Allowed: ${bound.min}–${bound.max}`;
  }
  return null;
}

/** The cap rule, which is not a plain range: 0 is allowed and means "no limit",
 *  and everything between 1 and 59 minutes is refused — a cap shorter than any
 *  real shift would refuse every booking on the platform and read as an
 *  outage. */
function capError(key: "maxDailyMinutes" | "maxWeeklyMinutes", minutes: number) {
  if (!Number.isInteger(minutes)) return "Use whole or half hours";
  if (minutes === 0) return null;
  if (minutes < MIN_CAP_MINUTES) return "At least 1 hour, or 0 for no limit";
  if (minutes > BOUNDS[key].max) {
    return key === "maxDailyMinutes" ? "Maximum is 24 hours" : "Maximum is 168 hours";
  }
  return null;
}

/** What a field's typed value means in the unit the API stores, or null when
 *  nothing has been typed into it. NaN when what was typed is not a number,
 *  which every caller treats as invalid rather than as empty. */
function storedFrom(
  draft: Partial<Record<NumericKey, string>>,
  field: (typeof FIELDS)[number],
): number | null {
  const typed = draft[field.key];
  if (typed === undefined || typed.trim() === "") return null;

  const value = Number(typed);
  if (!Number.isFinite(value)) return NaN;

  return field.toStored(value);
}

function allowedText(field: (typeof FIELDS)[number]) {
  const bound = BOUNDS[field.key];

  if (field.group !== "hours") {
    return `Allowed: ${bound.min.toLocaleString("en-SG")}–${bound.max.toLocaleString("en-SG")}`;
  }

  return `At least 1 hour, or 0 for no limit. Up to ${toHours(bound.max)}.`;
}

/** The stored map as hours-per-kind, for the form. */
function toCapDraft(caps: Record<string, number>): CapDraft {
  return Object.fromEntries(
    Object.entries(caps).map(([industryId, minutes]) => [
      industryId,
      String(toHours(minutes)),
    ]),
  );
}

/** Only what was typed AND actually differs from what is stored. A field
 *  somebody clicked into and left alone is not a change. */
function buildPatch(
  draft: Partial<Record<NumericKey, string>>,
  caps: CapDraft | null,
  link: string | null,
  current: PlatformSettings,
): PlatformSettingsPatch {
  const patch: PlatformSettingsPatch = {};

  for (const field of FIELDS) {
    const stored = storedFrom(draft, field);
    if (stored === null || !Number.isInteger(stored)) continue;
    if (stored === current[field.key]) continue;

    patch[field.key] = stored;
  }

  // THE WHOLE MAP or nothing, because that is what the API takes — it does not
  // merge, so a partial send would be read as "these are the only caps" and
  // would delete the rest. Null here is "nobody touched this control".
  if (caps !== null) {
    const next: Record<string, number> = {};

    for (const [industryId, typed] of Object.entries(caps)) {
      if (typed.trim() === "") continue;
      const minutes = toMinutes(Number(typed));
      if (!Number.isInteger(minutes) || minutes < MIN_CAP_MINUTES) continue;
      next[industryId] = minutes;
    }

    if (!sameCaps(next, current.roleTypeCaps)) patch.roleTypeCaps = next;
  }

  if (link !== null && linkError(link) === null) {
    const next = normalizeLink(link);
    if (next !== (current.referralLinkBase ?? null)) patch.referralLinkBase = next;
  }

  return patch;
}

/** Trimmed, no trailing slash, and null when empty. Matches what the API stores. */
function normalizeLink(typed: string) {
  return typed.trim().replace(/\/+$/, "") || null;
}

function linkError(typed: string) {
  const value = normalizeLink(typed);
  if (value === null) return null;
  if (value.length > LINK_BASE_MAX) return `Maximum ${LINK_BASE_MAX} characters`;
  if (!/^https:\/\/[^\s/]+(\/\S*)?$/.test(value)) return "Must start with https://";
  return null;
}

/** Two maps, same caps? Compared on sorted entries rather than by reference, so
 *  adding a cap and removing it again is correctly no change at all. */
function sameCaps(a: Record<string, number>, b: Record<string, number>) {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => a[key] === b[key]);
}
