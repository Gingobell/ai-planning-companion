import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resolveCurrentUser, type SessionUser } from "@/server/current-user";
import { AUTH_ERROR_MESSAGES } from "@/server/auth/error-messages";
import { ALICE, createIntegrationDb } from "@/server/testing/integration-db";

// Integration tests for the sign-in, sign-up and sign-out server actions (#25): the real actions and the
// settings record they create in a PGlite database. Neon Auth and Next.js's redirect are stand-ins; redirect
// throws, as the real one does, so a redirect ends the action.
type AuthResult = {
  data?: { user?: { id: string; email: string } | null };
  error?: { code?: string; status?: number };
};
const auth = vi.hoisted(() => ({
  signUp: { email: vi.fn<(input: unknown) => Promise<AuthResult>>() },
  signIn: { email: vi.fn<(input: unknown) => Promise<AuthResult>>() },
  signOut: vi.fn(async () => ({})),
}));
const db = await createIntegrationDb();

vi.mock("@/server/auth/neon-auth", () => ({ getAuth: () => auth, SIGN_IN_PATH: "/sign-in" }));
vi.mock("@/server/session", () => ({
  currentUserFor: (user: SessionUser) =>
    resolveCurrentUser(
      async () => user,
      () => db.repositories,
    ),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`);
  },
}));

const { signInAction, signOutAction, signUpAction } = await import("@/server/auth/actions");

const NEW_USER = "user-new";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

const signUpForm = form({
  email: "new@example.test",
  name: "New",
  password: "a long test password",
  timeZone: "America/New_York",
});

beforeEach(async () => {
  await db.reset();
  vi.clearAllMocks();
});

afterAll(async () => {
  await db.close();
});

describe("signUpAction", () => {
  it("creates the account's settings with the browser's time zone and opens the chat", async () => {
    auth.signUp.email.mockResolvedValue({ data: { user: { id: NEW_USER, email: "new@example.test" } } });

    await expect(signUpAction(null, signUpForm)).rejects.toThrow("redirect:/");

    expect(await db.as(NEW_USER).repos.user.get()).toMatchObject({
      timeZone: "America/New_York",
      availability: {},
      checkInTimes: [],
    });
  });

  it("returns a message that does not reveal whether the email is registered, and saves nothing", async () => {
    auth.signUp.email.mockResolvedValue({ error: { code: "USER_ALREADY_EXISTS", status: 422 } });

    expect(await signUpAction(null, signUpForm)).toEqual({ error: AUTH_ERROR_MESSAGES.signUp });
    expect(await db.as(NEW_USER).repos.user.get()).toBeUndefined();
  });

  it("does not create settings for an unknown time zone, and says so without database details", async () => {
    auth.signUp.email.mockResolvedValue({ data: { user: { id: NEW_USER, email: "new@example.test" } } });

    const result = await signUpAction(null, form({ email: "new@example.test", password: "x", timeZone: "Mars/Base" }));

    expect(result).toEqual({
      error: "Your account is ready, but your settings could not be saved. Please sign in again.",
    });
    expect(await db.as(NEW_USER).repos.user.get()).toBeUndefined();
  });
});

describe("signInAction", () => {
  it("keeps an existing user's settings as they are and opens the chat", async () => {
    const before = await db.as(ALICE).repos.user.get();
    auth.signIn.email.mockResolvedValue({ data: { user: { id: ALICE, email: "alice@example.test" } } });

    await expect(
      signInAction(null, form({ email: "alice@example.test", password: "x", timeZone: "Asia/Tokyo" })),
    ).rejects.toThrow("redirect:/");

    expect(await db.as(ALICE).repos.user.get()).toEqual(before);
  });

  it("rejects a wrong password with the generic message", async () => {
    auth.signIn.email.mockResolvedValue({ error: { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 } });

    expect(await signInAction(null, form({ email: "alice@example.test", password: "wrong", timeZone: "UTC" }))).toEqual(
      { error: AUTH_ERROR_MESSAGES.signIn },
    );
  });

  it("tells the user to retry when the sign-in service is down", async () => {
    auth.signIn.email.mockResolvedValue({ error: { status: 503 } });

    expect(await signInAction(null, form({ email: "alice@example.test", password: "x", timeZone: "UTC" }))).toEqual({
      error: AUTH_ERROR_MESSAGES.unavailable,
    });
  });
});

describe("signOutAction", () => {
  it("signs out with Neon Auth and goes to the sign-in page", async () => {
    await expect(signOutAction()).rejects.toThrow("redirect:/sign-in");
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });
});
