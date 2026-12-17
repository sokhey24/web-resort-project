import { Component } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../ui/Button.jsx';
import { getTranslation } from '../../i18n/index.js';
import { isChunkLoadError } from '../../util/chunkLoadError.js';
import { markInitialRouteFailed } from '../../app/bootstrapSplashLifecycle.js';

function resolveLang() {
  return typeof document !== 'undefined' && document.documentElement.lang === 'km' ? 'km' : 'en';
}

/**
 * Catches render errors in lazy-loaded routes. API failures still use normal request handling.
 * Use resetKey (e.g. pathname) so navigation clears the error without a full reload.
 */
export class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Route render error:', error, info);
    if (this.props.scope !== 'app') {
      markInitialRouteFailed();
    }
  }

  componentDidUpdate(prevProps) {
    const { resetKey } = this.props;
    if (resetKey != null && prevProps.resetKey !== resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  handleReload = () => {
    window.location.reload();
  };

  handleSoftRetry = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    const lang = resolveLang();
    const scope = this.props.scope === 'app' ? 'app' : 'route';
    const chunkFailure = isChunkLoadError(error);

    const title = getTranslation(
      lang,
      chunkFailure ? 'routeError.chunkTitle' : 'routeError.title',
      chunkFailure ? 'We have refreshed the sanctuary' : 'Something went wrong'
    );
    const message = getTranslation(
      lang,
      chunkFailure ? 'routeError.chunkMessage' : 'routeError.message',
      chunkFailure
        ? 'A new version of our website is available. Please reload to continue your visit.'
        : 'An unexpected error occurred while loading this view.'
    );
    const reloadLabel = getTranslation(lang, 'routeError.reload', 'Reload page');
    const retryLabel = getTranslation(lang, 'routeError.retry', 'Try again');
    const goHomeLabel = getTranslation(lang, 'routeError.goHome', 'Return home');

    const shellClass =
      scope === 'app'
        ? 'min-h-screen bg-bg text-text'
        : 'flex flex-1 min-h-[50vh] w-full bg-bg text-text';

    const outlineLinkClass =
      'inline-flex items-center justify-center font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50 select-none cursor-pointer tracking-wide rounded-[var(--radius-button)] border border-border text-text hover:border-gold hover:text-gold active:scale-[0.99] bg-transparent text-sm px-5 py-2.5 min-h-[42px]';

    const homeControl =
      scope === 'route' ? (
        <Link to="/" className={outlineLinkClass}>
          {goHomeLabel}
        </Link>
      ) : (
        <Button type="button" variant="outline" onClick={() => window.location.assign('/')}>
          {goHomeLabel}
        </Button>
      );

    return (
      <div
        className={`flex flex-col items-center justify-center px-6 py-16 text-center ${shellClass}`}
        role="alert"
      >
        <div className="max-w-md rounded-[var(--radius-card)] border border-gold/25 bg-surface px-8 py-10 shadow-lg">
          <p className="text-[10px] font-sans uppercase tracking-[0.28em] text-gold mb-3">Solara</p>
          <h1 className="text-xl font-serif font-semibold text-text mb-3">{title}</h1>
          <p className="text-sm leading-relaxed text-muted mb-8">{message}</p>
          <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
            <Button type="button" variant="gold" onClick={this.handleReload} autoFocus>
              {reloadLabel}
            </Button>
            {!chunkFailure ? (
              <Button type="button" variant="secondary" onClick={this.handleSoftRetry}>
                {retryLabel}
              </Button>
            ) : null}
            {homeControl}
          </div>
        </div>
      </div>
    );
  }
}