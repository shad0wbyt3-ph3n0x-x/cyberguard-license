import { describe, expect, it } from "vitest";
import { DEFAULT_APP_ORIGIN, getCheckoutOrigin } from "../../supabase/functions/stripe-checkout/origin";

describe("stripe checkout return destinations", () => {
  it("does not honor an untrusted caller-supplied origin", () => {
    const req = new Request("https://test.invalid/checkout", {
      headers: { Origin: "https://attacker.example" },
    });
    expect(getCheckoutOrigin(req)).toBe(DEFAULT_APP_ORIGIN);
  });

  it("keeps the application's own origin", () => {
    const req = new Request("https://test.invalid/checkout", {
      headers: { Origin: DEFAULT_APP_ORIGIN },
    });
    expect(getCheckoutOrigin(req)).toBe(DEFAULT_APP_ORIGIN);
  });
});
