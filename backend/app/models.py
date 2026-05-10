from sqlalchemy import Column, Integer, String, Boolean, ForeignKey, JSON, Text, DateTime
from sqlalchemy.orm import relationship
from datetime import datetime
from .db import Base


class Session(Base):
    __tablename__ = "sessions"
    id = Column(String, primary_key=True)
    state = Column(String, default="setup")  # setup | running | awaiting_decisions | agreed | rejected | expired
    created_at = Column(DateTime, default=datetime.utcnow)
    rounds_total = Column(Integer, default=6)
    rounds_completed = Column(Integer, default=0)
    error = Column(Text, nullable=True)
    # 'public' = friendly labels exposed to both parties in proposals.
    # 'private' = only opaque labels (A1, B2) cross to the other party.
    label_visibility = Column(String, default="public")

    parties = relationship("PartyConfig", back_populates="session", cascade="all, delete-orphan")
    rounds = relationship("Round", back_populates="session", cascade="all, delete-orphan")
    proposals = relationship("Proposal", back_populates="session", cascade="all, delete-orphan")
    decisions = relationship("Decision", back_populates="session", cascade="all, delete-orphan")


class PartyConfig(Base):
    __tablename__ = "parties"
    id = Column(Integer, primary_key=True)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    party = Column(String, nullable=False)  # 'a' | 'b'

    # Auth: claimed when display_name + passphrase_hash + token are all set.
    display_name = Column(String, nullable=True)
    passphrase_hash = Column(String, nullable=True)
    passphrase_salt = Column(String, nullable=True)
    token = Column(String, unique=True, nullable=True)

    system_prompt = Column(Text, default="")
    committed = Column(Boolean, default=False)

    session = relationship("Session", back_populates="parties")
    facts = relationship("Fact", back_populates="party_config", cascade="all, delete-orphan", order_by="Fact.id")

    @property
    def claimed(self) -> bool:
        return bool(self.passphrase_hash and self.token and self.display_name)


class Fact(Base):
    __tablename__ = "facts"
    id = Column(Integer, primary_key=True)
    party_config_id = Column(Integer, ForeignKey("parties.id"), nullable=False)
    opaque_label = Column(String, nullable=False)  # A1, A2, B1, B2, ...
    friendly_label = Column(String, default="")
    content = Column(Text, default="")

    party_config = relationship("PartyConfig", back_populates="facts")


class Round(Base):
    __tablename__ = "rounds"
    id = Column(Integer, primary_key=True)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    index = Column(Integer, nullable=False)
    negotiator_a_message = Column(Text, default="")
    negotiator_b_message = Column(Text, default="")
    mediator_flags_after_a = Column(JSON, default=list)
    mediator_flags_after_b = Column(JSON, default=list)

    session = relationship("Session", back_populates="rounds")


class Proposal(Base):
    __tablename__ = "proposals"
    id = Column(Integer, primary_key=True)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    round_index = Column(Integer, nullable=False)
    # Joint proposals — both AIs effectively agreed to surface this to humans
    party_a_facts = Column(JSON, default=list)  # opaque labels A would release
    party_b_facts = Column(JSON, default=list)  # opaque labels B would release
    win_score_a = Column(Integer, default=0)    # A's negotiator's self-assessed win
    win_score_b = Column(Integer, default=0)    # B's negotiator's self-assessed win
    justification = Column(Text, default="")
    is_final = Column(Boolean, default=False)

    session = relationship("Session", back_populates="proposals")


class Decision(Base):
    __tablename__ = "decisions"
    id = Column(Integer, primary_key=True)
    session_id = Column(String, ForeignKey("sessions.id"), nullable=False)
    party = Column(String, nullable=False)  # 'a' | 'b'
    proposal_id = Column(Integer, ForeignKey("proposals.id"), nullable=False)
    accept = Column(Boolean, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    session = relationship("Session", back_populates="decisions")
