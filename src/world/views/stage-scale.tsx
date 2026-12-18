"use client";

import { useLayoutEffect, useState, type CSSProperties } from "react";

export const STAGE_W = 800;
const MIN_SCREEN_PX = 10.5;
const BASE_PX = 12;
const MAX_SCALE = 2;

export function stageScale(width: number, viewWidth = STAGE_W): number {
  if (!(width > 0)) return 1;
  return Math.min(MAX_SCALE, Math.max(1, (MIN_SCREEN_PX * viewWidth) / (BASE_PX * width)));
}

export function useStageScale<T extends Element>(): { attach: (node: T | null) => void; k: number; style: CSSProperties } {
  const [node, setNode] = useState<T | null>(null);
  const [k, setK] = useState(1);
  useLayoutEffect(() => {
    if (!node) return;
    const measure = () => setK(Math.round(stageScale(node.getBoundingClientRect().width) * 100) / 100);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return { attach: setNode, k, style: { "--k": k } as CSSProperties };
}

export type Face = "ui" | "mono" | "hand";

const ADVANCE: Record<Face, number> = { ui: 0.52, mono: 0.6, hand: 0.46 };

export function textWidth(text: string, px: number, face: Face = "ui"): number {
  return text.length * px * ADVANCE[face];
}

export function wrapText(text: string, maxWidth: number, px: number, face: Face = "ui"): string[] {
  const lines = greedyLines(text, maxWidth, px, face);
  if (text.includes("\u00a0") && lines.some((line) => textWidth(line, px, face) > maxWidth)) return greedyLines(text.replace(/\u00a0/g, " "), maxWidth, px, face);
  return lines;
}

function greedyLines(text: string, maxWidth: number, px: number, face: Face): string[] {
  const words = text.split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, px, face) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}
