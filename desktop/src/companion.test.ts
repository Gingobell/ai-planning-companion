import { describe, expect, it } from "vitest";
import { appUrl, isSameOrigin, PRODUCTION_URL } from "./app-url";
import { shortcutAction } from "./window-toggle";

describe("shortcutAction", () => {
  it("shows a hidden window", () => {
    expect(shortcutAction({ visible: false, focused: false })).toBe("show");
  });

  it("brings a visible window behind another app forward", () => {
    expect(shortcutAction({ visible: true, focused: false })).toBe("show");
  });

  it("hides the window when it is in use", () => {
    expect(shortcutAction({ visible: true, focused: true })).toBe("hide");
  });
});

describe("appUrl", () => {
  it("defaults to production", () => {
    expect(appUrl(undefined)).toEqual({ kind: "ok", url: new URL(PRODUCTION_URL) });
    expect(appUrl("  ")).toEqual({ kind: "ok", url: new URL(PRODUCTION_URL) });
  });

  it("accepts a preview over https and keeps only the origin", () => {
    const result = appUrl("https://preview.vercel.app/goals?x=1");
    expect(result).toEqual({ kind: "ok", url: new URL("https://preview.vercel.app") });
  });

  it("accepts http only on this machine", () => {
    expect(appUrl("http://localhost:3000").kind).toBe("ok");
    expect(appUrl("http://127.0.0.1:3100").kind).toBe("ok");
    expect(appUrl("http://example.com").kind).toBe("invalid");
  });

  it("rejects other schemes and non-URLs", () => {
    expect(appUrl("file:///etc/passwd").kind).toBe("invalid");
    expect(appUrl("not a url").kind).toBe("invalid");
  });
});

describe("isSameOrigin", () => {
  const app = new URL("https://ai-planning-companion.vercel.app");

  it("keeps pages of the app inside the window", () => {
    expect(isSameOrigin("https://ai-planning-companion.vercel.app/sign-in", app)).toBe(true);
  });

  it("sends other sites and look-alike hosts out", () => {
    expect(isSameOrigin("https://ai-planning-companion.vercel.app.evil.com/", app)).toBe(false);
    expect(isSameOrigin("http://ai-planning-companion.vercel.app/", app)).toBe(false);
    expect(isSameOrigin("javascript:alert(1)", app)).toBe(false);
  });
});
