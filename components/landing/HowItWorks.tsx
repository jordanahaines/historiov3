import { DEMO_LIBRARY_HREF, DEMO_MAP_HREF } from "@/lib/landing/links";

import { DemoLink } from "./DemoLink";
import { HowItWorksStep } from "./HowItWorksStep";

const STEPS = [
  {
    title: "Start with the history you're familiar with",
    text: "Pick a few history books, upload your Goodreads list, or sync your whole library of Kindle notes and highlights.",
    image: {
      src: "/landing/step-1-sources.webp",
      alt: "Goodreads, Kindle highlights, Kindle Scribe notes and Readwise feeding into a shelf of nine history books: 9 books, 365 highlights",
      width: 560,
      height: 330,
    },
  },
  {
    title: "Build a library of insights",
    text: "Historio researches everything you add and creates insights from the people, places, events, and concepts relevant to your books and notes. Existing insights automatically get linked with new books and notes as they're added, empowering you to connect the dots and discover new connections.",
    image: {
      src: "/landing/step-2-insights.webp",
      alt: "Five history books (The Silk Roads, SPQR, The Empire of the Steppes, 1453, Guns, Germs & Steel) linked by shared insights such as Silk trade, Genghis Khan, Constantinople, Samarkand and the Black Death",
      width: 560,
      height: 340,
    },
    action: <DemoLink label="View Demo Library" href={DEMO_LIBRARY_HREF} />,
  },
  {
    title: "Place it in time and space",
    text: "See every insight on a map and a timeline. Group them by book, theme, era, or anything in between. Create your own maps and timelines that include the slices of history you find interesting, like these that show the most influential global cities over time, or these that map the locations of sunk U-boats and the boats they sank.",
    image: {
      src: "/landing/step-3-map-timeline.webp",
      alt: "Historio's split view: a map from Europe to Mongolia with pins for Constantinople, the Black Death, Samarkand and Genghis Khan beside a timeline from 1200 to 1500",
      width: 561,
      height: 271,
    },
    action: (
      <DemoLink
        label="View Demo Timeline & Map"
        href={DEMO_MAP_HREF}
        icon="split"
      />
    ),
  },
  {
    title: "Discover new connections",
    text: "Uncover historical coincidence: events that happened at the same time or in the same place, with no obvious link until now. Discuss insights in Reddit-style comment threads, or ask Histo Ryan, Historio's AI historian, for more context on anything you see in Historio.",
    image: {
      src: "/landing/step-4-coincidence.webp",
      alt: "A timeline showing the Fall of Constantinople and the Battle of Castillon both in 1453, with a comment thread where Histo Ryan, the AI historian, explains the artillery behind both",
      width: 560,
      height: 492,
    },
    action: <DemoLink label="Open Demo For You Page" />,
  },
];

export function HowItWorks() {
  return (
    <section
      aria-labelledby="how-it-works"
      className="border-border flex flex-col gap-11 border-t px-6 py-20 lg:px-[72px]"
    >
      <div className="flex flex-col gap-3.5">
        <h2
          id="how-it-works"
          className="font-serif text-[34px] leading-tight font-medium lg:text-[44px]"
        >
          As if reading history could be any more fun.
          <br />
          How Historio Works
        </h2>
        <span className="bg-ink block h-[3px] w-full" />
      </div>
      <ol className="flex flex-col">
        {STEPS.map((step, index) => (
          <HowItWorksStep
            key={step.title}
            number={index + 1}
            last={index === STEPS.length - 1}
            {...step}
          />
        ))}
      </ol>
    </section>
  );
}
