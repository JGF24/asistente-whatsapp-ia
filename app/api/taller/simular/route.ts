// Simulador de Taller Seis Pistones. Misma idea que /api/simular, con la lógica del taller
// y sin pasar por lib/atender.ts (Forja Gym).

import { atender, claveDe, mensajeDelEquipo, reanudarBot } from "@/demos/taller-seis-pistones/atender";
import { almacen } from "@/demos/taller-seis-pistones/almacen";
import type { Entrada, Respuesta } from "@/demos/taller-seis-pistones/bot";
import { iaDisponible } from "@/demos/taller-seis-pistones/ia";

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
  const clave = claveDe({ persona: sesion });
  const [citas, pausa] = await Promise.all([almacen.listarCitas(), almacen.leerPausa(clave)]);
  return {
    citas: citas
      .filter((c) => c.persona === sesion)
      .map(({ id, nombre, dia, hora, servicio, precioOrientativo, creada, cancelada }) => ({
        id,
        nombre,
        dia,
        hora,
        servicio,
        precioOrientativo,
        creada,
        cancelada: !!cancelada,
      })),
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
  const clave = claveDe({ persona: sesion });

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
    return Response.json({ respuestas: [respuesta], ...(await panel(sesion)) });
  }

  const entrada = leerEntrada(datos.entrada);
  if (!entrada) return Response.json({ error: "Petición no válida" }, { status: 400 });

  const { respuestas, pausado } = await atender({ persona: sesion }, entrada);
  return Response.json({ respuestas, pausadoAhora: pausado, ...(await panel(sesion)) });
}
