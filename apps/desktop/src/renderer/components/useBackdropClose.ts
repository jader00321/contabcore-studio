import { useCallback, useRef, type MouseEvent, type WheelEvent } from 'react';

export interface BackdropCloseProps {
  onMouseDown: (e: MouseEvent<HTMLElement>) => void;
  onClick: (e: MouseEvent<HTMLElement>) => void;
  onWheel: (e: WheelEvent<HTMLElement>) => void;
}

/** Reenvia el scroll del mouse sobre el backdrop al contenedor `<main data-shell-scroll="true">` de fondo. */
export function forwardBackdropWheelToMain(e: WheelEvent<HTMLElement>): void {
  if (e.target !== e.currentTarget) return;
  if (e.deltaY === 0 && e.deltaX === 0) return;
  const scrollTarget =
    document.querySelector<HTMLElement>('main[data-shell-scroll="true"]') ??
    document.querySelector<HTMLElement>('main');
  if (!scrollTarget) return;
  if (typeof scrollTarget.scrollBy === 'function') {
    scrollTarget.scrollBy({ top: e.deltaY, left: e.deltaX, behavior: 'auto' });
  } else {
    scrollTarget.scrollTop += e.deltaY;
  }
}

/**
 * Hook seguro contra cierres accidentales al seleccionar texto (drag-select):
 * solo dispara onClose cuando mouseDown y click ocurren directamente sobre el backdrop,
 * y reenvia el scroll de la rueda del mouse al fondo cuando `forwardWheel` esta activo.
 */
export function useBackdropClose(
  onClose?: () => void,
  enabled = true,
  forwardWheel = true,
): BackdropCloseProps {
  const startedOnBackdropRef = useRef(false);

  const onMouseDown = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      startedOnBackdropRef.current = enabled && e.target === e.currentTarget;
    },
    [enabled],
  );

  const onClick = useCallback(
    (e: MouseEvent<HTMLElement>) => {
      const shouldClose = enabled && startedOnBackdropRef.current && e.target === e.currentTarget;
      startedOnBackdropRef.current = false;
      if (shouldClose) {
        onClose?.();
      }
    },
    [enabled, onClose],
  );

  const onWheel = useCallback(
    (e: WheelEvent<HTMLElement>) => {
      if (!enabled || !forwardWheel) return;
      forwardBackdropWheelToMain(e);
    },
    [enabled, forwardWheel],
  );

  return { onMouseDown, onClick, onWheel };
}
