/**
 * Texts drawn in the 3D view (axis tick numbers and object labels), in the digit style of Settings > General, exactly
 * as the 2D graph draws them (src/graph2d/renderer.ts): ٠-٩ with the decimal separator ٫ and the minus sign − kept in
 * front. Kept free of three.js so it can be tested on its own.
 */
import { localizeNumerals, type Numerals } from '../i18n/numerals';
import { fmtTick } from '../graph2d/viewport';

/** The text of an axis tick at v, for ticks every `step` units ("−2", "0.5", "−٢", "٠٫٥"). */
export const tickText3d = (v: number, step: number, numerals: Numerals) => localizeNumerals(fmtTick(v, step), numerals);

/** An object label (a name, a value, "A = (1.5, −2)") in the digit style; names like A1 keep their digits. */
export const labelText3d = (text: string, numerals: Numerals) => localizeNumerals(text, numerals);

/** The font of 3D labels; with Arabic-Indic digits the Arabic UI font supplies the glyphs the first font lacks. */
export const labelFont3d = (numerals: Numerals) =>
  `italic 64px 'STIX Two Text', ${numerals === 'arabic' ? "'IBM Plex Sans Arabic', " : ''}serif`;
