"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { DialogBody, FormField, FormNote } from "@/components/dashboard/form";
import { ApiError } from "@/lib/api";
import {
  createCompany,
  industryLabel,
  listIndustries,
  lookupUen,
  type CompanyLookup,
} from "@/lib/companies";

const SHOWN = 50;

/** Pick an industry from the register's list. A value from the UEN look up shows as picked. */
function IndustryPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const { data, isLoading, isError } = useQuery({
    queryKey: ["industries"],
    queryFn: listIndustries,
    staleTime: Infinity,
  });
  const all = data?.activities ?? [];
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = all
    .filter((a) => words.every((w) => a.description.toLowerCase().includes(w) || a.code.startsWith(w)))
    .slice(0, SHOWN);

  // The list could not load, or is empty: fall back to typing it.
  if (isError || (data && all.length === 0)) {
    return <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Type the industry" />;
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-9 w-full items-center justify-between rounded-md border bg-background px-3 text-left text-sm"
      >
        <span className={value ? "" : "text-muted-foreground"}>{value ? industryLabel(value) : "Pick an industry"}</span>
        <span className="text-xs text-muted-foreground">▾</span>
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder={isLoading ? "Loading industries…" : "Search, e.g. cleaning or food"}
        autoFocus
      />
      <div className="flex max-h-56 flex-col overflow-y-auto rounded-md border">
        {matches.map((a) => (
          <button
            key={a.code}
            type="button"
            onClick={() => {
              onChange(a.description);
              setOpen(false);
              setSearch("");
            }}
            className={`px-3 py-2 text-left text-sm hover:bg-muted ${
              a.description.toLowerCase() === value.toLowerCase() ? "bg-muted font-medium" : ""
            }`}
          >
            {industryLabel(a.description)}
          </button>
        ))}
        {!isLoading && matches.length === 0 && (
          <p className="px-3 py-2 text-sm text-muted-foreground">No industry matches that.</p>
        )}
      </div>
      <div className="flex gap-3 text-xs">
        <button type="button" className="text-muted-foreground underline" onClick={() => setOpen(false)}>
          Cancel
        </button>
        {value && (
          <button
            type="button"
            className="text-muted-foreground underline"
            onClick={() => {
              onChange("");
              setOpen(false);
            }}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/** Staff set up a company and its first admin. The company is verified straight away. */
export function NewCompanyDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();

  const [uen, setUen] = useState("");
  const [found, setFound] = useState<CompanyLookup | null>(null);
  const [lookupNote, setLookupNote] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [industry, setIndustry] = useState("");
  const [isAgency, setIsAgency] = useState(false);
  const [eaLicenceNo, setEaLicenceNo] = useState("");

  const [adminName, setAdminName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");

  const lookup = useMutation({
    mutationFn: () => lookupUen(uen),
    onSuccess: (company) => {
      setFound(company);
      setLookupNote(null);
      setName((current) => current || company.name);
      setAddress((current) => current || company.address || "");
      setIndustry((current) => current || company.industry || "");
    },
    onError: (error: Error) => {
      setFound(null);
      setLookupNote(
        error instanceof ApiError && error.status === 404
          ? "This UEN isn't in our copy of the register. You can still add it. Type the company name."
          : error instanceof ApiError && error.code === "COMPANY_EXISTS"
            ? "This company is already on adhoc. Use its Team button to add people."
            : error.message || "Could not check that UEN. Try again.",
      );
    },
  });

  const save = useMutation({
    mutationFn: () =>
      createCompany({
        uen: uen.trim(),
        name: name.trim() || undefined,
        address: address.trim() || null,
        industry: industry.trim() || null,
        isAgency,
        eaLicenceNo: isAgency ? eaLicenceNo.trim() : undefined,
        admin: {
          name: adminName.trim(),
          email: email.trim(),
          phone: phone.trim() || null,
          jobTitle: jobTitle.trim() || null,
        },
      }),
    onSuccess: ({ company, emailError }) => {
      queryClient.invalidateQueries({ queryKey: ["companies"] });
      if (emailError) {
        toast.warning(`${company.name} is set up, but the welcome email didn't send: ${emailError}`);
      } else {
        toast.success(`${company.name} is set up. We emailed ${email.trim()} how to log in.`);
      }
      onClose();
    },
    onError: (error: Error) => toast.error(error.message || "Could not set up the company. Try again."),
  });

  const ready =
    uen.trim().length > 0 &&
    adminName.trim().length > 0 &&
    email.trim().length > 0 &&
    (!isAgency || eaLicenceNo.trim().length > 0);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>New company</DialogTitle>
          <DialogDescription>
            The company is approved straight away. Its admin gets an email to set a password.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          <FormField label="UEN" required error={lookupNote}>
            <div className="flex gap-2">
              <Input
                value={uen}
                onChange={(e) => {
                  setUen(e.target.value);
                  setFound(null);
                  setLookupNote(null);
                }}
                placeholder="e.g. 201912345K"
                autoFocus
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => lookup.mutate()}
                disabled={!uen.trim() || lookup.isPending}
              >
                {lookup.isPending ? "Checking…" : "Look up"}
              </Button>
            </div>
          </FormField>
          {found && <FormNote>Found: {found.name}</FormNote>}

          <FormField label="Company name" hint="Shown on job cards. Blank uses the registered name.">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </FormField>
          <FormField label="Address">
            <Input value={address} onChange={(e) => setAddress(e.target.value)} />
          </FormField>
          <FormField
            label="Industry"
            hint={found?.industry && industry === found.industry ? "Filled in from the register." : undefined}
          >
            <IndustryPicker value={industry} onChange={setIndustry} />
          </FormField>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isAgency}
              onChange={(e) => setIsAgency(e.target.checked)}
              className="size-4 rounded border-border accent-primary"
            />
            Employment agency
          </label>
          {isAgency && (
            <FormField label="EA licence number" required>
              <Input
                value={eaLicenceNo}
                onChange={(e) => setEaLicenceNo(e.target.value)}
                placeholder="e.g. 12C3456"
              />
            </FormField>
          )}

          <p className="border-t pt-4 text-sm font-medium">Company admin</p>
          <FormField label="Name" required>
            <Input value={adminName} onChange={(e) => setAdminName(e.target.value)} />
          </FormField>
          <FormField label="Email" required>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </FormField>
          <FormField label="Phone">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="9123 4567" />
          </FormField>
          <FormField label="Job title">
            <Input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} />
          </FormField>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose} disabled={save.isPending}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={!ready || save.isPending}>
            {save.isPending ? "Setting up…" : "Create company"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
