"use client";

import { useState } from "react";
import { useHydrated } from "@/lib/browser";
import { readAi, saveAi, type Provider } from "@/lib/ai-settings";

const PROVIDERS: { id: Provider; name: string; hint: string; keyLink: string }[] = [
  { id: "anthropic", name: "Anthropic (Claude)", hint: "Keys start with sk-ant-.", keyLink: "https://console.anthropic.com/settings/keys" },
  { id: "openai", name: "OpenAI", hint: "Keys start with sk-.", keyLink: "https://platform.openai.com/api-keys" },
  { id: "nearai", name: "NEAR AI Cloud", hint: "Gives Claude, GPT and open models through one key.", keyLink: "https://cloud.near.ai" },
];

export function AiSettingsForm() {
  const hydrated = useHydrated();
  if (!hydrated) return <div className="m-panel-page"><h1 className="display m-page-title">Settings</h1></div>;
  return <AiSettingsFields initial={readAi()} />;
}

function AiSettingsFields({ initial }: { initial: ReturnType<typeof readAi> }) {
  const [mode, setMode] = useState<"default" | "own">(initial ? "own" : "default");
  const [provider, setProvider] = useState<Provider>(initial?.provider ?? "anthropic");
  const [key, setKey] = useState(initial?.key ?? "");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState(initial?.model ?? "");
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const test = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const r = await fetch("/api/ai/test", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, key, model: model || undefined }) });
      const d = (await r.json()) as { ok?: boolean; models?: string[]; model?: string; reply?: string; ms?: number; error?: string };
      if (r.ok && d.ok) {
        if (d.models) setModels(d.models);
        if (d.model) setModel(d.model);
        saveAi({ provider, key: key.trim(), model: d.model });
        setStatus({ ok: true, text: `Works. ${d.model} answered “${d.reply}” in ${((d.ms ?? 0) / 1000).toFixed(1)} s. Saved on this device.` });
      } else {
        if (d.models && d.models.length && /not available/.test(d.error ?? "")) setModels(d.models);
        setStatus({ ok: false, text: d.error ?? "The key did not work." });
      }
    } catch {
      setStatus({ ok: false, text: "Could not reach Moshimo. Check your connection." });
    } finally {
      setBusy(false);
    }
  };

  const p = PROVIDERS.find((x) => x.id === provider)!;
  return (
    <div className="m-panel-page">
      <h1 className="display m-page-title">Settings</h1>
      <section className="m-signin-card" aria-labelledby="ai-h">
        <h2 id="ai-h" className="display">Which AI builds your worlds</h2>
        <div className="m-choice-row" role="radiogroup" aria-label="AI source">
          <button type="button" role="radio" aria-checked={mode === "default"} className={`m-chip${mode === "default" ? " on" : ""}`} onClick={() => { setMode("default"); saveAi(null); setStatus({ ok: true, text: "Using Moshimo's own AI." }); }}>Moshimo&apos;s AI</button>
          <button type="button" role="radio" aria-checked={mode === "own"} className={`m-chip${mode === "own" ? " on" : ""}`} onClick={() => setMode("own")}>My own API key</button>
        </div>
        {mode === "own" ? (
          <form className="m-settings-form" onSubmit={(e) => { e.preventDefault(); void test(); }}>
            <div className="m-choice-row" role="radiogroup" aria-label="Provider">
              {PROVIDERS.map((x) => (
                <button type="button" key={x.id} role="radio" aria-checked={provider === x.id} className={`m-chip${provider === x.id ? " on" : ""}`} onClick={() => { setProvider(x.id); setModels([]); setModel(""); setStatus(null); }}>{x.name}</button>
              ))}
            </div>
            <label className="m-context-q">
              <span className="m-context-label">API key</span>
              <input type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder={p.hint} />
              <span className="m-hint">Get one at <a href={p.keyLink} target="_blank" rel="noreferrer">{p.keyLink.replace("https://", "")}</a>. It stays in this browser and is sent only with your own requests; Moshimo never stores it.</span>
            </label>
            {models.length ? (
              <label className="m-context-q">
                <span className="m-context-label">Model</span>
                <select value={model} onChange={(e) => setModel(e.target.value)}>
                  {models.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </label>
            ) : null}
            <div className="m-row">
              <button className="btn primary" type="submit" disabled={busy || key.trim().length < 8}>{busy ? "Testing…" : models.length ? "Test and save" : "Test the key"}</button>
              {readAi() ? <button className="btn ghost" type="button" onClick={() => { saveAi(null); setKey(""); setModels([]); setStatus({ ok: true, text: "Your key was removed from this browser." }); }}>Forget my key</button> : null}
            </div>
          </form>
        ) : <p className="muted m-small">Worlds are built with Moshimo&apos;s own AI service.</p>}
        {status ? <p className={status.ok ? "m-small" : "m-notice"} role="status">{status.text}</p> : null}
      </section>
    </div>
  );
}
