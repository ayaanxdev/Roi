"""Pure, deterministic ROI and tier pricing calculations using Decimal."""

from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated, Literal

from pydantic import BaseModel, Field, validate_call

ScenarioMode = Literal["conservative", "realistic", "optimistic"]
TierKey = Literal["small", "core", "full"]

TWO_PLACES = Decimal("0.01")
WEEKS_PER_YEAR = Decimal("50")
MONTHS_PER_YEAR = Decimal("12")
CEILING_DIVISOR = Decimal("5")
FLOOR_MULTIPLIER = Decimal("2")

SCENARIO_MULTIPLIERS: dict[ScenarioMode, Decimal] = {
    "conservative": Decimal("0.7"),
    "realistic": Decimal("1.0"),
    "optimistic": Decimal("1.3"),
}


def round_decimal(value: Decimal) -> Decimal:
    """Round a Decimal to 2 decimal places using ROUND_HALF_UP."""
    return value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def compute_tier_value_metrics(
    year_1_total: Decimal,
    total_annual_problem_cost: Decimal,
) -> tuple[Decimal, Decimal | None]:
    """Compute net Year-1 value and payback period in months."""
    net_year_1_value = round_decimal(total_annual_problem_cost - year_1_total)
    if total_annual_problem_cost <= Decimal("0"):
        payback_months: Decimal | None = None
    elif year_1_total <= Decimal("0"):
        payback_months = Decimal("0.00")
    else:
        payback_months = round_decimal(
            (year_1_total / total_annual_problem_cost) * MONTHS_PER_YEAR
        )
    return net_year_1_value, payback_months


class ROIInputs(BaseModel):
    staff_count: Decimal = Field(ge=0)
    hours_per_week: Decimal = Field(ge=0)
    hourly_rate: Decimal = Field(ge=0)
    missed_jobs_per_month: Decimal = Field(ge=0)
    avg_ticket_value: Decimal = Field(ge=0)
    gut_estimate_hours: Decimal = Field(default=Decimal("0"), ge=0)
    target_hourly_rate: Decimal = Field(default=Decimal("0"), ge=0)


class ScenarioBreakdown(BaseModel):
    conservative: Decimal
    realistic: Decimal
    optimistic: Decimal


class ROIOutputs(BaseModel):
    scenario_mode: ScenarioMode
    annual_labor_cost: Decimal
    annual_lost_revenue: Decimal
    base_annual_problem_cost: Decimal
    total_annual_problem_cost: Decimal
    scenarios: ScenarioBreakdown
    ceiling_5x: Decimal
    floor_price: Decimal


class TierPricingInput(BaseModel):
    tier_key: TierKey
    build_fee: Decimal = Field(ge=0)


class TierPricingOutput(BaseModel):
    tier_key: TierKey
    build_fee: Decimal
    year_1_total: Decimal
    roi_multiple: Decimal
    net_year_1_value: Decimal
    payback_months: Decimal | None
    below_floor: bool
    above_ceiling: bool


class ProposalMathResult(BaseModel):
    roi_outputs: ROIOutputs
    tiers: list[TierPricingOutput]


@validate_call
def calculate_roi(
    inputs: ROIInputs,
    scenario_mode: ScenarioMode = "realistic",
) -> ROIOutputs:
    """Compute annual problem costs, scenario values, 5x ceiling, and floor price."""
    raw_labor_cost = (
        inputs.staff_count * inputs.hours_per_week * inputs.hourly_rate * WEEKS_PER_YEAR
    )
    raw_lost_revenue = (
        inputs.missed_jobs_per_month * inputs.avg_ticket_value * MONTHS_PER_YEAR
    )
    raw_base_total = raw_labor_cost + raw_lost_revenue

    scenarios = ScenarioBreakdown(
        conservative=round_decimal(
            raw_base_total * SCENARIO_MULTIPLIERS["conservative"]
        ),
        realistic=round_decimal(raw_base_total * SCENARIO_MULTIPLIERS["realistic"]),
        optimistic=round_decimal(raw_base_total * SCENARIO_MULTIPLIERS["optimistic"]),
    )

    scenario_multiplier = SCENARIO_MULTIPLIERS[scenario_mode]
    raw_adjusted_total = raw_base_total * scenario_multiplier
    raw_ceiling_5x = raw_adjusted_total / CEILING_DIVISOR
    raw_floor_price = (
        inputs.gut_estimate_hours * FLOOR_MULTIPLIER
    ) * inputs.target_hourly_rate

    return ROIOutputs(
        scenario_mode=scenario_mode,
        annual_labor_cost=round_decimal(raw_labor_cost),
        annual_lost_revenue=round_decimal(raw_lost_revenue),
        base_annual_problem_cost=round_decimal(raw_base_total),
        total_annual_problem_cost=round_decimal(raw_adjusted_total),
        scenarios=scenarios,
        ceiling_5x=round_decimal(raw_ceiling_5x),
        floor_price=round_decimal(raw_floor_price),
    )


NonNegativeDecimal = Annotated[Decimal, Field(ge=0)]


@validate_call
def calculate_tier_pricing(
    tier: TierPricingInput,
    discovery_fee: NonNegativeDecimal,
    monthly_retainer: NonNegativeDecimal,
    total_annual_problem_cost: NonNegativeDecimal,
    ceiling_5x: NonNegativeDecimal,
    floor_price: NonNegativeDecimal,
) -> TierPricingOutput:
    """Compute Year 1 investment, ROI multiple, net value, payback, and guardrails."""
    raw_year_1_total = (
        discovery_fee + tier.build_fee + (MONTHS_PER_YEAR * monthly_retainer)
    )
    year_1_total = round_decimal(raw_year_1_total)
    build_fee = round_decimal(tier.build_fee)

    if raw_year_1_total == Decimal("0"):
        roi_multiple = Decimal("0.00")
    else:
        roi_multiple = round_decimal(total_annual_problem_cost / raw_year_1_total)

    net_year_1_value, payback_months = compute_tier_value_metrics(
        year_1_total=raw_year_1_total,
        total_annual_problem_cost=total_annual_problem_cost,
    )

    return TierPricingOutput(
        tier_key=tier.tier_key,
        build_fee=build_fee,
        year_1_total=year_1_total,
        roi_multiple=roi_multiple,
        net_year_1_value=net_year_1_value,
        payback_months=payback_months,
        below_floor=build_fee < floor_price,
        above_ceiling=year_1_total > ceiling_5x,
    )


@validate_call
def calculate_proposal_math(
    inputs: ROIInputs,
    tiers: list[TierPricingInput],
    discovery_fee: NonNegativeDecimal = Decimal("0"),
    monthly_retainer: NonNegativeDecimal = Decimal("0"),
    scenario_mode: ScenarioMode = "realistic",
) -> ProposalMathResult:
    """Compute ROI outputs and pricing metrics for all tiers in a proposal."""
    roi_outputs = calculate_roi(inputs=inputs, scenario_mode=scenario_mode)
    tier_outputs = [
        calculate_tier_pricing(
            tier=tier,
            discovery_fee=discovery_fee,
            monthly_retainer=monthly_retainer,
            total_annual_problem_cost=roi_outputs.total_annual_problem_cost,
            ceiling_5x=roi_outputs.ceiling_5x,
            floor_price=roi_outputs.floor_price,
        )
        for tier in tiers
    ]
    return ProposalMathResult(roi_outputs=roi_outputs, tiers=tier_outputs)
