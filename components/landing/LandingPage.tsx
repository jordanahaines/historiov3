import { DemoCta } from "./DemoCta";
import { HowItWorks } from "./HowItWorks";
import { LandingFooter } from "./LandingFooter";
import { LandingHeader } from "./LandingHeader";
import { Masthead } from "./Masthead";
import { SideProject } from "./SideProject";
import { SiteSketches } from "./SiteSketches";
import { SubscribeProvider } from "./SubscribeProvider";

/** The public marketing page at `/`, from the Landing Page v2 design. */
export function LandingPage({ stars }: { stars: number | null }) {
  return (
    <SubscribeProvider>
      <div className="bg-paper text-ink relative isolate flex min-h-full flex-col">
        <SiteSketches />
        <LandingHeader stars={stars} />
        <main className="relative mx-auto w-full max-w-[1440px] flex-1">
          <Masthead />
          <HowItWorks />
          <DemoCta />
          <SideProject />
        </main>
        <LandingFooter />
      </div>
    </SubscribeProvider>
  );
}
