import { useMemo, useState } from 'react';
import { useArrivals } from '@/hooks/useArrivals';
import { filterByOwners, filterByDay, getArrivalBlock, sortByArrival } from '@/lib/trafego';
import type { Arrival } from '@/lib/arrivals';
import Header from '@/components/Header';
import DateControls from '@/components/DateControls';
import ArrivalBlockSection from '@/components/ArrivalBlockSection';

export default function TrafegoPage() {
  const { data, isLoading, isError } = useArrivals();
  const [date, setDate] = useState(new Date());
  const [owner, setOwner] = useState<string | null>(null);

  const { manha, tarde } = useMemo(() => {
    const arrivals = data ?? [];
    const owned = filterByOwners(arrivals, owner ? [owner] : undefined);
    const ofDay = sortByArrival(filterByDay(owned, date));

    const manha: Arrival[] = [];
    const tarde: Arrival[] = [];
    for (const a of ofDay) {
      const block = getArrivalBlock(a);
      if (block === 'manha') manha.push(a);
      else if (block === 'tarde') tarde.push(a);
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
          Erro ao atualizar dados — mostrando os últimos dados carregados.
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
