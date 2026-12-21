import type { AiUsageScope } from '../../models/ai-usage.model.js';
import type {
  createAiUsageStore,
  UsageSnapshotEntry,
} from '../../services/ai-usage-store.service.js';

type AiUsageStore = ReturnType<typeof createAiUsageStore>;

interface StoredEntry extends UsageSnapshotEntry {
  id: string;
}

export function createMemoryAiUsageStore(now: () => number = Date.now): AiUsageStore {
  const entries = new Map<AiUsageScope, StoredEntry[]>();

  let nextId = 0;

  return {
    reserve(scope, decide) {
      const timestamp = now();

      const scopeEntries = entries.get(scope) ?? [];

      const units = decide(scopeEntries, timestamp);

      if (units === null) {
        return Promise.resolve(null);
      }

      const id = String(++nextId);

      scopeEntries.push({
        id,
        units,
        timestamp,
      });

      entries.set(scope, scopeEntries);

      return Promise.resolve(id);
    },

    settle(scope, reservationId, units) {
      const entry = entries.get(scope)?.find((item) => item.id === reservationId);

      if (entry) {
        entry.units = units;
      }

      return Promise.resolve();
    },
  };
}
