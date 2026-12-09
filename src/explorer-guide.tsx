import { HISTORY_RETENTION_DAYS } from "./search-history";

export function UsageGuide({ onClose }: { onClose: () => void }) {
  return (
    <section id="how-to-use" className="guide" aria-labelledby="guide-title">
      <div className="guide-heading">
        <div>
          <span className="guide-eyebrow">WELCOME TO FUNDING EXPLORER</span>
          <h2 id="guide-title">How to use this guide</h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close how to use guide"
        >
          ×
        </button>
      </div>
      <ol className="guide-steps">
        <li>
          <strong>Tell us about your team</strong>
          <span>
            Share your state, institution, technology and stage using public or
            fictional details.
          </span>
        </li>
        <li>
          <strong>Explore your options</strong>
          <span>
            Ask a question or choose an example below, then ask follow-ups to
            narrow your search.
          </span>
        </li>
        <li>
          <strong>Check the details</strong>
          <span>
            Review sources searched and confirm eligibility, deadlines and terms
            with the funder.
          </span>
        </li>
      </ol>
      <p>
        Try asking: “We completed Regional I-Corps. What should we explore
        next?”
      </p>
    </section>
  );
}

export function PrivacyNotice() {
  return (
    <details className="privacy-notice">
      <summary id="privacy-summary">
        Use non-confidential team details only. How your information is used
      </summary>
      <div>
        <p>
          Your question and a limited portion of earlier messages are sent to
          U-M Maizey to generate an answer. Maizey logs the full request,
          including that conversation context. Do not include personal,
          sensitive, proprietary, or unpublished research information.
        </p>
        <p>
          Completed chats are saved only in this browser and are deleted after{" "}
          {HISTORY_RETENTION_DAYS} days of inactivity. They do not sync across
          devices. Signing out does not clear local history, so use **Clear
          all** on shared computers. Maizey records follow separate retention
          rules.
        </p>
        <p>
          Google sign-in is required to use Funding Explorer. Cloudflare applies
          a counter to each signed-in account, identified using a keyed hash
          rather than stored in the counter. Each account gets 12 requests per
          10 minutes. Hosting logs and backups may have different retention.
        </p>
        <p>
          This is a prototype. Maizey and hosting retention, access, and
          deletion arrangements still need ITS confirmation before public
          launch. For now, use fictional or public information only.
        </p>
      </div>
    </details>
  );
}
