"use client";
// React adapter for receipt-kit.
//   <ReceiptCapture base="/receipt-kit/" onResult={r => save(r)} />
//   const {videoRef, state, shoot, retake, readFile} = useReceiptCapture()
import {createElement, useEffect, useMemo, useRef, useState} from "react";
import {createReceiptReader, createCapture} from "receipt-kit";
import "receipt-kit/element";

/** Ready-made capture UI. Props: base, lang ("id" | "en"), sample, upload, unstyled, minReceiptScore, className, style, onResult, onStateChange, onError. */
export function ReceiptCapture({onResult, onStateChange, onError, base, lang, sample, upload = true, unstyled, minReceiptScore, className, style}) {
  const ref = useRef(null), handlers = useRef({});
  handlers.current = {onResult, onStateChange, onError};
  useEffect(() => {
    const el = ref.current;
    const on = (name, key) => { const f = e => handlers.current[key]?.(e.detail); el.addEventListener(name, f); return () => el.removeEventListener(name, f); };
    const offs = [on("receipt-result", "onResult"), on("receipt-state", "onStateChange"), on("receipt-error", "onError")];
    return () => offs.forEach(f => f());
  }, []);
  return createElement("receipt-capture", {
    ref, base, lang, sample, className, style,
    upload: upload ? undefined : "false",
    unstyled: unstyled ? "" : undefined,
    "min-receipt-score": minReceiptScore,
  });
}

/**
 * Headless capture. Attach `videoRef` to your <video>, render from `state`,
 * and call shoot / retake / readFile. Message texts: MESSAGES from "receipt-kit".
 */
export function useReceiptCapture({base = "/receipt-kit/", config} = {}) {
  const videoRef = useRef(null), [state, setState] = useState({status: "idle"});
  const reader = useMemo(() => {
    if (typeof window === "undefined") return null;
    const clean = base.replace(/\/$/, "");
    return createReceiptReader({modelsDir: clean, wasmPaths: `${clean}/ort/`});
  }, [base]);
  const capture = useRef(null), configKey = JSON.stringify(config ?? {});
  useEffect(() => {
    return () => { Promise.resolve(reader).then(r => r?.dispose?.()).catch(() => {}); };
  }, [reader]);
  useEffect(() => {
    const c = createCapture({video: videoRef.current, reader, config});
    capture.current = c;
    const off = c.subscribe(setState);
    c.start();
    return () => { off(); c.stop(); };
  }, [reader, configKey]);
  return {
    videoRef, state, reader,
    shoot: () => capture.current?.shoot(),
    retake: () => capture.current?.retake(),
    readFile: file => capture.current?.readFile(file),
  };
}
