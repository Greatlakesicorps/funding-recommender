import { useState } from "react";
import { signOut } from "./auth";

export function SignOutControl() {
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleClick() {
    setBusy(true);
    setNotice(null);
    try {
      await signOut();
      window.location.reload();
    } catch {
      setNotice("We couldn’t sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sign-out">
      <button
        type="button"
        className="optional-auth-button"
        onClick={() => void handleClick()}
        disabled={busy}
      >
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {notice && <span role="alert">{notice}</span>}
    </div>
  );
}
