import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import TrafegoPage from '@/pages/TrafegoPage';

const qc = new QueryClient();

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <TrafegoPage />
    </QueryClientProvider>
  );
}
