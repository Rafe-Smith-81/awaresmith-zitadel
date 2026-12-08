"use server";

// AwareSmith fork (as.8): the SMS sign-in code goes out through the AwareSmith gateway, not through
// Zitadel's SMS provider. Zitadel's HTTP SMS provider can't reach the gateway (its HTTP client deny
// list refuses every private address), and Zitadel sends notifications from its queue, so a refusal
// could never reach this screen. Here the login asks Zitadel for the code itself (`returnCode`) on
// the server, posts it to the gateway, and waits for the answer. The gateway runs the abuse guards
// and sends the text. The code never leaves the server: this action answers `{ error?: string }`
// and nothing else.
//
// On when AWARESMITH_TEXT_CODE_URL is set. Unset, the OTP page keeps upstream's path (Zitadel sends
// the text through its own provider).
//
// The only export is the server action. Everything else stays module-private, so the browser can't
// reach the `returnCode` request through any other entry point. `sanitizeChallenges` and the
// webAuthN-only projection in `updateOrCreateSession` (GHSA-3gwm-5wx8-4gm6) are untouched: this
// path never goes through them and never returns a challenge.

import {
  getMostRecentSessionCookie,
  getSessionCookieById,
  getSessionCookieByLoginName,
  updateSessionCookie,
} from "@/lib/cookies";
import { createLogger } from "@/lib/logger";
import { getServiceConfig } from "@/lib/service-url";
import { hasVerifiedPrimaryFactor } from "@/lib/session";
import { getSecuritySettings, getSession, setSession } from "@/lib/zitadel";
import { create, Duration, timestampMs } from "@zitadel/client";
import { RequestChallengesSchema } from "@zitadel/proto/zitadel/session/v2/challenge_pb";
import { Session } from "@zitadel/proto/zitadel/session/v2/session_pb";
import { headers } from "next/headers";
import { readFile } from "node:fs/promises";

const logger = createLogger("text-code");

const NEEDS_FIRST_FACTOR = "Sign in with your password first, then ask for a text code.";
const COULD_NOT_SEND = "We couldn't send a text code right now. Try again in a few minutes, or use your authenticator app.";

const GATEWAY_TIMEOUT_MS = 5000;
const MAX_MESSAGE_LENGTH = 300;

// Same as upstream's challenge-only request: `updateOrCreateSession` sets 24 hours when no check
// sets a lifetime.
const CHALLENGE_LIFETIME = { seconds: BigInt(60 * 60 * 24), nanos: 0 } as Duration;

export type SendTextCodeCommand = {
  loginName?: string;
  sessionId?: string;
  organization?: string;
  requestId?: string;
};

export async function sendTextCode(command: SendTextCodeCommand): Promise<{ error?: string }> {
  const url = process.env.AWARESMITH_TEXT_CODE_URL?.trim();
  if (!url) {
    return { error: COULD_NOT_SEND };
  }

  const { loginName, sessionId, organization, requestId } = command ?? {};

  // The same lookup as updateOrCreateSession: by session id, else by login name, else most recent.
  // Unlike it, no session is created when none is found.
  const recentCookie = sessionId
    ? await getSessionCookieById({ sessionId })
    : loginName
      ? await getSessionCookieByLoginName({ loginName, organization })
      : await getMostRecentSessionCookie();

  if (!recentCookie) {
    return { error: NEEDS_FIRST_FACTOR };
  }

  const _headers = await headers();
  const { serviceConfig } = getServiceConfig(_headers);

  let session: Session | undefined;
  try {
    const response = await getSession({ serviceConfig, sessionId: recentCookie.id, sessionToken: recentCookie.token });
    session = response?.session;
  } catch (error) {
    logger.warn("sendTextCode: could not read the session", { sessionId: recentCookie.id, error: errorName(error) });
    return { error: COULD_NOT_SEND };
  }

  // An identify-only session (a typed login name and nothing else) must never make us text anyone:
  // that is SMS pumping. A user id and a verified first factor come first.
  const userId = session?.factors?.user?.id;
  if (!session || !userId || !hasVerifiedPrimaryFactor(session).valid) {
    logger.warn("sendTextCode: refused, no verified first factor", { sessionId: recentCookie.id });
    return { error: NEEDS_FIRST_FACTOR };
  }

  // Read the key before Zitadel makes a code: without it nothing can be sent.
  const key = await readGatewayKey();
  if (!key) {
    logger.error("sendTextCode: the gateway key file is missing or empty");
    return { error: COULD_NOT_SEND };
  }

  let code: string | undefined;
  try {
    const updated = await setSession({
      serviceConfig,
      sessionId: recentCookie.id,
      sessionToken: recentCookie.token,
      challenges: create(RequestChallengesSchema, { otpSms: { returnCode: true } }),
      lifetime: CHALLENGE_LIFETIME,
    });

    code = updated?.challenges?.otpSms;

    if (!updated?.sessionToken) {
      throw new Error("Session could not be set");
    }

    // Keep the cookie's token current, as setSessionAndUpdateCookie does: Zitadel issues a new
    // session token with every update, and the code check that follows uses the cookie's token.
    const securitySettings = await getSecuritySettings({ serviceConfig });
    await updateSessionCookie({
      id: recentCookie.id,
      session: {
        id: recentCookie.id,
        token: updated.sessionToken,
        creationTs: recentCookie.creationTs,
        expirationTs: recentCookie.expirationTs,
        changeTs: updated.details?.changeDate ? `${timestampMs(updated.details.changeDate)}` : "",
        loginName: session.factors?.user?.loginName ?? "",
        organization: session.factors?.user?.organizationId ?? "",
        ...(requestId ? { requestId } : {}),
      },
      iFrameEnabled: !!securitySettings?.embeddedIframe?.enabled,
    });
  } catch (error) {
    logger.error("sendTextCode: could not request the SMS challenge", {
      sessionId: recentCookie.id,
      error: errorName(error),
    });
    return { error: COULD_NOT_SEND };
  }

  if (!code) {
    logger.error("sendTextCode: Zitadel returned no SMS code", { sessionId: recentCookie.id });
    return { error: COULD_NOT_SEND };
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ userId, code, purpose: "sign-in", sessionId: recentCookie.id }),
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
      // A redirect would carry the key somewhere else; the gateway never redirects this call.
      redirect: "error",
      cache: "no-store",
    });
  } catch (error) {
    logger.error("sendTextCode: the gateway did not answer", { sessionId: recentCookie.id, error: errorName(error) });
    return { error: COULD_NOT_SEND };
  }

  if (!response.ok) {
    logger.error("sendTextCode: the gateway refused the call", { sessionId: recentCookie.id, status: response.status });
    return { error: COULD_NOT_SEND };
  }

  let answer: { sent?: unknown; reason?: unknown; message?: unknown };
  try {
    answer = await response.json();
  } catch {
    logger.error("sendTextCode: the gateway's answer is not JSON", { sessionId: recentCookie.id });
    return { error: COULD_NOT_SEND };
  }

  if (answer?.sent === true) {
    return {};
  }

  // The gateway's words are the person's words ("Text codes are busy right now. ...").
  const message = typeof answer?.message === "string" ? answer.message.trim().slice(0, MAX_MESSAGE_LENGTH) : "";
  logger.warn("sendTextCode: the gateway did not send", {
    sessionId: recentCookie.id,
    reason: typeof answer?.reason === "string" ? answer.reason.slice(0, 64) : undefined,
  });

  return { error: answer?.sent === false && message ? message : COULD_NOT_SEND };
}

async function readGatewayKey(): Promise<string | undefined> {
  const file = process.env.AWARESMITH_TEXT_CODE_KEY_FILE?.trim();
  if (!file) {
    return undefined;
  }

  try {
    const key = (await readFile(file, "utf8")).trim();
    return key || undefined;
  } catch {
    return undefined;
  }
}

// Only the error's name goes to the log: a message or a cause could carry a request body.
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
