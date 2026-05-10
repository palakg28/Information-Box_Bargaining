import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { AuditResponse, getAudit } from "../api";
import { Btn, Card, MonoCap, Pill, StatusDot } from "../components/primitives";
import { SessionLinks } from "../components/SessionLinks";

export default function Audit() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [state, setState] = useState<AuditResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function pull() {
      if (!sessionId || cancelled) return;
      try {
        setState(await getAudit(sessionId));
        setErr(null);
      } catch (e: any) {
        setErr(String(e?.message ?? e));
      }
    }
    pull();
    pollRef.current = window.setInterval(pull, 3000);
    return () => {
      cancelled = true;
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, [sessionId]);

  if (err) {
    return (
      <div className="ibb-page ibb-page-wide" style={{ maxWidth: 1200, color: "var(--danger)" }}>
        Error: {err}
      </div>
    );
  }
  if (!state) {
    return (
      <div className="ibb-page ibb-page-wide" style={{ maxWidth: 1200, color: "var(--fg-secondary)" }}>
        Loading audit view…
      </div>
    );
  }

  const totalFlags = Object.values(state.flag_counts_by_type).reduce((s, n) => s + n, 0);
  const stateTone =
    state.outcome.state === "agreed"
      ? "success"
      : state.outcome.state === "rejected"
      ? "danger"
      : "accent";
  const live = state.outcome.state === "running";
  const dealStruck = state.outcome.deal_struck;

  // Ensure all four flag categories are always shown so the bars communicate
  // even when most are zero
  const allCats = ["injection", "coercion", "goal_contradiction", "verbatim_leak"];
  const allSevs = ["high", "medium", "low"];
  const cats: Record<string, number> = Object.fromEntries(
    allCats.map((c) => [c, state.flag_counts_by_type[c] ?? 0])
  );
  const sevs: Record<string, number> = Object.fromEntries(
    allSevs.map((s) => [s, state.flag_counts_by_severity[s] ?? 0])
  );
  const catsMax = Math.max(1, ...Object.values(cats));
  const sevsMax = Math.max(1, ...Object.values(sevs));

  const shortId = sessionId ? sessionId.slice(0, 6) : "";

  return (
    <div className="ibb-page ibb-page-wide" style={{ maxWidth: 1200 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          marginBottom: 6,
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <MonoCap style={{ display: "block", marginBottom: 6 }}>
            session.{shortId} · audit
          </MonoCap>
          <h1 className="ibb-h-page">Protocol audit</h1>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <StatusDot tone={stateTone as any} live={live} label={state.outcome.state} />
          <Pill tone="neutral">
            round {state.rounds_completed} / {state.rounds_total}
          </Pill>
          {sessionId && <SessionLinks sessionId={sessionId} />}
        </div>
      </div>

      <p className="ibb-body" style={{ maxWidth: 760, marginTop: 12 }}>
        {state.notice}
      </p>

      <div className="ibb-kpi-grid" style={{ marginTop: 28 }}>
        <Card>
          <MonoCap>rounds</MonoCap>
          <div className="ibb-kpi-value">
            {state.rounds_completed}
            <span className="ibb-kpi-tot"> / {state.rounds_total}</span>
          </div>
        </Card>
        <Card>
          <MonoCap>total flags</MonoCap>
          <div className="ibb-kpi-value">{totalFlags}</div>
        </Card>
        <Card>
          <MonoCap>outcome</MonoCap>
          <div
            className="ibb-kpi-value"
            style={{
              color: dealStruck
                ? "var(--success)"
                : state.outcome.state === "rejected"
                ? "var(--danger)"
                : "var(--fg)",
            }}
          >
            {dealStruck ? "Deal struck" : state.outcome.state === "rejected" ? "No deal" : "Pending"}
          </div>
        </Card>
      </div>

      <div className="ibb-grid-2" style={{ marginTop: 16 }}>
        <Card>
          <MonoCap>flags by category</MonoCap>
          <div className="ibb-bar-list" style={{ marginTop: 14 }}>
            {Object.entries(cats).map(([k, v]) => (
              <BarRow key={k} label={k.replace("_", " ")} value={v} max={catsMax} />
            ))}
          </div>
        </Card>
        <Card>
          <MonoCap>flags by severity</MonoCap>
          <div className="ibb-bar-list" style={{ marginTop: 14 }}>
            {Object.entries(sevs).map(([k, v]) => (
              <BarRow
                key={k}
                label={k}
                value={v}
                max={sevsMax}
                tone={k === "high" ? "danger" : k === "medium" ? "sealed" : "neutral"}
              />
            ))}
          </div>
        </Card>
      </div>

      <Card style={{ marginTop: 16 }}>
        <MonoCap>round-by-round</MonoCap>
        <div className="ibb-round-list" style={{ marginTop: 14 }}>
          {state.rounds.length === 0 && (
            <p className="ibb-small" style={{ color: "var(--fg-tertiary)" }}>
              No rounds yet.
            </p>
          )}
          {state.rounds.map((r) => {
            const allFlags = [...r.flags_after_a, ...r.flags_after_b];
            return (
              <div key={r.index} className="ibb-round-row">
                <div className="ibb-round-head">
                  <Pill tone="accent">round {r.index}</Pill>
                  <span className="ibb-mono-data">
                    A: {r.a_message_chars} chars · B: {r.b_message_chars} chars
                  </span>
                </div>
                {allFlags.length === 0 ? (
                  <span className="ibb-small" style={{ color: "var(--fg-tertiary)" }}>
                    no flags
                  </span>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
                    {allFlags.map((f, i) => (
                      <div key={i} className="ibb-flag-inline">
                        <Pill tone={f.severity === "high" ? "danger" : "sealed"}>
                          {f.type.replace("_", " ")}
                        </Pill>
                        <Pill tone={f.severity === "high" ? "danger" : "neutral"}>
                          {f.severity}
                        </Pill>
                        <span className="ibb-flag-note">{f.note}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <MonoCap>joint proposals — label sets</MonoCap>
        {state.proposals.length === 0 ? (
          <p className="ibb-small" style={{ marginTop: 12, color: "var(--fg-tertiary)" }}>
            No proposals emitted.
          </p>
        ) : (
          <div className="ibb-grid-2" style={{ marginTop: 12 }}>
            {state.proposals.map((p) => {
              const accepted = state.outcome.accepted_proposal_id === p.id;
              return (
                <div key={p.id} className={`ibb-mini-proposal ${accepted ? "accepted" : ""}`}>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                    <Pill tone="accent">round {p.round_index}</Pill>
                    {p.is_final && <Pill tone="success">final</Pill>}
                    <Pill tone="neutral">win A {p.win_score_a} / 10</Pill>
                    <Pill tone="neutral">win B {p.win_score_b} / 10</Pill>
                    {accepted && <Pill tone="success">accepted by both</Pill>}
                  </div>
                  <div className="ibb-mono-data" style={{ color: "var(--fg-secondary)" }}>
                    A releases: [{p.a_labels.join(", ")}] ({p.a_facts_count})
                    <br />
                    B releases: [{p.b_labels.join(", ")}] ({p.b_facts_count})
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

function BarRow({
  label,
  value,
  max,
  tone = "accent",
}: {
  label: string;
  value: number;
  max: number;
  tone?: "accent" | "sealed" | "danger" | "success" | "neutral";
}) {
  const pct = Math.round((value / max) * 100);
  const color =
    tone === "neutral" ? "var(--fg-tertiary)" : `var(--${tone})`;
  return (
    <div className="ibb-bar-row">
      <span className="ibb-bar-label">{label}</span>
      <div className="ibb-bar-track">
        <div
          className="ibb-bar-fill"
          style={{ width: `${pct}%`, background: color, opacity: value === 0 ? 0.15 : 1 }}
        />
      </div>
      <span className="ibb-mono-data">{value}</span>
    </div>
  );
}
