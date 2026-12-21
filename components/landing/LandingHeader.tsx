import { CheckItOutLink } from "./CheckItOutLink";
import { GitHubStarLink } from "./GitHubStarLink";
import { SubscribeButton } from "./SubscribeButton";

export function LandingHeader({ stars }: { stars: number | null }) {
  return (
    <header className="border-border relative flex h-[72px] items-center justify-between border-b px-6 lg:px-[72px]">
      <span className="font-serif text-[26px] font-medium">Historio</span>
      <div className="flex items-center gap-4 sm:gap-7">
        <div className="hidden md:block">
          <GitHubStarLink stars={stars} />
        </div>
        <div className="hidden sm:block">
          <SubscribeButton />
        </div>
        <CheckItOutLink size="sm" />
      </div>
    </header>
  );
}
