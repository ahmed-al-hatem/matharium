import { useCallback } from 'react';
import { useStore, type OpenError } from '../store/project';
import { isolate, translate } from '../i18n/i18n';
import { fileIssueText } from '../i18n/fileErrors';
import { Modal } from './Dialogs';

/** How many problems are listed; the rest are counted. */
const SHOWN = 6;

/** Why a project file (or a shared link) could not be opened: what is wrong in it, in the UI language. */
export function FileErrorView({ error, lang, onClose }: { error: OpenError; lang: 'en' | 'ar'; onClose(): void }) {
  const t = (key: string) => translate(lang, key);
  const name = error.source.kind === 'file' ? error.source.name : '';
  const intro = error.source.kind === 'file' ? t('file.problemsIn').replace('{0}', lang === 'ar' ? isolate(name) : name) : t('file.problemsLink');
  const rest = error.issues.length - SHOWN;
  return (
    <Modal title={t('file.cantOpen')} onClose={onClose}>
      <p className="file-error-intro">{intro}</p>
      <ul className="file-error-list">
        {error.issues.slice(0, SHOWN).map((issue, i) => <li key={i}>{fileIssueText(issue, lang)}</li>)}
        {rest > 0 && <li className="file-error-more">{t('file.more').replace('{0}', String(rest))}</li>}
      </ul>
      <p className="file-error-note">{t('file.unchanged')}</p>
      <div className="modal-actions"><button className="pill-btn" onClick={onClose} autoFocus>{t('close')}</button></div>
    </Modal>
  );
}

/** The dialog for the store's openError (set by src/io/fileio.ts), until it is closed. */
export function FileErrorDialog() {
  const error = useStore((s) => s.openError);
  const lang = useStore((s) => s.settings.lang);
  const close = useCallback(() => useStore.getState().setOpenError(null), []);
  return error ? <FileErrorView error={error} lang={lang} onClose={close} /> : null;
}
