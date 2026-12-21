import Image from "next/image";

import type { SubstackPost } from "@/lib/landing/substack-feed";

import { GoalItem } from "./GoalItem";
import { RecentPosts } from "./RecentPosts";
import { SubstackEmailForm } from "./SubstackEmailForm";

const GOALS = [
  { number: "1", text: "Build the app I wish existed to explore history." },
  {
    number: "2",
    text: "Get really good at using AI to build, ship and scale a product.",
  },
  { number: "2.5", text: "Create something other Historynauts really enjoy." },
];

export function SideProject({ posts }: { posts: SubstackPost[] }) {
  return (
    <section className="border-border flex justify-center border-t px-6 py-[88px] lg:px-[72px]">
      <div className="flex w-full max-w-[1152px] flex-col gap-6">
        <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-end sm:justify-around sm:gap-9">
          <Image
            src="/landing/jordan.webp"
            alt="Jordan Haines, smiling"
            width={210}
            height={196}
            className="shrink-0"
          />
          <h2 className="max-w-[609px] font-serif text-[34px] leading-[1.1] font-medium lg:text-[44px]">
            Hi, I&apos;m Jordan. You&apos;ve stumbled upon my hobby project.
          </h2>
        </div>
        <div className="flex flex-col gap-10 lg:flex-row lg:gap-14">
          <div className="flex flex-1 flex-col gap-4">
            <p className="font-serif text-[19px] leading-[29px]">
              I have two and a half goals in building Historio:
            </p>
            <ol className="flex flex-col gap-3.5">
              {GOALS.map((goal) => (
                <GoalItem key={goal.number} {...goal} />
              ))}
            </ol>
            <p className="text-ink-secondary max-w-[638px] pt-2 font-serif text-[19px] leading-[29px]">
              I write about the experience of building Historio, including tools
              and strategies I find useful, along with related things, on my
              Substack.
            </p>
            <SubstackEmailForm />
          </div>
          <RecentPosts posts={posts} />
        </div>
      </div>
    </section>
  );
}
