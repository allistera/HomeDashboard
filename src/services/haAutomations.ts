// Home Assistant automation details and AI summaries for the Automations page.
// Summaries come from Home Assistant's own AI Task integration, so no AI credentials
// live in the browser. They are cached per automation until its configuration changes.

export type AutomationConfig =
  | string
  | number
  | boolean
  | null
  | AutomationConfig[]
  | { [key: string]: AutomationConfig };

interface CategoryEntry {
  category_id: string;
  name: string;
}

interface RegistryEntry {
  categories?: Partial<Record<string, string>>;
}

interface AiTaskResult {
  response?: { data?: string };
}

export type AutomationRequest =
  | { type: "config/category_registry/list"; scope: "automation" }
  | { type: "config/entity_registry/get_entries"; entity_ids: string[] }
  | { type: "automation/config"; entity_id: string }
  | {
      type: "call_service";
      domain: "ai_task";
      service: "generate_data";
      service_data: { entity_id: string; task_name: string; instructions: string };
      return_response: true;
    };

export interface AutomationConnection {
  sendMessagePromise<Result>(message: AutomationRequest): Promise<Result>;
}

export interface AutomationDetail {
  entityId: string;
  category: string | null;
  config: AutomationConfig | null;
}

export async function loadAutomationDetails(
  connection: AutomationConnection,
  entityIds: string[],
): Promise<AutomationDetail[]> {
  const [categories, entries, configs] = await Promise.all([
    connection.sendMessagePromise<CategoryEntry[]>({
      type: "config/category_registry/list",
      scope: "automation",
    }),
    connection.sendMessagePromise<Partial<Record<string, RegistryEntry | null>>>({
      type: "config/entity_registry/get_entries",
      entity_ids: entityIds,
    }),
    // One automation's configuration failing to load must not hide the others.
    Promise.all(
      entityIds.map((entityId) =>
        connection
          .sendMessagePromise<{ config: AutomationConfig }>({
            type: "automation/config",
            entity_id: entityId,
          })
          .then((result) => result.config)
          .catch(() => null),
      ),
    ),
  ]);
  const categoryNames = new Map(
    categories.map((category) => [category.category_id, category.name]),
  );
  return entityIds.map((entityId, index) => {
    const categoryId = entries[entityId]?.categories?.automation;
    return {
      entityId,
      category: (categoryId && categoryNames.get(categoryId)) || null,
      config: configs[index] ?? null,
    };
  });
}

export async function summariseAutomation(
  connection: AutomationConnection,
  aiTaskEntity: string,
  name: string,
  config: AutomationConfig,
): Promise<string> {
  const result = await connection.sendMessagePromise<AiTaskResult>({
    type: "call_service",
    domain: "ai_task",
    service: "generate_data",
    service_data: {
      entity_id: aiTaskEntity,
      task_name: `Summarise automation: ${name}`,
      instructions: [
        "In one or two short plain-English sentences, explain what this Home Assistant automation",
        "does for someone living in the house. Mention what starts it and what it changes.",
        "Do not mention YAML, entity IDs, blueprints or technical field names.",
        "",
        `Automation: ${JSON.stringify(config)}`,
      ].join("\n"),
    },
    return_response: true,
  });
  const summary = result.response?.data?.trim();
  if (!summary) throw new Error("The AI task returned no summary");
  return summary;
}

// FNV-1a: a short, stable fingerprint so a summary is regenerated only when the
// automation's configuration changes.
export function configHash(config: AutomationConfig): string {
  let hash = 0x811c9dc5;
  for (const character of JSON.stringify(config)) {
    hash ^= character.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16);
}

// One localStorage entry per automation: "<config hash>\n<summary>". Plain strings need
// no parsing, and a corrupt entry only costs a regeneration.
export const SUMMARY_CACHE_PREFIX = "dedridge.automationSummary.";

export function cachedSummary(entityId: string, hash: string): string | undefined {
  const stored = localStorage.getItem(SUMMARY_CACHE_PREFIX + entityId) ?? "";
  const separator = stored.indexOf("\n");
  if (separator < 0 || stored.slice(0, separator) !== hash) return undefined;
  return stored.slice(separator + 1) || undefined;
}

export function saveSummary(entityId: string, hash: string, text: string): void {
  localStorage.setItem(SUMMARY_CACHE_PREFIX + entityId, `${hash}\n${text}`);
}
