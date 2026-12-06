// API del simulador: ejecuta exactamente la misma lógica que el webhook (lib/atender.ts),
// pero devuelve las respuestas a la web en lugar de enviarlas por WhatsApp.
// También deja hacer de "equipo del gimnasio": contestar al chat pausado y reanudar el bot.

import { atender, mensajeDelEquipo, reanudarBot } from "@/lib/atender";
import { almacen } from "@/lib/almacen";
import type { Entrada, Respuesta } from "@/lib/bot";
import { iaDisponible } from "@/lib/ia";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SESION_VALIDA = /^[a-zA-Z0-9-]{8,64}$/;

function leerEntrada(valor: unknown): Entrada | null {
  const v = valor as Record<string, unknown> | null;
  if (v?.tipo === "texto" && typeof v.texto === "string" && v.texto.length <= 500) {
    return { tipo: "texto", texto: v.texto };
  }
  if (v?.tipo === "opcion" && typeof v.id === "string" && v.id.length <= 64) {
    return { tipo: "opcion", id: v.id, ...(typeof v.titulo === "string" ? { titulo: v.titulo.slice(0, 80) } : {}) };
  }
  return null;
}

async function panel(sesion: string) {
  const clave = `simulador:${sesion}`;
  const [reservas, pausa] = await Promise.all([almacen.listarReservas(), almacen.leerPausa(clave)]);
  return {
    reservas: reservas
      .filter((r) => r.canal === "simulador" && r.persona === sesion)
      .map(({ nombre, dia, hora, clase, monitor, creada, cancelada }) => ({ nombre, dia, hora, clase, monitor, creada, cancelada: !!cancelada })),
    pausado: !!pausa,
    ia: iaDisponible(),
  };
}

export async function GET(request: Request) {
  const sesion = new URL(request.url).searchParams.get("sesion") ?? "";
  if (!SESION_VALIDA.test(sesion)) return Response.json({ error: "Sesión no válida" }, { status: 400 });
  return Response.json(await panel(sesion));
}

export async function POST(request: Request) {
  let datos: { sesion?: unknown; entrada?: unknown; equipo?: unknown };
  try {
    datos = await request.json();
  } catch {
    return Response.json({ error: "JSON no válido" }, { status: 400 });
  }

  const sesion = typeof datos.sesion === "string" && SESION_VALIDA.test(datos.sesion) ? datos.sesion : null;
  if (!sesion) return Response.json({ error: "Petición no válida" }, { status: 400 });
  const clave = `simulador:${sesion}`;

  // Acciones del "equipo" (en el negocio real se hacen desde /panel).
  const equipo = datos.equipo as { accion?: unknown; texto?: unknown } | undefined;
  if (equipo) {
    let respuesta: Respuesta | null = null;
    if (equipo.accion === "responder" && typeof equipo.texto === "string" && equipo.texto.trim()) {
      if (!(await almacen.leerPausa(clave))) return Response.json({ error: "El chat no está en pausa" }, { status: 409 });
      respuesta = await mensajeDelEquipo(clave, equipo.texto);
    } else if (equipo.accion === "reanudar") {
      respuesta = await reanudarBot(clave);
    } else {
      return Response.json({ error: "Petición no válida" }, { status: 400 });
    }
    return Response.json({ respuestas: [respuesta], deEquipo: equipo.accion === "responder", ...(await panel(sesion)) });
  }

  const entrada = leerEntrada(datos.entrada);
  if (!entrada) return Response.json({ error: "Petición no válida" }, { status: 400 });

  const { respuestas, pausado } = await atender({ canal: "simulador", persona: sesion }, entrada);
  return Response.json({ respuestas, pausadoAhora: pausado, ...(await panel(sesion)) });
}
