export type HueSaturation = readonly [hue: number, saturation: number];

export type LightColourSetting =
  | { mode: "colour"; hs: HueSaturation }
  | { mode: "temperature"; kelvin: number }
  | { mode: "white" };

export interface LightColour {
  supportsColour: boolean;
  temperature?: { min: number; max: number };
  fixedWhite: boolean;
  hs?: HueSaturation;
  kelvin?: number;
  swatch?: string;
}

export interface Light {
  entityId?: `${string}.${string}`;
  effects?: string[];
  id: string;
  name: string;
  level: number;
  dimmable?: boolean;
  colour?: LightColour;
}

export interface RoomEvent {
  time: string;
  text: string;
}

export interface Room {
  id: string;
  name: string;
  floor: string;
  lights: Light[];
  devices?: RoomDevice[];
  activityEntityIds?: string[];
  camera?: RoomCamera;
  temp: number | null;
  target: number | null;
  meta: string;
  media?: { title: string; output: string; playing: boolean; active: boolean };
  motion?: { active: boolean; lastChanged: string; lastChangedAt?: number };
  vacuum?: { state: string };
  climateMode?: string;
  events: RoomEvent[];
  deviceCount: number;
  offlineCount: number;
}

export interface DeviceProperty {
  id: string;
  name: string;
  value: string | number | boolean | null;
  units?: string;
}

export interface RoomDevice {
  id: string;
  name: string;
  type: string;
  available: boolean;
  // Replaces the raw state in the device row when set, e.g. "2 targets".
  stateLabel?: string;
  properties?: DeviceProperty[];
}

export type Scene = "relax" | "bright" | "all-off";
export type MediaCommand = "previous" | "toggle" | "next";

export interface RoomCamera {
  id: string;
  name: string;
  available: boolean;
  snapshotUrl?: string;
}

export interface RoomsState {
  lightScenes: { id: `scene.${string}`; name: string; members: string[] }[];
  rooms: Room[];
  selectedRoomId: string;
  washingWeatherOk: boolean | null;
  outsideTempFromHa: number | null;
  houseTempFromHa: number | null;
  houseTargetFromHa: number | null;
  mode: "demo" | "live";
}
