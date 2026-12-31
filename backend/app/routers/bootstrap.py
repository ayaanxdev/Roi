"""Bootstrap endpoint fetching user profile and proposals concurrently."""

import asyncio
from collections import defaultdict
from typing import Any

from fastapi import APIRouter, Depends, Request

from app.auth import get_current_user
from app.db import get_supabase_client
from app.limiter import limiter
from app.schemas import BootstrapResponse, ProfileResponse, ProposalResponse

router = APIRouter(prefix="/api", tags=["bootstrap"])


def ensure_profile(supabase: Any, user: dict[str, Any]) -> dict[str, Any]:
    """Fetch the owner's profile row, race-safely provisioning a default row on first login."""
    user_id = str(user["id"])
    email = str(user.get("email") or "")

    existing = (
        supabase.table("profiles")
        .select("*")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    if existing.data:
        return existing.data[0]

    default_profile = {
        "id": user_id,
        "email": email,
        "agency_name": None,
        "default_hourly_rate": "150.00",
        "default_currency": "USD",
        "default_booking_url": None,
        "is_pro": False,
    }

    supabase.table("profiles").upsert(
        default_profile,
        on_conflict="id",
        ignore_duplicates=True,
    ).execute()

    fetched = (
        supabase.table("profiles")
        .select("*")
        .eq("id", user_id)
        .limit(1)
        .execute()
    )
    if fetched.data:
        return fetched.data[0]
    return default_profile


def _fetch_owner_proposals(supabase: Any, owner_id: str) -> list[dict[str, Any]]:
    response = (
        supabase.table("proposals")
        .select("*")
        .eq("owner_id", owner_id)
        .order("updated_at", desc=True)
        .execute()
    )
    return list(response.data or [])


def _fetch_tiers_by_proposals(
    supabase: Any, proposal_ids: list[str]
) -> dict[str, list[dict[str, Any]]]:
    if not proposal_ids:
        return {}

    response = (
        supabase.table("proposal_tiers")
        .select("*")
        .in_("proposal_id", proposal_ids)
        .order("sort_order")
        .execute()
    )
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in response.data or []:
        grouped[str(row["proposal_id"])].append(row)
    return grouped


@router.get("/bootstrap", response_model=BootstrapResponse)
@limiter.limit("60/minute")
async def get_bootstrap(
    request: Request,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> BootstrapResponse:
    """Concurrently load the authenticated user's profile and proposal list."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    profile_row, proposal_rows = await asyncio.gather(
        asyncio.to_thread(ensure_profile, supabase, current_user),
        asyncio.to_thread(_fetch_owner_proposals, supabase, owner_id),
    )

    proposal_ids = [str(row["id"]) for row in proposal_rows]
    tiers_by_proposal = await asyncio.to_thread(
        _fetch_tiers_by_proposals, supabase, proposal_ids
    )

    proposals = [
        ProposalResponse.from_records(row, tiers_by_proposal.get(str(row["id"]), []))
        for row in proposal_rows
    ]

    return BootstrapResponse(
        profile=ProfileResponse.model_validate(profile_row),
        proposals=proposals,
    )
