import { beforeEach, describe, expect, it, vi } from "vitest";

// Integration tests for the auth route handler (#25): it hands every request to Neon Auth's handler and returns
// its answer unchanged, a success or a refusal. Neon Auth is a stand-in that records what it received.
type Context = { params: Promise<{ path: string[] }> };
const neon = vi.hoisted(() => ({
  GET: vi.fn<(request: Request, context: Context) => Promise<Response>>(),
  POST: vi.fn<(request: Request, context: Context) => Promise<Response>>(),
}));
vi.mock("@/server/auth/neon-auth", () => ({ getAuth: () => ({ handler: () => neon }) }));

const { GET, POST } = await import("./route");

const context = (...path: string[]): Context => ({ params: Promise.resolve({ path }) });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("auth route handler", () => {
  it("passes a GET request and its path to Neon Auth and returns its answer", async () => {
    neon.GET.mockResolvedValue(Response.json({ session: null }, { status: 200 }));
    const request = new Request("https://app.test/api/auth/get-session");
    const ctx = context("get-session");

    const response = await GET(request, ctx);

    expect(neon.GET).toHaveBeenCalledWith(request, ctx);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ session: null });
  });

  it("returns Neon Auth's refusal of a POST unchanged", async () => {
    neon.POST.mockResolvedValue(new Response("Unauthorized", { status: 401 }));
    const request = new Request("https://app.test/api/auth/sign-in/email", { method: "POST", body: "{}" });

    const response = await POST(request, context("sign-in", "email"));

    expect(neon.POST).toHaveBeenCalledTimes(1);
    expect(response.status).toBe(401);
  });
});
