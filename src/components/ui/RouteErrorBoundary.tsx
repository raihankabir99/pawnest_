import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { useLocale } from '../../context/LocaleContext';

interface FallbackProps {
  onRetry: () => void;
}

function RouteFallbackCard({ onRetry }: FallbackProps) {
  const { lang } = useLocale();
  const isAr = lang === 'ar';

  return (
    <section className="container-page py-16 sm:py-24">
      <div className="mx-auto max-w-lg rounded-3xl border border-hairline bg-white p-7 text-center shadow-card sm:p-9">
        <p className="text-[10.5px] font-semibold uppercase tracking-[0.2em] text-gold-ink">
          {isAr ? 'تعذّر تحميل الصفحة' : 'Page failed to load'}
        </p>
        <h1 className="mt-2 text-2xl font-bold text-ink sm:text-[26px]">
          {isAr ? 'حدث انقطاع مؤقت أثناء تحميل هذه الواجهة' : 'A temporary glitch interrupted loading this page'}
        </h1>
        <p className="mt-3 text-[13px] leading-relaxed text-stone">
          {isAr
            ? 'أعد المحاولة أو حدّث الصفحة لجلب أحدث الملفات من الخادم.'
            : 'Try loading the view again, or reload the page to pull fresh files from the server.'}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-[12.5px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            {isAr ? 'إعادة المحاولة' : 'Try again'}
          </button>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-outline inline-flex items-center gap-2 px-5 py-2.5 text-[12.5px]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isAr ? 'تحديث الصفحة' : 'Reload page'}
          </button>

          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center justify-center rounded-full px-4 text-[12.5px] font-semibold text-emerald underline decoration-gold/60 underline-offset-4 hover:text-emerald-deep"
          >
            {isAr ? 'العودة للرئيسية' : 'Back to home'}
          </Link>
        </div>
      </div>
    </section>
  );
}

interface BoundaryProps {
  resetKey: string;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
  retryToken: number;
}

export default class RouteErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = {
    hasError: false,
    retryToken: 0,
  };

  static getDerivedStateFromError(): Partial<BoundaryState> {
    return { hasError: true };
  }

  componentDidUpdate(prevProps: BoundaryProps) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Kept quiet in UI telemetry; user recovers via Try Again / Reload.
  }

  private handleRetry = () => {
    this.setState((prev) => ({ hasError: false, retryToken: prev.retryToken + 1 }));
  };

  render() {
    if (this.state.hasError) {
      return <RouteFallbackCard onRetry={this.handleRetry} />;
    }
    return <div key={this.state.retryToken}>{this.props.children}</div>;
  }
}
