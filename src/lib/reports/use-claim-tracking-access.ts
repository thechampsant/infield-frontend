"use client";

import { useEffect, useState } from "react";
import { canRequestClaimTracking, orientClaimTrackingService } from "../api/orient-claim-tracking-service";
import type { BackendUser } from "../api/types";

export function useClaimTrackingAccess(projectId: string, user?: BackendUser | null) {
  const [access, setAccess] = useState<{ projectId: string; user: BackendUser }>();
  useEffect(() => {
    if (!user || !canRequestClaimTracking(projectId)) return;
    const request = new AbortController();
    orientClaimTrackingService.access(projectId, request.signal)
      .then(({ allowed }) => {
        if (!request.signal.aborted) setAccess(allowed ? { projectId, user } : undefined);
      })
      .catch(() => {
        if (!request.signal.aborted) setAccess(undefined);
      });
    return () => request.abort();
  }, [projectId, user]);
  return access?.projectId === projectId && access.user === user;
}
