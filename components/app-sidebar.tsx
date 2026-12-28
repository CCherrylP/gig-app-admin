"use client";

import * as React from "react";

import { NavMain, type NavItem } from "@/components/nav-main";
import { NavUser } from "@/components/nav-user";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  HomeIcon,
  CheckmarkBadge01Icon,
  UserGroupIcon,
  InboxIcon,
  Analytics01Icon,
  Calendar03Icon,
  BuildingIcon,
  Settings02Icon,
  Wallet01Icon,
  HelpCircleIcon,
} from "@hugeicons/core-free-icons";
import Logo from "./common/Logo";
import { useAdminCounts } from "@/hooks/use-admin-counts";
import { freshIn, useSeen } from "@/lib/seen-counts";
import { getCachedUser } from "@/lib/auth";
import { REVIEW_TABS, REVIEW_URLS, reviewTotal } from "@/components/dashboard/review-tabs";
import {
  INBOX_TABS,
  MONEY_TABS,
  PEOPLE_TABS,
  REPORTS_TABS,
  urlsOf,
} from "@/components/dashboard/section-tabs";

// Grouped by what staff need to do — and the groups are OPEN, listing every
// page inside them.
//
// They were seven collapsed buckets, which is how this got hard to navigate.
// "To review" and "People" and "Money" are honest names for the groups and tell
// you nothing about where anything IS: seven queues lived behind one of those
// labels, reachable only by clicking it and then finding a tab bar. The one
// badge on the parent made it worse, not better — it said work existed and not
// which of the seven had it, so finding anything meant opening the bucket and
// reading the tabs.
//
// So every destination is listed, and every queue carries ITS OWN count. The
// parent keeps a total for when the group is folded away or the rail is in icon
// mode. Nothing moved; it is the same pages, visible.
//
// The tab bars inside each section stay. Somebody already on Certificates
// should be able to step sideways to Appeals without going back to the rail,
// and the sidebar is for finding a place rather than for working within one.
export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const [user] = React.useState(getCachedUser);

  // Every badge in one request, asked again on a timer so a queue that fills
  // while somebody is working elsewhere says so. See useAdminCounts.
  const { data: counts } = useAdminCounts();
  // What arrived since each queue was last opened, for the red "new" marks.
  const seen = useSeen();

  // A new unpaid invoice since Invoices was last opened. A dot, since it waits on the employer.
  const newInvoice = freshIn(seen, counts, "invoicesNew") > 0;

  // Opens on the first tab with something waiting, so a click lands on work.
  const firstWaiting =
    REVIEW_TABS.find((tab) => (counts?.[tab.count] ?? 0) > 0)?.url ?? REVIEW_TABS[0].url;

  const items: NavItem[] = [
    {
      title: "Home",
      url: "/dashboard",
      icon: <HugeiconsIcon icon={HomeIcon} strokeWidth={2} />,
    },
    {
      title: "To review",
      // Still lands on the first queue with something in it when the GROUP is
      // clicked — but the children below mean nobody has to click it blind.
      url: firstWaiting,
      match: REVIEW_URLS,
      icon: <HugeiconsIcon icon={CheckmarkBadge01Icon} strokeWidth={2} />,
      badge: reviewTotal(counts),
      // EVERY QUEUE, always. Listing only the busy ones meant that once they
      // were all worked down, the review pages vanished from the menu and could
      // only be found from Home or the bell. A queue at zero carries no badge,
      // so the ones with work still stand out — and the menu no longer
      // rearranges itself as counts change.
      children: REVIEW_TABS.map((tab) => ({
        title: tab.label,
        url: tab.url,
        badge: counts?.[tab.count],
        fresh: freshIn(seen, counts, tab.count),
      })),
    },
    {
      title: "Inbox",
      url: INBOX_TABS[0].url,
      match: urlsOf(INBOX_TABS),
      icon: <HugeiconsIcon icon={InboxIcon} strokeWidth={2} />,
      // Open threads only. Answered ones are waiting on the other person.
      badge: counts?.support,
      children: INBOX_TABS.map((tab) => ({
        title: tab.label,
        url: tab.url,
        badge: tab.countKey ? counts?.[tab.countKey] : undefined,
        fresh: tab.countKey ? freshIn(seen, counts, tab.countKey) : 0,
      })),
    },
    {
      title: "People",
      url: PEOPLE_TABS[0].url,
      match: urlsOf(PEOPLE_TABS),
      icon: <HugeiconsIcon icon={UserGroupIcon} strokeWidth={2} />,
      children: [
        ...PEOPLE_TABS.map((tab) => ({
          title: tab.label,
          url: tab.url,
          match: tab.match,
        })),
        // Candidates approved without an NRIC. A record, not a queue, so it lives here.
        { title: "Special cases", url: "/dashboard/identity/special" },
      ],
    },
    {
      title: "Shifts",
      url: "/dashboard/shifts",
      icon: <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} />,
    },
    // Public questions on job pages. Nothing waits on staff, so no badge.
    {
      title: "Job questions",
      url: "/dashboard/questions",
      icon: <HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} />,
    },
    {
      title: "Companies",
      url: "/dashboard/companies",
      icon: <HugeiconsIcon icon={BuildingIcon} strokeWidth={2} />,
    },
    {
      title: "Payment",
      url: MONEY_TABS[0].url,
      match: urlsOf(MONEY_TABS),
      icon: <HugeiconsIcon icon={Wallet01Icon} strokeWidth={2} />,
      badge: counts?.invoices,
      dot: newInvoice,
      children: MONEY_TABS.map((tab) => ({
        title: tab.label,
        url: tab.url,
        match: tab.match,
        badge: tab.countKey ? counts?.[tab.countKey] : undefined,
        fresh: tab.countKey ? freshIn(seen, counts, tab.countKey) : 0,
        dot: tab.countKey === "invoices" && newInvoice,
      })),
    },
    {
      title: "Reports",
      url: REPORTS_TABS[0].url,
      match: urlsOf(REPORTS_TABS),
      icon: <HugeiconsIcon icon={Analytics01Icon} strokeWidth={2} />,
      children: REPORTS_TABS.map((tab) => ({
        title: tab.label,
        url: tab.url,
        match: tab.match,
      })),
    },
  ];

  // THE RUNNING-THE-ADMIN PAGES, folded under one label at the bottom. They
  // are visited rarely and by few people, and four top-level rows of them made
  // the menu twice as long as the daily work above it.
  const system: NavItem[] = [
    {
      title: "Admin",
      url: "/dashboard/config",
      match: ["/dashboard/config", "/dashboard/admins", "/dashboard/audit", "/dashboard/sign-ins"],
      icon: <HugeiconsIcon icon={Settings02Icon} strokeWidth={2} />,
      children: [
        { title: "Settings", url: "/dashboard/config" },
        { title: "Admins", url: "/dashboard/admins" },
        { title: "Audit log", url: "/dashboard/audit" },
        { title: "Sign-ins", url: "/dashboard/sign-ins" },
      ],
    },
  ];

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" className="pointer-events-none">
              <Logo />
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <NavMain items={items} />
        {/* Its own group, so it sits apart from the daily work above. */}
        <NavMain items={system} />
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
