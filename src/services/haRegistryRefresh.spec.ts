import type { Connection } from "home-assistant-js-websocket";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as registry from "@/services/haRegistry";
import { createRegistryRefresh } from "@/services/haRegistryRefresh";

describe("coalesced registry refresh", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function fixture() {
    const state = { connected: true };
    // SAFETY: The refresh scheduler only reads Connection.connected; registry IO is spied below.
    const connection = state as Connection;
    const onAreas = vi.fn();
    const onError = vi.fn();
    const fetch = vi.spyOn(registry, "getEntityAreas").mockResolvedValue(new Map());
    const refresh = createRegistryRefresh(connection, onAreas, onError);
    return { state, onAreas, onError, fetch, refresh };
  }

  it("debounces bursts into a single request", async () => {
    const { fetch, refresh, onAreas } = fixture();
    for (let index = 0; index < 20; index++) refresh.schedule();
    await vi.advanceTimersByTimeAsync(149);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledOnce();
    expect(onAreas).toHaveBeenCalledOnce();
    refresh.dispose();
  });

  it("allows only one in-flight request and applies the follow-up result", async () => {
    const { fetch, refresh, onAreas } = fixture();
    let resolveFirst = (_areas: Map<string, string>) => {};
    fetch.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      }),
    );
    const pending = refresh.refresh();
    refresh.schedule();
    await vi.advanceTimersByTimeAsync(150);
    expect(fetch).toHaveBeenCalledOnce();
    resolveFirst(new Map([["sensor.old", "Old area"]]));
    await pending;
    expect(onAreas).not.toHaveBeenCalled();
    const latest = new Map([["sensor.new", "New area"]]);
    fetch.mockResolvedValueOnce(latest);
    await vi.advanceTimersByTimeAsync(150);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(onAreas).toHaveBeenCalledExactlyOnceWith(latest);
    refresh.dispose();
  });

  it("reports failures and recovers on a subsequent refresh", async () => {
    const { fetch, refresh, onError, onAreas } = fixture();
    fetch.mockRejectedValueOnce(new Error("Registry unavailable"));
    await refresh.refresh();
    expect(onError).toHaveBeenCalledOnce();
    await refresh.refresh();
    expect(onAreas).toHaveBeenCalledOnce();
    refresh.dispose();
  });

  it.each(["cancel", "dispose"] as const)(
    "%s discards late responses and pending timers",
    async (method) => {
      const { fetch, refresh, onAreas, onError } = fixture();
      let resolveFirst = (_areas: Map<string, string>) => {};
      fetch.mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      );
      const pending = refresh.refresh();
      refresh.schedule();
      refresh[method]();
      resolveFirst(new Map());
      await pending;
      await vi.advanceTimersByTimeAsync(1000);
      expect(fetch).toHaveBeenCalledOnce();
      expect(onAreas).not.toHaveBeenCalled();
      expect(onError).not.toHaveBeenCalled();
      refresh.dispose();
    },
  );

  it("can refresh again after a disconnect cancels the previous generation", async () => {
    const { fetch, refresh, state, onAreas } = fixture();
    state.connected = false;
    refresh.cancel();
    await refresh.refresh();
    expect(fetch).not.toHaveBeenCalled();
    state.connected = true;
    await refresh.refresh();
    expect(onAreas).toHaveBeenCalledOnce();
    refresh.dispose();
  });
});
