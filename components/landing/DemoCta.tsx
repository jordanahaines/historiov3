import { CheckItOutLink } from "./CheckItOutLink";

export function DemoCta() {
  return (
    <section className="px-6 pt-6 pb-24 lg:px-[72px]">
      <div className="border-ink flex flex-col items-start gap-8 border-t-[3px] border-b py-12 lg:flex-row lg:items-center lg:justify-around lg:gap-16">
        <div className="flex max-w-[760px] flex-col gap-3.5">
          <p className="text-ink-secondary text-xs font-semibold tracking-[1.6px]">
            VIEW DEMO
          </p>
          <h2 className="font-serif text-[30px] leading-[1.14] font-medium lg:text-4xl">
            See what Historio can do with actual notes and highlights from my
            reading
          </h2>
          <p className="text-ink-secondary font-serif text-lg leading-[27px]">
            The full library behind this page: 9 books, 365 highlights, 623
            insights, a map, a timeline and my handwritten margin notes.
          </p>
        </div>
        <CheckItOutLink size="lg" />
      </div>
    </section>
  );
}
