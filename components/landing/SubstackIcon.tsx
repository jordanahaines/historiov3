/** Substack's bookmark mark, in its brand orange unless a class overrides the fill. */
export function SubstackIcon({
  className = "fill-[#FF6719]",
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="1.46 0 21.08 24"
      aria-hidden="true"
      className={`h-4 w-3.5 shrink-0 ${className}`}
    >
      <path d="M22.539 8.242H1.46V5.406h21.08v2.836zM1.46 10.812V24L12 18.11 22.54 24V10.812H1.46zM22.54 0H1.46v2.836h21.08V0z" />
    </svg>
  );
}
