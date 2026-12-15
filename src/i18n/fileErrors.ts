import type { JsonPath, JsonType } from '../io/jsonSchema';
import type { FileIssue } from '../io/mthFile';
import { isolate, translate } from './i18n';

type Lang = 'en' | 'ar';

/** A path in a file as a reader writes it: objects[2].slider.min, workspaces["3d"].view. */
export function pathText(path: JsonPath): string {
  return path.map((p, i) => (typeof p === 'number' ? `[${p}]` : /^[A-Za-z_$][\w$]*$/.test(p) ? `${i ? '.' : ''}${p}` : `[${JSON.stringify(p)}]`)).join('');
}

/** A value from the file, short enough for one line. */
function valueText(v: unknown): string {
  const s = JSON.stringify(v) ?? String(v);
  return s.length > 40 ? `${s.slice(0, 39)}…` : s;
}

/** Where the problem is: the path, and the object's name when it is inside one. */
function whereText(issue: Extract<FileIssue, { code: 'schema' }>, lang: Lang, code: (s: string) => string): string {
  const where = issue.path.length ? code(pathText(issue.path)) : translate(lang, 'file.where.root');
  return issue.object ? translate(lang, 'file.where.object').replace('{0}', where).replace('{1}', code(issue.object)) : where;
}

const typeText = (t: JsonType, lang: Lang) => translate(lang, `file.type.${t}`);

/** One problem with a file, as a sentence in the UI language. */
export function fileIssueText(issue: FileIssue, lang: Lang): string {
  // paths, keys and values from the file stay left-to-right inside an Arabic sentence
  const code = (s: string) => (lang === 'ar' ? isolate(s) : s);
  const fill = (key: string, ...args: string[]) => translate(lang, key).replace(/\{(\d)\}/g, (_m, i: string) => args[+i] ?? '');
  switch (issue.code) {
    case 'json': return fill('file.err.json', code(issue.detail));
    case 'notObject': return fill('file.err.notObject');
    case 'notMatharium': return fill('file.err.notMatharium');
    case 'newerVersion': return fill('file.err.newerVersion', String(issue.found), String(issue.max));
    case 'schema': {
      const e = issue.error, where = whereText(issue, lang, code);
      const list = (vs: unknown[]) => vs.map((v) => code(valueText(v))).join(translate(lang, 'file.listSep'));
      switch (e.keyword) {
        case 'required': return fill('file.err.required', where, code(e.property));
        case 'additionalProperties': return fill('file.err.unknownKey', where, code(e.property));
        case 'type': {
          const expected = e.expected.map((t) => typeText(t, lang)).join(translate(lang, 'file.or'));
          // a value that fits on a line is shown as it is; an object or a list by its kind
          const actual = e.actual === 'object' || e.actual === 'array' ? typeText(e.actual, lang) : code(valueText(e.value));
          return fill('file.err.type', where, expected, actual);
        }
        case 'const': return fill('file.err.const', where, code(valueText(e.expected)), code(valueText(e.actual)));
        case 'enum': return fill('file.err.enum', where, list(e.expected), code(valueText(e.actual)));
        default: return fill(`file.err.${e.keyword}`, where, String(e.limit), String(e.actual));
      }
    }
  }
}
