import { ApiError, apiClient } from "./api-client";

export type ApprovalWindowSelection =
  | { mode: "Days" }
  | { mode: "Monthly"; submissionStartDay: null; submissionEndDay: number; cutoffDay: number };

type Schedule = (
  | { mode: "Days" }
  | { mode: "Monthly"; submissionStartDay?: number; submissionEndDay: number; cutoffDay: number }
) & { effectiveOn?: string; effectiveAt?: string };

export type ApprovalWindowSettings = { active?: Schedule; scheduled?: Schedule };

export type ApprovalWindowDraft = {
  mode: "Days" | "Monthly";
  endDay: string;
  cutoffDay: string;
};

export const validApprovalDay = (value: string) => /^\d{1,2}$/.test(value) && Number(value) >= 1 && Number(value) <= 28;

export function approvalWindowValidationError(draft?: ApprovalWindowDraft) {
  if (draft?.mode !== "Monthly") return undefined;
  const { endDay, cutoffDay } = draft;
  if (!validApprovalDay(endDay) || !validApprovalDay(cutoffDay)) {
    return "Enter whole days from 1 to 28 for the approval window.";
  }
}

export function approvalWindowSelection(draft?: ApprovalWindowDraft): ApprovalWindowSelection | undefined {
  if (!draft || approvalWindowValidationError(draft)) return undefined;
  if (draft.mode === "Days") return { mode: "Days" };
  return {
    mode: "Monthly",
    submissionStartDay: null,
    submissionEndDay: Number(draft.endDay),
    cutoffDay: Number(draft.cutoffDay),
  };
}

export interface ApprovalPeriod {
  submissionFrom: string;
  submissionTo: string;
  cutoffDate: string;
}

export function configuredApprovalWindowMode(draft?: ApprovalWindowDraft, saved?: ApprovalWindowSettings) {
  return draft?.mode ?? saved?.scheduled?.mode ?? saved?.active?.mode ?? "Days";
}

export interface ApprovalWindowPreview extends ApprovalWindowSettings {
  active: Schedule;
  activePeriod?: ApprovalPeriod;
  upcomingPeriod?: ApprovalPeriod;
  scheduledPeriod?: ApprovalPeriod;
}

const days: ApprovalWindowPreview = { active: { mode: "Days" } };

export const approvalWindowApi = {
  async get(path: string): Promise<{ settings: ApprovalWindowPreview; supported: boolean }> {
    try {
      const data = await apiClient.get<ApprovalWindowPreview | undefined>(path);
      return { settings: data ?? days, supported: Boolean(data) };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return { settings: days, supported: false };
      }
      throw error;
    }
  },
  preview(path: string, input: ApprovalWindowSelection) {
    return apiClient.post<ApprovalWindowPreview>(`${path}/preview`, input);
  },
};

const istDate = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const istDateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export function formatApprovalDate(date: string) {
  return istDate.format(new Date(`${date}T00:00:00+05:30`));
}

export function formatApprovalCutoff(cutoffAt: string) {
  return istDate.format(new Date(Date.parse(cutoffAt) - 1));
}

export function formatApprovalActivation(effectiveAt: string) {
  return `${istDateTime.format(new Date(effectiveAt))} IST`;
}
