import type { Route } from "next";
import type { StaffUserRecord } from "@/lib/auth/session";

const REDIRECT_BASE = "http://redirect.invalid";

/**
 * Returns a same-origin path for `raw`, or `fallback`. Resolves the value the
 * way the browser will, so protocol-relative (`//evil.com`), backslash
 * (`/\evil.com`) and tab/newline-smuggled forms cannot leave the origin.
 */
export function safeRedirectPath(raw: string | null, fallback: string): string {
  if (!raw || !raw.startsWith("/")) return fallback;
  try {
    const resolved = new URL(raw, REDIRECT_BASE);
    if (resolved.origin !== REDIRECT_BASE) return fallback;
    // Dot segments can collapse into "//evil.com", which leaves the origin on the next resolve.
    if (resolved.pathname.startsWith("//")) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback; // e.g. "//[" is not a parseable URL
  }
}

/**
 * Where a signed-in user goes: the page that asked for the login, unless `redirectTo`
 * holds them elsewhere first (pending, change password). "/" only leads back to login.
 */
export function postLoginTarget(redirectTo: string, next: string | null | undefined): string {
  if (redirectTo !== "/dashboard" || next === "/") return redirectTo;
  return safeRedirectPath(next ?? null, redirectTo);
}

/** Query that carries invite token + school between the login and register pages. */
export function authLinkQuery(
  token: string | undefined,
  school: string | undefined,
): Record<string, string> {
  return { ...(token ? { token } : {}), ...(school ? { school } : {}) };
}

export function getPostLoginRedirect(user: StaffUserRecord | null): Route {
  if (!user) return "/auth/login";
  if (user.status === "pending") return "/auth/pending";
  if (user.status === "deactivated") return "/auth/deactivated";
  if (user.mustChangePassword) return "/auth/change-password";
  if (!user.schoolId) return "/auth/pending";

  return "/dashboard";
}
