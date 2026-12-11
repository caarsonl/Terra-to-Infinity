/* Terra to Infinity — HUD / UI layer (display only; no gameplay logic).
   Loaded before script.js. Exposes window.Settings and window.HUDUI. */
(() => {
  "use strict";
  const SETTINGS_KEY = "terra_to_infinity_settings_v1"; // separate from the save
  const ONBOARD_KEY = "terra_to_infinity_onboarded_v1";
  const $ = (id) => document.getElementById(id);
  const mqReduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;

  /* ---------------- Settings ---------------- */
  const defaults = {
    reducedMotion: !!(mqReduce && mqReduce.matches),
    effects: true,        // particles / screen shake / glow (scene reads this)
    floatingText: true,   // number pops
    bigNumbers: false,    // larger HUD readouts
    panelCollapsed: false
  };
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}") || {}; } catch (e) { saved = {}; }
  const Settings = Object.assign({}, defaults, saved);
  window.Settings = Settings;
  const listeners = [];
  Settings.onChange = (fn) => listeners.push(fn);

  function persist() {
    const out = {};
    Object.keys(defaults).forEach(k => out[k] = Settings[k]);
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(out)); } catch (e) {}
  }
  function applySettings() {
    const b = document.body;
    if (!b) return;
    b.classList.toggle("reduce-motion", !!Settings.reducedMotion);
    b.classList.toggle("no-effects", !Settings.effects);
    b.classList.toggle("no-floattext", !Settings.floatingText);
    b.classList.toggle("big-numbers", !!Settings.bigNumbers);
    const app = document.querySelector(".app-container");
    if (app) app.classList.toggle("panel-collapsed", !!Settings.panelCollapsed);
    const tg = $("panelToggle");
    if (tg) tg.textContent = Settings.panelCollapsed ? "◀ Panel" : "Panel ▶";
    window.dispatchEvent(new Event("resize")); // let the 3D canvas refit
    listeners.forEach(fn => { try { fn(Settings); } catch (e) {} });
  }
  function setSetting(k, v) { Settings[k] = v; persist(); applySettings(); }
  if (mqReduce && mqReduce.addEventListener) {
    mqReduce.addEventListener("change", e => { if (!saved.hasOwnProperty("reducedMotion")) setSetting("reducedMotion", e.matches); });
  }

  /* ---------------- Era theme ---------------- */
  const FALLBACK = [
    ["#38bdf8", "#34d399"], ["#fbbf24", "#fb923c"], ["#f472b6", "#c084fc"], ["#a78bfa", "#38bdf8"],
    ["#22d3ee", "#818cf8"], ["#fb7185", "#fbbf24"], ["#c084fc", "#f472b6"], ["#34d399", "#22d3ee"],
    ["#f97316", "#facc15"], ["#e879f9", "#60a5fa"]
  ];
  function toCss(c, fb) {
    if (typeof c === "number") return "#" + (c >>> 0).toString(16).padStart(6, "0").slice(-6);
    if (typeof c === "string" && c) return c;
    if (c && typeof c.getHexString === "function") return "#" + c.getHexString();
    return fb;
  }
  let themedEra = -1;
  function applyEraTheme(era) {
    if (era === themedEra) return;
    themedEra = era;
    const fb = FALLBACK[era % FALLBACK.length];
    const t = (window.EraTheme && window.EraTheme[era]) || {};
    const p = toCss(t.primary, fb[0]), s = toCss(t.secondary, fb[1]);
    const r = document.documentElement.style;
    r.setProperty("--era-primary", p);
    r.setProperty("--era-secondary", s);
    r.setProperty("--accent-blue", p);
    r.setProperty("--accent-cyan", p);
    r.setProperty("--accent-purple", s);
    r.setProperty("--border-glow", p);
    document.body.dataset.era = era;
  }

  /* ---------------- Toasts ---------------- */
  function toast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove("show"), 2800);
  }

  /* ---------------- Overlay helpers ---------------- */
  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
  }
  function modal(title, bodyHtml, onClose) {
    const back = el("div", "ui-modal-backdrop");
    const box = el("div", "ui-modal glass");
    box.innerHTML = `<div class="ui-modal-head"><h2>${title}</h2><button class="ui-close" aria-label="Close">✕</button></div><div class="ui-modal-body">${bodyHtml}</div>`;
    back.appendChild(box);
    document.body.appendChild(back);
    requestAnimationFrame(() => back.classList.add("open"));
    const close = () => {
      back.classList.remove("open");
      setTimeout(() => back.remove(), 220);
      document.removeEventListener("keydown", onKey);
      if (onClose) onClose();
    };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    back.addEventListener("mousedown", (e) => { if (e.target === back) close(); });
    box.querySelector(".ui-close").addEventListener("click", close);
    return { box, close };
  }

  /* ---------------- Settings menu ---------------- */
  function openSettings() {
    const rows = [
      ["reducedMotion", "Reduced motion", "Disable banners, shakes and camera drift"],
      ["effects", "Visual effects", "Particles, screen shake and glow"],
      ["floatingText", "Floating numbers", "Show +gain pops when clicking"],
      ["bigNumbers", "Extra-large readouts", "Bigger HUD numbers"]
    ];
    const m = modal("⚙️ Settings", rows.map(r => `
      <label class="set-row"><span><b>${r[1]}</b><small>${r[2]}</small></span>
      <input type="checkbox" data-k="${r[0]}" ${Settings[r[0]] ? "checked" : ""}><i class="switch"></i></label>`).join("") +
      `<div class="set-actions"><button class="icon-btn" id="replayTour">Replay tutorial</button></div>`);
    m.box.querySelectorAll("input[data-k]").forEach(i => i.addEventListener("change", () => setSetting(i.dataset.k, i.checked)));
    m.box.querySelector("#replayTour").addEventListener("click", () => { m.close(); setTimeout(() => startTour(true), 260); });
  }

  /* ---------------- Stats / milestones (display only) ---------------- */
  let last = null;
  const FMT = () => window.HUDUI.fmt || String;
  function openStats() {
    const d = last;
    if (!d) return;
    const f = FMT();
    const stat = (k, v) => `<div class="stat-cell"><span>${k}</span><b>${v}</b></div>`;
    const marks = [];
    d.eras.forEach((e, i) => marks.push([i <= d.era, `Reach ${e.name}`]));
    [1e3, 1e6, 1e9, 1e12, 1e15, 1e21, 1e30, 1e45].forEach(v => marks.push([d.lifetime >= v, `Earn ${f(v)} lifetime matter`]));
    [1, 5, 10].forEach(v => marks.push([d.prestige >= v, `Big Crunch ×${v}`]));
    const done = marks.filter(x => x[0]).length;
    modal("📊 Statistics & Milestones", `
      <div class="stat-grid">
        ${stat("Era", `${d.era + 1} / ${d.eras.length}`)}
        ${stat("Matter", f(d.matter))}${stat("Energy", f(d.energy))}${stat("Antimatter", f(d.antimatter))}
        ${stat("Matter / s", f(d.mps))}${stat("Matter / click", f(d.mpc))}
        ${stat("Run matter", f(d.run))}${stat("Lifetime matter", f(d.lifetime))}
        ${stat("Dark Energy", f(d.de))}${stat("Big Crunches", d.prestige)}
      </div>
      <h3 class="ms-head">Milestones <small>${done} / ${marks.length}</small></h3>
      <ul class="ms-list">${marks.map(x => `<li class="${x[0] ? "done" : ""}">${x[0] ? "✔" : "○"} ${x[1]}</li>`).join("")}</ul>`);
  }

  /* ---------------- Era banner / crunch / offline ---------------- */
  function overlay(cls, html, ms) {
    const o = el("div", "fx-overlay " + cls, html);
    document.body.appendChild(o);
    requestAnimationFrame(() => o.classList.add("go"));
    setTimeout(() => { o.classList.remove("go"); o.classList.add("out"); setTimeout(() => o.remove(), 700); },
      Settings.reducedMotion ? Math.min(ms, 1800) : ms);
    return o;
  }
  function eraBanner(era) {
    overlay("era-banner", `<div class="eb-kicker">Cosmic Scale Expanded</div>
      <div class="eb-title">${era.badge || era.name}</div>
      <div class="eb-sub">${era.bonusText || ""}</div><div class="eb-line"></div>`, 3600);
  }
  function crunch(pendingDE) {
    overlay("crunch-fx", `<div class="cx-ring"></div><div class="cx-text"><div class="eb-kicker">Big Crunch</div>
      <div class="eb-title">+${FMT()(pendingDE)} Dark Energy</div><div class="eb-sub">The universe collapses… and begins anew.</div></div>`, 4200);
  }
  function fmtDur(s) {
    s = Math.floor(s);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}h ${m}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
  }
  function offline(o) {
    const f = FMT();
    const run = () => modal("🌌 Welcome back, Commander", `
      <p class="wb-sub">You were away for <b>${fmtDur(o.seconds)}</b>. Your structures kept harvesting (45% efficiency).</p>
      <div class="stat-grid">
        <div class="stat-cell"><span>💠 Matter</span><b>+${f(o.matter)}</b></div>
        <div class="stat-cell"><span>⚡ Energy</span><b>+${f(o.energy)}</b></div>
        ${o.antimatter > 0 ? `<div class="stat-cell"><span>⚛️ Antimatter</span><b>+${f(o.antimatter)}</b></div>` : ""}
      </div><div class="set-actions"><button class="icon-btn primary" id="wbOk">Continue</button></div>`);
    const go = () => { const m = run(); m.box.querySelector("#wbOk").addEventListener("click", m.close); };
    setTimeout(go, 350);
  }

  /* ---------------- Onboarding ---------------- */
  const STEPS = [
    ["#cosmosCanvas", "Click the world to harvest Matter. Drag to orbit, scroll to zoom."],
    [".matter-readout", "This is your Matter. Spend it on upgrades to grow faster."],
    [".nav-tabs", "Build generators, research breakthroughs, and unlock new Eras here."],
    ["#settingsBtn", "Tweak motion, effects and readouts in Settings anytime."]
  ];
  function startTour(force) {
    if (!force) {
      try { if (localStorage.getItem(ONBOARD_KEY)) return; } catch (e) {}
    }
    let i = 0;
    const tip = el("div", "tour-tip glass");
    document.body.appendChild(tip);
    const end = () => { tip.remove(); try { localStorage.setItem(ONBOARD_KEY, "1"); } catch (e) {} };
    const show = () => {
      if (i >= STEPS.length) return end();
      const [sel, text] = STEPS[i];
      const t = document.querySelector(sel);
      const r = t ? t.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
      tip.innerHTML = `<div>${text}</div><div class="tour-btns"><small>${i + 1}/${STEPS.length}</small>
        <button class="icon-btn" data-a="skip">Skip</button><button class="icon-btn primary" data-a="next">${i === STEPS.length - 1 ? "Got it" : "Next"}</button></div>`;
      tip.querySelector('[data-a="skip"]').onclick = end;
      tip.querySelector('[data-a="next"]').onclick = () => { i++; show(); };
      const w = Math.min(300, innerWidth - 24);
      tip.style.width = w + "px";
      let x = r.left + r.width / 2 - w / 2, y = r.top + Math.min(r.height, 80) + 14;
      if (sel === "#cosmosCanvas") { y = r.top + r.height * 0.62; }
      if (y > innerHeight - 140) y = Math.max(12, r.top - 130);
      tip.style.left = Math.max(12, Math.min(innerWidth - w - 12, x)) + "px";
      tip.style.top = Math.max(12, y) + "px";
      tip.classList.remove("pop"); void tip.offsetWidth; tip.classList.add("pop");
    };
    show();
  }

  /* ---------------- Public API ---------------- */
  window.HUDUI = {
    fmt: null,
    toast,
    eraBanner,
    crunch,
    offline,
    openSettings,
    openStats,
    update(d) { last = d; applyEraTheme(d.era); },
    setEra(era) { applyEraTheme(era); }
  };

  function init() {
    applySettings();
    const bar = document.querySelector(".controls-bar");
    if (bar && !$("settingsBtn")) {
      const sb = el("button", "icon-btn", "📊 Stats"); sb.id = "statsBtn"; sb.title = "Statistics & milestones";
      const gb = el("button", "icon-btn", "⚙️ Settings"); gb.id = "settingsBtn"; gb.title = "Settings";
      const pb = el("button", "icon-btn", "Panel ▶"); pb.id = "panelToggle"; pb.title = "Collapse / expand side panel";
      bar.prepend(pb); bar.prepend(gb); bar.prepend(sb);
      sb.onclick = openStats; gb.onclick = openSettings;
      pb.onclick = () => setSetting("panelCollapsed", !Settings.panelCollapsed);
      applySettings();
    }
    setTimeout(() => startTour(false), 1400);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})();
