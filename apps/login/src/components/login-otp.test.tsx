import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LoginOTP } from "./login-otp";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
}));

vi.mock("@/lib/server/session", () => ({
  updateOrCreateSession: vi.fn(),
}));

vi.mock("@/lib/server/text-code", () => ({
  sendTextCode: vi.fn(),
}));

vi.mock("@/lib/client", () => ({
  handleServerActionResponse: vi.fn(),
  completeFlowOrGetUrl: vi.fn(),
}));

describe("LoginOTP", () => {
  let mockUpdateOrCreateSession: ReturnType<typeof vi.fn>;
  let mockSendTextCode: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    vi.clearAllMocks();
    const { updateOrCreateSession } = await import("@/lib/server/session");
    mockUpdateOrCreateSession = vi.mocked(updateOrCreateSession);
    const { sendTextCode } = await import("@/lib/server/text-code");
    mockSendTextCode = vi.mocked(sendTextCode);
  });

  afterEach(cleanup);

  test("should autofocus the code input on mount", () => {
    const { getByTestId } = render(<LoginOTP host={null} method="time-based" />);
    expect(getByTestId("code-text-input")).toHaveFocus();
  });

  test("should display translated fallback error when OTP verification request rejects", async () => {
    mockUpdateOrCreateSession.mockRejectedValueOnce(new Error("network down"));

    render(<LoginOTP host={null} method="time-based" />);

    const input = screen.getByTestId("code-text-input");
    fireEvent.change(input, { target: { value: "123456" } });

    const submitButton = screen.getByTestId("submit-button");
    await waitFor(() => {
      expect(submitButton).not.toBeDisabled();
    });

    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByText("errors.couldNotVerifyCode")).toBeInTheDocument();
    });
  });

  // AwareSmith fork (as.8.3): the server action answers a refused code with its words (no throw, no HTTP 500)
  test("shows the server's words for a refused code and stays on the code step", async () => {
    mockUpdateOrCreateSession.mockResolvedValueOnce({
      error: "This code was already used. Wait for the next code, then enter it.",
    });
    const { completeFlowOrGetUrl } = await import("@/lib/client");

    render(<LoginOTP host={null} method="time-based" />);

    fireEvent.change(screen.getByTestId("code-text-input"), { target: { value: "123456" } });
    const submitButton = screen.getByTestId("submit-button");
    await waitFor(() => {
      expect(submitButton).not.toBeDisabled();
    });
    fireEvent.click(submitButton);

    await waitFor(() => {
      expect(screen.getByTestId("error")).toHaveTextContent(
        "This code was already used. Wait for the next code, then enter it.",
      );
    });
    expect(screen.getByTestId("code-text-input")).toBeInTheDocument();
    expect(vi.mocked(completeFlowOrGetUrl)).not.toHaveBeenCalled();
  });

  test("should display translated fallback error when OTP challenge request rejects", async () => {
    mockUpdateOrCreateSession.mockRejectedValueOnce(new Error("challenge request failed"));

    render(<LoginOTP host={null} method="sms" />);

    expect(screen.getByRole("button", { name: "verify.resendCode" })).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("errors.couldNotRequestChallenge")).toBeInTheDocument();
    });
  });

  // AwareSmith fork (as.8): SMS codes through the gateway (sendTextCode)
  describe("text codes through the gateway", () => {
    const BUSY = "Text codes are busy right now. Try again in an hour, or use your authenticator app.";
    const props = {
      host: null,
      loginName: "pat@example.com",
      sessionId: "session-1",
      organization: "org-1",
      requestId: "oidc_r1",
    };

    // (e)
    test("feature off: SMS keeps upstream's challenge request", async () => {
      mockUpdateOrCreateSession.mockResolvedValue({ sessionId: "session-1" });

      render(<LoginOTP {...props} method="sms" />);

      await waitFor(() => {
        expect(mockUpdateOrCreateSession).toHaveBeenCalledTimes(1);
      });
      expect(mockUpdateOrCreateSession.mock.calls[0][0].challenges.otpSms).toBeDefined();
      expect(mockSendTextCode).not.toHaveBeenCalled();
    });

    test("feature on: SMS asks sendTextCode on load and on resend, never updateOrCreateSession", async () => {
      mockSendTextCode.mockResolvedValue({});

      render(<LoginOTP {...props} method="sms" textCodeViaGateway />);

      await waitFor(() => {
        expect(mockSendTextCode).toHaveBeenCalledTimes(1);
      });
      expect(mockSendTextCode).toHaveBeenCalledWith({
        loginName: "pat@example.com",
        sessionId: "session-1",
        organization: "org-1",
        requestId: "oidc_r1",
      });

      const resend = screen.getByTestId("resend-button");
      await waitFor(() => {
        expect(resend).not.toBeDisabled();
      });
      fireEvent.click(resend);

      await waitFor(() => {
        expect(mockSendTextCode).toHaveBeenCalledTimes(2);
      });
      expect(mockUpdateOrCreateSession).not.toHaveBeenCalled();
      expect(screen.queryByTestId("error")).toBeNull();
    });

    test("feature on: the gateway's refusal shows in the error alert, and a later send clears it", async () => {
      mockSendTextCode.mockResolvedValueOnce({ error: BUSY }).mockResolvedValueOnce({});

      render(<LoginOTP {...props} method="sms" textCodeViaGateway />);

      await waitFor(() => {
        expect(screen.getByTestId("error").textContent).toContain(BUSY);
      });

      const resend = screen.getByTestId("resend-button");
      await waitFor(() => {
        expect(resend).not.toBeDisabled();
      });
      fireEvent.click(resend);

      await waitFor(() => {
        expect(screen.queryByTestId("error")).toBeNull();
      });
    });

    test("feature on: a failed server action shows the translated fallback", async () => {
      mockSendTextCode.mockRejectedValueOnce(new Error("network down"));

      render(<LoginOTP {...props} method="sms" textCodeViaGateway />);

      await waitFor(() => {
        expect(screen.getByText("errors.couldNotRequestChallenge")).toBeInTheDocument();
      });
    });

    test("feature on: email and TOTP are untouched", async () => {
      mockUpdateOrCreateSession.mockResolvedValue({ sessionId: "session-1" });

      render(<LoginOTP {...props} method="email" textCodeViaGateway />);
      await waitFor(() => {
        expect(mockUpdateOrCreateSession).toHaveBeenCalledTimes(1);
      });
      expect(mockUpdateOrCreateSession.mock.calls[0][0].challenges.otpEmail).toBeDefined();
      cleanup();

      render(<LoginOTP {...props} method="time-based" textCodeViaGateway />);
      expect(mockUpdateOrCreateSession).toHaveBeenCalledTimes(1);
      expect(mockSendTextCode).not.toHaveBeenCalled();
    });
  });
});
