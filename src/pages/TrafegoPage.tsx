import { useMemo, useState } from 'react';
import { useTaskrowData } from '@/hooks/useTaskrowData';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival } from '@/lib/trafego';
import type { TaskrowTask } from '@/lib/taskrow';
import { toYMD } from '@/lib/constants';
import Header from '@/components/Header';
import DateControls from '@/components/DateControls';
import ArrivalBlockSection from '@/components/ArrivalBlockSection';

export default function TrafegoPage() {
  const { data, isLoading, isError } = useTaskrowData();
  const [date, setDate] = useState(new Date());
  const [owner, setOwner] = useState<string | null>(null);

  const { manha, tarde } = useMemo(() => {
    const tasks = data ?? [];
    const owned = filterByOwners(tasks, owner ? [owner] : undefined);
    const ofDay = sortByArrival(filterByDay(owned, date));

    const manha: TaskrowTask[] = [];
    const tarde: TaskrowTask[] = [];
    for (const t of ofDay) {
      const block = getArrivalBlock(t);
      if (block === 'manha') manha.push(t);
      else if (block === 'tarde') tarde.push(t);
    }
    return { manha, tarde };
  }, [data, date, owner]);

  const isPastDate = toYMD(date) !== toYMD(new Date());

  return (
    <div className="min-h-screen">
      <Header />
      <DateControls date={date} onDateChange={setDate} owner={owner} onOwnerChange={setOwner} />

      {isLoading && <p className="px-6 py-6 text-sm text-muted-foreground">Carregando jobs…</p>}
      {isError && (
        <p className="px-6 py-6 text-sm text-[hsl(var(--destructive))]">
          Erro ao atualizar dados do Taskrow — mostrando os últimos dados carregados.
        </p>
      )}
      {isPastDate && !isLoading && (
        <p className="px-6 pb-4 text-xs text-muted-foreground/70">
          A Taskrow não retorna tarefas fechadas há muito tempo — em datas antigas, jobs já concluídos podem não aparecer aqui mesmo tendo entrado naquele dia.
        </p>
      )}

      {!isLoading && (
        <>
          <ArrivalBlockSection block="manha" tasks={manha} />
          <ArrivalBlockSection block="tarde" tasks={tarde} />
        </>
      )}
    </div>
  );
}
