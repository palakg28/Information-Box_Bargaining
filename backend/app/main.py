from __future__ import annotations

import secrets
import logging
from collections import Counter
from typing import Optional

from fastapi import FastAPI, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session as DBSession

from .db import init_db, get_db
from .models import Session, PartyConfig, Fact, Round, Proposal, Decision
from .schemas import (
    CreateSessionRequest, CreateSessionResponse, LobbyResponse, JoinedParty,
    ClaimRequest, LoginRequest, AuthSuccess,
    SetupRequest, SetupResponse, DecideRequest,
    StateResponse, ProposalView, FlagOut, FactRevealed, FactOpaque, RoundView,
    AuditResponse, AuditRoundView, AuditProposalView, AuditOutcome,
)
from .orchestrator import start_session_thread
from .config import ROUNDS
from .auth import hash_passphrase, verify_passphrase

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("api")

app = FastAPI(title="Information-Box Bargaining")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def _startup():
    init_db()


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _new_id(prefix: str = "") -> str:
    return f"{prefix}{secrets.token_urlsafe(12)}"


def _resolve_party(db: DBSession, session_id: str, token: Optional[str]) -> PartyConfig:
    if not token:
        raise HTTPException(401, "missing X-Party-Token")
    p = db.query(PartyConfig).filter(PartyConfig.session_id == session_id, PartyConfig.token == token).first()
    if not p:
        raise HTTPException(403, "invalid party token for this session")
    return p


def _fact_by_label(facts: list[Fact], label: str) -> Optional[Fact]:
    for f in facts:
        if f.opaque_label == label:
            return f
    return None


def _render_proposal_for_viewer(
    p: Proposal,
    viewer: PartyConfig,
    other: PartyConfig,
    decisions_by_proposal: dict[int, dict[str, bool]],
    label_visibility: str,
) -> ProposalView:
    """Render a joint proposal from one viewer's perspective.
    `label_visibility` controls whether the OTHER side's friendly labels are exposed."""
    if viewer.party == "a":
        my_labels = p.party_a_facts or []
        other_labels = p.party_b_facts or []
        your_score = p.win_score_a or 0
        their_score = p.win_score_b or 0
    else:
        my_labels = p.party_b_facts or []
        other_labels = p.party_a_facts or []
        your_score = p.win_score_b or 0
        their_score = p.win_score_a or 0

    i_would_share: list[FactRevealed] = []
    for lbl in my_labels:
        f = _fact_by_label(viewer.facts, lbl)
        if f:
            i_would_share.append(FactRevealed(
                opaque_label=f.opaque_label,
                friendly_label=f.friendly_label or "",
                content=f.content,
                char_count=len(f.content or ""),
            ))
        else:
            i_would_share.append(FactRevealed(
                opaque_label=lbl, friendly_label="(unknown label)", content="", char_count=0,
            ))

    i_would_receive: list[FactOpaque] = []
    for lbl in other_labels:
        f = _fact_by_label(other.facts, lbl)
        char_count = len(f.content or "") if f else 0
        friendly = (f.friendly_label or "") if f and label_visibility == "public" else None
        i_would_receive.append(FactOpaque(
            opaque_label=lbl,
            friendly_label=friendly,
            char_count=char_count,
        ))

    decs = decisions_by_proposal.get(p.id, {})
    return ProposalView(
        id=p.id,
        round_index=p.round_index,
        is_final=p.is_final,
        your_win_score=your_score,
        their_win_score=their_score,
        justification=p.justification,
        i_would_share=i_would_share,
        i_would_receive=i_would_receive,
        my_decision=decs.get(viewer.party),
        other_decision=decs.get(other.party),
    )


# ---------------------------------------------------------------------------
# Session lifecycle: create / lobby / claim / login
# ---------------------------------------------------------------------------

@app.post("/session", response_model=CreateSessionResponse)
def create_session(body: CreateSessionRequest = CreateSessionRequest(), db: DBSession = Depends(get_db)):
    """
    Create a new session with two unclaimed party slots. Returns session_id only —
    no tokens, no passphrases. The creator shares the resulting invite URL with
    the other party; each party then joins independently.
    """
    sid = _new_id()
    s = Session(id=sid, state="setup", rounds_total=ROUNDS, label_visibility=body.label_visibility)
    db.add(s)
    db.commit()
    pa = PartyConfig(session_id=sid, party="a")
    pb = PartyConfig(session_id=sid, party="b")
    db.add_all([pa, pb])
    db.commit()
    return CreateSessionResponse(session_id=sid, rounds=ROUNDS, label_visibility=s.label_visibility)


@app.get("/session/{session_id}/lobby", response_model=LobbyResponse)
def lobby(session_id: str, db: DBSession = Depends(get_db)):
    """Public — anyone with the session_id can see how many parties have joined and their display names.
    Does NOT expose tokens, passphrases, prompts, facts, or which internal slot anyone occupies."""
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")
    claimed_parties = [p for p in s.parties if p.claimed]
    joined = [JoinedParty(display_name=p.display_name or "", committed=p.committed) for p in claimed_parties]
    return LobbyResponse(
        session_id=session_id,
        state=s.state,
        rounds_total=s.rounds_total,
        parties_total=2,
        parties_claimed=len(claimed_parties),
        is_full=len(claimed_parties) >= 2,
        label_visibility=s.label_visibility or "public",
        joined=joined,
    )


@app.post("/session/{session_id}/claim", response_model=AuthSuccess)
def claim(session_id: str, body: ClaimRequest, db: DBSession = Depends(get_db)):
    """Auto-assign the joiner to the first available internal slot. The user never picks A or B."""
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")
    if s.state != "setup":
        raise HTTPException(409, f"session is {s.state}; new joins are closed")

    name = (body.display_name or "").strip()
    if not name:
        raise HTTPException(400, "display_name is required")
    if not body.passphrase or len(body.passphrase) < 8 or not any(ch.isdigit() for ch in body.passphrase):
        raise HTTPException(400, "passphrase must be at least 8 characters and include at least one number")

    # Display names must be unique within the session so login by name is unambiguous
    if any(p.claimed and (p.display_name or "").strip().lower() == name.lower() for p in s.parties):
        raise HTTPException(409, "that name is already taken in this session — pick another or log in")

    # Pick the first unclaimed slot in deterministic order (a then b)
    open_slots = [p for p in sorted(s.parties, key=lambda x: x.party) if not p.claimed]
    if not open_slots:
        raise HTTPException(409, "this session is full")
    p = open_slots[0]

    salt, h = hash_passphrase(body.passphrase)
    p.display_name = name
    p.passphrase_salt = salt
    p.passphrase_hash = h
    p.token = _new_id(f"t{p.party}_")
    db.commit()
    return AuthSuccess(party=p.party, display_name=p.display_name, party_token=p.token)


@app.post("/session/{session_id}/login", response_model=AuthSuccess)
def login(session_id: str, body: LoginRequest, db: DBSession = Depends(get_db)):
    """Log in by display_name + passphrase. Slot identity is never exposed to the user."""
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")
    name = (body.display_name or "").strip()
    if not name:
        raise HTTPException(400, "display_name is required")
    p = next(
        (x for x in s.parties if x.claimed and (x.display_name or "").strip().lower() == name.lower()),
        None,
    )
    if p is None:
        raise HTTPException(404, "no such party in this session")
    if not verify_passphrase(body.passphrase, p.passphrase_salt or "", p.passphrase_hash or ""):
        raise HTTPException(403, "wrong passphrase")
    return AuthSuccess(party=p.party, display_name=p.display_name or "", party_token=p.token or "")


# ---------------------------------------------------------------------------
# Setup, start, state, decide (party-token authed)
# ---------------------------------------------------------------------------

@app.post("/session/{session_id}/setup", response_model=SetupResponse)
def setup(
    session_id: str,
    body: SetupRequest,
    x_party_token: Optional[str] = Header(default=None, alias="X-Party-Token"),
    db: DBSession = Depends(get_db),
):
    p = _resolve_party(db, session_id, x_party_token)
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")
    if s.state != "setup":
        raise HTTPException(409, f"session state is {s.state}, cannot edit setup")
    if p.committed:
        raise HTTPException(409, "you have already committed; setup is locked")

    p.system_prompt = body.system_prompt or ""
    for old in list(p.facts):
        db.delete(old)
    prefix = p.party.upper()
    opaque_labels: list[str] = []
    for i, f in enumerate(body.facts, start=1):
        lbl = f"{prefix}{i}"
        opaque_labels.append(lbl)
        db.add(Fact(
            party_config_id=p.id,
            opaque_label=lbl,
            friendly_label=f.friendly_label or "",
            content=f.content or "",
        ))
    p.committed = True
    db.commit()
    return SetupResponse(party=p.party, committed=True, opaque_labels=opaque_labels)


@app.post("/session/{session_id}/start")
def start(
    session_id: str,
    x_party_token: Optional[str] = Header(default=None, alias="X-Party-Token"),
    db: DBSession = Depends(get_db),
):
    _resolve_party(db, session_id, x_party_token)
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")
    if s.state == "running":
        return {"state": s.state, "note": "already running"}
    if s.state != "setup":
        raise HTTPException(409, f"session state is {s.state}; cannot start")
    if not all(p.claimed for p in s.parties):
        raise HTTPException(409, "both slots must be claimed before starting")
    if not all(p.committed for p in s.parties):
        raise HTTPException(409, "both parties must commit before starting")
    if len(s.parties) < 2:
        raise HTTPException(409, "session is missing a party")
    s.state = "running"
    db.commit()
    start_session_thread(session_id)
    return {"state": "running"}


@app.get("/session/{session_id}/state", response_model=StateResponse)
def state(
    session_id: str,
    x_party_token: Optional[str] = Header(default=None, alias="X-Party-Token"),
    db: DBSession = Depends(get_db),
):
    me = _resolve_party(db, session_id, x_party_token)
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")
    other = next((p for p in s.parties if p.party != me.party), None)
    if other is None:
        raise HTTPException(500, "missing counterparty")

    rounds_view = [
        RoundView(
            index=r.index,
            flags_after_a=[FlagOut(**f) for f in (r.mediator_flags_after_a or [])],
            flags_after_b=[FlagOut(**f) for f in (r.mediator_flags_after_b or [])],
            a_spoke=bool(r.negotiator_a_message),
            b_spoke=bool(r.negotiator_b_message),
        )
        for r in sorted(s.rounds, key=lambda x: x.index)
    ]

    decisions_by_proposal: dict[int, dict[str, bool]] = {}
    for d in s.decisions:
        decisions_by_proposal.setdefault(d.proposal_id, {})[d.party] = d.accept

    label_vis = s.label_visibility or "public"
    proposals_view: list[ProposalView] = []
    # Surface proposals during running, awaiting_decisions, agreed, rejected
    if s.state != "setup":
        for p in sorted(s.proposals, key=lambda x: x.id):
            proposals_view.append(_render_proposal_for_viewer(p, me, other, decisions_by_proposal, label_vis))

    revealed: list[FactRevealed] = []
    if s.state == "agreed":
        agreed_proposal = _find_agreed_proposal(s)
        if agreed_proposal is not None:
            other_labels_to_release = _other_labels_in_proposal(agreed_proposal, viewer=me)
            for lbl in other_labels_to_release:
                f = _fact_by_label(other.facts, lbl)
                if f:
                    revealed.append(FactRevealed(
                        opaque_label=f.opaque_label,
                        friendly_label=f.friendly_label or "",
                        content=f.content,
                        char_count=len(f.content or ""),
                    ))

    return StateResponse(
        session_id=session_id,
        state=s.state,
        rounds_total=s.rounds_total,
        rounds_completed=s.rounds_completed,
        you_are=me.party,
        you_display_name=me.display_name or "",
        other_display_name=(other.display_name if other.claimed else None),
        your_committed=me.committed,
        other_committed=other.committed,
        label_visibility=label_vis,
        rounds=rounds_view,
        proposals=proposals_view,
        error=s.error,
        revealed_facts_to_you=revealed,
    )


@app.post("/session/{session_id}/decide")
def decide(
    session_id: str,
    body: DecideRequest,
    x_party_token: Optional[str] = Header(default=None, alias="X-Party-Token"),
    db: DBSession = Depends(get_db),
):
    """Accept or reject any proposal. Allowed during running OR awaiting_decisions
    so parties can act on draft proposals mid-negotiation. Mutual accept on any
    proposal closes the deal immediately and signals the orchestrator to stop."""
    me = _resolve_party(db, session_id, x_party_token)
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")
    if s.state not in ("running", "awaiting_decisions"):
        raise HTTPException(409, f"cannot decide in state {s.state}")

    p = next((pr for pr in s.proposals if pr.id == body.proposal_id), None)
    if p is None:
        raise HTTPException(404, "proposal not found")

    existing = next((d for d in s.decisions if d.party == me.party and d.proposal_id == p.id), None)
    if existing:
        existing.accept = body.accept
    else:
        db.add(Decision(session_id=session_id, party=me.party, proposal_id=p.id, accept=body.accept))
    db.commit()

    _check_for_live_deal(db, s)
    db.commit()
    return {"state": s.state}


# ---------------------------------------------------------------------------
# Deal evaluation
# ---------------------------------------------------------------------------

def _find_agreed_proposal(s: Session) -> Optional[Proposal]:
    """Any proposal where BOTH parties said accept. If multiple, pick the one with the
    highest combined win-score (ties broken by most-recent)."""
    parties = {p.party for p in s.parties}
    best: Optional[Proposal] = None
    best_combined = -1
    for prop in sorted(s.proposals, key=lambda x: x.id):
        decs = {d.party: d.accept for d in s.decisions if d.proposal_id == prop.id}
        if decs.keys() != parties:
            continue
        if all(decs.values()):
            combined = (prop.win_score_a or 0) + (prop.win_score_b or 0)
            if combined >= best_combined:
                best = prop
                best_combined = combined
    return best


def _other_labels_in_proposal(p: Proposal, viewer: PartyConfig) -> list[str]:
    """Labels in the OTHER party's space within proposal p, from viewer's perspective."""
    if viewer.party == "a":
        return list(p.party_b_facts or [])
    return list(p.party_a_facts or [])


def _check_for_live_deal(db: DBSession, s: Session) -> None:
    """If both parties have accepted any proposal, transition state to agreed.
    If we're already in awaiting_decisions and every proposal has been decided
    by both parties with no mutual accept, transition to rejected."""
    if s.state in ("agreed", "rejected"):
        return
    agreed = _find_agreed_proposal(s)
    if agreed is not None:
        s.state = "agreed"
        return
    if s.state == "awaiting_decisions":
        # Reject only if every proposal has been decided by both parties (with no mutual accept)
        parties = {p.party for p in s.parties}
        all_decided = all(
            {d.party for d in s.decisions if d.proposal_id == prop.id} == parties
            for prop in s.proposals
        )
        if s.proposals and all_decided:
            s.state = "rejected"


# ---------------------------------------------------------------------------
# Audit view (option 3): protocol metadata only.
#   - No transcript (only message length in chars)
#   - No fact contents (only opaque labels and counts)
#   - No proposal justifications (only label sets and win-scores)
#   - Public — but useless for spying. Useful for verifying protocol integrity.
# ---------------------------------------------------------------------------

@app.get("/audit/{session_id}", response_model=AuditResponse)
def audit(session_id: str, db: DBSession = Depends(get_db)):
    s = db.get(Session, session_id)
    if s is None:
        raise HTTPException(404, "session not found")

    rounds_view = [
        AuditRoundView(
            index=r.index,
            a_spoke=bool(r.negotiator_a_message),
            b_spoke=bool(r.negotiator_b_message),
            a_message_chars=len(r.negotiator_a_message or ""),
            b_message_chars=len(r.negotiator_b_message or ""),
            flags_after_a=[FlagOut(**f) for f in (r.mediator_flags_after_a or [])],
            flags_after_b=[FlagOut(**f) for f in (r.mediator_flags_after_b or [])],
        )
        for r in sorted(s.rounds, key=lambda x: x.index)
    ]

    by_type = Counter()
    by_severity = Counter()
    for r in s.rounds:
        for f in (r.mediator_flags_after_a or []) + (r.mediator_flags_after_b or []):
            by_type[f.get("type", "?")] += 1
            by_severity[f.get("severity", "?")] += 1

    proposals_view = [
        AuditProposalView(
            id=p.id,
            round_index=p.round_index,
            is_final=p.is_final,
            a_facts_count=len(p.party_a_facts or []),
            b_facts_count=len(p.party_b_facts or []),
            a_labels=list(p.party_a_facts or []),
            b_labels=list(p.party_b_facts or []),
            win_score_a=p.win_score_a or 0,
            win_score_b=p.win_score_b or 0,
        )
        for p in s.proposals
    ]

    agreed = _find_agreed_proposal(s) if s.state == "agreed" else None
    a_dec = b_dec = None
    if agreed is not None:
        a_d = next((d for d in s.decisions if d.proposal_id == agreed.id and d.party == "a"), None)
        b_d = next((d for d in s.decisions if d.proposal_id == agreed.id and d.party == "b"), None)
        a_dec = a_d.accept if a_d else None
        b_dec = b_d.accept if b_d else None

    return AuditResponse(
        session_id=session_id,
        state=s.state,
        rounds_total=s.rounds_total,
        rounds_completed=s.rounds_completed,
        flag_counts_by_type=dict(by_type),
        flag_counts_by_severity=dict(by_severity),
        rounds=rounds_view,
        proposals=proposals_view,
        outcome=AuditOutcome(
            state=s.state,
            deal_struck=(s.state == "agreed"),
            accepted_proposal_id=agreed.id if agreed else None,
            a_decision=a_dec,
            b_decision=b_dec,
        ),
    )


@app.get("/health")
def health():
    return {"ok": True}
