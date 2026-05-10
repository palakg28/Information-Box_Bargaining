"""
Passphrase hashing for party claims. Stdlib only — PBKDF2-SHA256 with a
per-row salt. Not bcrypt-grade, but appropriate for hackathon-era short-lived
sessions and avoids an extra dependency.
"""
import hashlib
import hmac
import os
import base64

ITERATIONS = 200_000


def _normalize(p: str) -> bytes:
    return (p or "").strip().encode("utf-8")


def hash_passphrase(passphrase: str) -> tuple[str, str]:
    """Returns (salt_b64, hash_b64). Pass back into verify_passphrase."""
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", _normalize(passphrase), salt, ITERATIONS)
    return (
        base64.urlsafe_b64encode(salt).decode("ascii"),
        base64.urlsafe_b64encode(digest).decode("ascii"),
    )


def verify_passphrase(passphrase: str, salt_b64: str, hash_b64: str) -> bool:
    if not (salt_b64 and hash_b64):
        return False
    salt = base64.urlsafe_b64decode(salt_b64.encode("ascii"))
    expected = base64.urlsafe_b64decode(hash_b64.encode("ascii"))
    actual = hashlib.pbkdf2_hmac("sha256", _normalize(passphrase), salt, ITERATIONS)
    return hmac.compare_digest(actual, expected)
