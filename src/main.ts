import "./style.css";
import { DEFAULTS, MOUNTS, InputError, size, type Inputs, type MountId, type Result } from "./calc/hydraulics";

const state: Inputs = { ...DEFAULTS };

interface Field {
  key: keyof Inputs;
  label: string;
  unit: string;
  step?: string;
  hint?: string;
}

const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Load",
    fields: [
      { key: "pushLoad", label: "Push load", unit: "kN", hint: "What the cylinder must push on the way out." },
      { key: "pullLoad", label: "Pull load", unit: "kN", hint: "What it must pull on the way back." },
    ],
  },
  {
    title: "Motion",
    fields: [
      { key: "stroke", label: "Stroke", unit: "mm" },
      { key: "extendTime", label: "Extend time", unit: "s" },
      { key: "retractTime", label: "Retract time", unit: "s" },
    ],
  },
  {
    title: "System",
    fields: [
      { key: "pressure", label: "Relief valve setting", unit: "bar" },
      { key: "speed", label: "Motor speed", unit: "rpm", hint: "1450 for a 4-pole motor on 50 Hz." },
      { key: "viscosity", label: "Oil viscosity", unit: "mm²/s", hint: "ISO VG 46 is 46 at 40 °C. Warm oil is thinner." },
    ],
  },
  {
    title: "Pressure line",
    fields: [
      { key: "lineLength", label: "Length", unit: "m" },
      { key: "fittingsK", label: "Bends and fittings", unit: "ΣK", hint: "Sum of their loss coefficients: about 0.5–1 per bend or valve." },
      { key: "lineVelocity", label: "Design velocity", unit: "m/s", hint: "Up to about 5 m/s for pressure lines." },
    ],
  },
];

const ASSUMPTIONS: Field[] = [
  { key: "bucklingFactor", label: "Rod buckling safety factor", unit: "×" },
  { key: "etaCylinder", label: "Cylinder efficiency", unit: "", step: "0.01" },
  { key: "etaVolumetric", label: "Pump volumetric efficiency", unit: "", step: "0.01" },
  { key: "etaOverall", label: "Pump and motor overall efficiency", unit: "", step: "0.01" },
];

const field = (f: Field) => `
  <label class="field">
    <span class="fl">${f.label}</span>
    <span class="fi"><input type="number" inputmode="decimal" step="${f.step ?? "any"}" data-key="${f.key}" /><span class="u">${f.unit}</span></span>
    ${f.hint ? `<small>${f.hint}</small>` : ""}
  </label>`;

document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
  <header class="hero">
    <div class="wrap">
      <h1>HydraSize</h1>
      <p>Tell it the load, the stroke and how fast the cylinder must move. It picks the cylinder, pump, motor and pressure line from standard sizes, and checks that the rod will not buckle.</p>
    </div>
    <div class="wrap cut"><div id="cutaway" role="img" aria-label="Cutaway of the cylinder, moving at the speed the pump gives"></div><p id="cycle" class="cycle"></p></div>
  </header>

  <main class="wrap layout">
    <form id="form" class="inputs" novalidate>
      ${GROUPS.map(
        (g) => `<fieldset><legend>${g.title}</legend>${g.fields.map(field).join("")}${
          g.title === "System"
            ? `<label class="field"><span class="fl">Cylinder mounting</span><select id="mount">${(Object.keys(MOUNTS) as MountId[])
                .map((k) => `<option value="${k}">${MOUNTS[k].label}</option>`)
                .join("")}</select><small>Sets the effective rod length in the buckling check.</small></label>`
            : ""
        }</fieldset>`,
      ).join("")}
      <details><summary>Assumptions</summary>${ASSUMPTIONS.map(field).join("")}</details>
      <button type="button" id="reset" class="quiet">Reset to the example</button>
    </form>

    <section id="out" class="out" aria-live="polite"></section>
  </main>

  <aside id="bar" class="bar" aria-hidden="true"></aside>

  <footer class="wrap foot">
    <p>Standard bores and rods follow ISO 3320, tube sizes and motors are common catalogue values. Rod buckling uses Euler's formula for a solid steel rod with the free length taken as stroke plus one bore diameter. Line losses use 64/Re for laminar flow and the Blasius friction factor above Re 2300, with an oil density of 870 kg/m³. This is a first-pass sizing tool, not a substitute for the manufacturer's data. Built by <a href="https://github.com/ahmedrezaDe">ahmedrezaDe</a>. <a href="https://github.com/ahmedrezaDe/hydrasize">Source on GitHub</a>.</p>
  </footer>
`;

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const n = (v: number, d = 1) => v.toLocaleString("en-GB", { minimumFractionDigits: d, maximumFractionDigits: d });
const ok = (good: boolean, yes = "OK", no = "Check") => `<span class="${good ? "good" : "bad"}">${good ? yes : no}</span>`;

function sync() {
  document.querySelectorAll<HTMLInputElement>("input[data-key]").forEach((el) => {
    el.value = String(state[el.dataset.key as keyof Inputs]);
  });
  $<HTMLSelectElement>("#mount").value = state.mount;
}

/* ---------- the cutaway, moving at the speed the pump really gives ---------- */

let anims: Animation[] = [];
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function cutaway(i: Inputs, r: Result) {
  anims.forEach((a) => a.cancel());
  anims = [];
  const bore = r.bore ?? 250;
  const bh = 104; // drawn bore height
  const rh = (r.rod / bore) * bh;
  const cy = 118;
  const x0 = 120;
  const len = 460;
  const pt = 28;
  const travel = len - pt;
  const wall = 9;
  const rodLen = travel + pt + 160;
  const top = cy - bh / 2;

  $("#cutaway").innerHTML = `<svg viewBox="70 0 760 250" aria-hidden="true">
    <defs>
      <linearGradient id="chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f7f7"/><stop offset=".45" stop-color="#b9c6c7"/><stop offset=".55" stop-color="#d9e2e2"/><stop offset="1" stop-color="#8d9c9d"/></linearGradient>
      <linearGradient id="wallg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6f8a8c"/><stop offset="1" stop-color="#2c4a4d"/></linearGradient>
    </defs>
    <rect x="${x0}" y="${top}" width="${len}" height="${bh}" fill="#f5d98c"/>
    <rect id="oilL" x="${x0}" y="${top}" width="${pt + travel}" height="${bh}" fill="#f2a516" style="transform-origin:${x0}px ${cy}px"/>
    <g id="mover">
      <rect x="${x0}" y="${cy - rh / 2}" width="${rodLen}" height="${rh}" fill="url(#chrome)" stroke="#0a2a2c" stroke-width="2"/>
      <rect x="${x0}" y="${top}" width="${pt}" height="${bh}" fill="url(#chrome)" stroke="#0a2a2c" stroke-width="2.5"/>
      <line x1="${x0 + 8}" x2="${x0 + 8}" y1="${top + 6}" y2="${top + bh - 6}" stroke="#0a2a2c" stroke-width="2" opacity=".5"/>
      <line x1="${x0 + 20}" x2="${x0 + 20}" y1="${top + 6}" y2="${top + bh - 6}" stroke="#0a2a2c" stroke-width="2" opacity=".5"/>
    </g>
    <rect x="${x0}" y="${top - wall}" width="${len + 30}" height="${wall}" fill="url(#wallg)"/>
    <rect x="${x0}" y="${top + bh}" width="${len + 30}" height="${wall}" fill="url(#wallg)"/>
    <rect x="${x0 - 28}" y="${top - wall}" width="28" height="${bh + 2 * wall}" fill="#2c4a4d"/>
    <rect x="${x0 + len}" y="${top - wall}" width="30" height="${(bh - rh) / 2 + wall}" fill="#2c4a4d"/>
    <rect x="${x0 + len}" y="${cy + rh / 2}" width="30" height="${(bh - rh) / 2 + wall}" fill="#2c4a4d"/>
    <line x1="${x0}" x2="${x0 + len - pt}" y1="${top + bh + 36}" y2="${top + bh + 36}" class="dim"/>
    <line x1="${x0}" x2="${x0}" y1="${top + bh + 28}" y2="${top + bh + 44}" class="dim"/>
    <line x1="${x0 + len - pt}" x2="${x0 + len - pt}" y1="${top + bh + 28}" y2="${top + bh + 44}" class="dim"/>
    <text x="${x0 + (len - pt) / 2}" y="${top + bh + 62}" class="dimt" text-anchor="middle">${n(i.stroke, 0)} mm stroke</text>
    <text x="${x0 + len / 2}" y="${top - wall - 14}" class="dimt" text-anchor="middle">Ø${r.bore ?? "?"} bore</text>
    <text x="${x0 + len + 100}" y="${cy - rh / 2 - 12}" class="dimt" text-anchor="middle">Ø${r.rod} rod</text>
  </svg>`;

  if (reduceMotion) return;
  const tE = r.extendTimeActual;
  const tR = r.retractTimeActual;
  const hold = 0.5;
  const real = tE + tR + 2 * hold;
  const factor = real > 12 ? real / 12 : 1;
  const dur = (real / factor) * 1000;
  const a = tE / real;
  const b = (tE + hold) / real;
  const c = (tE + hold + tR) / real;
  const move = [
    { transform: "translateX(0px)", offset: 0 },
    { transform: `translateX(${travel}px)`, offset: a },
    { transform: `translateX(${travel}px)`, offset: b },
    { transform: "translateX(0px)", offset: c },
    { transform: "translateX(0px)", offset: 1 },
  ];
  const fill = [
    { transform: "scaleX(0.001)", offset: 0 },
    { transform: "scaleX(1)", offset: a },
    { transform: "scaleX(1)", offset: b },
    { transform: "scaleX(0.001)", offset: c },
    { transform: "scaleX(0.001)", offset: 1 },
  ];
  const opts: KeyframeAnimationOptions = { duration: dur, iterations: Infinity, easing: "linear" };
  anims = [$("#mover").animate(move, opts), $("#oilL").animate(fill, opts)];
  $("#cycle").textContent =
    `Out in ${n(tE, 1)} s, back in ${n(tR, 1)} s with the ${r.pump ?? "?"} cm³/rev pump` + (factor > 1 ? `. Shown ${n(factor, 1)}× faster.` : ". Shown in real time.");
}

/* ---------- results ---------- */

const row = (k: string, v: string, note = "") => `<div class="r"><dt>${k}${note ? `<small>${note}</small>` : ""}</dt><dd>${v}</dd></div>`;

function results(i: Inputs, r: Result) {
  const boreText = r.bore ? `Ø${r.bore}` : "none";
  const warn = r.warnings.length
    ? `<div class="warn" role="alert"><p>Check before you build:</p><ul>${r.warnings.map((w) => `<li>${w}</li>`).join("")}</ul></div>`
    : "";
  const l = r.line;
  return `
    <div class="key">
      <div><b>${boreText}<i> / Ø${r.rod}</i></b><span>Cylinder bore and rod, mm</span></div>
      <div><b>${r.pump ?? "—"}<i> cm³/rev</i></b><span>Pump, ${n(r.pumpFlow, 1)} L/min at ${i.speed} rpm</span></div>
      <div><b>${r.motor ?? "—"}<i> kW</i></b><span>Motor, ${n(r.motorRequiredKw, 1)} kW needed</span></div>
      <div><b>${l ? `Ø${l.diameter}` : "—"}<i> mm</i></b><span>Pressure tube${l ? `, ${n(l.velocity, 1)} m/s` : ""}</span></div>
    </div>
    ${warn}

    <h2>Cylinder</h2>
    <dl>
      ${row("Bore needed", `${n(Math.sqrt((4 * ((i.pushLoad * 1000) / (0.1 * i.pressure * i.etaCylinder))) / Math.PI), 1)} mm`, `${n(i.pushLoad, 1)} kN at ${n(i.pressure, 0)} bar`)}
      ${row("Standard bore", `${boreText} mm`, `area ${n(r.boreArea, 0)} mm²`)}
      ${row("Rod", `Ø${r.rod} mm`, `annulus area ${n(r.annulusArea, 0)} mm²`)}
      ${row("Push force at the relief setting", `${n(r.pushCapacity, 1)} kN`, `the load needs only ${n(r.pushPressure, 0)} bar`)}
      ${row("Pull force at the relief setting", `${n(r.pullCapacity, 1)} kN ${ok(r.pullOk)}`, `the ${n(i.pullLoad, 1)} kN load needs ${n(r.pullPressure, 0)} bar`)}
    </dl>

    <h2>Speed and flow</h2>
    <dl>
      ${row("Extend", `${n(r.extendSpeed, 0)} mm/s, ${n(r.extendFlow, 1)} L/min`)}
      ${row("Retract", `${n(r.retractSpeed, 0)} mm/s, ${n(r.retractFlow, 1)} L/min`, "the rod side has less area, so it needs less oil per mm")}
      ${row("Peak flow", `${n(r.peakFlow, 1)} L/min`)}
    </dl>

    <h2>Pump and motor</h2>
    <dl>
      ${row("Displacement needed", `${n(r.pumpRequired, 1)} cm³/rev`, `at ${i.speed} rpm, ${n(i.etaVolumetric * 100, 0)}% volumetric efficiency`)}
      ${row("Standard pump", `${r.pump ?? "none"} cm³/rev, ${n(r.pumpFlow, 1)} L/min`)}
      ${row("Cycle with this pump", `out ${n(r.extendTimeActual, 1)} s, back ${n(r.retractTimeActual, 1)} s`, "faster than asked, because the pump is rounded up")}
      ${row("Hydraulic power", `${n(r.hydraulicKw, 2)} kW`, `${n(i.pressure, 0)} bar × ${n(r.pumpFlow, 1)} L/min`)}
      ${row("Motor", `${r.motor ?? "none"} kW`, `${n(r.motorRequiredKw, 2)} kW needed at ${n(i.etaOverall * 100, 0)}% overall efficiency`)}
      ${row("Reservoir", `at least ${n(r.reservoir, 0)} L`, "three times the pump flow per minute")}
    </dl>

    <h2>Pressure line</h2>
    <dl>
      ${l ? row("Tube", `Ø${l.diameter} mm inside`, `smallest standard tube at or under ${n(i.lineVelocity, 1)} m/s`) : row("Tube", "none")}
      ${l ? row("Velocity", `${n(l.velocity, 2)} m/s`) : ""}
      ${l ? row("Flow regime", `${l.regime}, Re ${n(l.reynolds, 0)}`, l.regime === "laminar" ? "thick oil in a small tube stays laminar" : "") : ""}
      ${l ? row("Pressure drop", `${n(l.drop, 2)} bar ${ok(r.lineOk)}`, `${n((l.drop / i.pressure) * 100, 1)}% of the working pressure; aim for under 5%`) : ""}
    </dl>

    <h2>Rod buckling</h2>
    <dl>
      ${row("Free length", `${n(r.freeLength, 0)} mm`, `stroke plus one bore diameter; ${MOUNTS[i.mount].label.toLowerCase()}`)}
      ${row("Critical load, Ø" + r.rod + " rod", `${n(r.criticalLoad, 0)} kN`)}
      ${row("Safety factor", `${n(r.safety, 1)} ${ok(r.bucklingOk)}`, `needs at least ${n(i.bucklingFactor, 1)}`)}
      ${r.rodOptions.map((o) => row(`Ø${o.diameter} rod`, `${n(o.safety, 1)}× ${ok(o.ok, "passes", "fails")}`)).join("")}
    </dl>`;
}

function render() {
  try {
    const r = size(state);
    $("#out").innerHTML = results(state, r);
    $("#bar").innerHTML = `<b>${r.bore ? "Ø" + r.bore : "—"}/Ø${r.rod}</b><b>${r.pump ?? "—"} cm³</b><b>${r.motor ?? "—"} kW</b><b>${r.line ? "Ø" + r.line.diameter : "—"} mm</b>`;
    cutaway(state, r);
  } catch (e) {
    if (!(e instanceof InputError)) throw e;
    anims.forEach((a) => a.cancel());
    $("#bar").innerHTML = "<b>Check inputs</b>";
    $("#out").innerHTML = `<div class="warn" role="alert"><p>Can't size yet:</p><ul><li>${e.message}</li></ul></div>`;
  }
}

$("#form").addEventListener("input", (e) => {
  const t = e.target as HTMLInputElement | HTMLSelectElement;
  if (t.id === "mount") state.mount = t.value as MountId;
  else if (t instanceof HTMLInputElement && t.dataset.key) (state as unknown as Record<string, number>)[t.dataset.key] = parseFloat(t.value);
  render();
});
$("#reset").addEventListener("click", () => {
  Object.assign(state, DEFAULTS);
  sync();
  render();
});

sync();
render();
