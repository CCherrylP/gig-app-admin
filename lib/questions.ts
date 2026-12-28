import { fetchWithAuth } from "./api";

// Public job questions. Mirrors AdminJobQuestionDTO in the API's contract/question.ts.

export interface AdminJobQuestion {
  id: string;
  body: string;
  askedAt: string;
  answer: string | null;
  answeredAt: string | null;
  askerName: string | null;
  answeredByName: string | null;
  gigId: string;
  gigTitle: string;
  companyName: string;
  hiddenAt: string | null;
}

export function listQuestions(q = "") {
  return fetchWithAuth<{ questions: AdminJobQuestion[] }>(`/admin/questions?q=${encodeURIComponent(q)}`);
}

/** Hide one that breaks the rules, or show it again. */
export function setQuestionHidden(id: string, hide: boolean) {
  return fetchWithAuth<{ ok: true }>(`/admin/questions/${id}/${hide ? "hide" : "show"}`, { method: "POST" });
}
