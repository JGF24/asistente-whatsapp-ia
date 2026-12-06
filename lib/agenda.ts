// Google Calendar: cada reserva crea un evento en el calendario del negocio y se borra si se cancela.
//
// Se activa con una "cuenta de servicio" de Google (gratis):
//   GOOGLE_CLIENT_EMAIL   correo de la cuenta de servicio (…@….iam.gserviceaccount.com)
//   GOOGLE_PRIVATE_KEY    su clave privada (la de BEGIN PRIVATE KEY; los saltos de línea pueden ir como \n)
//   GOOGLE_CALENDAR_ID    id del calendario del negocio, compartido con ese correo con permiso
//                         "Hacer cambios en eventos"
// Sin estas variables no hace nada: las reservas siguen guardándose y avisándose por email.

import { createSign } from "node:crypto";
import type { Reserva } from "./bot";
import { negocio } from "./negocio";

interface ConfigGoogle {
  email: string;
  clave: string;
  calendario: string;
}

function leerConfig(): ConfigGoogle | null {
  const email = process.env.GOOGLE_CLIENT_EMAIL;
  const clave = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  const calendario = process.env.GOOGLE_CALENDAR_ID;
  return email && clave && calendario ? { email, clave, calendario } : null;
}

export function calendarioDisponible(): boolean {
  return leerConfig() !== null;
}

const base64url = (datos: string | Buffer) => Buffer.from(datos).toString("base64url");

/** JWT firmado con la clave de la cuenta de servicio (RS256), como pide Google. */
export function crearJwt(config: Pick<ConfigGoogle, "email" | "clave">, ahoraS = Math.floor(Date.now() / 1000)): string {
  const cabecera = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const cuerpo = base64url(
    JSON.stringify({
      iss: config.email,
      scope: "https://www.googleapis.com/auth/calendar.events",
      aud: "https://oauth2.googleapis.com/token",
      iat: ahoraS,
      exp: ahoraS + 3600,
    }),
  );
  const firma = createSign("RSA-SHA256").update(`${cabecera}.${cuerpo}`).sign(config.clave);
  return `${cabecera}.${cuerpo}.${base64url(firma)}`;
}

let tokenGuardado: { valor: string; caduca: number } | null = null;

async function token(config: ConfigGoogle): Promise<string> {
  if (tokenGuardado && tokenGuardado.caduca > Date.now() + 60_000) return tokenGuardado.valor;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: crearJwt(config) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google respondió ${res.status} al pedir el token`);
  const datos = (await res.json()) as { access_token: string; expires_in: number };
  tokenGuardado = { valor: datos.access_token, caduca: Date.now() + datos.expires_in * 1000 };
  return datos.access_token;
}

/** "2026-11-30" + "18:30" + 60 min → fin "2026-11-30T19:30:00" (hora local; el huso lo pone Google). */
export function finDeClase(fecha: string, hora: string, minutos: number): string {
  const [h, m] = hora.split(":").map(Number);
  const total = h * 60 + m + minutos;
  const hh = String(Math.floor(total / 60) % 24).padStart(2, "0");
  const mm = String(total % 60).padStart(2, "0");
  return `${fecha}T${hh}:${mm}:00`;
}

/** Crea el evento y devuelve su id, o null si Calendar no está configurado o falla. */
export async function crearEvento(reserva: Reserva, contacto: string): Promise<string | null> {
  const config = leerConfig();
  if (!config) return null;
  try {
    const res = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(config.calendario)}/events`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${await token(config)}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          summary: `Clase de prueba: ${reserva.nombre} (${reserva.clase})`,
          description: `Reserva hecha por el bot de ${negocio.nombre}.\nContacto: ${contacto}\nMonitor: ${reserva.monitor}`,
          start: { dateTime: `${reserva.fecha}T${reserva.hora}:00`, timeZone: "Europe/Madrid" },
          end: { dateTime: finDeClase(reserva.fecha, reserva.hora, negocio.duracionClase), timeZone: "Europe/Madrid" },
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!res.ok) throw new Error(`Google Calendar respondió ${res.status}`);
    return ((await res.json()) as { id: string }).id;
  } catch (error) {
    console.error("No se pudo crear el evento:", (error as Error).message);
    return null;
  }
}

export async function borrarEvento(idEvento: string): Promise<void> {
  const config = leerConfig();
  if (!config) return;
  try {
    await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(config.calendario)}/events/${encodeURIComponent(idEvento)}`,
      { method: "DELETE", headers: { Authorization: `Bearer ${await token(config)}` }, signal: AbortSignal.timeout(10_000) },
    );
  } catch (error) {
    console.error("No se pudo borrar el evento:", (error as Error).message);
  }
}
