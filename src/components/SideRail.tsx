import { defineComponent } from "vue";
import { RouterLink } from "vue-router";

import { useHaStore } from "@/stores/ha";

const links = [
  { label: "HOME", to: "/" },
  { label: "ROOMS", to: "/rooms" },
  { label: "FLOORS", to: "/floors" },
  { label: "SECURITY", to: "/security" },
  { label: "AUTOMATIONS", to: "/automations" },
];

export default defineComponent({
  name: "SideRail",
  setup() {
    const ha = useHaStore();
    return () => (
      <nav class="rail" aria-label="Main">
        <div
          class={["rail__dot", { "rail__dot--connected": ha.status === "connected" }]}
          role="status"
          aria-label={`Home Assistant: ${ha.status}`}
          title={`Home Assistant: ${ha.status}`}
        />
        <div class="rail__links">
          {links.map((link) => (
            <RouterLink
              key={link.to}
              to={link.to}
              class="rail__link"
              exactActiveClass="rail__link--active"
            >
              {link.label}
            </RouterLink>
          ))}
        </div>
        <RouterLink
          to="/settings"
          class="rail__settings"
          exactActiveClass="rail__settings--active"
          aria-label="Settings"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3.2" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.09a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.09a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z" />
          </svg>
        </RouterLink>
      </nav>
    );
  },
});
