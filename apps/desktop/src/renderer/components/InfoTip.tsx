import { useEffect, useId, useRef } from 'react';
import { HelpCircle } from 'lucide-react';
import { useActivePopoverStore } from '../hooks/useActivePopoverStore';

export interface InfoTipProps {
  label: string;
  content: string;
  testId?: string;
  tooltipTestId?: string;
  align?: 'start' | 'end';
  placement?: 'bottom' | 'top';
  nativeTitleOnly?: boolean;
}

/** Ayuda contextual compacta (`?`) exclusiva via useActivePopoverStore, con cierre por Esc y clic fuera. */
export function InfoTip({
  label,
  content,
  testId,
  tooltipTestId,
  align = 'start',
  placement = 'bottom',
  nativeTitleOnly = false,
}: InfoTipProps) {
  const reactId = useId();
  const popoverId = `infotip:${testId ?? 'tip'}:${reactId}`;
  const open = useActivePopoverStore((s) => s.activePopoverId === popoverId);
  const togglePopover = useActivePopoverStore((s) => s.togglePopover);
  const closePopover = useActivePopoverStore((s) => s.closePopover);
  const rootRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => () => useActivePopoverStore.getState().closePopover(popoverId), [popoverId]);

  useEffect(() => {
    if (!open || nativeTitleOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closePopover(popoverId);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        closePopover(popoverId);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [closePopover, nativeTitleOnly, open, popoverId]);

  if (nativeTitleOnly) {
    return (
      <span
        data-testid={testId}
        title={content}
        aria-label={label}
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500"
      >
        <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
      </span>
    );
  }

  const posCls = `${placement === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${align === 'end' ? 'right-0' : 'left-0'}`;

  return (
    <span ref={rootRef} className="relative inline-flex shrink-0 items-center">
      <button
        type="button"
        data-testid={testId}
        aria-label={label}
        aria-expanded={open}
        title={label}
        onClick={() => togglePopover(popoverId)}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-200 bg-slate-50 text-slate-500 transition-colors hover:border-brand-border hover:bg-brand-soft hover:text-brand-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring"
      >
        <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
      </button>
      {open && (
        <span
          role="tooltip"
          data-testid={tooltipTestId}
          className={`animate-popover-enter absolute z-40 w-64 max-w-[85vw] rounded-lg border border-brand-border bg-white p-2.5 text-left text-[11px] font-normal leading-relaxed text-slate-700 shadow-lg ${posCls}`}
        >
          {content}
        </span>
      )}
    </span>
  );
}
