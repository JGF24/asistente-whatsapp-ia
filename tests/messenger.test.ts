import { describe, expect, it } from "vitest";
import { aFormatoMeta, extraerMensajesMeta } from "@/lib/messenger";
import { responder, estadoInicial } from "@/lib/bot";

const aviso = (object: string, messaging: unknown[]) => ({ object, entry: [{ id: "PAGINA", time: 1, messaging }] });

describe("Messenger e Instagram", () => {
  it("lee texto, respuestas rápidas y botones de Messenger", () => {
    const mensajes = extraerMensajesMeta(
      aviso("page", [
        { sender: { id: "PSID1" }, recipient: { id: "PAGINA" }, message: { mid: "m1", text: "Hola" } },
        { sender: { id: "PSID1" }, recipient: { id: "PAGINA" }, message: { mid: "m2", text: "Ver menú", quick_reply: { payload: "m_menu" } } },
        { sender: { id: "PSID1" }, recipient: { id: "PAGINA" }, timestamp: 5, postback: { payload: "m_planes", title: "Planes" } },
      ]),
    );
    expect(mensajes).toEqual([
      { id: "m1", de: "PSID1", canal: "messenger", entrada: { tipo: "texto", texto: "Hola" } },
      { id: "m2", de: "PSID1", canal: "messenger", entrada: { tipo: "opcion", id: "m_menu", titulo: "Ver menú" } },
      { id: "PSID1-5", de: "PSID1", canal: "messenger", entrada: { tipo: "opcion", id: "m_planes", titulo: "Planes" } },
    ]);
  });

  it("lee Instagram e ignora los ecos de la propia página y lo que no es de Meta", () => {
    const mensajes = extraerMensajesMeta(
      aviso("instagram", [
        { sender: { id: "IGSID9" }, recipient: { id: "PAGINA" }, message: { mid: "i1", text: "¿Precio?" } },
        { sender: { id: "PAGINA" }, recipient: { id: "IGSID9" }, message: { mid: "i2", text: "eco", is_echo: true } },
        { sender: { id: "IGSID9" }, recipient: { id: "PAGINA" }, message: { mid: "i3", attachments: [{ type: "image" }] } },
      ]),
    );
    expect(mensajes.map((m) => [m.canal, m.id, m.entrada])).toEqual([
      ["instagram", "i1", { tipo: "texto", texto: "¿Precio?" }],
      ["instagram", "i3", { tipo: "texto", texto: "" }],
    ]);
    expect(extraerMensajesMeta({ object: "whatsapp_business_account", entry: [] })).toEqual([]);
    expect(extraerMensajesMeta(null)).toEqual([]);
  });

  it("convierte listas y botones en respuestas rápidas dentro de los límites de Meta", () => {
    const menu = responder(estadoInicial, { tipo: "texto", texto: "hola" }).respuestas[0];
    const formato = aFormatoMeta(menu) as { text: string; quick_replies: { title: string; payload: string }[] };
    expect(formato.text).toContain("Forja Gym");
    expect(formato.quick_replies.map((q) => q.payload)).toEqual(["m_planes", "m_horario", "m_reservar", "m_mis", "m_persona"]);
    for (const q of formato.quick_replies) expect(q.title.length).toBeLessThanOrEqual(20);
    expect(aFormatoMeta({ tipo: "texto", texto: "Hola" })).toEqual({ text: "Hola" });
  });
});
