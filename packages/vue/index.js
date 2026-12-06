// Vue 3 adapter for receipt-kit.
//   <ReceiptCapture base="/receipt-kit/" @result="save" />
//   const {videoRef, state, shoot, retake, readFile} = useReceiptCapture()
import {defineComponent, h, onBeforeUnmount, onMounted, shallowRef} from "vue";
import {createReceiptReader, createCapture} from "receipt-kit";
import "receipt-kit/element";

/** Ready-made capture UI. Props: base, lang, sample, upload, unstyled, minReceiptScore. Emits: result, state, error. */
export const ReceiptCapture = defineComponent({
  name: "ReceiptCapture",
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
    return () => h("receipt-capture", {
      base: props.base,
      lang: props.lang,
      sample: props.sample,
      upload: props.upload ? undefined : "false",
      unstyled: props.unstyled ? "" : undefined,
      "min-receipt-score": props.minReceiptScore,
      "onReceipt-result": e => emit("result", e.detail),
      "onReceipt-state": e => emit("state", e.detail),
      "onReceipt-error": e => emit("error", e.detail),
    });
  },
});

/**
 * Headless capture. Bind `videoRef` to your <video ref="videoRef">, render from `state`,
 * and call shoot / retake / readFile. Message texts: MESSAGES from "receipt-kit".
 */
export function useReceiptCapture({base = "/receipt-kit/", config} = {}) {
  const videoRef = shallowRef(null), state = shallowRef({status: "idle"});
  const clean = base.replace(/\/$/, "");
  const reader = typeof window === "undefined" ? null : createReceiptReader({modelsDir: clean, wasmPaths: `${clean}/ort/`});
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
