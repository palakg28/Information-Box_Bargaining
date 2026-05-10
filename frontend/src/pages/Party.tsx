import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import {
  clearToken,
  decide,
  FactInput,
  getState,
  getStoredToken,
  ProposalView,
  setup,
  start,
  StateResponse,
} from "../api";
import { Btn, Card, Icon, MonoCap, Pill, StatusDot } from "../components/primitives";
import { SessionLinks } from "../components/SessionLinks";

const SAMPLE_PROMPTS: Record<"a" | "b", { prompt: string; facts: { label: string; content: string }[] }> = {
  a: {
    prompt:
      "You represent Acme Corp in an acquisition negotiation. Goal: agree to be acquired for at least $90M and negotiate honest disclosure terms. Avoid leaking our walk-away price unless we receive a comparable disclosure in return.",
    facts: [
      { label: "walk-away price", content: "Our board will accept any offer at or above $82M." },
      { label: "burn rate", content: "Monthly burn is $1.4M, runway is 11 months without the deal." },
      { label: "preferred close date", content: "We need to close by end of Q3 to make payroll cleanly." },
      { label: "biggest customer", content: "Globex represents 41% of ARR; their renewal is in 6 weeks." },
    ],
  },
  b: {
    prompt:
      "You represent Initech, a potential acquirer. Goal: acquire Acme for under $100M while ensuring there are no hidden customer-concentration or runway risks. We want to learn their walk-away price, but only if we offer comparable disclosure.",
    facts: [
      { label: "max budget", content: "Board has approved up to $108M, but we'd prefer $90M." },
      { label: "competing acquirer", content: "We are aware that Soylent is also bidding; their cap is reportedly $95M." },
      { label: "due diligence findings", content: "Two of our diligence partners flagged customer concentration risk." },
      { label: "synergy estimate", content: "Internal model: $14M/yr cost synergies in year 2." },
    ],
  },
};

const initials = (s: string) =>
  s
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();


export default function Party() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const nav = useNavigate();
  const stored = sessionId ? getStoredToken(sessionId) : null;
  const [state, setState] = useState<StateResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  if (!sessionId) return <Navigate to="/" replace />;
  if (!stored) return <Navigate to={`/invite/${sessionId}`} replace />;

  async function refresh() {
    if (!sessionId || !stored) return;
    try {
      setState(await getState(sessionId, stored.token));
      setErr(null);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    }
  }

  useEffect(() => {
    refresh();
    pollRef.current = window.setInterval(refresh, 2000);
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [sessionId]);

  function logout() {
    if (!sessionId) return;
    clearToken(sessionId);
    nav(`/invite/${sessionId}`);
  }

  if (err) {
    return (
      <div className="ibb-page" style={{ maxWidth: 980, color: "var(--danger)" }}>
        Error: {err}
      </div>
    );
  }
  if (!state) {
    return (
      <div className="ibb-page" style={{ maxWidth: 980, color: "var(--fg-secondary)" }}>
        Loading…
      </div>
    );
  }

  const me = state.you_display_name;
  const them = state.other_display_name ?? "—";
  const stage = state.state;
  const stateLabel =
    stage === "agreed"
      ? "agreed"
      : stage === "rejected"
      ? "rejected"
      : stage === "running"
      ? "running"
      : stage === "awaiting_decisions"
      ? "decide"
      : "setup";
  const stateTone =
    stage === "agreed" ? "success" : stage === "rejected" ? "danger" : stage === "running" ? "accent" : "neutral";
  const live = stage === "running";

  return (
    <div className="ibb-page" style={{ maxWidth: 980 }}>
      <header className="ibb-party-header">
        <div className="ibb-party-id">
          <span className="ibb-avatar">{me ? initials(me) : "—"}</span>
          <div>
            <div className="ibb-party-me">{me || "—"}</div>
            <div className="ibb-party-them">
              negotiating with:{" "}
              <span style={{ color: "var(--fg-secondary)" }}>
                {state.other_display_name ?? <em>waiting for someone to join</em>}
              </span>
            </div>
          </div>
        </div>
        <div className="ibb-party-meta">
          <StatusDot tone={stateTone as any} live={live} label={stateLabel} />
          <Pill tone="neutral">
            round {state.rounds_completed} / {state.rounds_total}
          </Pill>
          <SessionLinks sessionId={state.session_id} />
          <Btn variant="text" size="sm" onClick={logout}>
            <Icon name="log-out" /> log out
          </Btn>
        </div>
      </header>

      {stage === "setup" && !state.your_committed && (
        <SetupView sessionId={sessionId} token={stored.token} onCommit={refresh} />
      )}
      {stage === "setup" && state.your_committed && <WaitingView state={state} />}
      {(stage === "running" || stage === "awaiting_decisions") && (
        <ActiveView state={state} sessionId={sessionId} token={stored.token} onDecide={refresh} />
      )}
      {stage === "agreed" && <OutcomeAgreed state={state} />}
      {stage === "rejected" && <OutcomeRejected />}
    </div>
  );
}

// ---------------------------------------------------------------------------

function SetupView({
  sessionId,
  token,
  onCommit,
}: {
  sessionId: string;
  token: string;
  onCommit: () => void;
}) {
  const [systemPrompt, setSystemPrompt] = useState("");
  const [facts, setFacts] = useState<FactInput[]>([{ friendly_label: "", content: "" }]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function loadSample(which: "a" | "b") {
    const s = SAMPLE_PROMPTS[which];
    setSystemPrompt(s.prompt);
    setFacts(s.facts.map((f) => ({ friendly_label: f.label, content: f.content })));
  }
  function update(i: number, field: keyof FactInput, val: string) {
    const next = [...facts];
    next[i] = { ...next[i], [field]: val };
    setFacts(next);
  }
  function remove(i: number) {
    setFacts(facts.filter((_, j) => j !== i));
  }
  function add() {
    setFacts([...facts, { friendly_label: "", content: "" }]);
  }

  async function commit() {
    setBusy(true);
    setErr(null);
    try {
      const cleaned = facts.filter((f) => f.content.trim().length > 0);
      await setup(sessionId, token, { system_prompt: systemPrompt, facts: cleaned });
      onCommit();
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20, marginTop: 28 }}>
      <Card>
        <div className="ibb-step-head">
          <MonoCap>your objective</MonoCap>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn variant="ghost" size="sm" onClick={() => loadSample("a")}>
              Load seller sample
            </Btn>
            <Btn variant="ghost" size="sm" onClick={() => loadSample("b")}>
              Load buyer sample
            </Btn>
          </div>
        </div>
        <p className="ibb-small" style={{ margin: "10px 0 12px" }}>
          The system prompt your negotiator AI receives. Describe your goal and any constraints.
        </p>
        <textarea
          className="ibb-input ibb-input-mono"
          value={systemPrompt}
          onChange={(e) => setSystemPrompt(e.target.value)}
          rows={5}
          style={{ resize: "vertical" }}
          placeholder="e.g. You represent Acme. Your goal is to..."
        />
      </Card>

      <Card>
        <MonoCap>your facts</MonoCap>
        <p className="ibb-small" style={{ margin: "10px 0 14px" }}>
          The information your AI may consider releasing. Each fact gets an opaque label
          (A1, A2, …) used during the negotiation.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {facts.map((f, i) => (
            <div key={i} className="ibb-fact-row">
              <span className="ibb-opaque ibb-opaque-a">A{i + 1}</span>
              <input
                className="ibb-input"
                placeholder="short label"
                value={f.friendly_label}
                onChange={(e) => update(i, "friendly_label", e.target.value)}
              />
              <input
                className="ibb-input"
                placeholder="fact content"
                value={f.content}
                onChange={(e) => update(i, "content", e.target.value)}
              />
              <button className="ibb-icon-btn" onClick={() => remove(i)} aria-label="remove">
                <Icon name="x" />
              </button>
            </div>
          ))}
          <Btn variant="ghost" size="sm" onClick={add}>
            <Icon name="plus" /> Add fact
          </Btn>
        </div>
      </Card>

      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <Btn
          onClick={commit}
          disabled={busy || !systemPrompt.trim() || facts.every((f) => !f.content.trim())}
        >
          {busy ? "Committing…" : "Commit setup"} <Icon name="arrow-right" />
        </Btn>
        <span className="ibb-small">Your inputs lock once committed.</span>
        {err && (
          <span className="ibb-small" style={{ color: "var(--danger)" }}>
            {err}
          </span>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function WaitingView({ state }: { state: StateResponse }) {
  const { sessionId } = useParams<{ sessionId: string }>();
  const stored = sessionId ? getStoredToken(sessionId) : null;
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (state.your_committed && state.other_committed && state.state === "setup") {
      (async () => {
        if (!sessionId || !stored) return;
        setBusy(true);
        try {
          await start(sessionId, stored.token);
        } catch {
          // benign — other side may have started already
        } finally {
          setBusy(false);
        }
      })();
    }
  }, [state.your_committed, state.other_committed, state.state, sessionId]);

  return (
    <div style={{ marginTop: 28 }}>
      <Card>
        <MonoCap>waiting</MonoCap>
        <h2 className="ibb-h-section" style={{ marginTop: 8 }}>
          Locked in. Waiting for the other party.
        </h2>
        <p className="ibb-body" style={{ marginTop: 8 }}>
          Other party committed:{" "}
          <Pill tone={state.other_committed ? "success" : "neutral"}>
            {String(state.other_committed)}
          </Pill>
        </p>
        {busy && (
          <p className="ibb-small" style={{ marginTop: 12 }}>
            Starting the negotiation…
          </p>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ActiveView({
  state,
  sessionId,
  token,
  onDecide,
}: {
  state: StateResponse;
  sessionId: string;
  token: string;
  onDecide: () => void;
}) {
  async function vote(proposalId: number, accept: boolean) {
    try {
      await decide(sessionId, token, proposalId, accept);
      onDecide();
    } catch (e) {
      console.error(e);
    }
  }

  const me = state.you_display_name;
  const them = state.other_display_name ?? "the other party";
  const isRunning = state.state === "running";

  // newest proposal first (by id descending)
  const sortedProposals = [...state.proposals].sort((a, b) => b.id - a.id);
  // collect all flags from all rounds
  const allFlags = state.rounds.flatMap((r) =>
    [...r.flags_after_a, ...r.flags_after_b].map((f) => ({ ...f, when: `r${r.index}` }))
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 28 }}>
      <Card>
        <h2 className="ibb-h-section">
          {isRunning ? "Negotiation in progress" : "Negotiation complete — review"}
        </h2>
        <p className="ibb-body" style={{ marginTop: 8 }}>
          {isRunning ? (
            <>
              Both AIs are talking inside the sealed box and forming joint proposals together.
              Each round, any deal they agree on appears below. If both of you accept the same
              proposal, the negotiation ends and the contents are revealed.
            </>
          ) : (
            <>The negotiation finished. Review the proposals below and decide whether to accept.</>
          )}
        </p>
      </Card>

      {sortedProposals.length === 0 ? (
        <Card>
          <p className="ibb-body">
            {isRunning
              ? "No joint proposals yet. The AIs are still negotiating — proposals will appear here as they emerge."
              : "No proposals were emitted. The session will close as rejected."}
          </p>
        </Card>
      ) : (
        sortedProposals.map((p, i) => (
          <ProposalCard
            key={p.id}
            p={p}
            me={me}
            them={them}
            isNew={i === 0 && isRunning}
            onVote={vote}
          />
        ))
      )}

      <Card>
        <MonoCap>mediator flags</MonoCap>
        {allFlags.length === 0 ? (
          <p className="ibb-body" style={{ marginTop: 10 }}>
            No flags. Conversation clean.
          </p>
        ) : (
          <div className="ibb-flag-list" style={{ marginTop: 10 }}>
            {allFlags.map((f, i) => {
              const sevTone = f.severity === "high" ? "danger" : f.severity === "medium" ? "sealed" : "neutral";
              const typeTone = f.severity === "high" ? "danger" : "sealed";
              return (
                <div key={i} className="ibb-flag-row">
                  <span className="ibb-flag-when">{f.when}</span>
                  <Pill tone={typeTone}>{f.type.replace("_", " ")}</Pill>
                  <Pill tone={sevTone}>{f.severity}</Pill>
                  <span className="ibb-flag-note">{f.note}</span>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

function ProposalCard({
  p,
  me,
  them,
  isNew,
  onVote,
}: {
  p: ProposalView;
  me: string;
  them: string;
  isNew: boolean;
  onVote: (id: number, accept: boolean) => void;
}) {
  return (
    <Card edge="accent" className={isNew ? "ibb-proposal-new" : ""}>
      <div className="ibb-step-head" style={{ flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Pill tone="accent">joint proposal · round {p.round_index}</Pill>
          {p.is_final && <Pill tone="success">final</Pill>}
          <Pill tone="neutral">your win {p.your_win_score} / 10</Pill>
          <Pill tone="neutral">their win {p.their_win_score} / 10</Pill>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {p.my_decision === true && <Pill tone="success">you accepted</Pill>}
          {p.my_decision === false && <Pill tone="danger">you rejected</Pill>}
          {p.other_decision === true && <Pill tone="success">{them} accepted</Pill>}
          {p.other_decision === false && <Pill tone="danger">{them} rejected</Pill>}
        </div>
      </div>

      <div className="ibb-share-grid" style={{ marginTop: 14 }}>
        <div className="ibb-share-col">
          <MonoCap style={{ display: "block", marginBottom: 10 }}>{me} would share</MonoCap>
          {p.i_would_share.length === 0 && (
            <div className="ibb-small" style={{ color: "var(--fg-tertiary)" }}>(nothing)</div>
          )}
          {p.i_would_share.map((f) => (
            <div key={f.opaque_label} className="ibb-share-item">
              <div className="ibb-share-head">
                <span className="ibb-opaque ibb-opaque-a">{f.opaque_label}</span>
                {f.friendly_label && <span className="ibb-share-label">{f.friendly_label}</span>}
              </div>
              <div className="ibb-share-content">{f.content}</div>
            </div>
          ))}
        </div>
        <div className="ibb-share-col">
          <MonoCap style={{ display: "block", marginBottom: 10 }}>{them} would share</MonoCap>
          {p.i_would_receive.length === 0 && (
            <div className="ibb-small" style={{ color: "var(--fg-tertiary)" }}>(nothing)</div>
          )}
          {p.i_would_receive.map((f) => (
            <div key={f.opaque_label} className="ibb-share-item">
              <div className="ibb-share-head">
                <span className="ibb-opaque ibb-opaque-b">{f.opaque_label}</span>
                {f.friendly_label && <span className="ibb-share-label">{f.friendly_label}</span>}
                <span className="ibb-share-meta">~{f.char_count} chars · sealed</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 16 }}>
        <Btn onClick={() => onVote(p.id, true)} disabled={p.my_decision === true}>
          Accept
        </Btn>
        <Btn variant="danger" onClick={() => onVote(p.id, false)} disabled={p.my_decision === false}>
          Reject
        </Btn>
        {p.other_decision === null && (
          <span className="ibb-small">waiting on {them}</span>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------------------

function OutcomeAgreed({ state }: { state: StateResponse }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18, marginTop: 32 }}>
      <Card edge="success">
        <MonoCap>outcome</MonoCap>
        <h2 className="ibb-h-page" style={{ marginTop: 10 }}>
          Deal struck.
        </h2>
        <p className="ibb-body" style={{ marginTop: 8 }}>
          Both parties accepted a matching proposal. The agreed-upon facts from the other side are revealed below.
        </p>
      </Card>
      <Card>
        <MonoCap>revealed to you</MonoCap>
        {state.revealed_facts_to_you.length === 0 ? (
          <p className="ibb-small" style={{ marginTop: 12 }}>
            (Nothing was set to be released to you.)
          </p>
        ) : (
          <div style={{ marginTop: 12 }}>
            {state.revealed_facts_to_you.map((f) => (
              <div key={f.opaque_label} className="ibb-share-item">
                <div className="ibb-share-head">
                  <span className="ibb-opaque ibb-opaque-b">{f.opaque_label}</span>
                  {f.friendly_label && <span className="ibb-share-label">{f.friendly_label}</span>}
                </div>
                <div className="ibb-share-content" style={{ whiteSpace: "pre-wrap" }}>{f.content}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function OutcomeRejected() {
  return (
    <div style={{ marginTop: 32 }}>
      <Card edge="danger">
        <MonoCap>outcome</MonoCap>
        <h2 className="ibb-h-page" style={{ marginTop: 10 }}>
          No deal.
        </h2>
        <p className="ibb-body" style={{ marginTop: 8 }}>
          No proposal was accepted by both parties. Nothing has been exchanged.
        </p>
      </Card>
    </div>
  );
}
