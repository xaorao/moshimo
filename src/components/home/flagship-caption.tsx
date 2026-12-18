"use client";

import { useLocale } from "@/lib/i18n";
import { flagshipBySlug } from "@/worlds/flagships";

export function FlagshipCaption({ slug }: { slug: string }) {
  const { locale } = useLocale();
  const f = flagshipBySlug(slug)!;
  return (
    <>
      <span className="m-card-title">{locale === "ja" ? f.titleJa : locale === "hi" ? f.titleHi : f.title}</span>
      <span className="m-card-blurb muted">{locale === "ja" ? f.blurbJa : locale === "hi" ? f.blurbHi : f.blurb}</span>
    </>
  );
}
