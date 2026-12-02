// Builds the link /files hands out to the Study Vault. It always goes to the
// Vault's /api/unlock route, which can carry two things:
//
//   key    — FILES_ACTIVE_KEY, for actives only. Shows actives-only files.
//   member — the member's ID and name, signed with FILES_MEMBER_SECRET so the
//            Vault knows who is uploading. Editing the ID breaks the signature.
//
// The signature covers JSON [id, name, exp]. The Vault checks it the same way
// (lib/memberToken.ts in the Vault), so change both sides together.

import { createHmac } from "crypto";
import { env } from "@/app/_lib/env";

// How long a link works after /files hands it out, so an old or copied link
// can't be reused to upload as someone else.
const LINK_LIFETIME_SECONDS = 10 * 60;

/// <summary>
/// The member a Vault link is being built for.
/// </summary>
export interface VaultVisitor {
  id: string;
  fullName: string;
  isActive: boolean;
}

/// <summary>
/// Builds the Study Vault link for a member.
/// </summary>
/// <param name="visitor">The member who entered their ID on /files.</param>
/// <returns>The link to hand back to the browser.</returns>
export function buildVaultUrl(visitor: VaultVisitor): string {
  const url = new URL("/api/unlock", env.FILES_LAN_URL);

  if (visitor.isActive && env.FILES_ACTIVE_KEY) {
    url.searchParams.set("key", env.FILES_ACTIVE_KEY);
  }

  if (env.FILES_MEMBER_SECRET) {
    addMemberSignature(url, visitor, env.FILES_MEMBER_SECRET);
  }

  return url.toString();
}

/// <summary>
/// Adds the member's ID, name, expiry time and signature to a Vault link.
/// </summary>
/// <param name="url">The link to add them to.</param>
/// <param name="visitor">The member the link is for.</param>
/// <param name="secret">FILES_MEMBER_SECRET, shared with the Vault.</param>
function addMemberSignature(url: URL, visitor: VaultVisitor, secret: string): void {
  const expiresAt = Math.floor(Date.now() / 1000) + LINK_LIFETIME_SECONDS;
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify([visitor.id, visitor.fullName, expiresAt]))
    .digest("hex");

  url.searchParams.set("member", visitor.id);
  url.searchParams.set("name", visitor.fullName);
  url.searchParams.set("exp", String(expiresAt));
  url.searchParams.set("sig", signature);
}
