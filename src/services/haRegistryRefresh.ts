import type { Connection } from "home-assistant-js-websocket";

import { getEntityAreas } from "@/services/haRegistry";

// One registry request in flight, plus at most one debounced follow-up.
export function createRegistryRefresh(
  connection: Connection,
  onAreas: (areas: Map<string, string>) => void,
  onError: () => void,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;
  let dirty = false;
  let disposed = false;
  let generation = 0;
  const delayMs = 150;

  const refresh = async () => {
    if (disposed || !connection.connected) return;
    clearTimeout(timer);
    timer = undefined;
    dirty = true;
    if (inFlight) return;
    dirty = false;
    inFlight = true;
    const current = generation;
    try {
      const areas = await getEntityAreas(connection);
      if (!disposed && current === generation && connection.connected && !dirty) onAreas(areas);
    } catch {
      if (!disposed && current === generation && connection.connected && !dirty) onError();
    } finally {
      inFlight = false;
      if (dirty && !disposed && connection.connected) schedule();
    }
  };
  const schedule = () => {
    if (disposed) return;
    dirty = true;
    clearTimeout(timer);
    timer = setTimeout(() => void refresh(), delayMs);
  };
  const cancel = () => {
    generation++;
    dirty = false;
    clearTimeout(timer);
    timer = undefined;
  };
  return {
    refresh,
    schedule,
    cancel,
    dispose() {
      disposed = true;
      cancel();
    },
  };
}
