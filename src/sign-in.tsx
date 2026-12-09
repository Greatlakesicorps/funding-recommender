import { useState } from "react";
import { signInWithGoogle } from "./auth";

export function SignInPage({ unavailable }: { unavailable: boolean }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const callbackError = new URLSearchParams(window.location.search).has(
    "error",
  );

  async function signIn() {
    setPending(true);
    setError("");
    const message = await signInWithGoogle();
    if (message) {
      setError(message);
      setPending(false);
    }
  }

  return (
    <main className="sign-in-page">
      <section className="sign-in-card">
        <span className="guide-eyebrow">GREAT LAKES I-CORPS HUB</span>
        <h1>Welcome to Funding Explorer</h1>
        <p>Sign in with Google to explore funding and support for your team.</p>
        <button type="button" onClick={() => void signIn()} disabled={pending}>
          {pending ? "Opening Google sign-in…" : "Continue with Google"}
        </button>
        {(error || callbackError || unavailable) && (
          <p role="alert">
            {error ||
              (unavailable
                ? "We couldn’t verify your sign-in. Check your connection and try again."
                : "Sign-in was cancelled or could not be completed. Please try again.")}
          </p>
        )}
        <p className="sign-in-note">
          You’ll return to Funding Explorer after signing in. Use fictional or
          public information while this prototype is being tested.
        </p>
      </section>
    </main>
  );
}
