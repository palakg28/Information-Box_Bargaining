import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getLobby, LobbyResponse } from "../api";
import { Btn, Card, MonoCap, Pill, Icon, Logo } from "../components/primitives";

export default function Session() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const nav = useNavigate();
  const [lobby, setLobby] = useState<LobbyResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    async function pull() {
      try {
        const lb = await getLobby(sessionId!);
        if (!cancelled) setLobby(lb);
      } catch (e: any) {
        if (!cancelled) setErr(String(e?.message ?? e));
      }
    }
    pull();
    const t = window.setInterval(pull, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [sessionId]);

  function copy(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const inviteUrl = sessionId ? `${origin}/invite/${sessionId}` : "";
  const auditUrl = sessionId ? `${origin}/audit/${sessionId}` : "";
  const shortId = sessionId ? sessionId.slice(0, 6) : "";

  return (
    <div className="ibb-page" style={{ maxWidth: 1200 }}>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          marginBottom: 24,
          flexWrap: "wrap",
        }}
      >
        <button
          onClick={() => nav("/")}
          style={{
            background: "transparent",
            border: 0,
            padding: 0,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
          }}
          title="Back to home"
        >
          <Logo size={22} withWord={false} />
        </button>
        <MonoCap>session.{shortId}</MonoCap>
        {lobby && (
          <Pill tone={lobby.label_visibility === "public" ? "accent" : "sealed"}>
            {lobby.label_visibility} labels
          </Pill>
        )}
        {lobby && (
          <Pill tone={lobby.is_full ? "sealed" : "neutral"}>
            {lobby.parties_claimed} / {lobby.parties_total} joined
          </Pill>
        )}
      </header>

      <h1 className="ibb-h-page" style={{ marginBottom: 6 }}>
        Session created
      </h1>
      <p className="ibb-body" style={{ maxWidth: 540, marginBottom: 24 }}>
        Three things to do next.
      </p>

      {err && (
        <p className="ibb-small" style={{ color: "var(--danger)", marginBottom: 12 }}>
          {err}
        </p>
      )}

      <div className="ibb-grid-3col">
        <Card>
          <MonoCap>step 1 — join now</MonoCap>
          <p className="ibb-body" style={{ margin: "10px 0 14px", flex: 1 }}>
            Open the join page yourself first to set your party name and passphrase.
          </p>
          <div>
            <Btn onClick={() => nav(`/invite/${sessionId}`)}>
              Join now <Icon name="arrow-right" />
            </Btn>
          </div>
        </Card>

        <Card>
          <MonoCap>step 2 — invite the other party</MonoCap>
          <p className="ibb-body" style={{ margin: "10px 0 12px" }}>
            Send this link. The session is full once two parties have joined.
          </p>
          <div className="ibb-url" style={{ marginBottom: 12, flex: 1 }}>
            {inviteUrl}
          </div>
          <div>
            <Btn variant="ghost" onClick={() => copy("invite", inviteUrl)}>
              <Icon name={copiedKey === "invite" ? "check" : "copy"} />{" "}
              {copiedKey === "invite" ? "Copied" : "Copy invite link"}
            </Btn>
          </div>
        </Card>

        <Card>
          <MonoCap>step 3 — public audit URL</MonoCap>
          <div className="ibb-url ibb-url-amber" style={{ marginTop: 10, marginBottom: 10 }}>
            {auditUrl}
          </div>
          <p className="ibb-small" style={{ marginBottom: 12, flex: 1 }}>
            Round counts, mediator flags, label sets, and outcome.
            Does not show transcripts, fact contents, justifications, or party names.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Btn variant="ghost" onClick={() => copy("audit", auditUrl)}>
              <Icon name={copiedKey === "audit" ? "check" : "copy"} />{" "}
              {copiedKey === "audit" ? "Copied" : "Copy audit link"}
            </Btn>
            <Btn variant="text" onClick={() => window.open(auditUrl, "_blank")}>
              Open <Icon name="arrow-right" />
            </Btn>
          </div>
        </Card>
      </div>
    </div>
  );
}
