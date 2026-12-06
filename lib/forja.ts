// Conexión opcional con el programa de gestión del negocio (Forja Gestión).
//
// Sin configurar, el bot guarda las reservas por su cuenta (lib/almacen.ts).
// Con FORJA_API_URL y FORJA_API_KEY, las plazas las lleva el programa del
// negocio: el bot le pide reservar, listar y cancelar por su API. Así el bot,
// la web de socios y el panel del gimnasio ven siempre las mismas plazas, y un
// socio que escribe por WhatsApp reserva con su cuenta de siempre.
//
// El programa decide; el bot solo traduce su respuesta a un mensaje.

import type { Canal } from "./almacen";
import type { Reserva } from "./bot";

export type CodigoForja =
  | "ok"
  | "ya_reservada"
  | "completa"
  | "prueba_usada" // ya gastó su clase de prueba gratuita
  | "plan_sin_clases" // es socio, pero su plan no incluye clases
  | "no_activo" // es socio, pero su cuenta está en pausa o de baja
  | "no_existe"
  | "cancelada"
  | "pasada"
  | "sin_reserva"
  | "datos_no_validos"
  | "error"; // no se ha podido hablar con el programa

export interface ResultadoForja {
  codigo: CodigoForja;
  /** "socio" si el teléfono es de un socio; "prueba" si es una clase de prueba. */
  tipo?: "socio" | "prueba";
}

export interface ReservaForja {
  /** Identificador para cancelar: "ses-123". */
  id: string;
  sesion: number;
  clase: string;
  entrenador: string;
  tipo: "socio" | "prueba";
  fecha: string; // "2026-11-30"
  hora: string; // "18:30"
  dia: string; // "lunes 30/11"
}

export interface ConexionForja {
  reservar(canal: Canal, persona: string, reserva: Reserva): Promise<ResultadoForja>;
  /** null si no se ha podido consultar. */
  listar(canal: Canal, persona: string): Promise<ReservaForja[] | null>;
  cancelar(canal: Canal, persona: string, sesion: number): Promise<CodigoForja>;
}

const ESPERA_MS = 8000;

export function crearConexionForja(url: string, clave: string, fetchFn: typeof fetch = fetch): ConexionForja {
  const direccion = `${url.replace(/\/+$/, "")}/api/bot/reservas`;

  /** Hace la llamada y devuelve el JSON, o null si algo falla (red, clave, error del programa). */
  async function llamar(metodo: "GET" | "POST" | "DELETE", datos: Record<string, string | number>): Promise<Record<string, unknown> | null> {
    try {
      const destino = new URL(direccion);
      const peticion: RequestInit = {
        method: metodo,
        headers: { authorization: `Bearer ${clave}`, "content-type": "application/json" },
        signal: AbortSignal.timeout(ESPERA_MS),
        cache: "no-store",
      };
      if (metodo === "GET") {
        for (const [nombre, valor] of Object.entries(datos)) destino.searchParams.set(nombre, String(valor));
      } else {
        peticion.body = JSON.stringify(datos);
      }
      const respuesta = await fetchFn(destino, peticion);
      if (!respuesta.ok) {
        console.error(`Forja Gestión ha contestado ${respuesta.status} a ${metodo}`);
        return null;
      }
      return (await respuesta.json()) as Record<string, unknown>;
    } catch (error) {
      console.error("No se ha podido conectar con Forja Gestión:", error instanceof Error ? error.message : error);
      return null;
    }
  }

  return {
    async reservar(canal, persona, reserva) {
      const r = await llamar("POST", {
        canal,
        contacto: persona,
        nombre: reserva.nombre,
        fecha: reserva.fecha,
        hora: reserva.hora,
        clase: reserva.clase,
      });
      if (!r || typeof r.codigo !== "string") return { codigo: "error" };
      return { codigo: r.codigo as CodigoForja, ...(r.tipo === "socio" || r.tipo === "prueba" ? { tipo: r.tipo } : {}) };
    },

    async listar(canal, persona) {
      const r = await llamar("GET", { canal, contacto: persona });
      return r && Array.isArray(r.reservas) ? (r.reservas as ReservaForja[]) : null;
    },

    async cancelar(canal, persona, sesion) {
      const r = await llamar("DELETE", { canal, contacto: persona, sesion });
      return r && typeof r.codigo === "string" ? (r.codigo as CodigoForja) : "error";
    },
  };
}

/** La conexión configurada en las variables de entorno, o null si el bot trabaja por su cuenta. */
export function conexionForja(): ConexionForja | null {
  const url = process.env.FORJA_API_URL;
  const clave = process.env.FORJA_API_KEY;
  return url && clave ? crearConexionForja(url, clave) : null;
}
