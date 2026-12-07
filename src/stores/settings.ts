import { ERR_INVALID_AUTH, type Connection } from "home-assistant-js-websocket";
import { openHaConnection } from "@/services/haTransport";
import { defineStore } from "pinia";

export const HA_URL_KEY = "dedridge.ha.url";
export const HA_TOKEN_KEY = "dedridge.ha.token";

export type ValidationState = "idle" | "checking" | "valid" | "error";

interface SettingsState {
  validationAttempt: number;
  url: string;
  token: string;
  validation: ValidationState;
  message: string;
}

export function normalizeUrl(input: string): string {
  const trimmed = input.trim().replace(/\/+$/, "");
  if (trimmed === "") return "";
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return "";
    return url.origin;
  } catch {
    return "";
  }
}

export const useSettingsStore = defineStore("settings", {
  state: (): SettingsState => ({
    validationAttempt: 0,
    url: localStorage.getItem(HA_URL_KEY) ?? "",
    token: localStorage.getItem(HA_TOKEN_KEY) ?? "",
    validation: "idle",
    message: "",
  }),
  getters: {
    configured(state): boolean {
      return state.url !== "" && state.token !== "";
    },
  },
  actions: {
    // `adopt` receives the validated connection so the caller can keep using it;
    // without it the connection is closed once validation finishes.
    async validateAndSave(
      url: string,
      token: string,
      adopt?: (connection: Connection) => void,
    ): Promise<boolean> {
      const attempt = ++this.validationAttempt;
      const normalized = normalizeUrl(url);
      const trimmedToken = token.trim();
      if (normalized === "" || trimmedToken === "") {
        this.validation = "error";
        this.message = "Enter a valid Home Assistant base URL and an access token.";
        return false;
      }

      this.validation = "checking";
      this.message = "Checking connection…";
      let connection: Connection;
      try {
        connection = await openHaConnection(normalized, trimmedToken);
      } catch (error) {
        if (attempt !== this.validationAttempt) return false;
        this.validation = "error";
        this.message =
          error === ERR_INVALID_AUTH
            ? "Home Assistant rejected the token. Check it and try again."
            : "Could not reach Home Assistant. Check the URL and that this browser can open it.";
        return false;
      }

      if (attempt !== this.validationAttempt) {
        connection.close();
        return false;
      }
      if (adopt) adopt(connection);
      else connection.close();
      this.url = normalized;
      this.token = trimmedToken;
      localStorage.setItem(HA_URL_KEY, this.url);
      localStorage.setItem(HA_TOKEN_KEY, this.token);
      this.validation = "valid";
      this.message = "Connected. Settings saved to this browser.";
      return true;
    },
    clear() {
      this.validationAttempt++;
      localStorage.removeItem(HA_URL_KEY);
      localStorage.removeItem(HA_TOKEN_KEY);
      this.url = "";
      this.token = "";
      this.validation = "idle";
      this.message = "";
    },
  },
});
