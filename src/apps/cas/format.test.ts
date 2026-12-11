import { describe, expect, it } from 'vitest';
import { hasRoot, pretty } from './format';

const t = (s: string) => pretty(s).text;

describe('CAS pretty printing', () => {
  it('orders terms by descending degree', () => {
    expect(t('1+3*x+3*x^2+x^3')).toBe('x³ + 3x² + 3x + 1');
    expect(t('-1+x')).toBe('x − 1');
    expect(t('a^2+2*a*b+b^2')).toBe('a² + 2ab + b²');
  });

  it('puts the coefficient first and e^x last in a product', () => {
    expect(t('e^x*(-1+x)')).toBe('(x − 1)e^x');
    expect(t('(1+x)*(-1+x)*(1+x^2)')).toBe('(x − 1)(x + 1)(x² + 1)');
    expect(t('2*(-2+x)*(2+x)')).toBe('2(x − 2)(x + 2)');
  });

  it('writes negative powers and rational coefficients as fractions', () => {
    expect(t('(1/2)*x^2')).toBe('x²/2');
    expect(t('(-1/4)*cos(2*x)')).toBe('−cos(2x)/4');
    expect(t('x^-1*(1+x+x^2)')).toBe('(x² + x + 1)/x');
    expect(pretty('(1/2)*x^2').tex).toBe('\\frac{{x}^{2}}{2}');
  });

  it('uses √, ln, π and |x|', () => {
    expect(t('2^(1/2)')).toBe('√2');
    expect(t('5*3^(1/2)')).toBe('5√3');
    expect(t('sqrt(b^2-4*a*c)')).toBe('√(b² − 4ac)');
    expect(t('log(x)')).toBe('ln(x)');
    expect(t('(1/6)*pi')).toBe('π/6');
    expect(t('abs(x)')).toBe('|x|');
    expect(t('(2/3)*x^(3/2)')).toBe('2x^(3/2)/3');
  });

  it('keeps big integers exact', () => {
    expect(t('30414093201713378043612608166064768844377641568960512000000000000')).toBe('30414093201713378043612608166064768844377641568960512000000000000');
  });

  it('detects roots', () => {
    expect(hasRoot('(1/2)*a^-1*sqrt(b^2-4*a*c)')).toBe(true);
    expect(hasRoot('x+1')).toBe(false);
  });
});
