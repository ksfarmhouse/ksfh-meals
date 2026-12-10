// Login check for admin server actions.
//
// middleware.ts only guards /admin pages. Server actions can be called with a
// direct POST, so each admin action checks the session itself too.

import { cookies } from "next/headers";
import { SESSION_COOKIE, verifySession } from "./session";

/// <summary>
/// What an admin action returns when the caller isn't logged in.
/// </summary>
export const NOT_ADMIN = { ok: false, error: "Your admin login expired. Log in again." } as const;

/// <summary>
/// True when the request carries a valid admin session cookie.
/// </summary>
/// <returns>Whether the caller is logged in as admin.</returns>
export async function isAdmin(): Promise<boolean> {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;

  return (await verifySession(cookie)) !== null;
}
