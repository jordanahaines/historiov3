const PATHS = {
  subscribe:
    "M0 5.4c10-1.4 20 0.9 30-0.6 15-1.6 30 1.6 45-0.4 10-0.8 18 1.4 25 0.4",
  ground: "M0 5.2c12-1.1 24 1 38-0.3 14-1.3 28 1.2 42-0.2 8-0.6 15 0.9 20 0.3",
};

type HandUnderlineProps = {
  variant?: keyof typeof PATHS;
  className?: string;
};

/** A slightly wobbly, hand-drawn rule that stretches to its container's width. */
export function HandUnderline({
  variant = "subscribe",
  className = "stroke-type-event h-[7px]",
}: HandUnderlineProps) {
  return (
    <svg
      viewBox="0 0 100 10"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`block w-full fill-none ${className}`}
    >
      <path
        d={PATHS[variant]}
        strokeWidth={2.4}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
