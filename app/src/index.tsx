import React from "react";
import ReactDOM from "react-dom/client";
import {App} from "./App/App.tsx";
import "./index.css";
import "./kit/kit.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);

// R-3 del censo de herencia: el oyente heredado
// window.ipcRenderer.on("main-process-message", …) salió con la vía
// del scaffold. El puente de la casa no expone ipcRenderer ni admite
// ese canal, y el proceso principal ya no emite mensajes de prueba:
// el arranque del renderizador no escucha ningún canal.
//
// B-3 (tanda 14): ninguna fuente entra por un paquete. Desde la UI
// común (2026-12-12) la hoja de tokens declara las @font-face de
// Atkinson Hyperlegible Next y Source Serif 4, las del móvil, alojadas
// en public/fonts con su licencia OFL; Inter salió.
