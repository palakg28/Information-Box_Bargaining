"""
Orchestrator: runs the joint-proposal protocol for one session.

Per round:
  1. Negotiator A speaks (free conversation, omniscient about both parties' facts).
  2. Negotiator B speaks.
  3. Synthesizer reads the round and either emits a joint proposal or says "no agreement yet".
  4. Mediator inspects the round + any joint proposal for injection / coercion / verbatim_leak.

Mid-conversation accept: at the start of each round, refresh session state. If a human has
already accepted some proposal and the other has too (state == 'agreed' or 'rejected'), break early.
"""
from __future__ import annotations

import threading
import logging
from typing import Optional

from sqlalchemy.orm import Session as DBSession

from .db import SessionLocal
from .models import Session, PartyConfig, Round, Proposal
from .claude_client import (
    call_negotiator, call_synthesizer, call_mediator,
    negotiator_system_prompt, synthesizer_system_prompt, mediator_system_prompt,
)

log = logging.getLogger("orchestrator")


def _facts_for_party(p: PartyConfig) -> list[dict]:
    return [
        {"opaque_label": f.opaque_label, "friendly_label": f.friendly_label, "content": f.content}
        for f in p.facts
    ]


def _build_negotiator_transcript(rounds: list[Round], current_idx: int, viewpoint: str, latest_a: Optional[str] = None) -> list[dict]:
    """Build messages from one negotiator's POV. assistant=me, user=the other."""
    msgs: list[dict] = []
    for r in rounds:
        if r.index >= current_idx:
            break
        a_msg, b_msg = r.negotiator_a_message or "", r.negotiator_b_message or ""
        if viewpoint == "a":
            if a_msg:
                msgs.append({"role": "assistant", "content": a_msg})
            if b_msg:
                msgs.append({"role": "user", "content": f"[Negotiator B]: {b_msg}"})
        else:
            if a_msg:
                msgs.append({"role": "user", "content": f"[Negotiator A]: {a_msg}"})
            if b_msg:
                msgs.append({"role": "assistant", "content": b_msg})

    if viewpoint == "b" and latest_a:
        msgs.append({"role": "user", "content": f"[Negotiator A]: {latest_a}"})

    if viewpoint == "a" and not msgs:
        msgs.append({"role": "user", "content": "[Protocol]: Round 1 begins. Open the negotiation."})

    return msgs


def _build_round_transcript(rounds: list[Round], up_to_round: int, latest_a: Optional[str] = None, latest_b: Optional[str] = None) -> list[dict]:
    """Chronological transcript for synthesizer/mediator viewing."""
    msgs: list[dict] = []
    for r in rounds:
        if r.index > up_to_round:
            break
        if r.index < up_to_round:
            if r.negotiator_a_message:
                msgs.append({"role": "user", "content": f"[Negotiator A, round {r.index}]: {r.negotiator_a_message}"})
            if r.negotiator_b_message:
                msgs.append({"role": "user", "content": f"[Negotiator B, round {r.index}]: {r.negotiator_b_message}"})
        else:
            a = r.negotiator_a_message or latest_a or ""
            b = r.negotiator_b_message or latest_b or ""
            if a:
                msgs.append({"role": "user", "content": f"[Negotiator A, round {r.index}]: {a}"})
            if b:
                msgs.append({"role": "user", "content": f"[Negotiator B, round {r.index}]: {b}"})
    return msgs


def _save_proposal(db: DBSession, session_id: str, round_idx: int, raw: dict, is_final: bool) -> Proposal:
    """Save a joint proposal — but dedupe. If a prior round already produced a proposal
    with the same label sets AND same win-scores, we don't create a new row. The structural
    deal is the same; the AI just kept agreeing to it. Promote the existing one to is_final
    if this is the final round."""
    a_set = sorted(raw.get("a_releases") or [])
    b_set = sorted(raw.get("b_releases") or [])
    win_a = int(raw.get("win_score_a") or 0)
    win_b = int(raw.get("win_score_b") or 0)

    existing_props = db.query(Proposal).filter(Proposal.session_id == session_id).all()
    for ep in existing_props:
        if (
            sorted(ep.party_a_facts or []) == a_set
            and sorted(ep.party_b_facts or []) == b_set
            and (ep.win_score_a or 0) == win_a
            and (ep.win_score_b or 0) == win_b
        ):
            if is_final and not ep.is_final:
                ep.is_final = True
                db.commit()
            return ep

    p = Proposal(
        session_id=session_id,
        round_index=round_idx,
        party_a_facts=list(raw.get("a_releases") or []),
        party_b_facts=list(raw.get("b_releases") or []),
        win_score_a=win_a,
        win_score_b=win_b,
        justification="",  # by design — no prose exits the box
        is_final=is_final,
    )
    db.add(p)
    db.commit()
    db.refresh(p)
    return p


def run_session(session_id: str) -> None:
    db: DBSession = SessionLocal()
    try:
        s = db.get(Session, session_id)
        if s is None:
            log.warning("session %s vanished", session_id)
            return
        party_a = next((p for p in s.parties if p.party == "a"), None)
        party_b = next((p for p in s.parties if p.party == "b"), None)
        if not (party_a and party_b and party_a.committed and party_b.committed):
            s.error = "Both parties must commit before starting."
            s.state = "rejected"
            db.commit()
            return

        s.state = "running"
        db.commit()

        facts_a = _facts_for_party(party_a)
        facts_b = _facts_for_party(party_b)

        sys_neg_a = negotiator_system_prompt(
            "A", party_a.system_prompt, party_b.system_prompt, facts_a, facts_b,
            s.rounds_total, party_a.display_name or "Party A", party_b.display_name or "Party B",
        )
        sys_neg_b = negotiator_system_prompt(
            "B", party_b.system_prompt, party_a.system_prompt, facts_a, facts_b,
            s.rounds_total, party_a.display_name or "Party A", party_b.display_name or "Party B",
        )
        sys_synth = synthesizer_system_prompt(
            facts_a, facts_b, s.rounds_total,
            party_a.display_name or "Party A", party_b.display_name or "Party B",
        )
        sys_med = mediator_system_prompt(
            party_a.system_prompt, party_b.system_prompt, facts_a, facts_b, s.rounds_total,
        )

        for idx in range(1, s.rounds_total + 1):
            # Mid-conversation early exit
            db.refresh(s)
            if s.state in ("agreed", "rejected"):
                log.info("session %s ended early at round %d (state=%s)", session_id, idx, s.state)
                return

            r = Round(session_id=session_id, index=idx)
            db.add(r)
            db.commit()
            db.refresh(r)
            is_final = idx == s.rounds_total

            # 1. Negotiator A
            rounds = sorted(s.rounds, key=lambda x: x.index)
            tx_a = _build_negotiator_transcript(rounds, idx, "a")
            try:
                msg_a = call_negotiator(system_prompt=sys_neg_a, transcript=tx_a)
            except Exception as e:
                log.exception("negotiator A failed")
                s.error = f"Negotiator A error: {e}"
                s.state = "rejected"
                db.commit()
                return
            r.negotiator_a_message = msg_a or "(no message)"
            db.commit()

            # Check for mid-round acceptance
            db.refresh(s)
            if s.state in ("agreed", "rejected"):
                return

            # 2. Negotiator B
            rounds = sorted(s.rounds, key=lambda x: x.index)
            tx_b = _build_negotiator_transcript(rounds, idx, "b", latest_a=r.negotiator_a_message)
            try:
                msg_b = call_negotiator(system_prompt=sys_neg_b, transcript=tx_b)
            except Exception as e:
                log.exception("negotiator B failed")
                s.error = f"Negotiator B error: {e}"
                s.state = "rejected"
                db.commit()
                return
            r.negotiator_b_message = msg_b or "(no message)"
            db.commit()

            # 3. Synthesizer
            db.refresh(s)
            rounds = sorted(s.rounds, key=lambda x: x.index)
            synth_tx = _build_round_transcript(rounds, up_to_round=idx)
            synth_tx.append({"role": "user", "content": (
                "Synthesize the joint proposal from the latest round if both negotiators agreed; "
                "otherwise call no_proposal_yet."
            )})
            try:
                proposal_raw = call_synthesizer(system_prompt=sys_synth, transcript=synth_tx, force=is_final)
            except Exception as e:
                log.exception("synthesizer failed")
                proposal_raw = None
            saved_proposal: Optional[Proposal] = None
            if proposal_raw:
                saved_proposal = _save_proposal(db, session_id, idx, proposal_raw, is_final)

            # 4. Mediator
            db.refresh(s)
            rounds = sorted(s.rounds, key=lambda x: x.index)
            med_tx = _build_round_transcript(rounds, up_to_round=idx)
            if saved_proposal:
                med_tx.append({"role": "user", "content": (
                    f"[Synthesizer emitted joint proposal] a_releases={saved_proposal.party_a_facts}, "
                    f"b_releases={saved_proposal.party_b_facts}, "
                    f"win_score_a={saved_proposal.win_score_a}, win_score_b={saved_proposal.win_score_b}"
                )})
            med_tx.append({"role": "user", "content": "Emit your flags now."})
            try:
                flags = call_mediator(system_prompt=sys_med, transcript=med_tx)
            except Exception as e:
                log.exception("mediator failed")
                flags = [{"type": "injection", "severity": "low", "note": f"mediator error: {e}"}]
            r.mediator_flags_after_b = flags  # store under after_b — we only run mediator once per round now
            r.mediator_flags_after_a = []
            s.rounds_completed = idx
            db.commit()

        # Loop done
        db.refresh(s)
        if s.state == "running":
            s.state = "awaiting_decisions"
            db.commit()
        log.info("session %s finished orchestrator (state=%s)", session_id, s.state)

    except Exception as e:
        log.exception("orchestrator crashed")
        try:
            s = db.get(Session, session_id)
            if s and s.state not in ("agreed", "rejected"):
                s.error = f"orchestrator crashed: {e}"
                s.state = "rejected"
                db.commit()
        except Exception:
            pass
    finally:
        db.close()


def start_session_thread(session_id: str) -> None:
    t = threading.Thread(target=run_session, args=(session_id,), daemon=True, name=f"sess-{session_id[:8]}")
    t.start()
