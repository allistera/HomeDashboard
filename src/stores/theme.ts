import { defineStore } from "pinia";

export type ThemeMode = "light" | "dark" | "system";

interface ThemeState {
  mode: ThemeMode;
  systemDark: boolean;
}

const MODES: ThemeMode[] = ["light", "dark", "system"];
export const THEME_KEY = "dedridge.theme";

function savedMode(): ThemeMode {
  const saved = localStorage.getItem(THEME_KEY);
  return MODES.find((mode) => mode === saved) ?? "light";
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

export const useThemeStore = defineStore("theme", {
  state: (): ThemeState => ({
    mode: savedMode(),
    systemDark: systemPrefersDark(),
  }),
  getters: {
    dark(state): boolean {
      return state.mode === "system" ? state.systemDark : state.mode === "dark";
    },
  },
  actions: {
    setMode(mode: ThemeMode) {
      this.mode = mode;
      localStorage.setItem(THEME_KEY, mode);
    },
    cycle() {
      this.setMode(MODES[(MODES.indexOf(this.mode) + 1) % MODES.length]);
    },
    // Keeps "system" mode in sync with OS-level theme changes made while the app is open.
    watchSystem() {
      const media = window.matchMedia?.("(prefers-color-scheme: dark)");
      if (!media) return;
      this.systemDark = media.matches;
      const sync = (event: MediaQueryListEvent) => {
        this.systemDark = event.matches;
      };
      media.addEventListener("change", sync);
      return () => media.removeEventListener("change", sync);
    },
  },
});
