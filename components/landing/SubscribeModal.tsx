"use client";

import { Modal } from "@heroui/react";
import Image from "next/image";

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
            <div className="flex items-start gap-4">
              <Image
                src="/landing/jordan.webp"
                alt="Jordan Haines"
                width={210}
                height={196}
                className="h-auto w-[88px] shrink-0"
              />
              <p className="text-ink-secondary text-sm leading-relaxed">
                I write about building Historio on my Substack, Learn, Build,
                Teach {`{Repeat}`}. Subscribe for updates on how I&apos;m
                building Historio, and other related musings.
              </p>
            </div>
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
