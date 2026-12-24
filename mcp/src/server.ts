/**
 * The MCP server: Matharium's tools, described for AI assistants. The tools only read their arguments and
 * compute; they never touch files or the network.
 */
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { CAS_COMMAND_SPECS } from '../../src/math/commands/cas';
import { translate } from '../../src/i18n/strings';
import type { CasRow, EvalRow, Lang, StepsOut } from './engine';
import type { PlotOut } from './plot';
import { DIST_IDS, type ProbOut } from './probability';
import { commandReference, PROJECT_SCHEMA } from './catalog';
import { DEFAULT_TIMEOUT_MS, TimeoutError, type Exec } from './exec';
import { ICONS } from './icon';

/** One line on what the server does; server.json and the npm description say the same. */
export const DESCRIPTION = 'Exact algebra, calculus, equation solving with steps, graphing and probability from Matharium.';

declare const __VERSION__: string;
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : '0.0.0-dev';

const CAS_NAMES = CAS_COMMAND_SPECS.map((c) => c.name).join(', ');

const INSTRUCTIONS = `Matharium is an open-source math engine (https://matharium.ahmadhatem.dev). Use its tools for exact algebra and calculus, solving equations and numeric evaluation instead of working them out by hand, and quote the results they return.
Conventions: log(x) is base 10 and ln(x) is natural; implicit products such as 2x and x(x+1) are allowed; pi, e, sqrt() and infinity (or ∞) are known. Arabic command names and Arabic-Indic digits are accepted too.
Pass lang "ar" to get error messages in Arabic. The resource matharium://commands lists every command with its syntaxes.`;

const lang = z.enum(['en', 'ar']).optional().describe('Language of error messages: "en" (default) or "ar" (Arabic).');
const digits = z.number().int().min(1).max(15).optional().describe('Decimal places of numeric (≈) results, 4 by default.');
const significant = z.boolean().optional().describe('Round numeric results to `digits` significant figures instead of decimal places.');

/** Read-only, no side effects, same answer every time. */
const PURE = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const casRowSchema = z.object({
  input: z.string(),
  kind: z.enum(['empty', 'value', 'solutions', 'bool', 'define', 'error']),
  result: z.string().optional().describe('Exact result as Matharium shows it.'),
  tex: z.string().optional().describe('The exact result in LaTeX.'),
  approx: z.string().optional().describe('Numeric value when it differs from the exact result.'),
  roots: z.array(z.string()).optional().describe('Real solutions of Solve.'),
  systemRoots: z.array(z.record(z.string(), z.string())).optional().describe('Solutions of a system, one map per solution.'),
  bool: z.boolean().optional(),
  graph: z.string().optional().describe('An expression the Graphing app can draw.'),
  error: z.string().optional(),
  errorCode: z.string().optional(),
});

const evalRowSchema = z.object({
  input: z.string(),
  kind: z.string().describe('number, list, function, stats, empty or error'),
  name: z.string().optional().describe('Name the row defines (a = 5, f(x) = …).'),
  value: z.number().optional(),
  values: z.array(z.number()).optional(),
  display: z.string().optional().describe('The value rounded as requested.'),
  exact: z.string().optional().describe('Exact form (fraction, root, π multiple) when there is a simple one.'),
  stats: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
  error: z.string().optional(),
});

/** One line of text per CAS row, for clients that read only the text content. */
export function casText(r: CasRow): string {
  if (r.kind === 'error') return `${r.input} → error: ${r.error}`;
  if (r.kind === 'empty') return `${r.input} → (empty)`;
  let s = `${r.input} = ${r.result ?? ''}`;
  if (r.approx) s += `  ≈ ${r.approx}`;
  return s;
}

export function evalText(r: EvalRow): string {
  if (r.kind === 'error') return `${r.input} → error: ${r.error}`;
  if (r.kind === 'stats') return `${r.input}\n${(r.stats ?? []).map((l) => `  ${l.label}: ${l.value}`).join('\n')}`;
  if (r.kind === 'function') return `${r.input}  (defines ${r.display})`;
  let s = r.name ? `${r.name} = ${r.display ?? ''}` : `${r.input} = ${r.display ?? ''}`;
  if (r.exact) s += `  (exact: ${r.exact})`;
  return s;
}

export function stepsText(o: StepsOut): string {
  if (!o.available) return `${casText(o.row)}\nNo worked steps for this input: Matharium has steps for Solve, Factor and Derivative.`;
  return [casText(o.row), ...o.steps.map((st, i) => `${i + 1}. ${st.note}\n   ${st.tex}`)].join('\n');
}

export function plotText(o: PlotOut): string {
  const lines = o.objects.map((x) => `${x.input}${x.error ? ` → error: ${x.error}` : x.value ? `  ${x.value.startsWith('=') ? x.value : `→ ${x.value}`}` : ''}${x.slider ? '  (slider, set to 1)' : ''}`);
  const v = o.view, r = (n: number) => +n.toPrecision(4);
  lines.push(`View: x from ${r(v.xmin)} to ${r(v.xmax)}, y from ${r(v.ymin)} to ${r(v.ymax)}.`);
  if (o.table) lines.push(`Table (${o.table.columns.join(', ')}):`, ...o.table.rows.map((row) => row.map((c) => (c === null ? '—' : c)).join('\t')));
  lines.push(`Open this graph in Matharium: ${o.link}`);
  return lines.join('\n');
}

export function probText(o: ProbOut): string {
  const params = Object.entries(o.params).map(([k, v]) => `${k} = ${v}`).join(', ');
  if (o.error) return `${o.name} (${params}) → error: ${o.error}`;
  const n = (v: number | null) => (v === null ? 'undefined' : String(+v.toPrecision(10)));
  const lines = [`${o.name} (${params}): mean ${n(o.mean)}, variance ${n(o.variance)}, standard deviation ${n(o.sd)}`];
  if (o.probability) lines.push(`${o.probability.event} = ${n(o.probability.value)}`);
  if (o.inverse) lines.push(`${o.inverse.event} for ${o.inverse.event.startsWith('P(X ≤') ? 'b' : 'a'} = ${n(o.inverse.bound)}`);
  for (const d of o.density ?? []) lines.push(`${o.discrete ? `P(X = ${d.x})` : `f(${d.x})`} = ${n(d.value)}`);
  return lines.join('\n');
}

/** A call that failed outright (time limit, engine crash): an error result the assistant can read. */
function failure(e: unknown, l: Lang | undefined) {
  const text = e instanceof TimeoutError ? translate(l ?? 'en', 'cas.err.timeout') : `Error: ${(e as Error)?.message ?? e}`;
  return { content: [{ type: 'text' as const, text }], isError: true };
}

/** Said to assistants that reach a hosted copy with a small compute budget (Cloudflare Workers' free plan). */
export const HOSTED_NOTE = `This is the hosted Matharium server, which has a small compute budget per request. If a call fails with a server error (HTTP 503, or "exceeded resource limits"), the computation was too heavy for it: tell the user that the free local server runs everything, and that it is set up in one click at https://matharium.ahmadhatem.dev/#connect.`;

export interface ServerDeps { runner: Exec; hosted?: 'limited' | 'full' }

export function createServer({ runner, hosted }: ServerDeps): McpServer {
  const instructions = hosted === 'limited' ? `${INSTRUCTIONS}\n${HOSTED_NOTE}` : INSTRUCTIONS;
  const server = new McpServer({ name: 'matharium', title: 'Matharium', version: VERSION, description: DESCRIPTION, websiteUrl: 'https://matharium.ahmadhatem.dev', icons: ICONS }, { instructions });

  server.registerTool('cas', {
    title: 'Exact algebra and calculus (CAS)',
    description: `Run one Matharium CAS command and get the exact result, its LaTeX and a numeric value. Commands: ${CAS_NAMES}.
Examples: Factor(x^4 - 1), Solve(x^2 - 5x + 6 = 0), Solve({x + y = 3, x - y = 1}, {x, y}), Derivative(sin(x)^2), Integral(x e^x), Integral(1/x^2, x, 1, infinity), Limit(sin(x)/x, 0), Sum(k^2, k, 1, n), PartialFractions(1/(x^2 - 1)).
A plain expression without a command is simplified.`,
    inputSchema: z.object({
      input: z.string().min(1).max(2000).describe('One command, e.g. "Integral(x^2, 0, 3)".'),
      lang, digits, significant,
      precise: z.boolean().optional().describe('Give definite integrals a longer time limit (the app\'s "Compute more precisely").'),
    }),
    outputSchema: casRowSchema,
    annotations: PURE,
  }, async ({ input, lang: l, digits: d, significant: sig, precise }) => {
    try {
      const [row] = await runner.run('cas', { inputs: [input], lang: l, digits: d, significant: sig, precise });
      return { content: [{ type: 'text', text: casText(row) }], structuredContent: row };
    } catch (e) {
      return failure(e, l);
    }
  });

  server.registerTool('evaluate', {
    title: 'Numeric evaluation',
    description: `Evaluate expressions to numbers with Matharium's Scientific calculator. Rows run in order: a row can define a name (a = 5, f(x) = x^2) that later rows use, and ans is the last result. Statistics commands such as mean({1, 2, 3}) and stats({…}) work on lists.
Examples: sqrt(2) + 1/3, 5!, nCr(10, 3), sin(30) with angle "deg", log(1000), ln(e^2).`,
    inputSchema: z.object({
      expressions: z.array(z.string().max(2000)).min(1).max(50).describe('One or more rows, evaluated top to bottom.'),
      angle: z.enum(['rad', 'deg']).optional().describe('Angle unit for trigonometry, radians by default.'),
      digits, significant, lang,
    }),
    outputSchema: z.object({ rows: z.array(evalRowSchema) }),
    annotations: PURE,
  }, async ({ expressions, angle, digits: d, significant: sig, lang: l }) => {
    try {
      const rows = await runner.run('evaluate', { inputs: expressions, angle, digits: d, significant: sig, lang: l });
      return { content: [{ type: 'text', text: rows.map(evalText).join('\n') }], structuredContent: { rows } };
    } catch (e) {
      return failure(e, l);
    }
  });

  server.registerTool('cas_session', {
    title: 'CAS notebook (several rows)',
    description: `Run several CAS rows top to bottom, as in Matharium's CAS notebook. A row can use earlier results: $1 is row 1's result, $ the row above, and f(x) := … or a := … defines a name for the rows below.
Example rows: ["f(x) := x^3 - 3x", "Derivative(f(x))", "Solve($2 = 0)", "f(1)"].`,
    inputSchema: z.object({
      rows: z.array(z.string().max(2000)).min(1).max(50).describe('The rows, in order.'),
      lang, digits, significant,
    }),
    outputSchema: z.object({ rows: z.array(casRowSchema) }),
    annotations: PURE,
  }, async ({ rows: inputs, lang: l, digits: d, significant: sig }) => {
    try {
      // the whole notebook gets one time limit per row, as the app gives each row its own
      const rows = await runner.run('cas', { inputs, lang: l, digits: d, significant: sig }, DEFAULT_TIMEOUT_MS * inputs.length);
      return { content: [{ type: 'text', text: rows.map((r, i) => `${i + 1}. ${casText(r)}`).join('\n') }], structuredContent: { rows } };
    } catch (e) {
      return failure(e, l);
    }
  });

  server.registerTool('solve_steps', {
    title: 'Worked steps',
    description: `Show how a result is reached, step by step, the way Matharium's "Show steps" does: for Solve (one equation or a linear system), Factor (polynomials) and Derivative. Each step has a sentence (in English or Arabic) and a line of maths in LaTeX.
Examples: Solve(2x + 3 = 7), Solve(x^2 - 5x + 6 = 0), Solve({x + y = 3, x - y = 1}, {x, y}), Factor(x^2 - 5x + 6), Derivative(x^2 sin(x)).`,
    inputSchema: z.object({
      input: z.string().min(1).max(2000).describe('A Solve, Factor or Derivative command.'),
      lang, digits,
    }),
    outputSchema: z.object({
      row: casRowSchema,
      available: z.boolean().describe('False when there are no worked steps for this input.'),
      steps: z.array(z.object({ note: z.string(), tex: z.string() })),
    }),
    annotations: PURE,
  }, async ({ input, lang: l, digits: d }) => {
    try {
      const out = await runner.run('steps', { input, lang: l, digits: d });
      return { content: [{ type: 'text', text: stepsText(out) }], structuredContent: out };
    } catch (e) {
      return failure(e, l);
    }
  });

  server.registerTool('plot', {
    title: 'Graph (2D)',
    description: `Draw a 2D graph with Matharium's Graphing calculator and get it as SVG, the value line of each object, an optional table of function values, and a link that opens the same graph in Matharium in the browser (give the user that link).
Each object is one Graphing input, as typed in the app: functions (f(x) = x^2 - 3, y = 2x + 1, sin(x)), equations and inequalities (x^2 + y^2 = 9, y < x^2), points (A = (1, 2)), polar curves, lists of points, and Graphing commands (Tangent(1, f), Roots(f), Intersect(f, g), Segment(A, B), Circle(A, 2), Integral(f, 0, 2)…). An undefined name such as a in a*x^2 becomes a slider set to 1.
Without bounds the view is x from −10 to 10, or fitted to the points when there are some.`,
    inputSchema: z.object({
      objects: z.array(z.string().min(1).max(2000)).min(1).max(30).describe('Graphing inputs, one per object, in order.'),
      xmin: z.number().optional(), xmax: z.number().optional(), ymin: z.number().optional(), ymax: z.number().optional(),
      width: z.number().int().min(200).max(2000).optional().describe('Image width in pixels, 640 by default.'),
      height: z.number().int().min(150).max(2000).optional().describe('Image height in pixels, 480 by default.'),
      theme: z.enum(['light', 'dark']).optional().describe('Light (default) or the app\'s dark look.'),
      angle: z.enum(['rad', 'deg']).optional(),
      table: z.object({ start: z.number(), end: z.number(), step: z.number().positive() }).optional()
        .describe('Also give the functions\' values for x = start, start + step, … end (at most 201 rows).'),
      digits, lang,
    }),
    outputSchema: z.object({
      svg: z.string().describe('The graph as an SVG document.'),
      link: z.string().describe('Opens this graph in Matharium.'),
      view: z.object({ xmin: z.number(), xmax: z.number(), ymin: z.number(), ymax: z.number() }),
      objects: z.array(z.object({
        name: z.string(), input: z.string(), type: z.string().optional(), value: z.string().optional(),
        exact: z.string().optional(), error: z.string().optional(), slider: z.boolean().optional(),
      })),
      table: z.object({ columns: z.array(z.string()), rows: z.array(z.array(z.number().nullable())) }).optional(),
    }),
    annotations: PURE,
  }, async ({ lang: l, ...args }) => {
    try {
      const out = await runner.run('plot', { ...args, lang: l });
      return {
        content: [
          { type: 'text', text: plotText(out) },
          { type: 'resource', resource: { uri: 'matharium://plot/graph.svg', mimeType: 'image/svg+xml', text: out.svg } },
        ],
        structuredContent: out,
      };
    } catch (e) {
      return failure(e, l);
    }
  });

  server.registerTool('probability', {
    title: 'Probability distributions',
    description: `Probabilities, inverse probabilities, mean and variance for the distributions of Matharium's Probability calculator: ${DIST_IDS.join(', ')}.
Parameters by name (a missing one takes the default): normal {mean, sd}, t {df}, chi2 {df}, f {df1, df2}, exponential {rate}, uniform {lower, upper}, binomial {n, p}, poisson {mean}, hypergeometric {population, successes, sample}… (the matharium://commands resource lists them all).
mode "left" gives P(X ≤ b), "interval" P(a ≤ X ≤ b), "right" P(X ≥ a); for discrete distributions the bounds are inclusive integers. inverse finds the bound for a probability. For descriptive statistics of a data list use evaluate with stats({…}).
Example: binomial with params {n: 10, p: 0.3}, mode "interval", a 2, b 4.`,
    inputSchema: z.object({
      distribution: z.enum(DIST_IDS as unknown as [string, ...string[]]),
      params: z.record(z.string(), z.number()).optional().describe('Parameters by name, e.g. {"mean": 100, "sd": 15}.'),
      mode: z.enum(['left', 'interval', 'right']).optional().describe('Which probability: left P(X ≤ b), interval P(a ≤ X ≤ b), right P(X ≥ a).'),
      a: z.number().optional().describe('Lower bound (interval, right).'),
      b: z.number().optional().describe('Upper bound (left, interval).'),
      inverse: z.object({ side: z.enum(['left', 'right']), p: z.number().min(0).max(1) }).optional()
        .describe('Find b with P(X ≤ b) = p (left) or a with P(X ≥ a) = p (right).'),
      at: z.array(z.number()).max(50).optional().describe('Also give the density (or P(X = x) when discrete) at these x.'),
      lang,
    }),
    outputSchema: z.object({
      distribution: z.string(), name: z.string(), discrete: z.boolean(), params: z.record(z.string(), z.number()),
      mean: z.number().nullable(), variance: z.number().nullable(), sd: z.number().nullable(),
      probability: z.object({ event: z.string(), value: z.number() }).optional(),
      inverse: z.object({ event: z.string(), bound: z.number() }).optional(),
      density: z.array(z.object({ x: z.number(), value: z.number() })).optional(),
      error: z.string().optional(),
    }),
    annotations: PURE,
  }, async ({ lang: l, distribution, ...args }) => {
    try {
      const out = await runner.run('probability', { ...args, distribution: distribution as ProbOut['distribution'], lang: l });
      return { content: [{ type: 'text', text: probText(out) }], structuredContent: out };
    } catch (e) {
      return failure(e, l);
    }
  });

  server.registerResource('commands', 'matharium://commands', {
    title: 'Matharium command reference',
    description: 'Every CAS and Graphing command with its syntaxes, Arabic names and examples, and the probability distributions with their parameters.',
    mimeType: 'text/markdown',
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'text/markdown', text: commandReference() }] }));

  server.registerResource('project-schema', 'matharium://schema/mth-v7', {
    title: 'Matharium project file schema (.mth, version 7)',
    description: 'JSON Schema of a saved Matharium project, the format the plot tool\'s link carries.',
    mimeType: 'application/schema+json',
  }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: 'application/schema+json', text: PROJECT_SCHEMA }] }));

  server.registerPrompt('explain_step_by_step', {
    title: 'Explain a math problem step by step',
    description: 'Solve a math problem with Matharium\'s tools and explain it step by step, in English or Arabic.',
    argsSchema: z.object({
      problem: z.string().describe('The problem, e.g. "Solve x^2 - 5x + 6 = 0" or "حل المعادلة 2x + 3 = 7".'),
      language: z.string().optional().describe('"en" or "ar"; by default the language of the problem.'),
    }),
  }, ({ problem, language }) => {
    const ar = language === 'ar' || (!language && /[\u0600-\u06FF]/.test(problem));
    const text = ar
      ? `حل هذه المسألة خطوة بخطوة باللغة العربية: ${problem}\nاستعمل أدوات Matharium للحساب ولا تحسب النتائج يدوياً: solve_steps لخطوات الحل والتحليل والاشتقاق، وcas للنتيجة الدقيقة، وplot للرسم مع إعطاء رابط فتحه في Matharium. اكتب كل خطوة بجملة واضحة ثم معادلتها، واذكر الجواب النهائي في آخر سطر.`
      : `Solve this problem step by step: ${problem}\nUse Matharium's tools for every computation instead of working results out by hand: solve_steps for the steps of solving, factoring and differentiating, cas for exact results, and plot for a graph (share its Matharium link). Write each step as a clear sentence followed by its line of maths, and end with the final answer.`;
    return { messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }] };
  });

  return server;
}
