import { useState, useMemo, useEffect, useCallback } from "react";

const SCHEMA_VERSION = 4;
const STORAGE_KEYS = {
  fin: "pw_fin_v4",
  metas: "pw_metas_v4",
  historial: "pw_hist_v4",
};

const T = {
  bg0: "#060a07", bg1: "#0b110d", bg2: "#101812", bg3: "#162019",
  border: "#1d2e22", borderHi: "#2d4535",
  em: "#2dce7c", emDim: "#1a9955", emFaint: "#0a1f12",
  amber: "#f5a623", amberFaint: "#1f1500",
  red: "#e85454", redFaint: "#1f0909",
  blue: "#4d9de0", blueFaint: "#081828",
  purple: "#9b72cf",
  text: "#d8e8dc", textMuted: "#6a8572", textFaint: "#2e4035",
  mono: "'JetBrains Mono', monospace",
  sans: "'Syne', sans-serif",
};

const sanitizeNum = (v, fallback = 0) => {
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ""));
  return isFinite(n) ? n : fallback;
};

const $MXN = (n) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0 }).format(sanitizeNum(n));

const $Pct = (n, d = 1) => `${sanitizeNum(n).toFixed(d)}%`;

const fmtMeses = (m) => {
  const n = sanitizeNum(m);
  if (!isFinite(n) || n < 0) return "—";
  if (n === 0) return "¡Lista!";
  if (n < 1) return `${Math.round(n * 30)}d`;
  if (n < 12) return `${n.toFixed(1)} meses`;
  const y = Math.floor(n / 12), mo = Math.round(n % 12);
  return mo > 0 ? `${y}a ${mo}m` : `${y} año${y > 1 ? "s" : ""}`;
};

const clamp = (v, a, b) => Math.min(Math.max(sanitizeNum(v), a), b);
const slugId = (name) => name.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").slice(0, 20) + "_meta";

const persist = (key, val) => {
  try { localStorage.setItem(key, JSON.stringify({ v: SCHEMA_VERSION, data: val })); } catch {}
};
const recall = (key, def) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    if (!parsed?.v || parsed.v !== SCHEMA_VERSION) return def;
    return parsed.data ?? def;
  } catch { return def; }
};

const exportBackup = () => {
  const data = { exportedAt: new Date().toISOString(), schemaVersion: SCHEMA_VERSION, finanzas: recall(STORAGE_KEYS.fin, {}), metas: recall(STORAGE_KEYS.metas, []), historial: recall(STORAGE_KEYS.historial, []) };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = `plagaway_backup_${new Date().toISOString().slice(0, 10)}.json`; a.click();
  URL.revokeObjectURL(url);
};

const DEF_FIN = {
  ingresos: 32000, gastosFijos: 18500, gastosVariables: 5800,
  gasolina: 3200, publicidad: 3200, mantenimiento: 800,
  margenMinimoSIR: 0.40,
  costoTecnico: { salario: 9500, imss: 3100, epp: 850, insumos: 2200 },
};

const DEF_HISTORIAL = [
  { mes: "Ene 2025", ingresos: 28400, gastos: 21200 },
  { mes: "Feb 2025", ingresos: 31800, gastos: 22100 },
  { mes: "Mar 2025", ingresos: 26900, gastos: 20800 },
];

const calcCostoTecnico = (ct) =>
  sanitizeNum(ct.salario) + sanitizeNum(ct.imss) + sanitizeNum(ct.epp) + sanitizeNum(ct.insumos);

const DEF_METAS = (f) => {
  const costoTec = calcCostoTecnico(f.costoTecnico);
  const margen = sanitizeNum(f.margenMinimoSIR, 0.40);
  const trigger = Math.ceil((costoTec / (1 - margen)) / 1000) * 1000;
  return [
    { id: slugId("fondo_emergencia"), orden: 0, nombre: "Fondo de Emergencia", descripcion: "3 meses de gastos fijos. Bloqueante para cualquier inversión hasta cubrir el 50%.", meta: sanitizeNum(f.gastosFijos) * 3, ahorro: 9800, categoria: "Reserva", prioridad: "crítica", bloqueante: true, critica: false, color: T.em, icono: "⛨" },
    { id: slugId("contratar_tecnico"), orden: 1, nombre: "Contratar Técnico", descripcion: `Trigger: facturación ≥ ${$MXN(trigger)}/mes. Costo laboral real: ${$MXN(costoTec)}/mes.`, meta: trigger, ahorro: sanitizeNum(f.ingresos), categoria: "Escalabilidad", prioridad: "alta", bloqueante: false, critica: false, esFact: true, color: T.purple, icono: "◈" },
    { id: slugId("vehiculo_operativo"), orden: 2, nombre: "Vehículo Operativo", descripcion: "Enganche + primer seguro + rotulación. Requerido para clientes industriales.", meta: 120000, ahorro: 18000, categoria: "Inversión", prioridad: "alta", bloqueante: false, critica: true, color: T.amber, icono: "◎" },
  ];
};

const calcKPIs = (f) => {
  const ing = sanitizeNum(f.ingresos), fijos = sanitizeNum(f.gastosFijos);
  const vars = sanitizeNum(f.gastosVariables), gasolina = sanitizeNum(f.gasolina);
  const pub = sanitizeNum(f.publicidad), mant = sanitizeNum(f.mantenimiento);
  const margen = sanitizeNum(f.margenMinimoSIR, 0.40);
  const totalVars = vars + gasolina + mant, totalGastos = fijos + totalVars + pub;
  const util = ing - totalGastos;
  return {
    ing, fijos, vars, gasolina, pub, mant, totalVars, totalGastos, util,
    margenNeto: ing > 0 ? (util / ing) * 100 : 0,
    margenBruto: ing > 0 ? ((ing - totalVars) / ing) * 100 : 0,
    burnRate: totalGastos, burnPct: ing > 0 ? (totalGastos / ing) * 100 : 100,
    ebitda: util, puntoEquil: margen > 0 ? fijos / margen : 0, margen,
  };
};

const calcRBar = (h) => {
  if (!h?.length) return 0;
  const f = h.map(m => sanitizeNum(m.ingresos) - sanitizeNum(m.gastos));
  return f.reduce((a, b) => a + b, 0) / f.length;
};

const calcSigma = (h) => {
  if (!h?.length) return 0;
  const f = h.map(m => sanitizeNum(m.ingresos) - sanitizeNum(m.gastos));
  const media = f.reduce((a, b) => a + b, 0) / f.length;
  return Math.sqrt(f.reduce((a, v) => a + Math.pow(v - media, 2), 0) / f.length);
};

const calcTTG = (meta, ahorro, util, rBar, esFact = false) => {
  if (esFact) {
    const delta = sanitizeNum(meta) - sanitizeNum(ahorro);
    if (delta <= 0) return 0;
    const crec = sanitizeNum(ahorro) * 0.05;
    return crec > 0 ? delta / crec : Infinity;
  }
  const tasa = sanitizeNum(rBar) > 0 ? sanitizeNum(rBar) : sanitizeNum(util);
  if (tasa <= 0) return Infinity;
  const faltante = sanitizeNum(meta) - sanitizeNum(ahorro);
  return faltante <= 0 ? 0 : faltante / tasa;
};

const evalCredito = (meta, ahorro, util, ing) => {
  if (!meta.critica || meta.esFact) return null;
  const metaVal = sanitizeNum(meta.meta), ahorroVal = clamp(sanitizeNum(ahorro), 0, metaVal);
  const utilVal = sanitizeNum(util), ingVal = sanitizeNum(ing);
  const proy6m = ahorroVal + utilVal * 6;
  if (proy6m / metaVal >= 0.20) return null;
  const monto = Math.max(metaVal - ahorroVal, 0);
  if (monto === 0) return null;
  const tasa = 0.18 / 12, n = 36;
  const factor = (tasa * Math.pow(1 + tasa, n)) / (Math.pow(1 + tasa, n) - 1);
  const letra = monto * factor;
  const utilNecesaria = letra * 1.20;
  return {
    monto, letra: Math.round(letra), viable: utilVal >= utilNecesaria,
    utilNecesaria: Math.round(utilNecesaria),
    ingMinimo: Math.max((ingVal - utilVal) + utilNecesaria, 0),
    margenTrasCuota: utilVal > 0 ? Math.round(((utilVal - letra) / utilVal) * 100) : -100,
    pct6m: Math.round((proy6m / metaVal) * 100),
  };
};

const REGLAS_ALERTA = [
  { id: "burn_critico", evaluar: (k) => k.burnPct > 85, nivel: "critico", titulo: "Burn Rate crítico", mensaje: (k) => `Burn Rate al ${$Pct(k.burnPct)} — quemas ${$MXN(k.burnRate)}/mes. Una caída del ${(100 - k.burnPct).toFixed(0)}% en ingresos genera pérdida directa.` },
  { id: "margen_bajo", evaluar: (k) => k.margenNeto < 15, nivel: "critico", titulo: "Margen neto insuficiente", mensaje: (k) => `Margen neto del ${$Pct(k.margenNeto)}. Para bioseguridad en Hermosillo el objetivo es ≥ 28%.` },
  { id: "reserva_baja", evaluar: (_, m) => { const r = m.find(x => x.bloqueante); return r && (r.ahorro / r.meta) < 0.50; }, nivel: "critico", titulo: "Fondo de Emergencia < 50%", mensaje: (_, m) => { const r = m.find(x => x.bloqueante); return `Fondo al ${r ? ((r.ahorro / r.meta) * 100).toFixed(0) : 0}%. Metas de inversión bloqueadas.`; } },
  { id: "margen_alerta", evaluar: (k) => k.margenNeto >= 15 && k.margenNeto < 22, nivel: "alerta", titulo: "Margen en zona de vigilancia", mensaje: (k) => `Margen del ${$Pct(k.margenNeto)} — por debajo del objetivo (28%).` },
  { id: "punto_equilibrio", evaluar: (k) => k.ing < k.puntoEquil, nivel: "alerta", titulo: "Facturación bajo el Punto de Equilibrio", mensaje: (k) => `Facturas ${$MXN(k.ing)}/mes pero necesitas ${$MXN(k.puntoEquil)}/mes. Faltan ${$MXN(k.puntoEquil - k.ing)}/mes.` },
  { id: "gasolina_alta", evaluar: (k) => k.ing > 0 && (k.gasolina / k.ing) > 0.12, nivel: "alerta", titulo: "Gasolina supera el 12% de ingresos", mensaje: (k) => `Gasolina al ${((k.gasolina / k.ing) * 100).toFixed(1)}% de ingresos. Agrupa servicios por zona para reducir km.` },
];

const evalAlertas = (kpis, metas) =>
  REGLAS_ALERTA.filter(r => r.evaluar(kpis, metas)).map(r => ({ id: r.id, nivel: r.nivel, titulo: r.titulo, mensaje: r.mensaje(kpis, metas) }));

const FACTORES = [
  { mes: "Ene", ing: 0.82, gst: 0.95 }, { mes: "Feb", ing: 0.88, gst: 0.96 },
  { mes: "Mar", ing: 0.95, gst: 0.97 }, { mes: "Abr", ing: 1.02, gst: 0.98 },
  { mes: "May", ing: 1.15, gst: 1.00 }, { mes: "Jun", ing: 1.30, gst: 1.02 },
  { mes: "Jul", ing: 1.35, gst: 1.03 }, { mes: "Ago", ing: 1.28, gst: 1.02 },
  { mes: "Sep", ing: 1.10, gst: 1.00 }, { mes: "Oct", ing: 0.97, gst: 0.98 },
  { mes: "Nov", ing: 0.85, gst: 0.96 }, { mes: "Dic", ing: 0.78, gst: 0.97 },
];

const genFlujoDatos = (kpis) =>
  FACTORES.map(({ mes, ing, gst }) => {
    const ingresos = Math.round(kpis.ing * ing), gastos = Math.round(kpis.totalGastos * gst);
    return { mes, ingresos, gastos, util: ingresos - gastos };
  });

// ── UI ATOMS ──
const Card = ({ children, style = {}, accent }) => (
  <div style={{ background: T.bg2, border: `1px solid ${accent ? accent + "44" : T.border}`, borderRadius: 10, padding: "16px 18px", ...style }}>{children}</div>
);
const Label = ({ children }) => (
  <div style={{ fontSize: 9, color: T.textMuted, letterSpacing: "0.16em", textTransform: "uppercase", marginBottom: 5, fontFamily: T.mono }}>{children}</div>
);
const Num = ({ children, size = 21, color = T.text }) => (
  <div style={{ fontSize: size, fontFamily: T.mono, color, fontWeight: 500, lineHeight: 1.1 }}>{children}</div>
);
const Sub = ({ children, color = T.textMuted }) => (
  <div style={{ fontSize: 10, color, marginTop: 5, lineHeight: 1.4 }}>{children}</div>
);
const Bar = ({ pct, color, h = 5 }) => (
  <div style={{ height: h, background: T.bg0, borderRadius: h / 2, overflow: "hidden" }}>
    <div style={{ height: "100%", width: `${clamp(pct, 0, 100)}%`, background: color, borderRadius: h / 2, transition: "width 0.6s ease" }} />
  </div>
);
const Badge = ({ label, color }) => (
  <span style={{ fontSize: 9, color, background: color + "18", border: `1px solid ${color}33`, borderRadius: 3, padding: "2px 7px", fontFamily: T.mono, letterSpacing: "0.1em", textTransform: "uppercase" }}>{label}</span>
);
const Btn = ({ children, onClick, color = T.em, solid = false, danger = false, style = {} }) => {
  const c = danger ? T.red : color;
  return <button onClick={onClick} style={{ background: solid ? T.emDim : "transparent", border: `1px solid ${solid ? "transparent" : c + "44"}`, color: solid ? "#fff" : c, borderRadius: 5, padding: "5px 12px", fontSize: 11, cursor: "pointer", fontFamily: T.mono, transition: "all 0.15s", ...style }}>{children}</button>;
};
const InputNum = ({ label, value, onChange, note }) => (
  <div>
    <Label>{label}</Label>
    <div style={{ position: "relative" }}>
      <span style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", fontSize: 12, color: T.textMuted, fontFamily: T.mono }}>$</span>
      <input type="number" min="0" value={value} onChange={e => onChange(sanitizeNum(e.target.value))} style={{ width: "100%", boxSizing: "border-box", background: T.bg0, border: `1px solid ${T.border}`, borderRadius: 6, color: T.text, fontSize: 13, padding: "7px 10px 7px 22px", fontFamily: T.mono, outline: "none" }} />
    </div>
    {note && <div style={{ fontSize: 9, color: T.textFaint, marginTop: 3 }}>{note}</div>}
  </div>
);
const InputText = ({ label, value, onChange }) => (
  <div>
    {label && <Label>{label}</Label>}
    <input type="text" value={value} onChange={e => onChange(e.target.value)} style={{ width: "100%", boxSizing: "border-box", background: T.bg0, border: `1px solid ${T.border}`, borderRadius: 6, color: T.text, fontSize: 13, padding: "7px 10px", fontFamily: T.mono, outline: "none" }} />
  </div>
);

// ── SVG CHART ──
const FlujChart = ({ datos }) => {
  const W = 620, H = 145, pad = { t: 14, b: 30, l: 8, r: 8 };
  const all = [...datos.map(d => d.ingresos), ...datos.map(d => d.gastos), ...datos.map(d => d.util), 0];
  const maxVal = Math.max(...all, 1), minVal = Math.min(...all, 0), range = maxVal - minVal || 1;
  const cx = (i) => pad.l + (i / (datos.length - 1)) * (W - pad.l - pad.r);
  const cy = (v) => pad.t + ((maxVal - v) / range) * (H - pad.t - pad.b);
  const pts = (k) => datos.map((d, i) => `${cx(i)},${cy(d[k])}`).join(" ");
  return (
    <svg width="100%" viewBox={`0 0 ${W} ${H}`} style={{ display: "block" }}>
      <line x1={pad.l} y1={cy(0)} x2={W - pad.r} y2={cy(0)} stroke={T.border} strokeWidth="1" strokeDasharray="4 3" />
      <path d={`M ${cx(0)} ${cy(0)} ${datos.map((d, i) => `L ${cx(i)} ${cy(d.util)}`).join(" ")} L ${cx(datos.length - 1)} ${cy(0)} Z`} fill={T.em} fillOpacity="0.07" />
      <polyline points={pts("gastos")} fill="none" stroke={T.red} strokeWidth="1.5" strokeOpacity="0.6" />
      <polyline points={pts("ingresos")} fill="none" stroke={T.em} strokeWidth="2" />
      <polyline points={pts("util")} fill="none" stroke={T.amber} strokeWidth="1.5" strokeDasharray="5 3" />
      {datos.map((d, i) => <circle key={i} cx={cx(i)} cy={cy(d.ingresos)} r="2.5" fill={T.em} />)}
      {datos.map((d, i) => <text key={i} x={cx(i)} y={H - 5} textAnchor="middle" fontSize="8" fill={T.textMuted} fontFamily="monospace">{d.mes}</text>)}
      {[["Ingresos", T.em], ["Gastos", T.red], ["Utilidad", T.amber]].map(([label, color], i) => (
        <g key={label} transform={`translate(${10 + i * 82}, ${pad.t - 2})`}>
          <line x1="0" y1="5" x2="14" y2="5" stroke={color} strokeWidth="2" />
          <text x="17" y="9" fontSize="8" fill={color} fontFamily="monospace">{label}</text>
        </g>
      ))}
    </svg>
  );
};

// ── ALERTA CARD ──
const AlertaCard = ({ alerta }) => {
  const cfg = { critico: { color: T.red, bg: T.redFaint, icon: "!" }, alerta: { color: T.amber, bg: T.amberFaint, icon: "△" }, ok: { color: T.em, bg: T.emFaint, icon: "✓" } }[alerta.nivel] || { color: T.textMuted, bg: T.bg3, icon: "·" };
  return (
    <div style={{ background: cfg.bg, border: `1px solid ${cfg.color}22`, borderRadius: 8, padding: "10px 14px", display: "flex", gap: 11 }}>
      <span style={{ color: cfg.color, fontSize: 13, flexShrink: 0, fontFamily: T.mono, fontWeight: 600 }}>{cfg.icon}</span>
      <div>
        <div style={{ fontSize: 11, color: cfg.color, fontWeight: 600, marginBottom: 3 }}>{alerta.titulo}</div>
        <div style={{ fontSize: 11, color: cfg.color + "bb", lineHeight: 1.6 }}>{alerta.mensaje}</div>
      </div>
    </div>
  );
};

// ── META CARD ──
const MetaCard = ({ meta, kpis, resPct, rBar, onUpdate, onDelete, onDragStart, onDragOver, onDrop }) => {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => ({ ...meta }));
  const bloqueada = !meta.bloqueante && resPct < 50;
  const pct = clamp((meta.ahorro / meta.meta) * 100, 0, 100);
  const completada = meta.esFact ? meta.ahorro >= meta.meta : pct >= 100;
  const ttg = calcTTG(meta.meta, meta.ahorro, kpis.util, rBar, meta.esFact);
  const salud = pct >= 70 ? "verde" : pct >= 35 ? "amarillo" : "rojo";
  const sColor = { verde: T.em, amarillo: T.amber, rojo: T.red }[salud];
  const credito = evalCredito(meta, meta.ahorro, kpis.util, kpis.ing);
  const handleSave = useCallback(() => { onUpdate({ ...meta, ...draft }); setEditing(false); }, [draft, meta, onUpdate]);
  const handleField = useCallback((campo, val) => setDraft(d => ({ ...d, [campo]: val })), []);
  const togglePrio = useCallback(() => { const c = { "crítica": "alta", "alta": "baja", "baja": "crítica" }; onUpdate({ ...meta, prioridad: c[meta.prioridad] }); }, [meta, onUpdate]);
  const prioColor = { "crítica": T.red, "alta": T.amber, "baja": T.textMuted };

  return (
    <div draggable onDragStart={onDragStart} onDragOver={e => { e.preventDefault(); onDragOver(); }} onDrop={onDrop}
      style={{ background: T.bg2, border: `1px solid ${open ? meta.color + "55" : T.border}`, borderRadius: 10, overflow: "hidden", opacity: bloqueada ? 0.5 : 1, cursor: "grab", transition: "border-color 0.2s" }}>
      <div style={{ display: "flex" }}>
        <div style={{ width: 3, background: bloqueada ? T.textFaint : meta.color, flexShrink: 0 }} />
        <div style={{ flex: 1 }}>
          <div onClick={() => setOpen(!open)} style={{ padding: "13px 16px 10px", cursor: "pointer" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
              <div>
                <div style={{ display: "flex", gap: 6, marginBottom: 5, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, color: meta.color }}>{meta.icono}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, color: T.text, fontFamily: T.sans }}>{meta.nombre}</span>
                  {bloqueada && <Badge label="Bloqueada" color={T.red} />}
                  {meta.bloqueante && <Badge label="Prerequisito" color={T.em} />}
                  {meta.critica && <Badge label="Operativa" color={T.amber} />}
                  {meta.esFact && <Badge label="Trigger" color={T.purple} />}
                  {completada && <Badge label="✓ Lista" color={T.em} />}
                </div>
                <div style={{ fontSize: 10, color: T.textMuted, lineHeight: 1.5, maxWidth: 420 }}>{meta.descripcion}</div>
              </div>
              <div style={{ display: "flex", gap: 7, alignItems: "center", flexShrink: 0, marginLeft: 10 }}>
                <button onClick={e => { e.stopPropagation(); togglePrio(); }} style={{ background: "transparent", border: `1px solid ${prioColor[meta.prioridad]}33`, color: prioColor[meta.prioridad], borderRadius: 4, padding: "3px 8px", fontSize: 9, cursor: "pointer", fontFamily: T.mono, textTransform: "uppercase" }}>{meta.prioridad}</button>
                <span style={{ fontSize: 10, color: T.textMuted }}>{open ? "▲" : "▼"}</span>
              </div>
            </div>
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                <span style={{ fontSize: 11, color: T.textMuted, fontFamily: T.mono }}>{meta.esFact ? `Facturación: ${$MXN(meta.ahorro)} / ${$MXN(meta.meta)}` : `${$MXN(meta.ahorro)} / ${$MXN(meta.meta)}`}</span>
                <span style={{ fontSize: 11, color: sColor, fontFamily: T.mono }}>{pct.toFixed(1)}%</span>
              </div>
              <Bar pct={meta.esFact ? (meta.ahorro / meta.meta) * 100 : pct} color={bloqueada ? T.textFaint : completada ? T.em : sColor} h={6} />
            </div>
            {!completada && !bloqueada && (
              <div style={{ fontSize: 10, color: T.textMuted, marginTop: 6, fontFamily: T.mono }}>
                T = <span style={{ color: sColor }}>{fmtMeses(ttg)}</span>
                <span style={{ color: T.textFaint }}> · R̄ {$MXN(rBar)}/mes</span>
              </div>
            )}
            {bloqueada && <div style={{ fontSize: 10, color: T.red, marginTop: 6 }}>🔒 Fondo de Emergencia ≥ 50% requerido ({resPct.toFixed(0)}% actual)</div>}
          </div>

          {open && (
            <div style={{ borderTop: `1px solid ${T.border}`, padding: "14px 16px", background: T.bg1 }}>
              {editing ? (
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                    <InputText label="Nombre" value={draft.nombre} onChange={v => handleField("nombre", v)} />
                    <InputNum label={meta.esFact ? "Objetivo (MXN/mes)" : "Meta total (MXN)"} value={draft.meta} onChange={v => handleField("meta", v)} />
                    <InputNum label={meta.esFact ? "Facturación actual" : "Ahorro actual (MXN)"} value={draft.ahorro} onChange={v => handleField("ahorro", v)} />
                    <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 2 }}>
                      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: T.text, cursor: "pointer" }}>
                        <input type="checkbox" checked={draft.critica} onChange={e => handleField("critica", e.target.checked)} style={{ accentColor: T.amber }} />
                        Meta Crítica (activa evaluación de crédito)
                      </label>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Btn onClick={handleSave} solid>✓ Guardar</Btn>
                    <Btn onClick={() => { setDraft({ ...meta }); setEditing(false); }}>Cancelar</Btn>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8, marginBottom: credito ? 14 : 0 }}>
                  <Btn onClick={() => { setDraft({ ...meta }); setEditing(true); }}>Editar valores</Btn>
                  <Btn onClick={onDelete} danger>Eliminar</Btn>
                </div>
              )}
              {credito && !editing && (
                <div style={{ marginTop: 12, background: credito.viable ? T.emFaint : T.redFaint, border: `1px solid ${credito.viable ? T.em : T.red}33`, borderRadius: 8, padding: "12px 14px" }}>
                  <div style={{ fontSize: 10, color: credito.viable ? T.em : T.red, letterSpacing: "0.12em", marginBottom: 10, fontFamily: T.mono }}>{credito.viable ? "✓ CRÉDITO VIABLE" : "✗ CRÉDITO NO RECOMENDADO"}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    {[["Monto a financiar", $MXN(credito.monto)], ["Letra (36m / 18%)", $MXN(credito.letra) + "/mes"], ["Proyección 6 meses", `${credito.pct6m}% de la meta`], ["Margen tras cuota", $Pct(credito.margenTrasCuota)]].map(([l, v]) => (
                      <div key={l} style={{ background: T.bg0, borderRadius: 5, padding: "7px 10px" }}>
                        <div style={{ fontSize: 9, color: T.textMuted, marginBottom: 2 }}>{l}</div>
                        <div style={{ fontSize: 12, color: T.text, fontFamily: T.mono }}>{v}</div>
                      </div>
                    ))}
                  </div>
                  {!credito.viable && <div style={{ fontSize: 11, color: T.red + "aa", lineHeight: 1.6 }}>Necesitas facturar al menos <span style={{ color: T.amber, fontFamily: T.mono }}>{$MXN(credito.ingMinimo)}/mes</span> para que este crédito sea seguro.</div>}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ── DASHBOARD ──
const Dashboard = ({ kpis, finanzas, metas, alertas, rBar, sigma }) => {
  const flujo = useMemo(() => genFlujoDatos(kpis), [kpis]);
  const lvlColors = { ok: T.em, alerta: T.amber, critico: T.red };
  const lvlBg = { ok: T.emFaint, alerta: T.amberFaint, critico: T.redFaint };
  const reserva = metas.find(m => m.bloqueante);
  const resPct = reserva ? clamp((reserva.ahorro / reserva.meta) * 100, 0, 100) : 100;
  const confR = Math.max(0, Math.min(100, sigma > 0 ? (1 - sigma / Math.abs(rBar + 1)) * 100 : 100));

  const auditoria = [
    kpis.margenNeto >= 28
      ? { lvl: "ok", txt: `Margen neto del ${$Pct(kpis.margenNeto)} — rango saludable. R̄ = ${$MXN(rBar)}/mes (confiabilidad ${confR.toFixed(0)}%).` }
      : kpis.margenNeto >= 15
      ? { lvl: "alerta", txt: `Margen neto en ${$Pct(kpis.margenNeto)} — precaución. Objetivo bioseguridad ≥ 28%.` }
      : { lvl: "critico", txt: `Margen neto del ${$Pct(kpis.margenNeto)} — emergencia. Sin colchón frente a imprevistos.` },
    resPct < 50
      ? { lvl: "critico", txt: `Fondo de Emergencia al ${resPct.toFixed(0)}%. El calor extremo de Sonora puede dañar equipos sin aviso.` }
      : null,
    kpis.ing > 0 && (kpis.gasolina / kpis.ing) > 0.10
      ? { lvl: "alerta", txt: `Gasolina al ${((kpis.gasolina / kpis.ing) * 100).toFixed(1)}% de ingresos. Agrupa servicios por zona.` }
      : null,
    { lvl: "alerta", txt: "Concentración de clientes no visible. Si un cliente representa > 30% de ingresos, ese riesgo no está en el modelo." },
  ].filter(Boolean);

  return (
    <div>
      {alertas.length > 0 && <div style={{ marginBottom: 16, display: "flex", flexDirection: "column", gap: 8 }}>{alertas.map(a => <AlertaCard key={a.id} alerta={a} />)}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10, marginBottom: 10 }}>
        {[
          { label: "Ingresos mensuales", value: $MXN(kpis.ing), sub: "Facturación actual", color: T.em },
          { label: "Gastos operativos", value: $MXN(kpis.totalGastos), sub: `${$Pct(kpis.burnPct)} de ingresos`, color: kpis.burnPct > 80 ? T.red : T.textMuted },
          { label: "Utilidad neta / EBITDA", value: $MXN(kpis.ebitda), sub: `Margen: ${$Pct(kpis.margenNeto)}`, color: kpis.ebitda > 0 ? T.em : T.red },
          { label: "Burn Rate mensual", value: $MXN(kpis.burnRate), sub: kpis.burnPct > 80 ? "⚠ Zona de riesgo" : "Dentro de rango", color: kpis.burnPct > 80 ? T.red : T.textMuted },
        ].map(({ label, value, sub, color }) => (
          <Card key={label}><Label>{label}</Label><Num color={color}>{value}</Num><Sub>{sub}</Sub></Card>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10, marginBottom: 14 }}>
        {[
          { label: "Punto de Equilibrio", value: $MXN(kpis.puntoEquil), sub: "Facturación mínima/mes", color: kpis.ing < kpis.puntoEquil ? T.red : T.textMuted },
          { label: "Margen bruto", value: $Pct(kpis.margenBruto), sub: `SIR mínimo: ${$Pct(kpis.margen * 100)}`, color: kpis.margenBruto >= kpis.margen * 100 ? T.em : T.amber },
          { label: "R̄ promedio móvil (3m)", value: $MXN(rBar), sub: `σ = ${$MXN(sigma)}`, color: rBar > 0 ? T.blue : T.red },
          { label: "Fondo de emergencia", value: `${resPct.toFixed(0)}%`, sub: `${$MXN(reserva?.ahorro || 0)} / ${$MXN(reserva?.meta || 0)}`, color: resPct >= 0.5 ? T.em : T.red },
        ].map(({ label, value, sub, color }) => (
          <Card key={label}><Label>{label}</Label><Num size={17} color={color}>{value}</Num><Sub>{sub}</Sub></Card>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "3fr 2fr", gap: 12, marginBottom: 12 }}>
        <Card>
          <Label>Flujo de caja proyectado — 12 meses con estacionalidad Sonora</Label>
          <FlujChart datos={flujo} />
          <Sub style={{ marginTop: 8 }}>Pico Jun–Ago (+30–35%), valle Nov–Ene (−18–25%). Datos deterministas.</Sub>
        </Card>
        <Card>
          <Label>Insights del CFO Auditor</Label>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {auditoria.map((obs, i) => (
              <div key={i} style={{ background: lvlBg[obs.lvl], border: `1px solid ${lvlColors[obs.lvl]}22`, borderRadius: 7, padding: "9px 12px", display: "flex", gap: 10 }}>
                <span style={{ color: lvlColors[obs.lvl], fontSize: 12, flexShrink: 0, fontFamily: T.mono }}>{{ ok: "✓", alerta: "△", critico: "!" }[obs.lvl]}</span>
                <span style={{ fontSize: 10, color: lvlColors[obs.lvl] + "cc", lineHeight: 1.6 }}>{obs.txt}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Card>
        <Label>Desglose de costos</Label>
        <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 8 }}>
          {[
            { label: "Gastos Fijos", val: kpis.fijos, color: T.blue },
            { label: "Químicos / Insumos", val: kpis.vars, color: T.purple },
            { label: "Gasolina (campo)", val: kpis.gasolina, color: T.amber },
            { label: "Publicidad", val: kpis.pub, color: T.em },
            { label: "Mantenimiento + EPP", val: kpis.mant, color: T.textMuted },
          ].map(({ label, val, color }) => (
            <div key={label} style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 7, height: 7, borderRadius: 2, background: color, flexShrink: 0 }} />
              <div style={{ fontSize: 11, color: T.text, flex: 1 }}>{label}</div>
              <div style={{ flex: 2 }}><Bar pct={kpis.totalGastos > 0 ? (val / kpis.totalGastos) * 100 : 0} color={color} h={4} /></div>
              <div style={{ fontSize: 11, fontFamily: T.mono, color: T.textMuted, minWidth: 110, textAlign: "right" }}>{$MXN(val)} <span style={{ color: T.textFaint }}>({kpis.totalGastos > 0 ? ((val / kpis.totalGastos) * 100).toFixed(0) : 0}%)</span></div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

// ── CENTRO DE METAS ──
const CentroMetas = ({ metas, setMetas, kpis, rBar }) => {
  const [dragId, setDragId] = useState(null);
  const reserva = metas.find(m => m.bloqueante);
  const resPct = reserva ? clamp((reserva.ahorro / reserva.meta) * 100, 0, 100) : 100;
  const ordenadas = [...metas].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
  const handleDrop = useCallback((targetIdx) => {
    const srcIdx = ordenadas.findIndex(m => m.id === dragId);
    if (srcIdx === -1 || srcIdx === targetIdx) return;
    const arr = [...ordenadas]; const [moved] = arr.splice(srcIdx, 1); arr.splice(targetIdx, 0, moved);
    setMetas(arr.map((m, i) => ({ ...m, orden: i }))); setDragId(null);
  }, [dragId, ordenadas, setMetas]);
  const updateMeta = useCallback((u) => setMetas(p => p.map(m => m.id === u.id ? u : m)), [setMetas]);
  const deleteMeta = useCallback((id) => setMetas(p => p.filter(m => m.id !== id)), [setMetas]);
  const addMeta = () => setMetas(p => [...p, { id: `custom_${Date.now()}`, orden: p.length, nombre: "Nueva Meta", descripcion: "Describe el objetivo.", meta: 50000, ahorro: 0, categoria: "Inversión", prioridad: "baja", bloqueante: false, critica: false, color: T.blue, icono: "◇" }]);
  const proy = ordenadas.filter(m => !m.esFact).map(m => ({ ...m, ttg: calcTTG(m.meta, m.ahorro, kpis.util, rBar), pct: clamp((m.ahorro / m.meta) * 100, 0, 100), blob: !m.bloqueante && resPct < 50 }));

  return (
    <div>
      <Card style={{ marginBottom: 14 }} accent={resPct < 50 ? T.red : T.em}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <Label>Estado del Prerequisito Global — Fondo de Emergencia</Label>
          <span style={{ fontSize: 13, color: resPct < 50 ? T.red : T.em, fontFamily: T.mono }}>{resPct.toFixed(0)}%</span>
        </div>
        <Bar pct={resPct} color={resPct < 50 ? T.red : T.em} h={8} />
        {resPct < 50 && <Sub color={T.red} style={{ marginTop: 8 }}>🔒 Las metas de Inversión están bloqueadas hasta que el Fondo supere el 50%.</Sub>}
      </Card>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <Label>Metas activas ({metas.length}) — Arrastra para reordenar</Label>
        <Btn onClick={addMeta} color={T.em}>+ Nueva meta</Btn>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
        {ordenadas.map((meta, i) => (
          <MetaCard key={meta.id} meta={meta} kpis={kpis} resPct={resPct} rBar={rBar}
            onUpdate={updateMeta} onDelete={() => deleteMeta(meta.id)}
            onDragStart={() => setDragId(meta.id)} onDragOver={() => {}} onDrop={() => handleDrop(i)} />
        ))}
      </div>
      {kpis.util > 0 && (
        <Card>
          <Label>Proyecciones — T = (Meta − Ahorro) / R̄</Label>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
            {proy.map(m => (
              <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ width: 6, height: 6, borderRadius: "50%", background: m.color, flexShrink: 0 }} />
                <div style={{ fontSize: 12, color: T.text, minWidth: 180, fontFamily: T.sans }}>{m.nombre}</div>
                <div style={{ flex: 1 }}><Bar pct={m.pct} color={m.blob ? T.textFaint : m.color} h={4} /></div>
                <div style={{ fontSize: 12, fontFamily: T.mono, color: m.blob ? T.textFaint : T.textMuted, minWidth: 100, textAlign: "right" }}>{m.blob ? "Bloqueada" : m.pct >= 100 ? "¡Completada!" : fmtMeses(m.ttg)}</div>
              </div>
            ))}
          </div>
          <Sub style={{ marginTop: 10, borderTop: `1px solid ${T.border}`, paddingTop: 10 }}>R̄ = {$MXN(rBar)}/mes · Metas calculadas de forma independiente.</Sub>
        </Card>
      )}
    </div>
  );
};

// ── CONFIGURACIÓN ──
const Configuracion = ({ finanzas, setFinanzas, historial, setHistorial, kpis }) => {
  const [confirmReset, setConfirmReset] = useState(false);
  const vld = [
    { label: "Margen neto ≥ 28%", ok: kpis.margenNeto >= 28, val: $Pct(kpis.margenNeto), ref: "Objetivo bioseguridad Hermosillo" },
    { label: "Burn Rate < 75%", ok: kpis.burnPct < 75, val: $Pct(kpis.burnPct), ref: "Margen de seguridad operativa" },
    { label: "Margen bruto ≥ SIR", ok: kpis.margenBruto >= kpis.margen * 100, val: $Pct(kpis.margenBruto), ref: `Mínimo: ${$Pct(kpis.margen * 100)}` },
    { label: "Facturación > Punto Equilibrio", ok: kpis.ing >= kpis.puntoEquil, val: $MXN(kpis.ing), ref: `PE: ${$MXN(kpis.puntoEquil)}` },
    { label: "Utilidad > $6,000 MXN/mes", ok: kpis.util >= 6000, val: $MXN(kpis.util), ref: "Ritmo mínimo para metas" },
  ];
  return (
    <div>
      <Card style={{ marginBottom: 14 }}>
        <Label>Parámetros Financieros — Recalcula todo en tiempo real</Label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
          <InputNum label="Ingresos mensuales" value={finanzas.ingresos} onChange={v => setFinanzas(f => ({ ...f, ingresos: v }))} note="Facturación promedio mensual" />
          <InputNum label="Gastos Fijos" value={finanzas.gastosFijos} onChange={v => setFinanzas(f => ({ ...f, gastosFijos: v }))} note="Renta, luz, internet, nómina base" />
          <InputNum label="Químicos / Insumos" value={finanzas.gastosVariables} onChange={v => setFinanzas(f => ({ ...f, gastosVariables: v }))} note="Banda verde, repelentes" />
          <InputNum label="Gasolina campo" value={finanzas.gasolina} onChange={v => setFinanzas(f => ({ ...f, gasolina: v }))} note="~$140–190 MXN/servicio × servicios" />
          <InputNum label="Publicidad" value={finanzas.publicidad} onChange={v => setFinanzas(f => ({ ...f, publicidad: v }))} note="Facebook Ads, Google, referidos" />
          <InputNum label="Mantenimiento + EPP" value={finanzas.mantenimiento} onChange={v => setFinanzas(f => ({ ...f, mantenimiento: v }))} note="Herramienta, protección" />
        </div>
        <div style={{ marginTop: 14, borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
          <Label>Margen mínimo SIR</Label>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <input type="range" min="0.20" max="0.60" step="0.01" value={finanzas.margenMinimoSIR} onChange={e => setFinanzas(f => ({ ...f, margenMinimoSIR: sanitizeNum(e.target.value) }))} style={{ flex: 1, accentColor: T.em }} />
            <span style={{ fontSize: 14, fontFamily: T.mono, color: T.em, minWidth: 45 }}>{$Pct(kpis.margen * 100)}</span>
          </div>
        </div>
      </Card>
      <Card style={{ marginBottom: 14 }}>
        <Label>Costo laboral técnico — Actualiza el trigger de contratación</Label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
          <InputNum label="Salario neto" value={finanzas.costoTecnico.salario} onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, salario: v } }))} />
          <InputNum label="IMSS + INFONAVIT + SAR" value={finanzas.costoTecnico.imss} onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, imss: v } }))} />
          <InputNum label="EPP mensual" value={finanzas.costoTecnico.epp} onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, epp: v } }))} />
          <InputNum label="Insumos proporcionales" value={finanzas.costoTecnico.insumos} onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, insumos: v } }))} />
        </div>
        <div style={{ marginTop: 12, background: T.bg0, borderRadius: 7, padding: "10px 14px", display: "flex", justifyContent: "space-between" }}>
          <span style={{ fontSize: 12, color: T.textMuted }}>Total costo laboral mensual</span>
          <span style={{ fontSize: 14, color: T.em, fontFamily: T.mono }}>{$MXN(calcCostoTecnico(finanzas.costoTecnico))}</span>
        </div>
      </Card>
      <Card style={{ marginBottom: 14 }}>
        <Label>Historial de flujo — Últimos 3 meses (calcula R̄)</Label>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
          {historial.map((mes, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "100px 1fr 1fr", gap: 10, alignItems: "end" }}>
              <InputText label={i === 0 ? "Mes" : ""} value={mes.mes} onChange={v => setHistorial(h => h.map((m, j) => j === i ? { ...m, mes: v } : m))} />
              <InputNum label={i === 0 ? "Ingresos" : ""} value={mes.ingresos} onChange={v => setHistorial(h => h.map((m, j) => j === i ? { ...m, ingresos: v } : m))} />
              <InputNum label={i === 0 ? "Gastos totales" : ""} value={mes.gastos} onChange={v => setHistorial(h => h.map((m, j) => j === i ? { ...m, gastos: v } : m))} />
            </div>
          ))}
        </div>
      </Card>
      <Card style={{ marginBottom: 14 }}>
        <Label>Validación de Reglas Financieras SIR</Label>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          {vld.map(({ label, ok, val, ref }) => (
            <div key={label} style={{ display: "flex", alignItems: "center", gap: 12, background: ok ? T.emFaint : T.redFaint, border: `1px solid ${ok ? T.em : T.red}22`, borderRadius: 6, padding: "9px 12px" }}>
              <span style={{ color: ok ? T.em : T.red, fontFamily: T.mono, fontSize: 13, flexShrink: 0 }}>{ok ? "✓" : "✗"}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, color: T.text }}>{label}</div>
                <div style={{ fontSize: 10, color: T.textMuted }}>{ref}</div>
              </div>
              <div style={{ fontSize: 13, fontFamily: T.mono, color: ok ? T.em : T.red }}>{val}</div>
            </div>
          ))}
        </div>
      </Card>
      <Card>
        <Label>Gestión de datos</Label>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 8 }}>
          <Btn onClick={exportBackup} color={T.blue}>⬇ Exportar backup JSON</Btn>
          {confirmReset ? (
            <>
              <span style={{ fontSize: 11, color: T.red }}>¿Confirmar reset?</span>
              <Btn onClick={() => { Object.values(STORAGE_KEYS).forEach(k => localStorage.removeItem(k)); window.location.reload(); }} danger>Confirmar</Btn>
              <Btn onClick={() => setConfirmReset(false)}>Cancelar</Btn>
            </>
          ) : (
            <Btn onClick={() => { exportBackup(); setConfirmReset(true); }} danger>Reiniciar app</Btn>
          )}
        </div>
        <Sub style={{ marginTop: 8 }}>El backup se descarga antes de cualquier reset. Schema v{SCHEMA_VERSION}.</Sub>
      </Card>
    </div>
  );
};

// ── APP PRINCIPAL ──
export default function PlagawaySPA() {
  const [tab, setTab] = useState("dashboard");
  const [finanzas, setFinanzas] = useState(() => recall(STORAGE_KEYS.fin, DEF_FIN));
  const [metas, setMetas] = useState(() => recall(STORAGE_KEYS.metas, null) || DEF_METAS(DEF_FIN));
  const [historial, setHistorial] = useState(() => recall(STORAGE_KEYS.historial, DEF_HISTORIAL));

  useEffect(() => persist(STORAGE_KEYS.fin, finanzas), [finanzas]);
  useEffect(() => persist(STORAGE_KEYS.metas, metas), [metas]);
  useEffect(() => persist(STORAGE_KEYS.historial, historial), [historial]);

  const kpis = useMemo(() => calcKPIs(finanzas), [finanzas]);
  const rBar = useMemo(() => calcRBar(historial), [historial]);
  const sigma = useMemo(() => calcSigma(historial), [historial]);
  const alertas = useMemo(() => evalAlertas(kpis, metas), [kpis, metas]);

  const healthColor = kpis.margenNeto >= 25 ? T.em : kpis.margenNeto >= 15 ? T.amber : T.red;
  const healthLabel = kpis.margenNeto >= 25 ? "Salud: OK" : kpis.margenNeto >= 15 ? "Precaución" : "Riesgo crítico";
  const critCount = alertas.filter(a => a.nivel === "critico").length;

  const TABS = [
    { id: "dashboard", icon: "▣", label: "Dashboard" },
    { id: "metas", icon: "◈", label: "Centro de Metas" },
    { id: "config", icon: "◎", label: "Configuración" },
  ];

  return (
    <div style={{ fontFamily: T.sans, background: T.bg0, minHeight: "100vh", color: T.text, display: "flex", flexDirection: "column" }}>
      <div style={{ background: T.bg1, borderBottom: `1px solid ${T.border}`, padding: "0 24px", display: "flex", alignItems: "center", justifyContent: "space-between", height: 54, position: "sticky", top: 0, zIndex: 100 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 30, height: 30, background: T.emFaint, border: `1px solid ${T.em}55`, borderRadius: 7, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, color: T.em, fontWeight: 700 }}>P</div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>PLAGAWAY</div>
            <div style={{ fontSize: 8, color: T.textMuted, letterSpacing: "0.18em", fontFamily: T.mono }}>CONTROL FINANCIERO v4.0</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 3 }}>
          {TABS.map(({ id, icon, label }) => (
            <button key={id} onClick={() => setTab(id)} style={{ background: tab === id ? `${T.em}14` : "transparent", border: `1px solid ${tab === id ? T.em + "44" : "transparent"}`, color: tab === id ? T.em : T.textMuted, borderRadius: 6, padding: "5px 14px", fontSize: 12, cursor: "pointer", fontFamily: T.mono, display: "flex", alignItems: "center", gap: 6, transition: "all 0.15s" }}>
              <span>{icon}</span><span>{label}</span>
              {id === "dashboard" && critCount > 0 && (
                <span style={{ background: T.red, color: "#fff", borderRadius: "50%", width: 14, height: 14, fontSize: 8, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>{critCount}</span>
              )}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ fontSize: 10, color: healthColor, background: healthColor + "14", border: `1px solid ${healthColor}33`, borderRadius: 4, padding: "4px 10px", fontFamily: T.mono }}>● {healthLabel}</div>
          <div style={{ fontSize: 10, color: T.textMuted, fontFamily: T.mono }}>{$MXN(kpis.util)}/mes</div>
        </div>
      </div>

      <div style={{ flex: 1, overflowY: "auto" }}>
        <div style={{ maxWidth: 1080, margin: "0 auto", padding: "20px 20px 48px" }}>
          <div style={{ marginBottom: 18, borderBottom: `1px solid ${T.border}`, paddingBottom: 12 }}>
            <div style={{ fontSize: 9, color: T.textMuted, letterSpacing: "0.16em", fontFamily: T.mono, textTransform: "uppercase", marginBottom: 3 }}>Plagaway · {TABS.find(t => t.id === tab)?.label}</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: T.text }}>
              {tab === "dashboard" ? "Panel de Control Financiero" : tab === "metas" ? "Hoja de Ruta de Crecimiento" : "Configuración de Parámetros"}
            </div>
          </div>
          {tab === "dashboard" && <Dashboard kpis={kpis} finanzas={finanzas} metas={metas} alertas={alertas} rBar={rBar} sigma={sigma} />}
          {tab === "metas" && <CentroMetas metas={metas} setMetas={setMetas} kpis={kpis} rBar={rBar} />}
          {tab === "config" && <Configuracion finanzas={finanzas} setFinanzas={setFinanzas} historial={historial} setHistorial={setHistorial} kpis={kpis} />}
        </div>
      </div>

      <div style={{ background: T.bg1, borderTop: `1px solid ${T.border}`, padding: "5px 24px", display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono }}>PLAGAWAY ENGINE v4.0 · MXN · {new Date().toLocaleDateString("es-MX")}</span>
        <span style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono }}>PE: {$MXN(kpis.puntoEquil)}/mes · R̄: {$MXN(rBar)}/mes</span>
      </div>
    </div>
  );
}
