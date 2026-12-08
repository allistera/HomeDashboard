import type { HassEntityState, HassEntityStates } from "home-assistant-js-websocket";

import {
  lightEntityIds,
  entryBindings,
  homePageBindings,
  roomBindingFor,
  roomBindings,
  roomDeviceEntityIds,
  roomEntityIds,
  securityPageBindings,
  type EntityId,
  type EntityProperty,
} from "@/config/homeAssistant";
import type { HueSaturation, LightColour, Room, RoomDevice } from "@/models/rooms";
import type { Camera, Entry } from "@/models/security";
import { useAutomationsStore } from "@/stores/automations";
import { useRoomsStore } from "@/stores/rooms";
import { useSecurityStore } from "@/stores/security";
import { useSettingsStore } from "@/stores/settings";
import { hueSaturationHex, rgbHex, rgbHueSaturation } from "@/utils/lightColour";

// Cache per store instance: tests and separate Pinia roots must not share state.
interface SyncCache {
  entities: Map<string, HassEntityState>;
  areas: Map<string, string>;
  members: Map<string, string[]>;
  rooms: Room[];
  baseUrl: string;
}

const syncCaches = new WeakMap<ReturnType<typeof useRoomsStore>, SyncCache>();
const emptyAreas = new Map<string, string>();

// These are small, JSON-compatible display models, not raw HA attributes.
// Keep their references stable even when HA only changes timestamps/context.
function retainEqual<T>(previous: T, next: T): T {
  return JSON.stringify(previous) === JSON.stringify(next) ? previous : next;
}

function roomMembers(
  entities: HassEntityStates,
  areas: Map<string, string>,
): Map<string, string[]> {
  const byArea = new Map<string, string[]>();
  for (const id of Object.keys(entities)) {
    const area = areas.get(id);
    if (!area) continue;
    const ids = byArea.get(area) ?? [];
    ids.push(id);
    byArea.set(area, ids);
  }
  return new Map(
    roomBindings.map((binding) => [
      binding.roomId,
      [
        ...new Set([
          ...roomEntityIds(binding.roomId).filter((id) => entities[id]),
          ...binding.areas.flatMap((area) => byArea.get(area) ?? []),
        ]),
      ],
    ]),
  );
}

const colourModes = new Set(["hs", "xy", "rgb", "rgbw", "rgbww"]);

export function available(entity: HassEntityState | undefined): entity is HassEntityState {
  return !!entity && entity.state !== "unknown" && entity.state !== "unavailable";
}

function numeric(value: string | number | null | undefined): number | null {
  if (value == null || String(value).trim() === "") return null;
  const reading = Number(value);
  return Number.isFinite(reading) ? reading : null;
}

function reading(entities: HassEntityStates, binding?: EntityProperty): number | null {
  const entity = binding && entities[binding.entityId];
  if (!available(entity)) return null;
  return numeric(binding?.attribute ? entity.attributes[binding.attribute] : entity.state);
}

// Some integrations identify a light's scenes by name and omit the member list.
const sceneLightIds = roomBindings
  .flatMap((room) => room.lights.map((light) => light.entityId))
  .filter((id) => id.startsWith("light.") || id.startsWith("switch."))
  .sort((a, b) => b.length - a.length);

function isSceneId(id: string): id is `scene.${string}` {
  return id.startsWith("scene.");
}

function entityName(entity: HassEntityState): string {
  return entity.attributes.friendly_name ?? entity.entity_id.split(".")[1].replaceAll("_", " ");
}

function cameraSnapshot(entity: HassEntityState, baseUrl: string): string | undefined {
  const token = entity.attributes.access_token;
  if (!baseUrl || !token) return undefined;
  return `${baseUrl}/api/camera_proxy/${encodeURIComponent(entity.entity_id)}?token=${encodeURIComponent(token)}`;
}

function roomDevice(entity: HassEntityState, name = entityName(entity)): RoomDevice {
  return {
    id: entity.entity_id,
    name,
    type: entity.entity_id.split(".")[0],
    available: available(entity),
    properties: [
      {
        id: "state",
        name: "State",
        value: entity.state,
        units: entity.attributes.unit_of_measurement,
      },
      ...[
        "brightness",
        "current_temperature",
        "temperature",
        "humidity",
        "battery_level",
        "preset_mode",
        "media_title",
        "source",
        "device_class",
      ].flatMap((id) => {
        const value = entity.attributes[id];
        return value == null ? [] : [{ id, name: id.replaceAll("_", " "), value }];
      }),
    ],
  };
}

function targetCount(entities: HassEntityStates, targets: EntityId[]): number | null {
  const known = targets.filter((id) => available(entities[id]));
  if (known.length === 0) return null;
  return known.filter((id) => entities[id]?.state === "on").length;
}

function withTargets(device: RoomDevice, count: number | null): RoomDevice {
  if (count === null || !device.available) return device;
  return {
    ...device,
    stateLabel: count === 0 ? "No targets" : `${count} ${count === 1 ? "target" : "targets"}`,
    properties: [...(device.properties ?? []), { id: "targets", name: "targets", value: count }],
  };
}

function lightColour(entity: HassEntityState, previous?: LightColour): LightColour | undefined {
  const attrs = entity.attributes;
  const modes = Array.isArray(attrs.supported_color_modes) ? attrs.supported_color_modes : [];
  const supportsColour = modes.some((mode) => colourModes.has(mode));
  const fixedWhite = modes.includes("white");
  const temperature = modes.includes("color_temp")
    ? {
        min: numeric(attrs.min_color_temp_kelvin) ?? 2000,
        max: numeric(attrs.max_color_temp_kelvin) ?? 6535,
      }
    : undefined;
  if (!supportsColour && !temperature && !fixedWhite) return undefined;

  const reportedHs = Array.isArray(attrs.hs_color) ? attrs.hs_color : [];
  const hue = numeric(reportedHs[0]);
  const saturation = numeric(reportedHs[1]);
  const kelvin = temperature ? (numeric(attrs.color_temp_kelvin) ?? undefined) : undefined;
  const rgb = Array.isArray(attrs.rgb_color) ? attrs.rgb_color : [];
  const validRgb =
    rgb.length === 3 && rgb.every((value) => Number.isFinite(value) && value >= 0 && value <= 255);
  let hs: HueSaturation | undefined;
  if (supportsColour && hue !== null && saturation !== null) {
    hs = [hue, saturation];
  } else if (supportsColour && validRgb) {
    hs = rgbHueSaturation(rgb[0], rgb[1], rgb[2]);
  }

  const swatch = validRgb
    ? rgbHex(rgb[0], rgb[1], rgb[2])
    : hs
      ? hueSaturationHex(hs)
      : attrs.color_mode === "white"
        ? "#FFFFFF"
        : undefined;

  // Most lights omit their colour attributes while off.
  const last = entity.state === "off" ? previous : undefined;
  return {
    supportsColour,
    temperature,
    fixedWhite,
    hs: hs ?? last?.hs,
    kelvin: kelvin ?? last?.kelvin,
    swatch: swatch ?? last?.swatch,
  };
}

function syncRoom(
  room: Room,
  roomEntities: HassEntityState[],
  entities: HassEntityStates,
  baseUrl: string,
  changed: (ids: (string | undefined)[]) => boolean,
  membershipUpdated: boolean,
  baseUrlChanged: boolean,
): void {
  const binding = roomBindingFor(room.id);
  if (changed(roomDeviceEntityIds(binding))) {
    room.devices = retainEqual(
      room.devices,
      [...new Set(binding?.deviceAllowlist)]
        .filter((id) => !id.startsWith("light.") && !id.startsWith("media_player."))
        .flatMap((id) => {
          const entity = entities[id];
          if (!entity) return [];
          const device = roomDevice(entity, binding?.deviceNames?.[id]);
          const targets = binding?.deviceTargets?.[id];
          return [targets ? withTargets(device, targetCount(entities, targets)) : device];
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
  }
  if (membershipUpdated || room.activityEntityIds === undefined)
    room.activityEntityIds = retainEqual(
      room.activityEntityIds,
      roomEntities.map((entity) => entity.entity_id),
    );
  room.deviceCount = room.devices?.length ?? 0;
  room.offlineCount = room.devices?.filter((device) => !device.available).length ?? 0;
  const preferredCamera = binding?.camera ? entities[binding.camera] : undefined;
  const camera =
    preferredCamera ?? roomEntities.find((entity) => entity.entity_id.startsWith("camera."));
  if (baseUrlChanged || membershipUpdated || changed([binding?.camera, camera?.entity_id]))
    room.camera = retainEqual(
      room.camera,
      camera
        ? {
            id: camera.entity_id,
            name: entityName(camera),
            available: available(camera) && camera.state !== "off",
            snapshotUrl: cameraSnapshot(camera, baseUrl),
          }
        : undefined,
    );
  if (changed(binding?.lights.flatMap(lightEntityIds) ?? []))
    room.lights = retainEqual(
      room.lights,
      (binding?.lights ?? []).flatMap<Room["lights"][number]>((light) => {
        if (light.additionalSwitches) {
          const switches = lightEntityIds(light)
            .map((id) => entities[id])
            .filter(available);
          if (!switches.length) return [];
          return [
            {
              id: light.lightId,
              entityId: light.entityId,
              name: light.name ?? entityName(switches[0]!),
              dimmable: false,
              level: switches.some((member) => member.state === "on") ? 100 : 0,
            },
          ];
        }
        const entity = entities[light.entityId];
        if (!available(entity)) return [];
        const modes = entity.attributes.supported_color_modes;
        const dimmable =
          Array.isArray(modes) && modes.some((mode) => mode !== "onoff" && mode !== "unknown");
        const brightness = numeric(entity.attributes.brightness);
        return [
          {
            id: light.lightId,
            entityId: light.entityId,
            effects: Array.isArray(entity.attributes.effect_list)
              ? entity.attributes.effect_list.map(String).filter(Boolean)
              : undefined,
            name: light.name ?? entityName(entity).trim(),
            dimmable,
            colour: lightColour(
              entity,
              room.lights.find((previous) => previous.id === light.lightId)?.colour,
            ),
            level:
              entity.state === "on"
                ? brightness === null
                  ? 100
                  : Math.round(brightness / 2.55)
                : 0,
          },
        ];
      }),
    );
  const climate = binding?.climate && entities[binding.climate];
  if (changed([binding?.temperature?.entityId, binding?.climate])) {
    room.temp =
      reading(entities, binding?.temperature) ??
      (available(climate) ? numeric(climate.attributes.current_temperature) : null);
    room.target = available(climate) ? numeric(climate.attributes.temperature) : null;
    room.climateMode = available(climate)
      ? (climate.attributes.preset_mode ?? climate.state)
      : undefined;
  }
  const media = binding?.media && entities[binding.media];
  if (changed([binding?.media]))
    room.media = retainEqual(
      room.media,
      available(media)
        ? {
            title: media.attributes.media_title ?? "Nothing playing",
            output: media.attributes.source ?? entityName(media),
            playing: media.state === "playing",
            active: ["playing", "paused", "buffering", "on", "idle"].includes(media.state),
          }
        : undefined,
    );
  const motion = binding?.motion && entities[binding.motion];
  if (changed([binding?.motion]))
    room.motion = retainEqual(
      room.motion,
      available(motion)
        ? {
            active: motion.state === "on",
            lastChanged: formatTime(motion.last_changed),
            lastChangedAt: Date.parse(motion.last_changed),
          }
        : undefined,
    );
  const vacuum = binding?.vacuum && entities[binding.vacuum];
  if (changed([binding?.vacuum]))
    room.vacuum = retainEqual(room.vacuum, available(vacuum) ? { state: vacuum.state } : undefined);
  room.meta = "";
  if (room.events.length) room.events = [];
}

const timeFormatter = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

function formatTime(time: string): string {
  return timeFormatter.format(new Date(time));
}

function entriesFrom(entities: HassEntityStates): Entry[] {
  return entryBindings.map((binding) => {
    const contact = binding.sensor && entities[binding.sensor];
    const lock = binding.lock && entities[binding.lock];
    const contactKnown = available(contact) && ["on", "off"].includes(contact.state);
    const lockKnown = available(lock) && ["locked", "unlocked"].includes(lock.state);
    const open = contactKnown && contact.state === "on";
    const locked = lockKnown && lock.state === "locked";
    return {
      id: binding.entryId,
      name: contact
        ? entityName(contact)
            .replace(/ contact$/i, "")
            .replace(/\b(door)(?:\s+door)+$/i, "$1")
        : binding.entryId.replaceAll("-", " "),
      kind: "door",
      open,
      locked,
      lockAvailable: lockKnown,
      statusKnown: contactKnown || lockKnown,
      detail: open
        ? "OPEN"
        : lockKnown
          ? locked
            ? "LOCKED"
            : "UNLOCKED"
          : contactKnown
            ? "CLOSED"
            : "UNAVAILABLE",
    };
  });
}

function camerasFrom(entities: HassEntityStates, baseUrl: string): Camera[] {
  const hidden = new Set<string>(securityPageBindings.hiddenCameras);
  return Object.values(entities)
    .filter((entity) => entity.entity_id.startsWith("camera.") && !hidden.has(entity.entity_id))
    .map((entity) => {
      const online = available(entity) && entity.state !== "off";
      const frontDoor = entity.entity_id === securityPageBindings.frontDoorCamera;
      return {
        id: frontDoor ? "front-door" : entity.entity_id,
        entityId: entity.entity_id,
        name: frontDoor ? "Front door" : entityName(entity),
        available: online,
        live: online,
        snapshotUrl: online ? cameraSnapshot(entity, baseUrl) : undefined,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

// Applies a Home Assistant snapshot as one patch per store, so subscribers and devtools
// see a single change instead of one per field.
export function applyEntities(entities: HassEntityStates, areas = emptyAreas): void {
  const rooms = useRoomsStore();
  const security = useSecurityStore();
  rooms.$patch(() => security.$patch(() => syncEntities(entities, areas)));
}

function syncEntities(entities: HassEntityStates, areas: Map<string, string>): void {
  const rooms = useRoomsStore();
  const security = useSecurityStore();
  const baseUrl = useSettingsStore().url;
  const cached = syncCaches.get(rooms);
  const initial =
    !cached || rooms.mode !== "live" || security.mode !== "live" || cached.rooms !== rooms.rooms;
  const changed = new Set<string>();
  let membershipChanged = initial;
  const snapshot = new Map<string, HassEntityState>();
  for (const [id, entity] of Object.entries(entities)) {
    snapshot.set(id, entity);
    if (initial || cached.entities.get(id) !== entity) changed.add(id);
    if (!cached?.entities.has(id)) membershipChanged = true;
  }
  for (const id of cached?.entities.keys() ?? []) {
    if (!snapshot.has(id)) {
      changed.add(id);
      membershipChanged = true;
    }
  }
  const areasChanged =
    initial ||
    cached.areas.size !== areas.size ||
    [...areas].some(([id, area]) => cached.areas.get(id) !== area);
  const members = membershipChanged || areasChanged ? roomMembers(entities, areas) : cached.members;
  const baseUrlChanged = initial || cached.baseUrl !== baseUrl;
  const anyChanged = (ids: (string | undefined)[]) =>
    initial || ids.some((id) => id !== undefined && changed.has(id));
  if (initial || [...changed].some((id) => id.startsWith("scene."))) {
    rooms.lightScenes = retainEqual(
      rooms.lightScenes,
      Object.values(entities)
        .flatMap((scene) => {
          const id = scene.entity_id;
          const members = scene.attributes.entity_id;
          // A scene can report "unknown" until first activated.
          if (!isSceneId(id) || scene.state === "unavailable") return [];
          let memberIds: string[] = Array.isArray(members) ? members.map(String) : [];
          if (!memberIds.length) {
            const slug = id.slice("scene.".length);
            const match = sceneLightIds.find((light) => slug.startsWith(light.split(".")[1] + "_"));
            if (!match) return [];
            memberIds = [match];
          }
          return [
            {
              id,
              name: entityName(scene),
              members: memberIds,
            },
          ];
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
    );
  }
  rooms.mode = "live";
  const washingBinding = homePageBindings.washingWeather;
  const washing = washingBinding && entities[washingBinding.entityId];
  rooms.washingWeatherOk = available(washing)
    ? (washingBinding?.attribute ? washing.attributes[washingBinding.attribute] : washing.state) ===
      "on"
    : null;
  if (
    anyChanged([
      homePageBindings.outsideTemperature.entityId,
      homePageBindings.houseTemperature.entityId,
      homePageBindings.houseTarget?.entityId,
    ])
  ) {
    rooms.setHomeClimateValues(
      reading(entities, homePageBindings.outsideTemperature),
      reading(entities, homePageBindings.houseTemperature),
      reading(entities, homePageBindings.houseTarget),
    );
  }
  for (const binding of roomBindings) {
    if (!binding.name || rooms.rooms.some((room) => room.id === binding.roomId)) continue;
    rooms.rooms.push({
      id: binding.roomId,
      name: binding.name,
      floor: binding.floor ?? "",
      lights: [],
      temp: null,
      target: null,
      meta: "",
      events: [],
      deviceCount: 0,
      offlineCount: 0,
    });
  }
  for (const room of rooms.rooms) {
    const binding = roomBindingFor(room.id);
    const ids = members.get(room.id) ?? [];
    const previousIds = cached?.members.get(room.id) ?? [];
    const membershipUpdated =
      ids !== previousIds &&
      (ids.length !== previousIds.length || ids.some((id, index) => id !== previousIds[index]));
    if (
      baseUrlChanged ||
      membershipUpdated ||
      anyChanged([
        binding?.camera,
        ...ids,
        ...roomEntityIds(room.id),
        ...roomDeviceEntityIds(binding),
      ])
    ) {
      syncRoom(
        room,
        ids.flatMap((id) => (entities[id] ? [entities[id]] : [])),
        entities,
        baseUrl,
        anyChanged,
        initial || membershipUpdated,
        baseUrlChanged,
      );
    }
  }

  security.mode = "live";
  if (anyChanged(entryBindings.flatMap((binding) => [binding.sensor, binding.lock]))) {
    security.entries = retainEqual(security.entries, entriesFrom(entities));
  }
  if (baseUrlChanged || [...changed].some((id) => id.startsWith("camera."))) {
    security.cameras = retainEqual(security.cameras, camerasFrom(entities, baseUrl));
  }
  if (security.events.length) security.events = [];
  const alarm = entities[securityPageBindings.alarmControlPanel];
  security.alarmState = available(alarm) ? alarm.state : null;
  if (anyChanged([securityPageBindings.alarmControlPanel]) && available(alarm))
    security.secureSince = formatTime(alarm.last_changed);
  const shortcutAlarm = entities[homePageBindings.alarmControlPanel];
  security.homeShortcutAlarmAvailable =
    available(shortcutAlarm) &&
    ["armed_home", "armed_away", "disarmed"].includes(shortcutAlarm.state);
  if (anyChanged(securityPageBindings.people))
    security.people = retainEqual(
      security.people,
      securityPageBindings.people.flatMap((id) => {
        const entity = entities[id];
        if (!entity) return [];
        const home = available(entity) ? entity.state === "home" : undefined;
        return [
          {
            id,
            name: entityName(entity),
            home,
            status: home === undefined ? "UNAVAILABLE" : home ? "HOME" : "AWAY",
            color: "#C7CEEC",
          },
        ];
      }),
    );
  if (initial || [...changed].some((id) => id.startsWith("automation."))) {
    useAutomationsStore().setStates(
      Object.values(entities).filter((entity) => entity.entity_id.startsWith("automation.")),
    );
  }
  syncCaches.set(rooms, {
    entities: snapshot,
    areas: areasChanged ? new Map(areas) : cached.areas,
    members,
    rooms: rooms.rooms,
    baseUrl,
  });
}
