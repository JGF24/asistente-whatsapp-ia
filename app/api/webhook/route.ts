// Webhook que configuras en el panel de Meta. Recibe WhatsApp, Messenger e Instagram.
// GET:  Meta lo llama una vez para comprobar que el webhook es tuyo.
// POST: Meta avisa aquí de cada mensaje que escribe un cliente.

import { atender, type Contacto } from "@/lib/atender";
import { almacen } from "@/lib/almacen";
import type { Entrada } from "@/lib/bot";
import { enviarPorCanal } from "@/lib/canales";
import { extraerMensajesMeta } from "@/lib/messenger";
import { extraerMensajes, firmaValida } from "@/lib/whatsapp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const tokenEsperado = process.env.WHATSAPP_VERIFY_TOKEN;

  if (
    tokenEsperado &&
    params.get("hub.mode") === "subscribe" &&
    params.get("hub.verify_token") === tokenEsperado
  ) {
    return new Response(params.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Prohibido", { status: 403 });
}

export async function POST(request: Request) {
  const cuerpo = await request.text();
  if (cuerpo.length > 100_000) return new Response("Demasiado grande", { status: 413 });

  // Solo aceptamos avisos firmados por Meta con la clave secreta de nuestra app.
  const secreto = process.env.WHATSAPP_APP_SECRET ?? "";
  if (!firmaValida(cuerpo, request.headers.get("x-hub-signature-256"), secreto)) {
    return new Response("Firma no válida", { status: 401 });
  }

  let aviso: unknown;
  try {
    aviso = JSON.parse(cuerpo);
  } catch {
    return new Response("JSON no válido", { status: 400 });
  }

  const mensajes: { id: string; contacto: Contacto; entrada: Entrada }[] = [
    ...extraerMensajes(aviso).map((m) => ({ id: m.id, contacto: { canal: "whatsapp" as const, persona: m.de, nombre: m.nombre }, entrada: m.entrada })),
    ...extraerMensajesMeta(aviso).map((m) => ({ id: m.id, contacto: { canal: m.canal, persona: m.de }, entrada: m.entrada })),
  ];

  for (const m of mensajes) {
    try {
      if (await almacen.yaProcesado(m.id)) continue;
      const { respuestas } = await atender(m.contacto, m.entrada);
      await enviarPorCanal(m.contacto.canal, m.contacto.persona, respuestas);
    } catch (error) {
      console.error("Error al atender un mensaje:", (error as Error).message);
    }
  }

  // Siempre 200: si no, Meta reintenta el mismo aviso una y otra vez.
  return new Response("OK", { status: 200 });
}
