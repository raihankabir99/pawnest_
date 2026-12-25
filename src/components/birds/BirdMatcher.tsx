import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Compass, RotateCcw, Sparkles } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { birdById, birdSizeLabels, familyLabels } from '../../data/birds';
import { birdMeta } from '../../data/birdMeta';
import { formatSAR } from '../../lib/format';
import { matchBirds, type MatcherAnswers } from '../../lib/matcher';
import { waLink, waMessages } from '../../lib/whatsapp';
import Arrow from '../ui/Arrow';
import WhatsAppIcon from '../ui/WhatsAppIcon';

const STEPS = ['experience', 'noise', 'time', 'budget'] as const;
type StepKey = (typeof STEPS)[number];

const OPTIONS: Record<StepKey, string[]> = {
  experience: ['first', 'some', 'pro'],
  noise: ['quiet', 'moderate', 'loud'],
  time: ['low', 'medium', 'high'],
  budget: ['entry', 'mid', 'premium'],
};

/**
 * Four-question matcher over the existing bird dataset. Each recommendation
 * carries the reasons that fired, so the suggestion is explainable rather than
 * a black box.
 */
interface BirdMatcherProps {
  secondaryAction?: ReactNode;
}

export default function BirdMatcher({ secondaryAction }: BirdMatcherProps) {
  const { t, L, lang } = useLocale();
  const [started, setStarted] = useState(false);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Partial<MatcherAnswers>>({});
  const [finished, setFinished] = useState(false);

  const key = STEPS[step];
  const results = finished ? matchBirds(answers as MatcherAnswers) : [];

  const choose = (value: string) => {
    const next = { ...answers, [key]: value };
    setAnswers(next as Partial<MatcherAnswers>);
    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      setFinished(true);
    }
  };

  const restart = () => {
    setAnswers({});
    setStep(0);
    setFinished(false);
    setStarted(true);
  };

  return (
    <section className="border-y border-hairline bg-ivory py-6 sm:py-10" aria-labelledby="matcher-heading">
      <div className="container-page">
        <div className="mx-auto max-w-3xl text-center">
          <p className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.22em] text-gold-ink">
            <Compass className="h-3.5 w-3.5 shrink-0 text-gold-ink" aria-hidden="true" />
            <span>{t('matcher.eyebrow')}</span>
          </p>
          <h2 id="matcher-heading" className="mt-1.5 text-[22px] font-bold leading-tight tracking-[-0.015em] text-emerald sm:mt-2 sm:text-[28px]">
            {t('matcher.title')}
          </h2>
          <p className="mx-auto mt-1.5 max-w-[310px] text-[12px] leading-[1.48] text-stone sm:mt-2 sm:max-w-lg sm:text-[12.5px] sm:leading-relaxed">
            {t('matcher.subtitle')}
          </p>
        </div>

        <div className="mx-auto mt-4 max-w-3xl sm:mt-6">
          {!started ? (
            <div className="flex flex-row items-center justify-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setStarted(true)}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-emerald px-4 text-[12px] font-semibold text-ivory transition duration-300 hover:bg-emerald-deep sm:h-11 sm:gap-2 sm:px-6 sm:text-[13px]"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
                <span>{t('matcher.start')}</span>
              </button>
              {secondaryAction}
            </div>
          ) : finished ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-[16px] font-bold text-ink">{t('matcher.resultsTitle')}</h3>
                <button
                  type="button"
                  onClick={restart}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald underline underline-offset-4"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('matcher.again')}
                </button>
              </div>

              <p className="mt-1.5 text-[10.5px] leading-relaxed text-stone">{t('matcher.resultsNote')}</p>

              <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
                {results.map(({ bird, reasons }) => {
                  const meta = birdMeta[bird.id];
                  return (
                    <article key={bird.id} className="flex flex-col overflow-hidden rounded-[22px] border border-hairline bg-white">
                      <div className="flex gap-3 p-3.5">
                        <img
                          src={bird.images[0]}
                          alt={L(bird.name)}
                          loading="lazy"
                          decoding="async"
                          width={160}
                          height={200}
                          className="h-[104px] w-[84px] shrink-0 rounded-xl border border-hairline object-cover"
                        />
                        <div className="min-w-0">
                          <p className="text-[9.5px] font-semibold uppercase tracking-[0.14em] text-gold-ink">
                            {L(familyLabels[bird.family])} · {L(birdSizeLabels[bird.size])}
                          </p>
                          <h4 className="mt-0.5 text-[14px] font-bold text-ink">{L(bird.name)}</h4>
                          <p className="mt-1 text-[10.5px] text-stone">
                            {t('matcher.score')}: {formatSAR(meta.priceFrom)} · {L(bird.lifespan)}
                          </p>
                        </div>
                      </div>

                      <div className="border-t border-hairline px-3.5 py-3">
                        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-stone">
                          {t('matcher.why')}
                        </p>
                        <ul className="mt-1.5 space-y-1">
                          {reasons.map((reason) => (
                            <li key={reason.en} className="flex gap-1.5 text-[11.5px] leading-relaxed text-ink/80">
                              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-gold" aria-hidden="true" />
                              {L(reason)}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="mt-auto flex items-center gap-2 border-t border-hairline p-3">
                        <a
                          href={waLink(waMessages.bird(L(bird.name)))}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#0B6E4F] px-3 py-2.5 text-[11px] font-semibold text-white"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('matcher.askWhatsapp')}
                        </a>
                        <Link
                          to={`/birds/${bird.id}`}
                          className="inline-flex items-center justify-center gap-1 rounded-full border border-emerald/25 px-3 py-2.5 text-[11px] font-semibold text-emerald"
                          aria-label={`${t('matcher.viewProfile')}: ${L(bird.name)}`}
                        >
                          <ArrowRight className="h-3.5 w-3.5 rtl:hidden" aria-hidden="true" />
                          <Arrow className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>

              <p className="mt-3 text-center text-[10.5px] text-stone">
                {t('matcher.summary', {
                  experience: t(`matcher.q.experience.${answers.experience ?? 'first'}`),
                  noise: t(`matcher.q.noise.${answers.noise ?? 'quiet'}`),
                  time: t(`matcher.q.time.${answers.time ?? 'low'}`),
                  budget: t(`matcher.q.budget.${answers.budget ?? 'entry'}`),
                })}
              </p>
            </div>
          ) : (
            <div className="rounded-[24px] border border-hairline bg-ivory p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-gold-ink">
                  {t('matcher.stepLabel', { current: step + 1, total: STEPS.length })}
                </p>
                <div className="flex gap-1" aria-hidden="true">
                  {STEPS.map((item, index) => (
                    <span
                      key={item}
                      className={`h-1 w-6 rounded-full ${index <= step ? 'bg-gold' : 'bg-hairline'}`}
                    />
                  ))}
                </div>
              </div>

              <h3 className="mt-3 text-[17px] font-bold text-ink">{t(`matcher.q.${key}.label`)}</h3>
              <p className="mt-1 text-[11px] text-stone">{t(`matcher.q.${key}.hint`)}</p>

              <div className="mt-4 grid gap-2" role="group" aria-label={t(`matcher.q.${key}.label`)}>
                {OPTIONS[key].map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => choose(option)}
                    className="flex items-center justify-between gap-3 rounded-xl border border-hairline bg-white px-4 py-3 text-start text-[12.5px] font-medium text-ink transition hover:border-emerald/40 hover:bg-emerald-mist/40 focus-visible:border-emerald"
                  >
                    {t(`matcher.q.${key}.${option}`)}
                    <Arrow className="h-3.5 w-3.5 shrink-0 text-emerald" />
                  </button>
                ))}
              </div>

              {step > 0 && (
                <button
                  type="button"
                  onClick={() => setStep(step - 1)}
                  className="mt-3 text-[11px] font-semibold text-stone underline underline-offset-4"
                >
                  {t('matcher.back')}
                </button>
              )}
            </div>
          )}
          {started && secondaryAction && (
            <div className="mt-5 flex justify-center">{secondaryAction}</div>
          )}
        </div>
      </div>
    </section>
  );
}
