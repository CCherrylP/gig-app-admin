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
import { DialogBody, FormField, selectClass } from "@/components/dashboard/form";
import { cn } from "@/lib/utils";
import {
  addCompanyMember,
  getCompanyTeam,
  type AdminCompany,
  type CompanyMember,
  type CompanyRole,
  type CompanyTeamGroup,
  type LeaderOf,
} from "@/lib/companies";
import { setCompanyRole } from "@/lib/employers";

/** Everyone with a login at one company. Staff can add people and change who is admin. */
export function TeamDialog({ company, onClose }: { company: AdminCompany; onClose: () => void }) {
  const queryClient = useQueryClient();
  const queryKey = ["company-team", company.id];

  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: () => getCompanyTeam(company.id),
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey });
    queryClient.invalidateQueries({ queryKey: ["companies"] });
  };

  const changeRole = useMutation({
    mutationFn: (input: { member: CompanyMember; role: CompanyRole }) =>
      setCompanyRole(input.member.userId, input.role),
    onSuccess: (_, { member, role }) => {
      refresh();
      toast.success(`${member.name ?? "They"} ${role === "admin" ? "is now an admin" : "is now a member"}.`);
    },
    onError: (error: Error) => toast.error(error.message || "Could not change their role. Try again."),
  });

  // Re-adding someone who never logged in sends the welcome email again. Nothing else changes.
  const resend = useMutation({
    mutationFn: (member: CompanyMember) =>
      addCompanyMember(company.id, {
        name: member.name ?? member.email ?? "there",
        email: member.email ?? "",
        companyRole: member.companyRole,
      }),
    onSuccess: ({ emailError }, member) => {
      if (emailError) toast.error(`The email didn't send: ${emailError}`);
      else toast.success(`We sent the login email to ${member.email} again.`);
    },
    onError: (error: Error) => toast.error(error.message || "Could not resend the email. Try again."),
  });

  const members = data?.members ?? [];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Team at {company.name}</DialogTitle>
          <DialogDescription>
            People you add are approved straight away. They get an email to set a password.
          </DialogDescription>
        </DialogHeader>

        <DialogBody>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : isError ? (
            <p className="text-sm text-destructive">Could not load the team. Try again.</p>
          ) : members.length === 0 ? (
            <p className="text-sm text-muted-foreground">No one has a login here yet.</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-lg border">
              {members.map((member) => (
                <li key={member.userId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">
                      {member.name ?? "No name"}
                      {member.jobTitle && (
                        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                          {member.jobTitle}
                        </span>
                      )}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {[member.email, member.phone].filter(Boolean).join(" · ") || "No contact details"}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {member.status !== "approved"
                      ? member.status === "pending"
                        ? "Waiting for approval"
                        : "Rejected"
                      : member.hasLoggedIn
                        ? "Has logged in"
                        : "Not logged in yet"}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-medium",
                      member.companyRole === "admin" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {member.companyRole === "admin" ? "Admin" : "Member"}
                  </span>
                  {member.leads?.length ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                      Team leader · {member.leads.join(", ")}
                    </span>
                  ) : null}
                  {member.status === "approved" && !member.hasLoggedIn && member.email && (
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={resend.isPending}
                      onClick={() => resend.mutate(member)}
                    >
                      {resend.isPending && resend.variables?.userId === member.userId ? "Sending…" : "Resend email"}
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={changeRole.isPending || (member.companyRole === "member" && member.status !== "approved")}
                    onClick={() =>
                      changeRole.mutate({ member, role: member.companyRole === "admin" ? "member" : "admin" })
                    }
                  >
                    {member.companyRole === "admin" ? "Make member" : "Make admin"}
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <AddPersonForm companyId={company.id} teams={data?.teams ?? []} onAdded={refresh} />
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Admin and member are company roles. A team leader is a member who leads one team. */
type PickedRole = CompanyRole | "leader";

const NEW_TEAM = "__new__";

function AddPersonForm({
  companyId,
  teams,
  onAdded,
}: {
  companyId: string;
  teams: CompanyTeamGroup[];
  onAdded: () => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [role, setRole] = useState<PickedRole>("member");
  const [teamId, setTeamId] = useState("");
  const [newTeam, setNewTeam] = useState("");

  // No teams yet: a leader needs a new one.
  const team = teams.length === 0 ? NEW_TEAM : teamId;
  const leaderOf: LeaderOf | undefined =
    role !== "leader" ? undefined : team === NEW_TEAM ? { newTeam: newTeam.trim() } : { teamId: team };

  const add = useMutation({
    mutationFn: () =>
      addCompanyMember(companyId, {
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        jobTitle: jobTitle.trim() || null,
        companyRole: role === "admin" ? "admin" : "member",
        leaderOf,
      }),
    onSuccess: ({ member, resent, emailError }) => {
      onAdded();
      const who = member.name ?? email.trim();
      if (emailError) {
        toast.warning(`${who} is added, but the email didn't send: ${emailError}`);
      } else if (resent) {
        toast.success(`${who} was already added. We sent the email again.`);
      } else {
        toast.success(`${who} is added. We emailed them how to log in.`);
      }
      setName("");
      setEmail("");
      setPhone("");
      setJobTitle("");
      setRole("member");
      setTeamId("");
      setNewTeam("");
    },
    onError: (error: Error) => toast.error(error.message || "Could not add them. Try again."),
  });

  const teamReady = role !== "leader" || (team === NEW_TEAM ? newTeam.trim().length > 0 : Boolean(team));
  const ready = name.trim().length > 0 && email.trim().length > 0 && teamReady;

  return (
    <div className="flex flex-col gap-3 border-t pt-4">
      <p className="text-sm font-medium">Add a person</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Name" required>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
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
        <FormField label="Role">
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as PickedRole)}
            className={selectClass}
          >
            <option value="member">Member</option>
            <option value="leader">Team leader</option>
            <option value="admin">Admin</option>
          </select>
        </FormField>
        {role === "leader" && (
          <FormField label="Team" required hint="They lead this team and can see its projects.">
            {teams.length > 0 && (
              <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className={selectClass}>
                <option value="">Choose a team…</option>
                {teams.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
                <option value={NEW_TEAM}>New team…</option>
              </select>
            )}
            {team === NEW_TEAM && (
              <Input
                className={teams.length > 0 ? "mt-2" : undefined}
                value={newTeam}
                onChange={(e) => setNewTeam(e.target.value)}
                placeholder="New team name"
              />
            )}
          </FormField>
        )}
      </div>
      <div>
        <Button size="sm" onClick={() => add.mutate()} disabled={!ready || add.isPending}>
          {add.isPending ? "Adding…" : "Add person"}
        </Button>
      </div>
    </div>
  );
}
