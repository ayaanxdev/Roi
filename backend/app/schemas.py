"""Pydantic v2 schemas for proposals, tiers, profiles, and public views."""

import re
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal
from urllib.parse import urlparse
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.math_engine import (
    ROIInputs,
    ROIOutputs,
    ScenarioBreakdown,
    ScenarioMode,
    TierKey,
    TierPricingInput,
    calculate_tier_pricing,
    compute_tier_value_metrics,
)

Currency = Literal["USD", "INR", "EUR"]
ProposalStatus = Literal["draft", "sent", "viewed", "accepted"]

TIER_SORT_ORDER: dict[TierKey, int] = {
    "small": 1,
    "core": 2,
    "full": 3,
}
REQUIRED_TIER_KEYS: frozenset[str] = frozenset(TIER_SORT_ORDER.keys())

_EMAIL_RE = re.compile(
    r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$"
)
MAX_BOOKING_URL_LENGTH = 500
MAX_DELIVERABLES = 15
MAX_DELIVERABLE_LENGTH = 200
MAX_FAQ_ITEMS = 12


def _validate_booking_url(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > MAX_BOOKING_URL_LENGTH:
        raise ValueError(
            f"booking_url must be {MAX_BOOKING_URL_LENGTH} characters or fewer."
        )
    if any(ord(ch) <= 32 or ord(ch) == 127 for ch in cleaned):
        raise ValueError("booking_url must not contain whitespace or control characters.")
    parsed = urlparse(cleaned)
    hostname = parsed.hostname or ""
    if (
        parsed.scheme != "https"
        or not parsed.netloc
        or "." not in hostname
        or hostname.startswith(".")
        or hostname.endswith(".")
    ):
        raise ValueError(
            "booking_url must be a valid https:// URL with a domain name."
        )
    return cleaned


def _validate_email(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > 254:
        raise ValueError("client_email must be 254 characters or fewer.")
    if not _EMAIL_RE.match(cleaned):
        raise ValueError("client_email must be a valid email address.")
    return cleaned


def _validate_three_tiers(value: list["TierInput"]) -> list["TierInput"]:
    if len(value) != 3:
        raise ValueError("Exactly 3 tiers ('small', 'core', 'full') are required.")
    keys = [tier.tier_key for tier in value]
    if set(keys) != REQUIRED_TIER_KEYS:
        raise ValueError("Tiers must contain each of 'small', 'core', and 'full' once.")
    recommended_count = sum(1 for tier in value if tier.is_recommended)
    if recommended_count > 1:
        raise ValueError("At most one tier may be marked as is_recommended=True.")
    return sorted(value, key=lambda tier: TIER_SORT_ORDER[tier.tier_key])


class FAQItem(BaseModel):
    """Write-time FAQ item model with strict validation limits."""

    question: str = Field(min_length=1, max_length=200)
    answer: str = Field(min_length=1, max_length=1500)


class FAQItemResponse(BaseModel):
    """Read-time FAQ item model without write-time length caps."""

    question: str
    answer: str


class TierInput(BaseModel):
    tier_key: TierKey
    name: str = Field(min_length=1, max_length=80)
    build_fee: Decimal = Field(ge=0)
    is_recommended: bool = False
    deliverables: list[str] = Field(default_factory=list, max_length=MAX_DELIVERABLES)
    scope_boundaries: str = Field(default="", max_length=1000)
    revision_cap: int = Field(default=2, ge=0)

    @field_validator("deliverables")
    @classmethod
    def check_deliverables(cls, value: list[str]) -> list[str]:
        if len(value) > MAX_DELIVERABLES:
            raise ValueError(f"deliverables may contain at most {MAX_DELIVERABLES} items.")
        for item in value:
            if len(item) > MAX_DELIVERABLE_LENGTH:
                raise ValueError(
                    f"Each deliverable must be {MAX_DELIVERABLE_LENGTH} characters or fewer."
                )
        return value


class ProposalCreate(BaseModel):
    client_name: str = Field(min_length=1, max_length=120)
    client_email: str | None = Field(default=None, max_length=254)
    vertical_preset: str | None = Field(default=None, max_length=64)
    currency: Currency = "USD"
    booking_url: str | None = Field(default=None, max_length=MAX_BOOKING_URL_LENGTH)
    valid_until: date | None = None
    hide_branding: bool = False
    scenario_mode: ScenarioMode = "realistic"
    roi_inputs: ROIInputs
    discovery_fee: Decimal = Field(default=Decimal("0"), ge=0)
    monthly_retainer: Decimal = Field(default=Decimal("0"), ge=0)
    faq_items: list[FAQItem] = Field(default_factory=list, max_length=MAX_FAQ_ITEMS)
    tiers: list[TierInput]

    @field_validator("client_name")
    @classmethod
    def check_client_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("client_name must not be empty.")
        return cleaned

    @field_validator("client_email")
    @classmethod
    def check_client_email(cls, value: str | None) -> str | None:
        return _validate_email(value)

    @field_validator("booking_url")
    @classmethod
    def check_booking_url(cls, value: str | None) -> str | None:
        return _validate_booking_url(value)

    @field_validator("tiers")
    @classmethod
    def check_tiers(cls, value: list[TierInput]) -> list[TierInput]:
        return _validate_three_tiers(value)


class ProposalUpdate(BaseModel):
    client_name: str | None = Field(default=None, min_length=1, max_length=120)
    client_email: str | None = Field(default=None, max_length=254)
    vertical_preset: str | None = Field(default=None, max_length=64)
    currency: Currency | None = None
    booking_url: str | None = Field(default=None, max_length=MAX_BOOKING_URL_LENGTH)
    valid_until: date | None = None
    hide_branding: bool | None = None
    scenario_mode: ScenarioMode | None = None
    roi_inputs: ROIInputs | None = None
    discovery_fee: Decimal | None = Field(default=None, ge=0)
    monthly_retainer: Decimal | None = Field(default=None, ge=0)
    faq_items: list[FAQItem] | None = Field(default=None, max_length=MAX_FAQ_ITEMS)
    tiers: list[TierInput] | None = None

    @field_validator("client_name")
    @classmethod
    def check_client_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("client_name must not be empty.")
        return cleaned

    @field_validator("client_email")
    @classmethod
    def check_client_email(cls, value: str | None) -> str | None:
        return _validate_email(value)

    @field_validator("booking_url")
    @classmethod
    def check_booking_url(cls, value: str | None) -> str | None:
        return _validate_booking_url(value)

    @field_validator("tiers")
    @classmethod
    def check_tiers(cls, value: list[TierInput] | None) -> list[TierInput] | None:
        if value is None:
            return None
        return _validate_three_tiers(value)


class TierResponse(BaseModel):
    id: UUID
    proposal_id: UUID
    tier_key: TierKey
    name: str
    build_fee: Decimal
    is_recommended: bool
    deliverables: list[str]
    scope_boundaries: str
    revision_cap: int
    year_1_total: Decimal
    roi_multiple: Decimal
    net_year_1_value: Decimal
    payback_months: Decimal | None
    sort_order: int
    below_floor: bool
    above_ceiling: bool


class ProposalResponse(BaseModel):
    id: UUID
    owner_id: UUID
    slug: str
    client_name: str
    client_email: str | None = None
    vertical_preset: str | None = None
    currency: Currency
    booking_url: str | None = None
    valid_until: date | None = None
    hide_branding: bool
    status: ProposalStatus
    scenario_mode: ScenarioMode
    roi_inputs: ROIInputs
    roi_outputs: ROIOutputs
    floor_price: Decimal
    ceiling_5x: Decimal
    below_floor: bool
    above_ceiling: bool
    discovery_fee: Decimal
    monthly_retainer: Decimal
    faq_items: list[FAQItemResponse]
    view_count: int
    last_viewed_at: datetime | None = None
    accepted_tier_id: UUID | None = None
    accepted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    tiers: list[TierResponse]

    @classmethod
    def from_records(
        cls,
        proposal: dict[str, Any],
        tier_rows: list[dict[str, Any]],
    ) -> "ProposalResponse":
        """Build a full owner view from DB rows, including computed guardrail flags."""
        roi_inputs = ROIInputs.model_validate(proposal["roi_inputs"])
        roi_outputs = ROIOutputs.model_validate(proposal["roi_outputs"])
        discovery_fee = Decimal(str(proposal.get("discovery_fee", "0")))
        monthly_retainer = Decimal(str(proposal.get("monthly_retainer", "0")))

        sorted_tiers = sorted(
            tier_rows,
            key=lambda row: int(
                row.get("sort_order", TIER_SORT_ORDER[row["tier_key"]])
            ),
        )

        tier_responses: list[TierResponse] = []
        for row in sorted_tiers:
            computed = calculate_tier_pricing(
                tier=TierPricingInput(
                    tier_key=row["tier_key"],
                    build_fee=Decimal(str(row["build_fee"])),
                ),
                discovery_fee=discovery_fee,
                monthly_retainer=monthly_retainer,
                total_annual_problem_cost=roi_outputs.total_annual_problem_cost,
                ceiling_5x=roi_outputs.ceiling_5x,
                floor_price=roi_outputs.floor_price,
            )
            tier_responses.append(
                TierResponse(
                    id=row["id"],
                    proposal_id=row["proposal_id"],
                    tier_key=row["tier_key"],
                    name=row["name"],
                    build_fee=computed.build_fee,
                    is_recommended=bool(row.get("is_recommended", False)),
                    deliverables=list(row.get("deliverables") or []),
                    scope_boundaries=str(row.get("scope_boundaries") or ""),
                    revision_cap=int(row.get("revision_cap", 2)),
                    year_1_total=computed.year_1_total,
                    roi_multiple=computed.roi_multiple,
                    net_year_1_value=computed.net_year_1_value,
                    payback_months=computed.payback_months,
                    sort_order=int(
                        row.get("sort_order", TIER_SORT_ORDER[row["tier_key"]])
                    ),
                    below_floor=computed.below_floor,
                    above_ceiling=computed.above_ceiling,
                )
            )

        return cls(
            id=proposal["id"],
            owner_id=proposal["owner_id"],
            slug=proposal["slug"],
            client_name=proposal["client_name"],
            client_email=proposal.get("client_email"),
            vertical_preset=proposal.get("vertical_preset"),
            currency=proposal["currency"],
            booking_url=proposal.get("booking_url"),
            valid_until=proposal.get("valid_until"),
            hide_branding=bool(proposal.get("hide_branding", False)),
            status=proposal["status"],
            scenario_mode=proposal["scenario_mode"],
            roi_inputs=roi_inputs,
            roi_outputs=roi_outputs,
            floor_price=roi_outputs.floor_price,
            ceiling_5x=roi_outputs.ceiling_5x,
            below_floor=any(tier.below_floor for tier in tier_responses),
            above_ceiling=any(tier.above_ceiling for tier in tier_responses),
            discovery_fee=discovery_fee,
            monthly_retainer=monthly_retainer,
            faq_items=[
                FAQItemResponse.model_validate(item)
                for item in (proposal.get("faq_items") or [])
            ],
            view_count=int(proposal.get("view_count", 0)),
            last_viewed_at=proposal.get("last_viewed_at"),
            accepted_tier_id=proposal.get("accepted_tier_id"),
            accepted_at=proposal.get("accepted_at"),
            created_at=proposal["created_at"],
            updated_at=proposal["updated_at"],
            tiers=tier_responses,
        )


class PublicROIInputs(BaseModel):
    """Sanitized ROI inputs excluding private freelancer estimation fields."""

    staff_count: Decimal
    hours_per_week: Decimal
    hourly_rate: Decimal
    missed_jobs_per_month: Decimal
    avg_ticket_value: Decimal


class PublicROIOutputs(BaseModel):
    """Sanitized ROI outputs excluding private floor_price and ceiling_5x."""

    scenario_mode: ScenarioMode
    annual_labor_cost: Decimal
    annual_lost_revenue: Decimal
    base_annual_problem_cost: Decimal
    total_annual_problem_cost: Decimal
    scenarios: ScenarioBreakdown


class PublicTierResponse(BaseModel):
    """Sanitized tier representation for client-facing proposal views."""

    id: UUID
    tier_key: TierKey
    name: str
    build_fee: Decimal
    is_recommended: bool
    deliverables: list[str]
    scope_boundaries: str
    revision_cap: int
    year_1_total: Decimal
    roi_multiple: Decimal
    net_year_1_value: Decimal
    payback_months: Decimal | None
    sort_order: int


class PublicProposalResponse(BaseModel):
    """Sanitized client view omitting private pricing fields and internal ceiling."""

    slug: str
    client_name: str
    vertical_preset: str | None = None
    currency: Currency
    booking_url: str | None = None
    valid_until: date | None = None
    agency_name: str | None = None
    show_branding: bool
    status: ProposalStatus
    scenario_mode: ScenarioMode
    roi_inputs: PublicROIInputs
    roi_outputs: PublicROIOutputs
    discovery_fee: Decimal
    monthly_retainer: Decimal
    faq_items: list[FAQItemResponse]
    tiers: list[PublicTierResponse]
    accepted_tier_id: UUID | None = None
    accepted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    @classmethod
    def from_records(
        cls,
        proposal: dict[str, Any],
        tier_rows: list[dict[str, Any]],
        *,
        agency_name: str | None,
        owner_is_pro: bool,
    ) -> "PublicProposalResponse":
        """Build a sanitized public view that strips private pricing fields."""
        raw_inputs = proposal["roi_inputs"]
        raw_outputs = proposal["roi_outputs"]
        total_annual_problem_cost = Decimal(
            str(raw_outputs["total_annual_problem_cost"])
        )

        show_branding = (
            True if not owner_is_pro else not bool(proposal.get("hide_branding", False))
        )

        sorted_tiers = sorted(
            tier_rows,
            key=lambda row: int(
                row.get("sort_order", TIER_SORT_ORDER[row["tier_key"]])
            ),
        )

        public_tiers: list[PublicTierResponse] = []
        for row in sorted_tiers:
            year_1_total = Decimal(str(row["year_1_total"]))
            net_year_1_value, payback_months = compute_tier_value_metrics(
                year_1_total=year_1_total,
                total_annual_problem_cost=total_annual_problem_cost,
            )
            public_tiers.append(
                PublicTierResponse(
                    id=row["id"],
                    tier_key=row["tier_key"],
                    name=row["name"],
                    build_fee=Decimal(str(row["build_fee"])),
                    is_recommended=bool(row.get("is_recommended", False)),
                    deliverables=list(row.get("deliverables") or []),
                    scope_boundaries=str(row.get("scope_boundaries") or ""),
                    revision_cap=int(row.get("revision_cap", 2)),
                    year_1_total=year_1_total,
                    roi_multiple=Decimal(str(row["roi_multiple"])),
                    net_year_1_value=net_year_1_value,
                    payback_months=payback_months,
                    sort_order=int(
                        row.get("sort_order", TIER_SORT_ORDER[row["tier_key"]])
                    ),
                )
            )

        return cls(
            slug=proposal["slug"],
            client_name=proposal["client_name"],
            vertical_preset=proposal.get("vertical_preset"),
            currency=proposal["currency"],
            booking_url=proposal.get("booking_url"),
            valid_until=proposal.get("valid_until"),
            agency_name=agency_name,
            show_branding=show_branding,
            status=proposal["status"],
            scenario_mode=proposal["scenario_mode"],
            roi_inputs=PublicROIInputs(
                staff_count=Decimal(str(raw_inputs["staff_count"])),
                hours_per_week=Decimal(str(raw_inputs["hours_per_week"])),
                hourly_rate=Decimal(str(raw_inputs["hourly_rate"])),
                missed_jobs_per_month=Decimal(str(raw_inputs["missed_jobs_per_month"])),
                avg_ticket_value=Decimal(str(raw_inputs["avg_ticket_value"])),
            ),
            roi_outputs=PublicROIOutputs(
                scenario_mode=raw_outputs["scenario_mode"],
                annual_labor_cost=Decimal(str(raw_outputs["annual_labor_cost"])),
                annual_lost_revenue=Decimal(str(raw_outputs["annual_lost_revenue"])),
                base_annual_problem_cost=Decimal(
                    str(raw_outputs["base_annual_problem_cost"])
                ),
                total_annual_problem_cost=total_annual_problem_cost,
                scenarios=ScenarioBreakdown.model_validate(raw_outputs["scenarios"]),
            ),
            discovery_fee=Decimal(str(proposal.get("discovery_fee", "0"))),
            monthly_retainer=Decimal(str(proposal.get("monthly_retainer", "0"))),
            faq_items=[
                FAQItemResponse.model_validate(item)
                for item in (proposal.get("faq_items") or [])
            ],
            tiers=public_tiers,
            accepted_tier_id=proposal.get("accepted_tier_id"),
            accepted_at=proposal.get("accepted_at"),
            created_at=proposal["created_at"],
            updated_at=proposal["updated_at"],
        )


class AcceptTierRequest(BaseModel):
    tier_id: UUID
    client_name: str | None = Field(default=None, max_length=120)


class ProfileResponse(BaseModel):
    id: UUID
    email: str
    agency_name: str | None = None
    default_hourly_rate: Decimal = Decimal("150.00")
    default_currency: Currency = "USD"
    default_booking_url: str | None = None
    is_pro: bool = False
    created_at: datetime | None = None


class ProfileUpdate(BaseModel):
    """Owner-editable profile settings. Explicitly forbids is_pro or unknown fields."""

    model_config = ConfigDict(extra="forbid")

    agency_name: str | None = Field(default=None, max_length=120)
    default_hourly_rate: Decimal | None = Field(default=None, ge=0, le=100000)
    default_currency: Currency | None = None
    default_booking_url: str | None = Field(
        default=None, max_length=MAX_BOOKING_URL_LENGTH
    )

    @field_validator("agency_name")
    @classmethod
    def check_agency_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @field_validator("default_booking_url")
    @classmethod
    def check_default_booking_url(cls, value: str | None) -> str | None:
        return _validate_booking_url(value)


class BootstrapResponse(BaseModel):
    profile: ProfileResponse
    proposals: list[ProposalResponse]
