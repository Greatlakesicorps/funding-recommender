import { useEffect, useRef, useState } from "react";
import {
  Download,
  History,
  Search,
  RefreshCw,
  RotateCcw,
  Compass,
  Send,
} from "lucide-react";
import { PrivacyNotice, UsageGuide } from "./explorer-guide";
import { SignOutControl } from "./auth-controls";
import { getToken } from "./auth";
import { AnswerSources, MarkdownAnswer } from "./funding-answer";
import {
  HISTORY_HEADING_ID,
  SearchHistoryPanel,
  type HistoryNotice,
} from "./search-history-panel";
import {
  clearHistory,
  markSearchUsed,
  removeFromHistory,
  saveToHistory,
  useSearchHistory,
} from "./use-search-history";
import {
  MAX_QUESTION_LENGTH,
  historyForRequest,
  isFundingSourceList,
} from "./funding-chat";
import {
  createSearchId,
  transcriptMarkdown,
  type SearchSummary,
  type SavedMessage,
} from "./search-history";

type Message = SavedMessage;

type ChatError = { message: string; retryable: boolean };

const apiUrl = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");
const currentTime = () => Date.now();

const GENERIC_ERROR =
  "The funding guide could not respond right now. Please try again.";
const NETWORK_ERROR =
  "We couldn’t reach the funding guide. Check your connection and try again.";
const SAVE_ERROR =
  "This search couldn’t be saved in this browser. You can download it while it is open.";

class RequestError extends Error {
  retryable: boolean;
  retryAfter: number;

  constructor(message: string, retryable: boolean, retryAfter = 0) {
    super(message);
    this.retryable = retryable;
    this.retryAfter = retryAfter;
  }
}

const suggestions = [
  {
    label: "Funding after Regional I-Corps",
    query:
      "We completed Regional I-Corps. What funding should we explore next?",
  },
  {
    label: "Illinois funding opportunities",
    query: "What funding opportunities are available in Illinois?",
  },
  {
    label: "Funding for my prototype",
    query:
      "We have a prototype but haven’t formed a company. Where do we start?",
  },
];

export function FundingExplorer({
  onSessionExpired,
}: {
  onSessionExpired: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ChatError | null>(null);
  const [newConversation, setNewConversation] = useState(true);
  const [retryAt, setRetryAt] = useState(0);
  const [now, setNow] = useState(Date.now);
  const { searches, status: historyStatus } = useSearchHistory();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [historyNotice, setHistoryNotice] = useState<HistoryNotice | null>(
    null,
  );
  const [saveError, setSaveError] = useState<string | null>(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  // Remounting the transcript when switching searches keeps the live region
  // from announcing an entire reopened conversation.
  const [viewKey, setViewKey] = useState(0);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chatHeadingRef = useRef<HTMLHeadingElement>(null);
  const historyToggleRef = useRef<HTMLButtonElement>(null);
  const guideToggleRef = useRef<HTMLButtonElement>(null);
  const latestMessageRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  // Signed token for the upstream conversation; the Worker returns it so
  // follow-ups continue the same Maizey conversation without cookies.
  const conversationRef = useRef<string | null>(null);
  const retrySeconds = Math.max(0, Math.ceil((retryAt - now) / 1000));

  useEffect(() => {
    latestMessageRef.current?.scrollIntoView({
      block: "nearest",
      behavior: "instant",
    });
  }, [messages.length, loading]);

  useEffect(() => {
    if (!retryAt) return;
    const timer = setInterval(() => {
      const time = currentTime();
      setNow(time);
      if (time >= retryAt) setRetryAt(0);
    }, 1000);
    return () => clearInterval(timer);
  }, [retryAt]);

  async function send(text: string) {
    if (
      !text.trim() ||
      text.trim().length > MAX_QUESTION_LENGTH ||
      sendingRef.current ||
      historyBusy ||
      currentTime() < retryAt
    )
      return;
    sendingRef.current = true;

    const question = text.trim();
    const startsNewConversation = newConversation;
    // New searches have no messages; reopened searches send their saved turns
    // while starting a fresh upstream conversation.
    const history = historyForRequest(messages);
    setMessages((current) => [...current, { role: "user", text: question }]);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      const token = await getToken();
      if (!token) {
        onSessionExpired();
        throw new RequestError(
          "Your session has ended. Please sign in again.",
          false,
        );
      }

      let response: Response;
      try {
        response = await fetch(`${apiUrl}/api/chat`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            question,
            newConversation: startsNewConversation,
            conversation: conversationRef.current ?? undefined,
            history,
          }),
        });
      } catch {
        throw new RequestError(NETWORK_ERROR, true);
      }

      const data = (await response.json().catch(() => null)) as {
        answer?: unknown;
        sources?: unknown;
        conversation?: unknown;
        error?: unknown;
        retryable?: unknown;
        retryAfter?: unknown;
      } | null;
      if (typeof data?.conversation === "string")
        conversationRef.current = data.conversation;
      if (response.status === 401) {
        onSessionExpired();
        throw new RequestError("Please sign in again to continue.", false);
      }
      if (!response.ok) {
        const delay = Number(
          data?.retryAfter ?? response.headers.get("Retry-After"),
        );
        const retryAfter =
          response.status === 429
            ? Number.isFinite(delay) && delay > 0
              ? Math.min(Math.ceil(delay), 86400)
              : 60
            : 0;
        throw new RequestError(
          typeof data?.error === "string" ? data.error : GENERIC_ERROR,
          data?.retryable !== false,
          retryAfter,
        );
      }
      if (typeof data?.answer !== "string" || !data.answer.trim()) {
        throw new RequestError(
          "The funding guide returned an invalid response. Please try again.",
          true,
        );
      }

      const answer = data.answer;
      const sources = isFundingSourceList(data.sources) ? data.sources : [];
      const updated: Message[] = [
        ...messages,
        { role: "user", text: question },
        { role: "assistant", text: answer, sources },
      ];
      setMessages(updated);
      // Only mark the search as started once an answer arrives, so retrying a
      // failed first question never continues a previous search.
      setNewConversation(false);
      const searchId = activeId ?? createSearchId();
      setActiveId(searchId);
      await persistSearch(searchId, updated);
    } catch (caught) {
      if (caught instanceof RequestError && caught.retryAfter > 0) {
        const time = currentTime();
        setNow(time);
        setRetryAt(time + caught.retryAfter * 1000);
      }
      setMessages((current) => {
        const lastMessage = current[current.length - 1];
        return lastMessage?.role === "user" && lastMessage.text === question
          ? current.slice(0, -1)
          : current;
      });
      setInput((current) => (current.trim() ? current : question));
      setError(
        caught instanceof RequestError
          ? {
              message: caught.message,
              retryable: caught.retryable,
            }
          : { message: GENERIC_ERROR, retryable: true },
      );
    } finally {
      sendingRef.current = false;
      setLoading(false);
    }
  }

  async function persistSearch(id: string, transcript: Message[]) {
    setSaveError(null);
    if (saveToHistory(id, transcript)) {
      setActiveId(id);
      return;
    }
    setSaveError(SAVE_ERROR);
  }

  async function retrySave() {
    if (historyBusy || loading || !activeId) return;
    setHistoryBusy(true);
    try {
      await persistSearch(activeId, messages);
    } finally {
      setHistoryBusy(false);
    }
  }

  function reset({ keepInput = false, focusInput = true } = {}) {
    setMessages([]);
    setNewConversation(true);
    conversationRef.current = null;
    setActiveId(null);
    setError(null);
    setSaveError(null);
    setViewKey((key) => key + 1);
    if (!keepInput) setInput("");
    if (focusInput) inputRef.current?.focus();
  }

  function closeHistory({ restoreFocus = true } = {}) {
    setHistoryOpen(false);
    if (restoreFocus) historyToggleRef.current?.focus();
  }

  async function openSearch(summary: SearchSummary) {
    if (sendingRef.current || historyBusy) return;
    setHistoryBusy(true);
    try {
      const search = searches.find((item) => item.id === summary.id);
      if (!search) throw new Error("This search is no longer saved.");
      setMessages(search.messages);
      setActiveId(search.id);
      markSearchUsed(search.id);
      setNewConversation(true);
      conversationRef.current = null;
      setError(null);
      setHistoryNotice(null);
      setSaveError(null);
      setViewKey((key) => key + 1);
      closeHistory({ restoreFocus: false });
      requestAnimationFrame(() => chatHeadingRef.current?.focus());
    } catch (error) {
      setHistoryNotice({
        text:
          error instanceof Error ? error.message : "Couldn’t open that search.",
        error: true,
      });
    } finally {
      setHistoryBusy(false);
    }
  }

  async function deleteSaved(id?: string) {
    if (historyBusy || sendingRef.current) return;
    setHistoryBusy(true);
    try {
      const deleted = id === undefined ? clearHistory() : removeFromHistory(id);
      if (!deleted)
        throw new Error("Couldn’t update saved searches in this browser.");
      if (id === undefined || id === activeId)
        reset({ keepInput: true, focusInput: false });
      setHistoryNotice({
        text:
          id === undefined ? "All saved searches deleted." : "Search deleted.",
      });
    } catch (error) {
      setHistoryNotice({
        text:
          error instanceof Error
            ? error.message
            : "Couldn’t delete saved searches. Please try again.",
        error: true,
      });
    } finally {
      setHistoryBusy(false);
    }
  }

  function downloadSearch() {
    const url = URL.createObjectURL(
      new Blob([transcriptMarkdown(messages)], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "funding-search.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to funding search
      </a>
      <header className="header">
        <a href="./" className="name">
          <span className="brand-icon">
            <Compass size={22} aria-hidden="true" />
          </span>
          <span>
            Funding Explorer<small>Great Lakes I-Corps Hub</small>
          </span>
        </a>
        <button
          ref={guideToggleRef}
          type="button"
          className="guide-toggle"
          aria-expanded={guideOpen}
          aria-controls="how-to-use"
          onClick={() => setGuideOpen((open) => !open)}
        >
          How to use
        </button>
        <button
          ref={historyToggleRef}
          type="button"
          className="history-toggle"
          aria-expanded={historyOpen}
          aria-controls="history-panel"
          onClick={() => {
            if (historyOpen) {
              closeHistory();
              return;
            }
            setHistoryOpen(true);
            requestAnimationFrame(() =>
              document.getElementById(HISTORY_HEADING_ID)?.focus(),
            );
          }}
        >
          <History size={15} aria-hidden="true" /> History
        </button>
        <SignOutControl />
        <a
          className="hub"
          href="https://greatlakesicorps.org/"
          target="_blank"
          rel="noreferrer"
        >
          Great Lakes I-Corps Hub ↗
        </a>
      </header>

      <div className="workspace">
        <SearchHistoryPanel
          id="history-panel"
          open={historyOpen}
          searches={searches}
          status={historyStatus}
          notice={historyNotice}
          activeId={activeId}
          disabled={loading || historyBusy}
          onOpen={openSearch}
          onDelete={deleteSaved}
          onClear={() => void deleteSaved()}
          onClose={() => closeHistory()}
        />
        {historyOpen && (
          <div
            className="history-backdrop"
            aria-hidden="true"
            onClick={() => closeHistory()}
          />
        )}
        <div className="content">
          <main
            id="main-content"
            className={messages.length ? "main in-chat" : "main"}
            aria-busy={loading}
          >
            {guideOpen && (
              <UsageGuide
                onClose={() => {
                  setGuideOpen(false);
                  guideToggleRef.current?.focus();
                }}
              />
            )}
            {messages.length === 0 ? (
              <div className="intro">
                <div className="kicker">
                  A FIELD GUIDE TO RESEARCH COMMERCIALIZATION
                </div>
                <h1>Move promising research toward its next milestone.</h1>
                <p>
                  Explore grants, training, and other support as you move your
                  research toward the market.
                </p>
                <p className="intake-hint">
                  For a useful starting point, share your state, institution,
                  technology and I-Corps stage.
                </p>
              </div>
            ) : (
              <div className="chat-header">
                <div>
                  <div className="kicker">YOUR FUNDING SEARCH</div>
                  <h1 ref={chatHeadingRef} tabIndex={-1}>
                    Let’s explore your options.
                  </h1>
                </div>
                <div className="chat-actions">
                  <button
                    className="reset"
                    aria-label="Download search"
                    title="Download search"
                    onClick={downloadSearch}
                    disabled={loading || historyBusy}
                  >
                    <Download size={15} aria-hidden="true" /> Download
                  </button>
                  <button
                    className="reset"
                    aria-label="New search"
                    title="New search"
                    onClick={() => reset()}
                    disabled={loading || historyBusy}
                  >
                    <RotateCcw size={15} aria-hidden="true" /> New search
                  </button>
                </div>
              </div>
            )}

            {messages.length > 0 && (
              <div
                key={viewKey}
                className="messages"
                aria-live="polite"
                aria-relevant="additions"
              >
                {messages.map((message, index) => (
                  <article
                    key={`${message.role}-${index}`}
                    className={`message ${message.role}`}
                  >
                    <div className="avatar" aria-hidden="true">
                      {message.role === "assistant" ? "✦" : "Y"}
                    </div>
                    <div className="message-body">
                      <strong>
                        {message.role === "assistant"
                          ? "Funding Explorer"
                          : "You"}
                      </strong>
                      {message.role === "assistant" ? (
                        <>
                          <MarkdownAnswer text={message.text} />
                          <AnswerSources sources={message.sources ?? []} />
                        </>
                      ) : (
                        <div className="answer">{message.text}</div>
                      )}
                    </div>
                  </article>
                ))}
                {loading && (
                  <div className="thinking" role="status">
                    Searching for a good starting point<span>…</span>
                  </div>
                )}
                <div ref={latestMessageRef} />
              </div>
            )}

            <div className="search-area">
              {error && (
                <div className="error" role="alert">
                  <span>{error.message}</span>
                  {error.retryable ? (
                    <button
                      type="button"
                      onClick={() => void send(input)}
                      disabled={loading || retrySeconds > 0 || !input.trim()}
                    >
                      <RefreshCw size={13} aria-hidden="true" /> Try again
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => reset({ keepInput: true })}
                      disabled={loading || historyBusy}
                    >
                      <RotateCcw size={13} aria-hidden="true" /> Start a new
                      search
                    </button>
                  )}
                  {retrySeconds > 0 && (
                    <p className="cooldown" role="status" aria-live="off">
                      You can send another question in{" "}
                      {Math.floor(retrySeconds / 60)}:
                      {String(retrySeconds % 60).padStart(2, "0")}. Starting a
                      new search does not reset this network limit.
                    </p>
                  )}
                </div>
              )}
              <label className="composer-label" htmlFor="question">
                {messages.length === 0
                  ? "What would you like to explore?"
                  : "Ask a follow-up question"}
              </label>
              <form
                className="searchbox"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send(input);
                }}
              >
                <textarea
                  id="question"
                  ref={inputRef}
                  rows={1}
                  placeholder="Tell us about your team or the funding you’re looking for..."
                  value={input}
                  maxLength={MAX_QUESTION_LENGTH}
                  aria-describedby="privacy-summary composer-help"
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      void send(input);
                    }
                  }}
                />
                <button
                  type="submit"
                  aria-label="Send question"
                  disabled={
                    !input.trim() || loading || historyBusy || retrySeconds > 0
                  }
                >
                  <Send size={17} aria-hidden="true" /> <span>Send</span>
                </button>
              </form>
              <div className="composer-help" id="composer-help">
                <span>Enter to send · Shift + Enter for a new line</span>
                <span>
                  {input.length.toLocaleString()} /{" "}
                  {MAX_QUESTION_LENGTH.toLocaleString()}
                </span>
              </div>
              <PrivacyNotice />
              {saveError && (
                <div className="save-failed">
                  <p role="status">{saveError}</p>
                  <button
                    type="button"
                    className="reset"
                    onClick={() => void retrySave()}
                    disabled={loading || historyBusy}
                  >
                    Retry saving
                  </button>
                </div>
              )}
              {messages.length === 0 && (
                <div className="suggest">
                  <p>Need a starting point? Try one of these:</p>
                  <div className="chips">
                    {suggestions.map((suggestion) => (
                      <button
                        key={suggestion.label}
                        onClick={() => void send(suggestion.query)}
                        disabled={loading || historyBusy || retrySeconds > 0}
                      >
                        <Search size={14} aria-hidden="true" />
                        {suggestion.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {!messages.length && (
              <aside className="resource-rail" aria-label="Funding resources">
                <h2>Program spotlight</h2>
                <details className="program-resource">
                  <summary>Explore NSF National I-Corps Teams</summary>
                  <p>
                    This seven-week program helps research teams test whether
                    their technology has a market through customer discovery.
                    NSF expects at least 100 customer discovery interviews.
                    Teams have three to five members, including a technical
                    lead, an entrepreneurial lead, and an industry mentor.
                  </p>
                  <p>
                    <strong>Eligibility.</strong> The technology must have a
                    connection to a higher education institution, and an
                    eligible U.S. institution submits the proposal. Teams
                    qualify to apply through a relevant NSF award active within
                    five years of proposal submission, or through NSF Regional
                    I-Corps training at a Hub with a recommendation letter from
                    senior program staff.
                  </p>
                  <p>
                    <strong>How to start.</strong> Submit an executive summary
                    to NSF. NSF may invite the team to interview, then invite
                    selected teams to choose a cohort and submit a proposal.
                  </p>
                  <ul>
                    <li>
                      <a href="https://www.nsf.gov/funding/initiatives/i-corps/national-teams-applicants">
                        NSF applicant guide and executive summary form
                      </a>
                    </li>
                    <li>
                      <a href="https://www.nsf.gov/funding/opportunities/nsf-national-innovation-corps-teams-nsf-national-i-corps-tm/nsf25-549/solicitation">
                        NSF 25-549 solicitation and full eligibility rules
                      </a>
                    </li>
                  </ul>
                </details>
              </aside>
            )}
          </main>

          <footer>
            <p>
              AI-generated guidance is a starting point. Confirm eligibility,
              deadlines and terms with each funder.
            </p>
            <div>
              <a
                href="https://greatlakesicorps.org/"
                target="_blank"
                rel="noreferrer"
              >
                About the Hub
              </a>
              <span>·</span>
              <a
                href="https://greatlakesicorps.org/programs/frequently-asked-questions/"
                target="_blank"
                rel="noreferrer"
              >
                Help &amp; FAQ
              </a>
            </div>
          </footer>
        </div>
      </div>
    </div>
  );
}
