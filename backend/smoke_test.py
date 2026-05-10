"""Smoke test for the joint-proposal flow. Does NOT call Anthropic."""
import os
from fastapi.testclient import TestClient
from app.main import app
from app.db import init_db

if os.path.exists("./session.db"):
    os.remove("./session.db")
init_db()

c = TestClient(app)

# Create with public labels
r = c.post("/session", json={"label_visibility": "public"}); r.raise_for_status()
sid = r.json()["session_id"]
assert r.json()["label_visibility"] == "public"
print(f"session: {sid} (public labels)")

# Lobby exposes the setting
r = c.get(f"/session/{sid}/lobby"); r.raise_for_status()
assert r.json()["label_visibility"] == "public"
print("lobby reflects label_visibility ✓")

# Both join
r = c.post(f"/session/{sid}/claim", json={"display_name": "Acme", "passphrase": "alpha-1234"})
r.raise_for_status(); ta = r.json()["party_token"]
r = c.post(f"/session/{sid}/claim", json={"display_name": "Initech", "passphrase": "bravo-1234"})
r.raise_for_status(); tb = r.json()["party_token"]
print("both joined")

# Setup both
c.post(f"/session/{sid}/setup", headers={"X-Party-Token": ta},
       json={"system_prompt": "Acme.", "facts": [{"friendly_label": "walk-away", "content": "$82M minimum."}]}).raise_for_status()
c.post(f"/session/{sid}/setup", headers={"X-Party-Token": tb},
       json={"system_prompt": "Initech.", "facts": [{"friendly_label": "max budget", "content": "Up to $108M."}]}).raise_for_status()
print("both committed")

# Manually inject a proposal (simulating what the orchestrator/synthesizer would emit)
# so we can test the decision-flow without calling Anthropic.
from app.db import SessionLocal
from app.models import Proposal, Session as SessionModel
db = SessionLocal()
s = db.get(SessionModel, sid)
s.state = "running"  # simulate orchestrator started
p = Proposal(
    session_id=sid, round_index=2,
    party_a_facts=["A1"], party_b_facts=["B1"],
    win_score_a=8, win_score_b=7,
    justification="Acme releases A1, Initech releases B1 — both labels reference info both sides need to verify the deal.",
    is_final=False,
)
db.add(p); db.commit(); db.refresh(p)
prop_id = p.id
db.close()

# Acme reviews state mid-running — proposal is visible
r = c.get(f"/session/{sid}/state", headers={"X-Party-Token": ta}); r.raise_for_status()
me = r.json()
assert me["state"] == "running"
assert len(me["proposals"]) == 1
prop = me["proposals"][0]
assert prop["your_win_score"] == 8 and prop["their_win_score"] == 7
# Public labels: friendly label of B1 should be visible
assert prop["i_would_receive"][0]["friendly_label"] == "max budget"
print("public mode: Acme sees B1's friendly label ✓")

# Acme accepts mid-running
r = c.post(f"/session/{sid}/decide", headers={"X-Party-Token": ta},
           json={"proposal_id": prop_id, "accept": True})
r.raise_for_status()
assert r.json()["state"] == "running"  # not yet, B hasn't decided
print("Acme accepted mid-running, state still running")

# Initech accepts -> state becomes agreed (mid-conversation)
r = c.post(f"/session/{sid}/decide", headers={"X-Party-Token": tb},
           json={"proposal_id": prop_id, "accept": True})
r.raise_for_status()
assert r.json()["state"] == "agreed"
print("mutual accept mid-running → state=agreed ✓")

# Acme sees revealed B facts
r = c.get(f"/session/{sid}/state", headers={"X-Party-Token": ta}); r.raise_for_status()
me = r.json()
assert me["state"] == "agreed"
assert len(me["revealed_facts_to_you"]) == 1
assert me["revealed_facts_to_you"][0]["content"] == "Up to $108M."
print("Acme sees revealed B fact content ✓")

# Initech sees revealed A facts
r = c.get(f"/session/{sid}/state", headers={"X-Party-Token": tb}); r.raise_for_status()
them = r.json()
assert them["revealed_facts_to_you"][0]["content"] == "$82M minimum."
print("Initech sees revealed A fact content ✓")

# Audit leaks nothing
r = c.get(f"/audit/{sid}"); r.raise_for_status()
audit_str = str(r.json())
assert "$82M" not in audit_str and "$108M" not in audit_str
assert "Acme" not in audit_str and "Initech" not in audit_str
assert "walk-away" not in audit_str and "max budget" not in audit_str
print("audit still leaks nothing ✓")

# ---------- Private label test ----------
r = c.post("/session", json={"label_visibility": "private"}); r.raise_for_status()
sid2 = r.json()["session_id"]

r = c.post(f"/session/{sid2}/claim", json={"display_name": "Acme2", "passphrase": "alpha-9999"})
r.raise_for_status(); ta2 = r.json()["party_token"]
r = c.post(f"/session/{sid2}/claim", json={"display_name": "Initech2", "passphrase": "bravo-9999"})
r.raise_for_status(); tb2 = r.json()["party_token"]

c.post(f"/session/{sid2}/setup", headers={"X-Party-Token": ta2},
       json={"system_prompt": "x", "facts": [{"friendly_label": "secret-label", "content": "x"}]}).raise_for_status()
c.post(f"/session/{sid2}/setup", headers={"X-Party-Token": tb2},
       json={"system_prompt": "y", "facts": [{"friendly_label": "other-secret", "content": "y"}]}).raise_for_status()

db = SessionLocal()
s2 = db.get(SessionModel, sid2)
s2.state = "running"
p2 = Proposal(session_id=sid2, round_index=1, party_a_facts=["A1"], party_b_facts=["B1"],
              win_score_a=5, win_score_b=5, justification="ok", is_final=False)
db.add(p2); db.commit()
db.close()

r = c.get(f"/session/{sid2}/state", headers={"X-Party-Token": ta2}); r.raise_for_status()
me2 = r.json()
recv = me2["proposals"][0]["i_would_receive"][0]
assert recv["opaque_label"] == "B1"
assert recv["friendly_label"] is None  # PRIVATE: hidden
print("private mode: friendly label of other side is hidden ✓")

print("\nAll smoke checks passed.")
