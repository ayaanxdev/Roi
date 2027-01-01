"""Transactional Resend email wrapper with HTML + plain-text templates."""

import html
import logging
import re
from decimal import Decimal

import resend

from app.config import get_settings

logger = logging.getLogger(__name__)

_CURRENCY_SYMBOLS: dict[str, str] = {
    "USD": "$",
    "INR": "₹",
    "EUR": "€",
}


class EmailDeliveryError(Exception):
    """Raised when Resend is configured but fails to deliver an email."""


def _sanitize_header(value: str) -> str:
    return re.sub(r"[\r\n]+", " ", value).strip()


def _format_money(amount: Decimal, currency: str) -> str:
    symbol = _CURRENCY_SYMBOLS.get(currency, f"{currency} ")
    if amount == amount.to_integral_value():
        return f"{symbol}{int(amount):,}"
    return f"{symbol}{amount:,.2f}"


def _render_email_shell(
    *,
    heading: str,
    body_html: str,
    cta_label: str,
    cta_url: str,
    footer_note: str,
) -> str:
    safe_heading = html.escape(heading)
    safe_cta_label = html.escape(cta_label)
    safe_url = html.escape(cta_url, quote=True)
    safe_footer = html.escape(footer_note)

    return (
        "<!doctype html>"
        '<html lang="en"><body style="margin:0;padding:0;background-color:#F3F5F8;'
        'font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,sans-serif;'
        'color:#1D2430;">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        'style="background-color:#F3F5F8;padding:32px 16px;">'
        '<tr><td align="center">'
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        'style="max-width:560px;background-color:#FFFFFF;border-radius:12px;'
        'border:1px solid #DDE3EC;padding:32px;">'
        '<tr><td>'
        f'<h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;'
        f'font-weight:700;color:#1D2430;">{safe_heading}</h1>'
        f'<div style="font-size:15px;line-height:1.6;color:#414B5A;">{body_html}</div>'
        '<table role="presentation" cellspacing="0" cellpadding="0" '
        'style="margin:24px 0 20px 0;"><tr><td>'
        f'<a href="{safe_url}" '
        'style="display:inline-block;background-color:#2B5B84;color:#FFFFFF;'
        'text-decoration:none;font-size:15px;font-weight:600;padding:13px 24px;'
        f'border-radius:8px;">{safe_cta_label}</a>'
        "</td></tr></table>"
        '<p style="margin:0 0 20px 0;font-size:13px;line-height:1.5;color:#626E80;">'
        f'Or copy this link into your browser:<br><a href="{safe_url}" '
        f'style="color:#2B5B84;word-break:break-all;">{safe_url}</a></p>'
        '<hr style="border:none;border-top:1px solid #E8ECF2;margin:20px 0;">'
        f'<p style="margin:0;font-size:12px;line-height:1.5;color:#6E7A8C;">{safe_footer}</p>'
        "</td></tr></table>"
        "</td></tr></table>"
        "</body></html>"
    )


def send_proposal_email(
    to_email: str,
    client_name: str,
    agency_name: str,
    proposal_url: str,
    reply_to_email: str | None = None,
) -> bool:
    """Send a client proposal link via Resend. No-ops when unconfigured; raises on failure."""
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
    subject = _sanitize_header(f"Proposal from {agency_name} for {client_name}")

    html_body = _render_email_shell(
        heading=f"Your automation proposal from {agency_name}",
        body_html=(
            f"<p style=\"margin:0 0 12px 0;\">Hi {safe_client},</p>"
            f"<p style=\"margin:0;\"><strong>{safe_agency}</strong> has prepared an "
            "interactive ROI proposal outlining three clear options, deliverables, "
            "and estimated Year-1 payback.</p>"
        ),
        cta_label="View Proposal",
        cta_url=proposal_url,
        footer_note=f"Sent on behalf of {agency_name} via ValueAnchor.",
    )

    text_body = (
        f"Hi {client_name},\n\n"
        f"{agency_name} has prepared an interactive ROI proposal outlining three "
        "clear options, deliverables, and estimated Year-1 payback.\n\n"
        f"View Proposal: {proposal_url}\n\n"
        f"Sent on behalf of {agency_name} via ValueAnchor."
    )

    payload: dict[str, object] = {
        "from": settings.resend_from_email,
        "to": [to_email],
        "subject": subject,
        "html": html_body,
        "text": text_body,
    }
    if reply_to_email:
        sanitized_reply_to = _sanitize_header(reply_to_email)
        if sanitized_reply_to:
            payload["reply_to"] = sanitized_reply_to

    try:
        resend.api_key = settings.resend_api_key
        resend.Emails.send(payload)  # type: ignore[arg-type]
        return True
    except Exception as exc:
        logger.exception("Failed to send proposal email to %s", to_email)
        raise EmailDeliveryError(f"Failed to send proposal email to {to_email}.") from exc


def send_acceptance_notification(
    to_email: str,
    client_name: str,
    tier_name: str,
    proposal_url: str,
    *,
    year_1_total: Decimal | None = None,
    roi_multiple: Decimal | None = None,
    payback_months: Decimal | None = None,
    currency: str = "USD",
) -> bool:
    """Notify the owner when a client accepts a proposal tier."""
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
    subject = _sanitize_header(f"{client_name} accepted the {tier_name} tier")

    detail_rows_html: list[str] = [
        f'<tr><td style="padding:6px 0;color:#626E80;">Client</td>'
        f'<td style="padding:6px 0;text-align:right;font-weight:600;color:#1D2430;">{safe_client}</td></tr>',
        f'<tr><td style="padding:6px 0;color:#626E80;">Accepted Tier</td>'
        f'<td style="padding:6px 0;text-align:right;font-weight:600;color:#1D2430;">{safe_tier}</td></tr>',
    ]
    detail_lines_text: list[str] = [
        f"Client: {client_name}",
        f"Accepted Tier: {tier_name}",
    ]

    if year_1_total is not None:
        formatted_total = _format_money(year_1_total, currency)
        detail_rows_html.append(
            f'<tr><td style="padding:6px 0;color:#626E80;">Year-1 Total</td>'
            f'<td style="padding:6px 0;text-align:right;font-weight:600;color:#1D2430;">{html.escape(formatted_total)}</td></tr>'
        )
        detail_lines_text.append(f"Year-1 Total: {formatted_total}")

    if roi_multiple is not None:
        formatted_roi = f"{roi_multiple:.2f}x"
        detail_rows_html.append(
            f'<tr><td style="padding:6px 0;color:#626E80;">Estimated ROI Multiple</td>'
            f'<td style="padding:6px 0;text-align:right;font-weight:600;color:#2B5B84;">{html.escape(formatted_roi)}</td></tr>'
        )
        detail_lines_text.append(f"Estimated ROI Multiple: {formatted_roi}")

    if payback_months is not None:
        formatted_payback = f"{payback_months:.1f} months"
        detail_rows_html.append(
            f'<tr><td style="padding:6px 0;color:#626E80;">Estimated Payback</td>'
            f'<td style="padding:6px 0;text-align:right;font-weight:600;color:#1D2430;">{html.escape(formatted_payback)}</td></tr>'
        )
        detail_lines_text.append(f"Estimated Payback: {formatted_payback}")

    summary_table = (
        '<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        'style="margin:16px 0 4px 0;padding:12px 16px;background-color:#F3F5F8;'
        'border-radius:8px;font-size:14px;">'
        + "".join(detail_rows_html)
        + "</table>"
    )

    html_body = _render_email_shell(
        heading="Proposal accepted",
        body_html=(
            f"<p style=\"margin:0;\"><strong>{safe_client}</strong> accepted your "
            f"<strong>{safe_tier}</strong> tier.</p>"
            + summary_table
        ),
        cta_label="Open Proposal",
        cta_url=proposal_url,
        footer_note="ValueAnchor acceptance notification.",
    )

    text_body = (
        "Proposal accepted!\n\n"
        + "\n".join(detail_lines_text)
        + f"\n\nOpen Proposal: {proposal_url}\n\n"
        "ValueAnchor acceptance notification."
    )

    try:
        resend.api_key = settings.resend_api_key
        resend.Emails.send(
            {
                "from": settings.resend_from_email,
                "to": [to_email],
                "subject": subject,
                "html": html_body,
                "text": text_body,
            }
        )
        return True
    except Exception as exc:
        logger.exception("Failed to send acceptance notification to %s", to_email)
        raise EmailDeliveryError(
            f"Failed to send acceptance notification to {to_email}."
        ) from exc
