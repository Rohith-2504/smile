import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { reducedMotion, usePrefs } from "../lib/prefs";
import { Icon } from "./Icon";

/** Centered Modal dialog portaled to document.body with Escape, focus restore, and scroll lock. */
export function Modal({
  open,
  title,
  onClose,
  closeOnBackdrop = true,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  closeOnBackdrop?: boolean;
  children: ReactNode;
}) {
  const prefs = usePrefs();
  const box = useRef<HTMLDivElement>(null);
  const before = useRef<Element | null>(null);

  useEffect(() => {
    if (!open) return;
    before.current = document.activeElement;
    const t = window.setTimeout(() => box.current?.focus(), 30);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    document.body.classList.add("no-scroll");
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("keydown", esc);
      document.body.classList.remove("no-scroll");
      (before.current as HTMLElement | null)?.focus?.();
    };
  }, [open, onClose]);

  const d = reducedMotion(prefs) ? 0 : 0.2;
  const node = (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: d }}
          onClick={() => closeOnBackdrop && onClose()}
        >
          <motion.div
            ref={box}
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: d, ease: "easeOut" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="drawer-head">
              <h2>{title}</h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                <Icon name="close" />
              </button>
            </div>
            <div className="modal-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return typeof document !== "undefined" ? createPortal(node, document.body) : null;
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
      <p style={{ margin: "0 0 16px" }}>{message}</p>
      <div className="row tight" style={{ justifyContent: "flex-end", gap: 8 }}>
        <button type="button" className="btn ghost small" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={danger ? "btn small danger" : "btn small primary"} onClick={onConfirm}>
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
