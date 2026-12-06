// Facebook Messenger e Instagram (API oficial de Meta, la misma app que WhatsApp).
// Llegan al mismo webhook con object "page" (Messenger) o "instagram".
// No tienen listas como WhatsApp: las opciones se envían como "respuestas rápidas".

import type { Entrada, Respuesta } from "./bot";

export interface MensajeMeta {
  id: string;
  de: string; // id de la persona en la página (PSID) o en Instagram (IGSID)
  canal: "messenger" | "instagram";
  entrada: Entrada;
}

interface AvisoMeta {
  object?: string;
  entry?: {
    id?: string;
    messaging?: {
      sender?: { id?: string };
      recipient?: { id?: string };
      timestamp?: number;
      message?: { mid?: string; text?: string; is_echo?: boolean; quick_reply?: { payload?: string } };
      postback?: { mid?: string; payload?: string; title?: string };
    }[];
  }[];
}

export function extraerMensajesMeta(aviso: unknown): MensajeMeta[] {
  const a = aviso as AvisoMeta;
  const canal = a?.object === "page" ? "messenger" : a?.object === "instagram" ? "instagram" : null;
  if (!canal || !Array.isArray(a.entry)) return [];
  const resultado: MensajeMeta[] = [];

  for (const entry of a.entry) {
    for (const ev of entry.messaging ?? []) {
      const de = ev.sender?.id;
      if (!de || ev.message?.is_echo || de === entry.id) continue; // ignoramos lo que envía la propia página
      if (ev.message?.quick_reply?.payload && ev.message.mid) {
        resultado.push({ id: ev.message.mid, de, canal, entrada: { tipo: "opcion", id: ev.message.quick_reply.payload, titulo: ev.message.text } });
      } else if (ev.postback?.payload) {
        const id = ev.postback.mid ?? `${de}-${ev.timestamp ?? Date.now()}`;
        resultado.push({ id, de, canal, entrada: { tipo: "opcion", id: ev.postback.payload, titulo: ev.postback.title } });
      } else if (ev.message?.mid) {
        // Fotos, audios o stickers llegan sin texto: el bot los trata como texto vacío.
        resultado.push({ id: ev.message.mid, de, canal, entrada: { tipo: "texto", texto: ev.message.text ?? "" } });
      }
    }
  }
  return resultado;
}

const recortar = (texto: string, max: number) => (texto.length > max ? texto.slice(0, max - 1) + "…" : texto);

/** Convierte una respuesta del bot al mensaje de Messenger/Instagram (texto + hasta 13 respuestas rápidas). */
export function aFormatoMeta(r: Respuesta): Record<string, unknown> {
  const opciones =
    r.tipo === "botones"
      ? r.botones.map((b) => ({ titulo: b.titulo, id: b.id }))
      : r.tipo === "lista"
        ? r.secciones.flatMap((s) => s.filas.map((f) => ({ titulo: f.titulo, id: f.id })))
        : [];
  return {
    text: recortar(r.texto, 2000),
    ...(opciones.length
      ? {
          quick_replies: opciones
            .slice(0, 13)
            .map((o) => ({ content_type: "text", title: recortar(o.titulo, 20), payload: o.id })),
        }
      : {}),
  };
}

export function tokenPagina(): string | null {
  return process.env.META_PAGE_TOKEN || null;
}

export async function enviarMeta(para: string, respuestas: Respuesta[]): Promise<void> {
  const token = tokenPagina();
  if (!token) throw new Error("Falta META_PAGE_TOKEN para responder en Messenger o Instagram");
  const version = process.env.GRAPH_API_VERSION || "v25.0";
  for (const r of respuestas) {
    const res = await fetch(`https://graph.facebook.com/${version}/me/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ recipient: { id: para }, messaging_type: "RESPONSE", message: aFormatoMeta(r) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const detalle = await res.text().catch(() => "");
      throw new Error(`Meta respondió ${res.status}: ${detalle.slice(0, 300)}`);
    }
  }
}
