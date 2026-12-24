# Hosting the remote server for free

Claude on the web and phone, and ChatGPT, only reach an MCP server on the internet. `matharium-mcp` can run as one:
the same tools over Streamable HTTP at `/mcp`, with no sign-in (it only computes and reads no user data). Every other
app uses the local server, which costs nothing and runs everything.

> العربية: [في الأسفل](#بالعربية).

Each of these options is free. Pick one; it gives you an address such as `https://mcp.example.com/mcp`.

| Host | Tools that work | Always on | Notes |
| --- | --- | --- | --- |
| A small virtual machine (Google Cloud's free e2-micro) | All of them, with the 5 s time limit per computation | Yes | Needs a billing account on Google Cloud, a domain name for HTTPS, and about 30 minutes of set-up |
| Render's free web service | All of them, with the 5 s time limit | No: it sleeps after 15 minutes without requests, and the next request waits about a minute | 750 free hours a month, which covers one service |
| Cloudflare Workers' free plan | Arithmetic, evaluation and probability; about two thirds of the algebra and graphs | Yes | 10 ms of CPU per request: a heavier call fails with a server error, and the assistant is told to suggest the local server |

Measured on the reference answers (src/math/golden/answers.ts) with warm code: 43 of 68 algebra cases and 116 of 138
graph cases take 10 ms of CPU or less, and so do all 138 numeric evaluations. Workers also refuses `new Function`, so
graphs fall back to slower evaluation there and fewer of them fit.

The first two options run `npx -y matharium-mcp --http`, which needs version 0.1.2 or later on npm.

## Option 1: a small virtual machine (recommended)

On Google Cloud, the free tier includes one e2-micro machine in us-west1, us-central1 or us-east1.

1. Create an e2-micro machine with Debian in one of those regions, and allow HTTP and HTTPS traffic.
2. Install Node.js 22 and [Caddy](https://caddyserver.com/docs/install), which gets the HTTPS certificate for you.
3. Point a name at the machine: an `A` record such as `mcp.matharium.ahmadhatem.dev` → the machine's external IP.
4. Run the server as a service, in `/etc/systemd/system/matharium-mcp.service`:

   ```ini
   [Unit]
   Description=Matharium MCP server
   After=network.target

   [Service]
   Environment=PORT=8787
   ExecStart=/usr/bin/npx -y matharium-mcp@latest --http
   Restart=always
   DynamicUser=yes

   [Install]
   WantedBy=multi-user.target
   ```

   then `sudo systemctl enable --now matharium-mcp`.
5. In `/etc/caddy/Caddyfile`:

   ```
   mcp.matharium.ahmadhatem.dev {
       reverse_proxy 127.0.0.1:8787
   }
   ```

   then `sudo systemctl reload caddy`.
6. Check it: `https://mcp.matharium.ahmadhatem.dev/` describes the server.

## Option 2: Render

1. In Render, create a **Web Service** from this repository, on the **Free** instance type.
2. Runtime **Node**, build command `true`, start command `npx -y matharium-mcp@latest --http`. Render sets `PORT`.
3. Its address is `https://<name>.onrender.com/mcp`.

## Option 3: Cloudflare Workers

From `mcp/`:

```bash
npm ci && npm run build      # builds dist-remote/worker.js
npx wrangler@4 login
npx wrangler@4 deploy        # uses wrangler.toml
```

Its address is `https://matharium-mcp.<your-subdomain>.workers.dev/mcp`. If the deploy refuses the `[[ratelimits]]`
block, remove it from `wrangler.toml`.

## After it is live

- Try it in Claude: Customize > Connectors > Add custom connector, paste the address, choose **No sign-in**.
- Show it in the app's Connect page: set `VITE_MCP_REMOTE_URL` to the address in the Vercel project's environment
  variables and redeploy, or ask for a pull request that makes it the default in `src/io/mcpLinks.ts`.
- Settings: `PORT`, `MATHARIUM_TIMEOUT_MS` (5000), `MATHARIUM_RATE_PER_MINUTE` (60 requests a minute per address).

## بالعربية

<div dir="rtl">

يحتاج Claude على الويب والهاتف وChatGPT إلى خادم MCP على الإنترنت، ويستطيع `matharium-mcp` أن يعمل كذلك عبر `/mcp` دون تسجيل دخول. الخيارات الثلاثة مجانية:

- **آلة افتراضية صغيرة** (مثل e2-micro المجانية في Google Cloud): كل الأدوات تعمل، والخادم متاح دائمًا. تحتاج إلى حساب فوترة في Google Cloud واسم نطاق لـHTTPS. هذا هو الخيار الموصى به، وخطواته في الخيار 1 أعلاه.
- **Render المجاني**: كل الأدوات تعمل، لكن الخادم ينام بعد 15 دقيقة دون طلبات، وأول طلب بعدها ينتظر نحو دقيقة.
- **Cloudflare Workers المجاني**: 10 ميلي ثانية من المعالج لكل طلب، فتعمل الحسابات العددية والاحتمالات، ونحو ثلثي الجبر والرسوم فقط. الطلب الأثقل يفشل، ويُطلب من المساعد أن يقترح الخادم المحلي.

بعد التشغيل: أضف العنوان في Claude من Customize > Connectors > Add custom connector، وضع العنوان في `VITE_MCP_REMOTE_URL` في إعدادات Vercel ليظهر في صفحة الربط.

</div>
