import {
  Analytics01Icon,
  BuildingIcon,
  Calendar03Icon,
  Camera01Icon,
  ChartLineData01Icon,
  CheckmarkBadge01Icon,
  Flag01Icon,
  InboxIcon,
  Invoice01Icon,
  Legal01Icon,
  Money03Icon,
  Settings02Icon,
  StarIcon,
  UserGroupIcon,
  UserMultipleIcon,
  UserShield01Icon,
  Wallet01Icon,
} from "@hugeicons/core-free-icons";

import type { IconType } from "@/components/dashboard/data-views";

// ONE COLOUR AND ONE ICON PER PLACE, wherever that place shows up.
//
// Home's tiles, the panels under them and each page's own header all read from
// here, so certificates are violet on the to-do grid and violet at the top of
// the certificates page. The point is that the colour becomes the label: after
// a week nobody reads "Certificates", they see violet.

export type SectionLook = { icon: IconType; tint: string };

// THE APP'S SIX PASTELS, not sixteen Tailwind hues. These are gig-app's FUN
// swatches (constants/colors.ts) — mint, sky, lavender, lemon, pig pink, peach —
// plus its indigo wash, so the admin's colour reads as AdHoc's. Each pastel is
// shared by places that belong together (all the money places are mint), which
// keeps the colour meaningful with a sixth of the hues.
//
// Every class spelled out in full: Tailwind only ships classes it can find
// written down in the source, so a class built at runtime would silently render
// with no colour at all.
const MINT = "bg-[#DDF7EA] text-[#16704A] dark:bg-[#16704A]/25 dark:text-[#7FE0B0]";
const SKY = "bg-[#DFF0FF] text-[#1F5FA8] dark:bg-[#1F5FA8]/25 dark:text-[#9CCBFF]";
const LAVENDER = "bg-[#ECE6FF] text-[#5B3FB8] dark:bg-[#5B3FB8]/30 dark:text-[#C7B6FF]";
const LEMON = "bg-[#FFF4C7] text-[#7A5A00] dark:bg-[#7A5A00]/30 dark:text-[#FFDB70]";
const PINK = "bg-[#FFE8EE] text-[#A8355A] dark:bg-[#A8355A]/30 dark:text-[#FFB3C6]";
const PEACH = "bg-[#FFEBD6] text-[#8F4A00] dark:bg-[#8F4A00]/30 dark:text-[#FFC58A]";
const INDIGO = "bg-secondary text-secondary-foreground";

export const LOOKS = {
  employers: { icon: BuildingIcon, tint: SKY },
  identity: { icon: UserShield01Icon, tint: LAVENDER },
  certificates: { icon: CheckmarkBadge01Icon, tint: LAVENDER },
  attendance: { icon: Camera01Icon, tint: SKY },
  appeals: { icon: Legal01Icon, tint: PEACH },
  invoices: { icon: Invoice01Icon, tint: MINT },
  payouts: { icon: Wallet01Icon, tint: MINT },
  postReports: { icon: Flag01Icon, tint: PEACH },
  support: { icon: InboxIcon, tint: PINK },
  candidates: { icon: UserGroupIcon, tint: PINK },
  reputation: { icon: StarIcon, tint: LEMON },
  referrals: { icon: UserMultipleIcon, tint: PINK },
  shifts: { icon: Calendar03Icon, tint: SKY },
  companies: { icon: BuildingIcon, tint: LEMON },
  money: { icon: ChartLineData01Icon, tint: MINT },
  payroll: { icon: Money03Icon, tint: MINT },
  reports: { icon: Analytics01Icon, tint: INDIGO },
  config: { icon: Settings02Icon, tint: INDIGO },
} satisfies Record<string, SectionLook>;

/** Which look a page wears, by its address. Longest prefix wins, so
 *  /dashboard/payroll/payouts is payment methods rather than payroll. */
const BY_PATH: [string, SectionLook][] = (
  [
    ["/dashboard/people/employers", LOOKS.employers],
    ["/dashboard/employers", LOOKS.employers],
    ["/dashboard/identity", LOOKS.identity],
    ["/dashboard/certificates", LOOKS.certificates],
    ["/dashboard/attendance", LOOKS.attendance],
    ["/dashboard/appeals", LOOKS.appeals],
    ["/dashboard/payments", LOOKS.invoices],
    ["/dashboard/invoices", LOOKS.invoices],
    ["/dashboard/payroll/payouts", LOOKS.payouts],
    ["/dashboard/payroll", LOOKS.payroll],
    ["/dashboard/post-reports", LOOKS.postReports],
    ["/dashboard/questions", LOOKS.postReports],
    ["/dashboard/inbox", LOOKS.support],
    ["/dashboard/candidates", LOOKS.candidates],
    ["/dashboard/reputation", LOOKS.reputation],
    ["/dashboard/referrals", LOOKS.referrals],
    ["/dashboard/shifts", LOOKS.shifts],
    ["/dashboard/companies", LOOKS.companies],
    ["/dashboard/money", LOOKS.money],
    ["/dashboard/sales", LOOKS.money],
    ["/dashboard/reports", LOOKS.reports],
    ["/dashboard/config", LOOKS.config],
  ] as [string, SectionLook][]
).sort((a, b) => b[0].length - a[0].length);

export function lookForPath(pathname: string): SectionLook | null {
  return BY_PATH.find(([prefix]) => pathname.startsWith(prefix))?.[1] ?? null;
}
