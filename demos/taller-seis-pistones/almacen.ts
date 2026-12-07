// Memoria de la demo del taller, separada de la de Forja Gym (lib/almacen.ts).
// Solo vive en el proceso: no usa Redis, así que no comparte datos con el gimnasio.
// Sirve para el simulador y para el vídeo. Al reiniciar el servidor, se olvida.

import { estadoInicial, type Estado } from "./bot";
import type { Cita } from "./bot";
import type { MensajeHistorial } from "./ia";

export interface CitaGuardada extends Cita {
  id: string;
  persona: string;
  creada: string;
  cancelada?: boolean;
}

export interface Pausa {
  clave: string;
  persona: string;
  desde: string;
  hasta: string;
}

export type ResultadoHueco = "ok" | "duplicada" | "completa";

const CADUCIDAD_MS = 24 * 60 * 60 * 1000;
const MAX_HISTORIAL = 50;

export interface Almacen {
  leerEstado(clave: string): Promise<Estado>;
  guardarEstado(clave: string, estado: Estado): Promise<void>;
  guardarMensaje(clave: string, mensaje: MensajeHistorial): Promise<void>;
  historial(clave: string, limite?: number): Promise<MensajeHistorial[]>;
  pausar(pausa: Pausa): Promise<void>;
  leerPausa(clave: string): Promise<Pausa | null>;
  reanudar(clave: string): Promise<void>;
  ocuparHueco(hueco: string, persona: string, aforo: number): Promise<ResultadoHueco>;
  liberarHueco(hueco: string, persona: string): Promise<void>;
  guardarCita(cita: CitaGuardada): Promise<void>;
  listarCitas(): Promise<CitaGuardada[]>;
  cancelarCita(id: string): Promise<void>;
}

export function crearAlmacenMemoria(ahora: () => number = Date.now): Almacen {
  const conversaciones = new Map<string, { estado: Estado; actualizada: number }>();
  const historiales = new Map<string, MensajeHistorial[]>();
  const pausas = new Map<string, Pausa>();
  const huecos = new Map<string, Set<string>>();
  const citas: CitaGuardada[] = [];
  const canceladas = new Set<string>();

  return {
    async leerEstado(clave) {
      const c = conversaciones.get(clave);
      if (!c || ahora() - c.actualizada > CADUCIDAD_MS) return { ...estadoInicial };
      return c.estado;
    },
    async guardarEstado(clave, estado) {
      conversaciones.set(clave, { estado, actualizada: ahora() });
    },
    async guardarMensaje(clave, mensaje) {
      const lista = historiales.get(clave) ?? [];
      lista.push(mensaje);
      if (lista.length > MAX_HISTORIAL) lista.splice(0, lista.length - MAX_HISTORIAL);
      historiales.set(clave, lista);
    },
    async historial(clave, limite = MAX_HISTORIAL) {
      return (historiales.get(clave) ?? []).slice(-limite);
    },
    async pausar(pausa) {
      pausas.set(pausa.clave, pausa);
    },
    async leerPausa(clave) {
      const p = pausas.get(clave);
      if (!p || Date.parse(p.hasta) <= ahora()) return null;
      return p;
    },
    async reanudar(clave) {
      pausas.delete(clave);
    },
    async ocuparHueco(hueco, persona, aforo) {
      const ocupadas = huecos.get(hueco) ?? new Set<string>();
      if (ocupadas.has(persona)) return "duplicada";
      if (ocupadas.size >= aforo) return "completa";
      ocupadas.add(persona);
      huecos.set(hueco, ocupadas);
      return "ok";
    },
    async liberarHueco(hueco, persona) {
      huecos.get(hueco)?.delete(persona);
    },
    async guardarCita(cita) {
      citas.unshift(cita);
    },
    async listarCitas() {
      return citas.map((c) => (canceladas.has(c.id) ? { ...c, cancelada: true } : c));
    },
    async cancelarCita(id) {
      canceladas.add(id);
    },
  };
}

const CLAVE_GLOBAL = "__almacenTallerSeisPistones";

function crear(): Almacen {
  return crearAlmacenMemoria();
}

const g = globalThis as unknown as Record<string, Almacen | undefined>;
export const almacen: Almacen = (g[CLAVE_GLOBAL] ??= crear());
