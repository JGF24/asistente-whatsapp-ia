// Prueba de punta a punta del webhook: aviso firmado por Meta → respuesta enviada a la Graph API.
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const SECRETO = "secreto-de-prueba";

function avisoFirmado(id: string, texto: string) {
  const cuerpo = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{
      id: "WABA_ID",
      changes: [{
        field: "messages",
        value: {
          messaging_product: "whatsapp",
          metadata: { display_phone_number: "15550000000", phone_number_id: "123" },
          contacts: [{ wa_id: "34600000000", profile: { name: "Ana" } }],
          messages: [{ from: "34600000000", id, timestamp: "1764100000", type: "text", text: { body: texto } }],
        },
      }],
    }],
  });
  const firma = "sha256=" + createHmac("sha256", SECRETO).update(cuerpo).digest("hex");
  return new Request("http://localhost/api/webhook", {
    method: "POST",
    body: cuerpo,
    headers: { "x-hub-signature-256": firma, "Content-Type": "application/json" },
  });
}

describe("webhook", () => {
  const enviados: { url: string; cuerpo: Record<string, unknown> }[] = [];

  beforeEach(() => {
    vi.resetModules();
    delete (globalThis as Record<string, unknown>).__almacenBot;
    enviados.length = 0;
    vi.stubEnv("WHATSAPP_APP_SECRET", SECRETO);
    vi.stubEnv("WHATSAPP_TOKEN", "token-prueba");
    vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "123");
    vi.stubEnv("WHATSAPP_VERIFY_TOKEN", "palabra");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      enviados.push({ url, cuerpo: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ messages: [{ id: "wamid.respuesta" }] }), { status: 200 });
    }));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("responde con el menú a un «Hola» y no responde dos veces al mismo mensaje", async () => {
    const { POST } = await import("@/app/api/webhook/route");
    expect((await POST(avisoFirmado("wamid.A", "Hola"))).status).toBe(200);
    expect((await POST(avisoFirmado("wamid.A", "Hola"))).status).toBe(200); // reintento de Meta

    expect(enviados).toHaveLength(1);
    expect(enviados[0].url).toContain("/123/messages");
    expect(enviados[0].cuerpo).toMatchObject({ messaging_product: "whatsapp", to: "34600000000", type: "interactive" });
  });

  it("rechaza avisos sin la firma de Meta", async () => {
    const { POST } = await import("@/app/api/webhook/route");
    const falso = new Request("http://localhost/api/webhook", { method: "POST", body: "{}" });
    expect((await POST(falso)).status).toBe(401);
    expect(enviados).toHaveLength(0);
  });

  it("contesta por Messenger en el mismo webhook", async () => {
    vi.stubEnv("META_PAGE_TOKEN", "token-pagina");
    const { POST } = await import("@/app/api/webhook/route");
    const cuerpo = JSON.stringify({
      object: "page",
      entry: [{ id: "PAGINA", time: 1, messaging: [{ sender: { id: "PSID1" }, recipient: { id: "PAGINA" }, message: { mid: "m.1", text: "Hola" } }] }],
    });
    const firma = "sha256=" + createHmac("sha256", SECRETO).update(cuerpo).digest("hex");
    const res = await POST(new Request("http://localhost/api/webhook", { method: "POST", body: cuerpo, headers: { "x-hub-signature-256": firma } }));
    expect(res.status).toBe(200);
    expect(enviados).toHaveLength(1);
    expect(enviados[0].url).toContain("/me/messages");
    expect(enviados[0].cuerpo).toMatchObject({ recipient: { id: "PSID1" }, messaging_type: "RESPONSE" });
    expect((enviados[0].cuerpo.message as { quick_replies: unknown[] }).quick_replies.length).toBeGreaterThan(0);
  });

  it("el panel pide clave, contesta como el equipo y devuelve el chat al bot", async () => {
    vi.stubEnv("PANEL_CLAVE", "clave-del-panel");
    const { POST } = await import("@/app/api/webhook/route");
    const panel = await import("@/app/api/panel/route");
    const conClave = (cuerpo?: unknown) =>
      new Request("http://localhost/api/panel", {
        method: cuerpo ? "POST" : "GET",
        headers: { Authorization: "Bearer clave-del-panel", "Content-Type": "application/json" },
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      });

    expect((await panel.GET(new Request("http://localhost/api/panel"))).status).toBe(401);
    expect((await panel.GET(new Request("http://localhost/api/panel", { headers: { Authorization: "Bearer otra-clave" } }))).status).toBe(401);

    await POST(avisoFirmado("wamid.P1", "quiero hablar con una persona"));
    const datos = (await (await panel.GET(conClave())).json()) as { chats: { clave: string; historial: unknown[] }[] };
    expect(datos.chats).toHaveLength(1);
    expect(datos.chats[0].clave).toBe("whatsapp:34600000000");

    enviados.length = 0;
    await POST(avisoFirmado("wamid.P2", "¿hola?")); // el bot está en pausa: no contesta
    expect(enviados).toHaveLength(0);

    expect((await panel.POST(conClave({ accion: "responder", clave: "whatsapp:34600000000", texto: "Hola, soy Laura" }))).status).toBe(200);
    expect(enviados.at(-1)!.cuerpo).toMatchObject({ to: "34600000000", type: "text", text: { body: "Hola, soy Laura" } });

    expect((await panel.POST(conClave({ accion: "reanudar", clave: "whatsapp:34600000000" }))).status).toBe(200);
    const despues = (await (await panel.GET(conClave())).json()) as { chats: unknown[] };
    expect(despues.chats).toHaveLength(0);

    expect((await panel.POST(conClave({ accion: "responder", clave: "simulador:x" , texto: "a" }))).status).toBe(400);
  });

  it("verifica el webhook con la palabra secreta", async () => {
    const { GET } = await import("@/app/api/webhook/route");
    const ok = GET(new Request("http://localhost/api/webhook?hub.mode=subscribe&hub.verify_token=palabra&hub.challenge=42"));
    expect(await ok.text()).toBe("42");
    expect(GET(new Request("http://localhost/api/webhook?hub.mode=subscribe&hub.verify_token=otra")).status).toBe(403);
  });
});
