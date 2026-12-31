// Only return customers to origins owned by this application.
export const DEFAULT_APP_ORIGIN = "https://cyberguard-license.lovable.app";

const ALLOWED_APP_ORIGINS = new Set([
  DEFAULT_APP_ORIGIN,
  "https://id-preview--bd27b829-44c4-4b78-afe5-35cb77173043.lovable.app",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
]);

export function getCheckoutOrigin(req: Request): string {
  const origin = req.headers.get("origin");
  return origin && ALLOWED_APP_ORIGINS.has(origin) ? origin : DEFAULT_APP_ORIGIN;
}
