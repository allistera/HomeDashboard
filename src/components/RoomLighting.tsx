import { defineComponent, onScopeDispose, ref, watch, type PropType } from "vue";
import { haCallService } from "@/services/haTransport";
import LightColourPicker from "@/components/LightColourPicker";
import ToggleSwitch from "@/components/ToggleSwitch";
import type { LightColourSetting, Room } from "@/models/rooms";
import { useRoomsStore } from "@/stores/rooms";
import "./RoomLighting.css";
export default defineComponent({
  name: "RoomLighting",
  props: {
    // SAFETY: Vue PropType narrows the runtime Object validator to a room.
    room: { type: Object as PropType<Room>, required: true },
  },
  setup(props) {
    const rooms = useRoomsStore();
    const expandedLightId = ref<string | null>(null);
    const draftLevels = ref(new Map<string, number>());
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const intervalMs = 125;
    const sendPending = (lightId: string) => {
      const level = draftLevels.value.get(lightId);
      if (level === undefined) return;
      draftLevels.value.delete(lightId);
      rooms.setLightLevel(props.room.id, lightId, level);
    };
    const cancel = (lightId: string) => {
      clearTimeout(timers.get(lightId));
      timers.delete(lightId);
      draftLevels.value.delete(lightId);
    };
    const cancelAll = () => {
      for (const id of timers.keys()) cancel(id);
      draftLevels.value.clear();
    };
    const schedule = (lightId: string) => {
      timers.set(
        lightId,
        setTimeout(() => {
          if (draftLevels.value.has(lightId)) {
            sendPending(lightId);
            schedule(lightId);
          } else timers.delete(lightId);
        }, intervalMs),
      );
    };
    const inputLevel = (lightId: string, level: number) => {
      draftLevels.value.set(lightId, level);
      if (!timers.has(lightId)) {
        sendPending(lightId);
        schedule(lightId);
      }
    };
    const finishLevel = (lightId: string) => {
      sendPending(lightId);
      cancel(lightId);
    };
    onScopeDispose(cancelAll);
    let opener: HTMLButtonElement | null = null;
    const closePicker = () => {
      expandedLightId.value = null;
      opener?.focus();
      opener = null;
    };
    watch(
      () => props.room.id,
      () => {
        cancelAll();
        expandedLightId.value = null;
        opener = null;
      },
      { flush: "sync" },
    );

    return () => {
      const room = props.room;
      return (
        <>
          <div class="section-head">
            <span class="label">Lights</span>
          </div>
          <div class="rows room-lights">
            {room.lights.map((light) => {
              const level = draftLevels.value.get(light.id) ?? light.level;
              const pickerId = `light-colour-${room.id}-${light.id}`;
              const open = expandedLightId.value === light.id;
              const swatch = light.colour?.swatch;
              const entityId = light.entityId;
              const scenes = entityId
                ? rooms.lightScenes.filter((scene) => scene.members.includes(entityId))
                : [];
              const hasScenes = scenes.length > 0 || Boolean(light.effects?.length);
              const togglePicker = (event: MouseEvent) => {
                if (open) closePicker();
                else {
                  if (event.currentTarget instanceof HTMLButtonElement)
                    opener = event.currentTarget;
                  expandedLightId.value = light.id;
                }
              };
              return (
                <div class="room-light-group" key={light.id}>
                  <div class={["row", "room-light", { "row--dim": level === 0 }]}>
                    <span class="row__name" style={{ fontSize: "19px" }}>
                      {hasScenes || light.colour ? (
                        <button
                          class="room-light__name-button"
                          type="button"
                          aria-expanded={open}
                          onClick={togglePicker}
                        >
                          {light.name}
                        </button>
                      ) : (
                        light.name
                      )}
                    </span>
                    {light.colour && (
                      <button
                        type="button"
                        class={["room-light__swatch", { "room-light__swatch--unknown": !swatch }]}
                        style={{ backgroundColor: swatch }}
                        title={
                          swatch
                            ? `${level > 0 ? "Current colour" : "Last reported colour"} ${swatch}`
                            : "Colour not reported"
                        }
                        aria-label={`Change ${light.name} colour`}
                        aria-expanded={open}
                        aria-controls={open ? pickerId : undefined}
                        onClick={togglePicker}
                      />
                    )}
                    {light.dimmable !== false && (
                      <input
                        class="brightness-slider"
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={level}
                        aria-label={`${light.name} brightness`}
                        aria-valuetext={level > 0 ? `${level}%` : "Off"}
                        onInput={(event) => {
                          if (!(event.target instanceof HTMLInputElement)) return;
                          inputLevel(light.id, Number(event.target.value));
                        }}
                        onChange={() => finishLevel(light.id)}
                        onPointerup={() => finishLevel(light.id)}
                        onBlur={() => finishLevel(light.id)}
                      />
                    )}
                    <span class="row__meta room-light__status">
                      {level === 0 ? "OFF" : light.dimmable === false ? "ON" : `${level}%`}
                    </span>
                    <ToggleSwitch
                      modelValue={level > 0}
                      label={`${light.name} power`}
                      onUpdate:modelValue={(value: boolean) => {
                        cancel(light.id);
                        rooms.setLightPower(room.id, light.id, value);
                      }}
                    />
                  </div>
                  {open && light.colour && (
                    <LightColourPicker
                      id={pickerId}
                      lightName={light.name}
                      colour={light.colour}
                      onChange={(setting: LightColourSetting) =>
                        void rooms.setLightColour(room.id, setting, light.id)
                      }
                      onApplyRoom={(setting: LightColourSetting) =>
                        void rooms.setLightColour(room.id, setting)
                      }
                      onClose={closePicker}
                    />
                  )}
                  {open && hasScenes && (
                    <section
                      class="colour-picker"
                      aria-label={`${light.name} scenes`}
                      onKeydown={(event) => {
                        if (event.key === "Escape") closePicker();
                      }}
                    >
                      <span class="label">Scenes</span>
                      <div class="colour-picker__presets">
                        {scenes.map((scene) => (
                          <button
                            type="button"
                            class="btn"
                            key={scene.id}
                            onClick={() => void haCallService(scene.id, "turn_on")}
                          >
                            {scene.name}
                          </button>
                        ))}
                        {light.effects?.map((effect) => (
                          <button
                            type="button"
                            class="btn"
                            key={`effect-${effect}`}
                            onClick={() =>
                              entityId && void haCallService(entityId, "turn_on", { effect })
                            }
                          >
                            {effect}
                          </button>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              );
            })}
          </div>
        </>
      );
    };
  },
});
