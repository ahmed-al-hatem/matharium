import { useStore } from '../store/project';
import { isAppId, type AppId } from './registry';

/** Deep links: `#/graphing`, `#/cas`, … name the open app, and Back / Forward move between apps. */
export const appHash = (id: AppId) => `#/${id}`;

/** The app id in a hash like `#/cas`, or null. */
export function hashApp(hash: string): string | null {
  return /^#\/([\w-]+)\/?$/.exec(hash)?.[1] ?? null;
}

/** `#connect` opens the "Connect to your AI assistant" dialog (links in the README and the MCP guide). */
export const CONNECT_HASH = '#connect';
export const CONNECT_EVENT = 'matharium:connect';
let connectAtStart = false;
/** True if the page was opened at …/#connect: the router has already put the app's hash back by the time React renders. */
export const takeConnectAtStart = (): boolean => connectAtStart;

const urlFor = (id: AppId) => `${location.pathname}${location.search}${appHash(id)}`;

/** Call once after the autosave (or a `#p=` share link) has been loaded. */
export function startRouter() {
  const st = useStore.getState();
  // a deep link wins over the app that was open last time
  connectAtStart = location.hash === CONNECT_HASH;
  const wanted = hashApp(location.hash);
  if (isAppId(wanted)) st.setMode(wanted);
  history.replaceState(history.state, '', urlFor(useStore.getState().mode));

  const follow = () => {
    if (location.hash === CONNECT_HASH) window.dispatchEvent(new Event(CONNECT_EVENT));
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
