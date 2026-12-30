"""Fail-safe Resend transactional email wrapper."""

import html
import logging

import resend

from app.config import get_settings

logger = logging.getLogger(__name__)


def send_proposal_email(
    to_email: str,
    client_name: str,
    agency_name: str,
    proposal_url: str,
) -> bool:
    """Send a client proposal link via Resend. No-ops gracefully when unconfigured."""
    settings = get_settings()
    if not settings.resend_api_key:
        logger.info(
            "RESEND_API_KEY not configured; skipping proposal email to %s for %s (%s)",
            to_email,
            client_name,
            proposal_url,
        )
        return False

    safe_client = html.escape(client_name)
    safe_agency = html.escape(agency_name)
    safe_url = html.escape(proposal_url, quote=True)

    try:
        resend.api_key = settings.resend_api_key
        resend.Emails.send(
            {
                "from": settings.resend_from_email,
                "to": [to_email],
                "subject": f"Proposal from {agency_name} for {client_name}",
                "html": (
                    f"<p>Hi {safe_client},</p>"
                    f"<p>{safe_agency} has shared an interactive ROI proposal with you.</p>"
                    f'<p><a href="{safe_url}">View Proposal</a></p>'
                ),
            }
        )
        return True
    except Exception:
        logger.exception("Failed to send proposal email to %s", to_email)
        return False


def send_acceptance_notification(
    to_email: str,
    client_name: str,
    tier_name: str,
    proposal_url: str,
) -> bool:
    """Notify the freelancer when a client accepts a proposal tier."""
    settings = get_settings()
    if not settings.resend_api_key:
        logger.info(
            "RESEND_API_KEY not configured; skipping acceptance notification to %s "
            "(client=%s, tier=%s, url=%s)",
            to_email,
            client_name,
            tier_name,
            proposal_url,
        )
        return False

    safe_client = html.escape(client_name)
    safe_tier = html.escape(tier_name)
    safe_url = html.escape(proposal_url, quote=True)

    try:
        resend.api_key = settings.resend_api_key
        resend.Emails.send(
            {
                "from": settings.resend_from_email,
                "to": [to_email],
                "subject": f"{client_name} accepted the {tier_name} tier",
                "html": (
                    f"<p>Great news!</p>"
                    f"<p><strong>{safe_client}</strong> accepted the "
                    f"<strong>{safe_tier}</strong> tier.</p>"
                    f'<p><a href="{safe_url}">Open Proposal</a></p>'
                ),
            }
        )
        return True
    except Exception:
        logger.exception("Failed to send acceptance notification to %s", to_email)
        return False
