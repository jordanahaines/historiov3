"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

import { SubscribeModal } from "./SubscribeModal";

const OpenSubscribeContext = createContext<(() => void) | null>(null);

/** One Substack modal for the whole landing page; any Subscribe control opens it. */
export function SubscribeProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <OpenSubscribeContext.Provider value={() => setOpen(true)}>
      {children}
      <SubscribeModal open={open} onClose={() => setOpen(false)} />
    </OpenSubscribeContext.Provider>
  );
}

/** Opens the Substack modal. Must be used inside SubscribeProvider. */
export function useOpenSubscribe(): () => void {
  const open = useContext(OpenSubscribeContext);
  if (!open) throw new Error("useOpenSubscribe needs a SubscribeProvider");
  return open;
}
