import Image from "next/image";
import type { ReactNode } from "react";

type HowItWorksStepProps = {
  number: number;
  title: string;
  text: string;
  image: { src: string; alt: string; width: number; height: number };
  action?: ReactNode;
  /** The last step has no connector line running down to the next one. */
  last?: boolean;
};

/** One numbered step: spine with number and connector, copy and action, illustration. */
export function HowItWorksStep({
  number,
  title,
  text,
  image,
  action,
  last = false,
}: HowItWorksStepProps) {
  return (
    <li className="flex gap-5 lg:gap-8">
      <div className="flex w-10 shrink-0 flex-col items-center gap-2">
        <span
          aria-hidden="true"
          className="bg-ink text-paper flex size-10 items-center justify-center rounded-full font-serif text-xl font-medium"
        >
          {number}
        </span>
        {last ? null : <span className="bg-border-strong w-0.5 flex-1" />}
      </div>
      <div
        className={`flex flex-1 flex-col gap-8 lg:flex-row lg:justify-between ${last ? "" : "pb-16"}`}
      >
        <div className="flex max-w-[440px] flex-col gap-3 pt-1">
          <h3 className="font-serif text-[30px] leading-tight font-medium">
            <span className="sr-only">Step {number}: </span>
            {title}
          </h3>
          <p className="text-ink-secondary font-serif text-[17px] leading-[26px]">
            {text}
          </p>
          {action ? <div className="pt-1">{action}</div> : null}
        </div>
        <Image
          src={image.src}
          alt={image.alt}
          width={image.width}
          height={image.height}
          className="h-auto w-full max-w-[560px] shrink-0"
        />
      </div>
    </li>
  );
}
