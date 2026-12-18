import { T } from "@/lib/i18n";
import { FlagshipCaption } from "./flagship-caption";
import Link from "next/link";
import { FLAGSHIPS, type Flagship } from "@/worlds/flagships";

function Art({ kind }: { kind: Flagship["art"] }) {
  switch (kind) {
    case "lab":
      return (
        <svg viewBox="0 0 160 90" aria-hidden="true">
          <line x1="10" y1="74" x2="150" y2="74" className="a-ink" />
          {[20, 50, 80, 110, 140].map((x) => <line key={x} x1={x} y1="74" x2={x} y2="79" className="a-ink" />)}
          <path d="M22 72 Q75 -8 132 72" className="a-dots" />
          <circle cx="96" cy="30" r="5" className="a-red" />
          <circle cx="22" cy="70" r="6" className="a-paper" />
        </svg>
      );
    case "shop":
      return (
        <svg viewBox="0 0 160 90" aria-hidden="true">
          <rect x="30" y="22" width="100" height="58" className="a-paper" />
          <path d="M24 22 H136 L130 12 H30 Z" className="a-fill" />
          {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={30 + i * 20} y="12" width="10" height="10" className="a-red" />)}
          <rect x="40" y="58" width="80" height="22" className="a-soft" />
          <circle cx="56" cy="48" r="4" className="a-paper" />
          <rect x="98" y="48" width="16" height="10" className="a-fill" />
          <line x1="10" y1="80" x2="150" y2="80" className="a-ink" />
        </svg>
      );
    case "city":
      return (
        <svg viewBox="0 0 160 90" aria-hidden="true">
          {[[14, 30], [36, 18], [58, 38], [80, 12], [102, 28], [124, 22]].map(([x, y]) => <rect key={x} x={x} y={y} width="18" height={56 - y} className="a-paper" />)}
          <line x1="0" y1="56" x2="160" y2="56" className="a-ink" />
          <rect x="40" y="48" width="18" height="8" className="a-red" />
          <rect x="60" y="48" width="18" height="8" className="a-red" />
          <rect x="0" y="66" width="160" height="14" className="a-soft" />
          <rect x="30" y="69" width="12" height="6" className="a-blue" />
          <rect x="100" y="69" width="12" height="6" className="a-blue" />
        </svg>
      );
    case "table":
      return (
        <svg viewBox="0 0 160 90" aria-hidden="true">
          <ellipse cx="80" cy="66" rx="64" ry="14" className="a-soft" />
          <circle cx="30" cy="34" r="8" className="a-paper" />
          <circle cx="130" cy="34" r="8" className="a-paper" />
          <rect x="62" y="44" width="14" height="20" className="a-paper" transform="rotate(-8 69 54)" />
          <rect x="84" y="44" width="14" height="20" className="a-red" transform="rotate(6 91 54)" />
        </svg>
      );
    case "room":
      return (
        <svg viewBox="0 0 160 90" aria-hidden="true">
          <rect x="16" y="16" width="86" height="24" className="a-paper" />
          <rect x="58" y="48" width="86" height="24" className="a-soft" />
          <line x1="24" y1="26" x2="88" y2="26" className="a-ink" />
          <line x1="24" y1="32" x2="70" y2="32" className="a-ink" />
          <line x1="66" y1="58" x2="134" y2="58" className="a-ink" />
          <circle cx="148" cy="18" r="6" className="a-red" />
        </svg>
      );
    case "habitat":
      return (
        <svg viewBox="0 0 160 90" aria-hidden="true">
          <path d="M0 50 Q60 28 160 46 V90 H0 Z" className="a-green" />
          {[[30, 66], [70, 72], [112, 64]].map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="7" ry="5" className="a-paper" />)}
          <path d="M120 54 Q122 46 132 46 L138 42 L140 48 Q138 54 120 54 Z" className="a-red" />
        </svg>
      );
    case "paths":
      return (
        <svg viewBox="0 0 160 90" aria-hidden="true">
          <path d="M20 45 C50 45 50 20 80 20 M20 45 C50 45 50 70 80 70 M80 20 C105 20 105 10 130 10 M80 20 C105 20 105 32 130 32" className="a-line" />
          <path d="M20 45 C50 45 50 20 80 20 C105 20 105 10 130 10" className="a-redline" />
          <rect x="14" y="39" width="12" height="12" className="a-red" />
          <circle cx="80" cy="20" r="6" className="a-paper" />
          <circle cx="80" cy="70" r="6" className="a-paper" />
        </svg>
      );
  }
}

export function Shelf() {
  return (
    <section className="m-shelf" aria-labelledby="shelf-h">
      <div className="m-section-head">
        <h2 id="shelf-h" className="display"><T k="home.shelf" /></h2>
        <span className="muted m-small"><T k="home.shelfNote" /></span>
      </div>
      <ul className="m-shelf-grid">
        {FLAGSHIPS.map((f) => (
          <li key={f.slug}>
            <Link href={`/f/${f.slug}`} className="m-card-link">
              <span className="m-card-art"><Art kind={f.art} /></span>
              <FlagshipCaption slug={f.slug} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
