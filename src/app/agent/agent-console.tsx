"use client";

import { useState } from "react";

type AgentResponse = {
  runId: string;
  summary: string;
  steps: Array<{ tool: string; status: "complete" | "invalid" | "failed"; summary: string }>;
  productSource: "channel3" | "fixtures" | "mixed" | "not_used";
  products: Array<{ id: string; title: string; category: string; brand: string | null; offers: Array<{ merchantName: string; amountMinor: number; currency: string; availability: string }> }>;
  proposal: null | { proposalId: string; proposal: { totalMinor: number; currency: string; items: Array<{ title: string; quantity: number; unitPriceMinor: number }> }; verdict: "ALLOW" | "ESCALATE" | "BLOCK"; reasons: Array<{ code: string; message: string }> };
};

const initialTask = "Find a desk lamp under my per-item limit and prepare a proposal if it follows my active mandate.";

function money(amountMinor: number, currency: string) {
  return `${new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amountMinor / 100)} ${currency}`;
}

export function AgentConsole() {
  const [task, setTask] = useState(initialTask);
  const [result, setResult] = useState<AgentResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/agent/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ task }) });
      const data = await response.json() as AgentResponse | { error?: string };
      if (!response.ok) throw new Error("error" in data ? data.error ?? "The agent could not start." : "The agent could not start.");
      if (!("runId" in data) || !Array.isArray(data.steps) || !Array.isArray(data.products)) throw new Error("The agent returned an incomplete result.");
      setResult(data);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The agent could not complete this run.");
    } finally { setBusy(false); }
  }

  return (
    <section className="content agent-content">
      <p className="eyebrow">Shopping agent · Phase 5</p>
      <h1>Compare products against your active mandate.</h1>
      <p className="intro">The agent can search the catalog and prepare one policy-checked proposal. A proposal is not a purchase; this demo has no checkout or payment action.</p>
      <label className="field-label" htmlFor="agent-task">What should the agent look for?</label>
      <textarea id="agent-task" rows={3} maxLength={2000} value={task} onChange={(event) => setTask(event.target.value)} />
      <div className="actions"><button type="button" disabled={busy || task.trim().length < 5} onClick={run}>{busy ? "Running…" : "Run shopping agent"}</button></div>
      {error && <div className="notice error-box" role="alert"><strong>Run could not complete.</strong><p>{error}</p><p>Check that you have an active mandate and the agent is configured, then try again.</p></div>}
      {result && <div className="agent-results" aria-live="polite">
        <section className="review-panel" aria-labelledby="agent-summary-title">
          <h2 id="agent-summary-title">Run summary</h2>
          <p className="agent-summary">{result.summary}</p>
          <p className="hint">Catalog source: {{ fixtures: "local demo catalog", channel3: "Channel3", mixed: "Channel3 and local demo catalog", not_used: "not used" }[result.productSource]} · Run <code>{result.runId}</code></p>
        </section>
        <section className="review-panel" aria-labelledby="agent-steps-title">
          <h2 id="agent-steps-title">Agent steps</h2>
          {result.steps.length ? <ol className="agent-steps">{result.steps.map((step, index) => <li key={`${step.tool}-${index}`}><span className={`step-status step-${step.status}`}>{step.status}</span><strong>{step.tool}</strong><span>{step.summary}</span></li>)}</ol> : <p className="hint">No tools were needed for this run.</p>}
        </section>
        {result.products.length > 0 && <section className="review-panel" aria-labelledby="agent-products-title">
          <h2 id="agent-products-title">Products found</h2>
          <ul className="product-list">{result.products.map((product) => <li key={product.id}><div><strong>{product.title}</strong><p>{product.brand ? `${product.brand} · ` : ""}{product.category}</p></div><ul>{product.offers.map((offer, index) => <li key={`${product.id}-${index}`}>{offer.merchantName} · {money(offer.amountMinor, offer.currency)} · {offer.availability}</li>)}</ul></li>)}</ul>
        </section>}
        {result.proposal && <section className="review-panel" aria-labelledby="agent-proposal-title">
          <h2 id="agent-proposal-title">Policy-checked proposal</h2>
          <p className={`verdict verdict-${result.proposal.verdict.toLowerCase()}`}>{result.proposal.verdict}</p>
          <p>{result.proposal.proposal.items.map((item) => `${item.quantity} × ${item.title} at ${money(item.unitPriceMinor, result.proposal!.proposal.currency)}`).join("; ")}</p>
          <p><strong>Total: {money(result.proposal.proposal.totalMinor, result.proposal.proposal.currency)}</strong></p>
          {result.proposal.reasons.length > 0 && <ul className="reason-list">{result.proposal.reasons.map((reason) => <li key={reason.code}>{reason.message}</li>)}</ul>}
          <p className="hint">Proposal ID: <code>{result.proposal.proposalId}</code>. This is not an order.</p>
        </section>}
      </div>}
    </section>
  );
}
