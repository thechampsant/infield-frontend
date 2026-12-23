"use client";

import Link from "next/link";
import { Lock } from "lucide-react";

export function NoAccess({ backHref }: { backHref?: string }) {
  return (
    <section className="rbac-no-access" role="alert">
      <span className="rbac-no-access-icon" aria-hidden="true">
        <Lock size={22} />
      </span>
      <h1>You don&rsquo;t have access to this page</h1>
      <p>If you need it for your work, ask your Project Admin to add it to your access.</p>
      {backHref ? (
        <Link href={backHref} className="btn btn-primary">
          Go to my first page
        </Link>
      ) : null}
    </section>
  );
}
