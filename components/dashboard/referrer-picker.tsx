"use client";

import { Combobox } from "@base-ui/react/combobox";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowDown01Icon, Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons";

import { InitialsAvatar, initials } from "@/components/dashboard/data-views";
import { referrerLabel, type ReferralStaff } from "@/lib/referrals";
import { cn } from "@/lib/utils";

/** Matches the query against name, email, code and type. */
function matches(person: ReferralStaff, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [person.name, person.email, person.code, referrerLabel(person)]
    .some((field) => field?.toLowerCase().includes(q));
}

/** Searchable list of referrers. Pick by name, email or code. */
export function ReferrerPicker({
  people,
  value,
  onChange,
  className,
}: {
  people: ReferralStaff[];
  value: ReferralStaff | null;
  onChange: (person: ReferralStaff | null) => void;
  className?: string;
}) {
  return (
    <Combobox.Root
      items={people}
      value={value}
      onValueChange={(next) => onChange(next ?? null)}
      itemToStringLabel={(person: ReferralStaff) => person.name ?? person.email ?? person.code}
      isItemEqualToValue={(a: ReferralStaff, b: ReferralStaff) => a.userId === b.userId}
      filter={(person: ReferralStaff, query) => matches(person, query)}
    >
      <Combobox.InputGroup
        className={cn(
          "relative flex h-9 items-center rounded-md border border-input bg-input/30 transition-colors focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
          className,
        )}
      >
        <Combobox.Input
          placeholder="Search referrer by name, email or code"
          aria-label="Referrer"
          className="h-full w-full min-w-0 bg-transparent pr-16 pl-3 text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
        <div className="absolute right-1 flex items-center text-muted-foreground">
          <Combobox.Clear
            aria-label="Clear referrer"
            className="flex size-7 items-center justify-center rounded-md hover:text-foreground"
          >
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3.5" />
          </Combobox.Clear>
          <Combobox.Trigger
            aria-label="Show referrers"
            className="flex size-7 items-center justify-center rounded-md hover:text-foreground"
          >
            <HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-4" />
          </Combobox.Trigger>
        </div>
      </Combobox.InputGroup>

      <Combobox.Portal>
        <Combobox.Positioner className="z-50 outline-none" sideOffset={4} align="start">
          <Combobox.Popup className="w-[max(var(--anchor-width),20rem)] max-w-[var(--available-width)] origin-[var(--transform-origin)] rounded-2xl bg-popover p-1 text-popover-foreground shadow-2xl ring-1 ring-foreground/5 transition-[scale,opacity] duration-100 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0">
            <Combobox.Empty>
              <div className="px-3 py-3 text-sm text-muted-foreground">No referrer matches.</div>
            </Combobox.Empty>
            <Combobox.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain outline-0 data-empty:p-0">
              {(person: ReferralStaff) => {
                const name = person.name ?? "Unnamed";
                return (
                  <Combobox.Item
                    key={person.userId}
                    value={person}
                    className="flex cursor-default items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-none select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <InitialsAvatar seed={person.userId} label={initials(name)} className="size-7" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{name}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {referrerLabel(person)} · <span className="font-mono">{person.code}</span>
                      </span>
                    </div>
                    <Combobox.ItemIndicator>
                      <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} className="size-4" />
                    </Combobox.ItemIndicator>
                  </Combobox.Item>
                );
              }}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}
