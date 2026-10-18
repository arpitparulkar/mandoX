import { DemoLogin } from "@/app/demo-login";
import Link from "next/link";
import { getSessionUserId } from "@/lib/session";

export default async function Home() {
  const userId = await getSessionUserId();
  return (
    <main className="page-shell">
      <header className="topbar"><span className="wordmark">Mandate</span><span className="environment">Sandbox demo</span></header>
      <section className="content">
        <p className="eyebrow">Spending policy for AI shopping agents</p>
        <h1>{userId ? "Demo session ready" : "Set the rules before an agent can spend."}</h1>
        <p className="intro">Mandate checks each purchase proposal against a policy using deterministic rules. Payment integrations are not enabled yet.</p>
        {userId ? <><p className="status">Signed in with the isolated judge demo account.</p><div className="home-links"><Link className="studio-link" href="/mandate">Open mandate studio</Link><Link className="studio-link" href="/agent">Open shopping agent</Link></div></> : <DemoLogin />}
      </section>
      <footer>Demo mode · No real payments or personal data</footer>
    </main>
  );
}
