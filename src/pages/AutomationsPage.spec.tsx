import { flushPromises, mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import AutomationsPage from "@/pages/AutomationsPage";
import { connectHa, disconnectHa } from "@/services/haClient";
import { HomeAssistantSocket, testAutomationSummary } from "@/services/haTestSupport";
import { useAutomationsStore } from "@/stores/automations";
import { useHaStore } from "@/stores/ha";
import { useSettingsStore } from "@/stores/settings";

function aiRequests() {
  return HomeAssistantSocket.active.requests.filter(
    (request) => request.type === "call_service" && request.domain === "ai_task",
  );
}

describe("AutomationsPage", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    vi.stubGlobal("WebSocket", HomeAssistantSocket);
  });

  afterEach(() => {
    disconnectHa();
    vi.unstubAllGlobals();
  });

  it("asks for a connection while Home Assistant is not connected", () => {
    const wrapper = mount(AutomationsPage);
    try {
      expect(wrapper.text()).toContain("Connect Home Assistant to see its automations.");
      expect(wrapper.findAll("section")).toHaveLength(0);
    } finally {
      wrapper.unmount();
    }
  });

  it("groups automations by category and shows AI summaries, cached for later visits", async () => {
    const settings = useSettingsStore();
    settings.url = "https://ha.example";
    settings.token = "fixture-token";
    await connectHa();
    await vi.waitFor(() => expect(useHaStore().status).toBe("connected"));

    const wrapper = mount(AutomationsPage);
    try {
      await vi.waitFor(() =>
        expect(useAutomationsStore().items.every((item) => item.summaryStatus === "ready")).toBe(
          true,
        ),
      );
      await flushPromises();

      const sections = wrapper.findAll("section");
      expect(sections.map((section) => section.get(".section-head .label").text())).toEqual([
        "Motion",
        "Uncategorised",
      ]);
      expect(sections[0]!.text()).toContain("Kitchen Motion");
      expect(sections[0]!.text()).toContain(testAutomationSummary);
      expect(sections[0]!.text()).toContain("ON");
      expect(sections[1]!.text()).toContain("Washing Machine - Complete");
      expect(sections[1]!.text()).toContain("Never triggered");
      expect(sections[1]!.get(".row").classes()).toContain("row--dim");
      expect(aiRequests()).toHaveLength(2);
      expect(aiRequests()[0]).toMatchObject({
        service_data: { entity_id: "ai_task.downstairs_cupboard_openai_ai_task" },
      });
    } finally {
      wrapper.unmount();
    }

    // A later visit with unchanged configurations reuses the stored summaries.
    const again = mount(AutomationsPage);
    try {
      await vi.waitFor(() => expect(useAutomationsStore().detailsStatus).toBe("ready"));
      await flushPromises();
      expect(again.text()).toContain(testAutomationSummary);
      expect(aiRequests()).toHaveLength(2);
    } finally {
      again.unmount();
    }
  });

  it("shows when the AI task cannot summarise an automation", async () => {
    const settings = useSettingsStore();
    settings.url = "https://ha.example";
    settings.token = "fixture-token";
    await connectHa();
    await vi.waitFor(() => expect(useHaStore().status).toBe("connected"));
    HomeAssistantSocket.active.rejectAction = true;

    const wrapper = mount(AutomationsPage);
    try {
      await vi.waitFor(() =>
        expect(useAutomationsStore().items.every((item) => item.summaryStatus === "error")).toBe(
          true,
        ),
      );
      await flushPromises();
      expect(wrapper.text()).toContain("Summary unavailable. The AI task did not respond.");
    } finally {
      wrapper.unmount();
    }
  });
});
