export const SITE_ORIGIN = "https://stealthbridge.vercel.app";
export const PUBLIC_ROUTES = ["/", "/send", "/business", "/developers", "/privacy", "/status"] as const;
export const absoluteUrl = (path: string): string => new URL(path, SITE_ORIGIN).toString();
