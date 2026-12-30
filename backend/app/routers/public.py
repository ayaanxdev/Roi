"""Unauthenticated, rate-limited client-facing proposal routes."""

import asyncio
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Request, status

from app.config import get_settings
from app.db import get_supabase_client
from app.limiter import limiter
from app.schemas import AcceptTierRequest, PublicProposalResponse
from app.services.analytics import track_proposal_accepted, track_proposal_viewed
from app.services.email import send_acceptance_notification

router = APIRouter(prefix="/api/public", tags=["public"])


def _get_proposal_by_slug(supabase: Any, slug: str) -> dict[str, Any] | None:
    response = (
        supabase.table("proposals")
        .select("*")
        .eq("slug", slug)
        .limit(1)
        .execute()
    )
    if not response.data:
        return None
    return response.data[0]


def _get_proposal_tiers(supabase: Any, proposal_id: str) -> list[dict[str, Any]]:
    response = (
        supabase.table("proposal_tiers")
        .select("*")
        .eq("proposal_id", proposal_id)
        .order("sort_order")
        .execute()
    )
    return list(response.data or [])


def _get_owner_profile(supabase: Any, owner_id: str) -> dict[str, Any]:
    response = (
        supabase.table("profiles")
        .select("id, email, agency_name, is_pro")
        .eq("id", owner_id)
        .limit(1)
        .execute()
    )
    if response.data:
        return response.data[0]
    return {"id": owner_id, "email": "", "agency_name": None, "is_pro": False}


@router.get("/proposals/{slug}", response_model=PublicProposalResponse)
@limiter.limit("60/minute")
async def get_public_proposal(
    request: Request,
    slug: str,
) -> PublicProposalResponse:
    """Return a sanitized public proposal view and record view telemetry."""
    del request
    supabase = get_supabase_client()

    proposal_row = await asyncio.to_thread(_get_proposal_by_slug, supabase, slug)
    if proposal_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    proposal_id = str(proposal_row["id"])
    owner_id = str(proposal_row["owner_id"])

    tier_rows, owner_profile = await asyncio.gather(
        asyncio.to_thread(_get_proposal_tiers, supabase, proposal_id),
        asyncio.to_thread(_get_owner_profile, supabase, owner_id),
    )

    now_iso = datetime.now(timezone.utc).isoformat()
    new_view_count = int(proposal_row.get("view_count", 0)) + 1
    update_fields: dict[str, Any] = {
        "view_count": new_view_count,
        "last_viewed_at": now_iso,
    }
    if proposal_row.get("status") == "sent":
        update_fields["status"] = "viewed"

    updated_res = await asyncio.to_thread(
        lambda: supabase.table("proposals")
        .update(update_fields)
        .eq("id", proposal_id)
        .execute()
    )
    updated_proposal = (
        updated_res.data[0]
        if updated_res.data
        else {**proposal_row, **update_fields}
    )

    await asyncio.to_thread(
        track_proposal_viewed,
        owner_id,
        {
            "proposal_id": proposal_id,
            "slug": slug,
            "view_count": new_view_count,
        },
    )

    return PublicProposalResponse.from_records(
        updated_proposal,
        tier_rows,
        agency_name=owner_profile.get("agency_name"),
        owner_is_pro=bool(owner_profile.get("is_pro", False)),
    )


@router.post("/proposals/{slug}/accept", response_model=PublicProposalResponse)
@limiter.limit("20/minute")
async def accept_public_proposal(
    request: Request,
    slug: str,
    payload: AcceptTierRequest,
) -> PublicProposalResponse:
    """Accept a tier on a public proposal and notify the owner via Resend + PostHog."""
    del request
    supabase = get_supabase_client()

    proposal_row = await asyncio.to_thread(_get_proposal_by_slug, supabase, slug)
    if proposal_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    proposal_id = str(proposal_row["id"])
    owner_id = str(proposal_row["owner_id"])

    tier_rows, owner_profile = await asyncio.gather(
        asyncio.to_thread(_get_proposal_tiers, supabase, proposal_id),
        asyncio.to_thread(_get_owner_profile, supabase, owner_id),
    )

    target_tier = next(
        (row for row in tier_rows if str(row["id"]) == str(payload.tier_id)),
        None,
    )
    if target_tier is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="INVALID_TIER_ID",
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    update_fields: dict[str, Any] = {
        "status": "accepted",
        "accepted_tier_id": str(payload.tier_id),
        "accepted_at": now_iso,
    }
    updated_res = await asyncio.to_thread(
        lambda: supabase.table("proposals")
        .update(update_fields)
        .eq("id", proposal_id)
        .execute()
    )
    updated_proposal = (
        updated_res.data[0]
        if updated_res.data
        else {**proposal_row, **update_fields}
    )

    display_client_name = (
        payload.client_name.strip()
        if payload.client_name and payload.client_name.strip()
        else proposal_row["client_name"]
    )
    settings = get_settings()
    proposal_url = f"{settings.app_base_url.rstrip('/')}/p/{slug}"

    await asyncio.to_thread(
        track_proposal_accepted,
        owner_id,
        {
            "proposal_id": proposal_id,
            "slug": slug,
            "tier_id": str(payload.tier_id),
            "tier_key": target_tier["tier_key"],
            "tier_name": target_tier["name"],
            "client_name": display_client_name,
        },
    )

    owner_email = str(owner_profile.get("email") or "").strip()
    if owner_email:
        await asyncio.to_thread(
            send_acceptance_notification,
            owner_email,
            display_client_name,
            target_tier["name"],
            proposal_url,
        )

    return PublicProposalResponse.from_records(
        updated_proposal,
        tier_rows,
        agency_name=owner_profile.get("agency_name"),
        owner_is_pro=bool(owner_profile.get("is_pro", False)),
    )
