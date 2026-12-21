import Image from "next/image";

import { CheckItOutLink } from "./CheckItOutLink";
import { ResultStatement } from "./ResultStatement";
import { SubscribeButton } from "./SubscribeButton";

const RESULTS = [
  {
    lead: "Connect",
    text: "histories you never knew overlapped through new insights and themes",
    tone: "border-type-event text-type-event",
  },
  {
    lead: "Wander",
    text: "into new history outside of but related to the stories you already love",
    tone: "border-type-person text-type-person",
  },
  {
    lead: "Share",
    text: "the best connections with others, and collaborate to write new histories with Historio's interactive tools",
    tone: "border-type-place text-type-place",
  },
];

export function Masthead() {
  return (
    <section className="flex flex-col gap-7 px-6 pt-12 pb-16 lg:px-[72px] lg:pt-16 lg:pb-[72px]">
      <h1 className="max-w-[1180px] font-serif text-[44px] leading-[1.05] font-medium lg:text-[68px]">
        Connections hide between your favorite histories.{" "}
        <br className="hidden lg:inline" />
        Let&apos;s find them.
      </h1>
      <div className="flex items-center gap-[72px]">
        <div className="flex flex-1 flex-col gap-7">
          <div className="text-ink-secondary flex flex-col gap-[30px] font-serif text-lg leading-[1.43] lg:text-[21px]">
            <p>
              Cohesive narratives make great history books. They also create
              edges that didn&apos;t actually exist in space or time as history
              played out. While one empire fell, another was rising a thousand
              miles away, trading the same silk, developing similar maths, and
              catching the same plagues.
            </p>
            <p>
              Historio uses AI to distill the core people, places, events, and
              ideas from your favorite histories, then plots them on new
              interactive maps and timelines to illustrate novel connections.
            </p>
          </div>
          <ul className="flex flex-col gap-6 sm:flex-row">
            {RESULTS.map((result) => (
              <ResultStatement key={result.lead} {...result} />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-8">
            <CheckItOutLink />
            <SubscribeButton />
          </div>
        </div>
        <Image
          src="/landing/globe-sketch.svg"
          alt="Pen sketch of a globe ringed by small medallions of historical figures, ships, crowns and monuments"
          width={496}
          height={328}
          unoptimized
          priority
          className="hidden w-[420px] shrink-0 lg:block xl:w-[496px]"
        />
      </div>
    </section>
  );
}
