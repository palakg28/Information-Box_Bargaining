export type FactInput = { friendly_label: string; content: string };

export type FactRevealed = {
  opaque_label: string;
  friendly_label: string;
  content: string;
  char_count: number;
};

export type FactOpaque = {
  opaque_label: string;
  friendly_label: string | null;  // null when session is in private label mode
  char_count: number;
};
export type Flag = { type: string; severity: string; note: string };

export type ProposalView = {
  id: number;
  round_index: number;
  is_final: boolean;
  your_win_score: number;
  their_win_score: number;
  justification: string;
  i_would_share: FactRevealed[];
  i_would_receive: FactOpaque[];
  my_decision: boolean | null;
  other_decision: boolean | null;
};

export type RoundView = {
  index: number;
  flags_after_a: Flag[];
  flags_after_b: Flag[];
  a_spoke: boolean;
  b_spoke: boolean;
};

export type StateResponse = {
  session_id: string;
  state: "setup" | "running" | "awaiting_decisions" | "agreed" | "rejected" | "expired";
  rounds_total: number;
  rounds_completed: number;
  you_are: "a" | "b";
  you_display_name: string;
  other_display_name: string | null;
  your_committed: boolean;
  other_committed: boolean;
  label_visibility: "public" | "private";
  rounds: RoundView[];
  proposals: ProposalView[];
  error: string | null;
  revealed_facts_to_you: FactRevealed[];
};

export type JoinedParty = {
  display_name: string;
  committed: boolean;
};

export type LobbyResponse = {
  session_id: string;
  state: string;
  rounds_total: number;
  parties_total: number;
  parties_claimed: number;
  is_full: boolean;
  label_visibility: "public" | "private";
  joined: JoinedParty[];
};

export type AuthSuccess = {
  party: "a" | "b";
  display_name: string;
  party_token: string;
};

export type AuditRound = {
  index: number;
  a_spoke: boolean;
  b_spoke: boolean;
  a_message_chars: number;
  b_message_chars: number;
  flags_after_a: Flag[];
  flags_after_b: Flag[];
};

export type AuditProposal = {
  id: number;
  round_index: number;
  is_final: boolean;
  a_facts_count: number;
  b_facts_count: number;
  a_labels: string[];
  b_labels: string[];
  win_score_a: number;
  win_score_b: number;
};

export type AuditResponse = {
  session_id: string;
  state: string;
  rounds_total: number;
  rounds_completed: number;
  flag_counts_by_type: Record<string, number>;
  flag_counts_by_severity: Record<string, number>;
  rounds: AuditRound[];
  proposals: AuditProposal[];
  outcome: {
    state: string;
    deal_struck: boolean;
    accepted_proposal_id: number | null;
    a_decision: boolean | null;
    b_decision: boolean | null;
  };
  notice: string;
};

const BASE = "/api";

// ---- Token storage (localStorage, scoped per session) ----

export function tokenKey(sessionId: string) {
  return `ibb:token:${sessionId}`;
}
export function getStoredToken(sessionId: string): { token: string; party: "a" | "b"; display_name: string } | null {
  try {
    const raw = localStorage.getItem(tokenKey(sessionId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function storeToken(sessionId: string, auth: AuthSuccess) {
  localStorage.setItem(
    tokenKey(sessionId),
    JSON.stringify({ token: auth.party_token, party: auth.party, display_name: auth.display_name })
  );
}
export function clearToken(sessionId: string) {
  localStorage.removeItem(tokenKey(sessionId));
}

// ---- API calls ----

export async function createSession(
  labelVisibility: "public" | "private" = "public"
): Promise<{ session_id: string; rounds: number; label_visibility: "public" | "private" }> {
  const r = await fetch(`${BASE}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ label_visibility: labelVisibility }),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getLobby(sessionId: string): Promise<LobbyResponse> {
  const r = await fetch(`${BASE}/session/${sessionId}/lobby`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function claim(
  sessionId: string,
  display_name: string,
  passphrase: string
): Promise<AuthSuccess> {
  const r = await fetch(`${BASE}/session/${sessionId}/claim`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ display_name, passphrase }),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function login(sessionId: string, display_name: string, passphrase: string): Promise<AuthSuccess> {
  const r = await fetch(`${BASE}/session/${sessionId}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ display_name, passphrase }),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function setup(
  sessionId: string,
  token: string,
  body: { system_prompt: string; facts: FactInput[] }
): Promise<{ party: "a" | "b"; committed: boolean; opaque_labels: string[] }> {
  const r = await fetch(`${BASE}/session/${sessionId}/setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Party-Token": token },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function start(sessionId: string, token: string): Promise<{ state: string }> {
  const r = await fetch(`${BASE}/session/${sessionId}/start`, {
    method: "POST",
    headers: { "X-Party-Token": token },
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getState(sessionId: string, token: string): Promise<StateResponse> {
  const r = await fetch(`${BASE}/session/${sessionId}/state`, {
    headers: { "X-Party-Token": token },
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function decide(
  sessionId: string,
  token: string,
  proposalId: number,
  accept: boolean
): Promise<{ state: string }> {
  const r = await fetch(`${BASE}/session/${sessionId}/decide`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Party-Token": token },
    body: JSON.stringify({ proposal_id: proposalId, accept }),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getAudit(sessionId: string): Promise<AuditResponse> {
  const r = await fetch(`${BASE}/audit/${sessionId}`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
