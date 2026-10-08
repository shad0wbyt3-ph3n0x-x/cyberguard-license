export const TIER_LIMITS = {
  free: { apps: 1, licenses: 25, subUsers: 0, label: "FREE", price: "$0" },
  pro: { apps: 5, licenses: Infinity, subUsers: 3, label: "PRO", price: "$10/yr" },
  business: { apps: Infinity, licenses: Infinity, subUsers: Infinity, label: "BUSINESS", price: "$24.99/yr" },
} as const;

export type Tier = keyof typeof TIER_LIMITS;

export function tierLabel(tier: Tier) {
  return TIER_LIMITS[tier].label;
}

export function formatLimit(n: number) {
  return n === Infinity ? "∞" : n.toString();
}
