// ╔══════════════════════════════════════════════════════════════╗
// ║  PLAGAWAY SPA v5.0 — PARTE 3 DE 4                           ║
// ║  MetaCard · Centro de Metas con Etapas · Módulo de Reservas ║
// ╚══════════════════════════════════════════════════════════════╝
//
// FIXES APLICADOS EN ESTA PARTE:
//  [FIX-01] Historial variable (mín 2, máx 24) con botones agregar/eliminar
//  [FIX-08] Timestamps creadaEn / actualizadaEn con "Actualizada hace X días"
//  [BUG-B]  draft sincronizado cuando meta cambia externamente
//  [BUG-D]  Eliminación de metas con confirmación explícita
//  [BUG-H]  handleDrop sin dependencia estale
//  [NEW]    Sistema de etapas de negocio (Bloque 1)
//  [NEW]    Fecha objetivo manual por meta (Bloque 5.1)
//  [NEW]    Marcar como completada manualmente (Bloque 5.2)
//  [NEW]    Vinculación con categorías de transacción (Bloque 5.3)
//  [NEW]    Resumen de proyecciones mejorado (Bloque 5.4)
//  [NEW]    Módulo de Reservas — % reinversión y activos (Bloque 2)

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import {
  T, sanitizeNum, $MXN, $Pct, fmtMeses, fmtFecha, fmtFechaCorta,
  clamp, uid, calcTTG, calcFechaProyectada, evalCredito,
  ETAPAS, calcEtapaActual, calcReservaActivo,
  CATS_INGRESO, CATS_EGRESO,
  DEF_ACTIVOS,
} from "./engine.js";
import {
  Card, Label, Num, Sub, Bar, Badge, Btn,
  InputNum, InputText, Select,
} from "./components.jsx";

// ─────────────────────────────────────────────────────────────
//  META CARD
//  [BUG-B]  useEffect sincroniza draft cuando meta cambia externamente
//  [BUG-D]  Confirmación antes de eliminar
//  [FIX-08] Muestra "Actualizada hace X días"
//  [NEW]    Fecha objetivo manual
//  [NEW]    Marcar como completada
//  [NEW]    Vinculación con categoría de transacción
// ─────────────────────────────────────────────────────────────
export const MetaCard = ({
  meta, kpis, resPct, rBar,
  onUpdate, onDelete,
  onDragStart, onDragOver, onDrop,
}) => {
  const [open,           setOpen]           = useState(false);
  const [editing,        setEditing]        = useState(false);
  const [draft,          setDraft]          = useState(() => ({ ...meta }));
  const [confirmDel,     setConfirmDel]     = useState(false);

  // [BUG-B FIX] Sincroniza draft cuando meta cambia externamente
  useEffect(() => {
    if (!editing) setDraft({ ...meta });
  }, [meta, editing]);

  const bloqueada  = !meta.bloqueante && resPct < 50 && !meta.completada;
  const pct        = clamp((meta.ahorro / meta.meta) * 100, 0, 100);
  const completada = meta.completada || (meta.esFact ? meta.ahorro >= meta.meta : pct >= 100);
  const ttg        = completada ? 0 : calcTTG(meta.meta, meta.ahorro, kpis.util, rBar, meta.esFact);
  const fechaProy  = completada ? null : calcFechaProyectada(ttg);
  const salud      = completada ? "verde" : pct >= 70 ? "verde" : pct >= 35 ? "amarillo" : "rojo";
  const sColor     = { verde: T.em, amarillo: T.amber, rojo: T.red }[salud];
  const credito    = evalCredito(meta, meta.ahorro, kpis.util, kpis.ing);

  const prioColor = { "crítica": T.red, "alta": T.amber, "baja": T.textMuted };
  const prioNext  = { "crítica": "alta", "alta": "baja", "baja": "crítica" };

  // [BUG-D FIX] Handlers memoizados
  const handleSave = useCallback(() => {
    onUpdate({
      ...meta,
      ...draft,
      actualizadaEn: new Date().toISOString(), // [FIX-08]
    });
    setEditing(false);
  }, [draft, meta, onUpdate]);

  const handleField = useCallback((campo, val) =>
    setDraft(d => ({ ...d, [campo]: val })), []);

  const handleTogglePrio = useCallback(() =>
    onUpdate({ ...meta, prioridad: prioNext[meta.prioridad] }), [meta, onUpdate]);

  const handleCompletar = useCallback(() => {
    onUpdate({
      ...meta,
      completada: !meta.completada,
      completadaEn: !meta.completada ? new Date().toISOString() : null,
      actualizadaEn: new Date().toISOString(),
    });
  }, [meta, onUpdate]);

  const handleDelete = useCallback(() => {
    if (!confirmDel) { setConfirmDel(true); return; }
    onDelete();
  }, [confirmDel, onDelete]);

  const catOpts = [...CATS_INGRESO, ...CATS_EGRESO, "Ninguna"];

  return (
    <div
      draggable={!meta.completada}
      onDragStart={onDragStart}
      onDragOver={e => { e.preventDefault(); onDragOver(); }}
      onDrop={onDrop}
      style={{
        background: T.bg2,
        border: `1px solid ${open ? meta.color + "55" : T.border}`,
        borderRadius: 10, overflow: "hidden",
        opacity: bloqueada ? 0.5 : meta.completada ? 0.75 : 1,
        cursor: meta.completada ? "default" : "grab",
        transition: "border-color 0.2s, opacity 0.3s",
      }}
    >
      <div style={{ display: "flex" }}>
        {/* Franja lateral de color */}
        <div style={{
          width: 3, flexShrink: 0,
          background: bloqueada ? T.textFaint : completada ? T.textMuted : meta.color,
        }} />

        <div style={{ flex: 1 }}>
          {/* ── CABECERA ── */}
          <div
            onClick={() => setOpen(!open)}
            style={{ padding: "13px 16px 10px", cursor: "pointer" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 8 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                {/* Badges */}
                <div style={{ display: "flex", gap: 6, marginBottom: 5, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, color: meta.color }}>{meta.icono}</span>
                  <span style={{ fontSize: 14, fontWeight: 700, color: T.text }}>{meta.nombre}</span>
                  {bloqueada   && <Badge label="Bloqueada"    color={T.red}    />}
                  {meta.bloqueante && <Badge label="Prerequisito" color={T.em} />}
                  {meta.critica    && <Badge label="Operativa"    color={T.amber} />}
                  {meta.esFact     && <Badge label="Trigger"      color={T.purple} />}
                  {completada      && <Badge label="✓ Completada" color={T.em} />}
                  {/* Etapa */}
                  <Badge
                    label={`Etapa ${meta.etapa || 1}`}
                    color={ETAPAS.find(e => e.id === (meta.etapa || 1))?.color || T.textMuted}
                  />
                </div>
                <div style={{ fontSize: 10, color: T.textMuted, lineHeight: 1.5 }}>
                  {meta.descripcion}
                </div>
                {/* [FIX-08] Timestamp */}
                {meta.actualizadaEn && (
                  <div style={{ fontSize: 9, color: T.textFaint, marginTop: 3, fontFamily: T.mono }}>
                    Actualizada {fmtFecha(meta.actualizadaEn)}
                  </div>
                )}
              </div>

              {/* Controles derecha */}
              <div style={{ display: "flex", gap: 7, alignItems: "center", flexShrink: 0, marginLeft: 10 }}>
                {!meta.completada && (
                  <button
                    onClick={e => { e.stopPropagation(); handleTogglePrio(); }}
                    style={{
                      background: "transparent",
                      border: `1px solid ${prioColor[meta.prioridad]}33`,
                      color: prioColor[meta.prioridad],
                      borderRadius: 4, padding: "3px 8px",
                      fontSize: 9, cursor: "pointer",
                      fontFamily: T.mono, textTransform: "uppercase",
                    }}
                  >{meta.prioridad}</button>
                )}
                <span style={{ fontSize: 10, color: T.textMuted }}>{open ? "▲" : "▼"}</span>
              </div>
            </div>

            {/* Barra de progreso */}
            {!completada && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5 }}>
                  <span style={{ fontSize: 11, color: T.textMuted, fontFamily: T.mono }}>
                    {meta.esFact
                      ? `Facturación: ${$MXN(meta.ahorro)} / ${$MXN(meta.meta)}`
                      : `${$MXN(meta.ahorro)} / ${$MXN(meta.meta)}`}
                  </span>
                  <span style={{ fontSize: 11, color: sColor, fontFamily: T.mono }}>{pct.toFixed(1)}%</span>
                </div>
                <Bar
                  pct={meta.esFact ? (meta.ahorro / meta.meta) * 100 : pct}
                  color={bloqueada ? T.textFaint : sColor}
                  h={6}
                />
              </div>
            )}

            {/* Tiempo estimado y fecha objetivo */}
            {!completada && !bloqueada && (
              <div style={{ fontSize: 10, color: T.textMuted, marginTop: 6, fontFamily: T.mono }}>
                {meta.fechaObjetivo ? (
                  <>
                    Objetivo: <span style={{ color: T.blue }}>{fmtFechaCorta(meta.fechaObjetivo + "-01")}</span>
                    {" · "}Estimado: <span style={{ color: sColor }}>{fmtMeses(ttg)}</span>
                  </>
                ) : (
                  <>T = <span style={{ color: sColor }}>{fmtMeses(ttg)}</span>
                    <span style={{ color: T.textFaint }}> · R̄ {$MXN(rBar)}/mes</span>
                  </>
                )}
              </div>
            )}
            {bloqueada && (
              <div style={{ fontSize: 10, color: T.red, marginTop: 6 }}>
                🔒 Fondo de Emergencia ≥ 50% requerido ({resPct.toFixed(0)}% actual)
              </div>
            )}
            {completada && meta.completadaEn && (
              <div style={{ fontSize: 10, color: T.em, marginTop: 6, fontFamily: T.mono }}>
                ✓ Completada el {new Date(meta.completadaEn).toLocaleDateString("es-MX")}
              </div>
            )}
          </div>

          {/* ── PANEL EXPANDIDO ── */}
          {open && (
            <div style={{ borderTop: `1px solid ${T.border}`, padding: "14px 16px", background: T.bg1 }}>

              {/* Formulario de edición */}
              {editing ? (
                <div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
                    <InputText
                      label="Nombre"
                      value={draft.nombre}
                      onChange={v => handleField("nombre", v)}
                    />
                    <InputNum
                      label={meta.esFact ? "Objetivo (MXN/mes)" : "Meta total (MXN)"}
                      value={draft.meta}
                      onChange={v => handleField("meta", v)}
                    />
                    <InputNum
                      label={meta.esFact ? "Facturación actual" : "Ahorro actual (MXN)"}
                      value={draft.ahorro}
                      onChange={v => handleField("ahorro", v)}
                    />

                    {/* [NEW] Fecha objetivo manual */}
                    <div>
                      <Label>Fecha objetivo (opcional)</Label>
                      <input
                        type="month"
                        value={draft.fechaObjetivo || ""}
                        onChange={e => handleField("fechaObjetivo", e.target.value || null)}
                        style={{
                          width: "100%", boxSizing: "border-box",
                          background: T.bg0, border: `1px solid ${T.border}`,
                          borderRadius: 6, color: T.text, fontSize: 13,
                          padding: "7px 10px", fontFamily: T.mono, outline: "none",
                        }}
                      />
                    </div>

                    {/* [NEW] Vinculación con categoría */}
                    <Select
                      label="Categoría vinculada (opcional)"
                      value={draft.categoriaVinculada || "Ninguna"}
                      onChange={v => handleField("categoriaVinculada", v === "Ninguna" ? null : v)}
                      options={catOpts}
                    />

                    {/* Etapa */}
                    <Select
                      label="Etapa de negocio"
                      value={draft.etapa || 1}
                      onChange={v => handleField("etapa", parseInt(v))}
                      options={ETAPAS.map(e => ({ value: e.id, label: `Etapa ${e.id} — ${e.nombre}` }))}
                    />

                    <div style={{ display: "flex", alignItems: "flex-end", paddingBottom: 2 }}>
                      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: T.text, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={draft.critica || false}
                          onChange={e => handleField("critica", e.target.checked)}
                          style={{ accentColor: T.amber }}
                        />
                        Meta Crítica (activa evaluación de crédito)
                      </label>
                    </div>
                  </div>

                  <InputText
                    label="Descripción"
                    value={draft.descripcion}
                    onChange={v => handleField("descripcion", v)}
                    style={{ marginBottom: 12 }}
                  />

                  <div style={{ display: "flex", gap: 8 }}>
                    <Btn onClick={handleSave} solid>✓ Guardar</Btn>
                    <Btn onClick={() => { setDraft({ ...meta }); setEditing(false); }}>Cancelar</Btn>
                  </div>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: credito ? 14 : 0 }}>
                  <Btn onClick={() => { setDraft({ ...meta }); setEditing(true); }}>
                    Editar valores
                  </Btn>
                  {/* [NEW 5.2] Marcar como completada manualmente */}
                  <Btn
                    onClick={handleCompletar}
                    color={meta.completada ? T.textMuted : T.em}
                  >
                    {meta.completada ? "↩ Reabrir meta" : "✓ Marcar completada"}
                  </Btn>
                  {/* [BUG-D FIX] Confirmación antes de eliminar */}
                  {confirmDel ? (
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <span style={{ fontSize: 11, color: T.red }}>¿Eliminar "{meta.nombre}"?</span>
                      <Btn onClick={handleDelete} danger>Confirmar</Btn>
                      <Btn onClick={() => setConfirmDel(false)}>Cancelar</Btn>
                    </div>
                  ) : (
                    <Btn onClick={handleDelete} danger>Eliminar</Btn>
                  )}
                </div>
              )}

              {/* Panel de Crédito */}
              {credito && !editing && (
                <div style={{
                  marginTop: 12,
                  background: credito.viable ? T.emFaint : T.redFaint,
                  border: `1px solid ${credito.viable ? T.em : T.red}33`,
                  borderRadius: 8, padding: "12px 14px",
                }}>
                  <div style={{
                    fontSize: 10,
                    color: credito.viable ? T.em : T.red,
                    letterSpacing: "0.12em", marginBottom: 10, fontFamily: T.mono,
                  }}>
                    {credito.viable ? "✓ CRÉDITO VIABLE — PyME" : "✗ CRÉDITO NO RECOMENDADO"}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
                    {[
                      ["Monto a financiar",     $MXN(credito.monto)],
                      ["Letra (36m / 18%)",     $MXN(credito.letra) + "/mes"],
                      ["Proyección 6 meses",    `${credito.pct6m}% de la meta`],
                      ["Margen tras cuota",     $Pct(credito.margenTrasCuota)],
                    ].map(([l, v]) => (
                      <div key={l} style={{ background: T.bg0, borderRadius: 5, padding: "7px 10px" }}>
                        <div style={{ fontSize: 9, color: T.textMuted, marginBottom: 2 }}>{l}</div>
                        <div style={{ fontSize: 12, color: T.text, fontFamily: T.mono }}>{v}</div>
                      </div>
                    ))}
                  </div>
                  {!credito.viable && (
                    <div style={{ fontSize: 11, color: T.red + "aa", lineHeight: 1.6 }}>
                      Facturación mínima para que sea seguro:{" "}
                      <span style={{ color: T.amber, fontFamily: T.mono }}>{$MXN(credito.ingMinimo)}/mes</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
//  CENTRO DE METAS CON ETAPAS
//  [NEW] Sistema de etapas de negocio (Bloque 1)
//  [BUG-H FIX] handleDrop sin dependencia estale
// ─────────────────────────────────────────────────────────────
export const CentroMetas = ({ metas, setMetas, kpis, rBar, finanzas }) => {
  const [dragId,        setDragId]        = useState(null);
  const [etapaFiltro,   setEtapaFiltro]   = useState("todas");
  const [mostrarComp,   setMostrarComp]   = useState(false);

  const reserva = metas.find(m => m.bloqueante);
  const resPct  = reserva ? clamp((reserva.ahorro / reserva.meta) * 100, 0, 100) : 100;

  const etapaActual = useMemo(() => calcEtapaActual(metas), [metas]);

  // Separar activas de completadas
  const metasActivas    = metas.filter(m => !m.completada);
  const metasCompletadas= metas.filter(m => m.completada);

  // Filtro por etapa
  const metasFiltradas = useMemo(() => {
    const base = [...metasActivas].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    if (etapaFiltro === "todas") return base;
    return base.filter(m => String(m.etapa || 1) === String(etapaFiltro));
  }, [metasActivas, etapaFiltro]);

  // [BUG-H FIX] dragRef evita dependencia estale en handleDrop
  const dragIdRef = useRef(dragId);
  useEffect(() => { dragIdRef.current = dragId; }, [dragId]);

  const handleDrop = useCallback((targetIdx) => {
    const ordenadas = [...metasActivas].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
    const srcIdx = ordenadas.findIndex(m => m.id === dragIdRef.current);
    if (srcIdx === -1 || srcIdx === targetIdx) return;
    const arr = [...ordenadas];
    const [moved] = arr.splice(srcIdx, 1);
    arr.splice(targetIdx, 0, moved);
    const reordenadas = arr.map((m, i) => ({ ...m, orden: i }));
    // Mantener metas completadas sin tocar su orden
    setMetas([...reordenadas, ...metasCompletadas]);
    setDragId(null);
  }, [metasActivas, metasCompletadas, setMetas]);

  const updateMeta  = useCallback((u) => setMetas(p => p.map(m => m.id === u.id ? u : m)), [setMetas]);
  const deleteMeta  = useCallback((id) => setMetas(p => p.filter(m => m.id !== id)), [setMetas]);

  const addMeta = () => setMetas(p => [...p, {
    id: `custom_${uid()}`, orden: p.length,
    etapa: etapaActual,
    nombre: "Nueva Meta", descripcion: "Describe el objetivo.",
    meta: 50000, ahorro: 0,
    categoria: "Inversión", prioridad: "baja",
    bloqueante: false, critica: false,
    color: T.blue, icono: "◇",
    creadaEn: new Date().toISOString(),
    actualizadaEn: new Date().toISOString(),
    completada: false, completadaEn: null,
    fechaObjetivo: null, categoriaVinculada: null,
  }]);

  // Proyecciones mejoradas [5.4]
  const proyecciones = useMemo(() =>
    [...metasActivas]
      .filter(m => !m.esFact)
      .map(m => {
        const ttg   = calcTTG(m.meta, m.ahorro, kpis.util, rBar);
        const pct   = clamp((m.ahorro / m.meta) * 100, 0, 100);
        const fecha = m.fechaObjetivo || calcFechaProyectada(ttg);
        const blob  = !m.bloqueante && resPct < 50;
        return { ...m, ttg, pct, fecha, blob };
      })
      .sort((a, b) => (a.fecha || "9999").localeCompare(b.fecha || "9999")),
  [metasActivas, kpis.util, rBar, resPct]);

  return (
    <div>
      {/* ── INDICADOR DE ETAPA ACTUAL ── */}
      <div style={{
        display: "flex", gap: 0, marginBottom: 20,
        borderRadius: 8, overflow: "hidden",
        border: `1px solid ${T.border}`,
      }}>
        {ETAPAS.map((etapa, i) => {
          const isActual   = etapa.id === etapaActual;
          const isCompletada = etapa.id < etapaActual;
          return (
            <div
              key={etapa.id}
              style={{
                flex: 1, padding: "10px 12px", textAlign: "center",
                background: isActual ? etapa.color + "18" : isCompletada ? T.bg3 : T.bg1,
                borderRight: i < ETAPAS.length - 1 ? `1px solid ${T.border}` : "none",
              }}
            >
              <div style={{
                fontSize: 10, fontWeight: 500,
                color: isActual ? etapa.color : isCompletada ? T.em : T.textFaint,
                marginBottom: 2,
              }}>
                {isCompletada ? "✓ " : isActual ? "● " : "○ "}Etapa {etapa.id}
              </div>
              <div style={{
                fontSize: 11,
                color: isActual ? etapa.color : isCompletada ? T.textMuted : T.textFaint,
              }}>{etapa.nombre}</div>
            </div>
          );
        })}
      </div>

      {/* ── PREREQUISITO GLOBAL ── */}
      <Card style={{ marginBottom: 14 }} accent={resPct < 50 ? T.red : T.em}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <Label>Prerequisito global — Fondo de Emergencia</Label>
          <span style={{ fontSize: 13, color: resPct < 50 ? T.red : T.em, fontFamily: T.mono }}>{resPct.toFixed(0)}%</span>
        </div>
        <Bar pct={resPct} color={resPct < 50 ? T.red : T.em} h={8} />
        {resPct < 50 && (
          <Sub color={T.red} style={{ marginTop: 8 }}>
            🔒 Las metas de Inversión y Escala están bloqueadas hasta que el Fondo supere el 50%.
          </Sub>
        )}
      </Card>

      {/* ── FILTROS Y CONTROLES ── */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 6 }}>
          {[{ v: "todas", l: "Todas" }, ...ETAPAS.map(e => ({ v: e.id, l: `Etapa ${e.id}` }))].map(({ v, l }) => (
            <button
              key={v}
              onClick={() => setEtapaFiltro(String(v))}
              style={{
                background: String(etapaFiltro) === String(v) ? T.emFaint : "transparent",
                border: `1px solid ${String(etapaFiltro) === String(v) ? T.em + "44" : T.border}`,
                color: String(etapaFiltro) === String(v) ? T.em : T.textMuted,
                borderRadius: 5, padding: "4px 10px",
                fontSize: 10, cursor: "pointer", fontFamily: T.mono,
              }}
            >{l}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn onClick={() => setMostrarComp(!mostrarComp)} color={T.textMuted} style={{ fontSize: 10 }}>
            {mostrarComp ? "Ocultar completadas" : `Ver completadas (${metasCompletadas.length})`}
          </Btn>
          <Btn onClick={addMeta} color={T.em}>+ Nueva meta</Btn>
        </div>
      </div>

      {/* ── LISTA DE METAS ── */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 20 }}>
        {metasFiltradas.length === 0 && (
          <div style={{ textAlign: "center", padding: "24px 0", color: T.textFaint, fontSize: 13 }}>
            No hay metas activas en esta etapa.
          </div>
        )}
        {metasFiltradas.map((meta, i) => {
          // Agrupar por etapa visualmente
          const etaAnterior = i > 0 ? (metasFiltradas[i - 1].etapa || 1) : null;
          const etaCurrent  = meta.etapa || 1;
          const showHeader  = etapaFiltro === "todas" && etaCurrent !== etaAnterior;
          const etaInfo     = ETAPAS.find(e => e.id === etaCurrent);

          return (
            <div key={meta.id}>
              {showHeader && (
                <div style={{
                  display: "flex", alignItems: "center", gap: 10,
                  margin: "8px 0 4px", paddingLeft: 4,
                }}>
                  <div style={{ width: 8, height: 8, borderRadius: "50%", background: etaInfo?.color }} />
                  <span style={{ fontSize: 10, color: etaInfo?.color, fontFamily: T.mono, letterSpacing: "0.12em", textTransform: "uppercase" }}>
                    Etapa {etaCurrent} — {etaInfo?.nombre}
                  </span>
                  <div style={{ flex: 1, height: 1, background: T.border }} />
                </div>
              )}
              <MetaCard
                meta={meta} kpis={kpis} resPct={resPct} rBar={rBar}
                onUpdate={updateMeta}
                onDelete={() => deleteMeta(meta.id)}
                onDragStart={() => setDragId(meta.id)}
                onDragOver={() => {}}
                onDrop={() => handleDrop(i)}
              />
            </div>
          );
        })}
      </div>

      {/* ── METAS COMPLETADAS ── */}
      {mostrarComp && metasCompletadas.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <div style={{ height: 1, flex: 1, background: T.border }} />
            <span style={{ fontSize: 10, color: T.em, fontFamily: T.mono }}>COMPLETADAS ({metasCompletadas.length})</span>
            <div style={{ height: 1, flex: 1, background: T.border }} />
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {metasCompletadas.map(meta => (
              <MetaCard
                key={meta.id} meta={meta} kpis={kpis} resPct={resPct} rBar={rBar}
                onUpdate={updateMeta}
                onDelete={() => deleteMeta(meta.id)}
                onDragStart={() => {}} onDragOver={() => {}} onDrop={() => {}}
              />
            ))}
          </div>
        </div>
      )}

      {/* ── RESUMEN DE PROYECCIONES MEJORADO [5.4] ── */}
      {kpis.util > 0 && proyecciones.length > 0 && (
        <Card>
          <Label>Proyecciones — T = (Meta − Ahorro) / R̄ · ordenado por fecha estimada</Label>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
            {proyecciones.map(m => (
              <div key={m.id} style={{
                display: "grid",
                gridTemplateColumns: "1fr 80px 90px 80px",
                alignItems: "center", gap: 10,
              }}>
                {/* Nombre + barra */}
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 4 }}>
                    <div style={{ width: 6, height: 6, borderRadius: "50%", background: m.color, flexShrink: 0 }} />
                    <span style={{ fontSize: 11, color: T.text }}>{m.nombre}</span>
                  </div>
                  <Bar pct={m.pct} color={m.blob ? T.textFaint : m.color} h={3} />
                </div>
                {/* Avance */}
                <span style={{ fontSize: 11, fontFamily: T.mono, color: m.blob ? T.textFaint : T.textMuted, textAlign: "right" }}>
                  {m.pct.toFixed(0)}%
                </span>
                {/* Tiempo estimado */}
                <span style={{ fontSize: 11, fontFamily: T.mono, color: m.blob ? T.textFaint : T.textMuted, textAlign: "right" }}>
                  {m.blob ? "Bloqueada" : m.pct >= 100 ? "¡Lista!" : fmtMeses(m.ttg)}
                </span>
                {/* Fecha proyectada */}
                <span style={{ fontSize: 10, color: m.blob ? T.textFaint : T.blue, fontFamily: T.mono, textAlign: "right" }}>
                  {m.blob ? "—" : m.fechaObjetivo
                    ? `Obj: ${m.fechaObjetivo}`
                    : (m.fecha ? m.fecha : "—")}
                </span>
              </div>
            ))}
          </div>
          <Sub style={{ marginTop: 10, borderTop: `1px solid ${T.border}`, paddingTop: 10 }}>
            R̄ = {$MXN(rBar)}/mes · Metas calculadas de forma independiente.
            La fecha objetivo manual tiene prioridad sobre la estimada.
          </Sub>
        </Card>
      )}
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
//  MÓDULO DE RESERVAS FINANCIERAS
//  [NEW] Bloque 2: % Reinversión + Activos con depreciación
// ─────────────────────────────────────────────────────────────
export const ModuloReservas = ({ finanzas, setFinanzas, kpis, activos, setActivos }) => {
  const [nuevoActivo, setNuevoActivo] = useState({
    nombre: "", costoReposicion: "", vidaUtilMeses: 36, serviciosPorMes: 16, acumulado: 0,
  });
  const [mostrarFormActivo, setMostrarFormActivo] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);

  const pctReinv     = sanitizeNum(finanzas.pctReinversion, 0);
  const montoReinv   = kpis.util > 0 ? kpis.util * (pctReinv / 100) : 0;
  const esSostenible = kpis.util > 0 && montoReinv <= kpis.util * 0.5;

  const totalReservasActivos = useMemo(() =>
    activos.reduce((s, a) => s + calcReservaActivo(a).reservaMensual, 0), [activos]);

  const agregarActivo = () => {
    if (!nuevoActivo.nombre || !nuevoActivo.costoReposicion) return;
    setActivos(prev => [...prev, {
      id: uid(),
      ...nuevoActivo,
      costoReposicion:  sanitizeNum(nuevoActivo.costoReposicion),
      vidaUtilMeses:    sanitizeNum(nuevoActivo.vidaUtilMeses),
      serviciosPorMes:  sanitizeNum(nuevoActivo.serviciosPorMes),
      acumulado:        sanitizeNum(nuevoActivo.acumulado),
      creadoEn: new Date().toISOString(),
    }]);
    setNuevoActivo({ nombre: "", costoReposicion: "", vidaUtilMeses: 36, serviciosPorMes: 16, acumulado: 0 });
    setMostrarFormActivo(false);
  };

  const etapaGuia = kpis.margenNeto < 25 ? 1 : kpis.util >= 6000 && kpis.margenNeto >= 25 ? 2 : 3;

  return (
    <div>
      {/* ── % DE REINVERSIÓN ── */}
      <Card style={{ marginBottom: 14 }}>
        <Label>Porcentaje de reinversión mensual — sobre utilidad neta</Label>

        {/* Guía por etapa */}
        <div style={{
          background: T.bg3, borderRadius: 7, padding: "10px 14px", marginBottom: 14, marginTop: 8,
        }}>
          <div style={{ fontSize: 10, color: T.textMuted, marginBottom: 6 }}>GUÍA POR ETAPA</div>
          {[
            { eta: 1, txt: "Etapa 1: No fijar % todavía — acumula utilidad sobrante sin comprometer flujo." },
            { eta: 2, txt: "Etapa 2: 10% de utilidad neta cuando margen neto supere 25% de forma consistente." },
            { eta: 3, txt: "Etapa 3: 15% dividido en 10% crecimiento + 5% reserva fiscal." },
          ].map(({ eta, txt }) => (
            <div
              key={eta}
              style={{
                fontSize: 11, lineHeight: 1.6,
                color: etapaGuia === eta ? T.em : T.textFaint,
                fontWeight: etapaGuia === eta ? 500 : 400,
              }}
            >
              {etapaGuia === eta ? "→ " : "  "}{txt}
            </div>
          ))}
        </div>

        {/* Nota educativa permanente */}
        <div style={{
          background: T.amberFaint, border: `1px solid ${T.amber}22`,
          borderRadius: 6, padding: "9px 12px", marginBottom: 14, fontSize: 11,
          color: T.amber + "cc", lineHeight: 1.6,
        }}>
          El % de reinversión se calcula sobre <strong style={{ color: T.amber }}>utilidad neta</strong> (ingresos − todos los gastos),
          no sobre ingresos brutos. Aplicarlo sobre ingresos brutos puede generar déficit de caja
          en meses de bajo margen.
        </div>

        {/* Slider */}
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 10 }}>
          <input
            type="range" min="0" max="30" step="1"
            value={pctReinv}
            onChange={e => setFinanzas(f => ({ ...f, pctReinversion: sanitizeNum(e.target.value) }))}
            style={{ flex: 1, accentColor: T.em }}
          />
          <span style={{ fontSize: 15, fontFamily: T.mono, color: T.em, minWidth: 40 }}>{pctReinv}%</span>
        </div>

        {/* Resultado */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ background: T.bg0, borderRadius: 7, padding: "10px 14px" }}>
            <div style={{ fontSize: 9, color: T.textMuted, marginBottom: 3 }}>MONTO MENSUAL A SEPARAR</div>
            <div style={{ fontSize: 18, color: pctReinv > 0 ? T.em : T.textFaint, fontFamily: T.mono }}>
              {$MXN(montoReinv)}
            </div>
            <div style={{ fontSize: 10, color: T.textFaint, marginTop: 2 }}>
              {pctReinv}% de utilidad neta ({$MXN(kpis.util)})
            </div>
          </div>
          <div style={{
            background: esSostenible || pctReinv === 0 ? T.emFaint : T.redFaint,
            border: `1px solid ${esSostenible || pctReinv === 0 ? T.em : T.red}33`,
            borderRadius: 7, padding: "10px 14px",
          }}>
            <div style={{ fontSize: 9, color: T.textMuted, marginBottom: 3 }}>VIABILIDAD</div>
            <div style={{ fontSize: 12, color: esSostenible || pctReinv === 0 ? T.em : T.red, lineHeight: 1.5 }}>
              {pctReinv === 0
                ? "Sin reinversión configurada"
                : esSostenible
                ? `Sostenible — quedan ${$MXN(kpis.util - montoReinv)}/mes para operación`
                : `Este % ahoga tu caja — representa más del 50% de la utilidad neta`}
            </div>
          </div>
        </div>
      </Card>

      {/* ── RESERVAS POR ACTIVO ── */}
      <Card style={{ marginBottom: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <Label>Reservas por activo — depreciación operativa</Label>
          <Btn onClick={() => setMostrarFormActivo(!mostrarFormActivo)} color={T.em} style={{ fontSize: 10 }}>
            {mostrarFormActivo ? "× Cancelar" : "+ Agregar activo"}
          </Btn>
        </div>

        {mostrarFormActivo && (
          <div style={{
            background: T.bg3, borderRadius: 8, padding: "14px",
            marginBottom: 14,
          }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <InputText
                label="Nombre del activo"
                value={nuevoActivo.nombre}
                onChange={v => setNuevoActivo(a => ({ ...a, nombre: v }))}
                placeholder="Ej: Vehículo operativo"
              />
              <InputNum
                label="Costo de reposición (MXN)"
                value={nuevoActivo.costoReposicion}
                onChange={v => setNuevoActivo(a => ({ ...a, costoReposicion: v }))}
              />
              <div>
                <Label>Vida útil (meses)</Label>
                <input
                  type="number" min="1" max="240"
                  value={nuevoActivo.vidaUtilMeses}
                  onChange={e => setNuevoActivo(a => ({ ...a, vidaUtilMeses: sanitizeNum(e.target.value) }))}
                  style={{
                    width: "100%", boxSizing: "border-box",
                    background: T.bg0, border: `1px solid ${T.border}`,
                    borderRadius: 6, color: T.text, fontSize: 13,
                    padding: "7px 10px", fontFamily: T.mono, outline: "none",
                  }}
                />
              </div>
              <div>
                <Label>Servicios promedio por mes</Label>
                <input
                  type="number" min="1"
                  value={nuevoActivo.serviciosPorMes}
                  onChange={e => setNuevoActivo(a => ({ ...a, serviciosPorMes: sanitizeNum(e.target.value) }))}
                  style={{
                    width: "100%", boxSizing: "border-box",
                    background: T.bg0, border: `1px solid ${T.border}`,
                    borderRadius: 6, color: T.text, fontSize: 13,
                    padding: "7px 10px", fontFamily: T.mono, outline: "none",
                  }}
                />
              </div>
              <InputNum
                label="Monto ya acumulado (MXN)"
                value={nuevoActivo.acumulado}
                onChange={v => setNuevoActivo(a => ({ ...a, acumulado: v }))}
              />
            </div>
            <Btn onClick={agregarActivo} solid>✓ Agregar activo</Btn>
          </div>
        )}

        {activos.length === 0 ? (
          <div style={{ textAlign: "center", padding: "20px 0", color: T.textFaint, fontSize: 12 }}>
            Sin activos registrados. Agrega tus equipos operativos para calcular la reserva
            de reposición mensual.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {activos.map(activo => {
              const calc = calcReservaActivo(activo);
              return (
                <div
                  key={activo.id}
                  style={{
                    background: T.bg3, borderRadius: 8, padding: "12px 14px",
                    border: `1px solid ${T.border}`,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                    <div>
                      <div style={{ fontSize: 13, color: T.text, fontWeight: 500 }}>{activo.nombre}</div>
                      <div style={{ fontSize: 10, color: T.textMuted, marginTop: 2 }}>
                        Reposición: {$MXN(activo.costoReposicion)} · Vida útil: {activo.vidaUtilMeses} meses · {activo.serviciosPorMes} servicios/mes
                      </div>
                    </div>
                    {confirmDel === activo.id ? (
                      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        <span style={{ fontSize: 10, color: T.red }}>¿Eliminar?</span>
                        <Btn onClick={() => { setActivos(p => p.filter(a => a.id !== activo.id)); setConfirmDel(null); }} danger style={{ fontSize: 10, padding: "3px 8px" }}>Sí</Btn>
                        <Btn onClick={() => setConfirmDel(null)} style={{ fontSize: 10, padding: "3px 8px" }}>No</Btn>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDel(activo.id)}
                        style={{ background: "transparent", border: "none", color: T.textFaint, cursor: "pointer", fontSize: 14 }}
                      >×</button>
                    )}
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 8 }}>
                    {[
                      ["Reserva / servicio",  $MXN(calc.reservaXServ)],
                      ["Reserva mensual",     $MXN(calc.reservaMensual)],
                      ["Meses para reposición", isFinite(calc.mesesRestantes) ? `${calc.mesesRestantes.toFixed(0)} m` : "—"],
                    ].map(([l, v]) => (
                      <div key={l} style={{ background: T.bg0, borderRadius: 5, padding: "7px 10px" }}>
                        <div style={{ fontSize: 9, color: T.textMuted, marginBottom: 2 }}>{l}</div>
                        <div style={{ fontSize: 12, color: T.text, fontFamily: T.mono }}>{v}</div>
                      </div>
                    ))}
                  </div>

                  <Bar pct={calc.pctAvance} color={calc.pctAvance >= 75 ? T.em : calc.pctAvance >= 40 ? T.amber : T.red} h={4} />
                  <div style={{ fontSize: 9, color: T.textMuted, marginTop: 4 }}>
                    {$MXN(activo.acumulado)} acumulado de {$MXN(activo.costoReposicion)} ({calc.pctAvance.toFixed(0)}%)
                  </div>
                </div>
              );
            })}

            {/* Total */}
            <div style={{
              background: T.bg0, borderRadius: 7, padding: "10px 14px",
              display: "flex", justifyContent: "space-between",
            }}>
              <span style={{ fontSize: 12, color: T.textMuted }}>Total reservas por activos / mes</span>
              <span style={{ fontSize: 14, color: T.amber, fontFamily: T.mono }}>{$MXN(totalReservasActivos)}</span>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
//  FIN PARTE 3
//  Siguiente: Parte 4 — Configuración + Firebase + PlagawaySPA principal
// ─────────────────────────────────────────────────────────────
