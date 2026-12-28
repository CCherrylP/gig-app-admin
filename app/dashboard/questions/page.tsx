"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Alert02Icon } from "@hugeicons/core-free-icons";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  EmptyState,
  FilterTabs,
  PageHeader,
  SearchInput,
  StatusPill,
  TableShell,
  TableSkeleton,
} from "@/components/dashboard/data-views";
import { listQuestions, setQuestionHidden, type AdminJobQuestion } from "@/lib/questions";
import { relative } from "@/lib/format";

type Filter = "all" | "waiting" | "answered" | "hidden";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "waiting", label: "Waiting" },
  { value: "answered", label: "Answered" },
  { value: "hidden", label: "Hidden" },
];

const STATE_STYLES: Record<string, string> = {
  HIDDEN: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
  WAITING: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400",
  ANSWERED: "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
};

const stateOf = (q: AdminJobQuestion) => (q.hiddenAt ? "hidden" : q.answer ? "answered" : "waiting");

/** Every public question on a job. Admins hide any that break the rules. */
export default function JobQuestionsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const query = useQuery({ queryKey: ["job-questions", search.trim()], queryFn: () => listQuestions(search.trim()) });

  const mutation = useMutation({
    mutationFn: ({ id, hide }: { id: string; hide: boolean }) => setQuestionHidden(id, hide),
    onSuccess: (_result, { hide }) => {
      queryClient.invalidateQueries({ queryKey: ["job-questions"] });
      toast.success(hide ? "Question hidden." : "Question shown again.");
    },
    onError: (error: Error) => toast.error(error.message || "Could not save that."),
  });

  const rows = (query.data?.questions ?? []).filter((q) => filter === "all" || stateOf(q) === filter);

  return (
    <div className="flex flex-col gap-6 p-6">
      <PageHeader
        title="Job questions"
        description="Questions workers ask on job pages. Answered ones show to everyone. Hide any that break the rules."
      >
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search question, job or company…"
          className="w-full sm:w-72"
        />
      </PageHeader>

      <FilterTabs options={FILTERS} value={filter} onChange={setFilter} />

      <Card>
        <CardContent className="p-0">
          {query.isLoading ? (
            <TableSkeleton />
          ) : rows.length === 0 ? (
            <EmptyState icon={Alert02Icon} message={search ? "No results match your search." : "No questions here."} />
          ) : (
            <TableShell
              headers={["Job", "Question", "Answer", "State", "Actions"]}
              widths={["w-[20%]", "w-[30%]", "w-[30%]", "w-[8%]", "w-[12%]"]}
            >
              {rows.map((q) => (
                <tr key={q.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate font-medium">{q.gigTitle}</span>
                      <span className="truncate text-xs text-muted-foreground">{q.companyName}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="line-clamp-4 text-sm">{q.body}</span>
                      <span className="text-xs text-muted-foreground">
                        {q.askerName ?? "A worker"} · {relative(q.askedAt)}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {q.answer ? (
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="line-clamp-4 text-sm">{q.answer}</span>
                        <span className="text-xs text-muted-foreground">
                          {q.answeredByName ?? "The employer"}
                          {q.answeredAt ? ` · ${relative(q.answeredAt)}` : ""}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">No answer yet</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={stateOf(q)} styles={STATE_STYLES} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="xs"
                      variant={q.hiddenAt ? "outline" : "destructive"}
                      disabled={mutation.isPending}
                      onClick={() => mutation.mutate({ id: q.id, hide: !q.hiddenAt })}
                    >
                      {q.hiddenAt ? "Show again" : "Hide"}
                    </Button>
                  </td>
                </tr>
              ))}
            </TableShell>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
