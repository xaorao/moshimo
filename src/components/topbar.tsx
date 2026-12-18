"use client";

import { useLocale, useT, type Locale } from "@/lib/i18n";
import { useMe } from "@/lib/me";

import Link from "next/link";
import { useEffect, useState } from "react";
import { announceBrowserChange, useBrowserValue } from "@/lib/browser";

function LangToggle() {
  const { locale, setLocale } = useLocale();
  const t = useT();
  return (
    <label className="m-lang">
      <span className="sr-only">{t("lang.switch")}</span>
      <select value={locale} onChange={(e) => setLocale(e.target.value as Locale)} aria-label="Language">
        <option value="en" lang="en">English</option>
        <option value="hi" lang="hi">हिन्दी</option>
        <option value="ja" lang="ja">日本語</option>
      </select>
    </label>
  );
}

function ThemeToggle() {
  const t = useT();
  const theme = useBrowserValue<"light" | "dark" | null>("theme", () => (document.documentElement.dataset.theme as "light" | "dark" | undefined) ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"), null);
  if (!theme) return <span className="m-theme-placeholder" />;
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      className="btn small ghost"
      title={`Switch to ${next} theme`}
      onClick={() => {
        document.documentElement.dataset.theme = next;
        localStorage.setItem("moshimo-theme", next);
        announceBrowserChange();
      }}
    >
      {theme === "dark" ? t("theme.day") : t("theme.night")}
    </button>
  );
}

function Account() {
  const t = useT();
  const { me, loaded } = useMe();
  if (!loaded) return <span className="m-theme-placeholder" />;
  if (!me) return <Link href="/signin">{t("nav.signin")}</Link>;
  return (
    <Link href={`/u/${me.id}`} className="m-account" title="Your profile">
      <span className="m-avatar" aria-hidden="true">{me.name.slice(0, 1).toUpperCase()}</span>
      {me.name}
    </Link>
  );
}

export function TopBar() {
  const t = useT();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <header className="m-topbar">
      <Link href="/" className="m-brand">
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
          <path d="M2 18 H20" stroke="currentColor" strokeWidth="1.5" />
          <path d="M4 18 Q11 2 18 18" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="1.5 2.5" />
          <circle cx="11" cy="7.6" r="3.2" fill="var(--vermilion)" />
        </svg>
        <span className="m-brand-name display">Moshimo</span>
        <span className="m-brand-jp jp" lang="ja">もしも</span>
      </Link>
      <button type="button" className="btn small ghost m-menu-btn" aria-expanded={open} aria-controls="m-main-nav" onClick={() => setOpen((v) => !v)}>
        {open ? t("nav.close") : t("nav.menu")}
      </button>
      <nav id="m-main-nav" className={`m-nav${open ? " open" : ""}`} aria-label="Main" onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>
        <Link href="/discover">{t("nav.discover")}</Link>
        <Link href="/library">{t("nav.yours")}</Link>
        <Link href="/settings">{t("nav.settings")}</Link>
        <Account />
        <LangToggle />
        <ThemeToggle />
      </nav>
    </header>
  );
}
