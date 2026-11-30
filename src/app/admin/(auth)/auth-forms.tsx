"use client";

import Image from "next/image";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useState, type FormEvent } from "react";
import { Button, Field, Input, PasswordInput } from "@/components/admin/ui";
import { login, requestPasswordReset, resetPassword, setupFirstAdmin, type FormState } from "@/app/admin/actions/auth";
import { TURNSTILE_FIELD, useTurnstile } from "@/components/turnstile";

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 py-12">
      <div className="w-full max-w-[400px]">
        <div className="mb-8 flex justify-center">
          <Image src="/brand/logo.png" alt="Spotlight Nigeria" width={158} height={44} priority />
        </div>
        <div className="rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm">
          <h1 className="text-lg font-semibold text-zinc-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-zinc-500">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </main>
  );
}

function Alert({ state }: { state: FormState }) {
  if (state?.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>;
  if (state?.message) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{state.message}</p>;
  return null;
}

/**
 * useActionState plus the Cloudflare Turnstile check (sign-in and password-reset request).
 * Waits for the token before sending, and takes a fresh one after every answer.
 */
function useCheckedAction(fn: (prev: FormState, formData: FormData) => Promise<FormState>) {
  const [state, dispatch, pending] = useActionState(fn, null);
  const turnstile = useTurnstile("en");
  const [verifying, setVerifying] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const { reset } = turnstile;
  useEffect(() => {
    if (state) reset();
  }, [state, reset]);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pending || verifying) return;
    const fd = new FormData(e.currentTarget);
    if (turnstile.enabled) {
      setVerifying(true);
      const token = await turnstile.getToken();
      setVerifying(false);
      if (!token) {
        setLocalError("Please complete the security check, then try again.");
        return;
      }
      fd.set(TURNSTILE_FIELD, token);
    }
    setLocalError(null);
    startTransition(() => dispatch(fd));
  };
  const shown: FormState = localError ? { error: localError } : state;
  return { state: shown, pending: pending || verifying, onSubmit, widget: turnstile.widget };
}

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const { state, pending, onSubmit, widget } = useCheckedAction(login);
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4">
      {notice && !state && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}
      <Alert state={state} />
      <input type="hidden" name="next" value={next ?? ""} />
      <Field label="Email">{(p) => <Input {...p} name="email" type="email" autoComplete="username" required autoFocus />}</Field>
      <Field label="Password">{(p) => <PasswordInput {...p} name="password" autoComplete="current-password" required />}</Field>
      {widget}
      <Button type="submit" variant="primary" className="w-full" loading={pending}>Sign in</Button>
      <p className="text-center text-sm">
        <Link href="/admin/reset-password/" className="text-zinc-500 hover:text-zinc-800">Forgot your password?</Link>
      </p>
    </form>
  );
}

export function SetupForm({ needsToken }: { needsToken: boolean }) {
  const [state, action, pending] = useActionState(setupFirstAdmin, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      {needsToken && (
        <Field label="Setup token" hint="The SETUP_TOKEN value from the server configuration." error={fe.setupToken}>
          {(p) => <Input {...p} name="setupToken" required autoComplete="off" />}
        </Field>
      )}
      <Field label="Your name" error={fe.name}>{(p) => <Input {...p} name="name" required autoComplete="name" />}</Field>
      <Field label="Email" error={fe.email}>{(p) => <Input {...p} name="email" type="email" required autoComplete="email" />}</Field>
      <Field label="Password" hint="At least 12 characters, mixing letters with numbers or symbols." error={fe.password}>
        {(p) => <PasswordInput {...p} name="password" required autoComplete="new-password" />}
      </Field>
      <Field label="Confirm password" error={fe.confirm}>{(p) => <PasswordInput {...p} name="confirm" required autoComplete="new-password" />}</Field>
      <Button type="submit" variant="primary" className="w-full" loading={pending}>Create administrator</Button>
    </form>
  );
}

export function RequestResetForm() {
  const { state, pending, onSubmit, widget } = useCheckedAction(requestPasswordReset);
  return (
    <form method="post" onSubmit={onSubmit} className="space-y-4">
      <Alert state={state} />
      <Field label="Email">{(p) => <Input {...p} name="email" type="email" required autoComplete="email" />}</Field>
      {widget}
      <Button type="submit" variant="primary" className="w-full" loading={pending}>Send reset link</Button>
      <p className="text-center text-sm"><Link href="/admin/login/" className="text-zinc-500 hover:text-zinc-800">Back to sign in</Link></p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetPassword, null);
  return (
    <form action={action} className="space-y-4">
      <Alert state={state} />
      <input type="hidden" name="token" value={token} />
      <Field label="New password" hint="At least 12 characters, mixing letters with numbers or symbols.">
        {(p) => <PasswordInput {...p} name="password" required autoComplete="new-password" />}
      </Field>
      <Field label="Confirm new password">{(p) => <PasswordInput {...p} name="confirm" required autoComplete="new-password" />}</Field>
      <Button type="submit" variant="primary" className="w-full" loading={pending}>Set new password</Button>
    </form>
  );
}
