import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Drawer as Vaul } from 'vaul';
import { Icon } from '../../ui/icon';

/**
 * The bottom sheet of the app (`ui/sheet`) with a handle: it follows the finger and closes when it is thrown down. Focus goes
 * back to `returnTo`, since the opener is not a trigger of its own.
 */
export function Drawer({ open, onClose, title, note, returnTo, children }: { open: boolean; onClose: () => void; title: string; note: string; returnTo: () => HTMLElement | null; children: ReactNode }) {
  return (
    <Vaul.Root open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <Vaul.Portal>
        <Vaul.Overlay className="fixed inset-0 z-50 bg-sp-scrim" />
        <Vaul.Content
          onCloseAutoFocus={(e) => { e.preventDefault(); returnTo()?.focus(); }}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] w-full max-w-sp-column flex-col rounded-t-sp-sheet bg-sp-bg"
        >
          <span aria-hidden="true" className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-sp-pill bg-sp-dash opacity-60" />
          <div className="flex items-start justify-between gap-3 px-sp-page-x pt-3 pb-3">
            <div className="min-w-0">
              <Vaul.Title className="sp-title-card">{title}</Vaul.Title>
              <Vaul.Description className="sp-small mt-1 text-sp-muted">{note}</Vaul.Description>
            </div>
            <Vaul.Close aria-label="Luk" className="inline-flex size-sp-target shrink-0 items-center justify-center rounded-full bg-sp-surface text-sp-ink active:bg-sp-track">
              <Icon icon={X} />
            </Vaul.Close>
          </div>
          <div className="flex min-h-0 flex-col gap-sp-gap overflow-y-auto px-sp-page-x pb-sp-sheet">{children}</div>
        </Vaul.Content>
      </Vaul.Portal>
    </Vaul.Root>
  );
}
