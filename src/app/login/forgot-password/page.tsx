"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { ApiError } from "@/lib/api/api-client";
import { authService } from "@/lib/api/auth-service";
import { formatApiError } from "@/lib/api/get-api-error-message";

type Step =
  | { name: "request" }
  | { name: "verify" }
  | { name: "complete"; resetToken: string }
  | { name: "success" };

const titles = {
  request: "Reset your password",
  verify: "Enter your verification code",
  complete: "Choose a new password",
  success: "Password updated",
};

const inputClass = "mt-2 h-11 w-full rounded-lg border border-white/20 bg-white/5 px-3 text-white focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400";

// Matches RESEND_INTERVAL_MS in the backend OTP dispatch repository.
const RESEND_INTERVAL_MS = 5 * 60 * 1000;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<Step>({ name: "request" });
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [retryTimes, setRetryTimes] = useState<Record<string, number>>({});
  const [now, setNow] = useState(Date.now);
  const emailKey = email.trim().toLowerCase();
  const retryAt = retryTimes[emailKey] ?? 0;
  const secondsLeft = Math.max(0, Math.ceil((retryAt - now) / 1000));
  const showTimer = secondsLeft > 0 && (step.name === "request" || step.name === "verify");

  useEffect(() => {
    if (!showTimer) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [showTimer, retryAt]);

  async function requestCode() {
    if (busy || retryAt > Date.now()) return;
    const value = email.trim();
    if (!value) {
      setError("Enter your registered email address.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await authService.requestPasswordReset(value);
      const requestedAt = Date.now();
      setNow(requestedAt);
      setRetryTimes((times) => ({ ...times, [emailKey]: requestedAt + RESEND_INTERVAL_MS }));
      setEmail(value);
      setStep({ name: "verify" });
    } catch (err) {
      setError(formatApiError(err, "Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (step.name === "request") return requestCode();
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      switch (step.name) {
        case "verify": {
          const otp = String(fields.get("otp"));
          const { resetToken } = await authService.verifyPasswordReset(email, otp);
          if (!resetToken) throw new Error("Verification failed. Request a new code.");
          setStep({ name: "complete", resetToken });
          break;
        }
        case "complete": {
          const password = String(fields.get("password"));
          if (password !== fields.get("confirm")) {
            setError("The passwords don’t match. Enter them again.");
            return;
          }
          await authService.completePasswordReset(step.resetToken, password);
          setStep({ name: "success" });
          break;
        }
      }
    } catch (err) {
      if (step.name === "complete" && err instanceof ApiError && err.status === 401) {
        setStep({ name: "request" });
        setError("Your reset session is no longer valid. Request a new code.");
      } else {
        setError(formatApiError(err, "Please try again."));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#0c1929] px-4 py-12 text-slate-300">
      <section className="w-full max-w-md rounded-2xl border border-white/10 bg-white/5 p-8 shadow-2xl">
        <h1 aria-live="polite" className="mb-5 text-xl font-semibold text-white">{titles[step.name]}</h1>
        {step.name === "success" ? (
          <p>You can now sign in with your new password.</p>
        ) : (
          <form key={step.name} onSubmit={submit}>
            <fieldset disabled={busy} className="space-y-5 text-sm">
              {step.name === "request" && (
                <label className="block">
                  Registered email address
                  <input className={inputClass} type="email" autoComplete="email" required
                    value={email} onChange={(event) => {
                      setEmail(event.target.value);
                      setNow(Date.now());
                    }} />
                </label>
              )}
              {step.name === "verify" && (
                <>
                  <p>If {email} is registered to an eligible account, we’ll send a verification code to that address.</p>
                  <label className="block">
                    Six-digit code
                    <input key={retryAt} className={inputClass} name="otp" inputMode="numeric" pattern="[0-9]{6}"
                      maxLength={6} autoComplete="one-time-code" required />
                  </label>
                </>
              )}
              {step.name === "complete" && (
                <>
                  <label className="block">
                    New password (at least 6 characters)
                    <input className={inputClass} name="password" type="password" minLength={6} autoComplete="new-password" required />
                  </label>
                  <label className="block">
                    Confirm new password
                    <input className={inputClass} name="confirm" type="password" autoComplete="new-password" required />
                  </label>
                </>
              )}
              {error && <p role="alert" className="text-red-300">{error}</p>}
              {showTimer && (
                <p role="timer" className="tabular-nums">
                  You can request another code in {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}.
                </p>
              )}
              <button className="h-11 w-full rounded-lg bg-[#2b59e0] font-medium text-white disabled:opacity-50" disabled={busy || (step.name === "request" && showTimer)}>
                {busy ? "Please wait…" : { request: "Send code", verify: "Verify code", complete: "Save new password" }[step.name]}
              </button>
              {step.name === "verify" && (
                <>
                  <button type="button" disabled={busy || showTimer} onClick={requestCode}
                    className="h-11 w-full rounded-lg border border-blue-300/50 font-medium text-blue-300 enabled:hover:bg-white/5 disabled:opacity-50">
                    Resend code
                  </button>
                  <button type="button" className="text-blue-300 hover:underline" onClick={() => {
                    setError("");
                    setStep({ name: "request" });
                  }}>
                    Change email address
                  </button>
                </>
              )}
              {step.name === "request" && showTimer && (
                <button type="button" className="text-blue-300 hover:underline" onClick={() => {
                  setEmail(email.trim());
                  setError("");
                  setStep({ name: "verify" });
                }}>
                  Enter existing code
                </button>
              )}
            </fieldset>
          </form>
        )}
        <Link href="/login/password" className="mt-6 inline-block text-sm text-blue-300 hover:underline">Back to sign in</Link>
      </section>
    </main>
  );
}
