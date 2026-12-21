import { KALOSAL_URL, SUBSTACK_URL } from "@/lib/landing/links";

const linkClass = "hover:text-ink underline-offset-2 hover:underline";

export function LandingFooter() {
  return (
    <footer className="border-border relative flex flex-col gap-3 border-t px-6 py-7 sm:flex-row sm:items-center sm:justify-between lg:px-[72px]">
      <span className="font-serif text-xl font-medium">Historio</span>
      <p className="text-ink-muted text-[13px]">
        Made for readers of history by Jordan Haines ·{" "}
        <a href={KALOSAL_URL} className={linkClass}>
          kalosal.com
        </a>{" "}
        ·{" "}
        <a href={SUBSTACK_URL} className={linkClass}>
          Substack
        </a>
      </p>
    </footer>
  );
}
