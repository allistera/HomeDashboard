import {
  ERR_INVALID_AUTH,
  subscribeEntityStates,
  type Connection,
  type HassEntityStates,
} from "home-assistant-js-websocket";

import { homePageBindings } from "@/config/homeAssistant";
import { subscribeHaActivity } from "@/services/haActivity";
import { createRegistryRefresh } from "@/services/haRegistryRefresh";
import { applyEntities } from "@/services/haSync";
import {
  closeActiveConnection,
  openHaConnection,
  setActiveConnection,
} from "@/services/haTransport";
import { useActivityStore } from "@/stores/activity";
import { useAutomationsStore } from "@/stores/automations";
import { useHaStore } from "@/stores/ha";
import { useRoomsStore } from "@/stores/rooms";
import { useSecurityStore } from "@/stores/security";
import { useSettingsStore } from "@/stores/settings";

let generation = 0;
let subscriptions: (() => void)[] = [];

export function disconnectHa(): void {
  generation++;
  for (const unsubscribe of subscriptions) unsubscribe();
  subscriptions = [];
  closeActiveConnection();
  useHaStore().$reset();
  useActivityStore().$reset();
  useAutomationsStore().$reset();
  useRoomsStore().$reset();
  useSecurityStore().$reset();
}

// `validated` is an already-open connection for the saved settings, such as the one
// Settings used to check them; otherwise a new connection is opened.
export async function connectHa(validated?: Connection): Promise<boolean> {
  const settings = useSettingsStore();
  if (!settings.configured) {
    validated?.close();
    return false;
  }
  disconnectHa();
  const current = generation;
  const ha = useHaStore();
  const activity = useActivityStore();
  ha.connecting();
  activity.beginLoading();
  let client: Connection;
  try {
    client = validated ?? (await openHaConnection(settings.url, settings.token));
  } catch (error) {
    if (current !== generation) return false;
    activity.fail();
    ha.failed(
      error === ERR_INVALID_AUTH
        ? "Home Assistant rejected the token."
        : "Could not open the Home Assistant connection. Check the address and browser access.",
    );
    return false;
  }
  if (current !== generation) {
    client.close();
    return false;
  }

  setActiveConnection(client);
  let entities: HassEntityStates | undefined;
  let areas = new Map<string, string>();
  const update = () => {
    if (entities && current === generation && client.connected) applyEntities(entities, areas);
  };
  const registry = createRegistryRefresh(
    client,
    (result) => {
      if (current !== generation) return;
      areas = result;
      activity.setEntityAreas(result);
      ha.setAreaAssignmentsAvailable(true);
      update();
    },
    () => {
      if (current === generation) ha.setAreaAssignmentsAvailable(false);
    },
  );
  subscriptions.push(() => registry.dispose());
  const register = async (subscription: Promise<() => void>) => {
    const unsubscribe = await subscription;
    if (current === generation) subscriptions.push(unsubscribe);
    else unsubscribe();
  };

  client.addEventListener("disconnected", () => {
    if (current !== generation) return;
    registry.cancel();
    entities = undefined;
    activity.beginLoading();
    ha.connecting("Connection lost. Reconnecting…");
  });
  client.addEventListener("reconnect-error", () => {
    if (current !== generation) return;
    activity.fail();
    ha.failed("Home Assistant could not reconnect. Check the saved connection.");
  });
  client.addEventListener("ready", () => {
    if (current === generation) void registry.refresh();
  });

  subscriptions.push(
    subscribeEntityStates(client, (states) => {
      if (current !== generation || !client.connected) return;
      entities = states;
      ha.connected(Object.keys(states).length);
      update();
    }),
  );

  void registry.refresh();
  for (const event of [
    "area_registry_updated",
    "device_registry_updated",
    "entity_registry_updated",
  ]) {
    void register(
      client
        .subscribeEvents(() => registry.schedule(), event)
        .then((end) => () => {
          void end().catch(() => undefined);
        }),
    ).catch(() => {
      if (current === generation) ha.setAreaAssignmentsAvailable(false);
    });
  }
  void register(
    subscribeHaActivity(
      client,
      (events) => {
        if (current === generation) activity.receive(events);
      },
      homePageBindings.activityEntityIds,
    ),
  ).catch(() => {
    if (current === generation) activity.fail();
  });
  return true;
}
