import { BS, ENTER, LEFT, RIGHT, fn, k, layout, space, type Block, type Key } from '../../components/MathKeyboard';

/** The scientific calculator's keyboard tabs (ABC is the shared phone-style letter layout). */
export const SCI_TABS = ['123', 'fx', 'abc'] as const;

/** A key that inserts `ins` and puts the caret `back` characters before its end. */
const ins = (label: string, text: string, back = 0, cls = ''): Key => ({ label, ins: text, back, cls });

// built on use: this module and MathKeyboard import each other, so nothing here may run at load time
const numpad = (): Key[] => [
  k('7'), k('8'), k('9'), k('×', '*', 'op'), k('÷', '/', 'op'),
  k('4'), k('5'), k('6'), k('+', '+', 'op'), k('−', '-', 'op'),
  k('1'), k('2'), k('3'), k('=', '=', 'op'), BS,
  k('0'), k('.'), LEFT, RIGHT, ENTER,
];

export function sciLayout(tab: string, upper: boolean): Block[] {
  switch (tab) {
    case 'fx': return [{
      cols: 5,
      cells: [
        fn('asin', 'sin⁻¹'), fn('acos', 'cos⁻¹'), fn('atan', 'tan⁻¹'), ins('n!', '!', 0, 'it'), fn('abs', '|x|'),
        fn('sinh'), fn('cosh'), fn('tanh'), ins('nCr', 'nCr(,)', 2, 'fn'), ins('nPr', 'nPr(,)', 2, 'fn'),
        fn('asinh', 'sinh⁻¹'), fn('acosh', 'cosh⁻¹'), fn('atanh', 'tanh⁻¹'), ins('rand', 'random()', 0, 'fn'), ins('mod', ' mod ', 0, 'fn'),
        ins('{ }', '{}', 1), k(','), ins('Mean', 'Mean()', 1, 'fn'), ins('Stats1', 'Stats1({})', 2, 'fn'), ins('Stats2', 'Stats2({},{})', 5, 'fn'),
        ins('randInt', 'randInt(,)', 2, 'fn'), fn('floor', '⌊x⌋'), BS, space(), ENTER,
      ],
    }];
    case 'abc': return layout('abc', false, upper);
    default: return [{
      cols: 5,
      cells: [
        ins('x²', '^2', 0, 'it'), ins('xⁿ', '^', 0, 'it'), ins('x⁻¹', '^(-1)', 0, 'it'), fn('sqrt', '√'), ins('ⁿ√', 'nthRoot(,)', 2),
        fn('sin'), fn('cos'), fn('tan'), k('π'), k('e', 'e', 'it'),
        fn('ln'), fn('log10', 'log₁₀'), ins('a⁄b', '()/()', 4), k('('), k(')'),
        ins('ans', 'ans', 0, 'fn'), k(','), k('°'), ins('10ˣ', '10^'), fn('exp', 'eˣ'),
      ],
    }, { cols: 5, cells: numpad() }, { cols: 1, full: true, cells: [space()] }];
  }
}
