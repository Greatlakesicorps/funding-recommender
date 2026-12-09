import { useEffect, useState } from "react";
import { authConfigured, getSessionStatus, type SessionStatus } from "./auth";
import { FundingExplorer } from "./funding-explorer";
import { SignInPage } from "./sign-in";

export default function App() {
  const [status, setStatus] = useState<SessionStatus>("unavailable");
  const [checking, setChecking] = useState(authConfigured);

  useEffect(() => {
    if (!authConfigured) return;
    let active = true;
    void getSessionStatus().then((next) => {
      if (active) {
        setStatus(next);
        setChecking(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  if (checking) {
    return (
      <main className="sign-in-page">
        <section className="sign-in-card" aria-live="polite">
          <h1>Checking your sign-in…</h1>
        </section>
      </main>
    );
  }

  if (status !== "signed-in") {
    return <SignInPage unavailable={status === "unavailable"} />;
  }

  return <FundingExplorer onSessionExpired={() => setStatus("signed-out")} />;
}
