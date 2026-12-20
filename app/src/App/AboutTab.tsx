/**
 * La pestaña Acerca de. Salió de App.tsx sin cambios.
 */
import { useContext, useEffect, useState } from "react";
import { type Boot } from "./appTypes.ts";
import { type Strings, ToastContext, fill, lookup } from "./appShared.tsx";
import { Button } from "../kit/index.ts";

export function AboutTab({ boot, goLibrary }: { boot: Boot; goLibrary: () => void }) {
  const s = boot.strings as Strings;
  const A = (k: string) => lookup(s, "aboutScreen", k);
  const P = (k: string) => lookup(s, "pcSurface", k);
  const about = boot.about;
  // UI B · UI-5: el hecho cumplido (el copiado) avisa
  // por el toast de la raíz, con el texto de la tarjeta
  // que copió; la tarjeta ya no pinta nota propia.
  const notify = useContext(ToastContext);
  // PF19 (auditoría 2026-12-15): si el navegador no se abre, la
  // persona lo sabe; antes el botón no hacía nada visible.
  const openOut = (url: string) => {
    void Promise.resolve(window.nido.openExternal(url))
      .then((r: unknown) => {
        if (r && typeof r === "object" && (r as { ok?: unknown }).ok === false) throw new Error("not-opened");
      })
      .catch(() => notify(P("openExternalFailed")));
  };
  const copy = async (text: string, mark: string) => {
    await window.nido.copyText(text);
    if (mark === "report") notify(A("reportCopied"));
    else notify(A("developmentCopied"));
  };
  // T-UI-C (S-2): el botón de actualizaciones llama la
  // función ya expuesta por el preload y enseña su
  // resultado. §10.9 (cargo 4) completa la pintura con
  // los estados que la carcasa sí cobra (shell.ts):
  // «checked» trae su versión y se nombra con ella;
  // «check-failed» y la caída del canal pintan su
  // clave de fallo; sin fuente se sigue diciendo en
  // llano, como se midió en el paquete real.
  // F-13 (auditoría de Claude a PC): el botón solo se
  // pinta si hay fuente configurada. En el instalado sin
  // app-update.yml su única salida era la nota de «sin
  // fuente», y el rótulo prometía lo que esa salida
  // negaba; sin fuente (o mientras la pregunta no se ha
  // respondido, o si el canal cae: ninguna promesa se
  // pinta sin la fuente probada) la tarjeta deja la
  // línea fija de comprobación manual. La pregunta va
  // por su canal de solo lectura: no lanza comprobación
  // alguna ni cuenta como petición.
  const [updateSource, setUpdateSource] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    window.nido
      .updateSourceConfigured()
      .then((r) => {
        if (live) setUpdateSource(r?.configured === true);
      })
      .catch(() => {
        if (live) setUpdateSource(false);
      });
    return () => {
      live = false;
    };
  }, []);
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const checkUpdates = async () => {
    const r = (await window.nido.checkForUpdates().catch(() => null)) as {
      state?: string;
      version?: string | null;
    } | null;
    if (r?.state === "no-update-source") setUpdateNote(P("updatesNoSource"));
    else if (r?.state === "update-available" && r.version)
      setUpdateNote(fill(P("updatesAvailable"), { version: r.version }));
    else if (r?.state === "checked" && r.version)
      setUpdateNote(fill(P("updatesChecked"), { version: r.version }));
    else setUpdateNote(P("updatesCheckFailed"));
  };
  // ARR-P2: la foto sin sesión trae el Acerca de en null;
  // esta pestaña solo se monta con sesión, donde la foto lo
  // trae entero. La guarda deja el tipo honesto sin cambiar
  // ningún camino alcanzable.
  if (!about) return null;
  return (
    <>
      <div className="card card-centered" data-search-anchor="pc:about">
        <img src="/mascot-nido.png" alt="" width={120} height={120} />
        <h2>NIDO</h2>
        <p>{A("heroSubtitle")}</p>
        <span className="source-chip">
          {fill(A("versionBadge"), { version: about.version, build: about.build })}
        </span>
        {updateSource === true ? (
          <>
            <div className="confirm-actions">
              <Button label={P("updatesCheck")} icon="refresh" variant="secondary" onClick={() => void checkUpdates()} />
            </div>
            {updateNote && <p>{updateNote}</p>}
          </>
        ) : (
          <p>{P("updatesManualLine")}</p>
        )}
      </div>
      <div className="card" data-search-anchor="aboutScreen licenses pc:licensesOpenNote">
        <h3>{A("repoTitle")}</h3>
        <p>{A("repoBody")}</p>
        <p>{about.copyrightLine}</p>
        <button className="mono-box" onClick={() => openOut(about.repoOpenUrl)}>
          {about.repoUrl}
        </button>
        <h3>{A("licensesTitle")}</h3>
        <p>{A("licensesBody")}</p>
        {/* E14: la atribución ODbL de la familia de lugares,
            presente y legible en el Acerca de (el tercer sitio
            del sello de la capa). */}
        <p>{lookup(s, "licenses", "placesBody")}</p>
        <p className="muted">{P("licensesOpenNote")}</p>
        {/* E8 (paso 9, §9): el trato honesto de los avisos en
            un PC, también en el Acerca de. */}
        <h3>{A("noticesTitle")}</h3>
        <p>{A("noticesBody")}</p>
      </div>
      <div className="card">
        <h3>{A("developmentTitle")}</h3>
        <p>{A("developmentBody")}</p>
        <span className="section-label">{A("developmentSolanaLabel")}</span>
        <button className="mono-box" onClick={() => void copy(about.solanaAddress, "sol")}>
          {about.solanaAddress}
        </button>
        <span className="section-label">{A("developmentBaseLabel")}</span>
        <button className="mono-box" onClick={() => void copy(about.baseAddress, "base")}>
          {about.baseAddress}
        </button>
        <div className="confirm-actions">
          <Button label={`${A("developmentCopy")} · Solana`} icon="copy" variant="secondary" onClick={() => void copy(about.solanaAddress, "sol")} />
          <Button label={`${A("developmentCopy")} · Base`} icon="copy" variant="secondary" onClick={() => void copy(about.baseAddress, "base")} />
        </div>
      </div>
      <div className="card">
        <p>{about.salvoraNote}</p>
      </div>
      <div className="card">
        <h3>{A("reportTitle")}</h3>
        <p>{A("reportBody")}</p>
        <pre className="mono-box pre-wrap">
          {about.report}
        </pre>
        <div className="confirm-actions">
          <Button label={A("reportCopy")} icon="copy" variant="secondary" onClick={() => void copy(about.report, "report")} />
          <Button label={A("reportOpen")} icon="external" variant="secondary" onClick={() => openOut(about.reportOpenUrl)} />
        </div>
      </div>
      <div className="card">
        <h3>{A("mobileTitle")}</h3>
        <p>{A("mobileBody")}</p>
        {about.mobileCardUrl && (
          <Button label={A("mobileOpen")} icon="external" variant="secondary" onClick={() => openOut(about.mobileCardUrl as string)} />
        )}
      </div>
      <Button label={A("guideLink")} icon="library" variant="tertiary" onClick={goLibrary} />
    </>
  );
}
