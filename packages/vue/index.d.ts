import type {DefineComponent, ShallowRef} from "vue";

export interface NotaCaptureState {
  status: "idle" | "starting" | "searching" | "adjust" | "hold" | "reading" | "done" | "error";
  hint?: string;
  quality?: Record<string, number>;
  download?: {loaded: number; total: number};
  offline?: {ready: boolean; bytes: number};
  result?: Record<string, unknown>;
  error?: string;
}
/** Props: base, lang ("id" | "en"), sample, upload, unstyled, minReceiptScore (0-1, default 0.5). Emits: result (fields + card Blob), state, error. */
export const NotaCapture: DefineComponent<{
  base?: string;
  lang?: "id" | "en";
  sample?: string;
  upload?: boolean;
  unstyled?: boolean;
  minReceiptScore?: number;
}>;
export function useNotaCapture(options?: {base?: string; config?: Record<string, unknown>}): {
  videoRef: ShallowRef<HTMLVideoElement | null>;
  state: ShallowRef<NotaCaptureState>;
  reader: unknown;
  shoot(): Promise<Record<string, unknown> | null>;
  retake(): void;
  readFile(file: Blob): Promise<Record<string, unknown> | null>;
};
