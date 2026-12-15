// Aware Smith fork (as.8.4): the login's own accessibility findings (axe-core 4.14.0 on sales' login, memlayer #19620):
// the account-switch chevron had no name, the error box's text was 2.71:1 on its ground, and the password field's
// autocomplete token ("password") is not one the HTML spec knows. These pin the fixes.
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Alert, AlertType } from "./alert";
import { PasswordForm } from "./password-form";
import { UserAvatar } from "./user-avatar";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string) => `${ns ? ns + "." : ""}${key}`,
}));

vi.mock("@/lib/server/password", () => ({
  sendPassword: vi.fn(),
  resetPassword: vi.fn(),
}));

const here = (...p: string[]) => join(dirname(fileURLToPath(import.meta.url)), ...p);

describe("login accessibility (as.8.4)", () => {
  afterEach(cleanup);

  test("the account-switch link is named, and its icon is hidden from a screen reader", () => {
    const { container } = render(<UserAvatar loginName="dana@example.com" showDropdown={true} searchParams={{}} />);
    const link = container.querySelector('a[href^="/accounts"]');
    expect(link).not.toBeNull();
    expect(link?.getAttribute("aria-label")).toBe("accounts.switchAccount");
    expect(link?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  test("no account-switch link when the dropdown is off", () => {
    const { container } = render(<UserAvatar loginName="dana@example.com" showDropdown={false} />);
    expect(container.querySelector('a[href^="/accounts"]')).toBeNull();
  });

  test("the switch words are in English, which every other language falls back to", () => {
    const en = JSON.parse(readFileSync(here("..", "..", "locales", "en.json"), "utf8"));
    expect(en.accounts.switchAccount).toBe("Switch account");
  });

  test("the error box's text is dark enough for AA on its pale ground", () => {
    const { container } = render(<Alert>Could not verify OTP code</Alert>);
    const box = container.firstElementChild as HTMLElement;
    expect(box.className).toContain("text-yellow-800");
    expect(box.className).not.toContain("text-yellow-600");
    const info = render(<Alert type={AlertType.INFO}>note</Alert>).container.firstElementChild as HTMLElement;
    expect(info.className).not.toContain("text-yellow-800");
  });

  test("the password field asks for the current password", () => {
    const { getByTestId } = render(<PasswordForm loginSettings={undefined} loginName="dana@example.com" />);
    expect(getByTestId("password-text-input").getAttribute("autocomplete")).toBe("current-password");
  });

  test("every autocomplete token in the login's forms is one the HTML spec knows", () => {
    const known = new Set([
      "off",
      "on",
      "username",
      "current-password",
      "new-password",
      "one-time-code",
      "email",
      "given-name",
      "family-name",
      "name",
      "tel",
    ]);
    const files = [
      "password-form.tsx",
      "ldap-username-password-form.tsx",
      "register-form.tsx",
      "register-form-idp-incomplete.tsx",
      "username-form.tsx",
      "set-password-form.tsx",
      "set-register-password-form.tsx",
      "change-password-form.tsx",
      "login-otp.tsx",
      "verify-form.tsx",
      "device-code-form.tsx",
    ];
    for (const f of files) {
      const src = readFileSync(here(f), "utf8");
      for (const m of Array.from(src.matchAll(/autoComplete="([^"]*)"/g))) {
        expect(known.has(m[1]), `${f}: autoComplete="${m[1]}"`).toBe(true);
      }
    }
  });

  test("every page the login draws says its language", () => {
    const layout = readFileSync(here("..", "app", "(login)", "layout.tsx"), "utf8");
    expect(layout).toContain("<html lang={locale}");
    expect(readFileSync(here("..", "app", "global-error.tsx"), "utf8")).toContain('<html lang="en">');
    expect(readFileSync(here("..", "lib", "server", "flow-initiation.ts"), "utf8")).toContain('<html lang="en">');
  });
});
