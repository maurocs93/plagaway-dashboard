// ╔══════════════════════════════════════════════════════════════╗
// ║  PLAGAWAY SPA v5.0 — PARTE 2 DE 4                           ║
// ║  Átomos UI · Gráfico SVG · Transacciones · Dashboard        ║
// ╚══════════════════════════════════════════════════════════════╝
//
// FIXES APLICADOS EN ESTA PARTE:
//  [FIX-04] Gráfico distingue real (sólido) vs proyección (punteado) + banda ±σ
//  [FIX-06] Sigma mostrado como ±$MXN
//  [FIX-07] SVG responsivo con preserveAspectRatio y overflow: hidden
//  [BUG-A]  resPct >= 50 (no 0.5)
//  [BUG-F]  Dashboard usa genInsightsCFO — sin duplicación con alertas
//  [BUG-G]  kpis memoizado por valores, no referencia
//  [NEW]    Sistema de transacciones completo (Bloque 3)
//  [NEW]    KPIs: Ingresos Recurrentes, Caja disponible, Utilidad real
//  [NEW]    Línea de tiempo de metas (Bloque 4.5)
//  [NEW]    Responsividad: 4col desktop → 2col tablet → 1col móvil

import { useState, useMemo, useCallback, useRef } from "react";
import {
  T, sanitizeNum, $MXN, $Pct, $Sigma, fmtMeses, fmtFecha, fmtFechaCorta,
  clamp, uid, mesActualISO, mesLabel,
  calcKPIs, calcRBar, calcSigma, calcConfiabilidadR, calcTTG, calcFechaProyectada,
  evalAlertas, genInsightsCFO, genFlujoDatos,
  CATS_INGRESO, CATS_EGRESO, STORAGE_KEYS, persist, recall,
} from "./engine.js";

// ─────────────────────────────────────────────────────────────
//  BREAKPOINTS — responsividad
// ─────────────────────────────────────────────────────────────
const useWindowWidth = () => {
  const [w, setW] = useState(() => typeof window !== "undefined" ? window.innerWidth : 1080);
  useState(() => {
    const handler = () => setW(window.innerWidth);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  });
  return w;
};

const BP = { tablet: 768, desktop: 1080 };

// ─────────────────────────────────────────────────────────────
//  ÁTOMOS UI
// ─────────────────────────────────────────────────────────────
export const Card = ({ children, style = {}, accent }) => (
  <div style={{
    background: T.bg2,
    border: `1px solid ${accent ? accent + "44" : T.border}`,
    borderRadius: 10,
    padding: "16px 18px",
    ...style,
  }}>{children}</div>
);

export const Label = ({ children, style = {} }) => (
  <div style={{
    fontSize: 9, color: T.textMuted, letterSpacing: "0.16em",
    textTransform: "uppercase", marginBottom: 5,
    fontFamily: T.mono, ...style,
  }}>{children}</div>
);

export const Num = ({ children, size = 21, color = T.text }) => (
  <div style={{ fontSize: size, fontFamily: T.mono, color, fontWeight: 500, lineHeight: 1.1 }}>
    {children}
  </div>
);

export const Sub = ({ children, color = T.textMuted, style = {} }) => (
  <div style={{ fontSize: 10, color, marginTop: 5, lineHeight: 1.4, ...style }}>{children}</div>
);

export const Bar = ({ pct, color, h = 5 }) => (
  <div style={{ height: h, background: T.bg0, borderRadius: h / 2, overflow: "hidden" }}>
    <div style={{
      height: "100%", width: `${clamp(pct, 0, 100)}%`,
      background: color, borderRadius: h / 2,
      transition: "width 0.6s cubic-bezier(.4,0,.2,1)",
    }} />
  </div>
);

export const Badge = ({ label, color }) => (
  <span style={{
    fontSize: 9, color,
    background: color + "18",
    border: `1px solid ${color}33`,
    borderRadius: 3, padding: "2px 7px",
    fontFamily: T.mono, letterSpacing: "0.1em",
    textTransform: "uppercase",
  }}>{label}</span>
);

export const Btn = ({ children, onClick, color = T.em, solid = false, danger = false, style = {} }) => {
  const c = danger ? T.red : color;
  return (
    <button onClick={onClick} style={{
      background: solid ? T.emDim : "transparent",
      border: `1px solid ${solid ? "transparent" : c + "44"}`,
      color: solid ? "#fff" : c,
      borderRadius: 5, padding: "5px 12px", fontSize: 11,
      cursor: "pointer", fontFamily: T.mono,
      transition: "all 0.15s", ...style,
    }}>{children}</button>
  );
};

export const InputNum = ({ label, value, onChange, note, style = {} }) => (
  <div style={style}>
    {label && <Label>{label}</Label>}
    <div style={{ position: "relative" }}>
      <span style={{
        position: "absolute", left: 9, top: "50%",
        transform: "translateY(-50%)", fontSize: 12,
        color: T.textMuted, fontFamily: T.mono,
      }}>$</span>
      <input
        type="number" min="0" value={value}
        onChange={e => onChange(sanitizeNum(e.target.value))}
        style={{
          width: "100%", boxSizing: "border-box",
          background: T.bg0, border: `1px solid ${T.border}`,
          borderRadius: 6, color: T.text, fontSize: 13,
          padding: "7px 10px 7px 22px",
          fontFamily: T.mono, outline: "none",
        }}
      />
    </div>
    {note && <div style={{ fontSize: 9, color: T.textFaint, marginTop: 3 }}>{note}</div>}
  </div>
);

export const InputText = ({ label, value, onChange, placeholder, style = {} }) => (
  <div style={style}>
    {label && <Label>{label}</Label>}
    <input
      type="text" value={value} placeholder={placeholder || ""}
      onChange={e => onChange(e.target.value)}
      style={{
        width: "100%", boxSizing: "border-box",
        background: T.bg0, border: `1px solid ${T.border}`,
        borderRadius: 6, color: T.text, fontSize: 13,
        padding: "7px 10px", fontFamily: T.mono, outline: "none",
      }}
    />
  </div>
);

export const Select = ({ label, value, onChange, options, style = {} }) => (
  <div style={style}>
    {label && <Label>{label}</Label>}
    <select
      value={value} onChange={e => onChange(e.target.value)}
      style={{
        width: "100%", background: T.bg0,
        border: `1px solid ${T.border}`, borderRadius: 6,
        color: T.text, fontSize: 13, padding: "7px 10px",
        fontFamily: T.mono, outline: "none",
      }}
    >
      {options.map(o => (
        <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>
      ))}
    </select>
  </div>
);

export const AlertaCard = ({ alerta }) => {
  const cfg = {
    critico: { color: T.red,   bg: T.redFaint,   icon: "!" },
    alerta:  { color: T.amber, bg: T.amberFaint,  icon: "△" },
    ok:      { color: T.em,    bg: T.emFaint,     icon: "✓" },
  }[alerta.nivel] || { color: T.textMuted, bg: T.bg3, icon: "·" };

  return (
    <div style={{
      background: cfg.bg,
      border: `1px solid ${cfg.color}22`,
      borderRadius: 8, padding: "10px 14px",
      display: "flex", gap: 11,
    }}>
      <span style={{ color: cfg.color, fontSize: 13, flexShrink: 0, fontFamily: T.mono, fontWeight: 600 }}>
        {cfg.icon}
      </span>
      <div>
        <div style={{ fontSize: 11, color: cfg.color, fontWeight: 600, marginBottom: 3 }}>{alerta.titulo}</div>
        <div style={{ fontSize: 11, color: cfg.color + "bb", lineHeight: 1.6 }}>{alerta.mensaje}</div>
      </div>
    </div>
  );
};

// KPI Card responsive
export const KpiCard = ({ label, value, sub, color, size = 21, flex = 1, accent }) => (
  <Card style={{ flex, minWidth: 0 }} accent={accent}>
    <Label>{label}</Label>
    <Num size={size} color={color || T.text}>{value}</Num>
    {sub && <Sub>{sub}</Sub>}
  </Card>
);

// ─────────────────────────────────────────────────────────────
//  GRÁFICO SVG RESPONSIVO
//  [FIX-07] preserveAspectRatio + contenedor fluido
//  [FIX-04] Línea sólida = real, punteada = proyección, banda ±σ
// ─────────────────────────────────────────────────────────────
export const FlujChart = ({ datos, isMobile }) => {
  const W = 620, H = isMobile ? 120 : 150;
  const pad = { t: 18, b: isMobile ? 24 : 28, l: 8, r: 8 };

  const all = [
    ...datos.map(d => d.ingresos),
    ...datos.map(d => d.gastos),
    ...datos.map(d => d.util),
    ...datos.map(d => d.sigmaUp || 0),
    ...datos.map(d => d.sigmaDown || 0),
    0,
  ];
  const maxVal = Math.max(...all, 1);
  const minVal = Math.min(...all, 0);
  const range  = maxVal - minVal || 1;

  const cx = (i) => pad.l + (i / (datos.length - 1)) * (W - pad.l - pad.r);
  const cy = (v) => pad.t + ((maxVal - v) / range) * (H - pad.t - pad.b);

  // Separar segmentos reales y proyectados para líneas distintas
  const reales     = datos.filter(d => d.esReal);
  const proyectados= datos.filter(d => !d.esReal);

  const ptsSegmento = (arr, key) =>
    arr.map(d => `${cx(datos.indexOf(d))},${cy(d[key])}`).join(" ");

  // Banda de confianza ±σ para segmento proyectado
  const bandaPath = () => {
    const proj = datos.filter(d => !d.esReal);
    if (proj.length < 2) return "";
    const topPts = proj.map(d => `${cx(datos.indexOf(d))},${cy(d.sigmaUp)}`).join(" L ");
    const botPts = [...proj].reverse().map(d => `${cx(datos.indexOf(d))},${cy(d.sigmaDown)}`).join(" L ");
    return `M ${topPts} L ${botPts} Z`;
  };

  // Índice de transición real → proyección
  const splitIdx = datos.findIndex(d => !d.esReal);

  return (
    <div style={{ width: "100%", overflow: "hidden" }}>
      <svg
        width="100%"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ display: "block" }}
      >
        {/* Línea cero */}
        <line
          x1={pad.l} y1={cy(0)} x2={W - pad.r} y2={cy(0)}
          stroke={T.border} strokeWidth="1" strokeDasharray="4 3"
        />

        {/* Banda de confianza ±σ (proyección) */}
        {bandaPath() && (
          <path d={bandaPath()} fill={T.amber} fillOpacity="0.06" />
        )}

        {/* Área bajo utilidad */}
        <path
          d={`M ${cx(0)} ${cy(0)} ${datos.map((d, i) => `L ${cx(i)} ${cy(d.util)}`).join(" ")} L ${cx(datos.length - 1)} ${cy(0)} Z`}
          fill={T.em} fillOpacity="0.06"
        />

        {/* Líneas reales (sólidas) */}
        {reales.length >= 2 && (
          <>
            <polyline
              points={ptsSegmento(reales, "gastos")}
              fill="none" stroke={T.red} strokeWidth="2" strokeOpacity="0.7"
            />
            <polyline
              points={ptsSegmento(reales, "ingresos")}
              fill="none" stroke={T.em} strokeWidth="2.5"
            />
          </>
        )}

        {/* Líneas proyectadas (punteadas) */}
        {proyectados.length >= 2 && (
          <>
            <polyline
              points={ptsSegmento(proyectados, "gastos")}
              fill="none" stroke={T.red} strokeWidth="1.5"
              strokeOpacity="0.5" strokeDasharray="5 3"
            />
            <polyline
              points={ptsSegmento(proyectados, "ingresos")}
              fill="none" stroke={T.em} strokeWidth="1.5"
              strokeDasharray="5 3"
            />
          </>
        )}

        {/* Línea de unión en el splitIdx */}
        {splitIdx > 0 && splitIdx < datos.length && (
          <line
            x1={cx(splitIdx - 1)} y1={cy(datos[splitIdx - 1].ingresos)}
            x2={cx(splitIdx)} y2={cy(datos[splitIdx].ingresos)}
            stroke={T.em} strokeWidth="1.5" strokeDasharray="3 3"
          />
        )}

        {/* Utilidad punteada completa */}
        <polyline
          points={datos.map((d, i) => `${cx(i)},${cy(d.util)}`).join(" ")}
          fill="none" stroke={T.amber} strokeWidth="1.5" strokeDasharray="4 2"
        />

        {/* Puntos en datos reales */}
        {datos.map((d, i) => d.esReal && (
          <circle key={i} cx={cx(i)} cy={cy(d.ingresos)} r="3" fill={T.em} />
        ))}

        {/* Etiquetas de meses */}
        {datos.map((d, i) => {
          const mostrar = isMobile ? i % 3 === 0 : true;
          return mostrar ? (
            <text
              key={i} x={cx(i)} y={H - (isMobile ? 4 : 5)}
              textAnchor="middle" fontSize={isMobile ? "7" : "8"}
              fill={d.esReal ? T.textMuted : T.textFaint}
              fontFamily="monospace"
            >{d.mes}</text>
          ) : null;
        })}

        {/* Leyenda */}
        {!isMobile && [
          ["Ingresos reales", T.em, false],
          ["Proyección", T.em, true],
          ["Gastos", T.red, false],
          ["Utilidad", T.amber, true],
        ].map(([label, color, dashed], i) => (
          <g key={label} transform={`translate(${8 + i * 88}, ${pad.t - 6})`}>
            <line
              x1="0" y1="5" x2="16" y2="5"
              stroke={color} strokeWidth="1.8"
              strokeDasharray={dashed ? "4 2" : "0"}
            />
            <text x="19" y="9" fontSize="8" fill={color} fontFamily="monospace">{label}</text>
          </g>
        ))}
      </svg>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
//  LÍNEA DE TIEMPO DE METAS
//  [NEW] Bloque 4.5 — vista horizontal compacta
// ─────────────────────────────────────────────────────────────
export const LineaTiempoMetas = ({ metas, kpis, rBar }) => {
  const conFecha = metas
    .filter(m => !m.completada && !m.esFact)
    .map(m => {
      const ttg  = calcTTG(m.meta, m.ahorro, kpis.util, rBar);
      const fecha = m.fechaObjetivo || calcFechaProyectada(ttg);
      return { ...m, ttg, fecha };
    })
    .filter(m => m.fecha)
    .sort((a, b) => (a.fecha || "").localeCompare(b.fecha || ""));

  if (conFecha.length === 0) return null;

  return (
    <Card style={{ marginBottom: 14, overflowX: "auto" }}>
      <Label>Línea de tiempo — metas por fecha proyectada</Label>
      <div style={{ display: "flex", gap: 0, marginTop: 12, position: "relative", minWidth: conFecha.length * 120 }}>
        {/* Línea base */}
        <div style={{
          position: "absolute", top: 18, left: 0, right: 0,
          height: 1, background: T.border,
        }} />
        {conFecha.map((m, i) => (
          <div key={m.id} style={{
            flex: 1, display: "flex", flexDirection: "column",
            alignItems: "center", position: "relative", minWidth: 110,
          }}>
            {/* Nodo */}
            <div style={{
              width: 10, height: 10, borderRadius: "50%",
              background: m.color, border: `2px solid ${T.bg2}`,
              zIndex: 1, marginBottom: 8,
            }} />
            {/* Fecha */}
            <div style={{ fontSize: 9, color: T.textMuted, fontFamily: T.mono, marginBottom: 3 }}>
              {m.fechaObjetivo ? `Objetivo: ${fmtFechaCorta(m.fechaObjetivo + "-01")}` : fmtFechaCorta(m.fecha + "-01")}
            </div>
            {/* Nombre */}
            <div style={{
              fontSize: 10, color: m.color, textAlign: "center",
              lineHeight: 1.3, maxWidth: 100,
            }}>{m.nombre}</div>
            {/* Tiempo */}
            <div style={{ fontSize: 9, color: T.textFaint, marginTop: 2, fontFamily: T.mono }}>
              {fmtMeses(m.ttg)}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};

// ─────────────────────────────────────────────────────────────
//  SISTEMA DE TRANSACCIONES
//  [NEW] Bloque 3 completo
// ─────────────────────────────────────────────────────────────
const FORM_TX_VACIO = {
  fecha: new Date().toISOString().slice(0, 10),
  descripcion: "",
  categoria: CATS_INGRESO[0],
  monto: "",
  tipo: "ingreso",
  cliente: "",
  origen: "manual",
};

export const Transacciones = ({ transacciones, setTransacciones }) => {
  const [mesVista, setMesVista] = useState(mesActualISO);
  const [form, setForm] = useState(FORM_TX_VACIO);
  const [mostrarForm, setMostrarForm] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const txMes = useMemo(() =>
    transacciones.filter(t => t.fecha?.startsWith(mesVista)),
    [transacciones, mesVista]
  );

  const totales = useMemo(() => {
    const ingresos = txMes.filter(t => t.tipo === "ingreso").reduce((s, t) => s + sanitizeNum(t.monto), 0);
    const egresos  = txMes.filter(t => t.tipo === "egreso").reduce((s, t) => s + sanitizeNum(t.monto), 0);
    const polizas  = txMes.filter(t => t.tipo === "ingreso" && t.categoria === "Póliza Recurrente")
      .reduce((s, t) => s + sanitizeNum(t.monto), 0);
    return { ingresos, egresos, balance: ingresos - egresos, polizas };
  }, [txMes]);

  const pctPolizas = totales.ingresos > 0
    ? (totales.polizas / totales.ingresos) * 100 : 0;

  const colorRecurrente = pctPolizas >= 60 ? T.em : pctPolizas >= 40 ? T.amber : T.red;

  // Subtotales por categoría
  const porCategoria = useMemo(() => {
    const map = {};
    txMes.forEach(t => {
      const k = `${t.tipo}:${t.categoria}`;
      map[k] = (map[k] || 0) + sanitizeNum(t.monto);
    });
    return map;
  }, [txMes]);

  // Lista de meses con transacciones para el selector
  const mesesDisponibles = useMemo(() => {
    const set = new Set(transacciones.map(t => t.fecha?.slice(0, 7)).filter(Boolean));
    const actual = mesActualISO();
    set.add(actual);
    return [...set].sort().reverse();
  }, [transacciones]);

  const agregarTx = () => {
    if (!form.descripcion || !form.monto) return;
    const nueva = {
      ...form,
      id: uid(),
      monto: sanitizeNum(form.monto),
      creadaEn: new Date().toISOString(),
    };
    setTransacciones(prev => [...prev, nueva]);
    setForm({ ...FORM_TX_VACIO, tipo: form.tipo, categoria: form.categoria });
    setMostrarForm(false);
  };

  const eliminarTx = (id) => {
    setTransacciones(prev => prev.filter(t => t.id !== id));
    setConfirmDelete(null);
  };

  const catOpts = form.tipo === "ingreso" ? CATS_INGRESO : CATS_EGRESO;

  return (
    <div>
      {/* Header con selector de mes */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div>
          <Label>Registro de transacciones</Label>
          <Select
            value={mesVista}
            onChange={setMesVista}
            options={mesesDisponibles.map(m => ({ value: m, label: mesLabel(m) }))}
            style={{ marginTop: 4 }}
          />
        </div>
        <Btn onClick={() => setMostrarForm(!mostrarForm)} color={T.em}>
          {mostrarForm ? "× Cancelar" : "+ Nueva transacción"}
        </Btn>
      </div>

      {/* Resumen del mes */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 14 }}>
        <Card>
          <Label>Ingresos del mes</Label>
          <Num color={T.em}>{$MXN(totales.ingresos)}</Num>
          <Sub>{txMes.filter(t => t.tipo === "ingreso").length} transacciones</Sub>
        </Card>
        <Card>
          <Label>Egresos del mes</Label>
          <Num color={T.red}>{$MXN(totales.egresos)}</Num>
          <Sub>{txMes.filter(t => t.tipo === "egreso").length} transacciones</Sub>
        </Card>
        <Card accent={totales.balance >= 0 ? T.em : T.red}>
          <Label>Balance real del mes</Label>
          <Num color={totales.balance >= 0 ? T.em : T.red}>{$MXN(totales.balance)}</Num>
          <Sub>{totales.balance >= 0 ? "Mes positivo" : "Mes en negativo"}</Sub>
        </Card>
      </div>

      {/* KPI Ingresos Recurrentes */}
      {totales.ingresos > 0 && (
        <Card style={{ marginBottom: 14 }} accent={colorRecurrente}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <Label>Ingresos recurrentes (pólizas) vs total</Label>
            <span style={{ fontSize: 14, color: colorRecurrente, fontFamily: T.mono, fontWeight: 500 }}>
              {pctPolizas.toFixed(0)}%
            </span>
          </div>
          <Bar pct={pctPolizas} color={colorRecurrente} h={6} />
          <Sub color={colorRecurrente} style={{ marginTop: 6 }}>
            {$MXN(totales.polizas)} en pólizas · Objetivo ≥ 60% para estabilidad
          </Sub>
        </Card>
      )}

      {/* Formulario nueva transacción */}
      {mostrarForm && (
        <Card style={{ marginBottom: 14 }} accent={T.em}>
          <Label>Nueva transacción</Label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 10 }}>
            {/* Tipo */}
            <div>
              <Label>Tipo</Label>
              <div style={{ display: "flex", gap: 8 }}>
                {["ingreso", "egreso"].map(tipo => (
                  <button
                    key={tipo} onClick={() => setForm(f => ({
                      ...f, tipo,
                      categoria: tipo === "ingreso" ? CATS_INGRESO[0] : CATS_EGRESO[0],
                    }))}
                    style={{
                      flex: 1, padding: "6px", borderRadius: 5, cursor: "pointer",
                      border: `1px solid ${form.tipo === tipo ? (tipo === "ingreso" ? T.em : T.red) + "66" : T.border}`,
                      background: form.tipo === tipo ? (tipo === "ingreso" ? T.emFaint : T.redFaint) : "transparent",
                      color: form.tipo === tipo ? (tipo === "ingreso" ? T.em : T.red) : T.textMuted,
                      fontSize: 11, fontFamily: T.mono, textTransform: "capitalize",
                    }}
                  >{tipo}</button>
                ))}
              </div>
            </div>

            {/* Fecha */}
            <div>
              <Label>Fecha</Label>
              <input
                type="date" value={form.fecha}
                onChange={e => setForm(f => ({ ...f, fecha: e.target.value }))}
                style={{
                  width: "100%", boxSizing: "border-box",
                  background: T.bg0, border: `1px solid ${T.border}`,
                  borderRadius: 6, color: T.text, fontSize: 13,
                  padding: "7px 10px", fontFamily: T.mono, outline: "none",
                }}
              />
            </div>

            {/* Categoría */}
            <Select
              label="Categoría"
              value={form.categoria}
              onChange={v => setForm(f => ({ ...f, categoria: v }))}
              options={catOpts}
            />

            {/* Monto */}
            <InputNum
              label="Monto (MXN)"
              value={form.monto}
              onChange={v => setForm(f => ({ ...f, monto: v }))}
            />

            {/* Descripción */}
            <InputText
              label="Descripción"
              value={form.descripcion}
              onChange={v => setForm(f => ({ ...f, descripcion: v }))}
              placeholder="Ej: Póliza mensual Casa García"
              style={{ gridColumn: "span 2" }}
            />

            {/* Cliente (opcional) */}
            <InputText
              label="Cliente (opcional)"
              value={form.cliente}
              onChange={v => setForm(f => ({ ...f, cliente: v }))}
              placeholder="Nombre del cliente"
            />

            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <Btn onClick={agregarTx} solid style={{ width: "100%" }}>
                ✓ Agregar transacción
              </Btn>
            </div>
          </div>
        </Card>
      )}

      {/* Lista de transacciones del mes */}
      {txMes.length === 0 ? (
        <div style={{
          textAlign: "center", padding: "32px 0",
          color: T.textFaint, fontSize: 13,
        }}>
          No hay transacciones en {mesLabel(mesVista)}.
          <br />
          <span style={{ fontSize: 11 }}>Haz clic en "+ Nueva transacción" para comenzar a registrar.</span>
        </div>
      ) : (
        <div>
          {/* Subtotales por categoría */}
          <Card style={{ marginBottom: 10 }}>
            <Label>Subtotales por categoría — {mesLabel(mesVista)}</Label>
            <div style={{ display: "flex", flexDirection: "column", gap: 5, marginTop: 8 }}>
              {Object.entries(porCategoria)
                .sort((a, b) => b[1] - a[1])
                .map(([k, monto]) => {
                  const [tipo, cat] = k.split(":");
                  const color = tipo === "ingreso" ? T.em : T.red;
                  return (
                    <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ width: 6, height: 6, borderRadius: "50%", background: color }} />
                        <span style={{ fontSize: 11, color: T.textMuted }}>{cat}</span>
                      </div>
                      <span style={{ fontSize: 11, fontFamily: T.mono, color }}>{$MXN(monto)}</span>
                    </div>
                  );
                })
              }
            </div>
          </Card>

          {/* Filas de transacciones */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {txMes
              .sort((a, b) => b.fecha.localeCompare(a.fecha))
              .map(tx => (
                <div
                  key={tx.id}
                  style={{
                    background: T.bg2,
                    border: `1px solid ${T.border}`,
                    borderRadius: 7, padding: "10px 14px",
                    display: "flex", justifyContent: "space-between",
                    alignItems: "center", gap: 10,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                    <div style={{
                      width: 6, height: 6, borderRadius: "50%", flexShrink: 0,
                      background: tx.tipo === "ingreso" ? T.em : T.red,
                    }} />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {tx.descripcion}
                      </div>
                      <div style={{ fontSize: 10, color: T.textMuted, marginTop: 2 }}>
                        {tx.fecha} · {tx.categoria}
                        {tx.cliente && ` · ${tx.cliente}`}
                        {tx.origen !== "manual" && ` · via ${tx.origen}`}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                    <span style={{
                      fontSize: 13, fontFamily: T.mono, fontWeight: 500,
                      color: tx.tipo === "ingreso" ? T.em : T.red,
                    }}>
                      {tx.tipo === "ingreso" ? "+" : "-"}{$MXN(tx.monto)}
                    </span>
                    {confirmDelete === tx.id ? (
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <span style={{ fontSize: 10, color: T.red }}>¿Eliminar?</span>
                        <Btn onClick={() => eliminarTx(tx.id)} danger style={{ padding: "3px 8px", fontSize: 10 }}>Sí</Btn>
                        <Btn onClick={() => setConfirmDelete(null)} style={{ padding: "3px 8px", fontSize: 10 }}>No</Btn>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDelete(tx.id)}
                        style={{
                          background: "transparent", border: "none",
                          color: T.textFaint, cursor: "pointer",
                          fontSize: 14, padding: "0 4px",
                        }}
                      >×</button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
//  DASHBOARD PRINCIPAL
//  [BUG-F FIX] Sin duplicación alertas/insights
//  [NEW] KPIs: Recurrentes, Caja disponible, Utilidad real
// ─────────────────────────────────────────────────────────────
export const Dashboard = ({
  kpis, finanzas, metas, alertas, rBar, sigma,
  historial, transacciones, activos,
}) => {
  const w = useWindowWidth();
  const isMobile = w < BP.tablet;
  const isTablet = w >= BP.tablet && w < BP.desktop;

  const cols = isMobile ? 1 : isTablet ? 2 : 4;
  const gridStyle = { display: "grid", gridTemplateColumns: `repeat(${cols}, 1fr)`, gap: 10, marginBottom: 10 };

  const flujo = useMemo(() => genFlujoDatos(kpis, historial), [kpis, historial]);
  const insights = useMemo(
    () => genInsightsCFO(kpis, metas, historial, transacciones),
    [kpis, metas, historial, transacciones]
  );

  // [BUG-A FIX] resPct >= 50
  const reserva = metas.find(m => m.bloqueante);
  const resPct  = reserva ? clamp((reserva.ahorro / reserva.meta) * 100, 0, 100) : 100;

  const confR = calcConfiabilidadR(rBar, sigma);

  // KPIs de transacciones del mes actual
  const txMesActual = useMemo(() => {
    const mes = mesActualISO();
    return transacciones.filter(t => t.fecha?.startsWith(mes));
  }, [transacciones]);

  const kpisReales = useMemo(() => {
    if (txMesActual.length === 0) return null;
    return calcKPIs(finanzas, txMesActual);
  }, [txMesActual, finanzas]);

  const totalReservasActivos = useMemo(() =>
    activos.reduce((s, a) => {
      const cr = sanitizeNum(a.costoReposicion);
      const vu = sanitizeNum(a.vidaUtilMeses, 1);
      const sp = sanitizeNum(a.serviciosPorMes, 1);
      return s + (cr / (vu * sp)) * sp;
    }, 0),
  [activos]);

  const utilidadReal = kpis.util - totalReservasActivos;

  const lvlColors = { ok: T.em, alerta: T.amber, critico: T.red };
  const lvlBg     = { ok: T.emFaint, alerta: T.amberFaint, critico: T.redFaint };

  return (
    <div>
      {/* Alertas activas */}
      {alertas.length > 0 && (
        <div style={{ marginBottom: 16, display: "flex", flexDirection: "column", gap: 8 }}>
          {alertas.map(a => <AlertaCard key={a.id} alerta={a} />)}
        </div>
      )}

      {/* Indicador de datos reales */}
      {kpisReales && (
        <div style={{
          background: T.emFaint, border: `1px solid ${T.em}33`,
          borderRadius: 7, padding: "7px 14px", marginBottom: 12,
          fontSize: 11, color: T.em, display: "flex", alignItems: "center", gap: 8,
        }}>
          <span>●</span>
          Mostrando datos reales del mes actual ({transacciones.filter(t => t.fecha?.startsWith(mesActualISO())).length} transacciones registradas).
          Los KPIs usan cifras reales, no los parámetros de Configuración.
        </div>
      )}

      {/* Línea de tiempo de metas */}
      <LineaTiempoMetas metas={metas} kpis={kpis} rBar={rBar} />

      {/* KPIs fila 1 */}
      <div style={gridStyle}>
        <KpiCard
          label="Ingresos mensuales"
          value={$MXN(kpis.ing)}
          sub={kpis.usandoReales ? "Datos reales del mes" : "Parámetros de configuración"}
          color={T.em}
        />
        <KpiCard
          label="Gastos operativos"
          value={$MXN(kpis.totalGastos)}
          sub={`${$Pct(kpis.burnPct)} de ingresos`}
          color={kpis.burnPct > 80 ? T.red : T.textMuted}
        />
        <KpiCard
          label="Utilidad neta / EBITDA"
          value={$MXN(kpis.ebitda)}
          sub={`Margen: ${$Pct(kpis.margenNeto)}`}
          color={kpis.ebitda > 0 ? T.em : T.red}
        />
        <KpiCard
          label="Burn Rate mensual"
          value={$MXN(kpis.burnRate)}
          sub={kpis.burnPct > 80 ? "⚠ Zona de riesgo" : "Dentro de rango"}
          color={kpis.burnPct > 80 ? T.red : T.textMuted}
        />
      </div>

      {/* KPIs fila 2 */}
      <div style={{ ...gridStyle, marginBottom: 14 }}>
        <KpiCard
          label="Punto de Equilibrio"
          value={$MXN(kpis.puntoEquil)}
          sub="Facturación mínima/mes"
          color={kpis.ing < kpis.puntoEquil ? T.red : T.textMuted}
          size={17}
        />
        <KpiCard
          label="R̄ promedio móvil"
          value={$MXN(rBar)}
          sub={`${$Sigma(sigma)} · confiabilidad ${confR.toFixed(0)}%`} // [FIX-06]
          color={rBar > 0 ? T.blue : T.red}
          size={17}
        />
        {/* [NEW] KPI Ingresos Recurrentes */}
        <KpiCard
          label="Ingresos recurrentes"
          value={kpis.usandoReales ? $MXN(kpis.ingresosPol) : "—"}
          sub={kpis.usandoReales
            ? `${$Pct(kpis.pctRecurrente)} del total · ${kpis.pctRecurrente >= 60 ? "Saludable" : "Mejorar"}`
            : "Registra transacciones para ver"}
          color={kpis.usandoReales
            ? (kpis.pctRecurrente >= 60 ? T.em : kpis.pctRecurrente >= 40 ? T.amber : T.red)
            : T.textFaint}
          size={17}
          accent={kpis.usandoReales && kpis.pctRecurrente < 40 ? T.red : undefined}
        />
        {/* [NEW] Fondo de emergencia con fix resPct >= 50 [BUG-A] */}
        <KpiCard
          label="Fondo de emergencia"
          value={`${resPct.toFixed(0)}%`}
          sub={`${$MXN(reserva?.ahorro || 0)} / ${$MXN(reserva?.meta || 0)}`}
          color={resPct >= 50 ? T.em : T.red}
          size={17}
        />
      </div>

      {/* KPIs fila 3 — utilidad real y caja */}
      {(totalReservasActivos > 0 || kpis.usandoReales) && (
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, marginBottom: 14 }}>
          {totalReservasActivos > 0 && (
            <KpiCard
              label="Utilidad real disponible"
              value={$MXN(utilidadReal)}
              sub={`Utilidad neta − reservas activos (${$MXN(totalReservasActivos)}/mes)`}
              color={utilidadReal > 0 ? T.em : T.red}
              size={17}
            />
          )}
          {kpis.usandoReales && (
            <KpiCard
              label="Caja disponible (mes actual)"
              value={$MXN(kpis.ing - kpis.totalGastos)}
              sub="Cobrado − pagado en transacciones reales"
              color={(kpis.ing - kpis.totalGastos) > 0 ? T.em : T.red}
              size={17}
            />
          )}
        </div>
      )}

      {/* Gráfico + Insights */}
      <div style={{
        display: "grid",
        gridTemplateColumns: isMobile ? "1fr" : "3fr 2fr",
        gap: 12, marginBottom: 12,
      }}>
        <Card>
          <Label>
            Flujo de caja — 12 meses · línea sólida = datos reales · punteada = proyección
          </Label>
          <FlujChart datos={flujo} isMobile={isMobile} />
          <Sub style={{ marginTop: 8 }}>
            Estacionalidad Sonora: pico Jun–Ago (+30–35%), valle Nov–Ene (−18–25%).
            La banda sombreada representa ±σ de variabilidad histórica.
          </Sub>
        </Card>
        <Card>
          <Label>Insights del CFO Auditor</Label>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {insights.map((obs, i) => (
              <div
                key={i}
                style={{
                  background: lvlBg[obs.lvl],
                  border: `1px solid ${lvlColors[obs.lvl]}22`,
                  borderRadius: 7, padding: "9px 12px",
                  display: "flex", gap: 10,
                }}
              >
                <span style={{ color: lvlColors[obs.lvl], fontSize: 12, flexShrink: 0, fontFamily: T.mono }}>
                  {{ ok: "✓", alerta: "△", critico: "!" }[obs.lvl]}
                </span>
                <span style={{ fontSize: 10, color: lvlColors[obs.lvl] + "cc", lineHeight: 1.6 }}>
                  {obs.txt}
                </span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Desglose de costos */}
      <Card>
        <Label>Desglose de costos operativos</Label>
        <div style={{ display: "flex", flexDirection: "column", gap: 7, marginTop: 8 }}>
          {[
            { label: "Gastos Fijos",          val: kpis.fijos,    color: T.blue },
            { label: "Químicos / Insumos",     val: kpis.vars,     color: T.purple },
            { label: "Gasolina (campo)",        val: kpis.gasolina, color: T.amber },
            { label: "Publicidad",             val: kpis.pub,      color: T.em },
            { label: "Mantenimiento + EPP",    val: kpis.mant,     color: T.textMuted },
          ].map(({ label, val, color }) => (
            <div key={label} style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 7, height: 7, borderRadius: 2, background: color, flexShrink: 0 }} />
              <div style={{ fontSize: 11, color: T.text, flex: 1 }}>{label}</div>
              <div style={{ flex: 2 }}>
                <Bar pct={kpis.totalGastos > 0 ? (val / kpis.totalGastos) * 100 : 0} color={color} h={4} />
              </div>
              <div style={{ fontSize: 11, fontFamily: T.mono, color: T.textMuted, minWidth: isMobile ? 80 : 110, textAlign: "right" }}>
                {$MXN(val)}
                {!isMobile && <span style={{ color: T.textFaint }}> ({kpis.totalGastos > 0 ? ((val / kpis.totalGastos) * 100).toFixed(0) : 0}%)</span>}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
//  FIN PARTE 2
//  Siguiente: Parte 3 — MetaCard · CentroMetas con Etapas · Módulo de Reservas
// ─────────────────────────────────────────────────────────────
