import { eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { profiles } from "@/lib/db/schema";

export type ProfileRef = { id: string };

/**
 * Resolves a user from the secret in their inbound address. This is the only
 * way the inbound webhook learns who an email belongs to. Tokens are stored
 * lowercase; the lookup is case-insensitive because email local parts aren't
 * reliably case-preserved.
 */
export async function getProfileByInboundToken(
  token: string,
): Promise<ProfileRef | null> {
  const [profile] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.inboundToken, token.trim().toLowerCase()))
    .limit(1);
  return profile ?? null;
}

/** For CLIs: confirms a profile exists before running work on its behalf. */
export async function getProfileById(id: string): Promise<ProfileRef | null> {
  const [profile] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.id, id))
    .limit(1);
  return profile ?? null;
}

export type ViewerProfile = { id: string; displayName: string };

/** The profile fields the app shell needs for the signed-in viewer. */
export async function getViewerProfile(
  id: string,
): Promise<ViewerProfile | null> {
  const [profile] = await db
    .select({ id: profiles.id, displayName: profiles.displayName })
    .from(profiles)
    .where(eq(profiles.id, id))
    .limit(1);
  return profile ?? null;
}

/** The viewer's inbound-address secret. */
export async function getInboundTokenForViewer(
  viewerId: string,
): Promise<string | null> {
  const [profile] = await db
    .select({ token: profiles.inboundToken })
    .from(profiles)
    .where(eq(profiles.id, viewerId))
    .limit(1);
  return profile?.token ?? null;
}

/** Replaces the viewer's inbound token; the old address stops working at once. */
export async function replaceInboundTokenForViewer(
  viewerId: string,
  token: string,
): Promise<boolean> {
  const updated = await db
    .update(profiles)
    .set({ inboundToken: token, updatedAt: new Date() })
    .where(eq(profiles.id, viewerId))
    .returning({ id: profiles.id });
  return updated.length > 0;
}
