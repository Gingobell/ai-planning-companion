// Which web app the companion loads (#39 M2). Only HTTPS, or plain HTTP on this machine, so a typo in APC_URL cannot
// send the session cookie to another site over an unencrypted connection.

export const PRODUCTION_URL = "https://ai-planning-companion.vercel.app";

export type AppUrlResult = { kind: "ok"; url: URL } | { kind: "invalid"; reason: string };

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function appUrl(configured: string | undefined): AppUrlResult {
  const raw = configured?.trim() || PRODUCTION_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { kind: "invalid", reason: `APC_URL is not a URL: ${raw}` };
  }
  if (url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname))) {
    return { kind: "ok", url: new URL(url.origin) };
  }
  return { kind: "invalid", reason: "APC_URL must use https, or http on localhost" };
}

export function isSameOrigin(target: string, app: URL): boolean {
  try {
    return new URL(target).origin === app.origin;
  } catch {
    return false;
  }
}
