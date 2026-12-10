import { Component, type ReactNode } from 'react';
import { translate } from '../i18n/i18n';
import { useStore } from '../store/project';

/** Shows a way out instead of a blank area when a part of the app could not be loaded (e.g. offline before it was cached). */
export class LoadBoundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean; key: string }> {
  state = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError() { return { failed: true }; }

  static getDerivedStateFromProps(p: { resetKey: string }, s: { failed: boolean; key: string }) {
    // switching to another app tries again
    return p.resetKey !== s.key ? { failed: false, key: p.resetKey } : null;
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const t = (k: string) => translate(useStore.getState().settings.lang, k);
    return (
      <section className="stage coming-soon" role="alert">
        <div className="soon-card">
          <p className="soon-desc">{t('loadFailed')}</p>
          <button className="pill-btn" onClick={() => location.reload()}>{t('reload')}</button>
        </div>
      </section>
    );
  }
}
