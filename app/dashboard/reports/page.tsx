"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  Alert02Icon,
  Calendar03Icon,
  Clock01Icon,
  Money03Icon,
} from "@hugeicons/core-free-icons";

import { ReportsTabs } from "@/components/dashboard/section-tabs";
import {
  FilterTabs,
  InitialsAvatar,
  PageHeader,
  StatCard,
  initials,
} from "@/components/dashboard/data-views";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { getOverview, type OverviewReport } from "@/lib/overview";
import { addDays, hours, monthRange, rangeText, today, type DateRange } from "@/lib/reports";
import { money } from "@/lib/format";

// REPORTS · OVERVIEW. How AdHoc is doing over a period, on one screen.
//
// Four numbers first — are shifts getting filled, how much work got done, what
// it paid, and who did not turn up — then the two charts that explain them,
// then the short lists behind them. Nothing here changes anything: it is the
// page somebody opens on a Monday, or before a meeting.

type Period = "7" | "30" | "90" | "month";

const PERIODS: { value: Period; label: string }[] = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "month", label: "This month" },
];

function rangeFor(period: Period): DateRange {
  const end = today();
  if (period === "month") return { from: monthRange(end.slice(0, 7)).from, to: end };
  return { from: addDays(end, -(Number(period) - 1)), to: end };
}

/** '6 Nov' from a plain calendar day, read as written rather than converted. */
function dayLabel(day: string) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-SG", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  });
}

const percent = (part: number, whole: number) =>
  whole > 0 ? `${Math.round((part / whole) * 100)}%` : "—";

// The kit's ramp: chart-3 deep indigo for the thing that happened, chart-1
// pale for the gap around it. Named in a legend, never told apart by colour alone.
const seatsConfig = {
  filled: { label: "Filled seats", color: "var(--chart-3)" },
  empty: { label: "Empty seats", color: "var(--chart-1)" },
} satisfies ChartConfig;

const hoursConfig = {
  hours: { label: "Hours worked", color: "var(--chart-2)" },
} satisfies ChartConfig;

/** What an application's status means to somebody reading a report. */
const STATUS_LABEL: Record<string, string> = {
  completed: "Worked",
  confirmed: "Booked",
  working: "On shift now",
  offered: "Offered a seat",
  pending: "Applied",
  waitlisted: "Waitlisted",
  declined: "Not picked",
  cancelled: "Cancelled",
};

const STATUS_ORDER = Object.keys(STATUS_LABEL);

export default function ReportsOverviewPage() {
  const [period, setPeriod] = useState<Period>("30");
  const range = useMemo(() => rangeFor(period), [period]);

  const { data, isLoading } = useQuery({
    queryKey: ["reports", "overview", range.from, range.to],
    queryFn: () => getOverview(range),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="flex flex-col gap-6 p-6">
      <ReportsTabs />

      <PageHeader
        title="Overview"
        description="How shifts, work and sign-ups went over the period you pick."
      >
        <div className="flex flex-wrap items-center gap-3">
          <FilterTabs options={PERIODS} value={period} onChange={setPeriod} />
          <span className="text-sm text-muted-foreground">{rangeText(range)}</span>
        </div>
      </PageHeader>

      <Headline data={data} isLoading={isLoading} />

      <div className="grid gap-6 lg:grid-cols-2">
        <SeatsChart data={data} isLoading={isLoading} />
        <HoursChart data={data} isLoading={isLoading} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <TopList
          title="Top workers"
          description="By hours worked in this period."
          isLoading={isLoading}
          rows={(data?.topWorkers ?? []).map((row) => ({
            key: row.candidateId,
            name: row.name ?? "Unnamed candidate",
            detail: `${row.shifts} ${row.shifts === 1 ? "shift" : "shifts"} · ${money(row.earnedCents)} earned`,
            value: hours(row.workedMinutes),
          }))}
          empty="Nobody completed a shift in this period."
        />
        <TopList
          title="Top companies"
          description="By hours of work they booked."
          isLoading={isLoading}
          rows={(data?.topCompanies ?? []).map((row) => ({
            key: row.companyId,
            name: row.name,
            detail: `${row.shifts} ${row.shifts === 1 ? "shift" : "shifts"} worked · ${money(row.earnedCents)} in wages`,
            value: hours(row.workedMinutes),
          }))}
          empty="No company had a shift worked in this period."
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Breakdown
          title="Applications"
          description="Every application for a shift in this period, by where it ended up."
          isLoading={isLoading}
          rows={STATUS_ORDER.map((status) => ({
            label: STATUS_LABEL[status],
            value: data?.applications[status] ?? 0,
          })).filter((row) => row.value > 0)}
          empty="No applications in this period."
        />
        <Breakdown
          title="Attendance problems"
          description="Shifts in this period that somebody dropped."
          isLoading={isLoading}
          tone="warning"
          rows={[
            { label: "No-shows", value: data?.attendance.noShows ?? 0 },
            { label: "Late cancellations", value: data?.attendance.lateCancels ?? 0 },
            { label: "Cancelled in time", value: data?.attendance.cancels ?? 0 },
            { label: "Released by staff", value: data?.attendance.released ?? 0 },
          ]}
          empty="Nobody dropped a shift."
        />
        <Breakdown
          title="New sign-ups"
          description="Accounts made in this period."
          isLoading={isLoading}
          rows={[
            { label: "Candidates", value: data?.signups.candidates ?? 0 },
            { label: "Employers", value: data?.signups.employers ?? 0 },
            { label: "Companies", value: data?.signups.companies ?? 0 },
          ]}
          empty="No new accounts."
        />
      </div>
    </div>
  );
}

// ─── The four numbers ─────────────────────────────────────────────────────────

function Headline({ data, isLoading }: { data?: OverviewReport; isLoading: boolean }) {
  if (isLoading && !data) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, n) => (
          <Skeleton key={n} className="h-32 rounded-xl" />
        ))}
      </div>
    );
  }

  const shifts = data?.shifts;
  const work = data?.work;
  const dropped = (data?.attendance.noShows ?? 0) + (data?.attendance.lateCancels ?? 0);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard
        label="Seats filled"
        count={shifts?.fillRate == null ? "—" : `${shifts.fillRate}%`}
        icon={Calendar03Icon}
        hint={`${shifts?.filled ?? 0} of ${shifts?.seats ?? 0} seats booked`}
      />
      <StatCard
        label="Hours worked"
        count={hours(work?.workedMinutes ?? 0)}
        icon={Clock01Icon}
        cls="text-[#1F5FA8]"
        hint={`${work?.shiftsWorked ?? 0} shifts by ${work?.workers ?? 0} ${work?.workers === 1 ? "worker" : "workers"}`}
      />
      <StatCard
        label="Wages earned"
        count={money(work?.earnedCents ?? 0)}
        icon={Money03Icon}
        cls="text-[#16704A]"
        hint="What workers earned for those shifts"
      />
      <StatCard
        label="No-shows & late cancels"
        count={dropped}
        icon={Alert02Icon}
        cls={dropped > 0 ? "text-[#8F4A00]" : "text-[#16704A]"}
        hint={
          work && work.shiftsWorked + dropped > 0
            ? `${percent(dropped, work.shiftsWorked + dropped)} of booked shifts`
            : "None in this period"
        }
      />
    </div>
  );
}

// ─── Charts ───────────────────────────────────────────────────────────────────

function ChartCard({
  title,
  description,
  isLoading,
  children,
}: {
  title: string;
  description: string;
  isLoading: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? <Skeleton className="h-64 w-full rounded-lg" /> : children}
      </CardContent>
    </Card>
  );
}

function SeatsChart({ data, isLoading }: { data?: OverviewReport; isLoading: boolean }) {
  const rows = (data?.days ?? []).map((day) => ({
    day: dayLabel(day.date),
    filled: day.filled,
    empty: Math.max(0, day.seats - day.filled),
  }));

  return (
    <ChartCard
      title="Seats filled each day"
      description="Booked seats against the ones left empty."
      isLoading={isLoading && !data}
    >
      <ChartContainer config={seatsConfig} className="aspect-auto h-64 w-full">
        <BarChart data={rows} margin={{ left: -16, right: 4, top: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
          <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={40} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="filled" stackId="seats" fill="var(--color-filled)" maxBarSize={22} />
          <Bar
            dataKey="empty"
            stackId="seats"
            fill="var(--color-empty)"
            radius={[4, 4, 0, 0]}
            maxBarSize={22}
          />
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}

function HoursChart({ data, isLoading }: { data?: OverviewReport; isLoading: boolean }) {
  const rows = (data?.days ?? []).map((day) => ({
    day: dayLabel(day.date),
    hours: Math.round((day.workedMinutes / 60) * 10) / 10,
  }));

  return (
    <ChartCard
      title="Hours worked each day"
      description="Completed shifts only, by the day the shift ran."
      isLoading={isLoading && !data}
    >
      <ChartContainer config={hoursConfig} className="aspect-auto h-64 w-full">
        <BarChart data={rows} margin={{ left: -16, right: 4, top: 4 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={16} />
          <YAxis tickLine={false} axisLine={false} width={40} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          <Bar dataKey="hours" fill="var(--color-hours)" radius={[4, 4, 0, 0]} maxBarSize={22} />
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}

// ─── Lists ────────────────────────────────────────────────────────────────────

function TopList({
  title,
  description,
  rows,
  empty,
  isLoading,
}: {
  title: string;
  description: string;
  rows: { key: string; name: string; detail: string; value: string }[];
  empty: string;
  isLoading: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading && rows.length === 0 ? (
          <div className="space-y-2 px-6 pb-6">
            {Array.from({ length: 4 }, (_, n) => (
              <Skeleton key={n} className="h-10 w-full" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ol className="divide-y">
            {rows.map((row, n) => (
              <li key={row.key} className="flex items-center gap-3 px-6 py-3">
                <span className="w-4 shrink-0 text-sm font-bold tabular-nums text-muted-foreground">
                  {n + 1}
                </span>
                <InitialsAvatar seed={row.key} label={initials(row.name)} className="size-8" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-semibold">{row.name}</span>
                  <span className="truncate text-xs text-muted-foreground">{row.detail}</span>
                </div>
                <span className="shrink-0 text-sm font-bold tabular-nums">{row.value}</span>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}

/** A short list of counts with a bar under each, scaled to the biggest. */
function Breakdown({
  title,
  description,
  rows,
  empty,
  isLoading,
  tone = "primary",
}: {
  title: string;
  description: string;
  rows: { label: string; value: number }[];
  empty: string;
  isLoading: boolean;
  tone?: "primary" | "warning";
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  const total = rows.reduce((sum, row) => sum + row.value, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && total === 0 ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }, (_, n) => (
              <Skeleton key={n} className="h-8 w-full" />
            ))}
          </div>
        ) : total === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.label} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span>{row.label}</span>
                  <span className="font-bold tabular-nums">{row.value}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className={
                      tone === "warning"
                        ? "h-full rounded-full bg-[#FFA94D]"
                        : "h-full rounded-full bg-primary"
                    }
                    style={{ width: `${(row.value / max) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
