import type {RefObject, CSSProperties, ReactElement} from "react";

export interface NotaCaptureState {
  status: "idle" | "starting" | "searching" | "adjust" | "hold" | "reading" | "done" | "error";
  hint?: string;
  quality?: Record<string, number>;
  download?: {loaded: number; total: number};
  offline?: {ready: boolean; bytes: number};
  result?: Record<string, unknown>;
  error?: string;
}
export interface NotaCaptureProps {
  base?: string;
  lang?: "id" | "en";
  sample?: string;
  upload?: boolean;
  unstyled?: boolean;
  /** 0-1, reads with a lower info.receipt_score ask for a retake. Default 0.5. */
  minReceiptScore?: number;
  className?: string;
  style?: CSSProperties;
  onResult?: (result: Record<string, unknown> & {card: Blob}) => void;
  onStateChange?: (state: NotaCaptureState) => void;
  onError?: (error: {error: string; detail?: unknown}) => void;
}
export function NotaCapture(props: NotaCaptureProps): ReactElement;
export function useNotaCapture(options?: {base?: string; config?: Record<string, unknown>}): {
  videoRef: RefObject<HTMLVideoElement | null>;
  state: NotaCaptureState;
  reader: unknown;
  shoot(): Promise<Record<string, unknown> | null>;
  retake(): void;
  readFile(file: Blob): Promise<Record<string, unknown> | null>;
};
