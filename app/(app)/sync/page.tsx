import { PageContainer } from "@/components/layout/PageContainer";
import { InboundAddress } from "@/components/sync/InboundAddress";
import { RecentSyncs } from "@/components/sync/RecentSyncs";
import { SourcesList } from "@/components/sync/SourcesList";
import { MarkerRule } from "@/components/library/MarkerRule";
import { getLastImportAt, listRecentSyncs } from "@/lib/authz/ingestion-events";
import { getInboundTokenForViewer } from "@/lib/authz/profiles";
import { requireViewer } from "@/lib/authz/viewer";
import { inboundAddress } from "@/lib/sync/inbound-address";

import { regenerateAddressAction } from "./actions";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="font-serif text-xl font-bold">{title}</h2>
      <MarkerRule className="mt-1 mb-4 h-[7px]" />
      {children}
    </section>
  );
}

export default async function SyncPage() {
  const viewer = await requireViewer();
  const [token, syncs, lastImportAt] = await Promise.all([
    getInboundTokenForViewer(viewer.id),
    listRecentSyncs(viewer.id),
    getLastImportAt(viewer.id),
  ]);
  const domain = process.env.INBOUND_EMAIL_DOMAIN;
  const address = token && domain ? inboundAddress(token, domain) : null;

  return (
    <PageContainer>
      <h1 className="font-serif text-4xl font-bold">Sync</h1>
      <Section title="Your inbound address">
        <InboundAddress
          address={address}
          regenerate={regenerateAddressAction}
        />
      </Section>
      <Section title="Sources">
        <SourcesList lastImportAt={lastImportAt} />
      </Section>
      <Section title="Recent syncs">
        <RecentSyncs syncs={syncs} />
      </Section>
    </PageContainer>
  );
}
