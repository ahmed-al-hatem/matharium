/** The Cloudflare Workers entry of the hosted server (see remote.ts and wrangler.toml). */
import { InlineExec } from './inline';
import { createRemoteHandler, type RemoteEnv } from './remote';

// Workers has no worker threads: each computation runs in place, and the free plan's CPU limit ends a heavy one
const handle = createRemoteHandler(new InlineExec(), 'limited');

export default {
  fetch: (request: Request, env: RemoteEnv) => handle(request, env),
};
