import type { KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bird, Bot as BotIcon, Power } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';
import { useBotState } from '../../lib/botStore';
import BotView from './Bot';
import MascotView from './Mascot';

type BotTab = 'aseel' | 'bird';

const TAB_IDS: Record<BotTab, string> = {
  aseel: 'bot-tab-aseel',
  bird: 'bot-tab-bird',
};

/** Map URL values, including legacy aliases, to one of the two tabs. */
function tabFromParam(value: string | null): BotTab {
  if (value === 'bird' || value === '3d-bird' || value === 'mascot') return 'bird';
  return 'aseel';
}

/**
 * One Admin location for the two independent assistants.
 *
 * Aseel Bot keeps its own knowledge base, conversations and settings.
 * 3D Bird keeps its own mascot settings and publishing bridge. Both panels are
 * mounted together and only hidden when inactive, so switching tabs preserves
 * in-progress settings in both assistants.
 */
export default function BotManagement() {
  const { t, L } = useLocale();
  const { settings, mascot } = useBotState();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = tabFromParam(searchParams.get('tab'));

  const selectTab = (next: BotTab) => {
    if (next === activeTab && searchParams.get('tab') === next) return;
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set('tab', next);
    setSearchParams(nextParams);
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: BotTab) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') {
      return;
    }
    event.preventDefault();
    const next: BotTab =
      event.key === 'Home' ? 'aseel' : event.key === 'End' ? 'bird' : current === 'aseel' ? 'bird' : 'aseel';
    selectTab(next);
    window.setTimeout(() => document.getElementById(TAB_IDS[next])?.focus(), 0);
  };

  const tabs: Array<{
    id: BotTab;
    name: string;
    description: string;
    icon: typeof BotIcon;
    enabled: boolean;
  }> = [
    {
      id: 'aseel',
      name: t('admin.botsAseelName'),
      description: t('admin.botsAseelDesc'),
      icon: BotIcon,
      enabled: Boolean(settings.enabled),
    },
    {
      id: 'bird',
      name: t('admin.botsBirdName'),
      description: t('admin.botsBirdDesc'),
      icon: Bird,
      enabled: Boolean(mascot.enabled),
    },
  ];

  return (
    <section aria-labelledby="bot-management-title" className="space-y-4">
      <div className="min-w-0">
        <p className="eyebrow">{t('admin.botsEyebrow')}</p>
        <h2 id="bot-management-title" className="mt-1 text-[20px] font-bold text-emerald">
          {t('admin.botsTitle')}
        </h2>
        <p className="mt-1 max-w-2xl text-[11.5px] leading-relaxed text-stone">{t('admin.botsBody')}</p>
      </div>

      <div
        role="tablist"
        aria-label={t('admin.botsTabsLabel')}
        aria-orientation="horizontal"
        className="grid gap-2 sm:grid-cols-2"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={TAB_IDS[tab.id]}
              aria-selected={selected}
              aria-controls={`bot-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, tab.id)}
              className={`flex min-h-[76px] w-full min-w-0 items-center gap-3 rounded-[20px] border p-3 text-start transition ${
                selected
                  ? 'border-emerald bg-emerald-mist/60 shadow-sm'
                  : 'border-hairline bg-white hover:border-emerald/40 hover:bg-ivory/70'
              }`}
            >
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                  selected ? 'bg-emerald text-ivory' : 'bg-sand text-emerald'
                }`}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-[12.5px] font-bold text-ink">{tab.name}</span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.1em] ${
                      tab.enabled ? 'bg-emerald-mist text-emerald' : 'bg-terracotta/10 text-terracotta'
                    }`}
                  >
                    <Power className="h-2.5 w-2.5" aria-hidden="true" />
                    {tab.enabled ? t('admin.botsActive') : t('admin.botsInactive')}
                  </span>
                </span>
                <span className="mt-0.5 block text-[10.5px] leading-snug text-stone">{tab.description}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div
        id="bot-panel-aseel"
        role="tabpanel"
        aria-labelledby={TAB_IDS.aseel}
        hidden={activeTab !== 'aseel'}
        className={activeTab === 'aseel' ? 'min-w-0' : 'hidden min-w-0'}
      >
        <BotView />
      </div>

      <div
        id="bot-panel-bird"
        role="tabpanel"
        aria-labelledby={TAB_IDS.bird}
        hidden={activeTab !== 'bird'}
        className={activeTab === 'bird' ? 'min-w-0' : 'hidden min-w-0'}
      >
        <MascotView />
      </div>

      <p className="text-[10px] leading-relaxed text-stone">
        {L({
          en: 'Aseel Bot and 3D Bird keep separate settings, storage and enable switches.',
          ar: 'يحتفظ بوت أصيل والطائر ثلاثي الأبعاد بإعدادات وتخزين ومفاتيح تشغيل مستقلة لكل منهما.',
        })}
      </p>
    </section>
  );
}
