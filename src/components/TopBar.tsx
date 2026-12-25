import { useRef, useState } from 'react';
import { useStore } from '../store/project';
import { useT } from '../i18n/i18n';
import { exportCSV, exportPNG, exportSVG, newProject, openProject, saveProject, shareLink } from '../io/fileio';
import { Icon } from './Icons';
import { install } from '../io/pwa';
import { saveUserTemplate } from '../io/templates';
import { startRecording, stopRecording } from '../io/record';
import { APPS, appList } from '../apps/registry';
import { AppSwitcher } from './AppSwitcher';

export function TopBar({ displayName, onHelp, onTemplates, onWorksheet, onConnect }: { displayName: string; onHelp(): void; onTemplates(): void; onWorksheet(): void; onConnect(): void }) {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const fileName = useStore((s) => s.fileName);
  const dirty = useStore((s) => s.dirty);
  const pwa = useStore((s) => s.pwa);
  const recording = useStore((s) => s.recording !== null);
  const showInstall = !pwa.installed && (pwa.canInstall || pwa.ios);
  const st = useStore.getState();
  const [drawer, setDrawer] = useState(false);

  const menuButton = useRef<HTMLButtonElement>(null);
  const closeDrawer = () => {
    setDrawer(false);
    menuButton.current?.focus();
  };
  const onDrawerKey = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeDrawer();
    }
    if (event.key !== 'Tab') return;
    const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled');
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
    }
  };

  const run = (fn: () => void) => () => { closeDrawer(); fn(); };
  const mod = navigator.platform.includes('Mac') ? '⌘' : 'Ctrl+';

  return (
    <header className="topbar">
      <button ref={menuButton} className="icon-btn" aria-expanded={drawer} onClick={() => setDrawer(true)} aria-label={t('menu')} title={t('menu')}><Icon.menu /></button>
      <div className="brand">
        <span className="logo" aria-label="Matharium">math<b>a</b>rium</span>
        <span className="app-title">{t(`app.${mode}.title`)}</span>
      </div>
      <AppSwitcher />
      <div className="spacer" />
      <span className="file-name" title={displayName}>{displayName}{dirty ? ' •' : ''}</span>
      <button className="connect-btn" onClick={onConnect} aria-label={t('connect')} title={t('connect.title')}><Icon.connect /><span className="hide-sm">{t('connect')}</span></button>
      <button className="icon-btn hide-sm" onClick={() => saveProject()} aria-label={t('save')} title={`${t('save')} (${mod}S)`}><Icon.save /></button>
      {showInstall && <button className="icon-btn" onClick={install} aria-label={t('install')} title={t('install')}><Icon.download /></button>}
      <button className="icon-btn" onClick={shareLink} aria-label={t('share')} title={t('share')}><Icon.share /></button>

      {drawer && (
        <>
          <div className="drawer-backdrop" onClick={closeDrawer} />
          <nav className="drawer" onKeyDown={onDrawerKey} aria-label={t('menu')}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 6px 0 12px' }}>
              <span className="logo">math<b>a</b>rium</span>
              <button autoFocus className="icon-btn" style={{ width: 40 }} onClick={closeDrawer} aria-label={t('close')}><Icon.close /></button>
            </div>
            <h3>{t('file')}</h3>
            <button onClick={run(newProject)}><Icon.file />{t('new')}</button>
            <button onClick={run(onTemplates)}><Icon.template />{t('tpl.new')}</button>
            <button onClick={run(openProject)}><Icon.folder />{t('open')}<kbd>{mod}O</kbd></button>
            <button onClick={run(() => saveProject())}><Icon.save />{t('save')}<kbd>{mod}S</kbd></button>
            <button onClick={run(() => saveProject(true))}><Icon.save />{t('saveAs')}<kbd>{mod}⇧S</kbd></button>
            <button onClick={run(() => {
              const name = prompt(t('tpl.name'), fileName === 'Untitled' ? t('untitled') : fileName.replace(/\.(mth|json)$/i, ''));
              if (name?.trim()) st.notify(saveUserTemplate(name.trim()) ? 'tpl.saved' : 'saveFailed');
            })}><Icon.template />{t('tpl.saveCurrent')}</button>
            <button onClick={run(openProject)}><Icon.upload />{t('importCsv')}</button>
            {APPS[mode].graphics && (
              <>
                <h3>{t('export')}</h3>
                <button onClick={run(onWorksheet)}><Icon.print />{t('worksheetExport')}</button>
                <button onClick={run(exportPNG)}><Icon.image />{t('exportPng')}</button>
                <button onClick={run(exportSVG)}><Icon.image />{t('exportSvg')}</button>
                <button onClick={run(recording ? stopRecording : startRecording)}><Icon.video />{t(recording ? 'stopRecording' : 'recordVideo')}</button>
                <button onClick={run(() => exportCSV('table'))}><Icon.download />{t('exportCsv')}</button>
                <button onClick={run(() => exportCSV('sheet'))}><Icon.download />{t('exportSheetCsv')}</button>
              </>
            )}
            <h3>{t('apps')}</h3>
            {appList.map(({ id, icon: Ic, ready }) => (
              <button key={id} onClick={run(() => st.setMode(id))} aria-current={id === mode ? 'page' : undefined}
                style={id === mode ? { color: 'var(--accent-blue)' } : undefined}>
                <Ic />{t(`app.${id}.short`)}{!ready && <span className="soon-badge">{t('soon')}</span>}
              </button>
            ))}
            <h3>{t('general')}</h3>
            {showInstall && <button onClick={run(install)}><Icon.download />{t('install')}</button>}
            <button onClick={run(() => st.openSettings())}><Icon.gear />{t('settings')}</button>
            <button onClick={run(shareLink)}><Icon.share />{t('share')}</button>
            <button onClick={run(onConnect)}><Icon.connect />{t('connect')}</button>
            <button onClick={run(onHelp)}><Icon.help />{t('help')}</button>
            {/* the landing page, in the interface language (docs/LANDING.md) */}
            <button onClick={run(() => location.assign(st.settings.lang === 'ar' ? '../ar/' : '../'))}><Icon.home />{t('about')}</button>
          </nav>
        </>
      )}
    </header>
  );
}
