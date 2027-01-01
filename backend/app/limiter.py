"""Shared SlowAPI rate limiter instance with edge-aware IP extraction."""

from fastapi import Request
from slowapi import Limiter


def get_client_ip(request: Request) -> str:
    """Resolve client IP from cf-connecting-ip when present, else request.client.host."""
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    if cf_ip:
        return cf_ip

    if request.client and request.client.host:
        return request.client.host

    return "unknown"


limiter = Limiter(key_func=get_client_ip)
