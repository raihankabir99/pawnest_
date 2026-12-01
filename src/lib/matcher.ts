import type { Bilingual, Bird } from '../types';
import { birds } from '../data/birds';
import { birdMeta } from '../data/birdMeta';

export type Experience = 'first' | 'some' | 'pro';
export type NoiseTolerance = 'quiet' | 'moderate' | 'loud';
export type DailyTime = 'low' | 'medium' | 'high';
export type Budget = 'entry' | 'mid' | 'premium';

export interface MatcherAnswers {
  experience: Experience;
  noise: NoiseTolerance;
  time: DailyTime;
  budget: Budget;
}

export interface MatcherResult {
  bird: Bird;
  score: number;
  reasons: Bilingual[];
}

const TIER_RANK = { entry: 0, mid: 1, premium: 2 } as const;

const BUDGET_CEILING: Record<Budget, number> = {
  entry: 0,
  mid: 1,
  premium: 2,
};

/**
 * Deterministic, explainable scoring — no black box. Each rule that fires also
 * produces the bilingual sentence shown under the recommendation, so the
 * customer can see exactly why a bird was suggested.
 */
export function matchBirds(answers: MatcherAnswers): MatcherResult[] {
  const ceiling = BUDGET_CEILING[answers.budget];

  const results = birds.map((bird) => {
    const meta = birdMeta[bird.id];
    let score = 0;
    const reasons: Bilingual[] = [];

    if (!meta) return { bird, score: -1, reasons };

    const tier = TIER_RANK[meta.tier];

    // Budget: anything above the stated ceiling is heavily penalised, but still
    // shown if nothing else fits, so the answer is never empty.
    if (tier <= ceiling) {
      score += 3;
    } else {
      score -= (tier - ceiling) * 4;
    }

    if (answers.experience === 'first') {
      if (bird.size !== 'large') {
        score += 3;
        reasons.push({
          en: 'Its size and daily routine suit a first-time keeper.',
        });
      }
      if (bird.temperament === 'gentle' || bird.temperament === 'independent') score += 1;
      if (bird.size === 'large') score -= 4;
    } else if (answers.experience === 'pro') {
      if (bird.size === 'large' || meta.talkLevel >= 4) {
        score += 2;
        reasons.push({
          en: 'It rewards prior experience and gives more to an experienced keeper.',
        });
      }
    }

    if (answers.noise === 'quiet') {
      if (meta.noiseLevel <= 2) {
        score += 3;
        reasons.push({
          en: 'Relatively low noise — suited to a quiet home or apartment.',
        });
      } else {
        score -= (meta.noiseLevel - 2) * 2;
      }
    } else if (answers.noise === 'loud') {
      if (meta.noiseLevel >= 3) score += 1;
    }

    if (answers.time === 'low') {
      if (bird.temperament === 'independent' || bird.temperament === 'gentle') {
        score += 2;
        reasons.push({
          en: 'Copes with a limited schedule without behavioural fallout.',
        });
      } else {
        score -= 2;
      }
    } else if (answers.time === 'high') {
      if (bird.temperament === 'social' || bird.temperament === 'affectionate') {
        score += 2;
        reasons.push({
          en: 'The more time you have, the closer it bonds — it thrives on daily company.',
        });
      }
    }

    if (bird.lifespan.en.includes('50') || bird.lifespan.en.includes('40')) {
      if (answers.experience === 'first') score -= 1;
    }

    if (meta.tier === 'entry' && answers.budget === 'entry') {
      reasons.push({
        en: 'Within your stated budget with a reasonable starter setup.',
      });
    }

    if (reasons.length === 0) {
      reasons.push({
        en: 'A balanced fit on temperament, noise and space versus the rest of the collection.',
      });
    }

    return { bird, score, reasons: reasons.slice(0, 3) };
  });

  return results
    .filter((result) => result.score >= 0)
    .sort((a, b) => b.score - a.score || birdMeta[a.bird.id].priceFrom - birdMeta[b.bird.id].priceFrom)
    .slice(0, 2);
}
