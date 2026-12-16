/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * La tarjeta de confirmación de una acción que otra app pidió por la API
 * local (kinds «local-api-tool» y «local-api-policy»). Vive en la raíz
 * de la app y no en el chat: la persona puede estar en cualquier sección
 * cuando llega, y una petición sin tarjeta quedaría colgada. Se cubre la
 * pantalla hasta que la persona aprueba o rechaza; no se cierra sola ni
 * al pulsar fuera. Si no responde, la parada, el bloqueo o el cierre de
 * la ventana la resuelven en «no» (drainPendingConfirms).
 */
import { useEffect, useState } from "react";
import { type ConfirmPayload } from "./appTypes.ts";
import { ConfirmFrame, type Strings, lookup, useDialogFocus } from "./appShared.tsx";
import { Button } from "../kit/index.ts";

export const LOCAL_API_CONFIRM_KINDS: readonly string[] = ["local-api-tool", "local-api-policy"];

export function LocalApiConfirm({ s }: { s: Strings }) {
  const P = (k: string) => lookup(s, "pcSurface", k);
  const [confirm, setConfirm] = useState<ConfirmPayload | null>(null);
  useEffect(() => {
    const offConfirm = window.nido.onConfirmRequest((p) => {
      if (LOCAL_API_CONFIRM_KINDS.includes(p.kind)) setConfirm(p);
    });
    const offLock = window.nido.onVaultLocked(() => setConfirm(null));
    // La otra app colgó o la persona escribió en el chat: la carcasa ya
    // respondió «no» por ella, y la tarjeta no puede quedarse abierta.
    const offCancelled = window.nido.onConfirmCancelled((p) => {
      setConfirm((cur) => (cur && p.ids.includes(cur.id) ? null : cur));
    });
    return () => {
      offConfirm();
      offLock();
      offCancelled();
    };
  }, []);
  if (!confirm) return null;
  return <LocalApiConfirmDialog confirm={confirm} P={P} done={() => setConfirm(null)} />;
}

function LocalApiConfirmDialog({ confirm, P, done }: { confirm: ConfirmPayload; P: (k: string) => string; done: () => void }) {
  const dialog = useDialogFocus<HTMLDivElement>();
  const answer = (approved: boolean) => {
    window.nido.confirmResponse(confirm.id, approved);
    done();
  };
  return (
    <div className="palette-veil">
      <div className="palette" ref={dialog.ref} role="dialog" aria-modal="true" aria-label={confirm.title ?? P("confirmTitle")} onKeyDown={dialog.onKeyDown}>
        <ConfirmFrame focusKey={confirm.id} title={confirm.title ?? P("confirmTitle")} scope={confirm.scope} message={confirm.message}>
          <div className="confirm-actions">
            <Button label={P("confirmApprove")} icon="check" onClick={() => answer(true)} />
            <Button label={P("confirmReject")} variant="secondary" icon="close" onClick={() => answer(false)} />
          </div>
        </ConfirmFrame>
      </div>
    </div>
  );
}
