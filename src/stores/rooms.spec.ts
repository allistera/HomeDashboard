import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";

import { applyEntities } from "@/services/haSync";
import { entity, entityStates } from "@/services/haTestSupport";
import { useRoomsStore } from "@/stores/rooms";

describe("rooms store", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("counts lights that are on in a room", () => {
    const rooms = useRoomsStore();
    const livingRoom = rooms.rooms.find((r) => r.id === "living-room")!;
    expect(rooms.lightsOn(livingRoom)).toBe(2);
  });

  it("turns a whole room on and off", () => {
    const rooms = useRoomsStore();
    rooms.setRoomLights("living-room", false);
    const livingRoom = rooms.rooms.find((r) => r.id === "living-room")!;
    expect(rooms.lightsOn(livingRoom)).toBe(0);

    rooms.setRoomLights("living-room", true);
    expect(rooms.lightsOn(livingRoom)).toBe(livingRoom.lights.length);
  });

  it("turns an individual light on and off", () => {
    const rooms = useRoomsStore();
    const light = rooms.selectedRoom.lights[0]!;

    rooms.setLightPower("living-room", light.id, false);
    expect(light.level).toBe(0);

    rooms.setLightPower("living-room", light.id, true);
    expect(light.level).toBe(70);
  });

  it("turns every light in the house off", () => {
    const rooms = useRoomsStore();
    expect(rooms.anyLightOn).toBe(true);
    rooms.setAllLights(false);
    expect(rooms.anyLightOn).toBe(false);
  });

  it("applies scenes to a room", () => {
    const rooms = useRoomsStore();
    rooms.applyScene("living-room", "bright");
    const livingRoom = rooms.rooms.find((r) => r.id === "living-room")!;
    expect(livingRoom.lights.every((l) => l.level === 100)).toBe(true);

    rooms.applyScene("living-room", "all-off");
    expect(livingRoom.lights.every((l) => l.level === 0)).toBe(true);
  });

  it("adjusts the target temperature in half-degree steps", () => {
    const rooms = useRoomsStore();
    rooms.adjustTarget("living-room", 0.5);
    expect(rooms.selectedRoom.target).toBe(22);
    rooms.adjustTarget("living-room", -0.5);
    expect(rooms.selectedRoom.target).toBe(21.5);
  });

  it("uses configured house climate values when available", () => {
    const rooms = useRoomsStore();
    rooms.setHomeClimateValues(8.4, 20.7, 21.5);
    expect(rooms.outsideTemp).toBe(8.4);
    expect(rooms.houseTemp).toBe(20.7);
    expect(rooms.houseTarget).toBe(21.5);

    rooms.setHomeClimateValues(null, null, null);
    expect(rooms.outsideTemp).toBe(12);
    const inside = rooms.rooms.filter((room) => room.id !== "garden");
    const average = inside.reduce((sum, room) => sum + (room.temp ?? 0), 0) / inside.length;
    expect(rooms.houseTemp).toBe(Math.round(average * 2) / 2);
    expect(rooms.houseTarget).toBe(21.5);
  });

  it("controls the configured room media player optimistically", () => {
    const rooms = useRoomsStore();
    const livingRoom = rooms.rooms.find((room) => room.id === "living-room")!;
    expect(livingRoom.media!.playing).toBe(true);

    rooms.controlMedia("living-room", "toggle");
    expect(livingRoom.media!.playing).toBe(false);

    rooms.controlMedia("living-room", "toggle");
    expect(livingRoom.media!.playing).toBe(true);
  });

  it("renders the drying reminder from the Home Assistant binary sensor", () => {
    const rooms = useRoomsStore();
    const sensorId = "binary_sensor.good_drying_weather";

    applyEntities(entityStates(entity(sensorId, "off")));
    expect(rooms.washingLabel).toBe("DO NOT PUT OUT THE WASHING");
    expect(rooms.washingTone).toBe("alert");

    applyEntities(entityStates(entity(sensorId, "on")));
    expect(rooms.washingLabel).toBe("CAN PUT THE WASHING OUT");
    expect(rooms.washingTone).toBe("ok");

    applyEntities(entityStates(entity(sensorId, "unavailable")));
    expect(rooms.washingLabel).toBe("DRYING WEATHER UNAVAILABLE");
    expect(rooms.washingTone).toBe("neutral");
  });

  it("ignores selecting a room that does not exist", () => {
    const rooms = useRoomsStore();
    rooms.selectRoom("garage-gym");
    expect(rooms.selectedRoomId).toBe("living-room");
  });
});
