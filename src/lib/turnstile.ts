import "server-only";

/**
 * Cloudflare Turnstile (bot check) for public forms and the admin sign-in / password-reset pages.
 *
 * Both TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must be set for it to be active. With either
 * missing, no widget is shown and nothing is checked, so the site keeps working without keys.
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Name of the form field that carries the token (Turnstile's own default). */
export const TURNSTILE_FIELD = "cf-turnstile-response";

type Env = Record<string, string | undefined>;

export function turnstileSiteKey(env: Env = process.env): string | null {
  const site = env.TURNSTILE_SITE_KEY?.trim();
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  return site && secret ? site : null;
}

export type TurnstileResult = "ok" | "disabled" | "missing" | "invalid" | "unavailable";

/**
 * Checks a token with Cloudflare. Fails closed: if Cloudflare cannot be reached the submission is
 * refused (the visitor is asked to try again) rather than let through unchecked.
 */
export async function verifyTurnstile(
  token: unknown,
  ip: string | null,
  env: Env = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<TurnstileResult> {
  if (!turnstileSiteKey(env)) return "disabled";
  const response = typeof token === "string" ? token.trim() : "";
  if (!response || response.length > 2048) return "missing";

  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET_KEY!.trim(), response });
  if (ip && ip !== "unknown") body.set("remoteip", ip);
  try {
    const res = await fetchImpl(VERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return "unavailable";
    const data = (await res.json()) as { success?: boolean; "error-codes"?: string[] };
    if (data.success) return "ok";
    const codes = data["error-codes"] ?? [];
    // A wrong secret key is a configuration problem, not a bot: log it so it gets noticed.
    if (codes.some((c) => c.includes("secret"))) console.error("turnstile configuration error:", codes.join(", "));
    return codes.includes("internal-error") ? "unavailable" : "invalid";
  } catch (err) {
    console.error("turnstile verification failed:", err instanceof Error ? err.message : "unknown error");
    return "unavailable";
  }
}

/** True when the request may go ahead (check passed, or Turnstile is not configured). */
export function turnstilePassed(result: TurnstileResult): boolean {
  return result === "ok" || result === "disabled";
}
