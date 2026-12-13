"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";

import "./LibraryMap.css";
import type { LngLat } from "@/lib/map/geometry";
import { mapStyleUrl } from "@/lib/map/style";

type MiniMapProps = {
  location: LngLat;
  /** Pin colour (a literal hex; MapLibre paint can't read CSS variables). */
  color: string;
  /** Names the map for screen readers, e.g. the place name or title. */
  label: string;
};

/** Copied into public/ by scripts/copy-maplibre-worker.mjs. */
const WORKER_URL = "/vendor/maplibre-gl-worker.mjs";
const API_KEY = process.env.NEXT_PUBLIC_STADIA_MAPS_API_KEY;
const ZOOM = 5;
const INK = "#2a2620";
const PAPER = "#f5f0e6";

/**
 * A static, non-interactive map of one point (design.md: Insight drawer). If
 * the map can't start or its style fails, it renders nothing, so the drawer
 * simply reads without it.
 */
export function MiniMap({ location, color, label }: MiniMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const { lng, lat } = location;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    let map: import("maplibre-gl").Map | null = null;

    void (async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled) return;
        maplibregl.setWorkerUrl(WORKER_URL);
        map = new maplibregl.Map({
          container,
          style: mapStyleUrl(API_KEY),
          center: [lng, lat],
          zoom: ZOOM,
          interactive: false,
          attributionControl: { compact: true },
        });
        const created = map;
        created.on("error", (event) => {
          console.error("Mini-map error", event.error);
          if (!created.loaded()) setFailed(true);
        });
        created.on("load", () => {
          created.addSource("pin", {
            type: "geojson",
            data: {
              type: "Feature",
              geometry: { type: "Point", coordinates: [lng, lat] },
              properties: {},
            },
          });
          created.addLayer({
            id: "pin",
            type: "circle",
            source: "pin",
            paint: {
              "circle-color": color,
              "circle-radius": 8,
              "circle-stroke-color": PAPER,
              "circle-stroke-width": 2,
            },
          });
          created.addLayer({
            id: "pin-ring",
            type: "circle",
            source: "pin",
            paint: {
              "circle-color": "rgba(0,0,0,0)",
              "circle-radius": 11,
              "circle-stroke-color": INK,
              "circle-stroke-width": 1,
            },
          });
        });
      } catch (error) {
        console.error("Mini-map failed to start", error);
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lng, lat, color]);

  if (failed) return null;

  return (
    <div
      role="img"
      aria-label={`Map of ${label}`}
      className="hm-map border-border-strong h-[140px] w-full shrink-0 border"
    >
      <div ref={containerRef} className="h-full w-full" />
    </div>
  );
}
