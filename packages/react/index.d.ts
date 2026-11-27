import type {RefObject, CSSProperties, ReactElement} from "react";

export interface ReceiptCaptureState {
  status: "idle" | "starting" | "searching" | "adjust" | "hold" | "reading" | "done" | "error";
  hint?: string;
  quality?: Record<string, number>;
  download?: {loaded: number; total: number};
  offline?: {ready: boolean; bytes: number};
  result?: Record<string, unknown>;
  error?: string;
}
export interface ReceiptCaptureProps {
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
  onStateChange?: (state: ReceiptCaptureState) => void;
  onError?: (error: {error: string; detail?: unknown}) => void;
}
export function ReceiptCapture(props: ReceiptCaptureProps): ReactElement;
export function useReceiptCapture(options?: {base?: string; config?: Record<string, unknown>}): {
  videoRef: RefObject<HTMLVideoElement | null>;
  state: ReceiptCaptureState;
  reader: unknown;
  shoot(): Promise<Record<string, unknown> | null>;
  retake(): void;
  readFile(file: Blob): Promise<Record<string, unknown> | null>;
};
