"use client";

import { IDEAS, useLocale, useT } from "@/lib/i18n";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { extract, type Attachment } from "@/lib/extract";



interface Recognizer {
  lang: string;
  interimResults: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onend: () => void;
  onerror: () => void;
  start(): void;
  stop(): void;
}

export function Composer() {
  const t = useT();
  const { locale } = useLocale();
  const router = useRouter();
  const [text, setText] = useState("");
  const [files, setFiles] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognizer | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const go = (prompt: string) => {
    const p = prompt.trim();
    if (!p) return;
    const key = Math.random().toString(36).slice(2, 10);
    try {
      sessionStorage.setItem(`moshimo:try:${key}`, JSON.stringify({ prompt: p, attachments: files }));
    } catch {
      setError("Those files are too large to pass along. Remove one and try again.");
      return;
    }
    router.push(`/try?k=${key}`);
  };

  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    try {
      const out: Attachment[] = [];
      for (const f of Array.from(list).slice(0, 4)) out.push(await extract(f));
      setFiles((cur) => [...cur, ...out].slice(0, 4));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const voice = () => {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const W = window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) {
      setError("Voice input is not available in this browser.");
      return;
    }
    const r = new Ctor();
    r.lang = navigator.language || "en-IN";
    r.interimResults = true;
    r.onresult = (e) => setText(Array.from(e.results).map((x) => x[0].transcript).join(" "));
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  };

  return (
    <div className="m-composer-wrap">
      <form
        className="m-composer"
        onSubmit={(e) => {
          e.preventDefault();
          go(text);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void add(e.dataTransfer.files);
        }}
      >
        <label htmlFor="ask" className="sr-only">Your question</label>
        <textarea
          id="ask"
          rows={2}
          value={text}
          maxLength={4000}
          placeholder={t("home.placeholder")}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              go(text);
            }
          }}
        />
        <div className="m-composer-bar">
          <div className="m-row">
            <button type="button" className="btn small ghost" onClick={() => fileInput.current?.click()} disabled={busy} aria-label="Attach files">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M9.5 3.5 4.6 8.4a1.4 1.4 0 0 0 2 2l5-5a2.8 2.8 0 0 0-4-4l-5 5a4.2 4.2 0 0 0 6 6l4.3-4.3" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
              {busy ? t("home.reading") : t("home.attach")}
            </button>
            <input ref={fileInput} type="file" multiple hidden accept=".pdf,.docx,.xlsx,.xls,.csv,.tsv,.txt,.md,.json,image/*" onChange={(e) => void add(e.target.files)} />
            <button type="button" className={`btn small ghost${listening ? " on" : ""}`} onClick={voice} aria-pressed={listening}>
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="5" y="1" width="4" height="8" rx="2" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M3 7a4 4 0 0 0 8 0M7 11v2" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>
              {listening ? t("home.listening") : t("home.speak")}
            </button>
          </div>
          <button className="btn primary" type="submit" disabled={!text.trim()}>{t("home.try")}</button>
        </div>
        {files.length ? (
          <ul className="m-files">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`}>
                {f.name} <span className="muted">· {f.kind === "image" ? "image" : `${Math.round(f.text.length / 100) / 10}k characters`}</span>
                <button type="button" className="m-x" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}>×</button>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? <p className="m-warn-line" role="alert">{error}</p> : null}
      </form>
      <div className="m-ideas" aria-label="Ideas">
        {IDEAS[locale].map((idea) => (
          <button key={idea} type="button" className="m-idea" onClick={() => go(idea)}>{idea}</button>
        ))}
      </div>
    </div>
  );
}
