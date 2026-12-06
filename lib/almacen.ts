// Dónde se guarda todo: estado de cada conversación, historial, pausas, reservas y avisos.
//
// - Con UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN: en Upstash Redis (plan gratuito).
//   Es lo que hay que usar en producción: en un hosting "serverless" (Vercel, Netlify)
//   la memoria se pierde entre peticiones y el bot olvidaría en qué paso va cada cliente.
// - Sin ellas: en memoria (local, pruebas y demo).

import { estadoInicial, type Estado, type Reserva } from "./bot";
import type { MensajeHistorial } from "./ia";

export type Canal = "whatsapp" | "messenger" | "instagram" | "simulador";

export interface ReservaGuardada extends Reserva {
  id: string;
  canal: Canal;
  /** Quién reservó: número de WhatsApp, id de Messenger/Instagram o sesión del simulador. */
  persona: string;
  creada: string;
  cancelada?: boolean;
  eventoCalendario?: string;
}

export interface AvisoEquipo {
  canal: Canal;
  persona: string;
  nombre?: string;
  creada: string;
}

/** Conversación que está atendiendo una persona: el bot no contesta hasta que se reanuda. */
export interface Pausa {
  clave: string;
  canal: Canal;
  persona: string;
  nombre?: string;
  desde: string;
  hasta: string;
}

export type ResultadoPlaza = "ok" | "duplicada" | "completa";

const CADUCIDAD_S = 24 * 60 * 60; // la conversación se olvida tras 24 h sin mensajes
const HISTORIAL_S = 7 * 24 * 60 * 60;
const MAX_LISTA = 1000;
const MAX_HISTORIAL = 50;

export interface Almacen {
  leerEstado(clave: string): Promise<Estado>;
  guardarEstado(clave: string, estado: Estado): Promise<void>;
  guardarMensaje(clave: string, mensaje: MensajeHistorial): Promise<void>;
  historial(clave: string, limite?: number): Promise<MensajeHistorial[]>;
  pausar(pausa: Pausa): Promise<void>;
  leerPausa(clave: string): Promise<Pausa | null>;
  reanudar(clave: string): Promise<void>;
  listarPausas(): Promise<Pausa[]>;
  /** Ocupa una plaza de una clase sin duplicados ni pasarse del aforo (operación atómica en Redis). */
  ocuparPlaza(clase: string, persona: string, aforo: number): Promise<ResultadoPlaza>;
  liberarPlaza(clase: string, persona: string): Promise<void>;
  guardarReserva(reserva: ReservaGuardada): Promise<void>;
  listarReservas(limite?: number): Promise<ReservaGuardada[]>;
  cancelarReserva(id: string): Promise<void>;
  guardarAviso(aviso: AvisoEquipo): Promise<void>;
  listarAvisos(limite?: number): Promise<AvisoEquipo[]>;
  /** WhatsApp reintenta los avisos si no contestamos rápido; esto evita responder dos veces. */
  yaProcesado(idMensaje: string): Promise<boolean>;
}

const pausaVigente = (p: Pausa | null | undefined, ahora: number) => (p && Date.parse(p.hasta) > ahora ? p : null);

// ---------- En memoria ----------

export function crearAlmacenMemoria(ahora: () => number = Date.now): Almacen {
  const conversaciones = new Map<string, { estado: Estado; actualizada: number }>();
  const historiales = new Map<string, MensajeHistorial[]>();
  const pausas = new Map<string, Pausa>();
  const plazas = new Map<string, Set<string>>();
  const reservas: ReservaGuardada[] = [];
  const canceladas = new Set<string>();
  const avisos: AvisoEquipo[] = [];
  const idsVistos = new Set<string>();

  const recortar = <T>(lista: T[]) => (lista.length = Math.min(lista.length, MAX_LISTA));

  return {
    async leerEstado(clave) {
      const c = conversaciones.get(clave);
      if (!c || ahora() - c.actualizada > CADUCIDAD_S * 1000) return estadoInicial;
      return c.estado;
    },
    async guardarEstado(clave, estado) {
      conversaciones.delete(clave); // así la más reciente queda al final
      conversaciones.set(clave, { estado, actualizada: ahora() });
      while (conversaciones.size > MAX_LISTA) conversaciones.delete(conversaciones.keys().next().value!);
    },
    async guardarMensaje(clave, mensaje) {
      const lista = historiales.get(clave) ?? [];
      lista.push(mensaje);
      if (lista.length > MAX_HISTORIAL) lista.splice(0, lista.length - MAX_HISTORIAL);
      historiales.delete(clave);
      historiales.set(clave, lista);
      while (historiales.size > MAX_LISTA) historiales.delete(historiales.keys().next().value!);
    },
    async historial(clave, limite = MAX_HISTORIAL) {
      return (historiales.get(clave) ?? []).slice(-limite);
    },
    async pausar(pausa) {
      pausas.set(pausa.clave, pausa);
    },
    async leerPausa(clave) {
      return pausaVigente(pausas.get(clave), ahora());
    },
    async reanudar(clave) {
      pausas.delete(clave);
    },
    async listarPausas() {
      return [...pausas.values()].filter((p) => pausaVigente(p, ahora()));
    },
    async ocuparPlaza(clase, persona, aforo) {
      const ocupadas = plazas.get(clase) ?? new Set<string>();
      if (ocupadas.has(persona)) return "duplicada";
      if (ocupadas.size >= aforo) return "completa";
      ocupadas.add(persona);
      plazas.set(clase, ocupadas);
      return "ok";
    },
    async liberarPlaza(clase, persona) {
      plazas.get(clase)?.delete(persona);
    },
    async guardarReserva(reserva) {
      reservas.unshift(reserva);
      recortar(reservas);
    },
    async listarReservas(limite = 100) {
      return reservas.slice(0, limite).map((r) => (canceladas.has(r.id) ? { ...r, cancelada: true } : r));
    },
    async cancelarReserva(id) {
      canceladas.add(id);
    },
    async guardarAviso(aviso) {
      avisos.unshift(aviso);
      recortar(avisos);
    },
    async listarAvisos(limite = 100) {
      return avisos.slice(0, limite);
    },
    async yaProcesado(idMensaje) {
      if (idsVistos.has(idMensaje)) return true;
      idsVistos.add(idMensaje);
      if (idsVistos.size > MAX_LISTA * 2) idsVistos.delete(idsVistos.values().next().value!);
      return false;
    },
  };
}

// ---------- Upstash Redis (API REST, sin librerías) ----------

type Comando = (string | number)[];
type Ejecutar = (comando: Comando) => Promise<unknown>;

export function crearEjecutorUpstash(url: string, token: string, fetchFn: typeof fetch = fetch): Ejecutar {
  return async (comando) => {
    const res = await fetchFn(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(comando),
      cache: "no-store",
    });
    const datos = (await res.json()) as { result?: unknown; error?: string };
    if (!res.ok || datos.error) throw new Error(`Upstash: ${datos.error ?? res.status}`);
    return datos.result;
  };
}

// Ocupar plaza en un solo paso dentro de Redis, para que dos clientes a la vez no se cuelen.
const SCRIPT_PLAZA = `
if redis.call('SISMEMBER', KEYS[1], ARGV[1]) == 1 then return 'duplicada' end
if redis.call('SCARD', KEYS[1]) >= tonumber(ARGV[2]) then return 'completa' end
redis.call('SADD', KEYS[1], ARGV[1])
redis.call('EXPIRE', KEYS[1], ARGV[3])
return 'ok'`;

export function crearAlmacenRedis(ejecutar: Ejecutar, prefijo = "bot", ahora: () => number = Date.now): Almacen {
  const k = (s: string) => `${prefijo}:${s}`;
  const leerLista = async <T>(clave: string, limite: number): Promise<T[]> => {
    const filas = (await ejecutar(["LRANGE", k(clave), 0, limite - 1])) as string[] | null;
    return (filas ?? []).map((f) => JSON.parse(f) as T);
  };
  const anadir = async (clave: string, valor: unknown) => {
    await ejecutar(["LPUSH", k(clave), JSON.stringify(valor)]);
    await ejecutar(["LTRIM", k(clave), 0, MAX_LISTA - 1]);
  };
  const segundosHasta = (iso: string) => Math.max(1, Math.ceil((Date.parse(iso) - ahora()) / 1000));

  return {
    async leerEstado(clave) {
      const guardado = (await ejecutar(["GET", k(`conv:${clave}`)])) as string | null;
      return guardado ? (JSON.parse(guardado) as Estado) : estadoInicial;
    },
    async guardarEstado(clave, estado) {
      await ejecutar(["SET", k(`conv:${clave}`), JSON.stringify(estado), "EX", CADUCIDAD_S]);
    },
    async guardarMensaje(clave, mensaje) {
      await ejecutar(["RPUSH", k(`hist:${clave}`), JSON.stringify(mensaje)]);
      await ejecutar(["LTRIM", k(`hist:${clave}`), -MAX_HISTORIAL, -1]);
      await ejecutar(["EXPIRE", k(`hist:${clave}`), HISTORIAL_S]);
    },
    async historial(clave, limite = MAX_HISTORIAL) {
      const filas = (await ejecutar(["LRANGE", k(`hist:${clave}`), -limite, -1])) as string[] | null;
      return (filas ?? []).map((f) => JSON.parse(f) as MensajeHistorial);
    },
    async pausar(pausa) {
      await ejecutar(["SET", k(`pausa:${pausa.clave}`), JSON.stringify(pausa), "EX", segundosHasta(pausa.hasta)]);
      await ejecutar(["SADD", k("pausas"), pausa.clave]);
    },
    async leerPausa(clave) {
      const guardada = (await ejecutar(["GET", k(`pausa:${clave}`)])) as string | null;
      return pausaVigente(guardada ? (JSON.parse(guardada) as Pausa) : null, ahora());
    },
    async reanudar(clave) {
      await ejecutar(["DEL", k(`pausa:${clave}`)]);
      await ejecutar(["SREM", k("pausas"), clave]);
    },
    async listarPausas() {
      const claves = ((await ejecutar(["SMEMBERS", k("pausas")])) as string[] | null) ?? [];
      const pausas: Pausa[] = [];
      for (const clave of claves) {
        const p = await this.leerPausa(clave);
        if (p) pausas.push(p);
        else await ejecutar(["SREM", k("pausas"), clave]); // caducada: limpiamos el índice
      }
      return pausas;
    },
    async ocuparPlaza(clase, persona, aforo) {
      const r = await ejecutar(["EVAL", SCRIPT_PLAZA, 1, k(`plazas:${clase}`), persona, aforo, 30 * 24 * 60 * 60]);
      return r as ResultadoPlaza;
    },
    async liberarPlaza(clase, persona) {
      await ejecutar(["SREM", k(`plazas:${clase}`), persona]);
    },
    guardarReserva: (reserva) => anadir("reservas", reserva),
    async listarReservas(limite = 100) {
      const [lista, canceladas] = await Promise.all([
        leerLista<ReservaGuardada>("reservas", limite),
        ejecutar(["SMEMBERS", k("canceladas")]) as Promise<string[] | null>,
      ]);
      const ids = new Set(canceladas ?? []);
      return lista.map((r) => (ids.has(r.id) ? { ...r, cancelada: true } : r));
    },
    async cancelarReserva(id) {
      await ejecutar(["SADD", k("canceladas"), id]);
    },
    guardarAviso: (aviso) => anadir("avisos", aviso),
    listarAvisos: (limite = 100) => leerLista<AvisoEquipo>("avisos", limite),
    async yaProcesado(idMensaje) {
      // SET ... NX solo guarda si no existía: devuelve "OK" la primera vez y null las siguientes.
      const r = await ejecutar(["SET", k(`visto:${idMensaje}`), "1", "NX", "EX", CADUCIDAD_S]);
      return r === null;
    },
  };
}

// ---------- El que usa la app ----------

function crearAlmacen(): Almacen {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return crearAlmacenRedis(crearEjecutorUpstash(url, token), process.env.ALMACEN_PREFIJO || "bot");
  return crearAlmacenMemoria();
}

// globalThis evita que el almacén en memoria se vacíe con cada recarga en modo desarrollo.
const g = globalThis as unknown as { __almacenBot?: Almacen };
export const almacen: Almacen = (g.__almacenBot ??= crearAlmacen());
