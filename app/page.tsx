import Link from "next/link";

import { getViewer } from "@/lib/authz/viewer";

/** Public landing page: never redirects, whether or not there is a viewer. */
export default async function HomePage() {
  const viewer = await getViewer();

  return (
    <main className="mx-auto w-full max-w-[780px] px-6 py-24">
      <h1 className="font-serif text-4xl font-bold">Historio</h1>
      <p className="mt-6 font-serif text-xl">
        Everything you&apos;ve read, on one map and one timeline.
      </p>
      <p className="text-ink-secondary mt-3 text-sm">
        Turn your Kindle and Readwise highlights into Insights: the events,
        people, places and concepts behind them.
      </p>
      <Link
        href={viewer ? "/library" : "/sign-in"}
        className="bg-ink text-paper mt-8 inline-block px-5 py-2.5 text-sm font-medium"
      >
        {viewer ? "Open the library" : "Sign in"}
      </Link>
    </main>
  );
}
