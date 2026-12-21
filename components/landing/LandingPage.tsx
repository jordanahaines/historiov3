import type { SubstackPost } from "@/lib/landing/substack-feed";

import { DemoCta } from "./DemoCta";
import { HowItWorks } from "./HowItWorks";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import { Masthead } from "./Masthead";
import { SideProject } from "./SideProject";
import { SubscribeProvider } from "./SubscribeProvider";

type LandingPageProps = { stars: number | null; posts: SubstackPost[] };

/** The public marketing page at `/`, from the Landing Page v2 design. */
export function LandingPage({ stars, posts }: LandingPageProps) {
  return (
    <SubscribeProvider>
      <div className="bg-paper text-ink flex min-h-full flex-col">
        <LandingHeader stars={stars} />
        <main className="mx-auto w-full max-w-[1440px] flex-1">
          <Masthead />
          <HowItWorks />
          <DemoCta />
          <SideProject posts={posts} />
        </main>
        <LandingFooter />
      </div>
    </SubscribeProvider>
  );
}
