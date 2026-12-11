import { Code } from "@connectrpc/connect";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { clearSession, updateOrCreateSession } from "./session";

vi.mock("@zitadel/client", async () => {
  const { Code } = await import("@connectrpc/connect");
  return { Code, create: vi.fn((_schema: unknown, data: unknown) => data), Duration: {} };
});

vi.mock("@/lib/zitadel", () => ({
  deleteSession: vi.fn(),
  getLoginSettings: vi.fn(),
  getSecuritySettings: vi.fn(),
  humanMFAInitSkipped: vi.fn(),
  listAuthenticationMethodTypes: vi.fn(),
  listUsers: vi.fn(),
}));

vi.mock("@/lib/server/cookie", () => ({
  createSessionAndUpdateCookie: vi.fn(),
  setSessionAndUpdateCookie: vi.fn(),
}));

vi.mock("../cookies", () => ({
  getMostRecentSessionCookie: vi.fn(),
  getSessionCookieById: vi.fn(),
  getSessionCookieByLoginName: vi.fn(),
  removeSessionFromCookie: vi.fn(),
}));

vi.mock("../service-url", () => ({
  getServiceConfig: vi.fn(() => ({ serviceConfig: { baseUrl: "https://example.com" } })),
}));

vi.mock("../client", () => ({
  completeFlowOrGetUrl: vi.fn(),
}));

vi.mock("../session", () => ({
  isSessionValid: vi.fn(),
}));

vi.mock("./host", () => ({
  getPublicHost: vi.fn(() => "test.com"),
}));

vi.mock("./loginname", () => ({
  sendLoginname: vi.fn(),
}));

vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() => new Headers()),
}));

vi.mock("@/lib/grpc/interceptors/error-classification", () => ({
  isClassifiedError: (error: unknown) => error !== null && typeof error === "object" && "code" in error,
}));

const cookie = { id: "session-1", token: "token-1", loginName: "user@example.com" };

describe("clearSession", () => {
  let deleteSession: any;
  let getSecuritySettings: any;
  let getSessionCookieById: any;
  let removeSessionFromCookie: any;

  beforeEach(async () => {
    vi.clearAllMocks();
    const zitadel = await import("@/lib/zitadel");
    const cookies = await import("../cookies");
    deleteSession = vi.mocked(zitadel.deleteSession);
    getSecuritySettings = vi.mocked(zitadel.getSecuritySettings);
    getSessionCookieById = vi.mocked(cookies.getSessionCookieById);
    removeSessionFromCookie = vi.mocked(cookies.removeSessionFromCookie);

    getSessionCookieById.mockResolvedValue(cookie);
    getSecuritySettings.mockResolvedValue({ embeddedIframe: { enabled: true } });
  });

  test("deletes the session and prunes the cookie entry on success", async () => {
    deleteSession.mockResolvedValue({ details: {} });

    const res = await clearSession({ sessionId: "session-1" });

    expect(res).toBeUndefined();
    expect(deleteSession).toHaveBeenCalledWith(expect.objectContaining({ sessionId: "session-1", sessionToken: "token-1" }));
    expect(removeSessionFromCookie).toHaveBeenCalledWith({ session: cookie, iFrameEnabled: true });
  });

  test("prunes the cookie entry when the server rejects the cookie token (session gone or token stale)", async () => {
    deleteSession.mockRejectedValue({ code: Code.PermissionDenied });

    const res = await clearSession({ sessionId: "session-1" });

    expect(res).toBeUndefined();
    expect(removeSessionFromCookie).toHaveBeenCalledWith({ session: cookie, iFrameEnabled: true });
  });

  test("keeps the cookie entry and reports an error on any other failure", async () => {
    deleteSession.mockRejectedValue({ code: Code.Unavailable });

    const res = await clearSession({ sessionId: "session-1" });

    expect(res).toEqual({ error: "couldNotClearSession" });
    expect(removeSessionFromCookie).not.toHaveBeenCalled();
  });

  test("attempts the server-side delete even when security settings cannot be loaded", async () => {
    deleteSession.mockResolvedValue({ details: {} });
    getSecuritySettings.mockRejectedValue(new Error("settings unavailable"));

    await expect(clearSession({ sessionId: "session-1" })).rejects.toThrow("settings unavailable");

    expect(deleteSession).toHaveBeenCalledTimes(1);
    expect(removeSessionFromCookie).not.toHaveBeenCalled();
  });

  test("does nothing when the session id is not in the cookie", async () => {
    getSessionCookieById.mockResolvedValue(undefined);

    const res = await clearSession({ sessionId: "unknown" });

    expect(res).toBeUndefined();
    expect(deleteSession).not.toHaveBeenCalled();
  });
});

// AwareSmith fork (as.8.3): a wrong, reused or expired sign-in code (or a locked account) is answered as a refusal, the way a
// wrong password is; before, the stale-session retry sent the same code again and threw, which the browser saw as HTTP 500.
describe("updateOrCreateSession: a refused sign-in code", () => {
  let setSessionAndUpdateCookie: any;
  let createSessionAndUpdateCookie: any;
  let listUsers: any;
  let getLoginSettings: any;

  const zitadelError = (code: Code, rawMessage: string) => ({
    code,
    rawMessage,
    message: `[${code}] ${rawMessage}`,
    isUserError: true,
  });
  const totp = { totp: { code: "123456" } } as any;

  beforeEach(async () => {
    vi.clearAllMocks();
    const zitadel = await import("@/lib/zitadel");
    const cookies = await import("../cookies");
    const cookieLib = await import("@/lib/server/cookie");
    setSessionAndUpdateCookie = vi.mocked(cookieLib.setSessionAndUpdateCookie);
    createSessionAndUpdateCookie = vi.mocked(cookieLib.createSessionAndUpdateCookie);
    listUsers = vi.mocked(zitadel.listUsers);
    getLoginSettings = vi.mocked(zitadel.getLoginSettings);
    getLoginSettings.mockResolvedValue({});
    vi.mocked(cookies.getSessionCookieById).mockResolvedValue(cookie as any);
    listUsers.mockResolvedValue({ details: { totalResult: BigInt(1) }, result: [{ userId: "user-1" }] });
  });

  test.each([
    [
      "a wrong TOTP code",
      Code.InvalidArgument,
      "Errors.User.MFA.OTP.InvalidCode (EVENT-8isk2)",
      "errors.couldNotVerifyCode",
    ],
    ["a wrong TOTP code, translated", Code.InvalidArgument, "Invalid code (EVENT-8isk2)", "errors.couldNotVerifyCode"],
    ["a reused TOTP code", Code.InvalidArgument, "Errors.User.MFA.OTP.Reused (TOTP-Auw0a)", "errors.codeAlreadyUsed"],
    [
      "a reused TOTP code, translated",
      Code.InvalidArgument,
      "This code was already used. Please wait for a new code (TOTP-Auw0a)",
      "errors.codeAlreadyUsed",
    ],
    ["a locked account", Code.FailedPrecondition, "Errors.User.Locked (COMMAND-SF3fg)", "errors.accountLocked"],
  ])("%s answers the plain words and never retries the code", async (_name, code, rawMessage, words) => {
    setSessionAndUpdateCookie.mockRejectedValue(zitadelError(code, rawMessage));

    const res = await updateOrCreateSession({ sessionId: "session-1", checks: totp });

    expect(res).toEqual({ error: words });
    expect(listUsers).not.toHaveBeenCalled();
    expect(createSessionAndUpdateCookie).not.toHaveBeenCalled();
  });

  test.each([
    ["SMS", { otpSms: { code: "111111" } }, "Errors.User.Code.Invalid (CODE-woT0xc)", "errors.couldNotVerifyCode"],
    ["email", { otpEmail: { code: "111111" } }, "Errors.User.Code.Expired (CODE-QvUQ4P)", "errors.codeExpired"],
  ])("a refused %s code answers the plain words too", async (_name, checks, rawMessage, words) => {
    setSessionAndUpdateCookie.mockRejectedValue(zitadelError(Code.InvalidArgument, rawMessage));

    const res = await updateOrCreateSession({ sessionId: "session-1", checks: checks as any });

    expect(res).toEqual({ error: words });
    expect(createSessionAndUpdateCookie).not.toHaveBeenCalled();
  });

  test("a stale session still takes upstream's retry on a new session", async () => {
    setSessionAndUpdateCookie.mockRejectedValue(
      zitadelError(Code.FailedPrecondition, "Errors.Session.Terminated (COMMAND-Hewfq)"),
    );
    createSessionAndUpdateCookie.mockResolvedValue({
      session: { id: "session-2", factors: { user: { id: "user-1" } } },
      challenges: undefined,
    });

    const res = await updateOrCreateSession({ sessionId: "session-1", checks: totp });

    expect(createSessionAndUpdateCookie).toHaveBeenCalledTimes(1);
    expect(res).toEqual(expect.objectContaining({ sessionId: "session-2" }));
  });

  test("a code refusal key on a check that carries no code is not taken for a refused code", async () => {
    setSessionAndUpdateCookie.mockRejectedValue(
      zitadelError(Code.InvalidArgument, "Errors.User.MFA.OTP.InvalidCode (EVENT-8isk2)"),
    );
    createSessionAndUpdateCookie.mockRejectedValue(new Error("refused again"));

    await expect(
      updateOrCreateSession({ sessionId: "session-1", checks: { password: { password: "x" } } as any }),
    ).rejects.toThrow("refused again");
    expect(createSessionAndUpdateCookie).toHaveBeenCalledTimes(1);
  });

  test("a server failure during a code check still fails as one (it is not a refusal)", async () => {
    setSessionAndUpdateCookie.mockRejectedValue({
      code: Code.Unavailable,
      rawMessage: "upstream connect error",
      isUserError: false,
    });
    listUsers.mockResolvedValue({ details: { totalResult: BigInt(0) }, result: [] });

    await expect(updateOrCreateSession({ sessionId: "session-1", checks: totp })).rejects.toEqual(
      expect.objectContaining({ code: Code.Unavailable }),
    );
  });
});
