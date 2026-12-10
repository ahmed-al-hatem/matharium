import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store/project';
import { useT } from '../i18n/i18n';
import { APPS, appList, type AppId } from '../apps/registry';
import { moveFocus } from './ContextMenu';
import { Icon } from './Icons';

/** The top-bar pill that names the open app and opens the list of all apps in the suite. */
export function AppSwitcher() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const rtl = useStore((s) => s.settings.lang === 'ar');
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const AppIcon = APPS[mode].icon;

  const close = (restoreFocus: boolean) => { setOpen(false); if (restoreFocus) pill.current?.focus(); };
  const choose = (id: AppId) => { close(true); useStore.getState().setMode(id); };

  useEffect(() => {
    if (!open) return;
    // focus the open app's row, like a radio group
    menu.current?.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
    const outside = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) close(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
    if (e.key === 'Tab') { close(false); return; }
    if (moveFocus(menu.current!, e.key, rtl)) e.preventDefault();
  };
  const onPillKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); }
  };

  return (
    <div ref={wrap} className="app-switch">
      <button ref={pill} className="mode-pill" onClick={() => setOpen(!open)} onKeyDown={onPillKey}
        aria-haspopup="menu" aria-expanded={open} aria-label={`${t('switchApp')}: ${t(`app.${mode}.title`)}`} title={t('switchApp')}>
        <AppIcon /><span className="hide-sm">{t(`app.${mode}.short`)}</span><Icon.chevron />
      </button>
      {open && (
        <div ref={menu} className="menu app-menu" role="menu" aria-label={t('apps')} onKeyDown={onMenuKey}>
          {appList.map(({ id, icon: Ic, ready }) => (
            <button key={id} role="menuitemradio" aria-checked={id === mode} data-row={id} tabIndex={-1}
              className={id === mode ? 'active' : ''} onClick={() => choose(id)} aria-label={t(`app.${id}.short`)}
              aria-describedby={`app-desc-${id}`}>
              <span className="app-ic"><Ic /></span>
              <span className="app-text">
                <span className="app-name">{t(`app.${id}.title`)}{!ready && <span className="soon-badge">{t('soon')}</span>}</span>
                <span className="app-desc" id={`app-desc-${id}`}>{t(`app.${id}.desc`)}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
