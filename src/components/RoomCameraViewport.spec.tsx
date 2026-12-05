import { mount } from "@vue/test-utils";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nextTick } from "vue";

import RoomCamera from "@/components/RoomCamera";
import * as webRtc from "@/services/haWebRtc";

class TestIntersectionObserver implements IntersectionObserver {
  static instances: TestIntersectionObserver[] = [];
  readonly root = null;
  readonly rootMargin = "100px";
  readonly scrollMargin = "0px";
  readonly thresholds = [0];
  target: Element | undefined;
  disconnect = vi.fn();
  unobserve = vi.fn();
  takeRecords = () => [];
  constructor(private callback: IntersectionObserverCallback) {
    TestIntersectionObserver.instances.push(this);
  }
  observe(target: Element) {
    this.target = target;
  }
  intersect(isIntersecting: boolean) {
    const target = this.target!;
    const bounds = target.getBoundingClientRect();
    this.callback(
      [
        {
          target,
          isIntersecting,
          boundingClientRect: bounds,
          intersectionRect: bounds,
          intersectionRatio: isIntersecting ? 1 : 0,
          rootBounds: null,
          time: 0,
        },
      ],
      this,
    );
  }
}

const camera = {
  id: "camera.garden",
  name: "Garden",
  available: true,
  snapshotUrl: "https://camera.example/snapshot",
};

describe("viewport-aware camera previews", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    TestIntersectionObserver.instances = [];
    vi.stubGlobal("IntersectionObserver", TestIntersectionObserver);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("starts near the viewport, stops offscreen, and disconnects its observer on unmount", async () => {
    const stop = vi.fn();
    const start = vi.spyOn(webRtc, "startHaWebRtcStream").mockReturnValue({ stop });
    const wrapper = mount(RoomCamera, {
      props: { camera, livePreview: true, viewportPreview: true },
    });
    await nextTick();
    const observer = TestIntersectionObserver.instances[0]!;
    expect(start).not.toHaveBeenCalled();
    observer.intersect(true);
    await nextTick();
    expect(start).toHaveBeenCalledOnce();
    observer.intersect(false);
    await nextTick();
    expect(stop).toHaveBeenCalledOnce();
    observer.intersect(true);
    await nextTick();
    expect(start).toHaveBeenCalledTimes(2);
    wrapper.unmount();
    expect(stop).toHaveBeenCalledTimes(2);
    expect(observer.disconnect).toHaveBeenCalled();
  });

  it("keeps an expanded viewer running even if its tile moves out of view", async () => {
    const stop = vi.fn();
    const start = vi.spyOn(webRtc, "startHaWebRtcStream").mockReturnValue({ stop });
    const wrapper = mount(RoomCamera, {
      props: { camera, livePreview: true, viewportPreview: true },
    });
    try {
      await nextTick();
      const observer = TestIntersectionObserver.instances[0]!;
      observer.intersect(true);
      await nextTick();
      await wrapper.get(".camera").trigger("click");
      observer.intersect(false);
      await nextTick();
      expect(start).toHaveBeenCalledOnce();
      expect(stop).not.toHaveBeenCalled();
      await wrapper.get('[aria-label="Close camera view"]').trigger("click");
      expect(stop).toHaveBeenCalledOnce();
    } finally {
      wrapper.unmount();
    }
  });

  it("does not poll offscreen snapshots", async () => {
    vi.useFakeTimers();
    const wrapper = mount(RoomCamera, { props: { camera, viewportPreview: true } });
    try {
      await nextTick();
      const observer = TestIntersectionObserver.instances[0]!;
      const original = wrapper.get("img").attributes("src");
      await vi.advanceTimersByTimeAsync(16_000);
      expect(wrapper.get("img").attributes("src")).toBe(original);
      observer.intersect(true);
      await nextTick();
      await vi.advanceTimersByTimeAsync(8000);
      const refreshed = wrapper.get("img").attributes("src");
      expect(refreshed).not.toBe(original);
      observer.intersect(false);
      await nextTick();
      await vi.advanceTimersByTimeAsync(16_000);
      expect(wrapper.get("img").attributes("src")).toBe(refreshed);
    } finally {
      wrapper.unmount();
    }
  });

  it("falls back to previews when IntersectionObserver is unavailable", async () => {
    vi.unstubAllGlobals();
    const start = vi.spyOn(webRtc, "startHaWebRtcStream").mockReturnValue({ stop: vi.fn() });
    const wrapper = mount(RoomCamera, {
      props: { camera, livePreview: true, viewportPreview: true },
    });
    try {
      await nextTick();
      expect(start).toHaveBeenCalledOnce();
    } finally {
      wrapper.unmount();
    }
  });
});
