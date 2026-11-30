"use client";

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";

/**
 * Cloudflare Turnstile widget for forms. The site key comes from the server (TURNSTILE_SITE_KEY,
 * read at runtime) through <TurnstileProvider>; without a key nothing is rendered or loaded.
 *
 * The widget uses the "interaction-only" appearance: most visitors never see it, and a
 * "Verify you are human" checkbox appears only when Cloudflare wants one.
 */

/** Form field that carries the token (must match TURNSTILE_FIELD in src/lib/turnstile.ts). */
export const TURNSTILE_FIELD = "cf-turnstile-response";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string | undefined;
  reset: (id: string) => void;
  remove: (id: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SiteKeyContext = createContext<string | null>(null);

export function TurnstileProvider({ siteKey, children }: { siteKey: string | null; children: ReactNode }) {
  return <SiteKeyContext.Provider value={siteKey}>{children}</SiteKeyContext.Provider>;
}

let scriptPromise: Promise<TurnstileApi> | null = null;

function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")));
    script.onerror = () => {
      scriptPromise = null;
      script.remove();
      reject(new Error("turnstile script failed to load"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Renders the widget and hands out tokens. `getToken()` waits (up to 10 s) for Cloudflare's
 * answer, including the time a visitor needs to tick the box; it resolves to "" when Turnstile
 * is not configured or no token arrived. Tokens are single-use: call `reset()` after each attempt.
 */
export function useTurnstile(language: string = "auto") {
  const siteKey = useContext(SiteKeyContext);
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef("");
  const waiters = useRef(new Set<(t: string) => void>());

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !container.current) return;
        widgetId.current =
          api.render(container.current, {
            sitekey: siteKey,
            appearance: "interaction-only",
            language,
            "response-field": false,
            callback: (t: string) => {
              token.current = t;
              for (const w of waiters.current) w(t);
              waiters.current.clear();
            },
            "expired-callback": () => {
              token.current = "";
            },
            "error-callback": () => {
              token.current = "";
            },
          }) ?? null;
      })
      .catch(() => {
        // Script blocked or offline: the server will refuse the submission and say why.
      });
    return () => {
      cancelled = true;
      if (widgetId.current && window.turnstile) window.turnstile.remove(widgetId.current);
      widgetId.current = null;
      token.current = "";
    };
  }, [siteKey, language]);

  const getToken = useCallback(
    (timeoutMs = 10_000): Promise<string> => {
      if (!siteKey) return Promise.resolve("");
      if (token.current) return Promise.resolve(token.current);
      return new Promise((resolve) => {
        const done = (t: string) => {
          clearTimeout(timer);
          waiters.current.delete(done);
          resolve(t);
        };
        const timer = setTimeout(() => done(""), timeoutMs);
        waiters.current.add(done);
      });
    },
    [siteKey],
  );

  const reset = useCallback(() => {
    token.current = "";
    if (widgetId.current && window.turnstile) window.turnstile.reset(widgetId.current);
  }, []);

  const widget = siteKey ? <div ref={container} className="turnstile-slot flex justify-center empty:hidden" /> : null;
  return { enabled: Boolean(siteKey), widget, getToken, reset };
}
