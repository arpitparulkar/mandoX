"use client";

import { useState } from "react";
import type { MandateParseResult } from "@/lib/mandate-parser";

const sample = "Shopping budget USD 60.00. Per purchase limit USD 60.00. Only sellers rated 4 or higher. Block subscriptions and gift cards. Deliver within 5 days. Ask me before purchases over USD 40.00.";

export function MandateStudio() {
  const [text, setText] = useState(sample);
  const [rulesJson, setRulesJson] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  async function parse() {
    setBusy(true); setError(""); setMessage(""); setReady(false); setQuestions([]);
    try {
      const response = await fetch("/api/mandates/parse", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
      const result = await response.json() as MandateParseResult | { error: string };
      if (!response.ok) throw new Error("error" in result ? result.error : "Could not parse mandate.");
      if (!("status" in result)) throw new Error("Could not parse mandate.");
      if (result.status === "needs_input") setQuestions(result.questions);
      else { setRulesJson(JSON.stringify(result.rules, null, 2)); setReady(true); }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not parse mandate."); }
    finally { setBusy(false); }
  }

  async function confirm() {
    setBusy(true); setError(""); setMessage("");
    try {
      const rules = JSON.parse(rulesJson) as unknown;
      const response = await fetch("/api/mandates/confirm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: true, rawText: text, rules }) });
      const result = await response.json() as { version?: number; error?: string };
      if (!response.ok) throw new Error(result.error ?? "Could not confirm mandate.");
      setReady(false);
      setMessage(`Mandate version ${result.version} is active. You can create a new version by parsing another mandate.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not confirm mandate. Check the rules JSON."); }
    finally { setBusy(false); }
  }

  return (
    <section className="content mandate-content">
      <p className="eyebrow">Mandate studio · Phase 4</p>
      <h1>Describe the spending rules.</h1>
      <p className="intro">When configured, Mandate sends this text to Anthropic to prepare a draft. Review the structured rules and explicitly confirm before they become active. A missing budget or currency is always clarified.</p>
      <label className="field-label" htmlFor="mandate-text">What should the shopping agent be allowed to do?</label>
      <textarea id="mandate-text" rows={5} maxLength={5000} value={text} onChange={(event) => { setText(event.target.value); setReady(false); setQuestions([]); }} />
      <div className="actions"><button type="button" disabled={busy} onClick={parse}>{busy ? "Working…" : "Parse mandate"}</button></div>
      {questions.length > 0 && <div className="notice" role="status"><strong>Please clarify:</strong><ul>{questions.map((question) => <li key={question}>{question}</li>)}</ul></div>}
      {ready && <section className="review-panel" aria-labelledby="review-title">
        <h2 id="review-title">Review before activation</h2>
        <div className="diff-grid"><div><h3>You said</h3><p>{text}</p></div><div><h3>We understood</h3><p>Review and edit the strict rule JSON below. These rules take effect only after you confirm.</p></div></div>
        <label className="field-label" htmlFor="rules-json">Parsed rules (editable JSON)</label>
        <textarea id="rules-json" className="rules-json" rows={16} spellCheck={false} value={rulesJson} onChange={(event) => setRulesJson(event.target.value)} />
        <div className="actions"><button type="button" disabled={busy} onClick={confirm}>{busy ? "Saving…" : "Confirm and activate mandate"}</button></div>
      </section>}
      {error && <p className="error" role="alert">{error}</p>}
      {message && <p className="status" role="status">{message}</p>}
    </section>
  );
}
