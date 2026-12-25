<img src="https://raw.githubusercontent.com/ahmed-al-hatem/matharium/main/public/pwa-192x192.png" alt="Matharium logo" width="96" height="96">

# matharium-mcp

[Matharium](https://matharium.ahmadhatem.dev)'s math engine as an [MCP](https://modelcontextprotocol.io) server. Claude
and other AI assistants get tools to simplify, factor, solve, differentiate, integrate, evaluate, graph and compute
probabilities, with exactly the answers the app gives, and a link that opens each graph in Matharium.

It runs on your computer over stdio, needs no account or API key, and makes no network requests.

> العربية: [في الأسفل](#بالعربية).

## Set up

You need [Node.js](https://nodejs.org) 20 or later. The assistant starts the server itself with `npx -y matharium-mcp`.

**One click:** the [Connect page](https://matharium.ahmadhatem.dev/#connect) in the app has an install button for each
app (Claude Desktop, Claude Code, Codex, Cursor, VS Code, LM Studio). The same buttons:

[![Install in Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)]()
[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_server-0098FF?style=flat-square)](https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F%257B%2522name%2522%253A%2522io.github.ahmed-al-hatem%252Fmatharium%2522%252C%2522gallery%2522%253Atrue%252C%2522type%2522%253A%2522stdio%2522%252C%2522command%2522%253A%2522npx%2522%252C%2522args%2522%253A%255B%2522-y%2522%252C%2522matharium-mcp%2522%255D%257D)
[![Claude Desktop extension](https://img.shields.io/badge/Claude_Desktop-Download_.mcpb-D97757?style=flat-square)](https://github.com/ahmed-al-hatem/matharium/releases/latest/download/matharium-mcp.mcpb)

Or set it up by hand:

**Claude Desktop:** the easiest way is the bundle: download `matharium-mcp.mcpb` from the latest
[release](https://github.com/ahmed-al-hatem/matharium/releases) and open it. Or Settings → Developer → Edit Config, add
to `claude_desktop_config.json` and restart Claude:

```json
{
  "mcpServers": {
    "matharium": { "command": "npx", "args": ["-y", "matharium-mcp"] }
  }
}
```

**Claude Code:**

```bash
claude mcp add matharium -- npx -y matharium-mcp
```

**Codex** (the Codex CLI, its IDE extension and the ChatGPT desktop app share this setting):

```bash
codex mcp add matharium -- npx -y matharium-mcp
```

The Connect page also has a **Copy prompt** button for Claude Code and Codex: paste the prompt into the agent, and it
checks Node.js, adds the server, confirms that it connects and tells you how to try it.

**Cursor:** the same `mcpServers` block in `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project).

**VS Code:** in `.vscode/mcp.json`:

```json
{
  "servers": {
    "matharium": { "type": "stdio", "command": "npx", "args": ["-y", "matharium-mcp"] }
  }
}
```

Then ask, for example: *"Factor x⁴ − 1"*, *"Solve 2x + 3 = 7 step by step"*, *"Graph sin(x) and its tangent at x = 1"*,
*"P(2 ≤ X ≤ 4) for a binomial with n = 10, p = 0.3"*, or in Arabic: *«حل المعادلة x² − 5x + 6 = 0 خطوة بخطوة»*.

## Tools

| Tool | What it does |
| --- | --- |
| `cas` | One CAS command (Simplify, Expand, Factor, Solve, Substitute, Derivative, Integral, Limit, Sum, Numeric, PartialFractions, GCD, LCM, Divisors, IsPrime…): exact result, LaTeX and numeric value. |
| `cas_session` | Several CAS rows in order, as in the app's notebook: `$1`, `$`, `f(x) := …`. |
| `solve_steps` | Worked steps for Solve, Factor and Derivative, with each step's sentence in English or Arabic and its line in LaTeX. |
| `plot` | A 2D graph from Graphing inputs (functions, equations, points, commands): SVG, each object's value line, an optional table of values, and a link that opens the same graph in Matharium. |
| `probability` | The Probability calculator's 16 distributions: P(X ≤ b), P(a ≤ X ≤ b), P(X ≥ a), the inverse, mean and variance, density or P(X = x). |
| `evaluate` | Numeric evaluation with the Scientific calculator: rows in order, names, `ans`, statistics on lists, degrees or radians. |

All tools only compute: they read nothing on your computer and change nothing.

Resources: `matharium://commands` (every command with its syntaxes and Arabic names, and the distributions) and
`matharium://schema/mth-v7` (the project file schema). Prompt: `explain_step_by_step` (English or Arabic).

Conventions are the app's: `log(x)` is base 10 and `ln(x)` natural; `2x` and `x(x+1)` are products; `infinity` or `∞`.
Arabic command names (`حل`, `بسط`…) and Arabic-Indic digits work. Pass `lang: "ar"` for messages in Arabic.

Every call runs in a worker thread with a 5-second limit, as the app's CAS does; the environment variable
`MATHARIUM_TIMEOUT_MS` changes it (for example `"env": { "MATHARIUM_TIMEOUT_MS": "15000" }` in the client's config).

## Hosted server

`npx -y matharium-mcp --http` serves the same tools over Streamable HTTP at `/mcp`, for apps that only reach a server
on the internet (Claude on the web and phone, ChatGPT). [HOSTING.md](HOSTING.md) compares three free hosts and gives the
steps for each.

## Develop

The server imports the app's engine from `../src`, so install both:

```bash
npm ci                 # in the repository root
npm ci --prefix mcp
npm test --prefix mcp  # builds dist/ and runs the tests against it
```

`npm run bundle --prefix mcp` builds the Claude Desktop bundle (`mcp/matharium-mcp.mcpb`). Releasing: [RELEASING.md](RELEASING.md).

The tests run every hand-checked golden answer of the app (`src/math/golden/answers.ts`) through the server and through
the app's engine, and the two must agree. Try the server by hand with the MCP Inspector:
`npx @modelcontextprotocol/inspector node mcp/dist/index.js`.

<div dir="rtl">

## بالعربية

`matharium-mcp` خادم MCP يتيح لـ Claude ولمساعدات الذكاء الاصطناعي الأخرى استخدام محرك Matharium: التبسيط والتحليل وحل المعادلات مع خطوات الحل، والاشتقاق والتكامل والنهايات، والحساب العددي، والرسم البياني، والاحتمالات. الإجابات هي نفسها التي يعطيها التطبيق، ومع كل رسم رابط يفتحه في Matharium.

يعمل الخادم على جهازك، ولا يحتاج إلى حساب أو مفتاح API، ولا يتصل بالإنترنت. يلزمه Node.js الإصدار 20 أو أحدث.

أسهل طريقة: افتح [صفحة الربط](https://matharium.ahmadhatem.dev/#connect) في التطبيق، وفيها زر تثبيت لكل تطبيق: Claude Desktop وClaude Code وCodex وCursor وVS Code وLM Studio. ولـClaude Code وCodex زر «نسخ الطلب»: الصق الطلب في المساعد فيثبّت الخادم ويتحقق منه بنفسه.

وللإعداد يدويًا في Claude Desktop: من الإعدادات ← Developer ← Edit Config، أضف كتلة `mcpServers` المكتوبة في الأعلى إلى الملف `claude_desktop_config.json` ثم أعد تشغيل Claude. وفي Claude Code يكفي الأمر `claude mcp add matharium -- npx -y matharium-mcp`، وفي Codex الأمر `codex mcp add matharium -- npx -y matharium-mcp`.

بعد ذلك اطلب مثلًا: «حل المعادلة x² − 5x + 6 = 0 خطوة بخطوة» أو «ارسم sin(x) ومماسها عند x = 1». الأوامر العربية مثل `حل` و`بسط` والأرقام العربية مقبولة، ورسائل الخطأ تأتي بالعربية عند تمرير `lang: "ar"`.

</div>
