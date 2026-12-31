"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, GitBranch } from "lucide-react";
import { approverMappingService } from "@/lib/api/approver-mapping-service";
import styles from "./mapping.module.css";

export function lastUpdated(date: string) {
  return new Date(date).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function MappingCard({ projectId, href }: { projectId: string; href: string }) {
  const [date, setDate] = useState<string | null>();
  useEffect(() => {
    let active = true;
    approverMappingService.coverage(projectId).then(
      result => { if (active) setDate(result.updatedAt); },
      () => { if (active) setDate(undefined); },
    );
    return () => { active = false; };
  }, [projectId]);
  return (
    <Link className={styles.shortcut} href={href}>
      <GitBranch size={21} aria-hidden />
      <div>
        <strong>Approvals · Approver Mapping</strong> <span className={styles.tag}>New</span>
        <div>Map employees to approvers outside the reporting line for levels set to Approver Mapping.</div>
      </div>
      <span>{date ? "Updated " + lastUpdated(date) : date === null ? "No uploads yet" : ""}</span>
      <ArrowRight size={18} aria-hidden />
    </Link>
  );
}
