import { useMemo, useState } from 'react';
import { useTaskrowData } from '@/hooks/useTaskrowData';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival } from '@/lib/trafego';
import type { TaskrowTask } from '@/lib/taskrow';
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

  return (
    <div className="min-h-screen">
      <Header />
      <DateControls date={date} onDateChange={setDate} owner={owner} onOwnerChange={setOwner} />

      {isLoading && <p className="px-6 py-6 text-sm text-muted-foreground">Carregando jobs…</p>}
      {isError && (
        <p className="px-6 py-6 text-sm text-[hsl(var(--destructive))]">
          Erro ao carregar dados do Taskrow.
        </p>
      )}

      {!isLoading && !isError && (
        <>
          <ArrivalBlockSection block="manha" tasks={manha} />
          <ArrivalBlockSection block="tarde" tasks={tarde} />
        </>
      )}
    </div>
  );
}
