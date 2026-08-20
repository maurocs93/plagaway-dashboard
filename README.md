# PLAGAWAY Dashboard

Dashboard financiero para un negocio de bioseguridad/fumigación en Hermosillo, Sonora.

## Descripción

PLAGAWAY Dashboard es una SPA que ayuda a gestionar las finanzas de un negocio de servicios de bioseguridad: ingresos, gastos, metas de crecimiento por etapas, reservas para activos y distribución de cobros. Está pensado para el dueño/operador del negocio, sin necesidad de backend ni cuentas de usuario: todos los datos se guardan localmente en el navegador.

## Características principales

- **Dashboard de KPIs**: margen neto/bruto, burn rate, punto de equilibrio, % de ingresos recurrentes vs. servicio único, gráfico de flujo con proyección estacional y banda de incertidumbre (±σ).
- **Transacciones**: registro de ingresos y egresos por categoría.
- **Centro de Metas**: metas de negocio organizadas en 4 etapas (Estabilidad → Tracción → Escala → Consolidación), con cálculo de tiempo estimado para alcanzarlas (TTG), evaluación de crédito y metas bloqueantes (ej. fondo de emergencia).
- **Módulo de Reservas/Activos**: cálculo de reserva mensual por depreciación de activos.
- **Distribuidor de Servicio**: registra un cobro (método de pago + comisión), calcula el neto y sugiere cómo distribuirlo entre las metas activas.
- **Alertas e insights automáticos**: reglas tipo "CFO" (burn rate crítico, margen bajo, concentración de clientes, etc.).
- **Backup**: exportación e importación de datos en JSON.

## Stack técnico

- React 18
- Vite 5
- Firebase SDK (dependencia declarada; integración parcial, ver Estado actual)
- Sin TypeScript, sin router — vista única con módulos condicionales
- Estilos inline con un objeto de design tokens (`T`)

## Estructura del proyecto

```
index.html            shell HTML, monta #root, fuentes Syne/JetBrains Mono, tema oscuro
src/main.jsx           entry point, monta <PlagawaySPA/>
src/engine.js          motor puro: schema, storage, formateo, cálculos financieros
                        (KPIs, R̄, σ, TTG, crédito, reservas, alertas), sin JSX
src/components.jsx     átomos UI (Card, Btn, Badge, inputs), gráfico SVG,
                        Dashboard, Transacciones
src/metas.jsx           MetaCard, CentroMetas (con etapas), ModuloReservas
src/distribuidor.jsx    módulo Distribuidor de Servicio (cobro → distribución a metas)
src/PlagawaySPA.jsx     componente raíz: state global, historial, integra todos los módulos
```

## Cómo correrlo localmente

```bash
npm install
npm run dev       # servidor de desarrollo (Vite)
npm run build     # build de producción en dist/
npm run preview   # sirve el build de producción localmente
```

## Persistencia de datos

Todos los datos viven por defecto en `localStorage` del navegador, bajo un schema versionado (actualmente v5). Si detecta datos de una versión anterior (v4), la app migra automáticamente al arrancar. Desde la interfaz se puede exportar un backup en JSON y volver a importarlo (con validación de versión de schema).

## Configuración de Firebase (opcional)

Existe soporte preparado para sincronizar datos con Firebase, mediante configuración que el propio usuario provee (apiKey, projectId, etc.) desde la app. No hay credenciales incluidas en el repositorio.

## Notas de despliegue

`vite.config.js` define `base: "/plagaway-dashboard/"`, lo que indica que el build está pensado para desplegarse como sitio estático bajo ese subpath (por ejemplo, GitHub Pages).

## Estado actual / limitaciones conocidas

- La integración con Firebase es un **stub**: la función de inicialización valida la configuración pero no implementa aún la sincronización real con Firestore.
