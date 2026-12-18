import type { PeriodParts } from "@/lib/insights/period";

export type Lens = "books" | "highlights" | "insights";

export type InsightType = "event" | "person" | "place" | "concept";
export type InsightStatus = "published" | "hidden";
export type HighlightStatus =
  "pending" | "contextualized" | "researched" | "discarded" | "failed";

/** What a library entry is; Readwise brings articles, tweets and podcasts as well as books. */
export type BookKind = "book" | "article" | "tweet" | "podcast" | "other";

export type LibraryBook = {
  id: string;
  title: string;
  author: string | null;
  kind: BookKind;
  coverImageUrl: string | null;
  /** ISO timestamp of the most recent highlight (annotated, else created). */
  lastHighlightAt: string | null;
  highlightCount: number;
  /** Published insights linked to at least one of this book's highlights. */
  insightCount: number;
  /** ISO timestamp of the newest published insight linked to this book (created or last enriched); null with none. */
  latestInsightAt: string | null;
};

export type LibraryHighlight = {
  id: string;
  bookId: string;
  text: string;
  noteText: string | null;
  hasNoteImage: boolean;
  page: number | null;
  status: HighlightStatus;
  /** ISO timestamp: annotated_at, falling back to created_at. */
  capturedAt: string;
  /** ISO timestamp the row last changed; used to spot a stalled highlight. */
  updatedAt: string;
  /** The sync (ingestion event) that imported it; null for manual or CLI imports. */
  ingestionEventId: string | null;
  /** Published insights this highlight feeds. */
  insights: { id: string; title: string }[];
};

export type LibraryInsight = {
  id: string;
  type: InsightType;
  status: InsightStatus;
  title: string;
  aliases: string[];
  description: string | null;
  locationName: string | null;
  /** The insight's point on the map; null when it has none (or a non-point area). */
  location: { lng: number; lat: number } | null;
  period: PeriodParts;
  highlightCount: number;
  highlightIds: string[];
  bookIds: string[];
};

/** A sync that produced at least one of the viewer's highlights; labels the sync scope chip. */
export type LibrarySync = {
  id: string;
  /** ISO timestamp the email arrived. */
  at: string;
  bookTitle: string | null;
};

export type LibraryData = {
  books: LibraryBook[];
  highlights: LibraryHighlight[];
  insights: LibraryInsight[];
  syncs: LibrarySync[];
};

/** What the Library is scoped to, set only by relation links. */
export type Scope = {
  bookId?: string;
  highlightId?: string;
  /** Show only these highlights (the ones behind one insight). */
  insightHighlightIds?: string[];
  /** Show only highlights imported by this sync (ingestion event). */
  syncId?: string;
  /** Insights lens: show only insights linked to these highlights (a sync's). */
  syncHighlightIds?: string[];
};
