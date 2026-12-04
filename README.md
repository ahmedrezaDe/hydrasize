# HydraSize

Size a hydraulic cylinder, pump, motor and pressure line from the load, stroke and cycle time, with a rod buckling check.

**Live:** https://hydrasize.vercel.app

I built this because the sizing steps for a hydraulic cylinder are always the same chain of formulas, and it is easy to get one wrong by hand. It runs entirely in the browser.

## What it does

Give it the push and pull load, stroke, extend and retract time, relief valve setting, oil viscosity and pressure line details. It returns:

- the smallest standard cylinder bore (ISO sizes) that carries the push load, and the pull force and pressure on the rod side
- the smallest standard rod (ISO 3320 pairs) that passes an Euler buckling check for the chosen mounting
- flows, the pump displacement, the nearest standard pump and the cycle times it actually gives
- hydraulic power, the next standard motor size and a reservoir estimate
- the smallest standard tube for a design velocity, with Reynolds number, flow regime and pressure drop

The cylinder drawing in the header moves at the speed the chosen pump really produces, and it shows the bore and rod diameters it picked.

## The maths

- Force `F = 0.1 · p · A · η` (bar, mm², kN) and flow `Q = A · v · 6·10⁻⁵` (L/min)
- Pump displacement `V = Q · 1000 / (n · ηv)`, hydraulic power `P = p · Q / 600`
- Euler buckling `Fcr = π² E I / (K L)²` with `I = π d⁴ / 64`, steel `E = 210 000 N/mm²`, effective length factor K from the mounting, free length taken as stroke plus one bore (a conservative assumption)
- Line losses with Darcy–Weisbach: `64/Re` for laminar flow, Blasius `0.3164 Re^-0.25` above Re 2300, oil density 870 kg/m³, fittings as `K · ρv²/2`

The standard sizes and the safety factor are assumptions, so treat the output as a first-pass sizing and check it against the manufacturer's data.

## Run it

```
npm install
npm run dev
npm test
```

The calculation lives in `src/calc/hydraulics.ts` with no DOM dependency, and `src/calc/hydraulics.test.ts` has 29 tests covering the formulas, hand-checked line losses, edge cases and input validation.

Built with Vite and TypeScript, no UI or chart libraries. The cylinder is hand-drawn SVG animated with the Web Animations API.

## License

MIT
