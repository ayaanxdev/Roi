"""Authenticated CRUD, duplicate, and send routes for proposals."""

import asyncio
import secrets
from decimal import Decimal
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from app.auth import get_current_user
from app.config import get_settings
from app.db import get_supabase_client
from app.limiter import limiter
from app.math_engine import ROIInputs, TierPricingInput, calculate_proposal_math
from app.routers.bootstrap import ensure_profile
from app.schemas import (
    TIER_SORT_ORDER,
    FAQItem,
    ProposalCreate,
    ProposalResponse,
    ProposalUpdate,
    TierInput,
    _validate_email,
)
from app.services.analytics import track_proposal_sent
from app.services.email import EmailDeliveryError, send_proposal_email

router = APIRouter(prefix="/api/proposals", tags=["proposals"])

FREE_PROPOSAL_LIMIT = 3
MAX_CLIENT_NAME_LENGTH = 120


def _count_owner_proposals(supabase: Any, owner_id: str) -> int:
    response = (
        supabase.table("proposals")
        .select("id", count="exact")
        .eq("owner_id", owner_id)
        .execute()
    )
    if response.count is not None:
        return int(response.count)
    return len(response.data or [])


def _get_owned_proposal(
    supabase: Any, proposal_id: UUID, owner_id: str
) -> dict[str, Any] | None:
    response = (
        supabase.table("proposals")
        .select("*")
        .eq("id", str(proposal_id))
        .eq("owner_id", owner_id)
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


def _delete_proposal_row(supabase: Any, proposal_id: str, owner_id: str) -> None:
    supabase.table("proposals").delete().eq("id", proposal_id).eq(
        "owner_id", owner_id
    ).execute()


def _copy_client_name(original_name: str) -> str:
    suffix = " (Copy)"
    trimmed = original_name.strip()
    max_base = MAX_CLIENT_NAME_LENGTH - len(suffix)
    if len(trimmed) > max_base:
        trimmed = trimmed[:max_base].rstrip()
    return f"{trimmed}{suffix}"


@router.post("", response_model=ProposalResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("30/minute")
async def create_proposal(
    request: Request,
    payload: ProposalCreate,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ProposalResponse:
    """Create a new proposal with authoritative server-side ROI and tier math."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    profile = await asyncio.to_thread(ensure_profile, supabase, current_user)
    is_pro = bool(profile.get("is_pro", False))

    if not is_pro:
        existing_count = await asyncio.to_thread(
            _count_owner_proposals, supabase, owner_id
        )
        if existing_count >= FREE_PROPOSAL_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="PRO_LIMIT_REACHED",
            )
        if payload.hide_branding:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="PRO_REQUIRED_FOR_BRANDING",
            )

    math_result = calculate_proposal_math(
        inputs=payload.roi_inputs,
        tiers=[
            TierPricingInput(tier_key=tier.tier_key, build_fee=tier.build_fee)
            for tier in payload.tiers
        ],
        discovery_fee=payload.discovery_fee,
        monthly_retainer=payload.monthly_retainer,
        scenario_mode=payload.scenario_mode,
    )
    computed_by_key = {tier.tier_key: tier for tier in math_result.tiers}

    slug = secrets.token_urlsafe(8)
    proposal_insert = {
        "owner_id": owner_id,
        "slug": slug,
        "client_name": payload.client_name,
        "client_email": payload.client_email,
        "vertical_preset": payload.vertical_preset,
        "currency": payload.currency,
        "booking_url": payload.booking_url,
        "valid_until": payload.valid_until.isoformat() if payload.valid_until else None,
        "hide_branding": payload.hide_branding,
        "status": "draft",
        "scenario_mode": payload.scenario_mode,
        "roi_inputs": payload.roi_inputs.model_dump(mode="json"),
        "roi_outputs": math_result.roi_outputs.model_dump(mode="json"),
        "discovery_fee": str(payload.discovery_fee),
        "monthly_retainer": str(payload.monthly_retainer),
        "faq_items": [item.model_dump(mode="json") for item in payload.faq_items],
    }

    inserted_res = await asyncio.to_thread(
        lambda: supabase.table("proposals").insert(proposal_insert).execute()
    )
    proposal_row = inserted_res.data[0]
    proposal_id = str(proposal_row["id"])

    tier_inserts = []
    for tier in payload.tiers:
        computed = computed_by_key[tier.tier_key]
        tier_inserts.append(
            {
                "proposal_id": proposal_id,
                "tier_key": tier.tier_key,
                "name": tier.name,
                "build_fee": str(computed.build_fee),
                "is_recommended": tier.is_recommended,
                "deliverables": tier.deliverables,
                "scope_boundaries": tier.scope_boundaries,
                "revision_cap": tier.revision_cap,
                "year_1_total": str(computed.year_1_total),
                "roi_multiple": str(computed.roi_multiple),
                "sort_order": TIER_SORT_ORDER[tier.tier_key],
            }
        )

    try:
        inserted_tiers_res = await asyncio.to_thread(
            lambda: supabase.table("proposal_tiers").insert(tier_inserts).execute()
        )
    except Exception:
        await asyncio.to_thread(_delete_proposal_row, supabase, proposal_id, owner_id)
        raise

    tier_rows = list(inserted_tiers_res.data or [])
    return ProposalResponse.from_records(proposal_row, tier_rows)


@router.get("/{proposal_id}", response_model=ProposalResponse)
@limiter.limit("60/minute")
async def get_proposal(
    request: Request,
    proposal_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ProposalResponse:
    """Fetch a single proposal strictly scoped to the authenticated owner."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    proposal_row = await asyncio.to_thread(
        _get_owned_proposal, supabase, proposal_id, owner_id
    )
    if proposal_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    tier_rows = await asyncio.to_thread(
        _get_proposal_tiers, supabase, str(proposal_row["id"])
    )
    return ProposalResponse.from_records(proposal_row, tier_rows)


@router.patch("/{proposal_id}", response_model=ProposalResponse)
@limiter.limit("30/minute")
async def update_proposal(
    request: Request,
    proposal_id: UUID,
    payload: ProposalUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ProposalResponse:
    """Update a proposal strictly scoped to owner, recomputing all pricing math."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    existing_proposal = await asyncio.to_thread(
        _get_owned_proposal, supabase, proposal_id, owner_id
    )
    if existing_proposal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    if existing_proposal.get("status") == "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PROPOSAL_LOCKED_ACCEPTED",
        )

    fields_set = payload.model_fields_set
    if payload.hide_branding is True:
        profile = await asyncio.to_thread(ensure_profile, supabase, current_user)
        if not bool(profile.get("is_pro", False)):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="PRO_REQUIRED_FOR_BRANDING",
            )

    existing_tiers = await asyncio.to_thread(
        _get_proposal_tiers, supabase, str(existing_proposal["id"])
    )
    existing_tiers_by_key = {row["tier_key"]: row for row in existing_tiers}

    merged_inputs = (
        payload.roi_inputs
        if payload.roi_inputs is not None
        else ROIInputs.model_validate(existing_proposal["roi_inputs"])
    )
    merged_scenario = (
        payload.scenario_mode
        if payload.scenario_mode is not None
        else existing_proposal["scenario_mode"]
    )
    merged_discovery_fee = (
        payload.discovery_fee
        if payload.discovery_fee is not None
        else Decimal(str(existing_proposal.get("discovery_fee", "0")))
    )
    merged_monthly_retainer = (
        payload.monthly_retainer
        if payload.monthly_retainer is not None
        else Decimal(str(existing_proposal.get("monthly_retainer", "0")))
    )

    merged_tiers = (
        payload.tiers
        if payload.tiers is not None
        else [
            TierInput(
                tier_key=row["tier_key"],
                name=row["name"],
                build_fee=Decimal(str(row["build_fee"])),
                is_recommended=bool(row.get("is_recommended", False)),
                deliverables=list(row.get("deliverables") or []),
                scope_boundaries=str(row.get("scope_boundaries") or ""),
                revision_cap=int(row.get("revision_cap", 2)),
            )
            for row in sorted(
                existing_tiers,
                key=lambda r: int(r.get("sort_order", TIER_SORT_ORDER[r["tier_key"]])),
            )
        ]
    )

    math_result = calculate_proposal_math(
        inputs=merged_inputs,
        tiers=[
            TierPricingInput(tier_key=tier.tier_key, build_fee=tier.build_fee)
            for tier in merged_tiers
        ],
        discovery_fee=merged_discovery_fee,
        monthly_retainer=merged_monthly_retainer,
        scenario_mode=merged_scenario,
    )
    computed_by_key = {tier.tier_key: tier for tier in math_result.tiers}

    update_data: dict[str, Any] = {
        "roi_inputs": merged_inputs.model_dump(mode="json"),
        "roi_outputs": math_result.roi_outputs.model_dump(mode="json"),
        "scenario_mode": merged_scenario,
        "discovery_fee": str(merged_discovery_fee),
        "monthly_retainer": str(merged_monthly_retainer),
    }

    for field_name in (
        "client_name",
        "client_email",
        "vertical_preset",
        "currency",
        "booking_url",
        "hide_branding",
    ):
        if field_name in fields_set:
            update_data[field_name] = getattr(payload, field_name)

    if "valid_until" in fields_set:
        update_data["valid_until"] = (
            payload.valid_until.isoformat() if payload.valid_until else None
        )

    if "faq_items" in fields_set:
        faq_items: list[FAQItem] = payload.faq_items or []
        update_data["faq_items"] = [item.model_dump(mode="json") for item in faq_items]

    try:
        updated_res = await asyncio.to_thread(
            lambda: supabase.table("proposals")
            .update(update_data)
            .eq("id", str(proposal_id))
            .eq("owner_id", owner_id)
            .neq("status", "accepted")
            .execute()
        )
    except Exception as exc:
        if "PROPOSAL_LOCKED_ACCEPTED" in str(exc):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="PROPOSAL_LOCKED_ACCEPTED",
            ) from exc
        raise

    if not updated_res.data:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PROPOSAL_LOCKED_ACCEPTED",
        )
    updated_proposal = updated_res.data[0]

    def _upsert_tier(tier: TierInput) -> dict[str, Any]:
        computed = computed_by_key[tier.tier_key]
        tier_payload = {
            "name": tier.name,
            "build_fee": str(computed.build_fee),
            "is_recommended": tier.is_recommended,
            "deliverables": tier.deliverables,
            "scope_boundaries": tier.scope_boundaries,
            "revision_cap": tier.revision_cap,
            "year_1_total": str(computed.year_1_total),
            "roi_multiple": str(computed.roi_multiple),
            "sort_order": TIER_SORT_ORDER[tier.tier_key],
        }
        existing_tier = existing_tiers_by_key.get(tier.tier_key)
        if existing_tier is not None:
            tier_res = (
                supabase.table("proposal_tiers")
                .update(tier_payload)
                .eq("id", str(existing_tier["id"]))
                .eq("proposal_id", str(proposal_id))
                .execute()
            )
            return tier_res.data[0] if tier_res.data else {**existing_tier, **tier_payload}

        tier_insert = {
            **tier_payload,
            "proposal_id": str(proposal_id),
            "tier_key": tier.tier_key,
        }
        tier_res = supabase.table("proposal_tiers").insert(tier_insert).execute()
        if tier_res.data:
            return tier_res.data[0]
        return tier_insert

    try:
        updated_tier_rows = list(
            await asyncio.gather(
                *(asyncio.to_thread(_upsert_tier, tier) for tier in merged_tiers)
            )
        )
    except Exception as exc:
        if "PROPOSAL_LOCKED_ACCEPTED" in str(exc):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="PROPOSAL_LOCKED_ACCEPTED",
            ) from exc
        raise

    return ProposalResponse.from_records(updated_proposal, updated_tier_rows)


@router.delete("/{proposal_id}", status_code=status.HTTP_204_NO_CONTENT)
@limiter.limit("30/minute")
async def delete_proposal(
    request: Request,
    proposal_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> Response:
    """Delete a proposal strictly scoped to the authenticated owner."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    existing = await asyncio.to_thread(
        _get_owned_proposal, supabase, proposal_id, owner_id
    )
    if existing is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )
    if existing.get("status") == "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PROPOSAL_LOCKED_ACCEPTED",
        )

    try:
        result = await asyncio.to_thread(
            lambda: supabase.table("proposals")
            .delete()
            .eq("id", str(proposal_id))
            .eq("owner_id", owner_id)
            .execute()
        )
    except Exception as exc:
        if "PROPOSAL_LOCKED_ACCEPTED" in str(exc):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="PROPOSAL_LOCKED_ACCEPTED",
            ) from exc
        raise

    if not result.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/{proposal_id}/duplicate",
    response_model=ProposalResponse,
    status_code=status.HTTP_201_CREATED,
)
@limiter.limit("30/minute")
async def duplicate_proposal(
    request: Request,
    proposal_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ProposalResponse:
    """Clone an owned proposal and its 3 tiers into a fresh draft."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    original = await asyncio.to_thread(
        _get_owned_proposal, supabase, proposal_id, owner_id
    )
    if original is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    profile = await asyncio.to_thread(ensure_profile, supabase, current_user)
    is_pro = bool(profile.get("is_pro", False))

    if not is_pro:
        existing_count = await asyncio.to_thread(
            _count_owner_proposals, supabase, owner_id
        )
        if existing_count >= FREE_PROPOSAL_LIMIT:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="PRO_LIMIT_REACHED",
            )

    original_tiers = await asyncio.to_thread(
        _get_proposal_tiers, supabase, str(original["id"])
    )

    clone_insert = {
        "owner_id": owner_id,
        "slug": secrets.token_urlsafe(8),
        "client_name": _copy_client_name(str(original["client_name"])),
        "client_email": original.get("client_email"),
        "vertical_preset": original.get("vertical_preset"),
        "currency": original["currency"],
        "booking_url": original.get("booking_url"),
        "valid_until": original.get("valid_until"),
        "hide_branding": bool(original.get("hide_branding", False)) if is_pro else False,
        "status": "draft",
        "scenario_mode": original["scenario_mode"],
        "roi_inputs": original["roi_inputs"],
        "roi_outputs": original["roi_outputs"],
        "discovery_fee": str(original.get("discovery_fee", "0")),
        "monthly_retainer": str(original.get("monthly_retainer", "0")),
        "faq_items": list(original.get("faq_items") or []),
        "view_count": 0,
        "last_viewed_at": None,
        "accepted_tier_id": None,
        "accepted_at": None,
    }

    inserted_res = await asyncio.to_thread(
        lambda: supabase.table("proposals").insert(clone_insert).execute()
    )
    cloned_proposal = inserted_res.data[0]
    cloned_id = str(cloned_proposal["id"])

    tier_inserts = [
        {
            "proposal_id": cloned_id,
            "tier_key": row["tier_key"],
            "name": row["name"],
            "build_fee": str(row["build_fee"]),
            "is_recommended": bool(row.get("is_recommended", False)),
            "deliverables": list(row.get("deliverables") or []),
            "scope_boundaries": str(row.get("scope_boundaries") or ""),
            "revision_cap": int(row.get("revision_cap", 2)),
            "year_1_total": str(row["year_1_total"]),
            "roi_multiple": str(row["roi_multiple"]),
            "sort_order": int(row.get("sort_order", TIER_SORT_ORDER[row["tier_key"]])),
        }
        for row in sorted(
            original_tiers,
            key=lambda r: int(r.get("sort_order", TIER_SORT_ORDER[r["tier_key"]])),
        )
    ]

    try:
        cloned_tiers_res = await asyncio.to_thread(
            lambda: supabase.table("proposal_tiers").insert(tier_inserts).execute()
        )
    except Exception:
        await asyncio.to_thread(_delete_proposal_row, supabase, cloned_id, owner_id)
        raise

    return ProposalResponse.from_records(
        cloned_proposal, list(cloned_tiers_res.data or [])
    )


@router.post("/{proposal_id}/send", response_model=ProposalResponse)
@limiter.limit("10/minute")
async def send_proposal(
    request: Request,
    proposal_id: UUID,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ProposalResponse:
    """Email the public proposal link via Resend and transition draft -> sent."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    proposal_row = await asyncio.to_thread(
        _get_owned_proposal, supabase, proposal_id, owner_id
    )
    if proposal_row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Proposal not found.",
        )

    if proposal_row.get("status") == "accepted":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="PROPOSAL_ALREADY_ACCEPTED",
        )

    client_email = str(proposal_row.get("client_email") or "").strip()
    if not client_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CLIENT_EMAIL_REQUIRED",
        )
    try:
        validated_email = _validate_email(client_email)
    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail="INVALID_CLIENT_EMAIL",
        ) from exc
    if not validated_email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="CLIENT_EMAIL_REQUIRED",
        )
    client_email = validated_email

    profile = await asyncio.to_thread(ensure_profile, supabase, current_user)
    owner_email = str(profile.get("email") or current_user.get("email") or "").strip()
    agency_name = (
        str(profile.get("agency_name") or "").strip()
        or owner_email
        or "Your Agency"
    )

    settings = get_settings()
    proposal_url = f"{settings.app_base_url.rstrip('/')}/p/{proposal_row['slug']}"

    try:
        await asyncio.to_thread(
            send_proposal_email,
            client_email,
            proposal_row["client_name"],
            agency_name,
            proposal_url,
            owner_email or None,
        )
    except EmailDeliveryError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="EMAIL_DELIVERY_FAILED",
        ) from exc

    updated_proposal = proposal_row
    if proposal_row.get("status") == "draft":
        updated_res = await asyncio.to_thread(
            lambda: supabase.table("proposals")
            .update({"status": "sent"})
            .eq("id", str(proposal_id))
            .eq("owner_id", owner_id)
            .eq("status", "draft")
            .execute()
        )
        if updated_res.data:
            updated_proposal = updated_res.data[0]
        else:
            refreshed = await asyncio.to_thread(
                _get_owned_proposal, supabase, proposal_id, owner_id
            )
            updated_proposal = refreshed if refreshed is not None else proposal_row

    await asyncio.to_thread(
        track_proposal_sent,
        owner_id,
        {
            "proposal_id": str(proposal_id),
            "slug": proposal_row["slug"],
            "currency": proposal_row["currency"],
        },
    )

    tier_rows = await asyncio.to_thread(
        _get_proposal_tiers, supabase, str(proposal_id)
    )
    return ProposalResponse.from_records(updated_proposal, tier_rows)
