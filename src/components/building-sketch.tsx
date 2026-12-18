"use client";

import { useBrowserValue } from "@/lib/browser";

export function BuildingSketch({ label }: { label: string }) {
  const still = useBrowserValue("reduced-motion", () => matchMedia("(prefers-reduced-motion: reduce)").matches, false);
  return (
    <div className="m-sketch" aria-hidden="true">
      <div className="m-sketch-panel">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="m-sketch-line" style={{ animationDelay: `${i * 0.25}s` }} />
        ))}
      </div>
      <div className="m-sketch-stage">
        <svg viewBox="0 0 800 400" preserveAspectRatio="xMidYMid meet">
          <path d="M40 330 H760" className="m-sketch-ink" />
          <path d="M80 330 Q400 20 720 330" className="m-sketch-dots" />
          {still ? (
            <circle cx="400" cy="175" r="9" className="m-sketch-ball" />
          ) : (
            <circle r="9" className="m-sketch-ball">
              <animateMotion dur="2.4s" repeatCount="indefinite" path="M80 330 Q400 20 720 330" />
            </circle>
          )}
        </svg>
        <span className="m-sketch-label">{label}</span>
      </div>
      <div className="m-sketch-panel">
        {[0, 1, 2].map((i) => (
          <span key={i} className="m-sketch-block" style={{ animationDelay: `${0.4 + i * 0.3}s` }} />
        ))}
      </div>
    </div>
  );
}
