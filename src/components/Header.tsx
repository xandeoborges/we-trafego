import { RefreshCw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTaskrowData } from '@/hooks/useTaskrowData';
import wetrackLogo from '@/assets/wetrack.jpg';

export default function Header() {
  const qc = useQueryClient();
  const { dataUpdatedAt } = useTaskrowData();

  return (
    <header className="flex items-center justify-between px-6 py-4 bg-[hsl(240_20%_7%)] border-b border-[hsl(var(--border))]">
      <div className="flex items-center gap-3">
        <img src={wetrackLogo} alt="WTrack" className="h-8 w-auto rounded" />
        <h1 className="text-lg font-semibold">WE Tráfego</h1>
      </div>
      <div className="flex flex-col items-end gap-1">
        <button
          onClick={() => qc.invalidateQueries({ queryKey: ['taskrow'] })}
          className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors"
        >
          <RefreshCw size={13} />
          Atualizar dados
        </button>
        {dataUpdatedAt > 0 && (
          <p className="text-[11px] text-muted-foreground/60">
            Última atualização às{' '}
            {new Date(dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
          </p>
        )}
      </div>
    </header>
  );
}
