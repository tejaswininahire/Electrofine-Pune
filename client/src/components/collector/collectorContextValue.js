import { createContext, useContext } from 'react';

export const CollectorContext = createContext(null);

export function useCollector() {
  const ctx = useContext(CollectorContext);
  if (!ctx) {
    throw new Error('useCollector must be used within a CollectorProvider');
  }
  return ctx;
}
