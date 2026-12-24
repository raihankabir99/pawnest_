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

          <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {trustPillars.map((pillar) => {
              const Icon = ICONS[pillar.id as keyof typeof ICONS] ?? BadgeCheck;
              return (
                <div
                  key={pillar.id}
                  className="group rounded-2xl border border-hairline bg-white p-4 transition duration-500 hover:border-gold/45 hover:shadow-card sm:p-5"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-mist text-emerald transition group-hover:bg-emerald group-hover:text-gold-soft sm:h-10 sm:w-10">
                    <Icon className="h-[17px] w-[17px] sm:h-[18px] sm:w-[18px]" aria-hidden="true" />
                  </span>
                  <h3 className="mt-3 text-[12px] font-bold leading-snug text-ink sm:mt-3.5 sm:text-[12.5px]">
                    {L(pillar.title)}
                  </h3>
                  <p className="mt-1 text-[10.5px] leading-relaxed text-stone sm:mt-1.5 sm:text-[11px]">
                    {L(pillar.description)}
                  </p>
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
