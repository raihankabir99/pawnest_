import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';

/** Direction-aware arrow: points toward reading direction in both locales. */
export default function Arrow({ className = 'h-4 w-4' }: { className?: string }) {
  const { isRTL } = useLocale();
  const Icon = isRTL ? ArrowLeft : ArrowRight;
  return <Icon className={className} aria-hidden="true" />;
}
