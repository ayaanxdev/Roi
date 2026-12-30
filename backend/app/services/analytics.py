"""Fail-safe PostHog server-side analytics wrapper."""

import logging
from functools import lru_cache
from typing import Any

from posthog import Posthog

from app.config import get_settings

logger = logging.getLogger(__name__)


@lru_cache
def _get_posthog_client(api_key: str, host: str) -> Posthog:
    return Posthog(project_api_key=api_key, host=host)


def capture_event(
    distinct_id: str,
    event: str,
    properties: dict[str, Any] | None = None,
) -> bool:
    """Capture a server-side PostHog event. No-ops gracefully when unconfigured."""
    settings = get_settings()
    if not settings.posthog_api_key:
        logger.info(
            "POSTHOG_API_KEY not configured; skipping event %s for %s",
            event,
            distinct_id,
        )
        return False

    try:
        client = _get_posthog_client(settings.posthog_api_key, settings.posthog_host)
        client.capture(
            distinct_id=distinct_id,
            event=event,
            properties=properties or {},
        )
        return True
    except Exception:
        logger.exception("Failed to capture PostHog event %s", event)
        return False


def track_proposal_sent(
    distinct_id: str,
    properties: dict[str, Any] | None = None,
) -> bool:
    """Track the proposal_sent event."""
    return capture_event(distinct_id=distinct_id, event="proposal_sent", properties=properties)


def track_proposal_viewed(
    distinct_id: str,
    properties: dict[str, Any] | None = None,
) -> bool:
    """Track the proposal_viewed event."""
    return capture_event(
        distinct_id=distinct_id, event="proposal_viewed", properties=properties
    )


def track_proposal_accepted(
    distinct_id: str,
    properties: dict[str, Any] | None = None,
) -> bool:
    """Track the proposal_accepted event."""
    return capture_event(
        distinct_id=distinct_id, event="proposal_accepted", properties=properties
    )
