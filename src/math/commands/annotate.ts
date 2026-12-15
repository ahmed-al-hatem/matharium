import { parseString } from '../annotate';
import { texName } from '../compile';
import { MathError } from '../errors';
import { asList } from '../parser';
import { texEscape } from './shared';
import { graphing, type GraphingHandler } from './types';

/** Notes on the graph: text, arrows and strokes. */

const runText: GraphingHandler = ({ eng, A, need, selfName }) => {
  need(1);
  const text = parseString(A[0]);
  if (text === null) throw new MathError('textString', [], 'Text needs a quoted string, e.g. Text("hello", (1, 2))');
  const screen = A[2] !== undefined && parseString(A[2]) === 'screen';
  const p = A[1] ? eng.pt(A[1]) : { x: 0, y: 0 };
  return { value: { type: 'label', text, p, screen }, tex: `${texName(selfName)} = \\text{${texEscape(text)}}` };
};

const runStroke: GraphingHandler = ({ eng, A, need, selfName }) => {
  need(1);
  const items = A.length === 1 ? asList(A[0]) ?? A : A;
  const pts = items.map((a) => eng.pt(a));
  if (pts.length < 2) throw new MathError('strokePoints', [], 'Stroke needs at least two points');
  return { value: { type: 'stroke', pts, arrow: false }, tex: `${texName(selfName)} = \\mathrm{Stroke}\\left(${pts.length}\\right)` };
};

const runArrow: GraphingHandler = ({ eng, A, need }) => {
  need(2);
  return { value: { type: 'stroke', pts: [eng.pt(A[0]), eng.pt(A[1])], arrow: true } };
};

export const ANNOTATE_COMMANDS = [
  graphing('Text', runText),
  graphing('Stroke', runStroke),
  graphing('Arrow', runArrow),
];
