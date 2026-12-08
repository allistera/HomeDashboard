export type EntityId = `${string}.${string}`;

export interface EntityProperty {
  entityId: EntityId;
  attribute?: string;
}

interface LightBinding {
  lightId: string;
  entityId: EntityId;
  additionalSwitches?: `switch.${string}`[];
  name?: string;
}

export function lightEntityIds(light: LightBinding): EntityId[] {
  return [light.entityId, ...(light.additionalSwitches ?? [])];
}

interface RoomBinding {
  roomId: string;
  areas: string[];
  deviceAllowlist: EntityId[];
  deviceNames?: Partial<Record<EntityId, string>>;
  // Devices listed here show how many of their target sensors are on instead of their own state.
  deviceTargets?: Partial<Record<EntityId, EntityId[]>>;
  name?: string;
  floor?: string;
  lights: LightBinding[];
  temperature?: EntityProperty;
  camera?: EntityId;
  climate?: EntityId;
  media?: EntityId;
  motion?: EntityId;
  vacuum?: EntityId;
}

const frontDoorCamera = "camera.front_door_live";
const outdoorTemperature: EntityProperty = { entityId: "weather.home", attribute: "temperature" };

export const roomBindings: RoomBinding[] = [
  {
    roomId: "living-room",
    areas: ["Living Room"],
    camera: frontDoorCamera,
    deviceAllowlist: [
      "sensor.livingroom_temperature_temperature",
      "binary_sensor.living_room_presence_sensor_occupancy",
    ],
    deviceNames: { "sensor.livingroom_temperature_temperature": "Livingroom Temperature" },
    deviceTargets: {
      "binary_sensor.living_room_presence_sensor_occupancy": [
        "binary_sensor.living_room_presence_sensor_target_1_active",
        "binary_sensor.living_room_presence_sensor_target_2_active",
        "binary_sensor.living_room_presence_sensor_target_3_active",
      ],
    },
    lights: [
      { lightId: "livingroom-light", entityId: "light.living_room_livingroom_light" },
      { lightId: "livingroom-light-2", entityId: "light.living_room_livingroom_light_2" },
      { lightId: "tv-backlight", entityId: "light.living_room_tv_backlight" },
      {
        lightId: "christmas-tree",
        entityId: "switch.fan_plug",
        additionalSwitches: ["switch.living_room_power_socket"],
        name: "Christmas Tree",
      },
      { lightId: "tv-lightning", entityId: "light.living_room_tv_lightning", name: "TV Lightning" },
    ],
    temperature: { entityId: "sensor.livingroom_temperature_temperature" },
    media: "media_player.living_room_apple_tv",
    motion: "binary_sensor.living_room_presence_sensor_occupancy",
  },
  {
    roomId: "kitchen",
    areas: ["Kitchen"],
    deviceAllowlist: [
      "switch.kitchen_light",
      "sensor.kitchen_temperature_temperature",
      "binary_sensor.kitchen_motion_occupancy",
    ],
    lights: [{ lightId: "kitchen-light", entityId: "switch.kitchen_light" }],
    temperature: { entityId: "sensor.kitchen_temperature_temperature" },
    motion: "binary_sensor.kitchen_motion_occupancy",
  },
  {
    roomId: "hallway",
    areas: ["Downstairs Hallway", "Upstairs Hallway"],
    deviceAllowlist: [
      "sensor.hallway_temperature_temperature",
      "binary_sensor.hallway_motion_occupancy",
    ],
    lights: [
      {
        lightId: "downstairs-hallway-light",
        entityId: "light.downstairs_hallway_downstairs_hallway_light",
      },
      {
        lightId: "upstairs-hallway-light",
        entityId: "light.upstairs_hallway_upstairs_hallway_light",
      },
    ],
    temperature: { entityId: "sensor.hallway_temperature_temperature" },
    motion: "binary_sensor.hallway_motion_occupancy",
  },
  {
    roomId: "bedroom",
    areas: ["Main Bedroom"],
    deviceAllowlist: [
      "sensor.bedroom_temperature_temperature",
      "sensor.bedroom_temperature_humidity",
      "sensor.bedroom_temperature_battery",
      "sensor.main_bedroom_bedroom_switch_battery",
      "event.main_bedroom_bedroom_switch_button_1",
      "event.main_bedroom_bedroom_switch_button_2",
      "event.main_bedroom_bedroom_switch_button_3",
      "event.main_bedroom_bedroom_switch_button_4",
      "event.main_bedroom_bedroom_switch_rotary",
    ],
    lights: [],
    temperature: { entityId: "sensor.bedroom_temperature_temperature" },
  },
  {
    roomId: "jaicobs-room",
    areas: ["Jaicobs Room"],
    deviceAllowlist: ["sensor.jaicob_s_room_temperature"],
    lights: [],
    temperature: { entityId: "sensor.jaicob_s_room_temperature" },
    media: "media_player.jaicobs_room_jaicobs_xbox",
  },
  {
    roomId: "elsies-room",
    areas: ["Elsies Room", "Elsie’s bedroom"],
    deviceAllowlist: ["sensor.elsie_s_room_temperature"],
    lights: [{ lightId: "ceiling", entityId: "light.elsies_bedroom_elsies_light" }],
    temperature: { entityId: "sensor.elsie_s_room_temperature" },
  },
  {
    roomId: "garden",
    areas: ["Back Garden"],
    temperature: outdoorTemperature,
    deviceAllowlist: ["camera.back_garden_back_garden_high_resolution_channel"],
    lights: [],
  },
  {
    roomId: "toilet",
    name: "Toilet",
    floor: "Ground floor",
    areas: ["Toilet"],
    deviceAllowlist: [
      "sensor.toilet_temperature_temperature",
      "binary_sensor.toilet_motion_occupancy",
    ],
    lights: [{ lightId: "toilet_toilet_light", entityId: "light.toilet_toilet_light" }],
    temperature: { entityId: "sensor.toilet_temperature_temperature" },
    motion: "binary_sensor.toilet_motion_occupancy",
  },
];

export function roomBindingFor(roomId: string): RoomBinding | undefined {
  return roomBindings.find((binding) => binding.roomId === roomId);
}

// Entities that affect a room's Devices list: the allowlist and any target sensors behind it.
export function roomDeviceEntityIds(binding: RoomBinding | undefined): EntityId[] {
  if (!binding) return [];
  return [
    ...binding.deviceAllowlist,
    ...Object.values(binding.deviceTargets ?? {}).flatMap((targets) => targets ?? []),
  ];
}

export function roomEntityIds(roomId: string): string[] {
  const binding = roomBindingFor(roomId);
  if (!binding) return [];
  return [
    ...binding.lights.flatMap(lightEntityIds),
    binding.temperature?.entityId,
    binding.climate,
    binding.media,
    binding.motion,
    binding.vacuum,
  ].filter((id): id is EntityId => id !== undefined);
}

interface EntryBinding {
  entryId: string;
  sensor?: EntityId;
  lock?: EntityId;
}

export const entryBindings: EntryBinding[] = [
  { entryId: "front-door", sensor: "binary_sensor.front_door_contact" },
  { entryId: "back-door", sensor: "binary_sensor.back_door_contact" },
];

export const securityPageBindings = {
  alarmControlPanel: "alarm_control_panel.alarmo",
  people: ["person.allister_antosik", "person.tonnii_antosik", "person.jaicob_antosik"],
  frontDoorCamera: "camera.back_garden_back_garden",
  // Cameras discovered in Home Assistant that the Security page does not show.
  hiddenCameras: [
    "camera.back_garden_g5_turret_ultra_high_resolution_channel",
    "camera.garden_move",
    "camera.living_room_garden_livingroom",
  ],
} satisfies {
  alarmControlPanel: EntityId;
  people: EntityId[];
  frontDoorCamera: EntityId;
  hiddenCameras: EntityId[];
};

// The outdoor room is excluded from indoor averages and the homepage room list.
export const outdoorRoomId = "garden";

interface HomeBindings {
  outsideTemperature: EntityProperty;
  houseTemperature: EntityProperty;
  houseTarget?: EntityProperty;
  washingWeather?: EntityProperty;
  camera: { entityId: EntityId; label: string; demoId: string };
  alarmControlPanel: EntityId;
  mediaPlayer: { roomId: string };
  excludedRoomIds: string[];
  activityEntityIds: string[];
}

const homeShortcutAlarm =
  "alarm_control_panel.downstairs_cupboard_udm_se_colliery_lane_alarm_manager";

export const homePageBindings: HomeBindings = {
  outsideTemperature: outdoorTemperature,
  houseTemperature: { entityId: "sensor.average_indoor_temperature" },
  washingWeather: { entityId: "binary_sensor.good_drying_weather" },
  camera: {
    entityId: frontDoorCamera,
    label: "Front Door",
    demoId: "front-door",
  },
  alarmControlPanel: homeShortcutAlarm,
  mediaPlayer: { roomId: "living-room" },
  excludedRoomIds: [outdoorRoomId],
  activityEntityIds: [
    ...roomBindings.flatMap((binding) => roomEntityIds(binding.roomId)),
    ...entryBindings.flatMap((entry) => entry.sensor ?? []),
    ...securityPageBindings.people,
    homeShortcutAlarm,
    securityPageBindings.alarmControlPanel,
  ],
};

export const automationsPageBindings = {
  // Home Assistant AI Task entity that writes the automation summaries. Claude AI Task
  // (ai_task.downstairs_cupboard_claude_ai_task) also works once its account has credit.
  aiTaskEntity: "ai_task.downstairs_cupboard_openai_ai_task",
} satisfies { aiTaskEntity: EntityId };

export const floorsPageBindings = {
  kitchenRoomId: "kitchen",
  livingRoomId: "living-room",
  hallwayRoomId: "hallway",
  bedroomRoomIds: ["bedroom", "elsies-room"],
  jaicobsRoomId: "jaicobs-room",
  frontDoorEntryId: "front-door",
  jaicobsWindowEntryId: "jaicobs-room-window",
};
