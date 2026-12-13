/**
 * MIT License
 * Copyright (c) 2026 NIDO contributors
 * See LICENSE file for details.
 */

/**
 * nodeP2PBindings.ts — EL MÓDULO NATIVO `nido-p2p` DEL MÓVIL, EN PC.
 *
 * El transporte de TypeScript (`nativeTransport.ts`, copiado tal cual del
 * móvil) habla con una interfaz estructural, `NidoP2PBindings`. En el móvil
 * la implementa el módulo de Kotlin (Bluetooth y Wi-Fi local); aquí la
 * implementa Node solo con Wi-Fi local: un PC no habla Bluetooth con NIDO.
 *
 * Las funciones de Bluetooth responden «apagado»: `isBluetoothEnabled()` da
 * false y el transporte, al ver `startLan`, sigue solo por Wi-Fi local, que
 * es exactamente el camino que el móvil toma con el Bluetooth apagado.
 */

import type { NidoP2PBindings } from "../nativeTransport.js";
import { isLanAddress } from "./lanFraming.js";
import { NodeLanManager, type LanListener, type LanManagerDeps } from "./nodeLanManager.js";

type EventName = "onDeviceFound" | "onDiscoveryFinished" | "onConnected" | "onFrame" | "onDisconnected" | "onError";

export interface NodeP2PBindings extends NidoP2PBindings {
  /** El gestor de Wi-Fi local de debajo (diagnóstico y pruebas). */
  readonly lan: NodeLanManager;
}

export function createNodeP2PBindings(deps: LanManagerDeps = {}): NodeP2PBindings {
  const listeners = new Map<EventName, Set<(e: unknown) => void>>();
  const emit = (event: EventName, payload: unknown) => {
    for (const fn of [...(listeners.get(event) ?? [])]) {
      try {
        fn(payload);
      } catch {
        /* quien escucha no tumba el módulo */
      }
    }
  };
  const lanListener: LanListener = {
    onDeviceFound: (address, name) => emit("onDeviceFound", { address, name }),
    onConnected: (address, name, incoming) => emit("onConnected", { address, name, incoming }),
    onFrame: (address, base64) => emit("onFrame", { address, base64 }),
    onDisconnected: (address) => emit("onDisconnected", { address }),
    onError: (message) => emit("onError", { message }),
  };
  const lan = new NodeLanManager(() => lanListener, deps);

  const noBluetooth = (address: string): never => {
    throw new Error(`En PC no hay Bluetooth para NIDO: ${address} no es una dirección de Wi-Fi local.`);
  };

  const bindings: NodeP2PBindings = {
    lan,
    isBluetoothEnabled: () => false,
    requestPermissions: async () => false,
    startDiscovery: async () => {},
    stopDiscovery: async () => {},
    startServer: async () => {},
    stopServer: async () => {},
    getServerStatus: () => ({ alive: false, acceptedCount: 0, lastAcceptAt: 0 }),
    getBondedDevices: async () => [],
    startLan: () => lan.start(),
    stopLan: () => lan.stop(),
    markLanAuthenticated: (address: string) => lan.markAuthenticated(address),
    connect: async (address: string) => {
      if (!isLanAddress(address)) noBluetooth(address);
      return lan.connect(address);
    },
    sendFrame: async (address: string, base64: string) => {
      if (!isLanAddress(address)) noBluetooth(address);
      await lan.sendFrame(address, Buffer.from(base64, "base64"));
    },
    disconnect: async (address: string) => {
      if (isLanAddress(address)) lan.disconnect(address);
    },
    shutdown: () => lan.shutdown(),
    addListener: ((event: EventName, fn: (e: unknown) => void) => {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(fn);
      return () => {
        set!.delete(fn);
      };
    }) as NidoP2PBindings["addListener"],
  };
  return bindings;
}
