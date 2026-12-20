"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useLocale, useT } from "@/lib/i18n";
import { useBrowserValue } from "@/lib/browser";
import { flagshipBySlug } from "@/worlds/flagships";

const SCENES = ["projectile", "coffee-shop", "ecosystem", "prisoners-dilemma"] as const;
const HOLD = 6200;

function Scene({ slug }: { slug: (typeof SCENES)[number] }) {
  switch (slug) {
    case "projectile":
      return (
        <svg viewBox="0 0 320 200" aria-hidden="true">
          <line x1="16" y1="170" x2="304" y2="170" className="a-ink" />
          {[40, 90, 140, 190, 240, 290].map((x) => <line key={x} x1={x} y1="170" x2={x} y2="176" className="a-ink" />)}
          <path d="M30 168 Q120 -10 210 168" className="a-dots r-ghost" />
          <path d="M30 168 Q160 -40 290 168" className="a-redline r-draw" pathLength={1} />
          <g className="r-launcher"><rect x="22" y="158" width="26" height="6" className="a-fill" transform="rotate(-45 30 164)" /></g>
          <circle r="7" className="a-red">
            <animateMotion dur="2.6s" repeatCount="indefinite" path="M30 168 Q160 -40 290 168" keyPoints="0;1;1" keyTimes="0;0.8;1" calcMode="linear" />
          </circle>
        </svg>
      );
    case "coffee-shop":
      return (
        <svg viewBox="0 0 320 200" aria-hidden="true">
          <rect x="24" y="64" width="110" height="86" className="a-paper" />
          <path d="M18 64 H140 L132 50 H26 Z" className="a-fill" />
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={26 + i * 22} y="50" width="11" height="14" className="a-red" />)}
          <rect x="40" y="112" width="78" height="38" className="a-soft" />
          <circle cx="58" cy="98" r="5" className="a-paper r-bob" />
          <circle cx="78" cy="100" r="5" className="a-paper r-bob" style={{ animationDelay: "0.4s" }} />
          <line x1="12" y1="150" x2="146" y2="150" className="a-ink" />
          <line x1="168" y1="150" x2="306" y2="150" className="a-ink" />
          <line x1="168" y1="100" x2="306" y2="100" className="a-line" strokeDasharray="3 4" />
          <path d="M168 40 C200 52 220 66 240 84 S286 132 306 150" className="a-redline r-draw" pathLength={1} />
          <circle cx="266" cy="100" r="5" className="a-red r-pop" />
        </svg>
      );
    case "ecosystem":
      return (
        <svg viewBox="0 0 320 200" aria-hidden="true">
          <path d="M0 120 Q90 92 320 116 V200 H0 Z" className="a-green" />
          <line x1="16" y1="90" x2="304" y2="90" className="a-ink" />
          <path d="M16 60 C50 20 80 20 110 60 S170 100 200 60 S260 20 304 60" className="a-line r-draw" pathLength={1} />
          <path d="M16 80 C56 70 86 40 126 50 S186 84 216 76 S270 42 304 54" className="a-redline r-draw" pathLength={1} style={{ animationDelay: "0.3s" }} />
          {[[60, 150], [120, 160], [190, 148], [250, 158]].map(([x, y], i) => <ellipse key={x} cx={x} cy={y} rx="9" ry="6" className="a-paper r-hop" style={{ animationDelay: `${i * 0.25}s` }} />)}
          <path d="M268 132 Q271 122 284 122 L292 116 L294 124 Q292 132 268 132 Z" className="a-red" />
        </svg>
      );
    case "prisoners-dilemma":
      return (
        <svg viewBox="0 0 320 200" aria-hidden="true">
          <ellipse cx="160" cy="150" rx="130" ry="30" className="a-soft" />
          <circle cx="56" cy="80" r="16" className="a-paper" />
          <circle cx="264" cy="80" r="16" className="a-paper" />
          <rect x="124" y="104" width="30" height="42" className="a-paper r-flip" transform="rotate(-8 139 125)" />
          <rect x="166" y="104" width="30" height="42" className="a-red r-flip" transform="rotate(6 181 125)" style={{ animationDelay: "0.5s" }} />
          <path d="M80 70 Q160 20 240 70" className="a-dots r-draw" pathLength={1} />
        </svg>
      );
  }
}

export function Reel() {
  const { locale } = useLocale();
  const t = useT();
  const still = useBrowserValue("reduced-motion", () => matchMedia("(prefers-reduced-motion: reduce)").matches, false);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (still || paused) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % SCENES.length), HOLD);
    return () => window.clearInterval(id);
  }, [still, paused]);
  const slug = SCENES[i];
  const f = flagshipBySlug(slug)!;
  const title = locale === "ja" ? f.titleJa : locale === "hi" ? f.titleHi : f.title;
  return (
    <div className="m-reel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <Link href={`/f/${slug}`} className="m-reel-card" key={slug}>
        <span className="m-reel-q">{locale === "en" ? `“${f.prompt}”` : locale === "ja" ? f.blurbJa : f.blurbHi}</span>
        <span className="m-reel-stage"><Scene slug={slug} /></span>
        <span className="m-reel-foot">
          <span className="m-reel-title">{title}</span>
          <span className="m-reel-go">{t("reel.open")} →</span>
        </span>
      </Link>
      <div className="m-reel-dots" role="tablist" aria-label={t("reel.label")}>
        {SCENES.map((s, n) => (
          <button key={s} role="tab" aria-selected={n === i} aria-label={flagshipBySlug(s)!.title} onClick={() => setI(n)} />
        ))}
      </div>
    </div>
  );
}
