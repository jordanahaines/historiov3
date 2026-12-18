/**
 * Who is looking at the app. This is the ONLY place pages, Server Actions and
 * Route Handlers learn the viewer's id; nothing else may read a user id from a
 * request.
 *
 * Interim implementation: there is no real sign-in yet, so the viewer is
 * forced to the user named by the FORCED_VIEWER_ID env var. On the production
 * deployment that user is a public, READ-ONLY demo: pages show their library,
 * but mutating Server Actions use `getWritableViewer` and refuse. Real sign-in
 * (Supabase Auth) replaces `resolveViewer`'s body and adds the sign-in page and
 * sign-out; call sites don't change.
 */
import { redirect } from "next/navigation";
import { z } from "zod";

import { getViewerProfile, type ViewerProfile } from "@/lib/authz/profiles";

/**
 * `readOnly` is true for the forced demo user on the production deployment:
 * anyone can browse that library, so no one may change it (or spend credits).
 */
export type Viewer = ViewerProfile & { readOnly: boolean };

type ResolveDeps = {
  forcedId: string | undefined;
  vercelEnv: string | undefined;
  nodeEnv?: string | undefined;
  loadProfile: (id: string) => Promise<ViewerProfile | null>;
};

/** Exported for tests; the app uses getViewer / requireViewer. */
export async function resolveViewer(deps: ResolveDeps): Promise<Viewer | null> {
  // The demo user is shown on Vercel production (read-only), on preview and
  // development deploys, and locally. Anything else fails closed.
  const readOnly = deps.vercelEnv === "production";
  const allowed =
    readOnly ||
    deps.vercelEnv === "preview" ||
    deps.vercelEnv === "development" ||
    (deps.vercelEnv === undefined && deps.nodeEnv !== "production");
  if (!allowed) return null;
  const parsed = z.uuid().safeParse(deps.forcedId);
  if (!parsed.success) return null;
  const profile = await deps.loadProfile(parsed.data);
  return profile ? { ...profile, readOnly } : null;
}

export function getViewer(): Promise<Viewer | null> {
  return resolveViewer({
    forcedId: process.env.FORCED_VIEWER_ID,
    vercelEnv: process.env.VERCEL_ENV,
    nodeEnv: process.env.NODE_ENV,
    loadProfile: getViewerProfile,
  });
}

/** For mutating Server Actions: null for the read-only production demo. */
export async function getWritableViewer(): Promise<Viewer | null> {
  const viewer = await getViewer();
  return viewer && !viewer.readOnly ? viewer : null;
}

/** For pages and layouts: no viewer means /sign-in. */
export async function requireViewer(): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect("/sign-in");
  return viewer;
}
