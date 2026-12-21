type ResultStatementProps = {
  lead: string;
  text: string;
  /** Tailwind border and text classes for the type colour. */
  tone: string;
};

/** One of the masthead's "The result?" statements: coloured lead word over a short line. */
export function ResultStatement({ lead, text, tone }: ResultStatementProps) {
  return (
    <li className={`flex flex-1 flex-col gap-1.5 border-t-2 pt-3 ${tone}`}>
      <span className="font-serif text-2xl font-semibold">{lead}</span>
      <span className="text-ink-secondary text-[15px] leading-[22px]">
        {text}
      </span>
    </li>
  );
}
