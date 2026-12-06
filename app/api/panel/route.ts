// API del panel del negocio (/panel): ver chats en pausa con su historial, contestar
// como el equipo y devolver el chat al bot. Protegida con PANEL_CLAVE.

import { timingSafeEqual } from "node:crypto";
import { contactoDeClave, mensajeDelEquipo, reanudarBot } from "@/lib/atender";
import { almacen } from "@/lib/almacen";
import { enviarPorCanal } from "@/lib/canales";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function autorizado(request: Request): boolean {
  const esperada = process.env.PANEL_CLAVE ?? "";
  const recibida = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (esperada.length < 8 || !recibida) return false;
  const a = Buffer.from(recibida);
  const b = Buffer.from(esperada);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (!autorizado(request)) return Response.json({ error: "Clave incorrecta" }, { status: 401 });
  const pausas = await almacen.listarPausas();
  const chats = await Promise.all(pausas.map(async (p) => ({ ...p, historial: await almacen.historial(p.clave, 30) })));
  const reservas = (await almacen.listarReservas(50)).map(({ id, nombre, dia, hora, clase, monitor, canal, creada, cancelada }) => ({
    id, nombre, dia, hora, clase, monitor, canal, creada, cancelada: !!cancelada,
  }));
  return Response.json({ chats, reservas });
}

export async function POST(request: Request) {
  if (!autorizado(request)) return Response.json({ error: "Clave incorrecta" }, { status: 401 });
  let datos: { accion?: unknown; clave?: unknown; texto?: unknown };
  try {
    datos = await request.json();
  } catch {
    return Response.json({ error: "JSON no válido" }, { status: 400 });
  }
  const contacto = typeof datos.clave === "string" ? contactoDeClave(datos.clave) : null;
  if (!contacto || contacto.canal === "simulador") return Response.json({ error: "Chat no válido" }, { status: 400 });
  const clave = datos.clave as string;

  try {
    if (datos.accion === "responder" && typeof datos.texto === "string" && datos.texto.trim()) {
      const r = await mensajeDelEquipo(clave, datos.texto);
      await enviarPorCanal(contacto.canal, contacto.persona, [r]);
    } else if (datos.accion === "reanudar") {
      const r = await reanudarBot(clave);
      await enviarPorCanal(contacto.canal, contacto.persona, [r]);
    } else {
      return Response.json({ error: "Petición no válida" }, { status: 400 });
    }
  } catch (error) {
    // Normalmente: han pasado más de 24 h desde el último mensaje del cliente (WhatsApp lo bloquea).
    return Response.json({ error: (error as Error).message.slice(0, 200) }, { status: 502 });
  }
  return Response.json({ ok: true });
}
