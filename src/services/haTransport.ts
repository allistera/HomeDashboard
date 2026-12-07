import {
  callService,
  createConnection,
  createLongLivedTokenAuth,
  type Connection,
} from "home-assistant-js-websocket";

import type { EntityId } from "@/config/homeAssistant";
import { useHaStore } from "@/stores/ha";

export function openHaConnection(url: string, token: string) {
  return createConnection({ auth: createLongLivedTokenAuth(url, token) });
}

let connection: Connection | undefined;

export function setActiveConnection(client: Connection): void {
  connection = client;
}

export function closeActiveConnection(): void {
  connection?.close();
  connection = undefined;
}

export function haConnection(): Connection | undefined {
  return connection?.connected ? connection : undefined;
}

export type ServiceCallResult = "sent" | "failed" | "offline";

// A list of entity IDs must share one domain; Home Assistant runs the action on all of them.
export async function haCallService(
  entityId: EntityId | EntityId[],
  service: string,
  data?: Record<string, string | number | boolean | readonly number[]>,
): Promise<ServiceCallResult> {
  const client = haConnection();
  if (!client) return "offline";
  const ha = useHaStore();
  const domain = (Array.isArray(entityId) ? entityId[0] : entityId)?.split(".")[0];
  if (!domain) return "failed";
  try {
    await callService(client, domain, service, data, { entity_id: entityId });
    if (connection === client && client.connected) ha.actionSucceeded();
    return "sent";
  } catch {
    if (connection === client && client.connected) ha.actionFailed(`${domain}.${service}`);
    return "failed";
  }
}
