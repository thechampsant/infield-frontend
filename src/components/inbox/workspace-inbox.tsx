"use client";

import { createContext, useContext } from "react";
import { FinanceInbox } from "./finance-inbox";
import { InboxView } from "./inbox-view";

export const FinanceInboxAccess = createContext<boolean | undefined>(undefined);

export function WorkspaceInbox() {
  const finance = useContext(FinanceInboxAccess);
  if (finance === undefined) return <p role="status">Loading Inbox…</p>;
  return finance ? <FinanceInbox /> : <InboxView />;
}
