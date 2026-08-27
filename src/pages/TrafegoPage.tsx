import { useEffect, useMemo, useState } from 'react';
import { useArrivals } from '@/hooks/useArrivals';
import {
  filterByOwners,
  filterByDay,
  filterByClient,
  getDistinctClients,
  getArrivalBlock,
  sortByArrival,
} from '@/lib/trafego';
import type { Arrival } from '@/lib/arrivals';
import { toYMD } from '@/lib/constants';
import Header from '@/components/Header';
import DateControls from '@/components/DateControls';
import ArrivalBlockSection from '@/components/ArrivalBlockSection';

const TRACKING_START_DATE = new Date(2026, 7, 20);
const ALLOCATION_TRACKING_START_DATE = new Date(2026, 7, 27);

export default function TrafegoPage() {
  const { data, isLoading, isError } = useArrivals();
  const [date, setDate] = useState(new Date());
  const [owner, setOwner] = useState<string | null>(null);
  const [client, setClient] = useState<string | null>(null);

  const ofDay = useMemo(() => {
    const arrivals = data ?? [];
    const owned = filterByOwners(arrivals, owner ? [owner] : undefined);
    return filterByDay(owned, date);
  }, [data, date, owner]);

  const availableClients = useMemo(() => getDistinctClients(ofDay), [ofDay]);

  useEffect(() => {
    if (client !== null && !availableClients.includes(client)) {
      setClient(null);
    }
  }, [availableClients, client]);

  const { manha, tarde } = useMemo(() => {
    const ofClient = sortByArrival(filterByClient(ofDay, client));

    const manha: Arrival[] = [];
    const tarde: Arrival[] = [];
    for (const a of ofClient) {
      const block = getArrivalBlock(a);
      if (block === 'manha') manha.push(a);
      else if (block === 'tarde') tarde.push(a);
    }
    return { manha, tarde };
  }, [ofDay, client]);

  const isBeforeTrackingStart = toYMD(date) < toYMD(TRACKING_START_DATE);
  const isBeforeAllocationTrackingStart = toYMD(date) < toYMD(ALLOCATION_TRACKING_START_DATE);

  return (
    <div className="min-h-screen">
      <Header />
      <DateControls
        date={date}
        onDateChange={setDate}
        owner={owner}
        onOwnerChange={setOwner}
        client={client}
        onClientChange={setClient}
        availableClients={availableClients}
      />

      {isLoading && <p className="px-6 py-6 text-sm text-muted-foreground">Carregando jobs…</p>}
      {isError && (
        <p className="px-6 py-6 text-sm text-[hsl(var(--destructive))]">
          Erro ao atualizar dados — mostrando os últimos dados carregados.
        </p>
      )}
      {isBeforeTrackingStart && !isLoading && (
        <p className="px-6 pb-4 text-xs text-muted-foreground/70">
          O rastreamento de chegadas começou em 20/08/2026 — datas anteriores a essa podem aparecer incompletas.
        </p>
      )}
      {!isBeforeTrackingStart && isBeforeAllocationTrackingStart && !isLoading && (
        <p className="px-6 pb-4 text-xs text-muted-foreground/70">
          O rastreamento de alocação e prazo começou em 27/08/2026 — antes dessa data, tarefas aparecem como
          "NÃO ALOCADO" e sem prazo, mesmo que já tivessem avançado.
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
