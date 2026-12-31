"""Shared SlowAPI rate limiter instance with proxy-aware IP extraction."""

from fastapi import Request
from slowapi import Limiter


def get_client_ip(request: Request) -> str:
    """Resolve client IP from the rightmost X-Forwarded-For hop on Render."""
    forwarded_for = request.headers.get("x-forwarded-for", "")
    hops = [part.strip() for part in forwarded_for.split(",") if part.strip()]
    if hops:
        return hops[-1]

    if request.client and request.client.host:
        return request.client.host

    return "unknown"


limiter = Limiter(key_func=get_client_ip)
