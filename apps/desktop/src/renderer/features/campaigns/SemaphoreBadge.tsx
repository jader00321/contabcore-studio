import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Flame,
  MinusCircle,
  XOctagon,
  type LucideIcon,
} from 'lucide-react';
import type { SemaphoreStatus } from '@contabcore/shared';

export interface SemaphoreVisualSpec {
  label: string;
  textColor: string;
  bgColor: string;
  borderColor: string;
  Icon: LucideIcon;
}

export const SEMAPHORE_VISUAL_CATALOG: Record<SemaphoreStatus, SemaphoreVisualSpec> = {
  PRESENTADO: {
    label: 'Presentado',
    textColor: '#15803D',
    bgColor: '#DCFCE7',
    borderColor: '#86EFAC',
    Icon: CheckCircle2,
  },
  NO_APLICA: {
    label: 'No aplica',
    textColor: '#475569',
    bgColor: '#F1F5F9',
    borderColor: '#CBD5E1',
    Icon: MinusCircle,
  },
  PENDIENTE_LEJANO: {
    label: 'Pendiente',
    textColor: '#0369A1',
    bgColor: '#E0F2FE',
    borderColor: '#7DD3FC',
    Icon: CalendarClock,
  },
  POR_VENCER: {
    label: 'Por vencer',
    textColor: '#B45309',
    bgColor: '#FEF3C7',
    borderColor: '#FCD34D',
    Icon: AlertTriangle,
  },
  CRITICO_HOY: {
    label: 'Vence hoy',
    textColor: '#C2410C',
    bgColor: '#FFEDD5',
    borderColor: '#FDBA74',
    Icon: Flame,
  },
  VENCIDO: {
    label: 'Vencido',
    textColor: '#B91C1C',
    bgColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    Icon: XOctagon,
  },
};

export interface SemaphoreBadgeProps {
  status: SemaphoreStatus;
  compact?: boolean;
}

/** Insignia de Semaforo Tributario con triple codificacion daltonica: color + icono SVG + texto. */
export function SemaphoreBadge({ status, compact = false }: SemaphoreBadgeProps) {
  const spec = SEMAPHORE_VISUAL_CATALOG[status];
  const Icon = spec.Icon;
  return (
    <span
      data-testid={`semaphore-badge-${status}`}
      data-semaphore-status={status}
      style={{
        color: spec.textColor,
        backgroundColor: spec.bgColor,
        borderColor: spec.borderColor,
      }}
      className={`inline-flex items-center gap-1 rounded-full border font-semibold whitespace-nowrap ${
        compact ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs'
      }`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <span>{spec.label}</span>
    </span>
  );
}
