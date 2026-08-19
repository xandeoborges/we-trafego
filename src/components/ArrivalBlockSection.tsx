import type { TaskrowTask } from '@/lib/taskrow';
import { ARRIVAL_BLOCK_LABEL, ARRIVAL_BLOCK_COLOR, formatTime } from '@/lib/constants';
import type { ArrivalBlock } from '@/lib/trafego';
import { cn } from '@/lib/utils';

interface ArrivalBlockSectionProps {
  block: ArrivalBlock;
  tasks: TaskrowTask[];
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
            <li key={t.TaskID} className="flex items-center gap-4 px-5 py-3 text-sm">
              <span className="w-14 shrink-0 font-mono text-muted-foreground">
                {t.CreationDate ? formatTime(t.CreationDate) : '--:--'}
              </span>
              <span className="flex-1 min-w-0 truncate font-medium">{t.TaskTitle}</span>
              <span className="w-40 shrink-0 truncate text-muted-foreground">{t.ClientDisplayName}</span>
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.RequestTypeName}</span>
              <span className="w-32 shrink-0 truncate text-muted-foreground">{t.OwnerUserLogin}</span>
              <span
                className={cn(
                  'w-20 shrink-0 text-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                  t.Closed
                    ? 'bg-[hsl(var(--success)/0.15)] text-[hsl(var(--success))]'
                    : 'bg-[hsl(var(--warning)/0.15)] text-[hsl(var(--warning))]'
                )}
              >
                {t.Closed ? 'Fechada' : 'Aberta'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
