import type { ClaimTrackingDetails } from "@/lib/api/orient-claim-tracking-service";

const shortDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
const fullDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export function claimDate(value?: string | null, short = false) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : (short ? shortDate : fullDate).format(date);
}

export type ClaimApprovalStep = { title: string; note: string; tone: "info" | "done" | "failed" | "waiting" | "skipped" };
const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(" · ");

export function expenseTrail(detail: Pick<ClaimTrackingDetails,
  "status" | "history" | "payoutDate" | "validatedAt" | "skippedLevels" | "financeSince" | "submissionTime" | "employee" | "holder" | "approvalEnabled"
>) {
  const { status, history, payoutDate, validatedAt } = detail;
  const steps: ClaimApprovalStep[] = [];
  const approved = new Set<string>();
  const skipped = new Set(detail.skippedLevels);
  const finance = history.find(entry => entry.action === "MovedToFinance");
  const financeSince = detail.financeSince ?? finance?.timestamp;
  const skipBefore = (level: number) => {
    for (const n of skipped) {
      if (n >= level) continue;
      steps.push({ title: `L${n} not mapped`, note: "Level skipped", tone: "skipped" });
      skipped.delete(n);
    }
  };
  if (!history.some(e => ["Submitted", "Raised"].includes(e.action)) && detail.submissionTime) {
    steps.push({ title: "Submitted", note: join(claimDate(detail.submissionTime, true), detail.employee), tone: "info" });
  }
  for (const { action, stage, actor, timestamp, remarks } of history) {
    if (stage?.startsWith("L")) skipBefore(Number(stage.slice(1)));
    if (action === "MovedToFinance" || stage === "Project Admin") skipBefore(Infinity);
    const date = claimDate(timestamp, true);
    const by = stage ? " by " + stage : "";
    let title = action;
    let note = join(actor, date, remarks);
    let tone: ClaimApprovalStep["tone"] = "info";
    switch (action) {
      case "Raised": case "Submitted":
        title = "Submitted"; note = join(date, actor || detail.employee); break;
      case "Approved": case "AutoApproved":
        if (stage) approved.add(stage);
        title = (action === "Approved" ? "Approved" : "Auto-approved") + by;
        tone = "done"; break;
      case "Rejected": case "AutoRejected":
        title = action === "Rejected" ? "Rejected" + by : "Auto-rejected";
        if (action === "AutoRejected") note = join(remarks || stage, date);
        tone = "failed"; break;
      case "Withdrawn":
        title = "Withdrawn by employee"; note = join(date, remarks); tone = "skipped"; break;
      case "MovedToNext": title = "Moved to next level"; break;
      case "MovedToFinance": title = "Reached V5 Finance"; note = join(date, remarks); break;
      case "Validated": tone = "done"; break;
      case "Settled":
        if (payoutDate) note = join(note, "Payout date " + claimDate(payoutDate));
        tone = "done"; break;
    }
    steps.push({ title, note, tone });
  }
  const pending = status === "Pending L1" ? "L1"
    : ["Pending L2", "Moved to L2"].includes(status) ? "L2"
    : status === "With Project Admin" ? "Project Admin" : null;
  const closed = ["Rejected", "Auto-rejected", "Withdrawn"].includes(status);
  if (pending) {
    skipBefore(pending === "L1" ? 1 : pending === "L2" ? 2 : Infinity);
    const since = claimDate(history.at(-1)?.timestamp ?? detail.submissionTime, true);
    const holder = detail.holder?.replace(/ \(L[12]\)/g, "");
    steps.push({ title: "Waiting for " + pending, note: join(holder, since && "since " + since), tone: "waiting" });
  } else if (!closed) skipBefore(Infinity);
  if (status === "Pending Finance validation") {
    steps.push({ title: "Waiting for V5 Finance validation", note: "No time limit", tone: "waiting" });
  }
  if ((validatedAt || status === "Validated") && !history.some(e => e.action === "Validated")) {
    steps.push({ title: "Validated", note: join("V5 Finance", claimDate(validatedAt, true)), tone: "done" });
  }
  if (status === "Settled" && !history.some(e => e.action === "Settled")) {
    steps.push({ title: "Settled", note: payoutDate ? "Payout date " + claimDate(payoutDate) : "", tone: "done" });
  }
  const path = closed ? (finance ? "Closed at Finance" : "Closed before Finance")
    : pending ? "In approval"
    : detail.skippedLevels?.length ? (detail.skippedLevels.length === 1 ? "One level not mapped" : "Levels not mapped")
    : approved.size ? [...approved].join(" and ") + " approved"
    : detail.approvalEnabled === false ? "No approval workflow" : status;
  return { steps, path, financeSince };
}
