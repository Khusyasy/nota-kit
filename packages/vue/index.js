// Vue 3 adapter for nota-kit.
//   <NotaCapture base="/nota-kit/" @result="save" />
//   const {videoRef, state, shoot, retake, readFile} = useNotaCapture()
import {defineComponent, h, onBeforeUnmount, onMounted, shallowRef} from "vue";
import {createNotaReader, createCapture} from "nota-kit";
import "nota-kit/element";

/** Ready-made capture UI. Props: base, lang, sample, upload, unstyled, minReceiptScore. Emits: result, state, error. */
export const NotaCapture = defineComponent({
  name: "NotaCapture",
  props: {
    base: String,
    lang: String,
    sample: String,
    upload: {type: Boolean, default: true},
    unstyled: Boolean,
    minReceiptScore: Number,
  },
  emits: ["result", "state", "error"],
  setup(props, {emit}) {
    return () => h("nota-capture", {
      base: props.base,
      lang: props.lang,
      sample: props.sample,
      upload: props.upload ? undefined : "false",
      unstyled: props.unstyled ? "" : undefined,
      "min-receipt-score": props.minReceiptScore,
      "onNota-result": e => emit("result", e.detail),
      "onNota-state": e => emit("state", e.detail),
      "onNota-error": e => emit("error", e.detail),
    });
  },
});

/**
 * Headless capture. Bind `videoRef` to your <video ref="videoRef">, render from `state`,
 * and call shoot / retake / readFile. Message texts: MESSAGES from "nota-kit".
 */
export function useNotaCapture({base = "/nota-kit/", config} = {}) {
  const videoRef = shallowRef(null), state = shallowRef({status: "idle"});
  const clean = base.replace(/\/$/, "");
  const reader = typeof window === "undefined" ? null : createNotaReader({modelsDir: clean, wasmPaths: `${clean}/ort/`});
  let capture, off;
  onMounted(() => {
    capture = createCapture({video: videoRef.value, reader, config});
    off = capture.subscribe(s => { state.value = s; });
    capture.start();
  });
  onBeforeUnmount(() => {
    off?.();
    capture?.stop();
    Promise.resolve(reader).then(r => r?.dispose?.()).catch(() => {});
  });
  return {
    videoRef, state, reader,
    shoot: () => capture?.shoot(),
    retake: () => capture?.retake(),
    readFile: file => capture?.readFile(file),
  };
}
