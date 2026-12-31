import type {
  RoiInputs,
  RoiOutputs,
  ScenarioBreakdown,
  ScenarioMode,
  TierDraft,
  TierPricingOutput,
} from '../types/proposal.ts'

const WEEKS_PER_YEAR = 50
const MONTHS_PER_YEAR = 12
const CEILING_DIVISOR = 5
const FLOOR_MULTIPLIER = 2

export const SCENARIO_MULTIPLIERS: Record<ScenarioMode, number> = {
  conservative: 0.7,
  realistic: 1.0,
  optimistic: 1.3,
}

export function isScenarioMode(value: string | null): value is ScenarioMode {
  return (
    value === 'conservative' || value === 'realistic' || value === 'optimistic'
  )
}

/** Round to 2 decimal places using half-up semantics, mirroring Python Decimal ROUND_HALF_UP. */
export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0
  const sign = value < 0 ? -1 : 1
  const abs = Math.abs(value)
  return (sign * Math.floor(abs * 100 + 0.5 + 1e-9)) / 100
}

function nonNegative(value: number): number {
  return Number.isFinite(value) && value >= 0 ? value : 0
}

export function computeTierValueMetrics(
  year1Total: number,
  totalAnnualProblemCost: number,
): { netYear1Value: number; paybackMonths: number | null } {
  const safeYear1 = nonNegative(year1Total)
  const safeCost = nonNegative(totalAnnualProblemCost)
  const netYear1Value = roundCurrency(safeCost - safeYear1)

  if (safeCost <= 0) {
    return { netYear1Value, paybackMonths: null }
  }
  if (safeYear1 <= 0) {
    return { netYear1Value, paybackMonths: 0 }
  }
  return {
    netYear1Value,
    paybackMonths: roundCurrency((safeYear1 / safeCost) * MONTHS_PER_YEAR),
  }
}

export function calculateRoi(
  inputs: RoiInputs,
  scenarioMode: ScenarioMode = 'realistic',
): RoiOutputs {
  const staffCount = nonNegative(inputs.staffCount)
  const hoursPerWeek = nonNegative(inputs.hoursPerWeek)
  const hourlyRate = nonNegative(inputs.hourlyRate)
  const missedJobsPerMonth = nonNegative(inputs.missedJobsPerMonth)
  const avgTicketValue = nonNegative(inputs.avgTicketValue)
  const gutEstimateHours = nonNegative(inputs.gutEstimateHours)
  const targetHourlyRate = nonNegative(inputs.targetHourlyRate)

  const rawLaborCost = staffCount * hoursPerWeek * hourlyRate * WEEKS_PER_YEAR
  const rawLostRevenue = missedJobsPerMonth * avgTicketValue * MONTHS_PER_YEAR
  const rawBaseTotal = rawLaborCost + rawLostRevenue

  const scenarios: ScenarioBreakdown = {
    conservative: roundCurrency(rawBaseTotal * SCENARIO_MULTIPLIERS.conservative),
    realistic: roundCurrency(rawBaseTotal * SCENARIO_MULTIPLIERS.realistic),
    optimistic: roundCurrency(rawBaseTotal * SCENARIO_MULTIPLIERS.optimistic),
  }

  const rawAdjustedTotal = rawBaseTotal * SCENARIO_MULTIPLIERS[scenarioMode]
  const rawCeiling5x = rawAdjustedTotal / CEILING_DIVISOR
  const rawFloorPrice = gutEstimateHours * FLOOR_MULTIPLIER * targetHourlyRate

  return {
    scenarioMode,
    annualLaborCost: roundCurrency(rawLaborCost),
    annualLostRevenue: roundCurrency(rawLostRevenue),
    baseAnnualProblemCost: roundCurrency(rawBaseTotal),
    totalAnnualProblemCost: roundCurrency(rawAdjustedTotal),
    scenarios,
    ceiling5x: roundCurrency(rawCeiling5x),
    floorPrice: roundCurrency(rawFloorPrice),
  }
}

export function calculateTierPricing(
  tier: Pick<TierDraft, 'tierKey' | 'buildFee'>,
  discoveryFee: number,
  monthlyRetainer: number,
  totalAnnualProblemCost: number,
  ceiling5x: number,
  floorPrice: number,
): TierPricingOutput {
  const safeBuild = nonNegative(tier.buildFee)
  const safeDiscovery = nonNegative(discoveryFee)
  const safeRetainer = nonNegative(monthlyRetainer)
  const rawYear1Total = safeDiscovery + safeBuild + MONTHS_PER_YEAR * safeRetainer
  const year1Total = roundCurrency(rawYear1Total)
  const buildFee = roundCurrency(safeBuild)
  const roiMultiple =
    rawYear1Total === 0 ? 0 : roundCurrency(totalAnnualProblemCost / rawYear1Total)

  const { netYear1Value, paybackMonths } = computeTierValueMetrics(
    rawYear1Total,
    totalAnnualProblemCost,
  )

  return {
    tierKey: tier.tierKey,
    buildFee,
    year1Total,
    roiMultiple,
    netYear1Value,
    paybackMonths,
    belowFloor: buildFee < floorPrice,
    aboveCeiling: year1Total > ceiling5x,
  }
}

export function calculateProposalMath(
  inputs: RoiInputs,
  tiers: Array<Pick<TierDraft, 'tierKey' | 'buildFee'>>,
  discoveryFee = 0,
  monthlyRetainer = 0,
  scenarioMode: ScenarioMode = 'realistic',
): { roiOutputs: RoiOutputs; tiers: TierPricingOutput[] } {
  const roiOutputs = calculateRoi(inputs, scenarioMode)
  const computedTiers = tiers.map((tier) =>
    calculateTierPricing(
      tier,
      discoveryFee,
      monthlyRetainer,
      roiOutputs.totalAnnualProblemCost,
      roiOutputs.ceiling5x,
      roiOutputs.floorPrice,
    ),
  )
  return { roiOutputs, tiers: computedTiers }
}
