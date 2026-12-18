import type { ReactNode } from "react";

import { PAGE_WIDTH_CLASS } from "@/components/layout/page-width";

type PageContainerProps = { children: ReactNode };

/** The shared column for content pages (Sync, and any page that reads like a document). Same width as the Library. */
export function PageContainer({ children }: PageContainerProps) {
  return <main className={`${PAGE_WIDTH_CLASS} pt-10 pb-16`}>{children}</main>;
}
