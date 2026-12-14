// Deterministic, seeded synthetic data generator for Momentus scale qualification (S0-S3).
// Never uses production data; targets only disposable local/isolated PostgreSQL 15 databases.
import { createHash } from "node:crypto";

export const SCALE_TIERS = {
  S0: { trainees: 500, avgWorkouts: 80, avgMetrics: 40, avgMessages: 60, avgMedia: 12, avgPayments: 6 },
  S1: { trainees: 2000, avgWorkouts: 160, avgMetrics: 80, avgMessages: 120, avgMedia: 24, avgPayments: 12 },
  S2: { trainees: 10000, avgWorkouts: 240, avgMetrics: 120, avgMessages: 180, avgMedia: 10, avgPayments: 18 },
  S3: { trainees: 100000, avgWorkouts: 240, avgMetrics: 120, avgMessages: 180, avgMedia: 10, avgPayments: 18 },
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function deterministicUuid(namespace, index) {
  const hex = createHash("sha256").update(`${namespace}:${index}`).digest("hex").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Generates a deterministic synthetic dataset manifest with skewed activity distributions
 * (heavy users, inactive users, long-running multi-year users, and edge cases).
 */
export function buildSyntheticManifest({ tier = "S0", seed = 20261214, overrideTrainees = null } = {}) {
  const cfg = SCALE_TIERS[tier] ?? SCALE_TIERS.S0;
  const traineeCount = overrideTrainees ?? cfg.trainees;
  const rng = mulberry32(seed);
  const tiers = ["online_basic", "online_premium", "private", "shared"];
  const statuses = ["active", "active", "active", "frozen", "onboarding", "ended"];

  let expectedWorkouts = 0;
  let expectedSets = 0;
  let expectedMetrics = 0;
  let expectedMessages = 0;
  let expectedMedia = 0;
  let expectedPayments = 0;
  let expectedGrossIlsMinor = 0;

  const trainees = [];
  for (let i = 0; i < traineeCount; i++) {
    const u = rng();
    // Skewed activity factor: 15% power users (2.5x), 65% normal (1x), 20% inactive/churned (0.2x)
    const activityFactor = u < 0.15 ? 2.5 : u < 0.8 ? 1.0 : 0.2;
    const wCount = Math.max(1, Math.round(cfg.avgWorkouts * activityFactor * (0.7 + rng() * 0.6)));
    const mCount = Math.max(1, Math.round(cfg.avgMetrics * activityFactor * (0.6 + rng() * 0.8)));
    const msgCount = Math.max(1, Math.round(cfg.avgMessages * activityFactor));
    const mediaCount = Math.max(0, Math.round(cfg.avgMedia * activityFactor));
    const payCount = Math.max(1, Math.round(cfg.avgPayments * (0.5 + rng())));
    const planTier = tiers[Math.floor(rng() * tiers.length)];
    const status = statuses[Math.floor(rng() * statuses.length)];
    const payAmountMinor = planTier === "private" ? 120000 : planTier === "shared" ? 85000 : planTier === "online_premium" ? 55000 : 35000;

    expectedWorkouts += wCount;
    expectedSets += wCount * 12; // avg 4 exercises x 3 sets
    expectedMetrics += mCount;
    expectedMessages += msgCount;
    expectedMedia += mediaCount;
    expectedPayments += payCount;
    expectedGrossIlsMinor += payCount * payAmountMinor;

    trainees.push({
      index: i,
      userId: deterministicUuid(`user:${seed}`, i),
      relationshipId: deterministicUuid(`rel:${seed}`, i),
      membershipId: deterministicUuid(`mem:${seed}`, i),
      name: `מתאמנת סינתטית ${String(i + 1).padStart(6, "0")}`,
      email: `synthetic-${seed}-${i}@example.invalid`,
      tier: planTier,
      status,
      wCount,
      mCount,
      msgCount,
      mediaCount,
      payCount,
      payAmountMinor,
    });
  }

  return {
    tier,
    seed,
    traineeCount,
    expectedCounts: {
      trainees: traineeCount,
      memberships: traineeCount,
      calendar_workouts: expectedWorkouts,
      workout_sets_estimated: expectedSets,
      progress_metrics: expectedMetrics,
      chat_messages: expectedMessages,
      private_media: expectedMedia,
      payment_records: expectedPayments,
      totalMeaningfulRecords:
        traineeCount * 2 + expectedWorkouts + expectedSets + expectedMetrics + expectedMessages + expectedMedia + expectedPayments,
    },
    expectedFinancials: {
      currency: "ILS",
      grossMinor: expectedGrossIlsMinor,
    },
    trainees,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const tier = process.env.SCALE_TIER ?? "S0";
  const manifest = buildSyntheticManifest({ tier });
  console.log(JSON.stringify({
    tier: manifest.tier,
    seed: manifest.seed,
    expectedCounts: manifest.expectedCounts,
    expectedFinancials: manifest.expectedFinancials,
  }, null, 2));
}
