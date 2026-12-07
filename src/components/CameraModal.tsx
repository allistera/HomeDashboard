import {
  computed,
  defineComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
  type PropType,
} from "vue";

import { useCameraVideo } from "@/composables/useCameraVideo";
import { useDocumentVisible } from "@/composables/useDocumentVisible";
import { startHaWebRtcStream, type WebRtcSession, type WebRtcStarter } from "@/services/haWebRtc";
import type { Camera } from "@/stores/security";

type StreamMode = "webrtc" | "mjpeg";
// Fall back when an owned WebRTC session has not produced a playing frame in time.
const webRtcStartupTimeoutMs = 30_000;

export default defineComponent({
  name: "CameraModal",
  props: {
    // SAFETY: Vue's runtime Object constructor is narrowed to the Camera prop shape by PropType.
    camera: { type: Object as PropType<Camera>, required: true },
    // A camera integration may supply WebRTC; otherwise use its stream URL.
    // SAFETY: Vue's runtime Function constructor is narrowed to the starter signature by PropType.
    startStream: { type: Function as PropType<WebRtcStarter>, default: startHaWebRtcStream },
    // SAFETY: When supplied, RoomCamera owns the MediaStream. Null means it is connecting.
    previewStream: { type: Object as PropType<MediaStream | null>, default: undefined },
    previewHlsUrl: { type: String, default: "" },
  },
  emits: ["close", "playing", "waiting", "videoError"],
  setup(props, { emit }) {
    const pageVisible = useDocumentVisible();
    const dialog = ref<HTMLElement | null>(null);
    const video = ref<HTMLVideoElement | null>(null);
    const mode = ref<StreamMode>("mjpeg");
    const webRtcStream = shallowRef<MediaStream | null>(null);
    const ownsStream = computed(() => props.previewStream === undefined);
    const currentStream = computed(() =>
      ownsStream.value ? webRtcStream.value : (props.previewStream ?? null),
    );
    const videoPlaying = ref(false);
    const streamFailed = ref(false);
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousBodyOverflow = document.body.style.overflow;

    let session: WebRtcSession | null = null;
    let generation = 0;
    let startupTimer: ReturnType<typeof setTimeout> | undefined;

    const clearStartupTimer = () => {
      clearTimeout(startupTimer);
      startupTimer = undefined;
    };

    const stopWebRtc = () => {
      generation++;
      clearStartupTimer();
      session?.stop();
      session = null;
    };

    const startWebRtc = () => {
      stopWebRtc();
      webRtcStream.value = null;
      const entityId = props.camera.entityId;
      if (!entityId) {
        mode.value = "mjpeg";
        return;
      }
      const current = ++generation;
      let failed = false;
      const started = props.startStream(entityId, {
        onStream: (stream) => {
          if (current === generation) webRtcStream.value = stream;
        },
        onError: () => {
          if (current !== generation) return;
          failed = true;
          stopWebRtc();
          mode.value = "mjpeg";
        },
      });
      if (!started || failed) {
        started?.stop();
        mode.value = "mjpeg";
        return;
      }
      session = started;
      mode.value = "webrtc";
      startupTimer = setTimeout(() => {
        if (current !== generation) return;
        stopWebRtc();
        webRtcStream.value = null;
        mode.value = "mjpeg";
      }, webRtcStartupTimeoutMs);
    };

    const close = () => emit("close");

    const onDialogKeydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        return;
      }
      if (event.key !== "Tab") return;

      const element = dialog.value;
      if (!element) return;
      const focusables = [
        ...element.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((candidate) => !candidate.hasAttribute("disabled"));
      if (focusables.length === 0) return;

      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      const current = document.activeElement;
      if (!(current instanceof HTMLElement) || !element.contains(current)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && (current === first || current === element)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };

    watch(
      [pageVisible, ownsStream, () => props.camera.entityId],
      ([visible, owns]) => {
        if (visible && owns) {
          startWebRtc();
        } else {
          stopWebRtc();
          webRtcStream.value = null;
        }
      },
      { immediate: true },
    );

    watch(
      () => props.camera.snapshotUrl,
      () => {
        streamFailed.value = false;
      },
    );

    watch([video, currentStream, () => props.previewHlsUrl], () => {
      videoPlaying.value = false;
    });
    useCameraVideo(
      video,
      () => currentStream.value,
      () => props.previewHlsUrl,
      () => {
        videoPlaying.value = false;
        emit("videoError");
      },
    );

    onMounted(() => {
      document.body.style.overflow = "hidden";
      void nextTick(() => dialog.value?.focus());
    });

    onBeforeUnmount(() => {
      stopWebRtc();
      document.body.style.overflow = previousBodyOverflow;
      previouslyFocused?.focus();
    });

    return () => {
      const showWebRtc = pageVisible.value && (!ownsStream.value || mode.value === "webrtc");
      const showMjpeg =
        !showWebRtc &&
        mode.value === "mjpeg" &&
        !!props.camera.streamUrl &&
        !streamFailed.value &&
        pageVisible.value;
      const live = showWebRtc ? videoPlaying.value : showMjpeg;
      const showSnapshot =
        !showWebRtc && !showMjpeg && !!props.camera.snapshotUrl && !streamFailed.value;
      const status =
        showWebRtc && !live
          ? "Connecting…"
          : live
            ? "Live"
            : showSnapshot
              ? "Snapshot"
              : "Unavailable";

      return (
        <div
          class="camera-modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="camera-modal-title"
          tabindex={-1}
          ref={dialog}
          onClick={(event) => {
            if (event.target === event.currentTarget) close();
          }}
          onKeydown={onDialogKeydown}
        >
          <div class="camera-modal__panel">
            <div class="camera-modal__head">
              <div>
                <div class="label">Camera · {status}</div>
                <h2 id="camera-modal-title" class="camera-modal__title">
                  {props.camera.name}
                </h2>
              </div>
              <button
                type="button"
                class="camera-modal__close"
                aria-label="Close camera view"
                onClick={close}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M5 5l14 14M19 5 5 19" />
                </svg>
              </button>
            </div>
            <div class="camera-modal__viewport">
              {showWebRtc ? (
                <video
                  class="camera-modal__stream"
                  ref={video}
                  autoplay
                  muted
                  playsinline
                  poster={ownsStream.value ? props.camera.snapshotUrl : undefined}
                  aria-label={`${props.camera.name} live camera enlarged`}
                  onPlaying={() => {
                    clearStartupTimer();
                    videoPlaying.value = true;
                    emit("playing");
                  }}
                  onWaiting={() => {
                    videoPlaying.value = false;
                    emit("waiting");
                  }}
                />
              ) : showMjpeg ? (
                <img
                  class="camera-modal__stream"
                  src={props.camera.streamUrl}
                  alt={`${props.camera.name} live camera enlarged`}
                  decoding="async"
                  referrerpolicy="no-referrer"
                  onError={() => {
                    streamFailed.value = true;
                  }}
                />
              ) : showSnapshot ? (
                <img
                  class="camera-modal__stream"
                  src={props.camera.snapshotUrl}
                  alt={`${props.camera.name} snapshot enlarged`}
                  referrerpolicy="no-referrer"
                  onError={() => {
                    streamFailed.value = true;
                  }}
                />
              ) : (
                <div class="camera-modal__empty">
                  <span class="label">
                    {props.camera.note ?? "Live stream unavailable for this camera"}
                  </span>
                </div>
              )}
              {props.camera.live && live && (
                <span class="camera__tag camera__tag--live camera-modal__live">LIVE</span>
              )}
            </div>
          </div>
        </div>
      );
    };
  },
});
