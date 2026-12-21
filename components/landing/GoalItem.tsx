/** One of the "two and a half goals": circled number, then the goal. */
export function GoalItem({ number, text }: { number: string; text: string }) {
  const wide = number.length > 1;
  return (
    <li className="flex items-center gap-3">
      <span className="flex w-[38px] shrink-0 justify-center">
        <span
          className={`border-ink flex h-[30px] items-center justify-center rounded-full border-[1.5px] font-serif font-medium ${
            wide ? "w-[38px] text-[13px]" : "w-[30px] text-base"
          }`}
        >
          {number}
        </span>
      </span>
      <span className="font-serif text-[22px] leading-[29px] font-medium">
        {text}
      </span>
    </li>
  );
}
