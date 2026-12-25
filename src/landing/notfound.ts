// The page for addresses that have no page (404.html): both languages' fonts (a browser only downloads the ones the
// shown language uses), the landing's shared styles, and the language switch.
import '@fontsource/caveat/latin-500.css';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/aref-ruqaa/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import './landing.css';
import './notfound.css';

const TITLE = { en: 'Page not found · Matharium', ar: 'الصفحة غير موجودة · Matharium' };
const save = (k: string) => { try { localStorage.setItem('matharium.lang', k); } catch { /* storage off */ } };

// the switch shows the same page in the other language, and the calculator opens in it too
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-nf-lang]')) {
  b.addEventListener('click', () => {
    const k = b.dataset.nfLang === 'ar' ? 'ar' : 'en', d = document.documentElement;
    save(k);
    d.dataset.nf = k; d.lang = k; d.dir = k === 'ar' ? 'rtl' : 'ltr';
    document.title = TITLE[k];
    document.querySelector<HTMLElement>(`.nf-${k} [data-nf-lang]`)?.focus();
  });
}
for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-open-app]')) {
  a.addEventListener('click', () => save(document.documentElement.dataset.nf === 'ar' ? 'ar' : 'en'));
}
