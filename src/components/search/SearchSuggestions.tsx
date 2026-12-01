import { useLocale } from '../../context/LocaleContext';
import { suggestedSearches } from '../../lib/search';

interface Props {
  onPick: (term: string) => void;
  title?: string;
  showNote?: boolean;
  className?: string;
}

/** Clickable bilingual suggestions shared by the search drawer and the shop. */
export default function SearchSuggestions({ onPick, title, showNote = false, className = '' }: Props) {
  const { t, L } = useLocale();

  return (
    <div className={className}>
      <p className="eyebrow mb-3">{title ?? t('search.suggestionsTitle')}</p>
      <div className="flex flex-wrap gap-2">
        {suggestedSearches.map((item) => (
          <button
            key={item.en}
            type="button"
            onClick={() => onPick(L(item))}
            className="chip transition hover:border-emerald/40 hover:text-emerald focus-visible:border-emerald"
          >
            {L(item)}
          </button>
        ))}
      </div>
      {showNote && <p className="mt-3 text-[10.5px] leading-relaxed text-stone">{t('search.synonymNote')}</p>}
    </div>
  );
}
