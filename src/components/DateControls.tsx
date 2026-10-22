import { toYMD, fromYMD } from '@/lib/constants';
import { OWNER_LOGINS } from '@/lib/trafego';

interface DateControlsProps {
  date: Date;
  onDateChange: (d: Date) => void;
  owner: string | null;
  onOwnerChange: (login: string | null) => void;
  client: string | null;
  onClientChange: (client: string | null) => void;
  availableClients: string[];
}

export default function DateControls({
  date,
  onDateChange,
  owner,
  onOwnerChange,
  client,
  onClientChange,
  availableClients,
}: DateControlsProps) {
  const isToday = toYMD(date) === toYMD(new Date());

  return (
    <div className="flex flex-wrap items-center gap-3 px-6 py-4">
      <input
        type="date"
        value={toYMD(date)}
        onChange={(e) => onDateChange(fromYMD(e.target.value))}
        aria-label="Selecionar data"
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      />
      <button
        onClick={() => onDateChange(new Date())}
        disabled={isToday}
        className="text-sm px-3 py-2 rounded-lg border border-[hsl(var(--border))] text-muted-foreground hover:text-foreground hover:bg-[hsl(0_0%_100%/0.04)] disabled:opacity-40 disabled:cursor-default transition-colors"
      >
        Hoje
      </button>
      <select
        value={owner ?? 'todas'}
        onChange={(e) => onOwnerChange(e.target.value === 'todas' ? null : e.target.value)}
        aria-label="Filtrar por responsável"
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      >
        <option value="todas">Todas</option>
        {OWNER_LOGINS.map((login) => (
          <option key={login} value={login}>{login}</option>
        ))}
      </select>
      <select
        value={client ?? 'todos'}
        onChange={(e) => onClientChange(e.target.value === 'todos' ? null : e.target.value)}
        aria-label="Filtrar por cliente"
        className="bg-[hsl(var(--card))] border border-[hsl(var(--border))] rounded-lg px-3 py-2 text-sm"
      >
        <option value="todos">Todos os clientes</option>
        {availableClients.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
      </select>
    </div>
  );
}
