import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import PlagawaySPA from "./PlagawaySPA.jsx";

const container = document.getElementById("root");

if (!container) {
  throw new Error("[PLAGAWAY] No se encontró el elemento #root en el DOM.");
}

createRoot(container).render(
  <StrictMode>
    <PlagawaySPA />
  </StrictMode>
);
