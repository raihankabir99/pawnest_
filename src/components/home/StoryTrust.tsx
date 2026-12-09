import { BadgeCheck, MessagesSquare, Stethoscope, Truck } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { trustPillars } from '../../data/content';
import FaqAccordion from '../ui/FaqAccordion';

const ICONS = {
  vet: Stethoscope,
  delivery: Truck,
  guidance: MessagesSquare,
  brands: BadgeCheck,
} as const;

export default function StoryTrust() {
  const { t, L } = useLocale();

  return (
    <section className="bg-ivory py-16 sm:py-20">
      <div className="container-page">
        <div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <h2 className="text-[18px] font-bold text-emerald sm:text-[21px]">{t('story.pillarsTitle')}</h2>
            <p className="eyebrow">{t('story.pillarsEyebrow')}</p>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {trustPillars.map((pillar) => {
              const Icon = ICONS[pillar.id as keyof typeof ICONS] ?? BadgeCheck;
              return (
                <div
                  key={pillar.id}
                  className="group rounded-2xl border border-hairline bg-white p-5 transition duration-500 hover:border-gold/45 hover:shadow-card"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-mist text-emerald transition group-hover:bg-emerald group-hover:text-gold-soft">
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3.5 text-[12.5px] font-bold leading-snug text-ink">{L(pillar.title)}</h3>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-stone">{L(pillar.description)}</p>
                </div>
              );
            })}
          </div>
        </div>

        <FaqAccordion className="mt-14 border-t border-hairline pt-10" />
      </div>
    </section>
  );
}
