import { snapToStandardValue, formatValueWithUnit, type StandardSeries } from './standardValues';

export function ohmsLaw(params: { voltage?: number; currentA?: number; resistance?: number }) {
  const { voltage, currentA, resistance } = params;
  const provided = [voltage, currentA, resistance].filter((v) => v !== undefined).length;
  if (provided !== 2) {
    throw new Error('ohmsLaw requires exactly two of: voltage, currentA, resistance.');
  }

  if (voltage !== undefined && resistance !== undefined) {
    if (resistance <= 0) throw new Error('Resistance must be positive.');
    const i = voltage / resistance;
    return { voltage, currentA: i, resistance, powerW: voltage * i };
  }
  if (voltage !== undefined && currentA !== undefined) {
    if (currentA === 0) throw new Error('Current cannot be zero when solving resistance.');
    const r = Math.abs(voltage / currentA);
    return { voltage, currentA, resistance: r, powerW: Math.abs(voltage * currentA) };
  }
  const r = resistance!;
  const i = currentA!;
  if (r <= 0) throw new Error('Resistance must be positive.');
  const v = i * r;
  return { voltage: v, currentA: i, resistance: r, powerW: i * i * r };
}

export function powerRating(params: { voltage?: number; currentA?: number; resistance?: number; safetyFactor?: number }) {
  const solved = ohmsLaw({
    voltage: params.voltage,
    currentA: params.currentA,
    resistance: params.resistance,
  });
  const safetyFactor = params.safetyFactor ?? 2.0;
  const requiredRatingW = solved.powerW * safetyFactor;
  const standardRatingsW = [0.125, 0.25, 0.5, 1, 2, 5, 10];
  const recommendedWattageW =
    standardRatingsW.find((w) => w >= requiredRatingW) ?? standardRatingsW[standardRatingsW.length - 1];

  return {
    ...solved,
    requiredRatingW,
    recommendedWattageW,
  };
}

export function ledSeriesResistor(params: {
  supplyV: number;
  forwardV?: number;
  targetCurrentA?: number;
  series?: StandardSeries;
}) {
  const supplyV = params.supplyV;
  const forwardV = params.forwardV ?? 2.0;
  const targetCurrentA = params.targetCurrentA ?? 0.02;
  const series = params.series ?? 'E24';

  if (supplyV <= forwardV) {
    throw new Error(`Supply voltage (${supplyV}V) must exceed LED forward voltage (${forwardV}V).`);
  }
  if (targetCurrentA <= 0) {
    throw new Error('Target LED current must be positive.');
  }

  const rawR = (supplyV - forwardV) / targetCurrentA;
  // Always snap UP to keep LED current <= targetCurrentA safely
  const snapped = snapToStandardValue(rawR, series, 'up', 'ohm');
  const actualCurrentA = (supplyV - forwardV) / snapped.standardValue;
  const pwr = powerRating({ currentA: actualCurrentA, resistance: snapped.standardValue });
  const fmt = formatValueWithUnit(snapped.standardValue, 'ohm');

  return {
    rawResistance: rawR,
    resistance: snapped.standardValue,
    value: fmt.value,
    unit: fmt.unit,
    errorPercent: snapped.errorPercent,
    actualCurrentMa: Number((actualCurrentA * 1000).toFixed(2)),
    powerW: pwr.powerW,
    recommendedWattageW: pwr.recommendedWattageW,
    formula: `R = (Vs - Vf) / I = (${supplyV}V - ${forwardV}V) / ${(targetCurrentA * 1000).toFixed(1)}mA = ${rawR.toFixed(1)}Ω -> ${snapped.formatted} (${snapped.series}, ${snapped.errorPercent >= 0 ? '+' : ''}${snapped.errorPercent}%)`,
  };
}

export function voltageDivider(params: {
  vin: number;
  voutTarget?: number;
  r1?: number;
  r2?: number;
  series?: StandardSeries;
}) {
  const { vin, voutTarget, series = 'E24' } = params;
  if (vin <= 0) throw new Error('Input voltage must be positive.');

  if (params.r1 !== undefined && params.r2 !== undefined) {
    const vout = (vin * params.r2) / (params.r1 + params.r2);
    const currentA = vin / (params.r1 + params.r2);
    return {
      r1: params.r1,
      r2: params.r2,
      vout,
      currentMa: currentA * 1000,
      errorPercent: voutTarget ? Number((((vout - voutTarget) / voutTarget) * 100).toFixed(2)) : 0,
      formula: `Vout = Vin * R2 / (R1 + R2) = ${vin} * ${params.r2} / (${params.r1} + ${params.r2}) = ${vout.toFixed(3)}V`,
    };
  }

  if (voutTarget === undefined || voutTarget <= 0 || voutTarget >= vin) {
    throw new Error('voutTarget must satisfy 0 < voutTarget < vin.');
  }

  if (params.r2 !== undefined) {
    const r2Base = snapToStandardValue(params.r2, series, 'nearest', 'ohm').standardValue;
    const r1Raw = r2Base * (vin / voutTarget - 1);
    const r1Snapped = snapToStandardValue(r1Raw, series, 'nearest', 'ohm');
    const actualVout = (vin * r2Base) / (r1Snapped.standardValue + r2Base);
    const errorPercent = Number((((actualVout - voutTarget) / voutTarget) * 100).toFixed(2));

    return {
      r1: r1Snapped.standardValue,
      r2: r2Base,
      r1Formatted: formatValueWithUnit(r1Snapped.standardValue, 'ohm'),
      r2Formatted: formatValueWithUnit(r2Base, 'ohm'),
      vout: actualVout,
      currentMa: (vin / (r1Snapped.standardValue + r2Base)) * 1000,
      errorPercent,
      formula: `R1 = R2 * (Vin/Vout - 1) = ${r2Base}Ω * (${vin}/${voutTarget} - 1) = ${r1Raw.toFixed(1)}Ω -> ${r1Snapped.formatted} (Vout = ${actualVout.toFixed(3)}V, ${errorPercent >= 0 ? '+' : ''}${errorPercent}%)`,
    };
  }

  // Search standard E-series R2 values in 1k..10k decade to find the lowest-error standard pair
  const baseSteps = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1, 10.0];
  let bestPair = { r1: 10000, r2: 10000, vout: vin * 0.5, err: Infinity };
  for (const m of baseSteps) {
    const r2Cand = snapToStandardValue(m * 1000, series, 'nearest', 'ohm').standardValue;
    const r1Raw = r2Cand * (vin / voutTarget - 1);
    const r1Cand = snapToStandardValue(r1Raw, series, 'nearest', 'ohm').standardValue;
    const vCand = (vin * r2Cand) / (r1Cand + r2Cand);
    const err = Math.abs(vCand - voutTarget);
    if (err < bestPair.err) {
      bestPair = { r1: r1Cand, r2: r2Cand, vout: vCand, err };
    }
  }

  const errorPercent = Number((((bestPair.vout - voutTarget) / voutTarget) * 100).toFixed(2));
  const r1Fmt = formatValueWithUnit(bestPair.r1, 'ohm');
  const r2Fmt = formatValueWithUnit(bestPair.r2, 'ohm');

  return {
    r1: bestPair.r1,
    r2: bestPair.r2,
    r1Formatted: r1Fmt,
    r2Formatted: r2Fmt,
    vout: bestPair.vout,
    currentMa: (vin / (bestPair.r1 + bestPair.r2)) * 1000,
    errorPercent,
    formula: `Vout = Vin * R2 / (R1 + R2) -> R1 = ${r1Fmt.value}${r1Fmt.unit}, R2 = ${r2Fmt.value}${r2Fmt.unit} (Vout = ${bestPair.vout.toFixed(3)}V, ${errorPercent >= 0 ? '+' : ''}${errorPercent}%)`,
  };
}

export function rcCutoff(params: {
  r?: number;
  c?: number;
  targetCutoffHz?: number;
  rSeries?: StandardSeries;
  cSeries?: StandardSeries;
}) {
  const rSeries = params.rSeries ?? 'E24';
  const cSeries = params.cSeries ?? 'E12';

  if (params.r !== undefined && params.c !== undefined) {
    const fc = 1 / (2 * Math.PI * params.r * params.c);
    return {
      r: params.r,
      c: params.c,
      cutoffHz: fc,
      tauSeconds: params.r * params.c,
      formula: `fc = 1 / (2π·R·C) = ${fc.toFixed(2)} Hz`,
    };
  }

  if (!params.targetCutoffHz || params.targetCutoffHz <= 0) {
    throw new Error('Provide either (r, c) or a positive targetCutoffHz.');
  }

  let chosenC = params.c;
  if (chosenC === undefined) {
    // Pick a practical film/ceramic capacitance yielding R around 1kΩ - 20kΩ
    const idealC = 1 / (2 * Math.PI * 5000 * params.targetCutoffHz);
    chosenC = snapToStandardValue(idealC, cSeries, 'nearest', 'F').standardValue;
  } else {
    chosenC = snapToStandardValue(chosenC, cSeries, 'nearest', 'F').standardValue;
  }

  const rRaw = 1 / (2 * Math.PI * chosenC * params.targetCutoffHz);
  const rSnapped = snapToStandardValue(rRaw, rSeries, 'nearest', 'ohm');
  const actualFc = 1 / (2 * Math.PI * rSnapped.standardValue * chosenC);
  const errorPercent = Number((((actualFc - params.targetCutoffHz) / params.targetCutoffHz) * 100).toFixed(2));

  return {
    r: rSnapped.standardValue,
    c: chosenC,
    rFormatted: formatValueWithUnit(rSnapped.standardValue, 'ohm'),
    cFormatted: formatValueWithUnit(chosenC, 'F'),
    cutoffHz: actualFc,
    tauSeconds: rSnapped.standardValue * chosenC,
    errorPercent,
    formula: `R = 1 / (2π·fc·C) -> R = ${rSnapped.formatted}, C = ${formatValueWithUnit(chosenC, 'F').value}${formatValueWithUnit(chosenC, 'F').unit} (fc = ${actualFc.toFixed(1)} Hz, ${errorPercent >= 0 ? '+' : ''}${errorPercent}%)`,
  };
}

export function rlCutoff(params: {
  r?: number;
  l?: number;
  targetCutoffHz?: number;
  rSeries?: StandardSeries;
  lSeries?: StandardSeries;
}) {
  const rSeries = params.rSeries ?? 'E24';
  const lSeries = params.lSeries ?? 'E12';

  if (params.r !== undefined && params.l !== undefined) {
    const fc = params.r / (2 * Math.PI * params.l);
    return { r: params.r, l: params.l, cutoffHz: fc, tauSeconds: params.l / params.r };
  }

  if (!params.targetCutoffHz || params.targetCutoffHz <= 0) {
    throw new Error('Provide either (r, l) or a positive targetCutoffHz.');
  }

  const chosenL = snapToStandardValue(params.l ?? 0.01, lSeries, 'nearest', 'H').standardValue;
  const rRaw = 2 * Math.PI * params.targetCutoffHz * chosenL;
  const rSnapped = snapToStandardValue(rRaw, rSeries, 'nearest', 'ohm');
  const actualFc = rSnapped.standardValue / (2 * Math.PI * chosenL);

  return {
    r: rSnapped.standardValue,
    l: chosenL,
    rFormatted: formatValueWithUnit(rSnapped.standardValue, 'ohm'),
    lFormatted: formatValueWithUnit(chosenL, 'H'),
    cutoffHz: actualFc,
    tauSeconds: chosenL / rSnapped.standardValue,
    errorPercent: Number((((actualFc - params.targetCutoffHz) / params.targetCutoffHz) * 100).toFixed(2)),
  };
}

export function lcResonance(params: {
  l?: number;
  c?: number;
  targetFreqHz?: number;
  lSeries?: StandardSeries;
  cSeries?: StandardSeries;
}) {
  const lSeries = params.lSeries ?? 'E12';
  const cSeries = params.cSeries ?? 'E12';

  if (params.l !== undefined && params.c !== undefined) {
    const f0 = 1 / (2 * Math.PI * Math.sqrt(params.l * params.c));
    return { l: params.l, c: params.c, resonanceHz: f0 };
  }

  if (!params.targetFreqHz || params.targetFreqHz <= 0) {
    throw new Error('Provide either (l, c) or a positive targetFreqHz.');
  }

  const chosenL = snapToStandardValue(params.l ?? 1e-2, lSeries, 'nearest', 'H').standardValue;
  const cRaw = 1 / (4 * Math.PI * Math.PI * params.targetFreqHz * params.targetFreqHz * chosenL);
  const cSnapped = snapToStandardValue(cRaw, cSeries, 'nearest', 'F');
  const actualF0 = 1 / (2 * Math.PI * Math.sqrt(chosenL * cSnapped.standardValue));

  return {
    l: chosenL,
    c: cSnapped.standardValue,
    lFormatted: formatValueWithUnit(chosenL, 'H'),
    cFormatted: formatValueWithUnit(cSnapped.standardValue, 'F'),
    resonanceHz: actualF0,
    errorPercent: Number((((actualF0 - params.targetFreqHz) / params.targetFreqHz) * 100).toFixed(2)),
  };
}

export function opampGainResistors(params: {
  mode: 'inverting' | 'non_inverting';
  gain: number;
  rin?: number;
  series?: StandardSeries;
}) {
  const series = params.series ?? 'E24';
  const absGain = Math.abs(params.gain);
  const rin = snapToStandardValue(params.rin ?? 1000, series, 'nearest', 'ohm').standardValue;

  if (params.mode === 'non_inverting' && absGain < 1) {
    throw new Error('Non-inverting op-amp closed-loop gain magnitude must be >= 1.');
  }

  const rfRaw = params.mode === 'non_inverting' ? Math.max(10, (absGain - 1) * rin) : absGain * rin;
  const rfSnapped = snapToStandardValue(rfRaw, series, 'nearest', 'ohm');
  const actualGain =
    params.mode === 'non_inverting'
      ? 1 + rfSnapped.standardValue / rin
      : -(rfSnapped.standardValue / rin);
  const targetSigned = params.mode === 'inverting' ? -absGain : absGain;
  const errorPercent = Number((((actualGain - targetSigned) / targetSigned) * 100).toFixed(2));

  return {
    rin,
    rf: rfSnapped.standardValue,
    rinFormatted: formatValueWithUnit(rin, 'ohm'),
    rfFormatted: formatValueWithUnit(rfSnapped.standardValue, 'ohm'),
    actualGain,
    errorPercent,
    formula:
      params.mode === 'inverting'
        ? `Av = -Rf / Rin = -${rfSnapped.formatted} / ${formatValueWithUnit(rin, 'ohm').value}${formatValueWithUnit(rin, 'ohm').unit} = ${actualGain.toFixed(2)}`
        : `Av = 1 + Rf / R1 = 1 + ${rfSnapped.formatted} / ${formatValueWithUnit(rin, 'ohm').value}${formatValueWithUnit(rin, 'ohm').unit} = ${actualGain.toFixed(2)}`,
  };
}

export function timer555Timing(params: {
  mode: 'astable' | 'monostable';
  r1?: number;
  r2?: number;
  c?: number;
  targetFreqHz?: number;
  targetPulseWidthS?: number;
  rSeries?: StandardSeries;
  cSeries?: StandardSeries;
}) {
  const rSeries = params.rSeries ?? 'E24';
  const cSeries = params.cSeries ?? 'E12';

  if (params.mode === 'monostable') {
    if (params.r1 !== undefined && params.c !== undefined) {
      const pulseWidthS = 1.1 * params.r1 * params.c;
      return { mode: 'monostable' as const, r1: params.r1, c: params.c, pulseWidthS };
    }
    const tTarget = params.targetPulseWidthS ?? 1.0;
    const cChosen = snapToStandardValue(params.c ?? 1e-5, cSeries, 'nearest', 'F').standardValue;
    const rRaw = tTarget / (1.1 * cChosen);
    const rSnapped = snapToStandardValue(rRaw, rSeries, 'nearest', 'ohm');
    const actualT = 1.1 * rSnapped.standardValue * cChosen;
    return {
      mode: 'monostable' as const,
      r1: rSnapped.standardValue,
      c: cChosen,
      r1Formatted: formatValueWithUnit(rSnapped.standardValue, 'ohm'),
      cFormatted: formatValueWithUnit(cChosen, 'F'),
      pulseWidthS: actualT,
      errorPercent: Number((((actualT - tTarget) / tTarget) * 100).toFixed(2)),
    };
  }

  if (params.r1 !== undefined && params.r2 !== undefined && params.c !== undefined) {
    const freqHz = 1.44 / ((params.r1 + 2 * params.r2) * params.c);
    const dutyCyclePct = ((params.r1 + params.r2) / (params.r1 + 2 * params.r2)) * 100;
    return { mode: 'astable' as const, r1: params.r1, r2: params.r2, c: params.c, freqHz, dutyCyclePct };
  }

  const fTarget = params.targetFreqHz ?? 1.0;
  const cChosen = snapToStandardValue(
    params.c ?? (fTarget > 500 ? 1e-7 : 1e-5),
    cSeries,
    'nearest',
    'F'
  ).standardValue;
  const r1Chosen = snapToStandardValue(params.r1 ?? 10000, rSeries, 'nearest', 'ohm').standardValue;
  const r2Raw = Math.max(1000, (1.44 / (fTarget * cChosen) - r1Chosen) / 2);
  const r2Snapped = snapToStandardValue(r2Raw, rSeries, 'nearest', 'ohm');
  const actualFreq = 1.44 / ((r1Chosen + 2 * r2Snapped.standardValue) * cChosen);
  const dutyCyclePct = ((r1Chosen + r2Snapped.standardValue) / (r1Chosen + 2 * r2Snapped.standardValue)) * 100;

  return {
    mode: 'astable' as const,
    r1: r1Chosen,
    r2: r2Snapped.standardValue,
    c: cChosen,
    r1Formatted: formatValueWithUnit(r1Chosen, 'ohm'),
    r2Formatted: formatValueWithUnit(r2Snapped.standardValue, 'ohm'),
    cFormatted: formatValueWithUnit(cChosen, 'F'),
    freqHz: actualFreq,
    dutyCyclePct,
    errorPercent: Number((((actualFreq - fTarget) / fTarget) * 100).toFixed(2)),
  };
}

export function transistorBaseResistor(params: {
  vDrive: number;
  vbe?: number;
  loadCurrentA: number;
  beta?: number;
  overdriveFactor?: number;
  series?: StandardSeries;
}) {
  const vbe = params.vbe ?? 0.7;
  const beta = params.beta ?? 150;
  const overdriveFactor = params.overdriveFactor ?? 5; // deep saturation safety
  const series = params.series ?? 'E24';

  if (params.vDrive <= vbe) {
    throw new Error(`Base drive voltage (${params.vDrive}V) must exceed Vbe (${vbe}V).`);
  }
  const ibRequired = (params.loadCurrentA / beta) * overdriveFactor;
  const rbRaw = (params.vDrive - vbe) / ibRequired;
  // Snap DOWN to guarantee >= overdrive base current for saturation
  const rbSnapped = snapToStandardValue(rbRaw, series, 'down', 'ohm');
  const actualIbA = (params.vDrive - vbe) / rbSnapped.standardValue;

  return {
    rawRb: rbRaw,
    rb: rbSnapped.standardValue,
    rbFormatted: formatValueWithUnit(rbSnapped.standardValue, 'ohm'),
    actualIbMa: actualIbA * 1000,
    errorPercent: rbSnapped.errorPercent,
  };
}

export function zenerSeriesResistor(params: {
  vinMin: number;
  vz: number;
  iLoadA: number;
  izMinA?: number;
  series?: StandardSeries;
}) {
  const izMinA = params.izMinA ?? 0.005;
  const series = params.series ?? 'E24';

  if (params.vinMin <= params.vz) {
    throw new Error(`Minimum input voltage (${params.vinMin}V) must exceed Zener voltage (${params.vz}V).`);
  }
  const rsRaw = (params.vinMin - params.vz) / (params.iLoadA + izMinA);
  // Snap DOWN so enough current reaches Zener + load to stay in breakdown
  const rsSnapped = snapToStandardValue(rsRaw, series, 'down', 'ohm');
  const iTotalA = (params.vinMin - params.vz) / rsSnapped.standardValue;
  const izActualA = Math.max(0, iTotalA - params.iLoadA);
  const rsPower = powerRating({ currentA: iTotalA, resistance: rsSnapped.standardValue });

  return {
    rawRs: rsRaw,
    rs: rsSnapped.standardValue,
    rsFormatted: formatValueWithUnit(rsSnapped.standardValue, 'ohm'),
    izMa: izActualA * 1000,
    rsPowerW: rsPower.powerW,
    rsRecommendedWattageW: rsPower.recommendedWattageW,
    zenerPowerW: params.vz * izActualA,
    errorPercent: rsSnapped.errorPercent,
  };
}

export interface CalculationRequest {
  kind:
    | 'led_resistor'
    | 'voltage_divider'
    | 'rc_cutoff'
    | 'rl_cutoff'
    | 'lc_resonance'
    | 'opamp_gain'
    | 'timer555'
    | 'bjt_base'
    | 'zener_resistor';
  targetComponentIds?: string[];
  params: Record<string, number | string>;
}

export function executeCalculationRequest(req: CalculationRequest): Record<string, unknown> {
  const p = req.params;
  switch (req.kind) {
    case 'led_resistor':
      return ledSeriesResistor({
        supplyV: Number(p.supplyV ?? 9),
        forwardV: p.forwardV !== undefined ? Number(p.forwardV) : 2.0,
        targetCurrentA: p.targetCurrentA !== undefined ? Number(p.targetCurrentA) : 0.02,
      });
    case 'voltage_divider':
      return voltageDivider({
        vin: Number(p.vin ?? 12),
        voutTarget: p.voutTarget !== undefined ? Number(p.voutTarget) : undefined,
        r1: p.r1 !== undefined ? Number(p.r1) : undefined,
        r2: p.r2 !== undefined ? Number(p.r2) : undefined,
      });
    case 'rc_cutoff':
      return rcCutoff({
        r: p.r !== undefined ? Number(p.r) : undefined,
        c: p.c !== undefined ? Number(p.c) : undefined,
        targetCutoffHz: p.targetCutoffHz !== undefined ? Number(p.targetCutoffHz) : undefined,
      });
    case 'rl_cutoff':
      return rlCutoff({
        r: p.r !== undefined ? Number(p.r) : undefined,
        l: p.l !== undefined ? Number(p.l) : undefined,
        targetCutoffHz: p.targetCutoffHz !== undefined ? Number(p.targetCutoffHz) : undefined,
      });
    case 'lc_resonance':
      return lcResonance({
        l: p.l !== undefined ? Number(p.l) : undefined,
        c: p.c !== undefined ? Number(p.c) : undefined,
        targetFreqHz: p.targetFreqHz !== undefined ? Number(p.targetFreqHz) : undefined,
      });
    case 'opamp_gain':
      return opampGainResistors({
        mode: p.mode === 'non_inverting' ? 'non_inverting' : 'inverting',
        gain: Number(p.gain ?? 10),
        rin: p.rin !== undefined ? Number(p.rin) : undefined,
      });
    case 'timer555':
      return timer555Timing({
        mode: p.mode === 'monostable' ? 'monostable' : 'astable',
        r1: p.r1 !== undefined ? Number(p.r1) : undefined,
        r2: p.r2 !== undefined ? Number(p.r2) : undefined,
        c: p.c !== undefined ? Number(p.c) : undefined,
        targetFreqHz: p.targetFreqHz !== undefined ? Number(p.targetFreqHz) : undefined,
        targetPulseWidthS: p.targetPulseWidthS !== undefined ? Number(p.targetPulseWidthS) : undefined,
      });
    case 'bjt_base':
      return transistorBaseResistor({
        vDrive: Number(p.vDrive ?? 5),
        vbe: p.vbe !== undefined ? Number(p.vbe) : 0.7,
        loadCurrentA: Number(p.loadCurrentA ?? 0.01),
        beta: p.beta !== undefined ? Number(p.beta) : 150,
      });
    case 'zener_resistor':
      return zenerSeriesResistor({
        vinMin: Number(p.vinMin ?? 12),
        vz: Number(p.vz ?? 5.1),
        iLoadA: Number(p.iLoadA ?? 0.01),
      });
  }
}
