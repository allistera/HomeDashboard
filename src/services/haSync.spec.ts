import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import { nextTick, watchEffect } from "vue";

import { applyEntities } from "@/services/haSync";
import { entity, entityStates, testLightId } from "@/services/haTestSupport";
import { useRoomsStore } from "@/stores/rooms";
import { useSecurityStore } from "@/stores/security";
import { useSettingsStore } from "@/stores/settings";

const temperatureId = "sensor.livingroom_temperature_temperature";

describe("incremental Home Assistant synchronization", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("does not invalidate room or security models for unrelated changes", async () => {
    const light = entity(testLightId, "on", { brightness: 128 });
    const states = entityStates(light, entity("sensor.unrelated", "1"));
    applyEntities(states);
    const rooms = useRoomsStore();
    const security = useSecurityStore();
    const lights = rooms.rooms.map((room) => room.lights);
    const devices = rooms.rooms.map((room) => room.devices);
    const { entries, cameras, people } = security;
    let runs = 0;
    const stop = watchEffect(() => {
      runs++;
      rooms.rooms.forEach((room) => room.lights.length);
      void security.entries.length;
    });
    try {
      // Mutating the dictionary is supported; HA replaces changed entity objects.
      states["sensor.unrelated"] = entity("sensor.unrelated", "2");
      applyEntities(states);
      await nextTick();
      rooms.rooms.forEach((room, index) => {
        expect(room.lights).toBe(lights[index]);
        expect(room.devices).toBe(devices[index]);
      });
      expect(security.entries).toBe(entries);
      expect(security.cameras).toBe(cameras);
      expect(security.people).toBe(people);
      expect(runs).toBe(1);
    } finally {
      stop();
    }
  });

  it("updates only affected room fields and keeps equal display values stable", () => {
    const light = entity(testLightId, "on", { brightness: 128 });
    const temperature = entity(temperatureId, "18");
    const kitchen = entity("sensor.kitchen_temperature_temperature", "19");
    applyEntities(entityStates(light, temperature, kitchen));
    const rooms = useRoomsStore();
    const living = rooms.selectedRoom;
    const lights = living.lights;
    const kitchenDevices = rooms.rooms.find((room) => room.id === "kitchen")!.devices;
    applyEntities(entityStates(light, { ...temperature, state: "20" }, kitchen));
    expect(living.temp).toBe(20);
    expect(living.devices).toEqual([]);
    expect(living.lights).toBe(lights);
    expect(rooms.rooms.find((room) => room.id === "kitchen")!.devices).toBe(kitchenDevices);
    applyEntities(
      entityStates(
        { ...light, last_updated: "2026-12-05T12:00:00Z" },
        { ...temperature, state: "20" },
        kitchen,
      ),
    );
    expect(living.lights).toBe(lights);
    applyEntities(entityStates({ ...light, state: "off" }, temperature, kitchen));
    expect(living.lights[0]?.level).toBe(0);
  });

  it("handles additions and removals, including allowlisted devices outside their room area", () => {
    const camera = entity("camera.room", "idle", { access_token: "token" });
    const occupancy = entity("binary_sensor.living_room_presence_sensor_occupancy", "on");
    const states = entityStates(camera);
    const areas = new Map([
      [camera.entity_id, "Living Room"],
      [occupancy.entity_id, "Kitchen"],
    ]);
    applyEntities(states, areas);
    const rooms = useRoomsStore();
    expect(rooms.selectedRoom.camera?.id).toBe(camera.entity_id);
    states[occupancy.entity_id] = occupancy;
    applyEntities(states, areas);
    expect(rooms.selectedRoom.deviceCount).toBe(1);
    delete states[occupancy.entity_id];
    delete states[camera.entity_id];
    applyEntities(states, areas);
    expect(rooms.selectedRoom.deviceCount).toBe(0);
    expect(rooms.selectedRoom.camera).toBeUndefined();
    expect(useSecurityStore().cameras).toEqual([]);
  });

  it("moves area cameras and activity when the same registry map is edited", () => {
    const camera = entity("camera.room", "idle");
    const states = entityStates(camera);
    const areas = new Map([[camera.entity_id, "Living Room"]]);
    applyEntities(states, areas);
    const rooms = useRoomsStore();
    expect(rooms.selectedRoom.activityEntityIds).toContain(camera.entity_id);
    areas.set(camera.entity_id, "Kitchen");
    applyEntities(states, areas);
    expect(rooms.selectedRoom.camera).toBeUndefined();
    expect(rooms.selectedRoom.activityEntityIds).not.toContain(camera.entity_id);
    expect(rooms.rooms.find((room) => room.id === "kitchen")!.camera?.id).toBe(camera.entity_id);
  });

  it("refreshes snapshot URLs after settings change without replacing unrelated display models", () => {
    const camera = entity("camera.room", "idle", { access_token: "token" });
    const states = entityStates(camera);
    useSettingsStore().url = "https://first.example";
    applyEntities(states);
    expect(useSecurityStore().cameras[0]?.snapshotUrl).toContain("https://first.example/");
    useSettingsStore().url = "https://second.example";
    applyEntities(states);
    expect(useSecurityStore().cameras[0]?.snapshotUrl).toContain("https://second.example/");
  });

  it("rehydrates after reset and isolates separate Pinia roots", () => {
    const states = entityStates(entity(testLightId, "off"));
    applyEntities(states);
    const rooms = useRoomsStore();
    rooms.$reset();
    useSecurityStore().$reset();
    applyEntities(states);
    expect(rooms.selectedRoom.lights[0]?.level).toBe(0);
    setActivePinia(createPinia());
    applyEntities(states);
    expect(useRoomsStore().selectedRoom.lights[0]?.level).toBe(0);
  });
});
