"use client";

import { ApproverMapping } from "@/components/project-admin/uploaders/approver-mapping/approver-mapping";
import { canManageApprovers } from "@/lib/api/approver-mapping-service";
import { useOptionalAuth } from "@/lib/auth/auth-context";
import { useProjectContext } from "@/lib/project-admin/project-context";

export default function ApproverMappingPage() {
  const auth = useOptionalAuth();
  const { projectId, loading, error } = useProjectContext();
  if (loading || auth?.isLoading) return <p role="status">Loading project…</p>;
  if (error || !projectId) return <p role="alert">{error || "Select a project."}</p>;
  if (!canManageApprovers(auth?.user)) return <p role="alert">Administrator access to Uploaders is required.</p>;
  return <ApproverMapping key={projectId} projectId={projectId} />;
}
