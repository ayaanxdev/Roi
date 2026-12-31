"""Unit tests for backend.app.math_engine."""

from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.math_engine import (
    ROIInputs,
    TierPricingInput,
    calculate_proposal_math,
    calculate_roi,
    calculate_tier_pricing,
)


def _sample_inputs() -> ROIInputs:
    return ROIInputs(
        staff_count=Decimal("2"),
        hours_per_week=Decimal("10"),
        hourly_rate=Decimal("50"),
        missed_jobs_per_month=Decimal("4"),
        avg_ticket_value=Decimal("1250"),
        gut_estimate_hours=Decimal("40"),
        target_hourly_rate=Decimal("150"),
    )


def test_calculate_roi_realistic_exact_values() -> None:
    result = calculate_roi(_sample_inputs(), scenario_mode="realistic")

    # 2 * 10 * 50 * 50 = 50,000.00
    assert result.annual_labor_cost == Decimal("50000.00")
    # 4 * 1250 * 12 = 60,000.00
    assert result.annual_lost_revenue == Decimal("60000.00")
    # 50,000 + 60,000 = 110,000.00
    assert result.base_annual_problem_cost == Decimal("110000.00")
    assert result.total_annual_problem_cost == Decimal("110000.00")
    # Scenarios: 0.7x, 1.0x, 1.3x
    assert result.scenarios.conservative == Decimal("77000.00")
    assert result.scenarios.realistic == Decimal("110000.00")
    assert result.scenarios.optimistic == Decimal("143000.00")
    # 110,000 / 5 = 22,000.00
    assert result.ceiling_5x == Decimal("22000.00")
    # (40 * 2) * 150 = 12,000.00
    assert result.floor_price == Decimal("12000.00")


@pytest.mark.parametrize(
    ("mode", "expected_total", "expected_ceiling"),
    [
        ("conservative", Decimal("77000.00"), Decimal("15400.00")),
        ("realistic", Decimal("110000.00"), Decimal("22000.00")),
        ("optimistic", Decimal("143000.00"), Decimal("28600.00")),
    ],
)
def test_calculate_roi_scenario_multipliers(
    mode: str,
    expected_total: Decimal,
    expected_ceiling: Decimal,
) -> None:
    result = calculate_roi(_sample_inputs(), scenario_mode=mode)  # type: ignore[arg-type]

    assert result.scenario_mode == mode
    assert result.total_annual_problem_cost == expected_total
    assert result.ceiling_5x == expected_ceiling
    assert result.base_annual_problem_cost == Decimal("110000.00")


def test_calculate_tier_pricing_zero_year_1_total_returns_zero_roi() -> None:
    tier_out = calculate_tier_pricing(
        tier=TierPricingInput(tier_key="small", build_fee=Decimal("0")),
        discovery_fee=Decimal("0"),
        monthly_retainer=Decimal("0"),
        total_annual_problem_cost=Decimal("100000.00"),
        ceiling_5x=Decimal("20000.00"),
        floor_price=Decimal("5000.00"),
    )

    assert tier_out.year_1_total == Decimal("0.00")
    assert tier_out.roi_multiple == Decimal("0.00")
    assert tier_out.net_year_1_value == Decimal("100000.00")
    assert tier_out.payback_months == Decimal("0.00")
    assert tier_out.below_floor is True
    assert tier_out.above_ceiling is False


def test_calculate_tier_pricing_zero_problem_cost_payback_is_none() -> None:
    tier_out = calculate_tier_pricing(
        tier=TierPricingInput(tier_key="core", build_fee=Decimal("5000")),
        discovery_fee=Decimal("0"),
        monthly_retainer=Decimal("0"),
        total_annual_problem_cost=Decimal("0.00"),
        ceiling_5x=Decimal("0.00"),
        floor_price=Decimal("2000.00"),
    )
    assert tier_out.net_year_1_value == Decimal("-5000.00")
    assert tier_out.payback_months is None


def test_calculate_tier_pricing_net_value_and_payback_rounding() -> None:
    tier_out = calculate_tier_pricing(
        tier=TierPricingInput(tier_key="core", build_fee=Decimal("15000")),
        discovery_fee=Decimal("1500"),
        monthly_retainer=Decimal("500"),
        total_annual_problem_cost=Decimal("110000.00"),
        ceiling_5x=Decimal("22000.00"),
        floor_price=Decimal("12000.00"),
    )
    # year_1_total = 22500.00, net = 87500.00
    # payback = (22500 / 110000) * 12 = 2.4545... -> 2.45
    assert tier_out.year_1_total == Decimal("22500.00")
    assert tier_out.net_year_1_value == Decimal("87500.00")
    assert tier_out.payback_months == Decimal("2.45")


def test_payback_months_round_half_up_midpoint() -> None:
    # (1 / 2400) * 12 = 0.005 -> 0.01 (ROUND_HALF_UP, not banker's 0.00)
    tier_out = calculate_tier_pricing(
        tier=TierPricingInput(tier_key="small", build_fee=Decimal("1")),
        discovery_fee=Decimal("0"),
        monthly_retainer=Decimal("0"),
        total_annual_problem_cost=Decimal("2400.00"),
        ceiling_5x=Decimal("480.00"),
        floor_price=Decimal("0.00"),
    )
    assert tier_out.net_year_1_value == Decimal("2399.00")
    assert tier_out.payback_months == Decimal("0.01")


def test_calculate_tier_pricing_guardrail_flags() -> None:
    # floor = 12,000.00, ceiling = 22,000.00, problem cost = 110,000.00
    below = calculate_tier_pricing(
        tier=TierPricingInput(tier_key="small", build_fee=Decimal("11999.99")),
        discovery_fee=Decimal("1000"),
        monthly_retainer=Decimal("500"),
        total_annual_problem_cost=Decimal("110000.00"),
        ceiling_5x=Decimal("22000.00"),
        floor_price=Decimal("12000.00"),
    )
    assert below.year_1_total == Decimal("18999.99")
    assert below.roi_multiple == Decimal("5.79")
    assert below.below_floor is True
    assert below.above_ceiling is False

    exact_bounds = calculate_tier_pricing(
        tier=TierPricingInput(tier_key="core", build_fee=Decimal("12000.00")),
        discovery_fee=Decimal("4000"),
        monthly_retainer=Decimal("500"),
        total_annual_problem_cost=Decimal("110000.00"),
        ceiling_5x=Decimal("22000.00"),
        floor_price=Decimal("12000.00"),
    )
    assert exact_bounds.year_1_total == Decimal("22000.00")
    assert exact_bounds.roi_multiple == Decimal("5.00")
    assert exact_bounds.below_floor is False
    assert exact_bounds.above_ceiling is False

    above = calculate_tier_pricing(
        tier=TierPricingInput(tier_key="full", build_fee=Decimal("20000.00")),
        discovery_fee=Decimal("1500"),
        monthly_retainer=Decimal("500"),
        total_annual_problem_cost=Decimal("110000.00"),
        ceiling_5x=Decimal("22000.00"),
        floor_price=Decimal("12000.00"),
    )
    assert above.year_1_total == Decimal("27500.00")
    assert above.roi_multiple == Decimal("4.00")
    assert above.below_floor is False
    assert above.above_ceiling is True


def test_decimal_rounding_half_up() -> None:
    inputs = ROIInputs(
        staff_count=Decimal("1"),
        hours_per_week=Decimal("1.005"),
        hourly_rate=Decimal("1"),
        missed_jobs_per_month=Decimal("0"),
        avg_ticket_value=Decimal("0"),
        gut_estimate_hours=Decimal("1.5"),
        target_hourly_rate=Decimal("33.335"),
    )
    result = calculate_roi(inputs, scenario_mode="conservative")

    # labor = 1 * 1.005 * 1 * 50 = 50.25
    assert result.annual_labor_cost == Decimal("50.25")
    # 50.25 * 0.7 = 35.175 -> 35.18 (ROUND_HALF_UP)
    assert result.total_annual_problem_cost == Decimal("35.18")
    # 35.175 / 5 = 7.035 -> 7.04 (ROUND_HALF_UP)
    assert result.ceiling_5x == Decimal("7.04")
    # (1.5 * 2) * 33.335 = 100.005 -> 100.01 (ROUND_HALF_UP)
    assert result.floor_price == Decimal("100.01")


def test_calculate_proposal_math_end_to_end() -> None:
    tiers = [
        TierPricingInput(tier_key="small", build_fee=Decimal("8000")),
        TierPricingInput(tier_key="core", build_fee=Decimal("15000")),
        TierPricingInput(tier_key="full", build_fee=Decimal("24000")),
    ]
    result = calculate_proposal_math(
        inputs=_sample_inputs(),
        tiers=tiers,
        discovery_fee=Decimal("1500"),
        monthly_retainer=Decimal("500"),
        scenario_mode="realistic",
    )

    assert len(result.tiers) == 3
    assert [t.tier_key for t in result.tiers] == ["small", "core", "full"]
    assert [t.year_1_total for t in result.tiers] == [
        Decimal("15500.00"),
        Decimal("22500.00"),
        Decimal("31500.00"),
    ]
    assert [t.below_floor for t in result.tiers] == [True, False, False]
    assert [t.above_ceiling for t in result.tiers] == [False, True, True]
    assert result.tiers[0].roi_multiple == Decimal("7.10")
    assert result.tiers[1].roi_multiple == Decimal("4.89")
    assert result.tiers[2].roi_multiple == Decimal("3.49")


def test_validation_rejects_negative_and_invalid_values() -> None:
    with pytest.raises(ValidationError):
        ROIInputs(
            staff_count=Decimal("-1"),
            hours_per_week=Decimal("10"),
            hourly_rate=Decimal("50"),
            missed_jobs_per_month=Decimal("1"),
            avg_ticket_value=Decimal("100"),
        )

    with pytest.raises(ValidationError):
        TierPricingInput(tier_key="enterprise", build_fee=Decimal("1000"))  # type: ignore[arg-type]

    with pytest.raises(ValidationError):
        calculate_roi(_sample_inputs(), scenario_mode="aggressive")  # type: ignore[arg-type]

    with pytest.raises(ValidationError):
        calculate_tier_pricing(
            tier=TierPricingInput(tier_key="core", build_fee=Decimal("1000")),
            discovery_fee=Decimal("-100"),
            monthly_retainer=Decimal("0"),
            total_annual_problem_cost=Decimal("10000"),
            ceiling_5x=Decimal("2000"),
            floor_price=Decimal("500"),
        )

    with pytest.raises(ValidationError):
        calculate_tier_pricing(
            tier=TierPricingInput(tier_key="core", build_fee=Decimal("1000")),
            discovery_fee=Decimal("0"),
            monthly_retainer=Decimal("-50"),
            total_annual_problem_cost=Decimal("10000"),
            ceiling_5x=Decimal("2000"),
            floor_price=Decimal("500"),
        )
