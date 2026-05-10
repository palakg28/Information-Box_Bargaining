import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  claim,
  getLobby,
  getStoredToken,
  login,
  LobbyResponse,
  storeToken,
} from "../api";
import { Btn, Card, Icon, Input, MonoCap, Pill, Tabs } from "../components/primitives";
import { SessionLinks } from "../components/SessionLinks";

type Mode = "join" | "login";

export default function Invite() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const nav = useNavigate();
  const [lobby, setLobby] = useState<LobbyResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [mode, setMode] = useState<Mode>("join");

  useEffect(() => {
    if (!sessionId) return;
    const existing = getStoredToken(sessionId);
    if (existing) nav(`/p/${sessionId}`, { replace: true });
  }, [sessionId, nav]);

  async function refresh() {
    if (!sessionId) return;
    try {
      const lb = await getLobby(sessionId);
      setLobby(lb);
      if (lb.is_full && mode === "join") setMode("login");
    } catch (e: any) {
      setErr(String(e?.message ?? e));
    }
  }

  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, 3000);
    return () => window.clearInterval(t);
  }, [sessionId]);

  const passLong = pass.length >= 8;
  const passNum = /\d/.test(pass);
  const ok =
    !!name.trim() && (mode === "login" ? pass.length > 0 : passLong && passNum) && !busy;

  async function submit() {
    if (!sessionId) return;
    setBusy(true);
    setErr(null);
    try {
      const auth =
        mode === "join"
          ? await claim(sessionId, name.trim(), pass)
          : await login(sessionId, name.trim(), pass);
      storeToken(sessionId, auth);
      nav(`/p/${sessionId}`);
    } catch (e: any) {
      setErr(humanError(String(e?.message ?? e)));
    } finally {
      setBusy(false);
    }
  }

  if (err && !lobby) {
    return (
      <div className="ibb-page" style={{ maxWidth: 600, color: "var(--danger)" }}>
        Error: {err}
      </div>
    );
  }
  if (!lobby) {
    return (
      <div className="ibb-page" style={{ maxWidth: 600, color: "var(--fg-secondary)" }}>
        Loading…
      </div>
    );
  }

  const shortId = sessionId ? sessionId.slice(0, 6) : "";
  const initials = (s: string) =>
    s
      .split(/\s+/)
      .map((p) => p[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

  return (
    <div className="ibb-page" style={{ maxWidth: 1080 }}>
      <header
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 14,
          marginBottom: 20,
          flexWrap: "wrap",
        }}
      >
        <div>
          <MonoCap style={{ display: "block", marginBottom: 6 }}>
            session.{shortId} · {mode}
          </MonoCap>
          <h1 className="ibb-h-page" style={{ margin: 0 }}>Set up your party</h1>
          <p className="ibb-body" style={{ marginTop: 6, maxWidth: 540 }}>
            Pick a display name and a passphrase. You'll use the passphrase to log back in if you close the tab.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <Pill tone={lobby.label_visibility === "public" ? "accent" : "sealed"}>
            {lobby.label_visibility} labels
          </Pill>
          <Pill tone={lobby.is_full ? "sealed" : "neutral"}>
            {lobby.parties_claimed} / {lobby.parties_total} joined
          </Pill>
          {sessionId && <SessionLinks sessionId={sessionId} />}
        </div>
      </header>

      <div className="ibb-grid-2col">
        <Card>
          <MonoCap>session status</MonoCap>
          <p className="ibb-small" style={{ marginTop: 10 }}>
            {lobby.label_visibility === "public"
              ? 'Public labels — friendly fact labels will be visible to both parties in proposals. Contents stay sealed until accepted.'
              : "Private labels — the other party only sees that a fact exists. They learn nothing about its subject."}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 14 }}>
            {lobby.joined.map((p, i) => (
              <div key={i} className="ibb-roster-row">
                <span className="ibb-avatar">{initials(p.display_name)}</span>
                <span className="ibb-roster-name">{p.display_name}</span>
                {p.committed ? (
                  <Pill tone="success">setup committed</Pill>
                ) : (
                  <Pill tone="neutral">joined</Pill>
                )}
              </div>
            ))}
            {Array.from({ length: lobby.parties_total - lobby.parties_claimed }).map((_, i) => (
              <div key={`empty-${i}`} className="ibb-roster-row ibb-roster-empty">
                <span className="ibb-avatar ibb-avatar-empty">—</span>
                <span className="ibb-roster-name" style={{ color: "var(--fg-tertiary)" }}>
                  open slot
                </span>
              </div>
            ))}
          </div>
          {lobby.is_full && mode === "join" && (
            <p className="ibb-small" style={{ color: "var(--sealed)", marginTop: 12 }}>
              This session is full. If you're one of the joined parties, switch to log in.
            </p>
          )}
        </Card>

        <Card>
          <Tabs<Mode>
            tabs={[
              { value: "join", label: "Join as new party" },
              { value: "login", label: "Log in to existing" },
            ]}
            value={mode}
            onChange={(v) => {
              setMode(v);
              setErr(null);
            }}
          />

          <div style={{ marginTop: 18 }}>
            <label className="ibb-label">Your party name</label>
            <Input value={name} onChange={setName} placeholder="e.g. Acme Corp" />
          </div>

          <div style={{ marginTop: 14 }}>
            <label className="ibb-label">Passphrase</label>
            <Input
              type={showPass ? "text" : "password"}
              value={pass}
              onChange={setPass}
              mono
              placeholder={mode === "join" ? "min 8 characters, include a number" : "enter your passphrase"}
              onKeyDown={(e) => {
                if (e.key === "Enter" && ok) submit();
              }}
              suffix={
                <button
                  type="button"
                  className="ibb-input-suffix"
                  onClick={() => setShowPass((v) => !v)}
                  tabIndex={-1}
                >
                  <Icon name={showPass ? "eye-off" : "eye"} />
                </button>
              }
            />
            {mode === "join" && (
              <ul className="ibb-checklist">
                <li className={passLong ? "ok" : ""}>
                  <span className="m">{passLong ? "✓" : "·"}</span> at least 8 characters
                </li>
                <li className={passNum ? "ok" : ""}>
                  <span className="m">{passNum ? "✓" : "·"}</span> contains at least one number
                </li>
                <li>
                  <span className="m">·</span> no recovery — keep this somewhere safe
                </li>
              </ul>
            )}
          </div>

          <div style={{ marginTop: 18, display: "flex", gap: 12, alignItems: "center" }}>
            <Btn onClick={submit} disabled={!ok}>
              {busy ? "…" : mode === "join" ? "Join session" : "Log in"} <Icon name="arrow-right" />
            </Btn>
            <Btn variant="text" onClick={() => nav("/")}>
              <Icon name="arrow-left" /> Back
            </Btn>
            {err && (
              <span className="ibb-small" style={{ color: "var(--danger)" }}>
                {err}
              </span>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function humanError(s: string): string {
  try {
    const j = JSON.parse(s);
    if (j?.detail) return String(j.detail);
  } catch {}
  return s;
}
