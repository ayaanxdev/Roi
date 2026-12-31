"""Shared SlowAPI rate limiter instance with proxy-aware IP extraction."""

from fastapi import Request
from slowapi import Limiter
from slowapi.util import get_remote_address


def get_client_ip(request: Request) -> str:
    """Resolve client IP behind reverse proxies (Cloudflare / Render / Vercel)."""
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    if cf_ip:
        return cf_ip

    forwarded_for = request.headers.get("x-forwarded-for", "").strip()
    if forwarded_for:
        first_ip = forwarded_for.split(",", 1)[0].strip()
        if first_ip:
            return first_ip

    return get_remote_address(request)


limiter = Limiter(key_func=get_client_ip)
