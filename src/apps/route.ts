import { useStore } from '../store/project';
import { isAppId, type AppId } from './registry';

/** Deep links: `#/graphing`, `#/cas`, … name the open app, and Back / Forward move between apps. */
export const appHash = (id: AppId) => `#/${id}`;

/** The app id in a hash like `#/cas`, or null. */
export function hashApp(hash: string): string | null {
  return /^#\/([\w-]+)\/?$/.exec(hash)?.[1] ?? null;
}

const urlFor = (id: AppId) => `${location.pathname}${location.search}${appHash(id)}`;

/** Call once after the autosave (or a `#p=` share link) has been loaded. */
export function startRouter() {
  const st = useStore.getState();
  // a deep link wins over the app that was open last time
  const wanted = hashApp(location.hash);
  if (isAppId(wanted)) st.setMode(wanted);
  history.replaceState(history.state, '', urlFor(useStore.getState().mode));

  const follow = () => {
    const id = hashApp(location.hash);
    const cur = useStore.getState().mode;
    if (isAppId(id)) { if (id !== cur) useStore.getState().setMode(id); }
    else history.replaceState(history.state, '', urlFor(cur)); // an unknown hash shows the open app again
  };
  window.addEventListener('popstate', follow);
  window.addEventListener('hashchange', follow);

  useStore.subscribe((s, prev) => {
    if (s.mode === prev.mode || hashApp(location.hash) === s.mode) return; // unchanged, or the URL led the way
    // switching apps is a step Back can undo; opening a file (which bumps homeToken) is not
    if (s.homeToken !== prev.homeToken) history.replaceState(history.state, '', urlFor(s.mode));
    else history.pushState(null, '', urlFor(s.mode));
  });
}
