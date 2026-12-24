/**
 * The server's resources: the command reference (names, Arabic names, syntaxes) built from the app's command
 * tables, so it never drifts from what the engine accepts, and the JSON Schema of the .mth project file.
 */
import { COMMAND_TABLE, signature } from '../../src/math/commands';
import { CAS_COMMAND_SPECS } from '../../src/math/commands/cas';
import { DIST_IDS, PARAMS } from '../../src/math/distributions';
import schema from '../../schema/mth-v7.schema.json';

/** Markdown: every Graphing and CAS command with its syntaxes in English and Arabic, and the distributions. */
export function commandReference(): string {
  const arOf = (name: string) => COMMAND_TABLE.find((c) => c.name === name)?.ar ?? [];
  const lines = ['# Matharium commands', '',
    'log(x) is base 10 and ln(x) is natural. Arabic command names and Arabic-Indic digits are accepted.', '',
    '## CAS (tools: cas, cas_session, solve_steps)', ''];
  for (const c of CAS_COMMAND_SPECS) {
    const ar = arOf(c.name);
    lines.push(`- **${c.name}**${ar.length ? ` (${ar.join('، ')})` : ''}: ${c.sigs.map((s) => `\`${signature(c.name, s)}\``).join(' · ')}`);
  }
  lines.push('', '## Graphing (tool: plot)', '');
  for (const c of COMMAND_TABLE) {
    const ex = c.examples.map((e) => `\`${e.code}\` ${e.en}`).join('; ');
    lines.push(`- **${c.name}**${c.ar?.length ? ` (${c.ar.join('، ')})` : ''}: ${c.sigs.map((s) => `\`${signature(c.name, s)}\``).join(' · ')}${ex ? `. Examples: ${ex}` : ''}`);
  }
  lines.push('', '## Distributions (tool: probability)', '');
  for (const id of DIST_IDS) lines.push(`- **${id}**: ${PARAMS[id].map((p) => `${p.key} (${p.symbol}, default ${p.def})`).join(', ')}`);
  return lines.join('\n') + '\n';
}

export const PROJECT_SCHEMA = JSON.stringify(schema, null, 2);
