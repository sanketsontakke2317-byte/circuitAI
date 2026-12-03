export type StandardSeries = 'E6' | 'E12' | 'E24' | 'E96';
export type SnapDirection = 'nearest' | 'up' | 'down';

const E6_MANTISSAS = [1.0, 1.5, 2.2, 3.3, 4.7, 6.8];

const E12_MANTISSAS = [1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];

const E24_MANTISSAS = [
  1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0,
  3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1,
];

const E96_MANTISSAS = [
  1.00, 1.02, 1.05, 1.07, 1.10, 1.13, 1.15, 1.18, 1.21, 1.24, 1.27, 1.30,
  1.33, 1.37, 1.40, 1.43, 1.47, 1.50, 1.54, 1.58, 1.62, 1.65, 1.69, 1.74,
  1.78, 1.82, 1.87, 1.91, 1.96, 2.00, 2.05, 2.10, 2.15, 2.21, 2.26, 2.32,
  2.37, 2.43, 2.49, 2.55, 2.61, 2.67, 2.74, 2.80, 2.87, 2.94, 3.01, 3.09,
  3.16, 3.24, 3.32, 3.40, 3.48, 3.57, 3.65, 3.74, 3.83, 3.92, 4.02, 4.12,
  4.22, 4.32, 4.42, 4.53, 4.64, 4.75, 4.87, 4.99, 5.11, 5.23, 5.36, 5.49,
  5.62, 5.76, 5.90, 6.04, 6.19, 6.34, 6.49, 6.65, 6.81, 6.98, 7.15, 7.32,
  7.50, 7.68, 7.87, 8.06, 8.25, 8.45, 8.66, 8.87, 9.09, 9.31, 9.53, 9.76,
];

const SERIES_MAP: Record<StandardSeries, number[]> = {
  E6: E6_MANTISSAS,
  E12: E12_MANTISSAS,
  E24: E24_MANTISSAS,
  E96: E96_MANTISSAS,
};

export interface SnappedValue {
  rawValue: number;
  standardValue: number;
  errorPercent: number;
  series: StandardSeries;
  direction: SnapDirection;
  formatted: string;
}

export function formatValueWithUnit(value: number, baseUnit: 'ohm' | 'F' | 'H'): { value: string; unit: string } {
  if (baseUnit === 'ohm') {
    if (value >= 1e6) return { value: String(Number((value / 1e6).toPrecision(4))), unit: 'Mohm' };
    if (value >= 1e3) return { value: String(Number((value / 1e3).toPrecision(4))), unit: 'kohm' };
    return { value: String(Number(value.toPrecision(4))), unit: 'ohm' };
  }
  if (baseUnit === 'F') {
    if (value >= 1e-3) return { value: String(Number((value * 1e3).toPrecision(4))), unit: 'mF' };
    if (value >= 1e-6) return { value: String(Number((value * 1e6).toPrecision(4))), unit: 'uF' };
    if (value >= 1e-9) return { value: String(Number((value * 1e9).toPrecision(4))), unit: 'nF' };
    return { value: String(Number((value * 1e12).toPrecision(4))), unit: 'pF' };
  }
  if (value >= 1) return { value: String(Number(value.toPrecision(4))), unit: 'H' };
  if (value >= 1e-3) return { value: String(Number((value * 1e3).toPrecision(4))), unit: 'mH' };
  if (value >= 1e-6) return { value: String(Number((value * 1e6).toPrecision(4))), unit: 'uH' };
  return { value: String(Number((value * 1e9).toPrecision(4))), unit: 'nH' };
}

export function snapToStandardValue(
  rawValue: number,
  series: StandardSeries = 'E24',
  direction: SnapDirection = 'nearest',
  baseUnit: 'ohm' | 'F' | 'H' = 'ohm'
): SnappedValue {
  if (!Number.isFinite(rawValue) || rawValue <= 0) {
    throw new Error(`Standard value snapping requires a positive finite value (received ${rawValue}).`);
  }

  const mantissas = SERIES_MAP[series];
  const baseExp = Math.floor(Math.log10(rawValue));
  const candidates: number[] = [];

  for (let exp = baseExp - 1; exp <= baseExp + 1; exp++) {
    const scale = 10 ** exp;
    for (const m of mantissas) {
      candidates.push(Number((m * scale).toPrecision(6)));
    }
  }
  candidates.sort((a, b) => a - b);

  let chosen = candidates[0];
  if (direction === 'up') {
    chosen = candidates.find((c) => c >= rawValue * (1 - 1e-9)) ?? candidates[candidates.length - 1];
  } else if (direction === 'down') {
    const below = candidates.filter((c) => c <= rawValue * (1 + 1e-9));
    chosen = below[below.length - 1] ?? candidates[0];
  } else {
    let bestDiff = Infinity;
    for (const c of candidates) {
      const diff = Math.abs(c - rawValue);
      if (diff < bestDiff) {
        bestDiff = diff;
        chosen = c;
      }
    }
  }

  const errorPercent = Number((((chosen - rawValue) / rawValue) * 100).toFixed(2));
  const fmt = formatValueWithUnit(chosen, baseUnit);

  return {
    rawValue,
    standardValue: chosen,
    errorPercent,
    series,
    direction,
    formatted: `${fmt.value} ${fmt.unit}`,
  };
}
