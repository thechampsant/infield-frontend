"use client";

import type { ReactNode } from "react";
import { useOptionalAuth } from "@/lib/auth/auth-context";
import { canUseControl, type ControlNeed } from "@/lib/auth/sub-admin";

/** Hides a control a sub-admin can't use. Everyone else always sees it. */
export function Allow({ children, ...need }: ControlNeed & { children: ReactNode }) {
  const user = useOptionalAuth()?.user;
  return canUseControl(user, need) ? <>{children}</> : null;
}
