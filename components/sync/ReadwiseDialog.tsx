"use client";

import { Modal } from "@heroui/react";
import type { ReactNode } from "react";

type ReadwiseDialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
};

/** The shared modal shell for the Readwise dialogs: dismissible, sharp corners, serif title. */
export function ReadwiseDialog({
  open,
  onClose,
  title,
  children,
  footer,
}: ReadwiseDialogProps) {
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
          aria-label={title}
          className="bg-panel w-full max-w-lg rounded-none p-6"
        >
          <Modal.CloseTrigger />
          <Modal.Header>
            <Modal.Heading className="font-serif text-2xl font-bold">
              {title}
            </Modal.Heading>
          </Modal.Header>
          <Modal.Body className="py-4">{children}</Modal.Body>
          {footer ? (
            <Modal.Footer className="flex items-center justify-end gap-3">
              {footer}
            </Modal.Footer>
          ) : null}
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
