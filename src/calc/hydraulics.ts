/**
 * Sizing of a single-rod hydraulic cylinder circuit: cylinder, pump, motor,
 * pressure line and rod buckling.
 *
 * Units: mm, kN, bar, L/min, s, mm²/s. Formulas are noted where they are used.
 */

/** Standard bore diameters in mm (ISO 3320 / ISO 6020 series). */
export const BORES = [25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250] as const;

/** The two standard rod diameters offered for each bore, in mm (ISO 3320). */
export const RODS: Record<number, [number, number]> = {
  25: [12, 18],
  32: [14, 22],
  40: [18, 28],
  50: [22, 36],
  63: [28, 45],
  80: [36, 56],
  100: [45, 70],
  125: [56, 90],
  160: [70, 110],
  200: [90, 140],
  250: [110, 180],
};

/** Common fixed-displacement pump sizes in cm³/rev. */
export const PUMPS = [1, 1.6, 2.5, 4, 6, 8, 10, 12, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125] as const;

/** IEC motor ratings in kW. */
export const MOTORS = [0.37, 0.55, 0.75, 1.1, 1.5, 2.2, 3, 4, 5.5, 7.5, 11, 15, 18.5, 22, 30, 37, 45, 55] as const;

/** Inner diameters of common hydraulic tube in mm. */
export const TUBES = [4, 6, 8, 10, 12, 14, 16, 20, 25, 32, 40, 50] as const;

/** Effective-length factor K for the Euler formula, by how the cylinder is mounted. */
export const MOUNTS = {
  pinned: { label: "Clevis at both ends (pinned–pinned)", k: 1 },
  fixedFree: { label: "Fixed at one end, rod end free", k: 2 },
  fixedPinned: { label: "Fixed at one end, pinned at the other", k: 0.7 },
  fixedFixed: { label: "Rigid at both ends", k: 0.5 },
} as const;
export type MountId = keyof typeof MOUNTS;

export const OIL_DENSITY = 870; // kg/m³
export const STEEL_E = 210_000; // N/mm²

export interface Inputs {
  /** Load the cylinder pushes, kN. */
  pushLoad: number;
  /** Load the cylinder pulls on the way back, kN. */
  pullLoad: number;
  stroke: number;
  extendTime: number;
  retractTime: number;
  /** Relief valve setting, bar. */
  pressure: number;
  mount: MountId;
  /** Oil kinematic viscosity at working temperature, mm²/s. */
  viscosity: number;
  /** Electric motor speed, rpm. */
  speed: number;
  /** Pressure line length, m. */
  lineLength: number;
  /** Sum of loss coefficients of bends, valves and fittings in the line. */
  fittingsK: number;
  /** Design velocity in the pressure line, m/s. */
  lineVelocity: number;
  /** Required safety factor against rod buckling. */
  bucklingFactor: number;
  /** Cylinder mechanical efficiency (seal friction). */
  etaCylinder: number;
  /** Pump volumetric efficiency. */
  etaVolumetric: number;
  /** Pump + motor overall efficiency. */
  etaOverall: number;
}

export const DEFAULTS: Inputs = {
  pushLoad: 40,
  pullLoad: 5,
  stroke: 400,
  extendTime: 4,
  retractTime: 3,
  pressure: 160,
  mount: "pinned",
  viscosity: 46,
  speed: 1450,
  lineLength: 5,
  fittingsK: 5,
  lineVelocity: 5,
  bucklingFactor: 3.5,
  etaCylinder: 0.95,
  etaVolumetric: 0.95,
  etaOverall: 0.85,
};

export const area = (d: number) => (Math.PI / 4) * d * d;

/** Force in kN from pressure in bar acting on area in mm²: 1 bar = 0.1 N/mm². */
export const force = (pressureBar: number, areaMm2: number, eta = 1) => (0.1 * pressureBar * areaMm2 * eta) / 1000;

/** Flow in L/min for an area in mm² moving at v mm/s: 1 mm³/s = 6·10⁻⁵ L/min. */
export const flow = (areaMm2: number, velocity: number) => areaMm2 * velocity * 6e-5;

/** Hydraulic power in kW from pressure in bar and flow in L/min. */
export const hydraulicPower = (pressureBar: number, q: number) => (pressureBar * q) / 600;

/** Euler critical load in kN for a solid steel rod. */
export function eulerLoad(rodDiameter: number, freeLength: number, k: number): number {
  const inertia = (Math.PI * rodDiameter ** 4) / 64;
  const leff = k * freeLength;
  return (Math.PI ** 2 * STEEL_E * inertia) / (leff * leff) / 1000;
}

/** Darcy friction factor: laminar 64/Re, smooth-pipe Blasius above Re = 2300. */
export function frictionFactor(re: number): number {
  if (re < 2300) return 64 / re;
  return 0.3164 * re ** -0.25;
}

export interface LineResult {
  diameter: number;
  velocity: number;
  reynolds: number;
  regime: "laminar" | "turbulent";
  /** Pressure drop in bar over the length and fittings. */
  drop: number;
}

export function lineLosses(q: number, diameter: number, length: number, fittingsK: number, viscosity: number): LineResult {
  const qs = q / 60_000; // m³/s
  const d = diameter / 1000;
  const v = qs / ((Math.PI / 4) * d * d);
  const re = (v * d) / (viscosity * 1e-6);
  const lambda = frictionFactor(re);
  const dynamic = (OIL_DENSITY * v * v) / 2;
  const drop = (lambda * (length / d) + fittingsK) * dynamic;
  return { diameter, velocity: v, reynolds: re, regime: re < 2300 ? "laminar" : "turbulent", drop: drop / 1e5 };
}

export function nextUp<T extends number>(list: readonly T[], value: number): T | null {
  return list.find((x) => x >= value) ?? null;
}

export interface Result {
  /** Cylinder */
  bore: number | null;
  rod: number;
  rodOptions: { diameter: number; safety: number; ok: boolean }[];
  boreArea: number;
  annulusArea: number;
  pushCapacity: number; // kN at the relief setting
  pullCapacity: number;
  /** Pressure actually needed for each stroke, bar. */
  pushPressure: number;
  pullPressure: number;
  pullOk: boolean;
  /** Speeds in mm/s and flows in L/min */
  extendSpeed: number;
  retractSpeed: number;
  extendFlow: number;
  retractFlow: number;
  peakFlow: number;
  /** Pump */
  pumpRequired: number; // cm³/rev
  pump: number | null;
  pumpFlow: number; // L/min with the chosen pump
  extendTimeActual: number;
  retractTimeActual: number;
  hydraulicKw: number;
  motorRequiredKw: number;
  motor: number | null;
  reservoir: number; // L, 3 × pump flow
  /** Pressure line */
  line: LineResult | null;
  lineOk: boolean;
  /** Rod buckling at the chosen rod */
  freeLength: number;
  criticalLoad: number;
  safety: number;
  bucklingOk: boolean;
  warnings: string[];
}

export class InputError extends Error {}

export function validate(i: Inputs): void {
  const positive: [keyof Inputs, string][] = [
    ["pushLoad", "Push load"],
    ["stroke", "Stroke"],
    ["extendTime", "Extend time"],
    ["retractTime", "Retract time"],
    ["pressure", "Pressure"],
    ["viscosity", "Viscosity"],
    ["speed", "Motor speed"],
    ["lineLength", "Line length"],
    ["lineVelocity", "Line velocity"],
    ["bucklingFactor", "Buckling safety factor"],
  ];
  for (const [k, label] of positive) {
    const v = i[k] as number;
    if (!(v > 0) || !Number.isFinite(v)) throw new InputError(`${label} must be greater than 0.`);
  }
  if (!(i.pullLoad >= 0)) throw new InputError("Pull load cannot be negative.");
  if (!(i.fittingsK >= 0)) throw new InputError("Fittings loss coefficient cannot be negative.");
  for (const [k, label] of [
    ["etaCylinder", "Cylinder efficiency"],
    ["etaVolumetric", "Volumetric efficiency"],
    ["etaOverall", "Overall efficiency"],
  ] as const) {
    if (!(i[k] > 0 && i[k] <= 1)) throw new InputError(`${label} must be between 0 and 1.`);
  }
}

export function size(i: Inputs): Result {
  validate(i);
  const warnings: string[] = [];
  const k = MOUNTS[i.mount].k;

  // 1. Bore: smallest standard bore that pushes the load at the relief setting.
  const neededArea = (i.pushLoad * 1000) / (0.1 * i.pressure * i.etaCylinder);
  const boreCalc = Math.sqrt((4 * neededArea) / Math.PI);
  const bore = nextUp(BORES, boreCalc);
  const boreUsed = bore ?? BORES[BORES.length - 1];
  if (!bore) warnings.push(`The load needs a bore of about ${boreCalc.toFixed(0)} mm, larger than the standard sizes here. Raise the pressure or use several cylinders.`);

  // 2. Rod: smallest standard rod that passes the buckling check.
  const freeLength = i.stroke + boreUsed; // stroke plus the rod end and piston, conservative
  const rodOptions = RODS[boreUsed].map((d) => {
    const pcr = eulerLoad(d, freeLength, k);
    const safety = pcr / i.pushLoad;
    return { diameter: d, safety, ok: safety >= i.bucklingFactor };
  });
  const passing = rodOptions.find((r) => r.ok);
  const rodChoice = passing ?? rodOptions[rodOptions.length - 1];
  const rod = rodChoice.diameter;
  const bucklingOk = !!passing;
  if (!bucklingOk) {
    warnings.push(
      `Even the larger standard rod (${rod} mm) buckles below the required safety factor at this stroke. Shorten the stroke, mount the cylinder more rigidly or use a larger bore.`,
    );
  }

  const aB = area(boreUsed);
  const aA = aB - area(rod);
  const pushCapacity = force(i.pressure, aB, i.etaCylinder);
  const pullCapacity = force(i.pressure, aA, i.etaCylinder);
  const pushPressure = (i.pushLoad * 1000) / (0.1 * aB * i.etaCylinder);
  const pullPressure = (i.pullLoad * 1000) / (0.1 * aA * i.etaCylinder);
  const pullOk = pullCapacity >= i.pullLoad;
  if (!pullOk) warnings.push(`On the return stroke the rod side can only pull ${pullCapacity.toFixed(1)} kN at ${i.pressure} bar, less than the ${i.pullLoad} kN load.`);

  // 3. Flows. Peak flow decides the pump.
  const extendSpeed = i.stroke / i.extendTime;
  const retractSpeed = i.stroke / i.retractTime;
  const extendFlow = flow(aB, extendSpeed);
  const retractFlow = flow(aA, retractSpeed);
  const peakFlow = Math.max(extendFlow, retractFlow);

  // 4. Pump: displacement V [cm³/rev] = Q [L/min] · 1000 / (n · ηv).
  const pumpRequired = (peakFlow * 1000) / (i.speed * i.etaVolumetric);
  const pump = nextUp(PUMPS, pumpRequired);
  if (!pump) warnings.push("The flow is above the pump sizes listed here; use a larger pump or split the flow.");
  const pumpFlow = ((pump ?? PUMPS[PUMPS.length - 1]) * i.speed * i.etaVolumetric) / 1000;
  const extendTimeActual = (aB * i.stroke * 6e-5) / pumpFlow;
  const retractTimeActual = (aA * i.stroke * 6e-5) / pumpFlow;

  // 5. Motor, from hydraulic power at the relief setting.
  const hydraulicKw = hydraulicPower(i.pressure, pumpFlow);
  const motorRequiredKw = hydraulicKw / i.etaOverall;
  const motor = nextUp(MOTORS, motorRequiredKw);
  if (!motor) warnings.push("The drive power is above the motor sizes listed here.");

  // 6. Pressure line: smallest standard tube whose velocity is at or below the design value.
  const idCalc = Math.sqrt((4 * (peakFlow / 60_000)) / (Math.PI * i.lineVelocity)) * 1000;
  const tube = nextUp(TUBES, idCalc);
  let line: LineResult | null = null;
  let lineOk = true;
  if (tube) {
    line = lineLosses(peakFlow, tube, i.lineLength, i.fittingsK, i.viscosity);
    lineOk = line.drop <= 0.05 * i.pressure;
    if (!lineOk) warnings.push(`The pressure line loses ${line.drop.toFixed(1)} bar, more than 5% of the working pressure. Use a shorter or wider line.`);
  } else {
    lineOk = false;
    warnings.push("The flow needs a tube larger than the sizes listed here.");
  }

  const criticalLoad = eulerLoad(rod, freeLength, k);

  return {
    bore,
    rod,
    rodOptions,
    boreArea: aB,
    annulusArea: aA,
    pushCapacity,
    pullCapacity,
    pushPressure,
    pullPressure,
    pullOk,
    extendSpeed,
    retractSpeed,
    extendFlow,
    retractFlow,
    peakFlow,
    pumpRequired,
    pump,
    pumpFlow,
    extendTimeActual,
    retractTimeActual,
    hydraulicKw,
    motorRequiredKw,
    motor,
    reservoir: 3 * pumpFlow,
    line,
    lineOk,
    freeLength,
    criticalLoad,
    safety: criticalLoad / i.pushLoad,
    bucklingOk,
    warnings,
  };
}
