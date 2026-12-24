import { Suspense, useEffect, useRef, useState } from 'react';
import { useStore, type Panel } from './store/project';
import { useNumerals, useT } from './i18n/i18n';
import { latinNumerals } from './i18n/numerals';
import { TopBar } from './components/TopBar';
import { AlgebraPanel } from './components/AlgebraPanel';
import { ToolsPanel } from './components/ToolsPanel';
import { TablePanel } from './components/TablePanel';
import { SpreadsheetPanel } from './components/SpreadsheetPanel';
import { MathKeyboard } from './components/MathKeyboard';
import { HelpDialog, SettingsDialog } from './components/Dialogs';
import { ConnectDialog } from './components/ConnectDialog';
import { CONNECT_EVENT, takeConnectAtStart } from './apps/route';
import { PropertiesPanel } from './components/PropertiesPanel';
import { TemplatesDialog } from './components/TemplatesDialog';
import { FileErrorDialog } from './components/FileErrorDialog';
import { Worksheet } from './components/Worksheet';
import { ContextMenuHost } from './components/ContextMenu';
import { Icon } from './components/Icons';
import { openProject, saveProject } from './io/fileio';
import { applyUpdate } from './io/pwa';
import { APPS } from './apps/registry';
import { LoadBoundary } from './components/LoadBoundary';
import { LiveRegion } from './components/LiveRegion';

const PANEL_ICONS: Record<Panel, () => JSX.Element> = {
  algebra: Icon.algebra, tools: Icon.tools, table: Icon.table, spreadsheet: Icon.sheet,
};

const isTyping = (e: KeyboardEvent) => {
  const el = e.target as HTMLElement;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
};

export default function App() {
  const t = useT();
  const mode = useStore((s) => s.mode);
  const panel = useStore((s) => s.panel);
  const lang = useStore((s) => s.settings.lang);
  const numerals = useNumerals();
  const keyboardOpen = useStore((s) => s.keyboardOpen);
  const settingsTab = useStore((s) => s.settingsTab);
  const propsIds = useStore((s) => s.propsIds);
  const fontSize = useStore((s) => s.settings.fontSize);
  const toast = useStore((s) => s.toast);
  const fileName = useStore((s) => s.fileName);
  const displayName = fileName === 'Untitled' ? t('untitled') : fileName;
  const dirty = useStore((s) => s.dirty);
  const updateReady = useStore((s) => s.pwa.updateReady);
  const [help, setHelp] = useState(false);
  // the Connect dialog also opens from a link to …/#connect (README buttons, the MCP guide)
  const [connect, setConnect] = useState(takeConnectAtStart);
  useEffect(() => {
    const open = () => setConnect(true);
    window.addEventListener(CONNECT_EVENT, open);
    return () => window.removeEventListener(CONNECT_EVENT, open);
  }, []);
  const [templates, setTemplates] = useState(false);
  const [worksheet, setWorksheet] = useState(false);
  const [width, setWidth] = useState(400);
  const resizing = useRef(false);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  // Arabic-Indic digits are for the eye only: the CSS adds an Arabic font for them, and a copied selection
  // leaves the app with 0-9 (input fields keep what was typed)
  useEffect(() => {
    document.documentElement.dataset.numerals = numerals;
    if (numerals !== 'arabic') return;
    const onCopy = (e: ClipboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const text = window.getSelection()?.toString();
      if (!text || !e.clipboardData) return;
      e.clipboardData.setData('text/plain', latinNumerals(text));
      e.preventDefault();
    };
    document.addEventListener('copy', onCopy);
    return () => document.removeEventListener('copy', onCopy);
  }, [numerals]);

  useEffect(() => { document.documentElement.style.setProperty('--font-k', String(fontSize / 14)); }, [fontSize]);

  // an unnamed project is titled by its app ("Graphing Calculator — Matharium"), so tabs, bookmarks and history say what is open
  const titleName = fileName === 'Untitled' ? t(`app.${mode}.title`) : displayName;
  useEffect(() => { document.title = `${dirty ? '• ' : ''}${titleName} — Matharium`; }, [titleName, dirty]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 's') { e.preventDefault(); saveProject(e.shiftKey); return; }
      if (mod && key === 'o') { e.preventDefault(); openProject(); return; }
      if (isTyping(e)) return;
      if (mod && key === 'z' && !e.shiftKey) { e.preventDefault(); st.undo(); }
      else if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); st.redo(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && st.selectedId && st.panel !== 'spreadsheet') { st.removeObject(st.selectedId); }
      else if (e.key === 'Escape') { st.setTool('move'); st.select(null); }
    };
    const beforeUnload = (e: BeforeUnloadEvent) => { if (useStore.getState().dirty && useStore.getState().objects.length) e.preventDefault(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', beforeUnload);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', beforeUnload); };
  }, []);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!resizing.current) return;
      const rail = document.querySelector('.rail')!.getBoundingClientRect();
      const w = lang === 'ar' ? rail.left - e.clientX : e.clientX - rail.right;
      setWidth(Math.max(260, Math.min(window.innerWidth * 0.7, w)));
    };
    const up = () => { resizing.current = false; document.body.style.cursor = ''; };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [lang]);

  const st = useStore.getState();
  const app = APPS[mode];
  const Main = app.Main;
  const shownPanel = panel && app.rail.includes(panel) ? panel : null;

  return (
    <div className={`app${keyboardOpen && app.keyboard ? ' kb-open' : ''}`}>
      <LiveRegion />
      <TopBar displayName={displayName} onHelp={() => setHelp(true)} onTemplates={() => setTemplates(true)} onWorksheet={() => setWorksheet(true)} onConnect={() => setConnect(true)} />
      <div className="main">
        <nav className={`rail${app.rail.length ? '' : ' empty'}`} aria-label={t('views')}>
          {app.rail.map((id) => ({ id, icon: PANEL_ICONS[id] })).map(({ id, icon: Ic }) => (
            <button key={id} className={panel === id ? 'active' : ''} onClick={() => st.setPanel(panel === id ? null : id)} aria-pressed={panel === id}>
              <Ic />{t(`panel.${id}`)}
            </button>
          ))}
          <div className="spacer hide-sm" />
          <button className="hide-sm" onClick={() => setHelp(true)} style={{ marginBottom: 16 }}><Icon.help />{t('help').split(' ')[0]}</button>
        </nav>
        {shownPanel && (
          <aside className="panel" style={{ ['--panel-w' as string]: `${width}px` }} aria-label={t(`panel.${shownPanel}`)}>
            {shownPanel === 'algebra' && <AlgebraPanel />}
            {shownPanel === 'tools' && <ToolsPanel />}
            {shownPanel === 'table' && <TablePanel />}
            {shownPanel === 'spreadsheet' && <SpreadsheetPanel />}
            <div className="panel-resize" onPointerDown={() => { resizing.current = true; document.body.style.cursor = 'col-resize'; }} role="separator" aria-orientation="vertical" />
          </aside>
        )}
        <LoadBoundary resetKey={mode}><Suspense fallback={<section className="stage" />}><Main /></Suspense></LoadBoundary>
        {propsIds && <PropertiesPanel ids={propsIds} />}
      </div>
      {keyboardOpen && app.keyboard && <MathKeyboard />}
      {settingsTab && <SettingsDialog tab={settingsTab} />}
      <ContextMenuHost />
      {help && <HelpDialog onClose={() => setHelp(false)} onConnect={() => setConnect(true)} />}
      {connect && <ConnectDialog onClose={() => setConnect(false)} />}
      {templates && <TemplatesDialog onClose={() => setTemplates(false)} />}
      <FileErrorDialog />
      {worksheet && <Worksheet onClose={() => setWorksheet(false)} />}
      {toast && !updateReady && <div className="toast" role="status">{t(toast)}</div>}
      {updateReady && (
        <div className="toast update-banner" role="status">
          {t('updateReady')}
          <button onClick={applyUpdate}>{t('reload')}</button>
        </div>
      )}
    </div>
  );
}
