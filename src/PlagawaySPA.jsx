// ╔══════════════════════════════════════════════════════════════╗
// ║  PLAGAWAY SPA v5.0 — PARTE 4 DE 4                           ║
// ║  Configuración · Firebase · App principal · package.json    ║
// ╚══════════════════════════════════════════════════════════════╝
//
// FIXES APLICADOS EN ESTA PARTE:
//  [FIX-01] Historial variable (mín 2, máx 24 meses)
//  [FIX-02] DEF_METAS con finanzas reales en app principal
//  [FIX-03] Importación de backup JSON con validación de schema
//  [BUG-G]  kpis memoizado por valores con JSON.stringify
//  [NEW]    Firebase SDK modular v9+ (Bloque 6)
//  [NEW]    Nombre de empresa configurable (Bloque 7.2)
//  [NEW]    Responsividad completa mobile/tablet/desktop (Bloque 7.3)
//  [NEW]    Migración automática v4 → v5 con notificación
//  [NEW]    Schema migration al arrancar la app
//  [NEW]    Indicador de sincronización Firebase en header

import { useState, useMemo, useEffect, useCallback, useRef } from "react";

import {
  SCHEMA_VERSION, STORAGE_KEYS,
  T, sanitizeNum, $MXN, $Pct,
  fmtFechaCorta, clamp, uid, mesActualISO,
  persist, recall, migrarV4aV5, exportBackup, importBackup,
  DEF_FIN, DEF_HISTORIAL, DEF_CONFIG, DEF_ACTIVOS,
  DEF_METAS, calcCostoTecnico,
  calcKPIs, calcRBar, calcSigma, evalAlertas,
  FIREBASE_STATUS, initFirebase,
} from "./engine.js";

import {
  Card, Label, Num, Sub, Bar, Badge, Btn,
  InputNum, InputText, Select,
  AlertaCard, Dashboard, Transacciones,
} from "./components.jsx";

import { CentroMetas, ModuloReservas } from "./metas.jsx";
import { Distribuidor } from "./distribuidor.jsx";

// ─────────────────────────────────────────────────────────────
//  HISTORIAL CON LONGITUD VARIABLE
//  [FIX-01] Mín 2, máx 24 meses con botones agregar/eliminar
// ─────────────────────────────────────────────────────────────
const HistorialEditor = ({ historial, setHistorial }) => {
  const rBar  = useMemo(() => calcRBar(historial), [historial]);
  const sigma = useMemo(() => calcSigma(historial), [historial]);
  const confR = historial.length > 1 && rBar !== 0
    ? Math.max(0, Math.min(100, (1 - sigma / Math.abs(rBar)) * 100))
    : 0;

  const agregarMes = () => {
    if (historial.length >= 24) return;
    setHistorial(h => [...h, { mes: "Nuevo mes", ingresos: 0, gastos: 0 }]);
  };

  const eliminarMes = (i) => {
    if (historial.length <= 2) return;
    setHistorial(h => h.filter((_, j) => j !== i));
  };

  return (
    <Card style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
        <div>
          <Label>Historial de flujo — calcula R̄ promedio móvil</Label>
          <div style={{ fontSize: 10, color: T.textMuted, marginTop: 2 }}>
            {historial.length} meses · R̄ = {$MXN(rBar)}/mes · confiabilidad {confR.toFixed(0)}%
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn
            onClick={() => eliminarMes(historial.length - 1)}
            color={T.red}
            style={{ fontSize: 10, padding: "4px 10px" }}
          >
            − Eliminar último
          </Btn>
          <Btn
            onClick={agregarMes}
            color={T.em}
            style={{ fontSize: 10, padding: "4px 10px" }}
          >
            + Agregar mes
          </Btn>
        </div>
      </div>

      {historial.length <= 2 && (
        <div style={{
          fontSize: 10, color: T.amber, background: T.amberFaint,
          borderRadius: 5, padding: "6px 10px", marginBottom: 10,
        }}>
          Mínimo 2 meses para calcular R̄ y σ. Agrega más para mayor confiabilidad.
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {/* Header */}
        <div style={{
          display: "grid", gridTemplateColumns: "130px 1fr 1fr 32px",
          gap: 8, paddingBottom: 4,
          borderBottom: `1px solid ${T.border}`,
        }}>
          {["Mes", "Ingresos", "Gastos totales", ""].map((h, i) => (
            <div key={i} style={{ fontSize: 9, color: T.textMuted, letterSpacing: "0.1em" }}>{h}</div>
          ))}
        </div>

        {historial.map((mes, i) => (
          <div key={i} style={{
            display: "grid", gridTemplateColumns: "130px 1fr 1fr 32px",
            gap: 8, alignItems: "center",
          }}>
            <input
              type="text" value={mes.mes}
              onChange={e => setHistorial(h => h.map((m, j) => j === i ? { ...m, mes: e.target.value } : m))}
              style={{
                background: T.bg0, border: `1px solid ${T.border}`,
                borderRadius: 5, color: T.text, fontSize: 12,
                padding: "6px 8px", fontFamily: T.mono, outline: "none",
              }}
            />
            <div style={{ position: "relative" }}>
              <span style={{
                position: "absolute", left: 8, top: "50%",
                transform: "translateY(-50%)", fontSize: 11,
                color: T.textMuted, fontFamily: T.mono,
              }}>$</span>
              <input
                type="number" min="0" value={mes.ingresos}
                onChange={e => setHistorial(h => h.map((m, j) => j === i ? { ...m, ingresos: sanitizeNum(e.target.value) } : m))}
                style={{
                  width: "100%", boxSizing: "border-box",
                  background: T.bg0, border: `1px solid ${T.border}`,
                  borderRadius: 5, color: T.text, fontSize: 12,
                  padding: "6px 8px 6px 22px", fontFamily: T.mono, outline: "none",
                }}
              />
            </div>
            <div style={{ position: "relative" }}>
              <span style={{
                position: "absolute", left: 8, top: "50%",
                transform: "translateY(-50%)", fontSize: 11,
                color: T.textMuted, fontFamily: T.mono,
              }}>$</span>
              <input
                type="number" min="0" value={mes.gastos}
                onChange={e => setHistorial(h => h.map((m, j) => j === i ? { ...m, gastos: sanitizeNum(e.target.value) } : m))}
                style={{
                  width: "100%", boxSizing: "border-box",
                  background: T.bg0, border: `1px solid ${T.border}`,
                  borderRadius: 5, color: T.text, fontSize: 12,
                  padding: "6px 8px 6px 22px", fontFamily: T.mono, outline: "none",
                }}
              />
            </div>
            <button
              onClick={() => eliminarMes(i)}
              disabled={historial.length <= 2}
              style={{
                background: "transparent", border: "none",
                color: historial.length <= 2 ? T.textFaint : T.red,
                cursor: historial.length <= 2 ? "not-allowed" : "pointer",
                fontSize: 16, padding: 0,
              }}
            >×</button>
          </div>
        ))}
      </div>
    </Card>
  );
};

// ─────────────────────────────────────────────────────────────
//  CONFIGURACIÓN FIREBASE
//  [NEW] Bloque 6 — SDK modular v9+
// ─────────────────────────────────────────────────────────────
const ConfigFirebase = ({ config, setConfig, firebaseStatus, setFirebaseStatus }) => {
  const [draft, setDraft] = useState(() => config.firebase
    ? JSON.stringify(config.firebase, null, 2)
    : ""
  );
  const [error, setError] = useState(null);
  const [testing, setTesting] = useState(false);
  const fileRef = useRef(null);

  const guardarConfig = async () => {
    setError(null);
    try {
      const parsed = JSON.parse(draft);
      const required = ["apiKey", "projectId"];
      const missing = required.filter(k => !parsed[k]);
      if (missing.length > 0) {
        setError(`Faltan campos requeridos: ${missing.join(", ")}`);
        return;
      }
      setTesting(true);
      const result = await initFirebase(parsed);
      setTesting(false);
      if (!result.ok) { setError(result.error); return; }
      setConfig(c => ({ ...c, firebase: parsed, firebaseActivo: true }));
      setFirebaseStatus(FIREBASE_STATUS.SINCRONIZADO);
    } catch (e) {
      setTesting(false);
      setError("JSON inválido. Revisa el formato de la configuración.");
    }
  };

  const desactivar = () => {
    setConfig(c => ({ ...c, firebase: null, firebaseActivo: false }));
    setFirebaseStatus(FIREBASE_STATUS.NO_CONFIGURADO);
    setDraft("");
  };

  const handleImportJSON = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const data = JSON.parse(ev.target.result);
        // Detectar si es config de Firebase o export de cotizador
        if (data.apiKey) {
          setDraft(JSON.stringify(data, null, 2));
        } else {
          setError("Este archivo no parece ser una configuración de Firebase.");
        }
      } catch {
        setError("No se pudo leer el archivo JSON.");
      }
    };
    reader.readAsText(file);
  };

  const statusInfo = {
    [FIREBASE_STATUS.NO_CONFIGURADO]: { color: T.textMuted, label: "No configurado" },
    [FIREBASE_STATUS.SIN_CONEXION]:   { color: T.amber,     label: "Sin conexión" },
    [FIREBASE_STATUS.SINCRONIZADO]:   { color: T.em,        label: "Sincronizado" },
    [FIREBASE_STATUS.ERROR]:          { color: T.red,       label: "Error de conexión" },
  }[firebaseStatus] || { color: T.textMuted, label: "—" };

  return (
    <Card style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <Label>Conexión con Cotizador Plagaway — Firebase</Label>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <div style={{ width: 7, height: 7, borderRadius: "50%", background: statusInfo.color }} />
          <span style={{ fontSize: 10, color: statusInfo.color, fontFamily: T.mono }}>{statusInfo.label}</span>
        </div>
      </div>

      <div style={{ fontSize: 11, color: T.textMuted, lineHeight: 1.7, marginBottom: 12 }}>
        Pega la configuración de Firebase de tu proyecto (objeto JSON con <code style={{ color: T.em, background: T.bg0, padding: "1px 5px", borderRadius: 3 }}>apiKey</code>, <code style={{ color: T.em, background: T.bg0, padding: "1px 5px", borderRadius: 3 }}>projectId</code>, etc.)
        para leer cotizaciones aprobadas y pólizas activas del cotizador automáticamente.
      </div>

      <textarea
        value={draft}
        onChange={e => setDraft(e.target.value)}
        placeholder={`{\n  "apiKey": "...",\n  "authDomain": "...",\n  "projectId": "...",\n  "storageBucket": "...",\n  "messagingSenderId": "...",\n  "appId": "..."\n}`}
        rows={8}
        style={{
          width: "100%", boxSizing: "border-box",
          background: T.bg0, border: `1px solid ${T.border}`,
          borderRadius: 6, color: T.text, fontSize: 12,
          padding: "10px 12px", fontFamily: T.mono,
          outline: "none", resize: "vertical", marginBottom: 10,
        }}
      />

      {error && (
        <div style={{
          background: T.redFaint, border: `1px solid ${T.red}33`,
          borderRadius: 6, padding: "8px 12px",
          fontSize: 11, color: T.red, marginBottom: 10,
        }}>{error}</div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Btn onClick={guardarConfig} solid color={T.em}>
          {testing ? "Verificando..." : "Conectar Firebase"}
        </Btn>
        {config.firebaseActivo && (
          <Btn onClick={desactivar} danger>Desactivar conexión</Btn>
        )}
        <input ref={fileRef} type="file" accept=".json" style={{ display: "none" }} onChange={handleImportJSON} />
        <Btn onClick={() => fileRef.current?.click()} color={T.blue}>
          Cargar config desde archivo
        </Btn>
      </div>

      {/* Estructura Firestore esperada */}
      <div style={{
        marginTop: 16, background: T.bg3, borderRadius: 7,
        padding: "12px 14px",
      }}>
        <div style={{ fontSize: 9, color: T.textMuted, letterSpacing: "0.12em", marginBottom: 8 }}>
          ESTRUCTURA FIRESTORE REQUERIDA EN EL COTIZADOR
        </div>
        <pre style={{
          fontSize: 10, color: T.textFaint, fontFamily: T.mono,
          lineHeight: 1.8, margin: 0, whiteSpace: "pre-wrap",
        }}>
{`cotizaciones/{id}
  estado: "aprobada" | "borrador" | "enviada" | "rechazada"
  total: number
  tipo: "poliza" | "servicio_unico"
  cliente: string
  fecha: timestamp
  descripcion: string

polizas/{id}
  estado: "activa" | "vencida" | "cancelada"
  valorMensual: number
  cliente: string
  fechaInicio: timestamp
  fechaVencimiento: timestamp`}
        </pre>
      </div>
    </Card>
  );
};

// ─────────────────────────────────────────────────────────────
//  CONFIGURACIÓN PRINCIPAL
//  Todos los bloques de configuración agrupados
// ─────────────────────────────────────────────────────────────
const Configuracion = ({
  finanzas, setFinanzas,
  historial, setHistorial,
  config, setConfig,
  kpis,
  firebaseStatus, setFirebaseStatus,
}) => {
  const [confirmReset, setConfirmReset]   = useState(false);
  const [importError,  setImportError]    = useState(null);
  const [importOk,     setImportOk]       = useState(false);
  const fileImportRef = useRef(null);

  // [FIX-03] Importación de backup
  const handleImportBackup = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = importBackup(ev.target.result);
      if (result.ok) {
        setImportOk(true);
        setImportError(null);
        setTimeout(() => window.location.reload(), 1500);
      } else {
        setImportError(result.error);
        setImportOk(false);
      }
    };
    reader.readAsText(file);
  };

  const vld = [
    { label: "Margen neto ≥ 28%",           ok: kpis.margenNeto >= 28,               val: $Pct(kpis.margenNeto),   ref: "Objetivo bioseguridad Hermosillo" },
    { label: "Burn Rate < 75%",              ok: kpis.burnPct < 75,                   val: $Pct(kpis.burnPct),      ref: "Margen de seguridad operativa" },
    { label: "Margen bruto ≥ SIR",          ok: kpis.margenBruto >= kpis.margen*100, val: $Pct(kpis.margenBruto),  ref: `Mínimo: ${$Pct(kpis.margen*100)}` },
    { label: "Facturación > Punto Equilibrio", ok: kpis.ing >= kpis.puntoEquil,       val: $MXN(kpis.ing),          ref: `PE: ${$MXN(kpis.puntoEquil)}` },
    { label: "Utilidad > $6,000 MXN/mes",   ok: kpis.util >= 6000,                   val: $MXN(kpis.util),         ref: "Ritmo mínimo para financiar metas" },
  ];

  return (
    <div>
      {/* ── Nombre de empresa [NEW 7.2] ── */}
      <Card style={{ marginBottom: 14 }}>
        <Label>Identidad de la empresa</Label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
          <InputText
            label="Nombre de la empresa"
            value={config.nombreEmpresa || "PLAGAWAY"}
            onChange={v => setConfig(c => ({ ...c, nombreEmpresa: v }))}
          />
        </div>
      </Card>

      {/* ── Parámetros financieros ── */}
      <Card style={{ marginBottom: 14 }}>
        <Label>Parámetros financieros — recalcula todo en tiempo real</Label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
          <InputNum label="Ingresos mensuales"   value={finanzas.ingresos}          onChange={v => setFinanzas(f => ({ ...f, ingresos: v }))}          note="Facturación promedio mensual" />
          <InputNum label="Gastos Fijos"         value={finanzas.gastosFijos}        onChange={v => setFinanzas(f => ({ ...f, gastosFijos: v }))}        note="Renta, luz, internet, nómina base" />
          <InputNum label="Químicos / Insumos"   value={finanzas.gastosVariables}    onChange={v => setFinanzas(f => ({ ...f, gastosVariables: v }))}    note="Banda verde, repelentes" />
          <InputNum label="Gasolina campo"       value={finanzas.gasolina}           onChange={v => setFinanzas(f => ({ ...f, gasolina: v }))}           note="~$140–190 MXN/servicio × servicios" />
          <InputNum label="Publicidad"           value={finanzas.publicidad}         onChange={v => setFinanzas(f => ({ ...f, publicidad: v }))}         note="Facebook Ads, Google, referidos" />
          <InputNum label="Mantenimiento + EPP"  value={finanzas.mantenimiento}      onChange={v => setFinanzas(f => ({ ...f, mantenimiento: v }))}      note="Herramienta, protección" />
        </div>
        <div style={{ marginTop: 14, borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
          <Label>Margen mínimo SIR — afecta PE, triggers y auditoría</Label>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <input
              type="range" min="0.20" max="0.60" step="0.01"
              value={finanzas.margenMinimoSIR}
              onChange={e => setFinanzas(f => ({ ...f, margenMinimoSIR: sanitizeNum(e.target.value) }))}
              style={{ flex: 1, accentColor: T.em }}
            />
            <span style={{ fontSize: 14, fontFamily: T.mono, color: T.em, minWidth: 45 }}>
              {$Pct(kpis.margen * 100)}
            </span>
          </div>
        </div>
      </Card>

      {/* ── Costo laboral técnico ── */}
      <Card style={{ marginBottom: 14 }}>
        <Label>Costo laboral técnico — actualiza el trigger de contratación</Label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginTop: 10 }}>
          <InputNum label="Salario neto"           value={finanzas.costoTecnico.salario} onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, salario: v } }))} />
          <InputNum label="IMSS + INFONAVIT + SAR" value={finanzas.costoTecnico.imss}    onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, imss: v } }))} />
          <InputNum label="EPP mensual"            value={finanzas.costoTecnico.epp}     onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, epp: v } }))} />
          <InputNum label="Insumos proporcionales" value={finanzas.costoTecnico.insumos} onChange={v => setFinanzas(f => ({ ...f, costoTecnico: { ...f.costoTecnico, insumos: v } }))} />
        </div>
        <div style={{
          marginTop: 12, background: T.bg0, borderRadius: 7,
          padding: "10px 14px", display: "flex", justifyContent: "space-between",
        }}>
          <span style={{ fontSize: 12, color: T.textMuted }}>Total costo laboral mensual</span>
          <span style={{ fontSize: 14, color: T.em, fontFamily: T.mono }}>
            {$MXN(calcCostoTecnico(finanzas.costoTecnico))}
          </span>
        </div>
      </Card>

      {/* ── Historial variable [FIX-01] ── */}
      <HistorialEditor historial={historial} setHistorial={setHistorial} />

      {/* ── Firebase [NEW] ── */}
      <ConfigFirebase
        config={config} setConfig={setConfig}
        firebaseStatus={firebaseStatus}
        setFirebaseStatus={setFirebaseStatus}
      />

      {/* ── Validación SIR ── */}
      <Card style={{ marginBottom: 14 }}>
        <Label>Validación de Reglas Financieras SIR</Label>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
          {vld.map(({ label, ok, val, ref }) => (
            <div key={label} style={{
              display: "flex", alignItems: "center", gap: 12,
              background: ok ? T.emFaint : T.redFaint,
              border: `1px solid ${ok ? T.em : T.red}22`,
              borderRadius: 6, padding: "9px 12px",
            }}>
              <span style={{ color: ok ? T.em : T.red, fontFamily: T.mono, fontSize: 13, flexShrink: 0 }}>
                {ok ? "✓" : "✗"}
              </span>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, color: T.text }}>{label}</div>
                <div style={{ fontSize: 10, color: T.textMuted }}>{ref}</div>
              </div>
              <div style={{ fontSize: 13, fontFamily: T.mono, color: ok ? T.em : T.red }}>{val}</div>
            </div>
          ))}
        </div>
      </Card>

      {/* ── Gestión de datos [FIX-03] ── */}
      <Card>
        <Label>Gestión de datos — backup y restauración</Label>

        {importOk && (
          <div style={{
            background: T.emFaint, border: `1px solid ${T.em}33`,
            borderRadius: 6, padding: "8px 12px",
            fontSize: 11, color: T.em, marginBottom: 10,
          }}>
            ✓ Backup importado correctamente. Recargando...
          </div>
        )}
        {importError && (
          <div style={{
            background: T.redFaint, border: `1px solid ${T.red}33`,
            borderRadius: 6, padding: "8px 12px",
            fontSize: 11, color: T.red, marginBottom: 10,
          }}>{importError}</div>
        )}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
          <Btn onClick={exportBackup} color={T.blue}>⬇ Exportar backup JSON</Btn>

          {/* [FIX-03] Importar backup */}
          <input
            ref={fileImportRef}
            type="file" accept=".json"
            style={{ display: "none" }}
            onChange={handleImportBackup}
          />
          <Btn onClick={() => fileImportRef.current?.click()} color={T.blue}>
            ⬆ Importar backup JSON
          </Btn>

          {/* Reset con confirmación */}
          {confirmReset ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span style={{ fontSize: 11, color: T.red }}>
                Se exportará un backup antes de borrar. ¿Confirmar?
              </span>
              <Btn
                onClick={() => {
                  exportBackup();
                  Object.values(STORAGE_KEYS)
                    .filter(k => !k.startsWith("_v4"))
                    .forEach(k => { try { localStorage.removeItem(k); } catch {} });
                  window.location.reload();
                }}
                danger
              >Confirmar reset</Btn>
              <Btn onClick={() => setConfirmReset(false)}>Cancelar</Btn>
            </div>
          ) : (
            <Btn onClick={() => setConfirmReset(true)} danger>Reiniciar app</Btn>
          )}
        </div>
        <Sub style={{ marginTop: 8 }}>
          El backup se descarga automáticamente antes de cualquier reset.
          Schema v{SCHEMA_VERSION}.
        </Sub>
      </Card>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────
//  APP PRINCIPAL — PlagawaySPA
//  [BUG-G]  kpis memoizado por JSON.stringify
//  [FIX-02] DEF_METAS recibe finanzas reales
//  [NEW]    Migración v4→v5 al arrancar
//  [NEW]    Indicador Firebase en header
//  [NEW]    Responsividad completa [7.3]
// ─────────────────────────────────────────────────────────────
export default function PlagawaySPA() {
  // ── Migración v4→v5 al arrancar ──
  const [migracionMsg, setMigracionMsg] = useState(null);
  useEffect(() => {
    const migro = migrarV4aV5();
    if (migro) {
      setMigracionMsg("Datos migrados a v5 correctamente.");
      setTimeout(() => setMigracionMsg(null), 4000);
    }
  }, []);

  // ── Estado global ──
  const [tab,           setTab]           = useState("dashboard");
  const [finanzas,      setFinanzas]      = useState(() => recall(STORAGE_KEYS.fin,      DEF_FIN));
  const [historial,     setHistorial]     = useState(() => recall(STORAGE_KEYS.historial, DEF_HISTORIAL));
  const [transacciones, setTransacciones] = useState(() => recall(STORAGE_KEYS.transacciones, []));
  const [activos,       setActivos]       = useState(() => recall(STORAGE_KEYS.activos,  DEF_ACTIVOS));
  const [config,        setConfig]        = useState(() => recall(STORAGE_KEYS.config,   DEF_CONFIG));

  // [FIX-02] DEF_METAS con finanzas reales, no DEF_FIN
  const [metas, setMetas] = useState(() =>
    recall(STORAGE_KEYS.metas, null) || DEF_METAS(recall(STORAGE_KEYS.fin, DEF_FIN))
  );

  const [firebaseStatus, setFirebaseStatus] = useState(
    config.firebaseActivo ? FIREBASE_STATUS.SINCRONIZADO : FIREBASE_STATUS.NO_CONFIGURADO
  );

  // ── Persistencia ──
  useEffect(() => persist(STORAGE_KEYS.fin,           finanzas),      [finanzas]);
  useEffect(() => persist(STORAGE_KEYS.metas,         metas),         [metas]);
  useEffect(() => persist(STORAGE_KEYS.historial,     historial),     [historial]);
  useEffect(() => persist(STORAGE_KEYS.transacciones, transacciones), [transacciones]);
  useEffect(() => persist(STORAGE_KEYS.activos,       activos),       [activos]);
  useEffect(() => persist(STORAGE_KEYS.config,        config),        [config]);

  // ── Motor financiero ──
  // [BUG-G FIX] Memoizar kpis por valores con JSON.stringify
  const finKey = JSON.stringify(finanzas);
  const txMesActual = useMemo(() => {
    const mes = mesActualISO();
    return transacciones.filter(t => t.fecha?.startsWith(mes));
  }, [transacciones]);

  const kpis    = useMemo(() => calcKPIs(finanzas, txMesActual.length > 0 ? txMesActual : null), [finKey, txMesActual]);
  const rBar    = useMemo(() => calcRBar(historial),  [historial]);
  const sigma   = useMemo(() => calcSigma(historial), [historial]);
  const alertas = useMemo(() => evalAlertas(kpis, metas), [kpis, metas]);

  // ── Responsividad ──
  const [windowW, setWindowW] = useState(() => typeof window !== "undefined" ? window.innerWidth : 1080);
  useEffect(() => {
    const handler = () => setWindowW(window.innerWidth);
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, []);
  const isMobile = windowW < 768;
  const isTablet = windowW >= 768 && windowW < 1080;

  // ── Tabs ──
  const critCount = alertas.filter(a => a.nivel === "critico").length;
  const nombreEmpresa = config.nombreEmpresa || "PLAGAWAY";

  const TABS = [
    { id: "dashboard",    icon: "▣", label: "Dashboard"       },
    { id: "transacciones",icon: "≡", label: "Transacciones"   },
    { id: "metas",        icon: "◈", label: "Metas"           },
    { id: "reservas",     icon: "◎", label: "Reservas"        },
    { id: "distribuidor", icon: "÷", label: "Distribuir Servicio" },
    { id: "config",       icon: "⚙", label: "Configuración"   },
  ];

  const healthColor = kpis.margenNeto >= 25 ? T.em : kpis.margenNeto >= 15 ? T.amber : T.red;
  const healthLabel = kpis.margenNeto >= 25 ? "Salud: OK" : kpis.margenNeto >= 15 ? "Precaución" : "Riesgo crítico";

  const fbStatusInfo = {
    [FIREBASE_STATUS.NO_CONFIGURADO]: { color: T.textFaint,  label: "Firebase: no config" },
    [FIREBASE_STATUS.SIN_CONEXION]:   { color: T.amber,      label: "Firebase: sin conexión" },
    [FIREBASE_STATUS.SINCRONIZADO]:   { color: T.em,         label: "Firebase: sincronizado" },
    [FIREBASE_STATUS.ERROR]:          { color: T.red,        label: "Firebase: error" },
  }[firebaseStatus];

  const tabLabel = (tab) => {
    if (tab === "dashboard")     return "Panel de Control Financiero";
    if (tab === "transacciones") return "Registro de Transacciones";
    if (tab === "metas")         return "Hoja de Ruta de Crecimiento";
    if (tab === "reservas")      return "Módulo de Reservas Financieras";
    return "Configuración de Parámetros";
  };

  return (
    <div style={{
      fontFamily: T.sans,
      background: T.bg0,
      minHeight: "100vh",
      color: T.text,
      display: "flex",
      flexDirection: "column",
    }}>

      {/* ── TOPBAR ── */}
      <div style={{
        background: T.bg1,
        borderBottom: `1px solid ${T.border}`,
        padding: isMobile ? "0 14px" : "0 24px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        height: isMobile ? 50 : 54,
        position: "sticky",
        top: 0,
        zIndex: 100,
        gap: 8,
      }}>
        {/* Brand */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <div style={{
            width: isMobile ? 26 : 30,
            height: isMobile ? 26 : 30,
            background: T.emFaint,
            border: `1px solid ${T.em}55`,
            borderRadius: 7,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: isMobile ? 12 : 14,
            color: T.em, fontWeight: 700,
          }}>P</div>
          {!isMobile && (
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>{nombreEmpresa}</div>
              <div style={{ fontSize: 8, color: T.textMuted, letterSpacing: "0.18em", fontFamily: T.mono }}>
                CONTROL FINANCIERO v5.0
              </div>
            </div>
          )}
        </div>

        {/* Tabs — en móvil solo iconos */}
        <div style={{ display: "flex", gap: isMobile ? 2 : 3, overflow: "auto" }}>
          {TABS.map(({ id, icon, label }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              style={{
                background: tab === id ? `${T.em}14` : "transparent",
                border: `1px solid ${tab === id ? T.em + "44" : "transparent"}`,
                color: tab === id ? T.em : T.textMuted,
                borderRadius: 6,
                padding: isMobile ? "5px 9px" : "5px 12px",
                fontSize: isMobile ? 13 : 12,
                cursor: "pointer",
                fontFamily: T.mono,
                display: "flex", alignItems: "center", gap: 5,
                whiteSpace: "nowrap",
                transition: "all 0.15s",
              }}
            >
              <span>{icon}</span>
              {!isMobile && <span>{label}</span>}
              {id === "dashboard" && critCount > 0 && (
                <span style={{
                  background: T.red, color: "#fff",
                  borderRadius: "50%", width: 14, height: 14,
                  fontSize: 8, display: "flex",
                  alignItems: "center", justifyContent: "center",
                  fontWeight: 700,
                }}>{critCount}</span>
              )}
            </button>
          ))}
        </div>

        {/* Status — oculto en móvil */}
        {!isMobile && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {/* Indicador Firebase */}
            <div
              onClick={() => setTab("config")}
              style={{
                display: "flex", alignItems: "center", gap: 5,
                fontSize: 9, color: fbStatusInfo.color,
                cursor: "pointer", fontFamily: T.mono,
              }}
            >
              <div style={{ width: 6, height: 6, borderRadius: "50%", background: fbStatusInfo.color }} />
              {!isTablet && fbStatusInfo.label}
            </div>
            {/* Salud */}
            <div style={{
              fontSize: 10, color: healthColor,
              background: healthColor + "14",
              border: `1px solid ${healthColor}33`,
              borderRadius: 4, padding: "4px 10px",
              fontFamily: T.mono,
            }}>
              ● {healthLabel}
            </div>
            <div style={{ fontSize: 10, color: T.textMuted, fontFamily: T.mono }}>
              {$MXN(kpis.util)}/mes
            </div>
          </div>
        )}
      </div>

      {/* ── NOTIFICACIÓN DE MIGRACIÓN ── */}
      {migracionMsg && (
        <div style={{
          background: T.emFaint,
          border: `1px solid ${T.em}33`,
          padding: "8px 24px",
          fontSize: 11, color: T.em,
          display: "flex", alignItems: "center", gap: 8,
        }}>
          ✓ {migracionMsg}
        </div>
      )}

      {/* ── CONTENIDO ── */}
      <div style={{ flex: 1, overflowY: "auto" }}>
        <div style={{
          maxWidth: 1080,
          margin: "0 auto",
          padding: isMobile ? "14px 14px 80px" : "20px 20px 48px",
        }}>
          {/* Sub-header de sección */}
          <div style={{
            marginBottom: 18,
            borderBottom: `1px solid ${T.border}`,
            paddingBottom: 12,
          }}>
            <div style={{
              fontSize: 9, color: T.textMuted,
              letterSpacing: "0.16em", fontFamily: T.mono,
              textTransform: "uppercase", marginBottom: 3,
            }}>
              {nombreEmpresa} · {TABS.find(t => t.id === tab)?.label}
            </div>
            <div style={{ fontSize: isMobile ? 16 : 18, fontWeight: 700, color: T.text }}>
              {tabLabel(tab)}
            </div>
          </div>

          {/* Secciones */}
          {tab === "dashboard" && (
            <Dashboard
              kpis={kpis} finanzas={finanzas} metas={metas}
              alertas={alertas} rBar={rBar} sigma={sigma}
              historial={historial} transacciones={transacciones}
              activos={activos}
            />
          )}
          {tab === "transacciones" && (
            <Transacciones
              transacciones={transacciones}
              setTransacciones={setTransacciones}
            />
          )}
          {tab === "metas" && (
            <CentroMetas
              metas={metas} setMetas={setMetas}
              kpis={kpis} rBar={rBar} finanzas={finanzas}
            />
          )}
          {tab === "reservas" && (
            <ModuloReservas
              finanzas={finanzas} setFinanzas={setFinanzas}
              kpis={kpis}
              activos={activos} setActivos={setActivos}
            />
          )}
          {tab === "distribuidor" && (
  <Distribuidor
    metas={metas}
    kpis={kpis}
    setTransacciones={setTransacciones}
  />
)}
          {tab === "config" && (
            <Configuracion
              finanzas={finanzas} setFinanzas={setFinanzas}
              historial={historial} setHistorial={setHistorial}
              config={config} setConfig={setConfig}
              kpis={kpis}
              firebaseStatus={firebaseStatus}
              setFirebaseStatus={setFirebaseStatus}
            />
          )}
        </div>
      </div>

      {/* ── STATUSBAR ── */}
      <div style={{
        background: T.bg1,
        borderTop: `1px solid ${T.border}`,
        padding: isMobile ? "4px 14px" : "5px 24px",
        display: "flex",
        justifyContent: "space-between",
        flexShrink: 0,
      }}>
        <span style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono }}>
          {nombreEmpresa} ENGINE v5.0 · MXN · {new Date().toLocaleDateString("es-MX")}
        </span>
        <span style={{ fontSize: 9, color: T.textFaint, fontFamily: T.mono }}>
          PE: {$MXN(kpis.puntoEquil)}/mes · R̄: {$MXN(rBar)}/mes
        </span>
      </div>

      {/* ── NAVEGACIÓN INFERIOR EN MÓVIL [7.3] ── */}
      {isMobile && (
        <div style={{
          position: "fixed", bottom: 0, left: 0, right: 0,
          background: T.bg1,
          borderTop: `1px solid ${T.border}`,
          display: "flex",
          zIndex: 200,
          height: 56,
        }}>
          {TABS.map(({ id, icon, label }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              style={{
                flex: 1, background: "transparent", border: "none",
                display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                gap: 3, cursor: "pointer",
                color: tab === id ? T.em : T.textMuted,
                fontSize: 10, fontFamily: T.mono,
                position: "relative",
              }}
            >
              <span style={{ fontSize: 16 }}>{icon}</span>
              <span style={{ fontSize: 8 }}>{label.split(" ")[0]}</span>
              {id === "dashboard" && critCount > 0 && (
                <span style={{
                  position: "absolute", top: 6, right: "calc(50% - 14px)",
                  background: T.red, color: "#fff",
                  borderRadius: "50%", width: 12, height: 12,
                  fontSize: 7, display: "flex",
                  alignItems: "center", justifyContent: "center",
                }}>{critCount}</span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
