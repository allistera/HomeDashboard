import { defineStore } from "pinia";

export type HaStatus = "disconnected" | "connecting" | "connected" | "error";

interface HaState {
  status: HaStatus;
  message: string;
  entityCount: number;
  areaAssignmentsUnavailable: boolean;
}

export const useHaStore = defineStore("ha", {
  state: (): HaState => ({
    status: "disconnected",
    message: "",
    entityCount: 0,
    areaAssignmentsUnavailable: false,
  }),
  actions: {
    connecting(message = "") {
      this.status = "connecting";
      this.message = message;
    },
    connected(entityCount: number) {
      this.status = "connected";
      this.message = "";
      this.entityCount = entityCount;
    },
    failed(message: string) {
      this.status = "error";
      this.message = message;
    },
    actionSucceeded() {
      this.message = "";
    },
    actionFailed(action: string) {
      this.message = `Home Assistant could not call ${action}.`;
    },
    setAreaAssignmentsAvailable(available: boolean) {
      this.areaAssignmentsUnavailable = !available;
    },
  },
});
