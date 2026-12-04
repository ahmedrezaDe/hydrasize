import { describe, expect, it } from "vitest";
import {
  area,
  DEFAULTS,
  eulerLoad,
  flow,
  force,
  frictionFactor,
  hydraulicPower,
  InputError,
  lineLosses,
  nextUp,
  PUMPS,
  RODS,
  BORES,
  size,
} from "./hydraulics";

describe("basic relations", () => {
  it("computes the bore area", () => {
    expect(area(63)).toBeCloseTo(3117.245, 2);
  });
  it("converts pressure on an area to force: 160 bar on 63 mm is 49.9 kN", () => {
    expect(force(160, area(63))).toBeCloseTo(49.876, 2);
  });
  it("converts speed on an area to flow: Ø63 at 100 mm/s is 18.7 L/min", () => {
    expect(flow(area(63), 100)).toBeCloseTo(18.703, 2);
  });
  it("gives hydraulic power: 200 bar at 18.7 L/min is 6.23 kW", () => {
    expect(hydraulicPower(200, 18.703)).toBeCloseTo(6.234, 2);
  });
  it("rounds up to the next standard size", () => {
    expect(nextUp(PUMPS, 13.6)).toBe(16);
    expect(nextUp(PUMPS, 16)).toBe(16);
    expect(nextUp(PUMPS, 1000)).toBeNull();
  });
});

describe("rod buckling", () => {
  it("matches the Euler load for a 28 mm rod over 500 mm, pinned: about 250 kN", () => {
    // I = π·28⁴/64 = 30 172 mm⁴;  Fcr = π²·210 000·30 172 / 500² = 250.1 kN
    expect(eulerLoad(28, 500, 1)).toBeCloseTo(250.1, 0);
  });
  it("scales with 1/K² and the fourth power of the diameter", () => {
    expect(eulerLoad(28, 500, 2)).toBeCloseTo(eulerLoad(28, 500, 1) / 4, 6);
    expect(eulerLoad(56, 500, 1)).toBeCloseTo(eulerLoad(28, 500, 1) * 16, 6);
  });
});

describe("line losses", () => {
  it("uses 64/Re for laminar flow", () => {
    expect(frictionFactor(2000)).toBeCloseTo(0.032, 6);
  });
  it("uses Blasius above Re 2300", () => {
    expect(frictionFactor(10000)).toBeCloseTo(0.03164, 5);
  });
  it("gives the velocity in a 10 mm tube at 18.7 L/min: 3.97 m/s", () => {
    const l = lineLosses(18.703, 10, 5, 0, 46);
    expect(l.velocity).toBeCloseTo(3.969, 2);
    // Re = v·d/ν = 3.969 · 0.01 / 46·10⁻⁶ = 863: thick hydraulic oil in a small tube is laminar.
    expect(l.reynolds).toBeCloseTo(862.8, 0);
    expect(l.regime).toBe("laminar");
  });
  it("matches a hand-calculated laminar loss", () => {
    // 6 L/min in a 12 mm tube, 10 m, ν = 100 mm²/s: v = 0.884 m/s, Re = 106 (laminar),
    // Δp = 64/Re · L/d · ρv²/2 = 0.6038 · 833.3 · 339.9 Pa = 1.71 bar.
    const l = lineLosses(6, 12, 10, 0, 100);
    expect(l.regime).toBe("laminar");
    expect(l.drop).toBeCloseTo(1.71, 1);
  });
  it("adds fitting losses of K·ρv²/2", () => {
    const base = lineLosses(18.703, 10, 0.0001, 0, 46);
    const withK = lineLosses(18.703, 10, 0.0001, 5, 46);
    expect(withK.drop - base.drop).toBeCloseTo((5 * 870 * base.velocity ** 2) / 2 / 1e5, 6);
  });
});

describe("full sizing with the default case", () => {
  // 40 kN push at 160 bar, 400 mm stroke in 4 s out and 3 s back, clevis mounted.
  const r = size(DEFAULTS);

  it("picks the Ø63 bore: Ø57.9 is needed", () => {
    expect(r.bore).toBe(63);
  });
  it("passes the load with the required pressure below the relief setting", () => {
    expect(r.pushPressure).toBeCloseTo(135.0, 0);
    expect(r.pushCapacity).toBeGreaterThan(40);
  });
  it("finds the extend flow: 3117 mm² at 100 mm/s", () => {
    expect(r.extendSpeed).toBeCloseTo(100, 6);
    expect(r.extendFlow).toBeCloseTo(18.7, 1);
  });
  it("finds the retract flow from the annulus", () => {
    // 28 mm rod: annulus 2501.4 mm² at 133.3 mm/s = 20.0 L/min, the peak.
    expect(r.rod).toBe(28);
    expect(r.annulusArea).toBeCloseTo(2501.4, 0);
    expect(r.retractFlow).toBeCloseTo(20.0, 1);
    expect(r.peakFlow).toBeCloseTo(r.retractFlow, 9);
  });
  it("selects a 16 cm³/rev pump and a 7.5 kW motor", () => {
    expect(r.pumpRequired).toBeCloseTo(14.5, 1);
    expect(r.pump).toBe(16);
    expect(r.pumpFlow).toBeCloseTo(22.04, 1);
    expect(r.motor).toBe(7.5);
  });
  it("runs a bit faster than asked because the pump is rounded up", () => {
    expect(r.extendTimeActual).toBeLessThan(DEFAULTS.extendTime);
    expect(r.retractTimeActual).toBeLessThan(DEFAULTS.retractTime);
  });
  it("sizes the pressure line", () => {
    expect(r.line!.diameter).toBe(10);
    expect(r.line!.velocity).toBeGreaterThan(3);
  });
  it("passes the buckling check with the standard rod", () => {
    expect(r.bucklingOk).toBe(true);
    expect(r.safety).toBeGreaterThanOrEqual(DEFAULTS.bucklingFactor);
  });
});

describe("edge cases", () => {
  it("moves to the larger rod when the long stroke would buckle the small one", () => {
    const r = size({ ...DEFAULTS, stroke: 1100 });
    expect(r.bore).toBe(63);
    expect(r.rod).toBe(45);
    expect(r.rodOptions[0].ok).toBe(false);
    expect(r.bucklingOk).toBe(true);
  });
  it("warns when no standard rod survives", () => {
    const r = size({ ...DEFAULTS, stroke: 3000, mount: "fixedFree" });
    expect(r.bucklingOk).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/buckles/);
  });
  it("lets a smaller rod pass when the cylinder is mounted rigidly", () => {
    expect(size({ ...DEFAULTS, stroke: 1100 }).rod).toBe(45);
    expect(size({ ...DEFAULTS, stroke: 1100, mount: "fixedFixed" }).rod).toBe(28);
  });
  it("uses a longer effective length, and so a lower critical load, with a free rod end", () => {
    const light = { ...DEFAULTS, pushLoad: 10, pullLoad: 1, stroke: 100 };
    const pinned = size(light).criticalLoad;
    const free = size({ ...light, mount: "fixedFree" }).criticalLoad;
    expect(free).toBeCloseTo(pinned / 4, 6);
  });
  it("warns when the return stroke cannot pull the load", () => {
    const r = size({ ...DEFAULTS, pullLoad: 80 });
    expect(r.pullOk).toBe(false);
    expect(r.warnings.join(" ")).toMatch(/return stroke/);
  });
  it("needs a higher pressure for the same load on a small bore", () => {
    expect(size({ ...DEFAULTS, pressure: 250 }).bore!).toBeLessThanOrEqual(size({ ...DEFAULTS, pressure: 100 }).bore!);
  });
  it("reports a load beyond the largest bore", () => {
    const r = size({ ...DEFAULTS, pushLoad: 5000, pressure: 100 });
    expect(r.bore).toBeNull();
    expect(r.warnings.join(" ")).toMatch(/larger than the standard/);
  });
  it("rejects nonsense inputs", () => {
    expect(() => size({ ...DEFAULTS, stroke: 0 })).toThrow(InputError);
    expect(() => size({ ...DEFAULTS, pullLoad: -1 })).toThrow(/negative/);
    expect(() => size({ ...DEFAULTS, etaOverall: 1.2 })).toThrow(/between 0 and 1/);
    expect(() => size({ ...DEFAULTS, pressure: NaN })).toThrow(InputError);
  });
});

describe("standard tables", () => {
  it("has two rods smaller than the bore for every bore", () => {
    for (const b of BORES) {
      const [a, c] = RODS[b];
      expect(a).toBeLessThan(c);
      expect(c).toBeLessThan(b);
    }
  });
});
