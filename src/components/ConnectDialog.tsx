import { useStore } from '../store/project';
import { translate } from '../i18n/i18n';
import { Icon } from './Icons';
import { Modal } from './Dialogs';
import { MCP_GUIDE_URL, REMOTE_MCP_URL, localItems, remoteItems, type ConnectItem } from '../io/mcpLinks';

export function ConnectView({ lang, onClose, remoteUrl = REMOTE_MCP_URL, onCopy }: { lang: 'en' | 'ar'; onClose(): void; remoteUrl?: string; onCopy?(text: string): void }) {
  const t = (key: string) => translate(lang, key);
  const copy = onCopy ?? ((text: string) => {
    const st = useStore.getState();
    navigator.clipboard?.writeText(text).then(() => st.notify('copied'), () => st.notify('linkFailed'));
  });
  const row = (item: ConnectItem) => (
    <li key={item.id} className="connect-row">
      <div className="connect-text">
        <strong dir="ltr">{item.name}</strong>
        <span>{t(`connect.${item.id}`)}</span>
        {item.kind === 'copy' && (item.block
          ? <pre dir="ltr"><code>{item.text}</code></pre>
          : <code dir="ltr" className="connect-code">{item.text}</code>)}
      </div>
      {item.kind === 'link'
        ? <a className="connect-action" href={item.href} target="_blank" rel="noopener noreferrer"
            aria-label={`${t(`connect.${item.action}`)} ${item.name}`}>
            {item.action === 'download' ? <Icon.download /> : <Icon.connect />}{t(`connect.${item.action}`)}
          </a>
        : <div className="connect-actions">
            <button className="connect-action" onClick={() => copy(item.text)} aria-label={`${t('connect.copy')} ${item.name}`}>
              <Icon.copy />{t('connect.copy')}
            </button>
            {item.prompt && (
              <button className="connect-action" onClick={() => copy(item.prompt!)} aria-label={`${t('connect.copyPrompt')} ${item.name}`}
                title={t('connect.prompt.hint')}>
                <Icon.copy />{t('connect.copyPrompt')}
              </button>
            )}
          </div>}
    </li>
  );
  const remote = remoteItems(remoteUrl);
  return (
    <Modal title={t('connect.title')} onClose={onClose}>
      <p className="connect-intro">{t('connect.intro')}</p>
      <h3>{t('connect.local')}</h3>
      <ul className="connect-list">{localItems(lang).map(row)}</ul>
      <p className="connect-note">{t('connect.local.note')}</p>
      <h3>{t('connect.web')}</h3>
      {remote.length ? <ul className="connect-list">{remote.map(row)}</ul> : <p className="connect-note">{t('connect.web.soon')}</p>}
      <a className="connect-guide" href={MCP_GUIDE_URL} target="_blank" rel="noopener noreferrer">{t('connect.guide')}</a>
    </Modal>
  );
}

export function ConnectDialog({ onClose }: { onClose(): void }) {
  const lang = useStore((s) => s.settings.lang);
  return <ConnectView lang={lang} onClose={onClose} />;
}
