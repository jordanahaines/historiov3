import { MapView } from "@/components/map/MapView";
import { getLibrary } from "@/lib/authz/library";
import { requireViewer } from "@/lib/authz/viewer";

import {
  getNoteImageUrlAction,
  hideInsightAction,
  restoreInsightAction,
} from "../library/actions";

type MapPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function MapPage({ searchParams }: MapPageProps) {
  const viewer = await requireViewer();
  const [data, params] = await Promise.all([
    getLibrary(viewer.id),
    searchParams,
  ]);

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const first = Array.isArray(value) ? value[0] : value;
    if (first !== undefined) search.set(key, first);
  }

  return (
    <MapView
      data={data}
      initialSearch={search.toString()}
      actions={{
        hideInsight: hideInsightAction,
        restoreInsight: restoreInsightAction,
        getNoteImageUrl: getNoteImageUrlAction,
      }}
    />
  );
}
