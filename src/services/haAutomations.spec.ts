import { afterEach, describe, expect, it } from "vitest";

import {
  SUMMARY_CACHE_PREFIX,
  cachedSummary,
  configHash,
  loadAutomationDetails,
  saveSummary,
  summariseAutomation,
  type AutomationConnection,
  type AutomationRequest,
} from "@/services/haAutomations";

type Reply = string | number | boolean | null | Reply[] | { [key: string]: Reply };

class FakeConnection implements AutomationConnection {
  requests: AutomationRequest[] = [];
  constructor(private readonly reply: (request: AutomationRequest) => Promise<Reply>) {}

  sendMessagePromise<Result>(message: AutomationRequest): Promise<Result> {
    this.requests.push(message);
    // SAFETY: each test's reply function returns the payload Home Assistant sends for that request.
    return this.reply(message) as Promise<Result>;
  }
}

describe("Home Assistant automations", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("joins categories and configurations, tolerating one unreadable automation", async () => {
    const connection = new FakeConnection(async (request): Promise<Reply> => {
      switch (request.type) {
        case "config/category_registry/list":
          return [{ category_id: "motion", name: "Motion" }];
        case "config/entity_registry/get_entries":
          return {
            "automation.kitchen": { categories: { automation: "motion" } },
            "automation.bins": { categories: { automation: "deleted-category" } },
            "automation.broken": null,
          };
        case "automation/config":
          if (request.entity_id === "automation.broken") throw new Error("not found");
          return { config: { alias: request.entity_id } };
        default:
          return null;
      }
    });

    const details = await loadAutomationDetails(connection, [
      "automation.kitchen",
      "automation.bins",
      "automation.broken",
    ]);

    expect(details).toEqual([
      {
        entityId: "automation.kitchen",
        category: "Motion",
        config: { alias: "automation.kitchen" },
      },
      { entityId: "automation.bins", category: null, config: { alias: "automation.bins" } },
      { entityId: "automation.broken", category: null, config: null },
    ]);
  });

  it("asks the configured AI task for a plain-English summary", async () => {
    const connection = new FakeConnection(async (): Promise<Reply> => ({
      context: { id: "1" },
      response: { conversation_id: "c", data: "  Turns the light on.  " },
    }));

    const summary = await summariseAutomation(connection, "ai_task.openai", "Kitchen Motion", {
      alias: "Kitchen Motion",
    });

    expect(summary).toBe("Turns the light on.");
    expect(connection.requests).toMatchObject([
      {
        type: "call_service",
        domain: "ai_task",
        service: "generate_data",
        return_response: true,
        service_data: {
          entity_id: "ai_task.openai",
          task_name: "Summarise automation: Kitchen Motion",
        },
      },
    ]);
    const request = connection.requests[0];
    expect(request?.type === "call_service" && request.service_data.instructions).toContain(
      'Automation: {"alias":"Kitchen Motion"}',
    );
  });

  it("rejects an empty AI response", async () => {
    const connection = new FakeConnection(async (): Promise<Reply> => ({
      response: { data: " " },
    }));
    await expect(
      summariseAutomation(connection, "ai_task.openai", "Empty", { alias: "Empty" }),
    ).rejects.toThrow("no summary");
  });

  it("reuses a cached summary only while the configuration is unchanged", () => {
    const before = configHash({ alias: "Kitchen", delay: 10 });
    const after = configHash({ alias: "Kitchen", delay: 20 });
    expect(before).not.toBe(after);
    expect(configHash({ alias: "Kitchen", delay: 10 })).toBe(before);

    saveSummary("automation.kitchen", before, "Turns the light on.");
    expect(cachedSummary("automation.kitchen", before)).toBe("Turns the light on.");
    expect(cachedSummary("automation.kitchen", after)).toBeUndefined();
  });

  it("ignores a corrupt summary cache", () => {
    localStorage.setItem(SUMMARY_CACHE_PREFIX, "{not json");
    expect(cachedSummary("automation.kitchen", "abc")).toBeUndefined();
    localStorage.setItem(
      SUMMARY_CACHE_PREFIX,
      JSON.stringify({ "automation.kitchen": { hash: 1 } }),
    );
    expect(cachedSummary("automation.kitchen", "1")).toBeUndefined();
  });
});
