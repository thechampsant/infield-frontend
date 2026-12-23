/** More than one person can hold the same request, so the second to act finds it closed. */
export const ALREADY_HANDLED = "Someone else has already handled this request.";

export function isAlreadyHandled(message: string): boolean {
  return /not in Pending_Approval status|already acted on|approval has changed|assignment changed/i.test(message);
}

/** null when every request went through. */
export function bulkOutcome(
  result: { succeeded?: unknown[]; failed?: unknown[] } | null | undefined,
  verb: "approved" | "rejected",
  skipped = 0,
): string | null {
  const notDone = (result?.failed?.length ?? 0) + skipped;
  return notDone ? `${result?.succeeded?.length ?? 0} ${verb}, ${notDone} not ${verb}.` : null;
}
