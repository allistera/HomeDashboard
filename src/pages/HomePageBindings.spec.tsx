import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia, type Pinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";
import { routerKey } from "vue-router";

import HomePage from "@/pages/HomePage";
import { formatUkDate } from "@/composables/useClock";
import { applyEntities } from "@/services/haSync";
import { entity, entityStates } from "@/services/haTestSupport";
import * as transport from "@/services/haTransport";
import { useRoomsStore } from "@/stores/rooms";
import { useSecurityStore } from "@/stores/security";
import { useSettingsStore } from "@/stores/settings";

describe("HomePage bindings", () => {
  let pinia: Pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
  });

  it("renders the bound climate, camera and media-player state", async () => {
    const rooms = useRoomsStore();
    rooms.setHomeClimateValues(8.4, 20.7, 21.5);
    const livingRoom = rooms.rooms.find((room) => room.id === "living-room")!;
    livingRoom.media!.title = "Night Jazz";
    livingRoom.media!.playing = true;

    const frontDoor = useSecurityStore().cameras.find((camera) => camera.id === "front-door")!;
    frontDoor.live = true;
    frontDoor.snapshotUrl = "http://camera.local/front-door-snap";
    frontDoor.streamUrl = "http://camera.local/front-door-stream";

    const wrapper = mount(HomePage, { global: { plugins: [pinia] } });

    expect(wrapper.get(".topbar").text()).toContain(formatUkDate(new Date()));
    expect(wrapper.get(".topbar").text()).not.toContain("OUTSIDE");
    expect(wrapper.get(".homepage-climate").text()).toContain("Outdoor Temp");
    expect(wrapper.get(".homepage-climate").text()).toContain("8.4°");
    expect(wrapper.get(".homepage-climate").text()).toContain("Indoor Temp");
    expect(wrapper.text()).toContain("20.7°");
    expect(wrapper.get(".homepage-climate").text()).not.toContain("21.5°");
    expect(wrapper.text()).toContain("Playing · Living room");
    expect(wrapper.text()).toContain("Night Jazz");
    expect(wrapper.get(".camera__stream").attributes("src")).toContain(
      "http://camera.local/front-door-snap",
    );
    expect(wrapper.get(".camera__stream").attributes("src")).not.toContain("front-door-stream");

    await wrapper.get(".camera").trigger("click");
    expect(wrapper.get('[role="dialog"] .camera-modal__stream').attributes("src")).toBe(
      "http://camera.local/front-door-stream",
    );
    expect(document.body.style.overflow).toBe("hidden");

    await wrapper.get('[aria-label="Close camera view"]').trigger("click");
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
    expect(document.body.style.overflow).toBe("");
    wrapper.unmount();
  });

  it("shows the bound Front Door camera on Home when connected", async () => {
    const frontDoor = entity("camera.front_door_live", "idle", {
      friendly_name: "Front Door",
      access_token: "fixture-camera-token",
    });
    const highResolution = entity(
      "camera.back_garden_back_garden_high_resolution_channel",
      "recording",
      {
        friendly_name: "Back Garden High resolution channel",
        access_token: "fixture-camera-token",
      },
    );
    useSettingsStore().url = "http://ha.local";
    applyEntities(entityStates(highResolution, frontDoor));

    const wrapper = mount(HomePage, { global: { plugins: [pinia] } });
    try {
      expect(wrapper.text()).toContain("Front Door · Preview");
      expect(wrapper.get(".camera__stream").attributes("src")).toContain(
        `/api/camera_proxy/${frontDoor.entity_id}?`,
      );
      await wrapper.get(".camera").trigger("click");
      expect(wrapper.get('[role="dialog"] .camera-modal__title').text()).toBe("Front Door");
      await wrapper.get('[aria-label="Close camera view"]').trigger("click");

      applyEntities(entityStates(highResolution));
      await nextTick();
      expect(wrapper.text()).toContain("Front Door · Unavailable");
      expect(wrapper.find(".camera__stream").exists()).toBe(false);
    } finally {
      wrapper.unmount();
    }
  });

  it("shows the live temperature in Jaicob's homepage room row", () => {
    const temperature = entity("sensor.jaicob_s_room_temperature", "18.4", {
      unit_of_measurement: "°C",
    });
    applyEntities(entityStates(temperature), new Map());
    const wrapper = mount(HomePage, { global: { plugins: [pinia] } });
    try {
      expect(wrapper.get('[aria-label="View Jaicobs Room"] .row__meta').text()).toBe("18.4°");
    } finally {
      wrapper.unmount();
    }
  });

  it("controls the Bathroom switch from Home and follows its reported state", async () => {
    const light = entity("switch.bathroom_light", "off");
    const send = vi.spyOn(transport, "haCallService").mockResolvedValue("sent");
    const push = vi.fn();
    applyEntities(entityStates(light));
    const wrapper = mount(HomePage, {
      global: { plugins: [pinia], provide: { [routerKey]: { push } } },
    });
    try {
      const room = wrapper.get('[aria-label="View Bathroom"]');
      expect(room.text()).toBe("Bathroom");
      const toggle = wrapper.get('[aria-label="Bathroom lights"]');
      expect(toggle.attributes("aria-checked")).toBe("false");
      await toggle.trigger("click");
      expect(send).toHaveBeenLastCalledWith(light.entity_id, "turn_on", undefined);
      expect(wrapper.get(".room-light-status").text()).toBe("Light on");
      await toggle.trigger("click");
      expect(send).toHaveBeenLastCalledWith(light.entity_id, "turn_off", undefined);
      expect(wrapper.get(".room-light-status").text()).toBe("Light off");
      expect(push).not.toHaveBeenCalled();

      applyEntities(entityStates({ ...light, state: "on" }));
      await nextTick();
      expect(toggle.attributes("aria-checked")).toBe("true");
      applyEntities(entityStates({ ...light, state: "unavailable" }));
      await nextTick();
      expect(wrapper.find('[aria-label="Bathroom lights"]').exists()).toBe(false);

      await room.trigger("click");
      expect(useRoomsStore().selectedRoomId).toBe("bathroom");
      expect(push).toHaveBeenCalledWith("/rooms");
    } finally {
      wrapper.unmount();
      send.mockRestore();
    }
  });

  it("controls the bound media player from the homepage", async () => {
    const rooms = useRoomsStore();
    const livingRoom = rooms.rooms.find((room) => room.id === "living-room")!;
    const wrapper = mount(HomePage, { global: { plugins: [pinia] } });
    const pauseButton = wrapper.get('[aria-label="Pause"]');

    expect(livingRoom.media!.playing).toBe(true);
    expect(pauseButton.text()).toBe("❚❚");
    await pauseButton.trigger("click");

    expect(livingRoom.media!.playing).toBe(false);
    expect(wrapper.get('[aria-label="Play"]').text()).toBe("▶");
    expect(wrapper.text()).toContain("Paused · Living room");
  });
});
