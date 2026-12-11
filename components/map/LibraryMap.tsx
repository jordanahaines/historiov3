"use client";

import type { Map as MapLibreMap, GeoJSONSource, Popup } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useCallback, useEffect, useRef, useState } from "react";

import "./LibraryMap.css";
import type { PinCollection } from "@/lib/map/features";
import { boundsOf, type Bounds, type LngLat } from "@/lib/map/geometry";
import type { MapCamera } from "@/lib/timeline/url-state";

export type SelectedPin = LngLat & { id: string; color: string };

type MapProps = {
  /** The pins to draw (already filtered by search, filter, types and any link). */
  pins: PinCollection;
  /** What "fit all" and the first view frame; unaffected by the cross-filter. */
  fitPoints: LngLat[];
  /** The open insight's pin, drawn above the clusters so it is never swallowed. */
  selected: SelectedPin | null;
  /** Pixels at the right edge covered by a drawer; a selected pin is kept clear of it. */
  rightInset?: number;
  /** Restores a shared view; ignored when a pin is selected on load. */
  initialCamera: MapCamera | null;
  onSelect: (id: string | null) => void;
  /** After the user pans or zooms, and once after the first fit. */
  onBoundsChange?: (bounds: Bounds) => void;
  /** After any move, so the URL can mirror the camera. */
  onCameraChange?: (camera: MapCamera) => void;
  /** Changing this re-fits to everything (the split view's Reset). */
  resetKey?: number;
};

const STYLE_URL = "https://tiles.stadiamaps.com/styles/alidade_smooth.json";
/** Copied into public/ by scripts/copy-maplibre-worker.mjs (the bundler can't locate the worker itself). */
const WORKER_URL = "/vendor/maplibre-gl-worker.mjs";
const API_KEY = process.env.NEXT_PUBLIC_STADIA_MAPS_API_KEY;

const WORLD: MapCamera = { lat: 20, lng: 10, zoom: 1.5 };
const SELECT_ZOOM = 6;
const MAX_FIT_ZOOM = 8;
const CLUSTER_MAX_ZOOM = 16;
const REPORT_DELAY_MS = 150;

const INK = "#2a2620";
const PAPER = "#f5f0e6";
const FONT = ["Stadia Bold"];

const EMPTY: PinCollection = { type: "FeatureCollection", features: [] };

function boundsToObject(bounds: ReturnType<MapLibreMap["getBounds"]>): Bounds {
  return {
    west: bounds.getWest(),
    south: bounds.getSouth(),
    east: bounds.getEast(),
    north: bounds.getNorth(),
  };
}

/**
 * A thin wrapper around MapLibre GL JS on Stadia Maps: clustered pins coloured
 * by the parent, one emphasised selected pin, and reports of what the user is
 * looking at. It owns no data; reusable for saved maps, Boards and embeds.
 */
export function LibraryMap({
  pins,
  fitPoints,
  selected,
  rightInset = 0,
  initialCamera,
  onSelect,
  onBoundsChange,
  onCameraChange,
  resetKey = 0,
}: MapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  /** Only seeds the first view; later camera moves are the map's own. */
  const initialCameraRef = useRef(initialCamera);
  const readyRef = useRef(false);
  const fittedRef = useRef(false);
  const reportTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({
    pins,
    fitPoints,
    selected,
    rightInset,
    onSelect,
    onBoundsChange,
    onCameraChange,
  });
  useEffect(() => {
    latest.current = {
      pins,
      fitPoints,
      selected,
      rightInset,
      onSelect,
      onBoundsChange,
      onCameraChange,
    };
  });

  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!API_KEY);

  const scheduleReport = useCallback((report: boolean) => {
    if (reportTimer.current) clearTimeout(reportTimer.current);
    reportTimer.current = setTimeout(() => {
      const map = mapRef.current;
      if (!map) return;
      const center = map.getCenter();
      latest.current.onCameraChange?.({
        lat: center.lat,
        lng: center.lng,
        zoom: map.getZoom(),
      });
      if (report) {
        latest.current.onBoundsChange?.(boundsToObject(map.getBounds()));
      }
    }, REPORT_DELAY_MS);
  }, []);

  const fitAll = useCallback((animate: boolean) => {
    const map = mapRef.current;
    const { fitPoints: points, rightInset: inset } = latest.current;
    const box = boundsOf(points);
    if (!map || !box) return;
    map.fitBounds(
      [
        [box.west, box.south],
        [box.east, box.north],
      ],
      {
        padding: { top: 60, bottom: 40, left: 40, right: 40 + inset },
        maxZoom: MAX_FIT_ZOOM,
        animate,
      },
    );
  }, []);

  // Create the map once; MapLibre needs the browser, so it loads in the effect.
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !API_KEY) return;
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let popup: Popup | null = null;
    let observer: ResizeObserver | null = null;

    void (async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled) return;
        maplibregl.setWorkerUrl(WORKER_URL);
        const start = latest.current.selected
          ? {
              lat: latest.current.selected.lat,
              lng: latest.current.selected.lng,
              zoom: SELECT_ZOOM,
            }
          : (initialCameraRef.current ?? WORLD);
        map = new maplibregl.Map({
          container,
          style: `${STYLE_URL}?api_key=${API_KEY}`,
          center: [start.lng, start.lat],
          zoom: start.zoom,
          maxZoom: 18,
          attributionControl: { compact: true },
          dragRotate: false,
          pitchWithRotate: false,
          touchPitch: false,
        });
        map.touchZoomRotate.disableRotation();
        mapRef.current = map;
        const created = map;
        popup = new maplibregl.Popup({
          closeButton: false,
          closeOnClick: false,
          offset: 12,
        });

        created.on("error", (event) => {
          // A bad key or blocked domain fails the style before the map loads.
          if (!readyRef.current) setFailed(true);
          console.error("Map error", event.error);
        });

        created.on("load", () => {
          const map = created;
          const initial = latest.current;
          map.addSource("pins", {
            type: "geojson",
            data: initial.pins,
            cluster: true,
            clusterRadius: 44,
            clusterMaxZoom: CLUSTER_MAX_ZOOM,
          });
          map.addSource("selected", { type: "geojson", data: EMPTY });
          map.addLayer({
            id: "clusters",
            type: "circle",
            source: "pins",
            filter: ["has", "point_count"],
            paint: {
              "circle-color": INK,
              "circle-opacity": 0.88,
              "circle-stroke-color": PAPER,
              "circle-stroke-width": 1.5,
              "circle-radius": [
                "step",
                ["get", "point_count"],
                14,
                10,
                18,
                50,
                22,
              ],
            },
          });
          map.addLayer({
            id: "cluster-count",
            type: "symbol",
            source: "pins",
            filter: ["has", "point_count"],
            layout: {
              "text-field": ["get", "point_count_abbreviated"],
              "text-font": FONT,
              "text-size": 12,
              "text-allow-overlap": true,
            },
            paint: { "text-color": PAPER },
          });
          map.addLayer({
            id: "pin",
            type: "circle",
            source: "pins",
            filter: ["!", ["has", "point_count"]],
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": 7,
              "circle-stroke-color": PAPER,
              "circle-stroke-width": 1.5,
            },
          });
          map.addLayer({
            id: "selected-pin",
            type: "circle",
            source: "selected",
            paint: {
              "circle-color": ["get", "color"],
              "circle-radius": 10,
              "circle-stroke-color": INK,
              "circle-stroke-width": 3,
            },
          });

          const pointer = () => {
            map.getCanvas().style.cursor = "pointer";
          };
          const unpointer = () => {
            map.getCanvas().style.cursor = "";
          };
          map.on("mouseenter", "clusters", pointer);
          map.on("mouseleave", "clusters", unpointer);
          for (const layer of ["pin", "selected-pin"]) {
            map.on("mouseenter", layer, (event) => {
              pointer();
              const feature = event.features?.[0];
              if (!feature || !popup || feature.geometry.type !== "Point")
                return;
              popup
                .setLngLat(feature.geometry.coordinates as [number, number])
                .setText(String(feature.properties?.title ?? ""))
                .addTo(map!);
            });
            map.on("mouseleave", layer, () => {
              unpointer();
              popup?.remove();
            });
          }

          map.on("click", (event) => {
            const hits = map.queryRenderedFeatures(event.point, {
              layers: ["selected-pin", "pin", "clusters"],
            });
            const hit = hits[0];
            if (!hit) {
              latest.current.onSelect(null);
              return;
            }
            if (hit.layer.id === "clusters") {
              const source = map.getSource("pins") as GeoJSONSource;
              const clusterId = Number(hit.properties?.cluster_id);
              void source.getClusterExpansionZoom(clusterId).then((zoom) => {
                if (hit.geometry.type !== "Point") return;
                map.easeTo({
                  center: hit.geometry.coordinates as [number, number],
                  zoom: Math.min(zoom + 0.5, 18),
                });
              });
              return;
            }
            latest.current.onSelect(String(hit.properties?.id));
          });

          // Every move is reported except the ones we flag silent (the pan
          // that keeps a selected pin clear of the drawer). Wheel zooms, drags,
          // buttons, Fit all and cluster clicks all count as the user's.
          map.on("moveend", (event) => {
            const silent = Boolean((event as { silent?: boolean }).silent);
            scheduleReport(!silent);
          });

          readyRef.current = true;
          setReady(true);
        });

        observer = new ResizeObserver(() => created.resize());
        observer.observe(container);
      } catch (error) {
        // No WebGL, or the library failed to load.
        console.error("Map failed to start", error);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (reportTimer.current) clearTimeout(reportTimer.current);
      popup?.remove();
      map?.remove();
      mapRef.current = null;
      readyRef.current = false;
      fittedRef.current = false;
    };
    // The camera only seeds the first view; later moves are the map's own.
  }, [scheduleReport]);

  // Pins.
  useEffect(() => {
    if (!ready) return;
    const source = mapRef.current?.getSource("pins") as
      GeoJSONSource | undefined;
    source?.setData(pins);
  }, [ready, pins]);

  // The first view: fit everything, unless a shared link or an open insight set it.
  useEffect(() => {
    if (!ready || fittedRef.current) return;
    if (selected || initialCameraRef.current) {
      fittedRef.current = true;
      scheduleReport(true);
      return;
    }
    if (fitPoints.length === 0) return;
    fittedRef.current = true;
    fitAll(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitPoints, fitAll, scheduleReport]);

  // The selected pin: emphasise it and keep it clear of the drawer.
  const selectedId = selected?.id ?? null;
  useEffect(() => {
    if (!ready) return;
    const map = mapRef.current;
    const source = map?.getSource("selected") as GeoJSONSource | undefined;
    if (!map || !source) return;
    const current = latest.current.selected;
    source.setData(
      current
        ? {
            type: "FeatureCollection",
            features: [
              {
                type: "Feature",
                geometry: {
                  type: "Point",
                  coordinates: [current.lng, current.lat],
                },
                properties: { color: current.color },
              },
            ],
          }
        : EMPTY,
    );
    if (!current) return;
    const { x, y } = map.project([current.lng, current.lat]);
    const canvas = map.getCanvas();
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const usable = Math.max(width - rightInset, 120);
    const clear = x > 48 && x < usable - 48 && y > 48 && y < height - 48;
    if (clear) return;
    map.easeTo(
      {
        center: [current.lng, current.lat],
        zoom: Math.max(map.getZoom(), 4),
        offset: [-rightInset / 2, 0],
      },
      { silent: true },
    );
    // Re-run for the pin or the drawer, not for every colour/filter change.
  }, [ready, selectedId, rightInset]);

  // Recolouring (Book mode) updates the selected pin's colour too.
  const selectedColor = selected?.color;
  useEffect(() => {
    if (!ready || !selectedColor) return;
    const source = mapRef.current?.getSource("selected") as
      GeoJSONSource | undefined;
    const current = latest.current.selected;
    if (!source || !current) return;
    source.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [current.lng, current.lat] },
          properties: { color: selectedColor },
        },
      ],
    });
  }, [ready, selectedColor]);

  // Reset: re-fit to everything, as the user's own move so the other view hears it.
  const lastResetKey = useRef(resetKey);
  useEffect(() => {
    if (resetKey === lastResetKey.current) return;
    lastResetKey.current = resetKey;
    fitAll(true);
  }, [resetKey, fitAll]);

  function zoom(delta: number) {
    if (delta > 0) mapRef.current?.zoomIn();
    else mapRef.current?.zoomOut();
  }

  const controlClass =
    "text-ink focus-visible:outline-link flex size-8 items-center justify-center hover:bg-wash/60 focus-visible:outline-2";

  return (
    <div className="hm-map relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      {failed ? (
        <p
          role="alert"
          className="bg-panel text-ink-secondary absolute inset-0 flex items-center justify-center"
        >
          Couldn&apos;t load the map.
        </p>
      ) : (
        <div className="absolute top-4 right-4 z-10 flex items-start gap-2">
          <button
            type="button"
            onClick={() => fitAll(true)}
            className="bg-panel border-border-strong text-ink focus-visible:outline-link h-8 border px-3 text-xs font-medium focus-visible:outline-2"
          >
            Fit all
          </button>
          <div className="bg-panel border-border-strong flex flex-col border">
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => zoom(1)}
              className={controlClass}
            >
              +
            </button>
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => zoom(-1)}
              className={controlClass}
            >
              −
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
