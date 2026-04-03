// ╔══════════════════════════════════════════════════════════════╗
// ║  PLAGAWAY — Módulo: Distribuidor de Servicio                 ║
// ║  Ingresa un servicio → ve cómo dividir el ingreso           ║
// ║  entre metas, operación y utilidad libre                     ║
// ╚══════════════════════════════════════════════════════════════╝
//
// INTEGRACIÓN:
//  1. Copia este archivo a src/distribuidor.jsx
//  2. En PlagawaySPA.jsx agrega el tab "distribuidor"
//  3. Importa: import { Distribuidor } from "./distribuidor.jsx";
//  4. Renderiza: {tab === "distribuidor" && <Distribuidor ... />}
//
// PROPS REQUERIDAS:
//  metas           — estado global de metas
//  kpis            — KPIs calculados
//  setTransacciones — para registrar cuando el usuario confirme

import { useState, useMemo, useCallback } from "react";
import {
  T, sanitizeNum, $MXN, $Pct, clamp, uid, mesActualISO,
  calcTTG, calcRBar,
} from "./engine.js";
import { Card, Label, Num, Sub, Bar, Badge, Btn } from "./components.jsx";

// ─────────────────────────────────────────────────────────────
//  LÓGICA DE RECOMENDACIÓN
//  El sistema sugiere % basándose en qué tan lejos está cada meta
//  y qué prioridad tiene. Metas más urgentes reciben más %.
// ─────────────────────────────────────────────────────────────
const calcPctRecomendado = (meta, kpis, rBar) => {
  if (meta.completada || meta.esFact) return 0;

  const pct     = clamp((meta.ahorro / meta.meta) * 100, 0, 100);
  const faltante= Math.max(meta.meta - meta.ahorro, 0);
  const ttg     = calcTTG(meta.meta, meta.ahorro, kpis.util, rBar);

  // Base según prioridad
  const basePrio = { "crítica": 20, "alta": 12, "baja": 5 }[meta.prioridad] || 8;

  // Urgencia: si le falta poco, más % para cerrarla rápido
  let urgencia = 0;
  if (pct >= 80) urgencia = 8;       // casi lista — empujar fuerte
  else if (pct >= 50) urgencia = 4;  // a la mitad — ritmo normal
  else if (ttg < 3) urgencia = 6;    // menos de 3 meses — acelerar
  else if (ttg > 24) urgencia = -3;  // muy lejana — reducir presión

  // Metas bloqueantes (Fondo de Emergencia) siempre prioridad máxima
  const bonusBloqueante = meta.bloqueante ? 10 : 0;

  return Math.max(Math.round(basePrio + urgencia + bonusBloqueante), 2);
};

// Genera la razón textual de la recomendación
const genRazon = (meta, kpis, rBar) => {
  const pct = clamp((meta.ahorro / meta.meta) * 100, 0, 100);
  const ttg = calcTTG(meta.meta, meta.ahorro, kpis.util, rBar);

  if (meta.bloqueante && pct < 50) return "Prerequisito bloqueante — prioridad máxima hasta el 50%";
  if (pct >= 80) return `Al ${pct.toFixed(0)}% — empuja fuerte para cerrarla pronto`;
  if (pct >= 50) return `A la mitad — ritmo constante recomendado`;
  if (ttg < 3)   return `Menos de 3 meses para completarla — acelerar ahora`;
  if (ttg > 24)  return `Meta a largo plazo — aportación pequeña pero constante`;
  return `${pct.toFixed(0)}% completada · ${ttg.toFixed(1)} meses estimados`;
};

// ─────────────────────────────────────────────────────────────
//  COMPONENTE PRINCIPAL
// ─────────────────────────────────────────────────────────────
export const Distribuidor = ({ metas, kpis, setTransacciones }) => {
  const rBar = useMemo(() => {
    // Usa utilidad mensual como proxy de R̄ si no hay historial
    return kpis.util > 0 ? kpis.util : 0;
  }, [kpis.util]);

  // ── Estado del formulario ──
  const [monto,       setMonto]       = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [cliente,     setCliente]     = useState("");
  const [categoria,   setCategoria]   = useState("Servicio Único");
  const [fecha,       setFecha]       = useState(new Date().toISOString().slice(0, 10));

  // ── Metas elegibles (activas, no esFact, no completadas) ──
  const metasElegibles = useMemo(() =>
    metas.filter(m => !m.completada && !m.esFact)
      .sort((a, b) => {
        // Orden: bloqueantes primero, luego por prioridad
        if (a.bloqueante && !b.bloqueante) return -1;
        if (!a.bloqueante && b.bloqueante) return 1;
        const pOrder = { "crítica": 0, "alta": 1, "baja": 2 };
        return (pOrder[a.prioridad] ?? 3) - (pOrder[b.prioridad] ?? 3);
      }),
  [metas]);

  // ── Selección y porcentajes ──
  const [seleccion, setSeleccion] = useState(() => {
    // Por defecto: todas las metas críticas y altas seleccionadas
    const sel = {};
    metasElegibles.forEach(m => {
      sel[m.id] = m.prioridad === "crítica" || m.prioridad === "alta";
    });
    return sel;
  });

  const [porcentajes, setPorcentajes] = useState(() => {
    const pcts = {};
    metasElegibles.forEach(m => { pcts[m.id] = 0; }); // se calculan abajo
    return pcts;
  });

  // ── Calcular porcentajes recomendados ──
  const recomendaciones = useMemo(() =>
    Object.fromEntries(
      metasElegibles.map(m => [m.id, calcPctRecomendado(m, kpis, rBar)])
    ),
  [metasElegibles, kpis, rBar]);

  // Aplicar recomendaciones como punto de partida cuando cambia la selección
  const aplicarRecomendados = useCallback(() => {
    const nuevos = { ...porcentajes };
    metasElegibles.forEach(m => {
      nuevos[m.id] = seleccion[m.id] ? recomendaciones[m.id] : 0;
    });
    setPorcentajes(nuevos);
  }, [metasElegibles, seleccion, recomendaciones, porcentajes]);

  // ── Cálculos de distribución ──
  const montoNum = sanitizeNum(monto);

  const distribucion = useMemo(() => {
    if (montoNum <= 0) return [];
    return metasElegibles
      .filter(m => seleccion[m.id])
      .map(m => {
        const pct    = sanitizeNum(porcentajes[m.id] || recomendaciones[m.id]);
        const monto$ = Math.round((montoNum * pct) / 100);
        const pctMeta= clamp(((m.ahorro + monto$) / m.meta) * 100, 0, 100);
        const nuevo  = Math.min(m.ahorro + monto$, m.meta);
        return { ...m, pct, monto: monto$, nuevoAhorro: nuevo, nuevoPctMeta: pctMeta };
      })
      .filter(d => d.pct > 0);
  }, [montoNum, metasElegibles, seleccion, porcentajes, recomendaciones]);

  const totalAsignado = distribucion.reduce((s, d) => s + d.pct, 0);
  const montoAsignado = distribucion.reduce((s, d) => s + d.monto, 0);
  const montoLibre    = Math.max(montoNum - montoAsignado, 0);
  const pctLibre      = montoNum > 0 ? Math.round((montoLibre / montoNum) * 100) : 0;
  const pctOperacion  = Math.max(100 - totalAsignado - pctLibre, 0);

  // Alerta si se asigna demasiado
  const sobreAsignado = totalAsignado > 80;
  const sinLibre      = montoLibre < kpis.totalGastos * 0.1 && montoNum > 0;

  // ── Confirmación y registro ──
  const [confirmado, setConfirmado] = useState(false);
  const [registrado, setRegistrado] = useState(false);

  const handleConfirmar = () => setConfirmado(true);

  const handleRegistrar = () => {
    const now = new Date().toISOString();
    const nuevasTx = [
      // Ingreso principal
      {
        id: uid(), fecha, descripcion: descripcion || "Servicio registrado",
        categoria, monto: montoNum, tipo: "ingreso",
        cliente: cliente || "", origen: "manual", creadaEn: now,
      },
      // Una transacción de "separación" por cada meta seleccionada
      ...distribucion.map(d => ({
        id: uid(), fecha,
        descripcion: `Separado para: ${d.nombre}`,
        categoria: "Otro", monto: d.monto, tipo: "egreso",
        cliente: "", origen: "distribuidor", creadaEn: now,
        metaId: d.id,
      })),
    ];
    setTransacciones(prev => [...prev, ...nuevasTx]);
    setRegistrado(true);
  };

  const handleNuevo = () => {
    setMonto(""); setDescripcion(""); setCliente("");
    setConfirmado(false); setRegistrado(false);
  };

  // ─────────────────────────────────────────────────────────────
  //  RENDER
  // ─────────────────────────────────────────────────────────────
  return (
    <div>
      {/* ── FORMULARIO DEL SERVICIO ── */}
      <Card style={{ marginBottom: 16 }}>
        <Label>Datos del servicio</Label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>

          {/* Monto */}
          <div>
            <Label>Monto cobrado (MXN)</Label>
            <div style={{ position: "relative" }}>
              <span style={{
                position: "absolute", left: 10, top: "50%",
                transform: "translateY(-50%)",
                fontSize: 14, color: T.em, fontFamily: T.mono, fontWeight: 500,
              }}>$</span>
              <input
                type="number" min="0" value={monto}
                onChange={e => { setMonto(e.target.value); setConfirmado(false); setRegistrado(false); }}
                placeholder="0"
                style={{
                  width: "100%", boxSizing: "border-box",
                  background: T.bg0, border: `1px solid ${T.borderHi}`,
                  borderRadius: 7, color: T.em, fontSize: 20,
                  padding: "10px 12px 10px 28px",
                  fontFamily: T.mono, outline: "none", fontWeight: 500,
                }}
              />
            </div>
          </div>

          {/* Fecha */}
          <div>
            <Label>Fecha del servicio</Label>
            <input
              type="date" value={fecha}
              onChange={e => setFecha(e.target.value)}
              style={{
                width: "100%", boxSizing: "border-box",
                background: T.bg0, border: `1px solid ${T.border}`,
                borderRadius: 6, color: T.text, fontSize: 13,
                padding: "9px 10px", fontFamily: T.mono, outline: "none",
              }}
            />
          </div>

          {/* Descripción */}
          <div>
            <Label>Descripción</Label>
            <input
              type="text" value={descripcion}
              onChange={e => setDescripcion(e.target.value)}
              placeholder="Ej: Fumigación Casa García"
              style={{
                width: "100%", boxSizing: "border-box",
                background: T.bg0, border: `1px solid ${T.border}`,
                borderRadius: 6, color: T.text, fontSize: 13,
                padding: "8px 10px", fontFamily: T.mono, outline: "none",
              }}
            />
          </div>

          {/* Cliente */}
          <div>
            <Label>Cliente (opcional)</Label>
            <input
              type="text" value={cliente}
              onChange={e => setCliente(e.target.value)}
              placeholder="Nombre del cliente"
              style={{
                width: "100%", boxSizing: "border-box",
                background: T.bg0, border: `1px solid ${T.border}`,
                borderRadius: 6, color: T.text, fontSize: 13,
                padding: "8px 10px", fontFamily: T.mono, outline: "none",
              }}
            />
          </div>

          {/* Categoría */}
          <div style={{ gridColumn: "span 2" }}>
            <Label>Tipo de servicio</Label>
            <div style={{ display: "flex", gap: 8 }}>
              {["Póliza Recurrente", "Servicio Único", "Cruz Roja", "Otro"].map(cat => (
                <button
                  key={cat}
                  onClick={() => setCategoria(cat)}
                  style={{
                    flex: 1, padding: "7px 4px", borderRadius: 6, cursor: "pointer",
                    border: `1px solid ${categoria === cat ? T.em + "66" : T.border}`,
                    background: categoria === cat ? T.emFaint : "transparent",
                    color: categoria === cat ? T.em : T.textMuted,
                    fontSize: 11, fontFamily: T.mono,
                  }}
                >{cat}</button>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {/* ── SELECTOR DE METAS ── */}
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <Label>Metas a las que quieres aportar</Label>
          <Btn
            onClick={aplicarRecomendados}
            color={T.blue}
            style={{ fontSize: 10, padding: "4px 10px" }}
          >
            ↺ Aplicar recomendados
          </Btn>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {metasElegibles.map(meta => {
            const activa    = seleccion[meta.id] ?? false;
            const pctSlider = sanitizeNum(porcentajes[meta.id] || (activa ? recomendaciones[meta.id] : 0));
            const pctActual = clamp((meta.ahorro / meta.meta) * 100, 0, 100);
            const razon     = genRazon(meta, kpis, rBar);
            const montoMeta = montoNum > 0 ? Math.round(montoNum * pctSlider / 100) : 0;
            const etaColor  = [T.em, T.blue, T.purple, T.amber][(meta.etapa || 1) - 1] || T.textMuted;

            return (
              <div
                key={meta.id}
                style={{
                  background: activa ? T.bg3 : T.bg1,
                  border: `1px solid ${activa ? meta.color + "44" : T.border}`,
                  borderRadius: 9, padding: "12px 14px",
                  opacity: activa ? 1 : 0.6,
                  transition: "all 0.2s",
                }}
              >
                {/* Fila superior: toggle + nombre + badge */}
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: activa ? 10 : 0 }}>
                  {/* Toggle */}
                  <button
                    onClick={() => {
                      setSeleccion(s => ({ ...s, [meta.id]: !s[meta.id] }));
                      if (!seleccion[meta.id]) {
                        setPorcentajes(p => ({ ...p, [meta.id]: recomendaciones[meta.id] }));
                      } else {
                        setPorcentajes(p => ({ ...p, [meta.id]: 0 }));
                      }
                      setConfirmado(false);
                    }}
                    style={{
                      width: 22, height: 22, borderRadius: 5, flexShrink: 0,
                      background: activa ? meta.color : "transparent",
                      border: `2px solid ${activa ? meta.color : T.border}`,
                      cursor: "pointer", display: "flex",
                      alignItems: "center", justifyContent: "center",
                      color: "#fff", fontSize: 11, fontWeight: 700,
                    }}
                  >{activa ? "✓" : ""}</button>

                  {/* Nombre e info */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 12, color: meta.color }}>{meta.icono}</span>
                      <span style={{ fontSize: 13, color: T.text, fontWeight: 500 }}>{meta.nombre}</span>
                      <Badge label={`Etapa ${meta.etapa || 1}`} color={etaColor} />
                      <Badge label={meta.prioridad} color={{ "crítica": T.red, "alta": T.amber, "baja": T.textMuted }[meta.prioridad]} />
                    </div>
                    <div style={{ fontSize: 10, color: T.textMuted, marginTop: 3 }}>{razon}</div>
                  </div>

                  {/* Porcentaje recomendado */}
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono }}>recomendado</div>
                    <div style={{ fontSize: 12, color: meta.color, fontFamily: T.mono }}>
                      {recomendaciones[meta.id]}%
                    </div>
                  </div>
                </div>

                {/* Slider de porcentaje — solo si está activa */}
                {activa && (
                  <div>
                    {/* Barra de progreso actual */}
                    <div style={{ marginBottom: 8 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                        <span style={{ fontSize: 10, color: T.textMuted }}>
                          Progreso actual: {$MXN(meta.ahorro)} / {$MXN(meta.meta)}
                        </span>
                        <span style={{ fontSize: 10, color: T.textMuted }}>
                          {pctActual.toFixed(0)}%
                        </span>
                      </div>
                      <Bar pct={pctActual} color={meta.color} h={4} />
                    </div>

                    {/* Slider % */}
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{ fontSize: 10, color: T.textMuted, minWidth: 55, fontFamily: T.mono }}>
                        % a separar
                      </span>
                      <input
                        type="range" min="0" max="50" step="1"
                        value={pctSlider}
                        onChange={e => {
                          setPorcentajes(p => ({ ...p, [meta.id]: sanitizeNum(e.target.value) }));
                          setConfirmado(false);
                        }}
                        style={{ flex: 1, accentColor: meta.color }}
                      />
                      <span style={{ fontSize: 14, color: meta.color, fontFamily: T.mono, minWidth: 40, textAlign: "right" }}>
                        {pctSlider}%
                      </span>
                    </div>

                    {/* Monto resultante */}
                    {montoNum > 0 && (
                      <div style={{
                        marginTop: 8, display: "flex", justifyContent: "space-between",
                        background: T.bg0, borderRadius: 6, padding: "7px 10px",
                      }}>
                        <span style={{ fontSize: 11, color: T.textMuted }}>
                          Aportación a esta meta
                        </span>
                        <span style={{ fontSize: 13, color: meta.color, fontFamily: T.mono, fontWeight: 500 }}>
                          {$MXN(montoMeta)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* ── RESUMEN DE DISTRIBUCIÓN ── */}
      {montoNum > 0 && (
        <Card style={{ marginBottom: 16 }} accent={sobreAsignado ? T.red : T.em}>
          <Label>Cómo se divide este servicio de {$MXN(montoNum)}</Label>

          {/* Alertas */}
          {sobreAsignado && (
            <div style={{
              background: T.redFaint, border: `1px solid ${T.red}33`,
              borderRadius: 6, padding: "8px 12px",
              fontSize: 11, color: T.red, marginBottom: 12, marginTop: 8,
            }}>
              Estás separando el {totalAsignado}% para metas — si asignas más del 80%
              puede que no te quede suficiente para operar el negocio este mes.
            </div>
          )}
          {sinLibre && !sobreAsignado && (
            <div style={{
              background: T.amberFaint, border: `1px solid ${T.amber}33`,
              borderRadius: 6, padding: "8px 12px",
              fontSize: 11, color: T.amber, marginBottom: 12, marginTop: 8,
            }}>
              El monto libre ({$MXN(montoLibre)}) es menor al 10% de tus gastos mensuales.
              Considera reducir algún porcentaje para tener más flujo operativo.
            </div>
          )}

          {/* Barras de distribución */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
            {/* Metas seleccionadas */}
            {distribucion.map(d => (
              <div key={d.id}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ fontSize: 11, color: d.color }}>{d.icono}</span>
                    <span style={{ fontSize: 12, color: T.text }}>{d.nombre}</span>
                  </div>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                    <span style={{ fontSize: 11, color: T.textMuted, fontFamily: T.mono }}>{d.pct}%</span>
                    <span style={{ fontSize: 13, color: d.color, fontFamily: T.mono, fontWeight: 500 }}>
                      {$MXN(d.monto)}
                    </span>
                  </div>
                </div>
                <Bar pct={d.pct * 1.25} color={d.color} h={5} />
                {/* Nuevo progreso de la meta tras aportación */}
                <div style={{ fontSize: 10, color: T.textFaint, marginTop: 3, textAlign: "right" }}>
                  Meta: {(clamp((d.ahorro / d.meta) * 100, 0, 100)).toFixed(0)}%
                  → <span style={{ color: d.color }}>{d.nuevoPctMeta.toFixed(0)}%</span>
                  {" "}({$MXN(d.nuevoAhorro)} / {$MXN(d.meta)})
                </div>
              </div>
            ))}

            {/* Divider */}
            {distribucion.length > 0 && (
              <div style={{ borderTop: `1px dashed ${T.border}`, marginTop: 4 }} />
            )}

            {/* Libre */}
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                <span style={{ fontSize: 12, color: T.text }}>Utilidad libre (tuya)</span>
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <span style={{ fontSize: 11, color: T.textMuted, fontFamily: T.mono }}>{pctLibre}%</span>
                  <span style={{ fontSize: 13, color: T.em, fontFamily: T.mono, fontWeight: 500 }}>
                    {$MXN(montoLibre)}
                  </span>
                </div>
              </div>
              <Bar pct={pctLibre * 1.25} color={T.em} h={5} />
            </div>
          </div>

          {/* Tabla resumen compacta */}
          <div style={{
            marginTop: 16, background: T.bg0,
            borderRadius: 8, padding: "12px 14px",
          }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 8 }}>
              <span style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono }}>CONCEPTO</span>
              <span style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono, textAlign: "right" }}>%</span>
              <span style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono, textAlign: "right" }}>MONTO</span>

              {distribucion.map(d => (
                <>
                  <span key={d.id + "l"} style={{ fontSize: 11, color: T.textMuted }}>{d.nombre}</span>
                  <span key={d.id + "p"} style={{ fontSize: 11, color: d.color, fontFamily: T.mono, textAlign: "right" }}>{d.pct}%</span>
                  <span key={d.id + "m"} style={{ fontSize: 11, color: d.color, fontFamily: T.mono, textAlign: "right" }}>{$MXN(d.monto)}</span>
                </>
              ))}

              <span style={{ fontSize: 11, color: T.em }}>Utilidad libre</span>
              <span style={{ fontSize: 11, color: T.em, fontFamily: T.mono, textAlign: "right" }}>{pctLibre}%</span>
              <span style={{ fontSize: 11, color: T.em, fontFamily: T.mono, textAlign: "right" }}>{$MXN(montoLibre)}</span>

              <div style={{ gridColumn: "1/-1", borderTop: `1px solid ${T.border}`, margin: "4px 0" }} />

              <span style={{ fontSize: 12, color: T.text, fontWeight: 500 }}>Total del servicio</span>
              <span style={{ fontSize: 12, color: T.text, fontFamily: T.mono, textAlign: "right", fontWeight: 500 }}>100%</span>
              <span style={{ fontSize: 12, color: T.text, fontFamily: T.mono, textAlign: "right", fontWeight: 500 }}>{$MXN(montoNum)}</span>
            </div>
          </div>
        </Card>
      )}

      {/* ── ACCIONES ── */}
      {montoNum > 0 && !registrado && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {!confirmado ? (
            <Btn onClick={handleConfirmar} solid color={T.em} style={{ fontSize: 13, padding: "9px 20px" }}>
              Ver resumen y decidir →
            </Btn>
          ) : (
            <>
              <div style={{
                width: "100%", background: T.emFaint,
                border: `1px solid ${T.em}33`,
                borderRadius: 8, padding: "12px 16px",
                marginBottom: 4,
              }}>
                <div style={{ fontSize: 12, color: T.em, marginBottom: 6, fontWeight: 500 }}>
                  ¿Qué quieres hacer con esta distribución?
                </div>
                <div style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.6 }}>
                  <strong style={{ color: T.text }}>Registrar en transacciones</strong> — guarda el ingreso y
                  las separaciones en el historial del mes. Los KPIs del dashboard se actualizan.
                  <br />
                  <strong style={{ color: T.text }}>Solo usar como guía</strong> — cierra el calculador sin guardar nada.
                  Usa los montos como referencia para separar el dinero tú mismo.
                </div>
              </div>
              <Btn onClick={handleRegistrar} solid color={T.em} style={{ fontSize: 12, padding: "8px 18px" }}>
                ✓ Registrar en transacciones
              </Btn>
              <Btn onClick={handleNuevo} color={T.textMuted} style={{ fontSize: 12 }}>
                Solo usarlo como guía
              </Btn>
            </>
          )}
        </div>
      )}

      {/* ── CONFIRMACIÓN DE REGISTRO ── */}
      {registrado && (
        <div style={{
          background: T.emFaint, border: `1px solid ${T.em}44`,
          borderRadius: 10, padding: "20px 24px", textAlign: "center",
        }}>
          <div style={{ fontSize: 18, color: T.em, marginBottom: 8 }}>✓</div>
          <div style={{ fontSize: 14, color: T.text, fontWeight: 500, marginBottom: 6 }}>
            Servicio registrado correctamente
          </div>
          <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 16, lineHeight: 1.6 }}>
            {$MXN(montoNum)} registrado como ingreso · {distribucion.length} separaciones guardadas en transacciones
          </div>
          <Btn onClick={handleNuevo} solid color={T.em}>
            + Registrar otro servicio
          </Btn>
        </div>
      )}
    </div>
  );
};
