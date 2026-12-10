import { useStore } from '../store/project';
import { useT } from '../i18n/i18n';
import { APPS, appList } from '../apps/registry';

/** The main area of an app that is not built yet: what it will do, and the apps that work today. */
export function ComingSoon() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const { icon: AppIcon } = APPS[mode];
  return (
    <section className="stage coming-soon" aria-labelledby="soon-title">
      <div className="soon-card">
        <span className="soon-icon"><AppIcon /></span>
        <h1 id="soon-title">{t(`app.${mode}.title`)}</h1>
        <p className="soon-desc">{t(`app.${mode}.desc`)}</p>
        <p className="soon-badge big">{t('comingSoon')}</p>
        <p className="soon-body">{t('comingSoon.body')}</p>
        <div className="soon-apps">
          {appList.filter((a) => a.ready).map(({ id, icon: Ic }) => (
            <button key={id} className="soon-app" onClick={() => useStore.getState().setMode(id)}>
              <Ic />{t(`app.${id}.short`)}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
