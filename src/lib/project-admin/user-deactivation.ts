import { ApiError } from "@/lib/api/api-client";
import { projectUsersService, type DeactivationResult, type UserDeactivationImpact } from "@/lib/api/project-users-service";

/** Backend codes for a deactivation the server refused because of pending requests or open claims. */
export const DEACTIVATION_BLOCKED_CODES = new Set([
  "USER_HAS_OPEN_CLAIMS",
  "USER_HAS_PENDING_REQUESTS",
  "NO_PROJECT_ADMIN_FOR_REROUTE",
  "NO_CLAIM_REROUTE_DESTINATION",
  "INACTIVE_APPROVER_REROUTE_FAILED",
]);

/**
 * Deactivate a user. Return false when the server refused because of pending requests/claims;
 * its message (which lists the request types and managers) goes to onBlocked.
 */
export async function deactivateProjectUser(
  userId: string,
  onBlocked: (message: string, impact?: UserDeactivationImpact) => void,
  dateOfExit?: string,
  onSuccess?: (result: DeactivationResult) => void,
): Promise<boolean> {
  try {
    const result = await projectUsersService.delete(userId, dateOfExit);
    onSuccess?.(result ?? { movedClaimsCount: 0, movedRequestsCount: 0 });
    return true;
  } catch (error) {
    const code = error instanceof ApiError
      ? String(error.details?.code ?? error.errorCode ?? "")
      : "";
    if (error instanceof ApiError && error.status === 409 && DEACTIVATION_BLOCKED_CODES.has(code)) {
      if (code === "USER_HAS_OPEN_CLAIMS" && Array.isArray(error.details?.blockingClaims)) {
        onBlocked(error.message, {
          canDeactivate: false,
          code,
          message: error.message,
          approvalPendingTotal: 0,
          blockingClaims: error.details.blockingClaims,
          validatedClaimsCount: typeof error.details.validatedClaimsCount === "number"
            ? error.details.validatedClaimsCount
            : undefined,
        });
      } else {
        onBlocked(error.message);
      }
      return false;
    }
    throw error;
  }
}
