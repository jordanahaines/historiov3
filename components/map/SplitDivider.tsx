"use client";

import { useRef, type KeyboardEvent, type PointerEvent } from "react";

type SplitDividerProps = {
  /** The timeline's share of the split container's width, 0 to 1. */
  value: number;
  min: number;
  max: number;
  /** The element whose width the fraction is measured against. */
  containerRef: React.RefObject<HTMLElement | null>;
  onChange: (next: number) => void;
};

const KEY_STEP = 0.02;

/** A draggable (and arrow-key) bar between the map and the timeline. */
export function SplitDivider({
  value,
  min,
  max,
  containerRef,
  onChange,
}: SplitDividerProps) {
  const dragging = useRef(false);

  function clamp(next: number) {
    return Math.min(Math.max(next, min), max);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const container = containerRef.current;
    if (!dragging.current || !container) return;
    const rect = container.getBoundingClientRect();
    if (rect.width === 0) return;
    onChange(clamp((rect.right - event.clientX) / rect.width));
  }

  function stopDragging(event: PointerEvent<HTMLDivElement>) {
    dragging.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    // The bar sits left of the timeline, so moving left widens it.
    if (event.key === "ArrowLeft") onChange(clamp(value + KEY_STEP));
    else if (event.key === "ArrowRight") onChange(clamp(value - KEY_STEP));
    else return;
    event.preventDefault();
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize map and timeline"
      aria-valuemin={Math.round(min * 100)}
      aria-valuemax={Math.round(max * 100)}
      aria-valuenow={Math.round(value * 100)}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onKeyDown={onKeyDown}
      className="group focus-visible:outline-link relative z-10 -mx-1 w-2 shrink-0 cursor-col-resize touch-none focus-visible:outline-2"
    >
      <div className="bg-border absolute inset-y-0 left-1/2 w-px -translate-x-1/2 group-hover:w-0.5 group-hover:bg-(--color-link) group-active:w-0.5 group-active:bg-(--color-link)" />
    </div>
  );
}
