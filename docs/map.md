# Map & Timeline: the map

`/map` shows the viewer's published insights as a Map, a Timeline or both (Split). `MapView` (`components/map/MapView.tsx`) owns all view state (view, link, search, filter, colour, type toggles, open insight, map camera) and mirrors it to the URL with `history.replaceState`; the server loads the library once (`getLibrary`).

## Data

`LibraryInsight.location` is `{ lng, lat } | null`, read with `ST_AsGeoJSON(i.location)` and parsed by `lib/map/geometry.ts` (`parsePointLocation`). Only points are drawn; a polygon or malformed geometry counts as "no location" (regions are a follow-up story).

## Pieces

- `components/map/LibraryMap.tsx`: thin MapLibre wrapper (props in, callbacks out): a clustered GeoJSON source for pins, a separate source for the selected pin so a cluster never swallows it, hover tooltip, Fit all, `onBoundsChange` (every move except the silent pan that clears the drawer) and `onCameraChange`. MapLibre is imported inside an effect (it needs the browser).
- `components/map/MiniMap.tsx`: the insight drawer's static map (`interactive: false`, one type-coloured pin, renders nothing on failure). `showsMiniMap` in `lib/map/features.ts` gates it: a point location and not a person.
- `lib/map/features.ts`: insights to GeoJSON pins; colours use literal hex (`TYPE_HEX`, design.md), books use `bookColor`; `spreadDuplicates` separates pins at identical coordinates.
- `lib/map/link-filter.ts`: Split's cross-filter (`filterByRange` for the map, `filterByBounds` for the timeline); the open insight always stays.
- `lib/timeline/url-state.ts`: `view`, `link`, `map` (camera) and the existing search/filter/colour params.

## Split view cross-filtering

Linked, the map shows insights whose period overlaps the timeline's visible range; the timeline shows insights located inside the map's visible area. The unfiltered set (`fitItems` / `fitPoints`) frames each view, so filtering never moves a camera and there is no feedback loop. A view that is unmounted forgets its range/bounds, and the next one reports afresh.

## Stadia Maps

The browser map uses Stadia's [domain-based authentication](https://docs.stadiamaps.com/authentication/): register the production domain in the Stadia dashboard and no key is needed. `localhost` works with nothing set (with strict rate limits).

`NEXT_PUBLIC_STADIA_MAPS_API_KEY` is optional and sent only when set. Use it where domain auth can't reach, such as Vercel preview addresses; it is visible in the page, so set it only in those environments. If Stadia refuses the request, the map panel shows "Couldn't load the map."

## MapLibre worker

The bundler can't locate MapLibre's web worker once it chunks the library, so `scripts/copy-maplibre-worker.mjs` (run by `predev` and `prebuild`) copies it to `public/vendor/` (gitignored) and `LibraryMap` calls `setWorkerUrl`. Run `node scripts/copy-maplibre-worker.mjs` once after installing if you start Next without `pnpm dev`.
