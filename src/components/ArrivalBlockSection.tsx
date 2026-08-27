import type { Arrival } from '@/lib/arrivals';
import { ARRIVAL_BLOCK_LABEL, ARRIVAL_BLOCK_COLOR, formatTime, formatDueDate } from '@/lib/constants';
import type { ArrivalBlock } from '@/lib/trafego';
import { cn } from '@/lib/utils';

interface ArrivalBlockSectionProps {
  block: ArrivalBlock;
  tasks: Arrival[];
}

export default function ArrivalBlockSection({ block, tasks }: ArrivalBlockSectionProps) {
  const color = ARRIVAL_BLOCK_COLOR[block];

  return (
    <section className="glass-card mx-6 mb-6 overflow-hidden">
      <div
        className="flex items-center gap-2 px-5 py-3 border-b border-[hsl(var(--border))]"
        style={{ borderLeft: `4px solid ${color}` }}
      >
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        <h2 className="text-sm font-semibold">{ARRIVAL_BLOCK_LABEL[block]}</h2>
        <span className="text-xs text-muted-foreground">({tasks.length})</span>
      </div>

      {tasks.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">Nenhum job chegou neste período.</p>
      ) : (
        <ul className="divide-y divide-[hsl(var(--border))]">
          {tasks.map((t) => (
            <li key={t.ArrivalID} className="flex items-center gap-4 px-5 py-3 text-sm">
              <span className="w-14 shrink-0 font-mono text-muted-foreground">
                {t.ArrivedAt ? formatTime(t.ArrivedAt) : '--:--'}
              </span>
              <span className="flex-1 min-w-0 truncate font-medium">{t.TaskTitle}</span>
              <span className="w-40 shrink-0 truncate text-muted-foreground">{t.ClientDisplayName}</span>
              <span
                className={cn(
                  'w-32 shrink-0 truncate',
                  t.Allocated ? 'font-medium text-[hsl(var(--success))]' : 'text-muted-foreground'
                )}
              >
                {t.Allocated ? 'ALOCADO' : 'NÃO ALOCADO'}
              </span>
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.OwnerUserLogin}</span>
              <span className="w-20 shrink-0 text-center font-mono text-muted-foreground" title="Prazo">
                {t.DueDate ? formatDueDate(t.DueDate) : '—'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
