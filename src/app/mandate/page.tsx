import { MandateStudio } from "@/app/mandate/mandate-studio";
import Link from "next/link";

export default function MandatePage() {
  return (
    <main className="page-shell">
      <header className="topbar"><Link className="wordmark" href="/">Mandate</Link><span className="environment">Sandbox demo</span></header>
      <MandateStudio />
      <footer>Demo mode · No real payments or personal data</footer>
    </main>
  );
}
