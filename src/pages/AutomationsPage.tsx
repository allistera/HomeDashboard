import { defineComponent, watch } from "vue";

import TopBar from "@/components/TopBar";
import { useAutomationsStore, type AutomationItem } from "@/stores/automations";
import { useHaStore } from "@/stores/ha";
import "./AutomationsPage.css";

const triggeredFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function summaryText(item: AutomationItem): string {
  switch (item.summaryStatus) {
    case "ready":
      return item.summary;
    case "loading":
    case "pending":
      return "Summarising…";
    case "error":
      return "Summary unavailable. The AI task did not respond.";
    case "unavailable":
      return "Summary unavailable. Home Assistant did not share this automation's configuration.";
  }
}

export default defineComponent({
  name: "AutomationsPage",
  setup() {
    const automations = useAutomationsStore();
    const ha = useHaStore();

    // Reload when the connection becomes ready or the set of automations changes.
    watch(
      () =>
        ha.status === "connected" ? automations.items.map((item) => item.entityId).join(",") : "",
      (key) => {
        if (key) void automations.load();
      },
      { immediate: true },
    );

    return () => {
      const live = ha.status === "connected";
      return (
        <main class="main">
          <TopBar
            left={[`${automations.items.length} AUTOMATIONS`]}
            status={live ? "HOME ASSISTANT CONNECTED" : "NOT CONNECTED"}
          />

          <div class="hero">
            <div>
              <div class="label">Home Assistant</div>
              <h1 class="hero__title">Automations</h1>
              <p class="hero__sub">
                What each automation does, summarised by Home Assistant's AI task and grouped by
                category.
              </p>
            </div>
          </div>

          {!live && (
            <p class="automations__message row__meta">
              Connect Home Assistant to see its automations.
            </p>
          )}
          {live && automations.items.length === 0 && (
            <p class="automations__message row__meta">No automations found in Home Assistant.</p>
          )}
          {live && automations.detailsStatus === "error" && (
            <p class="automations__message row__meta" role="status">
              Home Assistant categories and configurations are unavailable.
            </p>
          )}

          {live &&
            automations.groups.map((group) => (
              <section key={group.name} aria-label={`${group.name} automations`}>
                <div class="section-head">
                  <span class="label">{group.name}</span>
                  <span class="label">{group.items.length}</span>
                </div>
                <div class="rows">
                  {group.items.map((item) => (
                    <div
                      key={item.entityId}
                      class={["row", "automation", { "row--dim": !item.enabled }]}
                    >
                      <div class="automation__text">
                        <span class="row__name automation__name">{item.name}</span>
                        <p
                          class={[
                            "automation__summary",
                            { "automation__summary--muted": item.summaryStatus !== "ready" },
                          ]}
                          aria-busy={
                            item.summaryStatus === "loading" || item.summaryStatus === "pending"
                          }
                        >
                          {summaryText(item)}
                        </p>
                      </div>
                      <div class="automation__meta">
                        <span class="row__meta">
                          {!item.available ? "UNAVAILABLE" : item.enabled ? "ON" : "OFF"}
                        </span>
                        <span class="row__meta">
                          {item.lastTriggered === null
                            ? "Never triggered"
                            : `Last ${triggeredFormat.format(item.lastTriggered)}`}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
        </main>
      );
    };
  },
});
