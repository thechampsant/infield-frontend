"use client";

import { useEffect, useState } from "react";
import { rbacService } from "@/lib/api/rbac-service";
import type { BackendUser } from "@/lib/api/types";

export const SUB_ADMINS_CHANGED = "infield:sub-admins-changed";

/** Super Admins always get the menu; Project Admins only once it is turned on. */
export function useSubAdminsMenu(projectId: string, user: BackendUser | null): boolean {
  const role = (user?.role ?? "").toUpperCase();
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (!projectId || role !== "PROJECT_ADMIN") return;
    let active = true;
    const load = () =>
      rbacService
        .getSettings(projectId)
        .then((settings) => active && setEnabled(settings.enabled))
        .catch(() => active && setEnabled(false));
    void load();
    window.addEventListener(SUB_ADMINS_CHANGED, load);
    return () => {
      active = false;
      window.removeEventListener(SUB_ADMINS_CHANGED, load);
    };
  }, [projectId, role]);

  return role === "SUPER_ADMIN" || (role === "PROJECT_ADMIN" && enabled);
}
