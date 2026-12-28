'use client';

import { useEffect, type ReactNode } from 'react';
import { SpinnerButton } from './SpinnerButton';

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Optional extra content (e.g. a reason textarea for the reject flow). */
  children?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-xl border border-line bg-card p-5 shadow-modal"
      >
        <h2 className="text-base font-semibold">{title}</h2>
        {message ? (
          <div className="mt-2 text-sm leading-6 text-muted">{message}</div>
        ) : null}
        {children}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <SpinnerButton variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </SpinnerButton>
          <SpinnerButton
            variant={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
            loading={busy}
          >
            {confirmLabel}
          </SpinnerButton>
        </div>
      </div>
    </div>
  );
}
