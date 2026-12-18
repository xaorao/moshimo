import { GIFEncoder, applyPalette, quantize } from "gifenc";
import type { WorldStore } from "@/world/runtime";
import { parseProgram } from "@/world/validate";
import { isNode, nodes } from "@/world/specs";

const STYLE_PROPS = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "font-family", "font-size", "font-weight", "font-style", "letter-spacing", "text-anchor", "filter"];

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function slug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "moshimo-world";
}

export function findStage(root: ParentNode = document): HTMLCanvasElement | SVGSVGElement | null {
  return root.querySelector<SVGSVGElement>(".m-world-cell .m-stage-svg") ?? root.querySelector<HTMLCanvasElement>(".m-world-cell .m-stage-canvas");
}

async function svgToCanvas(svg: SVGSVGElement, width: number): Promise<HTMLCanvasElement> {
  const vb = svg.viewBox.baseVal;
  const w = vb && vb.width ? vb.width : svg.clientWidth;
  const h = vb && vb.height ? vb.height : svg.clientHeight;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = [svg, ...svg.querySelectorAll("*")];
  const dst = [clone, ...clone.querySelectorAll("*")];
  src.forEach((el, i) => {
    const cs = getComputedStyle(el as Element);
    const target = dst[i] as SVGElement;
    let style = "";
    for (const p of STYLE_PROPS) {
      const v = cs.getPropertyValue(p);
      if (v) style += `${p}:${v};`;
    }
    target.setAttribute("style", style);
  });
  clone.setAttribute("width", String(w));
  clone.setAttribute("height", String(h));
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const data = new XMLSerializer().serializeToString(clone);
  const img = new Image();
  img.decoding = "sync";
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data)}`;
  await img.decode();
  const scale = width / w;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--porcelain").trim() || "#fcfbf7";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function stageCanvas(width = 1200): Promise<HTMLCanvasElement | null> {
  const el = findStage();
  if (!el) return null;
  if (el instanceof HTMLCanvasElement) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = Math.round((el.height / el.width) * width);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--porcelain").trim() || "#fcfbf7";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(el, 0, 0, c.width, c.height);
    return c;
  }
  return svgToCanvas(el, width);
}

export async function exportPng(title: string): Promise<boolean> {
  const c = await stageCanvas(1600);
  if (!c) return false;
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) return false;
  download(`${slug(title)}.png`, blob);
  return true;
}

const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

export async function exportGif(title: string, store: WorldStore, frames = 48, onProgress?: (f: number) => void): Promise<boolean> {
  const st = store.getState();
  const was = { progress: st.progress, playing: st.playing };
  st.pause();
  const gif = GIFEncoder();
  let ok = false;
  try {
    for (let i = 0; i <= frames; i++) {
      store.getState().setProgress(i / frames);
      await frame();
      const c = await stageCanvas(640);
      if (!c) return false;
      const ctx = c.getContext("2d")!;
      const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
      const palette = quantize(data, 128);
      gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: i === frames ? 1200 : 70 });
      onProgress?.(i / frames);
    }
    gif.finish();
    download(`${slug(title)}.gif`, new Blob([gif.bytes() as BlobPart], { type: "image/gif" }));
    ok = true;
  } finally {
    store.getState().setProgress(was.progress);
  }
  return ok;
}

function csvCell(v: unknown): string {
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(title: string, store: WorldStore): boolean {
  const engines = store.getState().engines;
  const parts: string[] = [];
  for (const [id, e] of Object.entries(engines)) {
    if (e.status !== "ready" || e.result.times.length < 1) continue;
    const r = e.result;
    const keys = Object.keys(r.series).filter((k) => r.series[k].length === r.times.length);
    const header = [`time (${r.timeUnit || "step"})`, ...keys.map((k) => `${id}.${k}${r.units[k] ? ` (${r.units[k]})` : ""}`)];
    const rows = r.times.map((t, i) => [t, ...keys.map((k) => r.series[k][i])]);
    parts.push([header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n"));
  }
  if (!parts.length) return false;
  download(`${slug(title)}.csv`, new Blob([parts.join("\n\n")], { type: "text/csv;charset=utf-8" }));
  return true;
}

export function modelMarkdown(program: string, store: WorldStore): string {
  const root = parseProgram(program).root;
  const p = root?.props ?? {};
  const lines: string[] = [`# ${String(p.title ?? "Moshimo world")}`, ""];
  if (p.question) lines.push(`> ${String(p.question)}`, "");
  const learn = nodes(p.learn);
  const rc = learn.find((n) => n.typeName === "RealityCheck");
  if (rc) {
    const eq = Array.isArray(rc.props.equations) ? rc.props.equations : [];
    if (eq.length) lines.push("## How it is computed", "", ...eq.map((e) => `- \`${String(e)}\``), "");
  }
  const models = store.getState().models;
  const inputs = Object.entries(models).flatMap(([id, m]) => m.inputs.map((i) => ({ ...i, id })));
  if (inputs.length) {
    lines.push("## Inputs", "", "| Input | Value | Kind | Source or reasoning |", "|---|---|---|---|");
    for (const i of inputs) {
      const kind = i.provenance?.kind ?? (typeof i.value === "string" ? "derived" : "setting");
      lines.push(`| ${i.name} | ${String(i.value).replace(/\|/g, "\\|")}${i.units ? " " + i.units : ""} | ${kind} | ${(i.provenance?.text ?? "").replace(/\|/g, "\\|")}${i.provenance?.url ? ` (${i.provenance.url})` : ""} |`);
    }
    lines.push("");
  }
  if (rc) {
    const as = nodes(rc.props.assumptions).map((a) => String(a.props.text ?? ""));
    const lim = Array.isArray(rc.props.limits) ? rc.props.limits.map(String) : [];
    const src = nodes(rc.props.sources).map((s) => `${String(s.props.label ?? "")}${s.props.url ? ` — ${String(s.props.url)}` : ""}`);
    if (as.length) lines.push("## Assumptions", "", ...as.map((a) => `- ${a}`), "");
    if (lim.length) lines.push("## What this model cannot tell you", "", ...lim.map((a) => `- ${a}`), "");
    if (src.length) lines.push("## Sources", "", ...src.map((a) => `- ${a}`), "");
  }
  const explain = learn.find((n) => n.typeName === "Explain");
  if (explain && isNode(explain)) lines.push(`## ${String(explain.props.title ?? "Explanation")}`, "", String(explain.props.text ?? ""), "");
  lines.push("## The world, as OpenUI Lang", "", "```", program, "```", "");
  return lines.join("\n");
}

export function exportMarkdown(title: string, program: string, store: WorldStore): void {
  download(`${slug(title)}.md`, new Blob([modelMarkdown(program, store)], { type: "text/markdown;charset=utf-8" }));
}
