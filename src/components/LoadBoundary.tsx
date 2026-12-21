import { Component, type ReactNode } from 'react';
import { translate } from '../i18n/i18n';
import { useStore } from '../store/project';

type Failure = 'webglUnavailable' | 'loadFailed';
type State = { failure: Failure | null; key: string };

/** Shows a way out when a part of the app could not load or initialize. */
export class LoadBoundary extends Component<{ children: ReactNode; resetKey: string }, State> {
  state: State = { failure: null, key: this.props.resetKey };

  static getDerivedStateFromError(error: unknown): Pick<State, 'failure'> {
    // Three.js reports these two failures when its WebGL2 context request returns null (since r170 or so the
    // message starts with "THREE.WebGLRenderer: ").
    const webglUnavailable = error instanceof Error && [
      'Error creating WebGL context.',
      'Error creating WebGL context with your selected attributes.',
    ].includes(error.message.replace(/^THREE\.WebGLRenderer: /, ''));
    return { failure: webglUnavailable ? 'webglUnavailable' : 'loadFailed' };
  }

  static getDerivedStateFromProps(p: { resetKey: string }, s: State) {
    // switching to another app tries again
    return p.resetKey !== s.key ? { failure: null, key: p.resetKey } : null;
  }

  render() {
    if (!this.state.failure) return this.props.children;
    const t = (k: string) => translate(useStore.getState().settings.lang, k);
    return (
      <section className="stage coming-soon" role="alert">
        <div className="soon-card">
          <p className="soon-desc">{t(this.props.resetKey === '3d' ? this.state.failure : 'loadFailed')}</p>
          <button className="pill-btn" onClick={() => location.reload()}>{t('reload')}</button>
        </div>
      </section>
    );
  }
}
