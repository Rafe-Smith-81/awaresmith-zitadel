// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

// AwareSmith fork (as.8): sendTextCode, with the Zitadel, cookie, key-file and gateway layers mocked.

vi.mock("next/headers", () => ({
  headers: vi.fn(),
}));

vi.mock("@/lib/service-url", () => ({
  getServiceConfig: vi.fn(),
}));

vi.mock("@/lib/zitadel", () => ({
  getSecuritySettings: vi.fn(),
  getSession: vi.fn(),
  setSession: vi.fn(),
}));

vi.mock("@/lib/cookies", () => ({
  getMostRecentSessionCookie: vi.fn(),
  getSessionCookieById: vi.fn(),
  getSessionCookieByLoginName: vi.fn(),
  updateSessionCookie: vi.fn(),
}));

vi.mock("node:fs/promises", () => ({
  readFile: vi.fn(),
}));

const logCalls: unknown[] = [];
vi.mock("@/lib/logger", () => ({
  createLogger: () => {
    const record =
      (level: string) =>
      (...args: unknown[]) =>
        logCalls.push([level, ...args]);
    return { debug: record("debug"), info: record("info"), warn: record("warn"), error: record("error") };
  },
}));

import {
  getMostRecentSessionCookie,
  getSessionCookieById,
  getSessionCookieByLoginName,
  updateSessionCookie,
} from "@/lib/cookies";
import { getServiceConfig } from "@/lib/service-url";
import { getSecuritySettings, getSession, setSession } from "@/lib/zitadel";
import { headers } from "next/headers";
import { readFile } from "node:fs/promises";
import { sendTextCode } from "./text-code";

const CODE = "482913";
const KEY = "test-gateway-key-0123456789";
const GATEWAY_URL = "http://gateway:8080/internal/text-codes/send";
const KEY_FILE = "/machinekey/text-code-login-key.txt";

const NEEDS_FIRST_FACTOR = "Sign in with your password first, then ask for a text code.";
const COULD_NOT_SEND = "We couldn't send a text code right now. Try again in a few minutes, or use your authenticator app.";
const BUSY = "Text codes are busy right now. Try again in an hour, or use your authenticator app.";

const cookie = {
  id: "session-1",
  token: "token-1",
  loginName: "pat@example.com",
  organization: "org-1",
  creationTs: "1",
  expirationTs: "2",
  changeTs: "3",
};

const user = { id: "user-1", loginName: "pat@example.com", organizationId: "org-1" };
const now = { seconds: BigInt(Math.floor(Date.now() / 1000)), nanos: 0 };
const later = { seconds: BigInt(Math.floor(Date.now() / 1000) + 3600), nanos: 0 };

function sessionWith(factors: Record<string, unknown>) {
  return { session: { id: cookie.id, expirationDate: later, factors } } as any;
}

const passwordSession = () => sessionWith({ user, password: { verifiedAt: now } });

function gatewayAnswers(status: number, body: unknown) {
  // a fresh Response per call: a body reads only once
  return vi.fn().mockImplementation(
    async () =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
}

// Every answer the action gives in this file, so none can carry the code (checked after each test).
const results: unknown[] = [];
async function send(command: Parameters<typeof sendTextCode>[0] = { sessionId: cookie.id }) {
  const result = await sendTextCode(command);
  results.push(result);
  expect(JSON.stringify(result)).not.toContain(CODE);
  return result;
}

describe("sendTextCode", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    results.length = 0;
    logCalls.length = 0;

    vi.stubEnv("AWARESMITH_TEXT_CODE_URL", GATEWAY_URL);
    vi.stubEnv("AWARESMITH_TEXT_CODE_KEY_FILE", KEY_FILE);

    vi.mocked(headers).mockResolvedValue({} as any);
    vi.mocked(getServiceConfig).mockReturnValue({ serviceConfig: {} } as any);
    vi.mocked(getSecuritySettings).mockResolvedValue({ embeddedIframe: { enabled: false } } as any);
    vi.mocked(getSessionCookieById).mockResolvedValue(cookie as any);
    vi.mocked(getSessionCookieByLoginName).mockResolvedValue(cookie as any);
    vi.mocked(getMostRecentSessionCookie).mockResolvedValue(cookie as any);
    vi.mocked(updateSessionCookie).mockResolvedValue(undefined as any);
    vi.mocked(readFile).mockResolvedValue(`  ${KEY}\n` as any);
    vi.mocked(getSession).mockResolvedValue(passwordSession());
    vi.mocked(setSession).mockResolvedValue({
      sessionToken: "token-2",
      details: { changeDate: now },
      challenges: { otpSms: CODE },
    } as any);

    fetchMock = gatewayAnswers(200, { sent: true });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();

    // (a) no answer and no log line ever carries the code or the key
    for (const result of results) {
      expect(JSON.stringify(result)).not.toContain(CODE);
    }
    const logged = JSON.stringify(logCalls, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    expect(logged).not.toContain(CODE);
    expect(logged).not.toContain(KEY);
  });

  test("asks Zitadel for the code, posts it to the gateway, and answers only an empty object", async () => {
    const result = await send({ sessionId: cookie.id, requestId: "oidc_req-1" });

    expect(result).toEqual({});

    expect(setSession).toHaveBeenCalledTimes(1);
    const setArgs = vi.mocked(setSession).mock.calls[0][0];
    expect(setArgs.sessionId).toBe(cookie.id);
    expect(setArgs.sessionToken).toBe(cookie.token);
    expect(setArgs.challenges?.otpSms?.returnCode).toBe(true);
    expect(setArgs.challenges?.otpEmail).toBeUndefined();

    // the cookie keeps the token Zitadel just issued
    expect(updateSessionCookie).toHaveBeenCalledTimes(1);
    const cookieArgs = vi.mocked(updateSessionCookie).mock.calls[0][0] as any;
    expect(cookieArgs.id).toBe(cookie.id);
    expect(cookieArgs.session.token).toBe("token-2");
    expect(cookieArgs.session.requestId).toBe("oidc_req-1");

    expect(readFile).toHaveBeenCalledWith(KEY_FILE, "utf8");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(GATEWAY_URL);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ userId: "user-1", code: CODE, purpose: "sign-in", sessionId: cookie.id });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.redirect).toBe("error");
  });

  test("finds the cookie by login name when there is no session id, then the most recent", async () => {
    await send({ loginName: "pat@example.com", organization: "org-1" });
    expect(getSessionCookieByLoginName).toHaveBeenCalledWith({ loginName: "pat@example.com", organization: "org-1" });
    expect(getSessionCookieById).not.toHaveBeenCalled();

    await send({});
    expect(getMostRecentSessionCookie).toHaveBeenCalledTimes(1);
  });

  test("accepts a passkey and an IdP sign-in as the first factor", async () => {
    vi.mocked(getSession).mockResolvedValueOnce(sessionWith({ user, webAuthN: { verifiedAt: now, userVerified: true } }));
    expect(await send()).toEqual({});

    vi.mocked(getSession).mockResolvedValueOnce(sessionWith({ user, intent: { verifiedAt: now } }));
    expect(await send()).toEqual({});

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  // (b)
  test.each([
    { name: "identify-only (a login name and nothing else)", factors: { user } },
    {
      name: "a security key only (U2F is a second factor)",
      factors: { user, webAuthN: { verifiedAt: now, userVerified: false } },
    },
    { name: "a TOTP check only", factors: { user, totp: { verifiedAt: now } } },
    { name: "no user id", factors: { user: { loginName: "pat@example.com" }, password: { verifiedAt: now } } },
  ])("refuses $name and texts no one", async ({ factors }) => {
    vi.mocked(getSession).mockResolvedValue(sessionWith(factors));

    expect(await send()).toEqual({ error: NEEDS_FIRST_FACTOR });

    expect(setSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("refuses an expired session", async () => {
    vi.mocked(getSession).mockResolvedValue({
      session: {
        id: cookie.id,
        expirationDate: { seconds: BigInt(1), nanos: 0 },
        factors: { user, password: { verifiedAt: now } },
      },
    } as any);

    expect(await send()).toEqual({ error: NEEDS_FIRST_FACTOR });
    expect(setSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("refuses when there is no session cookie", async () => {
    vi.mocked(getSessionCookieById).mockResolvedValue(undefined);

    expect(await send()).toEqual({ error: NEEDS_FIRST_FACTOR });
    expect(getSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  // (c)
  test("answers with the gateway's own words when it does not send", async () => {
    vi.stubGlobal("fetch", gatewayAnswers(200, { sent: false, reason: "busy", message: BUSY }));

    expect(await send()).toEqual({ error: BUSY });
  });

  // (d)
  test.each([
    { name: "500", fetch: () => gatewayAnswers(500, { sent: false, message: "boom" }) },
    { name: "401", fetch: () => gatewayAnswers(401, "") },
    { name: "400", fetch: () => gatewayAnswers(400, { sent: false, message: "bad request" }) },
    { name: "a body that is not JSON", fetch: () => gatewayAnswers(200, "<html>") },
    { name: "sent=false without a message", fetch: () => gatewayAnswers(200, { sent: false, reason: "x" }) },
    {
      name: "a timeout",
      fetch: () => vi.fn().mockRejectedValue(new DOMException("The operation was aborted due to timeout", "TimeoutError")),
    },
    { name: "a refused connection", fetch: () => vi.fn().mockRejectedValue(new TypeError("fetch failed")) },
  ])("answers the plain fallback on $name", async ({ fetch }) => {
    vi.stubGlobal("fetch", fetch());

    expect(await send()).toEqual({ error: COULD_NOT_SEND });
  });

  test("makes no code and calls no gateway when the key file is missing or empty", async () => {
    vi.mocked(readFile).mockRejectedValueOnce(Object.assign(new Error("ENOENT"), { code: "ENOENT" }));
    expect(await send()).toEqual({ error: COULD_NOT_SEND });

    vi.mocked(readFile).mockResolvedValueOnce("  \n" as any);
    expect(await send()).toEqual({ error: COULD_NOT_SEND });

    vi.stubEnv("AWARESMITH_TEXT_CODE_KEY_FILE", "");
    expect(await send()).toEqual({ error: COULD_NOT_SEND });

    expect(setSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("answers the fallback and calls no gateway when Zitadel fails or returns no code", async () => {
    vi.mocked(setSession).mockRejectedValueOnce(new Error("unavailable"));
    expect(await send()).toEqual({ error: COULD_NOT_SEND });

    vi.mocked(setSession).mockResolvedValueOnce({ sessionToken: "token-2", challenges: {} } as any);
    expect(await send()).toEqual({ error: COULD_NOT_SEND });

    vi.mocked(getSession).mockRejectedValueOnce(new Error("unavailable"));
    expect(await send()).toEqual({ error: COULD_NOT_SEND });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("does nothing while the feature is off", async () => {
    vi.stubEnv("AWARESMITH_TEXT_CODE_URL", "");

    expect(await send()).toEqual({ error: COULD_NOT_SEND });
    expect(getSessionCookieById).not.toHaveBeenCalled();
    expect(setSession).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
