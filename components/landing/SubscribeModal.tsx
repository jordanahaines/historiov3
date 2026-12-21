"use client";

import { Modal } from "@heroui/react";

import { SUBSTACK_EMBED_URL } from "@/lib/landing/links";

import { SubstackIcon } from "./SubstackIcon";

type SubscribeModalProps = { open: boolean; onClose: () => void };

/** Substack's own subscribe widget in a dialog: Historio never handles the address. */
export function SubscribeModal({ open, onClose }: SubscribeModalProps) {
  return (
    <Modal.Backdrop
      isOpen={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      isDismissable
    >
      <Modal.Container>
        <Modal.Dialog
          aria-label="Subscribe for updates"
          className="bg-panel border-border-strong w-full max-w-[520px] rounded-none border p-7"
        >
          <Modal.CloseTrigger aria-label="Close" />
          <Modal.Header>
            <Modal.Heading className="flex items-center gap-2.5 font-serif text-2xl font-bold">
              <SubstackIcon />
              Subscribe for updates
            </Modal.Heading>
          </Modal.Header>
          <Modal.Body className="flex flex-col gap-4 py-4">
            <p className="text-ink-secondary text-sm leading-relaxed">
              I write about building Historio on my Substack, Learn Build Teach:
              what&apos;s working, what isn&apos;t, and a heads-up when Historio
              opens to more readers. Free, and you can unsubscribe any time.
            </p>
            <iframe
              src={SUBSTACK_EMBED_URL}
              title="Subscribe to Learn Build Teach on Substack"
              className="border-border h-[260px] w-full border bg-white"
              loading="lazy"
            />
            <p className="text-ink-muted text-xs">
              Subscriptions are handled by Substack. Historio doesn&apos;t store
              your email.
            </p>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
