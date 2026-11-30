import { describe, expect, it, vi } from "vitest";
import { turnstilePassed, turnstileSiteKey, verifyTurnstile } from "@/lib/turnstile";

const keys = { TURNSTILE_SITE_KEY: "0x4AAA-site", TURNSTILE_SECRET_KEY: "0x4AAA-secret" };
const reply = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));

describe("Cloudflare Turnstile", () => {
  it("is off unless both keys are set", async () => {
    expect(turnstileSiteKey({})).toBeNull();
    expect(turnstileSiteKey({ TURNSTILE_SITE_KEY: "x" })).toBeNull();
    expect(turnstileSiteKey(keys)).toBe("0x4AAA-site");
    const fetchImpl = reply({ success: false });
    expect(await verifyTurnstile("", "1.2.3.4", {}, fetchImpl)).toBe("disabled");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(turnstilePassed("disabled")).toBe(true);
  });

  it("refuses a missing token without calling Cloudflare", async () => {
    const fetchImpl = reply({ success: true });
    expect(await verifyTurnstile(null, "1.2.3.4", keys, fetchImpl)).toBe("missing");
    expect(await verifyTurnstile("   ", "1.2.3.4", keys, fetchImpl)).toBe("missing");
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(turnstilePassed("missing")).toBe(false);
  });

  it("accepts a valid token and sends the secret, token and visitor IP", async () => {
    const fetchImpl = reply({ success: true });
    expect(await verifyTurnstile("tok", "203.0.113.9", keys, fetchImpl)).toBe("ok");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    const body = init.body as URLSearchParams;
    expect(body.get("secret")).toBe("0x4AAA-secret");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("203.0.113.9");
  });

  it("rejects an invalid or reused token", async () => {
    expect(await verifyTurnstile("tok", "unknown", keys, reply({ success: false, "error-codes": ["timeout-or-duplicate"] }))).toBe("invalid");
  });

  it("fails closed when Cloudflare cannot be reached", async () => {
    const down = vi.fn(async () => {
      throw new Error("network down");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await verifyTurnstile("tok", null, keys, down)).toBe("unavailable");
    expect(await verifyTurnstile("tok", null, keys, reply({}, 500))).toBe("unavailable");
    expect(turnstilePassed("unavailable")).toBe(false);
  });
});
