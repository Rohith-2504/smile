import type { ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AnimatePresence, motion } from "motion/react";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { Icon } from "./Icon";

/**
 * Centered accessible Modal dialog powered by Radix Dialog (focus trap, Escape, ARIA) + Motion.
 */
export function Modal({
  open,
  title,
  description,
  onClose,
  closeOnBackdrop = true,
  children,
}: {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  closeOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const prefs = usePrefs();
  const d = reducedMotion(prefs) ? 0 : 0.2;

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <AnimatePresence>
        {open && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild>
              <motion.div
                className="modal-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: d }}
              />
            </Dialog.Overlay>
            <div className="modal-center-layer">
              <Dialog.Content
                asChild
                onPointerDownOutside={(e) => {
                  if (!closeOnBackdrop) e.preventDefault();
                }}
              >
                <motion.div
                  className="modal-card"
                  initial={d === 0 ? false : { opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={d === 0 ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: d, ease: [0.22, 1, 0.36, 1] }}
                >
                  <div className="drawer-head">
                    <Dialog.Title asChild>
                      <h2>{title}</h2>
                    </Dialog.Title>
                    <Dialog.Close asChild>
                      <button type="button" className="icon-btn" aria-label="Close">
                        <Icon name="close" />
                      </button>
                    </Dialog.Close>
                  </div>
                  {description && <Dialog.Description className="muted small ui-dialog-desc">{description}</Dialog.Description>}
                  <div className="modal-body">{children}</div>
                </motion.div>
              </Dialog.Content>
            </div>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

/** Smile-styled confirmation dialog replacing browser-native window.confirm(). */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "Continue",
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} closeOnBackdrop={false}>
      <p className="ui-confirm-copy">{message}</p>
      <div className="row ui-confirm-actions">
        <button type="button" className={danger ? "btn small danger" : "btn small primary"} onClick={onConfirm}>
          {confirmLabel}
        </button>
        <button type="button" className="btn small ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Modal>
  );
}
