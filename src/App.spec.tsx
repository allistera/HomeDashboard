import { flushPromises, mount } from "@vue/test-utils";
import { createPinia } from "pinia";
import { describe, expect, it } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";

import App from "@/App";
import { router as appRouter } from "@/router";

function mountApp() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: appRouter.getRoutes(),
  });
  const wrapper = mount(App, {
    global: { plugins: [createPinia(), router] },
  });
  return { wrapper, router };
}

describe("App", () => {
  it("renders the home page with the five nav links", async () => {
    const { wrapper, router } = mountApp();
    await router.isReady();
    const links = wrapper.findAll(".rail__link").map((link) => link.text());
    expect(links).toEqual(["HOME", "ROOMS", "FLOORS", "SECURITY", "AUTOMATIONS"]);
    const warning = wrapper.get('[role="alert"]');
    expect(warning.text()).toContain("Home Assistant is not connected.");
    expect(wrapper.get(".topbar").element.nextElementSibling).toBe(warning.element);
    expect(wrapper.get("h1").text()).toBe("Home Assistant is not connected.");
  });

  it("links the Home Assistant warning directly to the Home Assistant URL setting", async () => {
    const { wrapper, router } = mountApp();
    try {
      await router.isReady();
      const link = wrapper.get(".connection-warning a");
      expect(link.text()).toBe("Add your Home Assistant address and access token in Settings");
      expect(link.attributes("href")).toBe("/settings#ha-url");
      await router.push(link.attributes("href")!);
      await flushPromises();
      expect(router.currentRoute.value.path).toBe("/settings");
      expect(router.currentRoute.value.hash).toBe("#ha-url");
      expect(wrapper.get("#ha-url").element.tagName).toBe("INPUT");
    } finally {
      wrapper.unmount();
    }
  });

  it("navigates between the four pages", async () => {
    const { wrapper, router } = mountApp();
    await router.isReady();

    await router.push("/rooms");
    expect(wrapper.text()).toContain("Living room");

    await router.push("/floors");
    expect(wrapper.text()).toContain("Ground floor");

    await router.push("/security");
    expect(wrapper.text()).toContain("Secure since 7:02 PM");

    await router.push("/automations");
    expect(wrapper.get("h1").text()).toBe("Automations");
  });

  it("opens the chosen homepage room without navigating when its light toggle is clicked", async () => {
    const { wrapper, router } = mountApp();
    try {
      await router.isReady();
      await wrapper.get('[aria-label="Hallway lights"]').trigger("click");
      expect(router.currentRoute.value.path).toBe("/");
      await wrapper.get('[aria-label="View Hallway"]').trigger("click");
      await flushPromises();
      expect(router.currentRoute.value.path).toBe("/rooms");
      expect(wrapper.get("h1").text()).toBe("Hallway");
      await router.push("/");
      await wrapper.get('[aria-label="View Kitchen"]').trigger("click");
      await flushPromises();
      expect(wrapper.get("h1").text()).toBe("Kitchen");
    } finally {
      wrapper.unmount();
    }
  });

  it("lists who is home in the people popover", async () => {
    const { wrapper, router } = mountApp();
    await router.isReady();

    expect(wrapper.get(".topbar__people").text()).toContain("4 PEOPLE HOME");
    const popover = wrapper.get(".topbar__popover");
    expect(popover.text()).toContain("Allister");
    expect(popover.text()).toContain("Tonnii");
    expect(popover.text()).toContain("Elsie");
    expect(popover.text()).toContain("Jaicob");
    expect(popover.text()).not.toContain("Cleaner");
  });

  it("shows the new rooms and not the studio", async () => {
    const { wrapper, router } = mountApp();
    await router.isReady();

    await router.push("/rooms");
    expect(wrapper.text()).toContain("Jaicobs Room");
    expect(wrapper.text()).toContain("Elsies Room");
    expect(wrapper.text()).not.toContain("Studio");
  });

  it("switches floors in the god view", async () => {
    const { wrapper, router } = mountApp();
    await router.isReady();

    await router.push("/floors");
    expect(wrapper.text()).toContain("Kitchen");
    expect(wrapper.text()).not.toContain("Elsies Room");

    const firstFloorButton = wrapper
      .findAll("button")
      .find((button) => button.text() === "First floor")!;
    await firstFloorButton.trigger("click");
    expect(wrapper.text()).toContain("Elsies Room");
    expect(wrapper.text()).toContain("Jaicobs Room");
    expect(wrapper.text()).not.toContain("Kitchen");
  });

  it("redirects the old energy route to floors", async () => {
    const { wrapper, router } = mountApp();
    await router.isReady();

    await router.push("/energy");
    expect(router.currentRoute.value.path).toBe("/floors");
    expect(wrapper.text()).toContain("Floor plan");
  });

  it("toggles dark mode on the document root", async () => {
    const { wrapper, router } = mountApp();
    await router.isReady();
    await wrapper.get(".topbar__theme").trigger("click");
    expect(document.documentElement.dataset.theme).toBe("dark");
    await wrapper.get(".topbar__theme").trigger("click");
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });
});
