"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, LogOut } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { useAuth } from "@/lib/auth/auth-context";

const SignOutContext = createContext<(() => void) | null>(null);

export function useRequestSignOut() {
  const request = useContext(SignOutContext);
  if (!request) throw new Error("Sign-out requires a ProtectedShell");
  return request;
}

function SignOutDialog({ onCancel, onConfirm }: {
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <div className="if2-app signout-layer">
      <dialog
        ref={ref}
        className="so-modal-overlay"
        aria-labelledby="signoutTitle"
        aria-describedby="signoutDescription"
        onCancel={onCancel}
        onClick={(event) => {
          if (event.target === event.currentTarget) onCancel();
        }}
      >
        <div className="so-modal-card">
          <div className="so-modal-icon-row">
            <div className="so-modal-icon-circle">
              <LogOut />
            </div>
          </div>
          <div className="so-modal-body">
            <div className="so-modal-title" id="signoutTitle">
              Sign Out?
            </div>
            <div className="so-modal-desc" id="signoutDescription">
              Are you sure you want to log out? You&apos;ll need to sign in
              again to access your account and any unsynced data may be lost.
            </div>
          </div>
          <div className="so-modal-actions">
            <button
              type="button"
              className="so-btn so-btn-cancel"
              autoFocus
              onClick={onCancel}
            >
              No, Stay Logged In
            </button>
            <button
              type="button"
              className="so-btn so-btn-logout"
              onClick={onConfirm}
            >
              Yes, Sign Out
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

export function ProtectedShell({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<"idle" | "confirm" | "signingOut" | "signedOut">("idle");
  const { logout } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (phase !== "signedOut") return;
    const timer = window.setTimeout(() => router.replace("/login"), 3500);
    return () => window.clearTimeout(timer);
  }, [phase, router]);

  async function confirm() {
    setPhase("signingOut");
    await logout();
    setPhase("signedOut");
  }

  if (phase === "signingOut" || phase === "signedOut") {
    return (
      <div className="if2-app">
        <div className="logged-out-screen visible" role="status">
          {phase === "signingOut" ? "Signing out…" : (
            <>
              <div className="lo-check-circle"><Check /></div>
              <div className="lo-title">Signed Out</div>
              <div className="lo-sub">You&apos;ve been logged out successfully</div>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <SignOutContext.Provider value={() => setPhase("confirm")}>
      <ProtectedRoute>{children}</ProtectedRoute>
      {phase === "confirm" && (
        <SignOutDialog onCancel={() => setPhase("idle")} onConfirm={confirm} />
      )}
    </SignOutContext.Provider>
  );
}
