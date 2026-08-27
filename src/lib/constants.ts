import type { ArrivalBlock } from './trafego';

export const ARRIVAL_BLOCK_LABEL: Record<ArrivalBlock, string> = {
  manha: 'Até 12h — serão alocados ainda hoje',
  tarde: 'Depois de 12h — serão alocados até amanhã de manhã',
};

export const ARRIVAL_BLOCK_COLOR: Record<ArrivalBlock, string> = {
  manha: 'hsl(var(--secondary))',
  tarde: 'hsl(var(--primary))',
};

export function formatTime(d: Date): string {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function fromYMD(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

export function formatDueDate(d: Date): string {
  if (Number.isNaN(d.getTime())) return '—';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}
