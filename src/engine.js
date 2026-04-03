// ╔══════════════════════════════════════════════════════════════╗
// ║  PLAGAWAY SPA v5.0 — PARTE 1 DE 4                           ║
// ║  Motor financiero · Schema v5 · Migración · Firebase stub   ║
// ╚══════════════════════════════════════════════════════════════╝
//
// FIXES APLICADOS EN ESTA PARTE:
//  [FIX-02] DEF_METAS recibe finanzas reales, no DEF_FIN
//  [FIX-05] Meta "Contratar Técnico" con ahorro: 0 por defecto
//  [FIX-06] Sigma mostrado como ±$MXN con signo explícito
//  [FIX-08] Timestamps creadaEn / actualizadaEn en todas las metas
//  [BUG-A]  resPct >= 50 (no 0.5)
//  [BUG-C]  confR con coeficiente de variación correcto
//  [BUG-E]  calcTTG esFact usa R̄ del historial, no 5% hardcodeado
//  [BUG-F]  auditoria y alertas unificadas en una sola fuente
//  [NEW]    Schema v5 con nuevas claves localStorage
//  [NEW]    Migración automática v4 → v5
//  [NEW]    Sistema de etapas de negocio
//  [NEW]    Módulo de activos con reserva por depreciación
//  [NEW]    Estructura de transacciones
//  [NEW]    Firebase config stub (implementación completa en Parte 4)

import { useState, useMemo, useEffect, useCallback, useRef } from "react";

// ─────────────────────────────────────────────────────────────
//  SCHEMA Y STORAGE
// ─────────────────────────────────────────────────────────────
export const SCHEMA_VERSION = 5;

export const STORAGE_KEYS = {
  fin:           "pw_fin_v5",
  metas:         "pw_metas_v5",
  historial:     "pw_hist_v5",
  transacciones: "pw_transacciones_v5",
  activos:       "pw_activos_v5",
  config:        "pw_config_v5",
  // v4 keys — solo para migración
  _v4_fin:       "pw_fin_v4",
  _v4_metas:     "pw_metas_v4",
  _v4_hist:      "pw_hist_v4",
};

// ─────────────────────────────────────────────────────────────
//  DESIGN TOKENS
// ─────────────────────────────────────────────────────────────
export const T = {
  bg0: "#060a07", bg1: "#0b110d", bg2: "#101812", bg3: "#162019",
  border: "#1d2e22", borderHi: "#2d4535",
  em: "#2dce7c", emDim: "#1a9955", emFaint: "#0a1f12",
  amber: "#f5a623", amberFaint: "#1f1500",
  red: "#e85454", redFaint: "#1f0909",
  blue: "#4d9de0", blueFaint: "#081828",
  purple: "#9b72cf", purpleFaint: "#1a1230",
  teal: "#2db8b8", tealFaint: "#0a1f1f",
  text: "#d8e8dc", textMuted: "#6a8572", textFaint: "#2e4035",
  mono: "'JetBrains Mono', monospace",
  sans: "'Syne', sans-serif",
};

// ─────────────────────────────────────────────────────────────
//  UTILIDADES PURAS
// ─────────────────────────────────────────────────────────────

// [FIX-09 mantenido] Nunca propaga NaN
export const sanitizeNum = (v, fallback = 0) => {
  const n = parseFloat(String(v).replace(/[^\d.-]/g, ""));
  return isFinite(n) ? n : fallback;
};

export const $MXN = (n) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency", currency: "MXN",
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(sanitizeNum(n));

// [FIX-06] Sigma con signo ± explícito
export const $Sigma = (n) => `±${$MXN(n)}`;

export const $Pct = (n, d = 1) => `${sanitizeNum(n).toFixed(d)}%`;

export const fmtMeses = (m) => {
  const n = sanitizeNum(m);
  if (!isFinite(n) || n < 0) return "—";
  if (n === 0) return "¡Lista!";
  if (n < 1) return `${Math.round(n * 30)}d`;
  if (n < 12) return `${n.toFixed(1)} meses`;
  const y = Math.floor(n / 12), mo = Math.round(n % 12);
  return mo > 0 ? `${y}a ${mo}m` : `${y} año${y > 1 ? "s" : ""}`;
};

export const fmtFecha = (iso) => {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    const diffDias = Math.floor((Date.now() - d.getTime()) / 86400000);
    if (diffDias === 0) return "hoy";
    if (diffDias === 1) return "ayer";
    if (diffDias < 30) return `hace ${diffDias} días`;
    if (diffDias < 365) return `hace ${Math.floor(diffDias / 30)} meses`;
    return `hace ${Math.floor(diffDias / 365)} años`;
  } catch { return "—"; }
};

export const fmtFechaCorta = (iso) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("es-MX", { month: "short", year: "numeric" });
  } catch { return "—"; }
};

export const clamp = (v, a, b) => Math.min(Math.max(sanitizeNum(v), a), b);
export const uid = () => `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
export const slugId = (name) =>
  name.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, "").slice(0, 20) + "_meta";

export const mesActualISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const mesLabel = (isoMes) => {
  if (!isoMes) return "—";
  const [y, m] = isoMes.split("-");
  const meses = ["Ene","Feb","Mar","Abr","May","Jun","Jul","Ago","Sep","Oct","Nov","Dic"];
  return `${meses[parseInt(m) - 1]} ${y}`;
};

// ─────────────────────────────────────────────────────────────
//  PERSISTENCIA VERSIONADA
// ─────────────────────────────────────────────────────────────
export const persist = (key, val) => {
  try {
    localStorage.setItem(key, JSON.stringify({ v: SCHEMA_VERSION, data: val }));
  } catch (e) {
    console.warn("[Plagaway] localStorage write failed:", e.message);
  }
};

export const recall = (key, def) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return def;
    const parsed = JSON.parse(raw);
    if (!parsed?.v || parsed.v !== SCHEMA_VERSION) return def;
    return parsed.data ?? def;
  } catch { return def; }
};

// Lee datos v4 (sin validación de versión) para migración
const recallV4 = (key) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.data ?? null;
  } catch { return null; }
};

// ─────────────────────────────────────────────────────────────
//  MIGRACIÓN v4 → v5
//  [NEW] Detecta datos v4 y migra automáticamente
// ─────────────────────────────────────────────────────────────
export const migrarV4aV5 = () => {
  const v4fin  = recallV4(STORAGE_KEYS._v4_fin);
  const v4meta = recallV4(STORAGE_KEYS._v4_metas);
  const v4hist = recallV4(STORAGE_KEYS._v4_hist);

  // Si no hay datos v4 o ya existe v5, no migrar
  if (!v4fin && !v4meta && !v4hist) return false;
  if (localStorage.getItem(STORAGE_KEYS.fin)) return false;

  // Migrar finanzas — añadir campos nuevos si faltan
  if (v4fin) {
    const finMigrada = {
      ...v4fin,
      costoTecnico: v4fin.costoTecnico || { salario: 9500, imss: 3100, epp: 850, insumos: 2200 },
      margenMinimoSIR: v4fin.margenMinimoSIR || 0.40,
      pctReinversion: v4fin.pctReinversion || 0,
    };
    persist(STORAGE_KEYS.fin, finMigrada);
  }

  // Migrar metas — añadir timestamps y campos nuevos
  if (v4meta && Array.isArray(v4meta)) {
    const ahora = new Date().toISOString();
    const metasMigradas = v4meta.map(m => ({
      ...m,
      // [FIX-08] Timestamps como migración
      creadaEn: m.creadaEn || ahora,
      actualizadaEn: m.actualizadaEn || ahora,
      // [FIX-05] Corregir ahorro incorrecto en trigger de facturación
      ahorro: m.esFact ? 0 : m.ahorro,
      // Nuevos campos v5
      etapa: m.etapa || 1,
      completada: m.completada || false,
      completadaEn: m.completadaEn || null,
      fechaObjetivo: m.fechaObjetivo || null,
      categoriaVinculada: m.categoriaVinculada || null,
    }));
    persist(STORAGE_KEYS.metas, metasMigradas);
  }

  // Migrar historial
  if (v4hist && Array.isArray(v4hist)) {
    persist(STORAGE_KEYS.historial, v4hist);
  }

  // Limpiar claves v4
  [STORAGE_KEYS._v4_fin, STORAGE_KEYS._v4_metas, STORAGE_KEYS._v4_hist].forEach(k => {
    try { localStorage.removeItem(k); } catch {}
  });

  return true; // indica que hubo migración
};

// ─────────────────────────────────────────────────────────────
//  BACKUP — EXPORTAR E IMPORTAR
//  [NEW] Importación de backup JSON con validación de schema
// ─────────────────────────────────────────────────────────────
export const exportBackup = () => {
  const data = {
    exportedAt: new Date().toISOString(),
    schemaVersion: SCHEMA_VERSION,
    app: "plagaway-dashboard",
    finanzas:     recall(STORAGE_KEYS.fin, {}),
    metas:        recall(STORAGE_KEYS.metas, []),
    historial:    recall(STORAGE_KEYS.historial, []),
    transacciones:recall(STORAGE_KEYS.transacciones, []),
    activos:      recall(STORAGE_KEYS.activos, []),
    config:       recall(STORAGE_KEYS.config, {}),
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `plagaway_backup_v5_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
};

// Retorna { ok: true } o { ok: false, error: string }
export const importBackup = (jsonStr) => {
  try {
    const data = JSON.parse(jsonStr);
    if (!data.schemaVersion) return { ok: false, error: "Archivo no reconocido como backup de Plagaway." };
    if (data.schemaVersion !== SCHEMA_VERSION) {
      return {
        ok: false,
        error: `Versión incompatible. El backup es v${data.schemaVersion}, esta app usa v${SCHEMA_VERSION}. Exporta desde una versión compatible.`,
      };
    }
    if (data.app !== "plagaway-dashboard") {
      return { ok: false, error: "Este archivo no proviene del Dashboard de Plagaway." };
    }
    if (data.finanzas)     persist(STORAGE_KEYS.fin,           data.finanzas);
    if (data.metas)        persist(STORAGE_KEYS.metas,         data.metas);
    if (data.historial)    persist(STORAGE_KEYS.historial,     data.historial);
    if (data.transacciones)persist(STORAGE_KEYS.transacciones, data.transacciones);
    if (data.activos)      persist(STORAGE_KEYS.activos,       data.activos);
    if (data.config)       persist(STORAGE_KEYS.config,        data.config);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `Error al leer el archivo: ${e.message}` };
  }
};

// ─────────────────────────────────────────────────────────────
//  CONFIGURACIÓN FINANCIERA POR DEFECTO
// ─────────────────────────────────────────────────────────────
export const DEF_FIN = {
  ingresos: 32000,
  gastosFijos: 18500,
  gastosVariables: 5800,
  gasolina: 3200,
  publicidad: 3200,
  mantenimiento: 800,
  margenMinimoSIR: 0.40,
  pctReinversion: 0,
  costoTecnico: { salario: 9500, imss: 3100, epp: 850, insumos: 2200 },
};

export const DEF_HISTORIAL = [
  { mes: "Ene 2025", ingresos: 28400, gastos: 21200 },
  { mes: "Feb 2025", ingresos: 31800, gastos: 22100 },
  { mes: "Mar 2025", ingresos: 26900, gastos: 20800 },
];

export const DEF_CONFIG = {
  nombreEmpresa: "PLAGAWAY",
  firebase: null, // { apiKey, projectId, ... }
  firebaseActivo: false,
};

// ─────────────────────────────────────────────────────────────
//  CATEGORÍAS DE TRANSACCIONES
// ─────────────────────────────────────────────────────────────
export const CATS_INGRESO = [
  "Póliza Recurrente",
  "Servicio Único",
  "Cruz Roja",
  "Otro",
];

export const CATS_EGRESO = [
  "Gastos Fijos",
  "Químicos/Insumos",
  "Gasolina",
  "Publicidad",
  "Mantenimiento",
  "EPP",
  "Nómina",
  "Impuestos",
  "Reserva por Activo",
  "Otro",
];

// ─────────────────────────────────────────────────────────────
//  MOTOR FINANCIERO — FUNCIONES PURAS
// ─────────────────────────────────────────────────────────────

export const calcCostoTecnico = (ct) =>
  sanitizeNum(ct.salario) + sanitizeNum(ct.imss) + sanitizeNum(ct.epp) + sanitizeNum(ct.insumos);

export const calcKPIs = (f, transaccionesMes = null) => {
  // Si hay transacciones reales del mes, usarlas; si no, usar parámetros de configuración
  const usandoReales = transaccionesMes && transaccionesMes.length > 0;

  let ing, totalGastos, ingresosPol = 0, ingresosServ = 0;

  if (usandoReales) {
    const tx = transaccionesMes;
    ing = tx.filter(t => t.tipo === "ingreso").reduce((s, t) => s + sanitizeNum(t.monto), 0);
    totalGastos = tx.filter(t => t.tipo === "egreso").reduce((s, t) => s + sanitizeNum(t.monto), 0);
    ingresosPol = tx.filter(t => t.tipo === "ingreso" && t.categoria === "Póliza Recurrente")
      .reduce((s, t) => s + sanitizeNum(t.monto), 0);
    ingresosServ = tx.filter(t => t.tipo === "ingreso" && t.categoria !== "Póliza Recurrente")
      .reduce((s, t) => s + sanitizeNum(t.monto), 0);
  } else {
    ing = sanitizeNum(f.ingresos);
    const fijos = sanitizeNum(f.gastosFijos);
    const vars = sanitizeNum(f.gastosVariables);
    const gasolina = sanitizeNum(f.gasolina);
    const pub = sanitizeNum(f.publicidad);
    const mant = sanitizeNum(f.mantenimiento);
    totalGastos = fijos + vars + gasolina + pub + mant;
  }

  const fijos   = sanitizeNum(f.gastosFijos);
  const vars    = sanitizeNum(f.gastosVariables);
  const gasolina= sanitizeNum(f.gasolina);
  const pub     = sanitizeNum(f.publicidad);
  const mant    = sanitizeNum(f.mantenimiento);
  const margen  = sanitizeNum(f.margenMinimoSIR, 0.40);
  const totalVars = vars + gasolina + mant;
  const util = ing - totalGastos;

  const pctRecurrente = ing > 0 ? (ingresosPol / ing) * 100 : 0;

  return {
    ing, fijos, vars, gasolina, pub, mant,
    totalVars, totalGastos, util,
    ingresosPol, ingresosServ, pctRecurrente,
    margenNeto:  ing > 0 ? (util / ing) * 100 : 0,
    margenBruto: ing > 0 ? ((ing - (usandoReales ? totalGastos : totalVars)) / ing) * 100 : 0,
    burnRate:    totalGastos,
    burnPct:     ing > 0 ? (totalGastos / ing) * 100 : 100,
    ebitda:      util,
    // [FIX PE] PE correcto incluye todos los gastos dividido entre el margen
    puntoEquil:  margen > 0 ? totalGastos / margen : 0,
    margen,
    usandoReales,
  };
};

// R̄ promedio móvil del historial (longitud variable)
export const calcRBar = (historial) => {
  if (!historial?.length) return 0;
  const flujos = historial.map(m => sanitizeNum(m.ingresos) - sanitizeNum(m.gastos));
  return flujos.reduce((a, b) => a + b, 0) / flujos.length;
};

// [BUG-C FIX] Coeficiente de variación correcto
export const calcSigma = (historial) => {
  if (!historial?.length) return 0;
  const flujos = historial.map(m => sanitizeNum(m.ingresos) - sanitizeNum(m.gastos));
  const media = flujos.reduce((a, b) => a + b, 0) / flujos.length;
  return Math.sqrt(flujos.reduce((a, v) => a + Math.pow(v - media, 2), 0) / flujos.length);
};

export const calcConfiabilidadR = (rBar, sigma) => {
  if (rBar === 0) return 0;
  const cv = sigma / Math.abs(rBar); // coeficiente de variación correcto [BUG-C]
  return Math.max(0, Math.min(100, (1 - cv) * 100));
};

// [BUG-E FIX] TTG para esFact usa crecimiento basado en R̄ real, no 5% hardcodeado
export const calcTTG = (meta, ahorro, util, rBar, esFact = false) => {
  if (esFact) {
    const delta = sanitizeNum(meta) - sanitizeNum(ahorro);
    if (delta <= 0) return 0;
    // Usa R̄ como proxy del crecimiento mensual de ingresos
    // Si R̄ es positivo, el negocio está creciendo ese monto por mes
    const crecMensual = Math.max(sanitizeNum(rBar) * 0.3, sanitizeNum(ahorro) * 0.03);
    return crecMensual > 0 ? delta / crecMensual : Infinity;
  }
  const tasa = sanitizeNum(rBar) > 0 ? sanitizeNum(rBar) : sanitizeNum(util);
  if (tasa <= 0) return Infinity;
  const faltante = sanitizeNum(meta) - sanitizeNum(ahorro);
  return faltante <= 0 ? 0 : faltante / tasa;
};

// Fecha proyectada de cumplimiento dado el TTG en meses
export const calcFechaProyectada = (ttgMeses) => {
  if (!isFinite(ttgMeses) || ttgMeses <= 0) return null;
  const d = new Date();
  d.setMonth(d.getMonth() + Math.round(ttgMeses));
  return d.toISOString().slice(0, 7); // YYYY-MM
};

// Evaluación de crédito (sin cambios de lógica, solo guard mejorado)
export const evalCredito = (meta, ahorro, util, ing) => {
  if (!meta.critica || meta.esFact) return null;
  const metaVal   = sanitizeNum(meta.meta);
  const ahorroVal = clamp(sanitizeNum(ahorro), 0, metaVal);
  const utilVal   = sanitizeNum(util);
  const ingVal    = sanitizeNum(ing);

  // [BUG guard] Si utilidad es negativa, activar crédito con "no recomendado"
  const proy6m = ahorroVal + utilVal * 6;
  if (utilVal > 0 && proy6m / metaVal >= 0.20) return null;

  const monto = Math.max(metaVal - ahorroVal, 0);
  if (monto === 0) return null;

  const tasa = 0.18 / 12, n = 36;
  const factor = (tasa * Math.pow(1 + tasa, n)) / (Math.pow(1 + tasa, n) - 1);
  const letra = monto * factor;
  const utilNecesaria = letra * 1.20;
  const viable = utilVal >= utilNecesaria;
  const ingMinimo = Math.max((ingVal - utilVal) + utilNecesaria, 0);

  return {
    monto, letra: Math.round(letra), viable,
    utilNecesaria: Math.round(utilNecesaria),
    ingMinimo: Math.round(ingMinimo),
    margenTrasCuota: utilVal > 0 ? Math.round(((utilVal - letra) / utilVal) * 100) : -100,
    pct6m: Math.round((proy6m / metaVal) * 100),
  };
};

// ─────────────────────────────────────────────────────────────
//  MÓDULO DE ACTIVOS Y RESERVAS POR DEPRECIACIÓN
//  [NEW] Bloque 2.2
// ─────────────────────────────────────────────────────────────
export const DEF_ACTIVOS = [];

export const calcReservaActivo = (activo, serviciosMes = null) => {
  const costoRepo  = sanitizeNum(activo.costoReposicion);
  const vidaUtil   = sanitizeNum(activo.vidaUtilMeses, 1);
  const servicios  = sanitizeNum(serviciosMes ?? activo.serviciosPorMes, 1);
  const reservaXServ = costoRepo / (vidaUtil * Math.max(servicios, 1));
  const reservaMensual = reservaXServ * Math.max(servicios, 1);
  const acumulado  = sanitizeNum(activo.acumulado, 0);
  const pctAvance  = costoRepo > 0 ? (acumulado / costoRepo) * 100 : 0;
  const mesesRestantes = reservaMensual > 0 ? (costoRepo - acumulado) / reservaMensual : Infinity;
  return { reservaXServ, reservaMensual, pctAvance, mesesRestantes };
};

export const calcTotalReservasActivos = (activos) =>
  activos.reduce((sum, a) => sum + calcReservaActivo(a).reservaMensual, 0);

// ─────────────────────────────────────────────────────────────
//  SISTEMA DE ALERTAS UNIFICADO
//  [BUG-F FIX] Una sola fuente de alertas — sin duplicación con auditoria
// ─────────────────────────────────────────────────────────────
export const REGLAS_ALERTA = [
  {
    id: "burn_critico",
    evaluar: (k) => k.burnPct > 85,
    nivel: "critico",
    titulo: "Burn Rate crítico",
    mensaje: (k) => `Burn Rate al ${$Pct(k.burnPct)} — quemas ${$MXN(k.burnRate)}/mes. Una caída del ${(100 - k.burnPct).toFixed(0)}% en ingresos genera pérdida directa.`,
  },
  {
    id: "margen_bajo",
    evaluar: (k) => k.margenNeto < 15,
    nivel: "critico",
    titulo: "Margen neto insuficiente",
    mensaje: (k) => `Margen neto del ${$Pct(k.margenNeto)}. Para bioseguridad en Hermosillo el objetivo es ≥ 28%.`,
  },
  {
    id: "reserva_baja",
    evaluar: (_, m) => { const r = m.find(x => x.bloqueante); return r && (r.ahorro / r.meta) < 0.50; },
    nivel: "critico",
    titulo: "Fondo de Emergencia < 50%",
    mensaje: (_, m) => {
      const r = m.find(x => x.bloqueante);
      const pct = r ? ((r.ahorro / r.meta) * 100).toFixed(0) : 0;
      return `Fondo al ${pct}%. Metas de inversión bloqueadas. Con el calor extremo de Sonora, el riesgo de falla de equipo sin reserva es real.`;
    },
  },
  {
    id: "bajo_pe",
    evaluar: (k) => k.ing < k.puntoEquil,
    nivel: "critico",
    titulo: "Facturación bajo el Punto de Equilibrio",
    mensaje: (k) => `Facturas ${$MXN(k.ing)}/mes pero necesitas ${$MXN(k.puntoEquil)}/mes. Faltan ${$MXN(k.puntoEquil - k.ing)}/mes para cubrir todos los costos.`,
  },
  {
    id: "margen_alerta",
    evaluar: (k) => k.margenNeto >= 15 && k.margenNeto < 22,
    nivel: "alerta",
    titulo: "Margen en zona de vigilancia",
    mensaje: (k) => `Margen del ${$Pct(k.margenNeto)} — por debajo del objetivo (28%). Evalúa si la publicidad genera clientes medibles.`,
  },
  {
    id: "gasolina_alta",
    evaluar: (k) => k.ing > 0 && (k.gasolina / k.ing) > 0.12,
    nivel: "alerta",
    titulo: "Gasolina supera el 12% de ingresos",
    mensaje: (k) => `Gasolina al ${((k.gasolina / k.ing) * 100).toFixed(1)}% de ingresos. Agrupa servicios por zona para reducir km.`,
  },
  {
    id: "recurrente_bajo",
    evaluar: (k) => k.usandoReales && k.pctRecurrente < 40,
    nivel: "alerta",
    titulo: "Ingresos recurrentes por debajo del 40%",
    mensaje: (k) => `Solo el ${$Pct(k.pctRecurrente)} de tus ingresos provienen de pólizas recurrentes. El objetivo es ≥ 60% para estabilizar el flujo mensual.`,
  },
];

export const evalAlertas = (kpis, metas) =>
  REGLAS_ALERTA
    .filter(r => r.evaluar(kpis, metas))
    .map(r => ({ id: r.id, nivel: r.nivel, titulo: r.titulo, mensaje: r.mensaje(kpis, metas) }));

// Insights CFO dinámicos — separados de las alertas [BUG-F]
export const genInsightsCFO = (kpis, metas, historial, transacciones) => {
  const sigma = calcSigma(historial);
  const rBar = calcRBar(historial);
  const confR = calcConfiabilidadR(rBar, sigma);
  const insights = [];

  insights.push(
    kpis.margenNeto >= 28
      ? { lvl: "ok",     txt: `Margen neto del ${$Pct(kpis.margenNeto)} — rango saludable. R̄ = ${$MXN(rBar)}/mes (confiabilidad ${confR.toFixed(0)}%).` }
      : kpis.margenNeto >= 15
      ? { lvl: "alerta", txt: `Margen neto en ${$Pct(kpis.margenNeto)} — precaución. Objetivo ≥ 28%.` }
      : { lvl: "critico",txt: `Margen neto del ${$Pct(kpis.margenNeto)} — emergencia. Suspende gastos no críticos.` }
  );

  if (confR < 60) {
    insights.push({ lvl: "alerta", txt: `Confiabilidad de R̄ al ${confR.toFixed(0)}% — flujo volátil. Proyecciones de metas son aproximadas.` });
  }

  if (kpis.ing > 0 && (kpis.gasolina / kpis.ing) > 0.10) {
    insights.push({ lvl: "alerta", txt: `Gasolina al ${((kpis.gasolina / kpis.ing) * 100).toFixed(1)}% de ingresos. Considera rutas por zona para reducir km.` });
  }

  if (transacciones && transacciones.length > 0) {
    // Análisis de concentración con datos reales
    const clientesMap = {};
    transacciones.filter(t => t.tipo === "ingreso").forEach(t => {
      if (t.cliente) clientesMap[t.cliente] = (clientesMap[t.cliente] || 0) + sanitizeNum(t.monto);
    });
    const totalIng = Object.values(clientesMap).reduce((a, b) => a + b, 0);
    const topCliente = Object.entries(clientesMap).sort((a, b) => b[1] - a[1])[0];
    if (topCliente && totalIng > 0) {
      const pctTop = (topCliente[1] / totalIng) * 100;
      if (pctTop > 30) {
        insights.push({ lvl: "critico", txt: `Concentración de clientes: "${topCliente[0]}" representa el ${pctTop.toFixed(0)}% de tus ingresos. Riesgo alto si pierde ese contrato.` });
      } else {
        insights.push({ lvl: "ok", txt: `Concentración saludable: el cliente más grande representa el ${pctTop.toFixed(0)}% del total.` });
      }
    }
  } else {
    insights.push({ lvl: "alerta", txt: "Registra transacciones para activar el análisis de concentración de ingresos por cliente." });
  }

  return insights;
};

// ─────────────────────────────────────────────────────────────
//  SISTEMA DE ETAPAS DE NEGOCIO
//  [NEW] Bloque 1
// ─────────────────────────────────────────────────────────────
export const ETAPAS = [
  { id: 1, nombre: "Estabilidad",   color: T.em,     desc: "Base operativa sólida sin deudas de arranque" },
  { id: 2, nombre: "Tracción",      color: T.blue,   desc: "Primeros contratos recurrentes y activos propios" },
  { id: 3, nombre: "Escala",        color: T.purple, desc: "Equipo, certificaciones y reinversión sistemática" },
  { id: 4, nombre: "Consolidación", color: T.amber,  desc: "Segunda unidad, nómina formal, reserva fiscal" },
];

export const calcEtapaActual = (metas) => {
  for (let etapa = 4; etapa >= 1; etapa--) {
    const metasEtapa = metas.filter(m => m.etapa === etapa);
    if (metasEtapa.length === 0) continue;
    const todasCompletadas = metasEtapa.every(m => m.completada || (m.ahorro >= m.meta));
    if (todasCompletadas) return Math.min(etapa + 1, 4);
  }
  return 1;
};

// [FIX-02 + FIX-05] DEF_METAS recibe finanzas reales del usuario
export const DEF_METAS = (f) => {
  const costoTec = calcCostoTecnico(f.costoTecnico);
  const margen   = sanitizeNum(f.margenMinimoSIR, 0.40);
  const trigger  = Math.ceil((costoTec / (1 - margen)) / 1000) * 1000;
  const ahora    = new Date().toISOString();

  return [
    // ── ETAPA 1 ──
    {
      id: slugId("fondo_emergencia"), orden: 0, etapa: 1,
      nombre: "Fondo de Emergencia",
      descripcion: "3 meses de gastos fijos. Bloqueante global hasta cubrir el 50%.",
      meta: sanitizeNum(f.gastosFijos) * 3,
      ahorro: 0, // [FIX-02] inicia en 0, el usuario actualiza
      categoria: "Reserva", prioridad: "crítica",
      bloqueante: true, critica: false,
      color: T.em, icono: "⛨",
      creadaEn: ahora, actualizadaEn: ahora, // [FIX-08]
      completada: false, completadaEn: null, fechaObjetivo: null, categoriaVinculada: null,
    },
    {
      id: slugId("deuda_arranque"), orden: 1, etapa: 1,
      nombre: "Liquidar Deuda de Arranque",
      descripcion: "Monto configurable. Si no tienes deuda de arranque, márcala como completada.",
      meta: 15000, ahorro: 0,
      categoria: "Deuda", prioridad: "alta",
      bloqueante: false, critica: false,
      color: T.red, icono: "◉",
      creadaEn: ahora, actualizadaEn: ahora,
      completada: false, completadaEn: null, fechaObjetivo: null, categoriaVinculada: null,
    },
    // ── ETAPA 2 ──
    {
      id: slugId("vehiculo_operativo"), orden: 2, etapa: 2,
      nombre: "Vehículo Operativo",
      descripcion: "Enganche + primer seguro + rotulación. Requerido para clientes industriales.",
      meta: 120000, ahorro: 0,
      categoria: "Inversión", prioridad: "alta",
      bloqueante: false, critica: true,
      color: T.amber, icono: "◎",
      creadaEn: ahora, actualizadaEn: ahora,
      completada: false, completadaEn: null, fechaObjetivo: null, categoriaVinculada: null,
    },
    {
      id: slugId("reserva_operacion"), orden: 3, etapa: 2,
      nombre: "Reserva de Operación",
      descripcion: "1 mes de gastos adelantado siempre disponible para pagar sin esperar cobro.",
      meta: sanitizeNum(f.gastosFijos) + sanitizeNum(f.gastosVariables) + sanitizeNum(f.gasolina),
      ahorro: 0,
      categoria: "Reserva", prioridad: "alta",
      bloqueante: false, critica: false,
      color: T.teal, icono: "◈",
      creadaEn: ahora, actualizadaEn: ahora,
      completada: false, completadaEn: null, fechaObjetivo: null, categoriaVinculada: null,
    },
    // ── ETAPA 3 ──
    {
      id: slugId("contratar_tecnico"), orden: 4, etapa: 3,
      nombre: "Contratar Técnico",
      descripcion: `Trigger: facturación ≥ ${$MXN(trigger)}/mes. Costo laboral real: ${$MXN(costoTec)}/mes.`,
      meta: trigger,
      ahorro: 0, // [FIX-05] ahorro correcto: 0, no f.ingresos
      categoria: "Escalabilidad", prioridad: "alta",
      bloqueante: false, critica: false, esFact: true,
      color: T.purple, icono: "◇",
      creadaEn: ahora, actualizadaEn: ahora,
      completada: false, completadaEn: null, fechaObjetivo: null, categoriaVinculada: null,
    },
    // ── ETAPA 4 ──
    {
      id: slugId("reserva_fiscal"), orden: 5, etapa: 4,
      nombre: "Reserva Fiscal Anual",
      descripcion: "10% de la utilidad neta acumulada del año. Para ISR y obligaciones fiscales.",
      meta: Math.max(sanitizeNum(f.ingresos - (sanitizeNum(f.gastosFijos) + sanitizeNum(f.gastosVariables))) * 12 * 0.10, 5000),
      ahorro: 0,
      categoria: "Fiscal", prioridad: "baja",
      bloqueante: false, critica: false,
      color: T.blue, icono: "◉",
      creadaEn: ahora, actualizadaEn: ahora,
      completada: false, completadaEn: null, fechaObjetivo: null, categoriaVinculada: null,
    },
  ];
};

// ─────────────────────────────────────────────────────────────
//  GRÁFICO DE FLUJO — DATOS REALES + PROYECCIÓN
//  [FIX-04] Usa historial real para meses pasados, proyección para futuros
// ─────────────────────────────────────────────────────────────
export const FACTORES_ESTACIONALES = [
  { mes: "Ene", ing: 0.82, gst: 0.95 },
  { mes: "Feb", ing: 0.88, gst: 0.96 },
  { mes: "Mar", ing: 0.95, gst: 0.97 },
  { mes: "Abr", ing: 1.02, gst: 0.98 },
  { mes: "May", ing: 1.15, gst: 1.00 },
  { mes: "Jun", ing: 1.30, gst: 1.02 },
  { mes: "Jul", ing: 1.35, gst: 1.03 },
  { mes: "Ago", ing: 1.28, gst: 1.02 },
  { mes: "Sep", ing: 1.10, gst: 1.00 },
  { mes: "Oct", ing: 0.97, gst: 0.98 },
  { mes: "Nov", ing: 0.85, gst: 0.96 },
  { mes: "Dic", ing: 0.78, gst: 0.97 },
];

export const genFlujoDatos = (kpis, historial) => {
  const mesActual = new Date().getMonth(); // 0-based
  const sigma = calcSigma(historial);

  return FACTORES_ESTACIONALES.map(({ mes, ing, gst }, i) => {
    const esPassado = i < mesActual;
    const esMesActual = i === mesActual;

    // Buscar datos reales del historial para meses pasados
    const datosReales = historial.find(h => h.mes.toLowerCase().startsWith(mes.toLowerCase()));

    if (datosReales && (esPassado || esMesActual)) {
      return {
        mes,
        ingresos: sanitizeNum(datosReales.ingresos),
        gastos: sanitizeNum(datosReales.gastos),
        util: sanitizeNum(datosReales.ingresos) - sanitizeNum(datosReales.gastos),
        esReal: true,
        sigmaUp: 0,
        sigmaDown: 0,
      };
    }

    // Proyección para meses futuros
    const ingresos = Math.round(kpis.ing * ing);
    const gastos   = Math.round(kpis.totalGastos * gst);
    const util     = ingresos - gastos;
    return {
      mes,
      ingresos,
      gastos,
      util,
      esReal: false,
      sigmaUp: Math.round(util + sigma),
      sigmaDown: Math.round(util - sigma),
    };
  });
};

// ─────────────────────────────────────────────────────────────
//  FIREBASE STUB
//  [NEW] Bloque 6 — implementación completa en Parte 4
// ─────────────────────────────────────────────────────────────
export const FIREBASE_STATUS = {
  NO_CONFIGURADO: "no_configurado",
  SIN_CONEXION:   "sin_conexion",
  SINCRONIZADO:   "sincronizado",
  ERROR:          "error",
};

// Inicializa Firebase con la config del usuario
// Retorna { ok, error } — implementación real en Parte 4
export const initFirebase = async (config) => {
  if (!config?.apiKey || !config?.projectId) {
    return { ok: false, error: "Configuración incompleta. Se requiere apiKey y projectId mínimo." };
  }
  // Stub — la implementación real usa firebase/app y firebase/firestore
  return { ok: true };
};

// ─────────────────────────────────────────────────────────────
//  FIN PARTE 1
//  Siguiente: Parte 2 — Dashboard + Sistema de Transacciones
// ─────────────────────────────────────────────────────────────
