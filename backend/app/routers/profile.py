"""Authenticated profile settings routes."""

import asyncio
from typing import Any

from fastapi import APIRouter, Depends, Request

from app.auth import get_current_user
from app.db import get_supabase_client
from app.limiter import limiter
from app.math_engine import round_decimal
from app.routers.bootstrap import ensure_profile
from app.schemas import ProfileResponse, ProfileUpdate

router = APIRouter(prefix="/api/profile", tags=["profile"])

_ALLOWED_PROFILE_FIELDS = (
    "agency_name",
    "default_hourly_rate",
    "default_currency",
    "default_booking_url",
)


@router.patch("", response_model=ProfileResponse)
@limiter.limit("30/minute")
async def update_profile(
    request: Request,
    payload: ProfileUpdate,
    current_user: dict[str, Any] = Depends(get_current_user),
) -> ProfileResponse:
    """Update owner profile preferences. Never accepts or modifies is_pro."""
    del request
    supabase = get_supabase_client()
    owner_id = str(current_user["id"])

    existing_profile = await asyncio.to_thread(ensure_profile, supabase, current_user)
    fields_set = payload.model_fields_set

    update_data: dict[str, Any] = {}
    for field_name in _ALLOWED_PROFILE_FIELDS:
        if field_name in fields_set:
            value = getattr(payload, field_name)
            if field_name == "default_hourly_rate" and value is not None:
                update_data[field_name] = str(round_decimal(value))
            else:
                update_data[field_name] = value

    if not update_data:
        return ProfileResponse.model_validate(existing_profile)

    updated_res = await asyncio.to_thread(
        lambda: supabase.table("profiles")
        .update(update_data)
        .eq("id", owner_id)
        .execute()
    )
    updated_profile = (
        updated_res.data[0]
        if updated_res.data
        else {**existing_profile, **update_data}
    )
    return ProfileResponse.model_validate(updated_profile)
