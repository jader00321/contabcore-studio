import { useEffect, useRef, useState } from 'react';
import { Timer } from 'lucide-react';

export interface TempPassCountdownBadgeProps {
  expiresAt: string;
  nowMs?: number;
  label?: string;
  testId?: string;
  onExpired?: () => void;
}

/** Formatea milisegundos restantes en formato tabular MM:SS o HH:MM:SS. */
export function formatRemainingPassClock(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Badge regresivo de Pase Temporal sincronizado contra expiresAt del servidor (DOC-05 §5.3).
 */
export function TempPassCountdownBadge({
  expiresAt,
  nowMs,
  label = 'Pase Temporal',
  testId = 'vault-pass-countdown',
  onExpired,
}: TempPassCountdownBadgeProps) {
  const [internalNowMs, setInternalNowMs] = useState(() => Date.now());
  const firedForRef = useRef<string | null>(null);
  const onExpiredRef = useRef(onExpired);
  onExpiredRef.current = onExpired;

  useEffect(() => {
    firedForRef.current = null;
  }, [expiresAt]);

  useEffect(() => {
    if (nowMs !== undefined) return;
    setInternalNowMs(Date.now());
    const timer = setInterval(() => {
      setInternalNowMs(Date.now());
    }, 500);
    return () => clearInterval(timer);
  }, [expiresAt, nowMs]);

  const effectiveNowMs = nowMs ?? internalNowMs;
  const expiresAtMs = Date.parse(expiresAt);
  const remainingMs = Number.isFinite(expiresAtMs) ? Math.max(0, expiresAtMs - effectiveNowMs) : 0;

  useEffect(() => {
    if (remainingMs <= 0 && firedForRef.current !== expiresAt) {
      firedForRef.current = expiresAt;
      onExpiredRef.current?.();
    }
  }, [expiresAt, remainingMs]);

  const isCritical = remainingMs <= 60_000;

  return (
    <span
      data-testid={testId}
      className={`tabular-fiscal inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
        isCritical ? 'bg-red-100 text-red-900' : 'bg-amber-100 text-amber-950'
      }`}
    >
      <Timer className="h-3 w-3 shrink-0" strokeWidth={1.75} />
      <span>
        {label}: {formatRemainingPassClock(remainingMs)}
      </span>
    </span>
  );
}
