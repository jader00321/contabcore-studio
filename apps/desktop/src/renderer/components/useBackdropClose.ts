import { useCallback, useRef, type MouseEvent } from 'react';

export interface BackdropCloseProps {
  onMouseDown: (e: MouseEvent<HTMLElement>) => void;
  onClick: (e: MouseEvent<HTMLElement>) => void;
}

/**
 * Hook seguro contra cierres accidentales al seleccionar texto (drag-select):
 * solo dispara onClose cuando mouseDown y click ocurren directamente sobre el backdrop.
 */
export function useBackdropClose(onClose?: () => void, enabled = true): BackdropCloseProps {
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

  return { onMouseDown, onClick };
}
