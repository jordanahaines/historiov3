"use client";

import type { FormEvent } from "react";

import { SubstackIcon } from "./SubstackIcon";
import { useOpenSubscribe } from "./SubscribeProvider";

/**
 * The inline signup from the design. Substack has no public subscribe API, so
 * submitting opens Substack's own widget in the modal rather than posting the
 * address anywhere.
 */
export function SubstackEmailForm() {
  const openSubscribe = useOpenSubscribe();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    openSubscribe();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full flex-col gap-2 pt-2 sm:w-auto sm:flex-row sm:items-center"
    >
      <label htmlFor="landing-email" className="sr-only">
        Email address
      </label>
      <input
        id="landing-email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        className="border-border-strong text-ink placeholder:text-ink-muted focus:border-ink h-12 w-full border-b-[1.5px] bg-transparent px-0.5 text-[15px] outline-none sm:w-[320px]"
      />
      <button
        type="submit"
        className="bg-ink text-paper focus-visible:outline-link flex h-12 items-center justify-center gap-2.5 px-[22px] text-[15px] font-semibold whitespace-nowrap hover:bg-[#3d372f] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <SubstackIcon className="fill-paper" />
        Subscribe for Updates
      </button>
    </form>
  );
}
