import os
from dotenv import load_dotenv

load_dotenv()

ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "")
NEGOTIATOR_MODEL = os.getenv("NEGOTIATOR_MODEL", "claude-sonnet-4-6")
MEDIATOR_MODEL = os.getenv("MEDIATOR_MODEL", "claude-sonnet-4-6")
ROUNDS = int(os.getenv("ROUNDS", "6"))
DB_PATH = os.getenv("DB_PATH", "./session.db")
