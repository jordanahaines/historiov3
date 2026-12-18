"use server";

import { replaceInboundTokenForViewer } from "@/lib/authz/profiles";
import { getWritableViewer } from "@/lib/authz/viewer";
import {
  generateInboundToken,
  inboundAddress,
} from "@/lib/sync/inbound-address";

export type RegenerateResult =
  { ok: true; address: string } | { ok: false; error: string };

/** Issues the viewer a new inbound address; the old one stops working immediately. */
export async function regenerateAddressAction(): Promise<RegenerateResult> {
  const viewer = await getWritableViewer();
  if (!viewer) return { ok: false, error: "You're not signed in." };
  const domain = process.env.INBOUND_EMAIL_DOMAIN;
  if (!domain) return { ok: false, error: "The inbound domain isn't set up." };

  const token = generateInboundToken();
  const saved = await replaceInboundTokenForViewer(viewer.id, token);
  if (!saved) return { ok: false, error: "Couldn't change the address." };
  return { ok: true, address: inboundAddress(token, domain) };
}
