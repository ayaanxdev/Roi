"""Unauthenticated, rate-limited client-facing proposal routes."""

import asyncio
from datetime import datetime, timezone
from decimal import Decimal
from typing import Any

from fastapi import APIRouter, Header, HTTPException, Request, status

from app.config import get_settings
from app.db import get_supabase_client
from app.limiter import limiter
from app.math_engine import compute_tier_value_metrics
from app.schemas import AcceptTierRequest, PublicProposalResponse
from app.services.analytics import track_proposal_accepted, track_proposal_viewed
from app.services.email import EmailDeliveryError, send_acceptance_notification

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


def _is_owner_preview(
    supabase: Any,
    authorization: str | None,
    owner_id: str,
) -> bool:
    if not authorization:
        return False
    parts = authorization.strip().split(" ", 1)
    if len(parts) != 2 or parts[0].lower() != "bearer":
        return False
    token = parts[1].strip()
    if not token:
        return False
    try:
        response = supabase.auth.get_user(token)
    except Exception:
        return False
    user = getattr(response, "user", None)
    return user is not None and str(getattr(user, "id", "")) == owner_id


def _increment_view_atomically(
    supabase: Any,
    proposal_row: dict[str, Any],
) -> dict[str, Any]:
    proposal_id = str(proposal_row["id"])
    rpc_fn = getattr(supabase, "rpc", None)
    if callable(rpc_fn):
        rpc_res = rpc_fn(
            "increment_proposal_view",
            {"p_proposal_id": proposal_id},
        ).execute()
        data = rpc_res.data
        if isinstance(data, list) and data:
            return data[0]
        if isinstance(data, dict):
            return data
        return proposal_row

    # Fallback for lightweight test mocks that do not implement .rpc()
    now_iso = datetime.now(timezone.utc).isoformat()
    new_view_count = int(proposal_row.get("view_count", 0)) + 1
    update_fields: dict[str, Any] = {
        "view_count": new_view_count,
        "last_viewed_at": now_iso,
    }
    if proposal_row.get("status") == "sent":
        update_fields["status"] = "viewed"

    updated_res = (
        supabase.table("proposals")
        .update(update_fields)
        .eq("id", proposal_id)
        .execute()
    )
    return updated_res.data[0] if updated_res.data else {**proposal_row, **update_fields}


@router.get("/proposals/{slug}", response_model=PublicProposalResponse)
@limiter.limit("60/minute")
async def get_public_proposal(
    request: Request,
    slug: str,
    preview: bool = False,
    authorization: str | None = Header(default=None),
) -> PublicProposalResponse:
    """Return a sanitized public proposal view; skip view tracking for owner preview."""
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

    owner_preview = False
    if preview and authorization:
        owner_preview = await asyncio.to_thread(
            _is_owner_preview, supabase, authorization, owner_id
        )

    if owner_preview:
        return PublicProposalResponse.from_records(
            proposal_row,
            tier_rows,
            agency_name=owner_profile.get("agency_name"),
            owner_is_pro=bool(owner_profile.get("is_pro", False)),
        )

    updated_proposal = await asyncio.to_thread(
        _increment_view_atomically, supabase, proposal_row
    )

    await asyncio.to_thread(
        track_proposal_viewed,
        owner_id,
        {
            "proposal_id": proposal_id,
            "slug": slug,
            "view_count": int(updated_proposal.get("view_count", 0)),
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
    """Atomically accept a tier on a public proposal and notify the owner."""
    del request
    supabase = get_supabase_client()

    proposal_row = await asyncio.to_thread(_get_proposal_by_slug, supabase, slug)
    if proposal_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    if (
        proposal_row.get("status") == "accepted"
        or proposal_row.get("accepted_tier_id") is not None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PROPOSAL_ALREADY_ACCEPTED",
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
        .is_("accepted_tier_id", "null")
        .execute()
    )
    if not updated_res.data:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PROPOSAL_ALREADY_ACCEPTED",
        )
    updated_proposal = updated_res.data[0]

    display_client_name = (
        payload.client_name.strip()
        if payload.client_name and payload.client_name.strip()
        else proposal_row["client_name"]
    )
    settings = get_settings()
    proposal_url = f"{settings.app_base_url.rstrip('/')}/p/{slug}"

    year_1_total = Decimal(str(target_tier["year_1_total"]))
    roi_multiple = Decimal(str(target_tier["roi_multiple"]))
    total_annual_problem_cost = Decimal(
        str(proposal_row["roi_outputs"]["total_annual_problem_cost"])
    )
    _, payback_months = compute_tier_value_metrics(
        year_1_total=year_1_total,
        total_annual_problem_cost=total_annual_problem_cost,
    )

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
        try:
            await asyncio.to_thread(
                send_acceptance_notification,
                owner_email,
                display_client_name,
                target_tier["name"],
                proposal_url,
                year_1_total=year_1_total,
                roi_multiple=roi_multiple,
                payback_months=payback_months,
                currency=str(proposal_row.get("currency") or "USD"),
            )
        except EmailDeliveryError:
            # Acceptance is already committed atomically; never turn a 200 acceptance into a 502.
            pass

    return PublicProposalResponse.from_records(
        updated_proposal,
        tier_rows,
        agency_name=owner_profile.get("agency_name"),
        owner_is_pro=bool(owner_profile.get("is_pro", False)),
    )
