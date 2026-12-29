"use client";

import { useEffect, useState } from "react";
import { canRequestClaimTracking, orientClaimTrackingService } from "../api/orient-claim-tracking-service";
import type { BackendUser } from "../api/types";

export function useClaimTrackingAccess(projectId: string, user?: BackendUser | null) {
  const [access, setAccess] = useState<{ projectId: string; user: BackendUser; allowed: boolean }>();
  useEffect(() => {
    if (!user || !canRequestClaimTracking(projectId)) return;
    const request = new AbortController();
    orientClaimTrackingService.access(projectId, request.signal)
      .then(({ allowed }) => {
        if (!request.signal.aborted) setAccess({ projectId, user, allowed });
      })
      .catch(() => {
        if (!request.signal.aborted) setAccess({ projectId, user, allowed: false });
      });
    return () => request.abort();
  }, [projectId, user]);
  if (!canRequestClaimTracking(projectId)) return false;
  return access?.projectId === projectId && access.user === user ? access.allowed : undefined;
}
