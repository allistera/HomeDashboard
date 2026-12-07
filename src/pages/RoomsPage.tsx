import ToggleSwitch from "@/components/ToggleSwitch";
import { computed, defineComponent } from "vue";

import EventFeed from "@/components/EventFeed";
import RoomDeviceDetails from "@/components/RoomDeviceDetails";
import RoomCamera from "@/components/RoomCamera";
import RoomLighting from "@/components/RoomLighting";
import TopBar from "@/components/TopBar";
import { roomEntityIds } from "@/config/homeAssistant";
import { temperatureText } from "@/utils/temperature";
import { useActivityStore } from "@/stores/activity";
import { useRoomsStore, type Room, type Scene } from "@/stores/rooms";
import "./RoomsPage.css";

export default defineComponent({
  name: "RoomsPage",
  setup() {
    const rooms = useRoomsStore();
    const activity = useActivityStore();
    const roomEvents = computed(() => {
      if (!rooms.hasLiveData) return rooms.selectedRoom.events;
      const ids = new Set([
        ...roomEntityIds(rooms.selectedRoomId),
        ...(rooms.selectedRoom.activityEntityIds ?? []),
      ]);
      return activity.events.filter((event) => ids.has(event.sourceId));
    });

    const listMeta = (room: Room) => {
      const on = rooms.lightsOn(room);
      const lights = on === 0 ? "OFF" : `${on} ON`;
      return [lights, temperatureText(room.temp), room.meta].filter(Boolean).join(" · ");
    };

    const detailSummary = computed(() => {
      const room = rooms.selectedRoom;
      const on = rooms.lightsOn(room);
      const lights = on === 0 ? "No lights on" : `${on === 1 ? "One light" : `${on} lights`} on`;
      return `${lights}, temperature ${temperatureText(room.temp)}.`;
    });

    const scenes: { id: Scene; name: string }[] = [
      { id: "relax", name: "Relax" },
      { id: "bright", name: "Bright" },
      { id: "all-off", name: "All off" },
    ];

    return () => {
      const room = rooms.selectedRoom;
      const hasDimmableLights = room.lights.some((light) => light.dimmable !== false);
      return (
        <main class="main">
          <TopBar
            left={[`OUTSIDE ${temperatureText(rooms.outsideTemp, 0)}`]}
            showPeople
            status={rooms.washingLabel}
            statusTone={rooms.washingTone}
          />

          <div class="cols" style={{ "--columns": "296px 1fr" }}>
            <div class="col">
              <div class="section-head" style={{ padding: "16px 28px 12px" }}>
                <span class="label">{rooms.rooms.length} Rooms</span>
              </div>
              <div class="room-picker">
                {rooms.rooms.map((r) => {
                  const active = r.id === rooms.selectedRoomId;
                  const dim = rooms.lightsOn(r) === 0;
                  return (
                    <button
                      type="button"
                      key={r.id}
                      aria-pressed={active}
                      class={[
                        "room-picker__room",
                        {
                          "room-picker__room--active": active,
                          "room-picker__room--dim": dim && !active,
                        },
                      ]}
                      onClick={() => rooms.selectRoom(r.id)}
                    >
                      <div class="room-picker__name">{r.name}</div>
                      <div class="row__meta room-picker__meta">{listMeta(r)}</div>
                    </button>
                  );
                })}
              </div>
              <div class="col-foot" style={{ padding: "22px 28px", alignItems: "center" }}>
                <span class="label">All lights</span>
                {(!rooms.hasLiveData || rooms.rooms.some((room) => room.lights.length > 0)) && (
                  <ToggleSwitch
                    modelValue={rooms.anyLightOn}
                    label="All lights"
                    onUpdate:modelValue={(value: boolean) => rooms.setAllLights(value)}
                  />
                )}
              </div>
            </div>

            <div class="col">
              <div class="hero" style={{ padding: "36px 40px 28px" }}>
                <div>
                  <div class="label">{room.floor}</div>
                  <h1 class="hero__title">{room.name}</h1>
                  <p class="hero__sub" style={{ fontSize: "16px" }}>
                    {detailSummary.value}
                  </p>
                </div>
                <div class="hero__actions">
                  {room.lights.length > 0 &&
                    scenes
                      .filter((scene) => hasDimmableLights || scene.id === "all-off")
                      .map((scene) => (
                        <button
                          type="button"
                          key={scene.id}
                          class={["btn", "btn--small", { "btn--primary": scene.id === "relax" }]}
                          onClick={() => rooms.applyScene(room.id, scene.id)}
                        >
                          {scene.name}
                        </button>
                      ))}
                </div>
              </div>

              <div class="cols" style={{ "--columns": "1.15fr 0.85fr" }}>
                <div class="col">
                  <section aria-label="Room devices">
                    <div class="section-head">
                      <span class="label">Devices</span>
                    </div>
                    <div class="rows">
                      {(room.devices ?? []).map((device) => (
                        <RoomDeviceDetails key={`${room.id}-${device.id}`} device={device} />
                      ))}
                      {!room.devices?.length && (
                        <p class="row__meta">
                          {!rooms.hasLiveData
                            ? "Connect Home Assistant to see room devices."
                            : "No devices available for this room."}
                        </p>
                      )}
                    </div>
                  </section>
                  <RoomLighting room={room} />

                  <div class="col-foot" style={{ padding: "20px 40px", gap: "34px" }}>
                    <div>
                      <div class="label">Room temp</div>
                      <div class="big-number">{temperatureText(room.temp)}</div>
                    </div>
                    <div>
                      <div class="label">Target</div>
                      <div class="big-number big-number--accent">
                        {temperatureText(room.target)}
                      </div>
                    </div>
                    <div class="room-target">
                      <button
                        type="button"
                        class="btn room-target__step"
                        aria-label="Lower target temperature"
                        disabled={room.target === null}
                        onClick={() => rooms.adjustTarget(room.id, -0.5)}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        class="btn room-target__step"
                        aria-label="Raise target temperature"
                        disabled={room.target === null}
                        onClick={() => rooms.adjustTarget(room.id, 0.5)}
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <div class="col">
                  {room.camera && (
                    <div style={{ padding: "16px 36px 0" }}>
                      <RoomCamera camera={room.camera} />
                    </div>
                  )}
                  {room.media && (
                    <>
                      <div class="room-media">
                        <div class="section-head room-media__head">
                          <span class="label">Media</span>
                        </div>
                        <div class="room-media__body">
                          <div>
                            <div class="room-media__title">{room.media.title}</div>
                            <div class="label room-media__output">{room.media.output}</div>
                          </div>
                          <div class="media-controls">
                            <button
                              type="button"
                              class="media-controls__btn"
                              aria-label="Previous track"
                              onClick={() => rooms.controlMedia(room.id, "previous")}
                            >
                              ◀
                            </button>
                            <button
                              type="button"
                              class="media-controls__btn media-controls__btn--primary"
                              aria-label={room.media.playing ? "Pause" : "Play"}
                              onClick={() => rooms.controlMedia(room.id, "toggle")}
                            >
                              {room.media.playing ? "❚❚" : "▶"}
                            </button>
                            <button
                              type="button"
                              class="media-controls__btn"
                              aria-label="Next track"
                              onClick={() => rooms.controlMedia(room.id, "next")}
                            >
                              ▶
                            </button>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  <div class="section-head" style={{ padding: "18px 36px 8px" }}>
                    <span class="label">
                      {rooms.hasLiveData ? "In this room · Live" : "In this room today"}
                    </span>
                  </div>
                  <div class="room-events">
                    <EventFeed events={roomEvents.value} emptyMessage="Nothing yet today." />
                  </div>

                  <div class="col-foot" style={{ padding: "18px 36px", alignItems: "center" }}>
                    <span class="label">
                      {room.deviceCount} devices · {room.offlineCount} offline
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      );
    };
  },
});
