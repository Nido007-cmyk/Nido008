/**
 * La pestaña de paquetes de conocimiento. Salió de App.tsx sin cambios.
 */
import { useEffect, useRef, useState } from "react";
import { type Boot, type ConfirmPayload, type PackRowView } from "./appTypes.ts";
import { type Strings, ConfirmFrame, fill, lookup } from "./appShared.tsx";
import { Button } from "../kit/index.ts";

// La sección de paquetes de «base de conocimiento y
// documentos» (paso 8 de E5): cada fila con su nombre, su
// origen como la interfaz lo nombra, su edición y su estado
// derivado en el proceso principal; las acciones corren por la
// puerta real y la lista se re-deriva tras cada acto. La regla
// de superficie va en su letra: una firma prueba origen e
// integridad, nunca calidad. La nota de SALVORA es texto de la
// sección, servido de su fuente única: no es una fila, no es
// un botón de compra y no trae las direcciones de la tarjeta.
export function PacksTab({ boot, refresh }: { boot: Boot; refresh: () => Promise<void> }) {
  const s = boot.strings as Strings;
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [data, setData] = useState<{ rows: PackRowView[]; note: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [packConfirm, setPackConfirm] = useState<ConfirmPayload | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const apply = (r: { rows?: PackRowView[]; note?: string }) => {
    if (r.rows) setData({ rows: r.rows, note: r.note ?? "" });
  };
  // E-EST-8 (pierna de carga): la bandera de fallo de la
  // lista. Sin ella, con data en null la pestaña enseñaba
  // título, regla y el botón de añadir, en carga y en
  // fallo para siempre. La bandera solo manda antes de
  // la primera carga buena.
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    void window.nido.packsList().then((r) => {
      if (r.ok) {
        apply(r);
        setLoadFailed(false);
      } else {
        setLoadFailed(true);
      }
    }).catch(() => {
      setLoadFailed(true);
    });
  }, []);

  // El diálogo de confirmación de la carcasa, en esta sede: la
  // petición de confirmación del proceso principal solo la
  // escucha la vista de chat (su tarjeta vive allí, acoplada a
  // la fase del turno), así que una importación pedida desde
  // esta sección quedaba sin tarjeta y colgada hasta el drenaje
  // (hallazgo de la pasada del paso 8 de E5). Esta sección
  // escucha la misma petición y pinta la misma tarjeta donde la
  // persona está: el origen que nombra es el que la puerta
  // verificó en la misma corrida que copia, y la respuesta va
  // por el mismo canal de la carcasa.
  useEffect(() => {
    const off = window.nido.onConfirmRequest((p) => {
      if (p.kind === "pack-import") setPackConfirm(p);
    });
    // Pasada como usuario (2026-12-16): la tarjeta drenada se cierra.
    const offCancelled = window.nido.onConfirmCancelled((p) => {
      setPackConfirm((cur) => (cur && p.ids.includes(cur.id) ? null : cur));
    });
    return () => {
      off();
      offCancelled();
    };
  }, []);

  const stateLabel = (row: PackRowView): string => {
    if (row.kind === "imported") return P("packsStateImported");
    switch (row.state) {
      case "current":
        return P("packsStateCurrent");
      case "outdated":
        return P("packsStateOutdated");
      case "unusable":
        return P("packsStateUnusable");
      default:
        return P("packsStateAvailable");
    }
  };
  const reasonLabel = (reason: string): string => {
    const map: Record<string, string> = {
      "missing-manifest": "packsReasonMissingManifest",
      "hash-mismatch": "packsReasonHashMismatch",
      "not-signed-by-us": "packsReasonNotSignedByUs",
      "not-a-pack": "packsReasonNotAPack",
      damaged: "packsReasonDamaged",
      "too-large": "packsReasonTooLarge",
      "insufficient-storage": "packsReasonNoSpace",
    };
    return P(map[reason] ?? "packsReasonDamaged");
  };
  // H-2: el fallo de instalación se nombra por su razón,
  // en la forma de reasonLabel: el crudo ya no se incrusta
  // en la frase (la clave del hueco, packsInstallFailed,
  // se retira de los tres locales).
  const installFailText = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("packsInstallLocked");
      case "unknown-pack":
        return P("packsInstallUnknown");
      case "pack-busy":
        return P("packsBusy");
      case "install-failed":
      default:
        return P("packsInstallFailedGeneric");
    }
  };
  // H-3: el fallo al retirar, con su mismo mapa. El
  // manejador ya atrapa lo que removePackRow lance y
  // responde remove-failed: la cadena de Electron deja de
  // ser la vía normal del fallo.
  const removeFailText = (reason?: string): string => {
    switch (reason) {
      case "locked":
        return P("packsRemoveLocked");
      case "not-imported":
        return P("packsRemoveNotImported");
      case "pack-busy":
        return P("packsBusy");
      case "remove-failed":
      default:
        return P("packsRemoveFailedGeneric");
    }
  };
  const install = async (row: PackRowView) => {
    // Ronda 14 (H-2): el gesto lee en su cabeza el busy
    // que sus botones ya leen por él: el doble clic se
    // cierra en su origen, y la guarda del principal es
    // la serialización que manda.
    if (busy != null) return;
    // §10.4: la forma de su hermana remove (B-7): el gesto
    // captura el rechazo, libera busy en finally y nombra
    // su frase de fallo.
    setBusy(row.key);
    setNotice(null);
    try {
      const r = await window.nido.packInstall(row.key);
      apply(r);
      if (!r.ok) setNotice(installFailText(r.reason));
      // La frescura de la foto (bloque 5 de la segunda
      // auditoría): instalar un paquete cambia los
      // hechos que otras vistas pintan desde la foto
      // del bootstrap (los países de Emergencia, la
      // tarjeta de Biblioteca), y esa foto solo se
      // re-deriva con el refresco de la raíz; sin esta
      // línea, la sesión en que NIDO Local se instala
      // enseñaba Emergencia sin selector hasta un
      // rearranque. Es la clase que B-4 curó para la
      // tarjeta de Biblioteca derivando al entrar;
      // aquí la cura va en el gesto que mueve el
      // hecho, que es donde la foto queda vieja.
      if (r.ok) await refresh();
    } catch {
      setNotice(installFailText(undefined));
    } finally {
      setBusy(null);
    }
  };
  // El fichero entra por esta vista (el input de fichero o el
  // arrastre sobre la sección) y su ruta viaja al proceso
  // principal, que la pasa por la puerta firmada: el paquete no
  // contiene ningún selector libre del proceso principal
  // (censo D-1 del endurecimiento de la carcasa).
  const importFromPath = async (path: string, ignoredNames: string[] = []) => {
    // Ronda 14 (H-2): la misma lectura de busy en la
    // cabeza; el arrastre la hereda por importFromFile,
    // sin camino propio.
    if (busy != null) return;
    if (!path) return;
    // §10.4: la misma forma que install y remove.
    setBusy("import");
    setNotice(null);
    // Gestos, commit B: si la caída traía más ficheros, el
    // aviso nombra los que no se importaron junto al veredicto
    // del primero, en los dos desenlaces de la puerta.
    const withIgnored = (text: string) =>
      ignoredNames.length > 0
        ? `${text}\n${fill(P("packsDropIgnored"), { names: ignoredNames.join(", ") })}`
        : text;
    try {
      const r = await window.nido.packImportPath(path);
      apply(r);
      const o = r.outcome;
      if (!o) return;
      if (o.status === "imported") {
        setNotice(withIgnored(P("packsOutcomeImported")));
        // La misma frescura que en install.
        await refresh();
      }
      else if (o.status === "already-imported") setNotice(withIgnored(P("packsOutcomeAlready")));
      else if (o.status === "cancelled") setNotice(withIgnored(P("packsOutcomeCancelled")));
      else if (o.status === "rejected")
        setNotice(withIgnored(fill(P("packsOutcomeRejected"), { reason: reasonLabel(o.reason ?? "") })));
    } catch {
      setNotice(withIgnored(installFailText(undefined)));
    } finally {
      setBusy(null);
    }
  };
  const importFromFile = (file: File | null | undefined, ignoredNames: string[] = []) => {
    if (!file) return;
    void importFromPath(window.nido.packFilePath(file), ignoredNames);
  };
  const remove = async (row: PackRowView) => {
    // Ronda 14 (H-2): la misma lectura de busy en la cabeza.
    if (busy != null) return;
    // B-7: el gesto captura el rechazo, libera busy en
    // finally y nombra su frase de fallo; con filas que
    // aplicar, el camino de respuesta es el de siempre.
    // H-3: el manejador ya atrapa lo que removePackRow
    // lance y responde remove-failed, y el gesto nombra
    // la razón con removeFailText: la frase ya no incrusta
    // ni la razón desnuda ni la cadena de Electron.
    setBusy(row.key);
    setNotice(null);
    try {
      const r = await window.nido.packRemove(row.key);
      if (r.rows) apply(r);
      if (!r.ok) setNotice(removeFailText(r.reason));
      // La misma frescura que en install: quitar un
      // paquete también mueve los hechos de la foto.
      if (r.ok) await refresh();
    } catch {
      setNotice(removeFailText(undefined));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div
      className="card"
      data-search-anchor="knowledgeBaseScreen packImport library pc:packs pc:pack pc:docs pc:lib"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        // Gestos, commit B: la caída se lee entera; entra el
        // primero y los demás se nombran en el aviso, no se
        // pierden en silencio.
        const files = e.dataTransfer.files;
        const ignored =
          files && files.length > 1 ? Array.from(files).slice(1).map((f) => f.name) : [];
        importFromFile(files?.[0], ignored);
      }}
    >
      <h3>{P("packsTitle")}</h3>
      <p>{P("packsRule")}</p>
      {data === null && (
        <p className="muted">{loadFailed ? P("packsLoadFailed") : P("packsLoading")}</p>
      )}
      {data?.rows.map((row) => (
        <div key={`${row.kind}:${row.key}`} className="row-line">
          <span>
            {row.name}
            <span className="hint-line">
              {row.originLabel}
              {row.edition ? ` · ${row.edition}` : ""}
              {row.kind === "imported" && row.importedAt
                ? ` · ${fill(P("packsImportedOn"), { date: row.importedAt.slice(0, 10) })}`
                : ""}
              {` · ${stateLabel(row)}`}
            </span>
            {row.embeddingWarning && (
              <span className="hint-line">
                {P("packsEmbeddingWarning")}
              </span>
            )}
          </span>
          {row.canInstall && (
            <Button
              label={busy === row.key ? P("packsInstalling") : row.state === "outdated" ? P("packsUpdate") : P("packsInstall")}
              icon={row.state === "outdated" ? "refresh" : "download"}
              variant="secondary"
              loading={busy === row.key}
              disabled={busy != null}
              onClick={() => void install(row)}
            />
          )}
          {row.canRemove && (
            <Button
              label={busy === row.key ? P("packsRemoving") : P("packsRemove")}
              icon="delete"
              variant="tertiary"
              loading={busy === row.key}
              disabled={busy != null}
              onClick={() => void remove(row)}
            />
          )}
        </div>
      ))}
      <div className="mt-3">
        <Button
          label={busy === "import" ? P("packsImporting") : P("packsAddFile")}
          icon="upload"
          loading={busy === "import"}
          disabled={busy != null}
          onClick={() => fileInputRef.current?.click()}
        />
        <input
          hidden
          ref={fileInputRef}
          type="file"
          accept=".sqlite"
          onChange={(e) => {
            importFromFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {packConfirm && (
        <ConfirmFrame focusKey={packConfirm.id} title={P("confirmTitle")} scope={packConfirm.scope} message={packConfirm.message}>
          <div className="confirm-actions">
            <Button
              label={P("confirmApprove")}
              icon="check"
              onClick={() => {
                window.nido.confirmResponse(packConfirm.id, true);
                setPackConfirm(null);
              }}
            />
            <Button
              label={P("confirmReject")}
              icon="close"
              variant="secondary"
              onClick={() => {
                window.nido.confirmResponse(packConfirm.id, false);
                setPackConfirm(null);
              }}
            />
          </div>
        </ConfirmFrame>
      )}
      {notice && <p>{notice}</p>}
      <div className="mt-3">
        <span className="section-label">{P("packsNoteLabel")}</span>
        <p>{data?.note ?? ""}</p>
      </div>
    </div>
  );
}
