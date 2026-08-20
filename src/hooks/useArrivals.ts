import { useQuery } from '@tanstack/react-query';
import { fetchArrivals, type Arrival } from '@/lib/arrivals';

export function useArrivals() {
  return useQuery<Arrival[], Error>({
    queryKey: ['arrivals'],
    queryFn: fetchArrivals,
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
}
