from pydantic import BaseModel, Field
from typing import Optional, Literal


# ---------------------------------------------------------------------------
# Session creation & lobby
# ---------------------------------------------------------------------------

class CreateSessionRequest(BaseModel):
    label_visibility: Literal["public", "private"] = "public"


class CreateSessionResponse(BaseModel):
    session_id: str
    rounds: int
    label_visibility: Literal["public", "private"]


class JoinedParty(BaseModel):
    display_name: str
    committed: bool


class LobbyResponse(BaseModel):
    session_id: str
    state: str
    rounds_total: int
    parties_total: int = 2
    parties_claimed: int
    is_full: bool
    label_visibility: Literal["public", "private"]
    joined: list[JoinedParty]  # only display names + committed flag — no slot identity


class ClaimRequest(BaseModel):
    display_name: str
    passphrase: str


class LoginRequest(BaseModel):
    display_name: str
    passphrase: str


class AuthSuccess(BaseModel):
    party: Literal["a", "b"]
    display_name: str
    party_token: str


# ---------------------------------------------------------------------------
# Setup & decisions
# ---------------------------------------------------------------------------

class FactInput(BaseModel):
    friendly_label: str = ""
    content: str


class SetupRequest(BaseModel):
    system_prompt: str
    facts: list[FactInput]


class SetupResponse(BaseModel):
    party: Literal["a", "b"]
    committed: bool
    opaque_labels: list[str]


class DecideRequest(BaseModel):
    proposal_id: int
    accept: bool


# ---------------------------------------------------------------------------
# Party-facing state
# ---------------------------------------------------------------------------

class FlagOut(BaseModel):
    type: str
    severity: str
    note: str


class FactRevealed(BaseModel):
    """A fact whose content the viewer is allowed to see."""
    opaque_label: str
    friendly_label: str
    content: str
    char_count: int


class FactOpaque(BaseModel):
    """A fact the viewer is NOT allowed to see — only label(s) + length.
    friendly_label is populated only if the session is set to 'public' label visibility."""
    opaque_label: str
    friendly_label: Optional[str] = None
    char_count: int


class ProposalView(BaseModel):
    """A joint proposal both AIs agreed to surface, rendered from one viewer's perspective."""
    id: int
    round_index: int
    is_final: bool
    your_win_score: int  # what your negotiator thought of this for you
    their_win_score: int  # what the other negotiator thought of this for themselves
    justification: str
    i_would_share: list[FactRevealed]
    i_would_receive: list[FactOpaque]
    my_decision: Optional[bool] = None
    other_decision: Optional[bool] = None


class RoundView(BaseModel):
    index: int
    flags_after_a: list[FlagOut]
    flags_after_b: list[FlagOut]
    a_spoke: bool
    b_spoke: bool


class StateResponse(BaseModel):
    session_id: str
    state: str
    rounds_total: int
    rounds_completed: int
    you_are: Literal["a", "b"]
    you_display_name: str
    other_display_name: Optional[str] = None
    your_committed: bool
    other_committed: bool
    label_visibility: Literal["public", "private"]
    rounds: list[RoundView]
    proposals: list[ProposalView]
    error: Optional[str] = None
    revealed_facts_to_you: list[FactRevealed] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Audit view (option 3): no transcript, no contents, only protocol metadata.
# ---------------------------------------------------------------------------

class AuditRoundView(BaseModel):
    index: int
    a_spoke: bool
    b_spoke: bool
    a_message_chars: int  # length of negotiator A's message — not contents
    b_message_chars: int
    flags_after_a: list[FlagOut]
    flags_after_b: list[FlagOut]


class AuditProposalView(BaseModel):
    id: int
    round_index: int
    is_final: bool
    a_facts_count: int
    b_facts_count: int
    a_labels: list[str]  # opaque labels are not secret — they're auto-generated
    b_labels: list[str]
    win_score_a: int
    win_score_b: int
    # Crucially: NO justification text, NO message contents


class AuditOutcome(BaseModel):
    state: str
    deal_struck: bool
    accepted_proposal_id: Optional[int] = None
    a_decision: Optional[bool] = None  # what A decided about the live deal proposal
    b_decision: Optional[bool] = None


class AuditResponse(BaseModel):
    session_id: str
    state: str
    rounds_total: int
    rounds_completed: int
    flag_counts_by_type: dict[str, int]
    flag_counts_by_severity: dict[str, int]
    rounds: list[AuditRoundView]
    proposals: list[AuditProposalView]
    outcome: AuditOutcome
    notice: str = (
        "Audit view: shows only protocol metadata. "
        "No fact contents, no negotiator transcripts, no justifications are exposed here."
    )
