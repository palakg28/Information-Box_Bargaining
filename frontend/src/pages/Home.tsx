import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { createSession } from "../api";
import { Btn, Card, MonoCap, Icon, Logo } from "../components/primitives";
import { SealedBoxDiagram } from "../components/SealedBoxDiagram";

type LabelVisibility = "public" | "private";

export default function Home() {
  const nav = useNavigate();
  const [labelVisibility, setLabelVisibility] = useState<LabelVisibility>("public");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setErr(null);
    try {
      const r = await createSession(labelVisibility);
      nav(`/session/${r.session_id}`);
    } catch (e: any) {
      setErr(String(e?.message ?? e));
      setBusy(false);
    }
  }

  return (
    <div className="ibb-page" style={{ maxWidth: 1200 }}>
      {/* Hero — split column: refined headline left, illustration right */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(340px, 1.05fr) minmax(320px, 1fr)",
          gap: 56,
          alignItems: "center",
          marginBottom: 40,
        }}
        className="ibb-hero-grid"
      >
        <header className="ibb-hero" style={{ alignItems: "flex-start" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <Logo size={26} withWord={false} />
            <span className="ibb-mono-cap" style={{ color: "var(--fg-tertiary)" }}>
              Information-Box Bargaining
            </span>
          </div>

          <h1
            className="ibb-h-hero"
            style={{
              fontSize: "clamp(36px, 4.6vw, 52px)",
              lineHeight: 1.06,
              letterSpacing: "-0.025em",
              margin: "10px 0 0",
              maxWidth: 520,
            }}
          >
            Secure Information-Box Bargaining
          </h1>

          <p
            className="ibb-body"
            style={{
              maxWidth: 500,
              fontSize: 16,
              lineHeight: 1.65,
              marginTop: 16,
              color: "var(--fg-secondary)",
            }}
          >
            Exchange sensitive negotiation signals through sealed AI proxies.
            Only mutually approved information is released, with every step
            designed for auditability, privacy, and human control.
          </p>

          <div
            style={{
              display: "flex",
              gap: 18,
              marginTop: 22,
              flexWrap: "wrap",
              alignItems: "center",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 500,
                color: "var(--fg-secondary)",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: "var(--accent)",
                }}
              />
              Sealed by design
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 500,
                color: "var(--fg-secondary)",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: "var(--success)",
                }}
              />
              Human-approved release
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                fontWeight: 500,
                color: "var(--fg-secondary)",
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  background: "var(--fg-tertiary)",
                }}
              />
              Audit-grade transparency
            </span>
          </div>
        </header>

        <div style={{ display: "flex", justifyContent: "center" }}>
          <SealedBoxDiagram size={520} />
        </div>
      </div>

      <Card style={{ marginTop: 8, padding: 28 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6, flexWrap: "wrap", gap: 12 }}>
          <div>
            <MonoCap>new session</MonoCap>
            <h2 className="ibb-h-section" style={{ marginTop: 8 }}>
              Initialize a sealed-box session
            </h2>
          </div>
          <span className="ibb-small" style={{ color: "var(--fg-tertiary)" }}>
            Step 1 of 3 · Session configuration
          </span>
        </div>

        <div style={{ marginTop: 18, marginBottom: 22 }}>
          <label className="ibb-label" style={{ marginBottom: 12 }}>
            Fact label visibility
          </label>
          <div className="ibb-segment">
            {(
              [
                {
                  v: "public" as const,
                  t: "Public labels",
                  c: "Both parties see each fact's friendly label in proposals. Contents stay sealed until both accept.",
                  modifier: "ibb-segment-public",
                },
                {
                  v: "private" as const,
                  t: "Private labels",
                  c: "The other party only sees that a fact exists. They learn nothing about its subject.",
                  modifier: "ibb-segment-private",
                },
              ]
            ).map((opt) => {
              const active = labelVisibility === opt.v;
              return (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setLabelVisibility(opt.v)}
                  className={`ibb-segment-opt ${opt.modifier} ${active ? "active" : ""}`}
                >
                  <span className="ibb-segment-title">{opt.t}</span>
                  <span className="ibb-segment-caption">{opt.c}</span>
                </button>
              );
            })}
          </div>
        </div>

        <Btn onClick={go} disabled={busy}>
          {busy ? "Initializing…" : "Initialize session"} <Icon name="arrow-right" />
        </Btn>
        {err && (
          <p className="ibb-small" style={{ color: "var(--danger)", marginTop: 12 }}>
            {err}
          </p>
        )}
      </Card>

      <style>{`
        @media (max-width: 920px) {
          .ibb-hero-grid {
            grid-template-columns: 1fr !important;
            gap: 28px !important;
          }
        }
      `}</style>
    </div>
  );
}
