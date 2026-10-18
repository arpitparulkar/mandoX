import Link from "next/link";
import { AgentConsole } from "@/app/agent/agent-console";

export default function AgentPage() {
  return (
    <main className="page-shell">
      <header className="topbar"><Link className="wordmark" href="/">Mandate</Link><span className="environment">Sandbox demo</span></header>
      <AgentConsole />
      <footer>Demo mode · No real payments or personal data</footer>
    </main>
  );
}
