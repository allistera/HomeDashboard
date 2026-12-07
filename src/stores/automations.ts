import type { HassEntityState } from "home-assistant-js-websocket";
import { defineStore } from "pinia";

import { automationsPageBindings } from "@/config/homeAssistant";
import {
  cachedSummary,
  configHash,
  loadAutomationDetails,
  saveSummary,
  summariseAutomation,
} from "@/services/haAutomations";
import { haConnection } from "@/services/haTransport";

export type SummaryStatus = "pending" | "loading" | "ready" | "error" | "unavailable";
export type DetailsStatus = "idle" | "loading" | "ready" | "error";

export interface AutomationItem {
  entityId: string;
  name: string;
  enabled: boolean;
  available: boolean;
  lastTriggered: number | null;
  category: string | null;
  summary: string;
  summaryStatus: SummaryStatus;
}

export interface AutomationGroup {
  name: string;
  items: AutomationItem[];
}

interface AutomationsState {
  items: AutomationItem[];
  detailsStatus: DetailsStatus;
}

export const UNCATEGORISED = "Uncategorised";

// Each load supersedes the previous one; stale loads stop writing.
let loadRun = 0;

function itemFrom(entity: HassEntityState, previous?: AutomationItem): AutomationItem {
  const lastTriggered = Date.parse(String(entity.attributes.last_triggered ?? ""));
  return {
    entityId: entity.entity_id,
    name: entity.attributes.friendly_name ?? entity.entity_id.split(".")[1]!.replaceAll("_", " "),
    enabled: entity.state === "on",
    available: entity.state === "on" || entity.state === "off",
    lastTriggered: Number.isFinite(lastTriggered) ? lastTriggered : null,
    category: previous?.category ?? null,
    summary: previous?.summary ?? "",
    summaryStatus: previous?.summaryStatus ?? "pending",
  };
}

export const useAutomationsStore = defineStore("automations", {
  state: (): AutomationsState => ({ items: [], detailsStatus: "idle" }),
  getters: {
    groups(state): AutomationGroup[] {
      const byCategory = new Map<string, AutomationItem[]>();
      for (const item of state.items) {
        const name = item.category ?? UNCATEGORISED;
        byCategory.set(name, [...(byCategory.get(name) ?? []), item]);
      }
      return [...byCategory]
        .map(([name, items]) => ({
          name,
          items: [...items].sort((a, b) => a.name.localeCompare(b.name)),
        }))
        .sort((a, b) =>
          a.name === UNCATEGORISED
            ? 1
            : b.name === UNCATEGORISED
              ? -1
              : a.name.localeCompare(b.name),
        );
    },
  },
  actions: {
    setStates(entities: HassEntityState[]) {
      const previous = new Map(this.items.map((item) => [item.entityId, item]));
      this.items = entities.map((entity) => itemFrom(entity, previous.get(entity.entity_id)));
    },
    async load() {
      const connection = haConnection();
      if (!connection || this.items.length === 0) return;
      const run = ++loadRun;
      const current = () => run === loadRun;
      const find = (entityId: string) => this.items.find((item) => item.entityId === entityId);

      this.detailsStatus = "loading";
      let details: Awaited<ReturnType<typeof loadAutomationDetails>>;
      try {
        details = await loadAutomationDetails(
          connection,
          this.items.map((item) => item.entityId),
        );
      } catch {
        if (current()) this.detailsStatus = "error";
        return;
      }
      if (!current()) return;

      const queue: {
        entityId: string;
        hash: string;
        config: NonNullable<(typeof details)[0]["config"]>;
      }[] = [];
      for (const detail of details) {
        const item = find(detail.entityId);
        if (!item) continue;
        item.category = detail.category;
        if (detail.config === null) {
          item.summaryStatus = "unavailable";
          continue;
        }
        const hash = configHash(detail.config);
        const cached = cachedSummary(detail.entityId, hash);
        if (cached) {
          item.summary = cached;
          item.summaryStatus = "ready";
        } else {
          item.summaryStatus = "pending";
          queue.push({ entityId: detail.entityId, hash, config: detail.config });
        }
      }
      this.detailsStatus = "ready";

      // One request at a time keeps the AI provider and Home Assistant unhurried.
      for (const job of queue) {
        if (!current()) return;
        const item = find(job.entityId);
        if (!item) continue;
        item.summaryStatus = "loading";
        try {
          const summary = await summariseAutomation(
            connection,
            automationsPageBindings.aiTaskEntity,
            item.name,
            job.config,
          );
          saveSummary(job.entityId, job.hash, summary);
          const latest = current() ? find(job.entityId) : undefined;
          if (latest) {
            latest.summary = summary;
            latest.summaryStatus = "ready";
          }
        } catch {
          const latest = current() ? find(job.entityId) : undefined;
          if (latest) latest.summaryStatus = "error";
        }
      }
    },
  },
});
