"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { createCompany, lookupUen, type CompanyLookup } from "@/lib/companies";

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
          <FormField label="Industry">
            <Input value={industry} onChange={(e) => setIndustry(e.target.value)} />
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
