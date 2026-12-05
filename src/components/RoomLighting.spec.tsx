import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import RoomLighting from "@/components/RoomLighting";
import { useRoomsStore } from "@/stores/rooms";

describe("brightness command throttling", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setActivePinia(createPinia());
  });
  afterEach(() => vi.useRealTimers());

  function fixture() {
    const rooms = useRoomsStore();
    const send = vi.spyOn(rooms, "setLightLevel");
    const wrapper = mount(RoomLighting, { props: { room: rooms.selectedRoom } });
    const slider = wrapper.findAll<HTMLInputElement>('input[type="range"]')[0]!;
    const input = async (level: number) => {
      slider.element.value = String(level);
      await slider.trigger("input");
    };
    return { rooms, send, wrapper, slider, input };
  }

  it("keeps the slider responsive while sending only the latest value each interval", async () => {
    const { send, wrapper, slider, input } = fixture();
    try {
      await input(10);
      for (const level of [20, 30, 40]) await input(level);
      expect(send).toHaveBeenCalledOnce();
      expect(slider.attributes("aria-valuetext")).toBe("40%");
      await vi.advanceTimersByTimeAsync(125);
      expect(send).toHaveBeenCalledTimes(2);
      expect(send).toHaveBeenLastCalledWith("living-room", expect.any(String), 40);
      await input(45);
      await vi.advanceTimersByTimeAsync(100);
      expect(send).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(25);
      expect(send).toHaveBeenLastCalledWith("living-room", expect.any(String), 45);
    } finally {
      wrapper.unmount();
    }
  });

  it.each(["change", "pointerup", "blur"])(
    "flushes the final value on %s without duplicate commands",
    async (event) => {
      const { send, wrapper, slider, input } = fixture();
      try {
        await input(10);
        await input(70);
        await slider.trigger(event);
        expect(send).toHaveBeenCalledTimes(2);
        expect(send).toHaveBeenLastCalledWith("living-room", expect.any(String), 70);
        await slider.trigger("change");
        await vi.advanceTimersByTimeAsync(500);
        expect(send).toHaveBeenCalledTimes(2);
      } finally {
        wrapper.unmount();
      }
    },
  );

  it("cancels queued brightness before a power toggle", async () => {
    const { send, wrapper, input } = fixture();
    try {
      await input(10);
      await input(70);
      await wrapper.findAll('[role="switch"]')[0]!.trigger("click");
      await vi.advanceTimersByTimeAsync(500);
      expect(send).toHaveBeenCalledTimes(2); // Initial brightness plus the immediate power action.
      expect(send).toHaveBeenLastCalledWith("living-room", expect.any(String), 0);
    } finally {
      wrapper.unmount();
    }
  });

  it("cancels queued commands when changing rooms or unmounting", async () => {
    const { send, wrapper, input, rooms } = fixture();
    await input(10);
    await input(70);
    await wrapper.setProps({ room: rooms.rooms.find((room) => room.id === "elsies-room")! });
    await vi.advanceTimersByTimeAsync(500);
    expect(send).toHaveBeenCalledOnce();
    await wrapper.setProps({ room: rooms.selectedRoom });
    await input(20);
    await input(80);
    wrapper.unmount();
    await vi.advanceTimersByTimeAsync(500);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
