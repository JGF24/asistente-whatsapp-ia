// Prueba de la conexión con el programa de gestión (lib/forja.ts) y de cómo la usa lib/atender.ts.
// No hay red: las llamadas se contestan con un programa de mentira.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Entrada } from "@/lib/bot";
import { crearConexionForja } from "@/lib/forja";

// Miércoles 25 de noviembre de 2026, 22:00 en Madrid
const AHORA = new Date("2026-11-25T21:00:00Z");
const texto = (t: string): Entrada => ({ tipo: "texto", texto: t });
const opcion = (id: string, titulo?: string): Entrada => ({ tipo: "opcion", id, titulo });
const reservarSabado = [opcion("m_reservar"), opcion("dia_sabado"), opcion("clase_sabado_0"), texto("Ana López"), opcion("conf_si")];

interface Llamada {
  metodo: string;
  url: URL;
  clave: string | null;
  cuerpo: Record<string, unknown> | null;
}

/** Un Forja Gestión de mentira: apunta cada llamada y contesta lo que se le diga. */
function programaFalso(contestar: (llamada: Llamada) => { status?: number; json?: unknown } | Error) {
  const llamadas: Llamada[] = [];
  const fetchFalso = (async (entrada: RequestInfo | URL, opciones?: RequestInit) => {
    const llamada: Llamada = {
      metodo: opciones?.method ?? "GET",
      url: new URL(String(entrada)),
      clave: new Headers(opciones?.headers).get("authorization"),
      cuerpo: typeof opciones?.body === "string" ? JSON.parse(opciones.body) : null,
    };
    llamadas.push(llamada);
    const r = contestar(llamada);
    if (r instanceof Error) throw r;
    return new Response(JSON.stringify(r.json ?? {}), { status: r.status ?? 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return { llamadas, fetchFalso };
}

const RESERVA = { nombre: "Ana López", dia: "sábado 28/11", fecha: "2026-11-28", hora: "10:00", clase: "Entreno funcional", monitor: "Laura" };

describe("conexión con Forja Gestión", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("reserva mandando la clave, el contacto y la clase", async () => {
    const { llamadas, fetchFalso } = programaFalso(() => ({ json: { codigo: "ok", tipo: "socio", sesion: 7 } }));
    const forja = crearConexionForja("https://gestion.ejemplo/", "clave-secreta", fetchFalso);

    expect(await forja.reservar("whatsapp", "34612345678", RESERVA)).toEqual({ codigo: "ok", tipo: "socio" });
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].metodo).toBe("POST");
    expect(llamadas[0].url.href).toBe("https://gestion.ejemplo/api/bot/reservas");
    expect(llamadas[0].clave).toBe("Bearer clave-secreta");
    expect(llamadas[0].cuerpo).toEqual({
      canal: "whatsapp",
      contacto: "34612345678",
      nombre: "Ana López",
      fecha: "2026-11-28",
      hora: "10:00",
      clase: "Entreno funcional",
    });
  });

  it("lista y cancela", async () => {
    const reservas = [{ id: "ses-7", sesion: 7, clase: "Boxeo", entrenador: "Álex", tipo: "prueba", fecha: "2026-11-30", hora: "20:00", dia: "lunes 30/11" }];
    const { llamadas, fetchFalso } = programaFalso((l) => (l.metodo === "GET" ? { json: { reservas } } : { json: { codigo: "ok" } }));
    const forja = crearConexionForja("https://gestion.ejemplo", "clave", fetchFalso);

    expect(await forja.listar("whatsapp", "34612345678")).toEqual(reservas);
    expect(llamadas[0].url.searchParams.get("contacto")).toBe("34612345678");
    expect(llamadas[0].url.searchParams.get("canal")).toBe("whatsapp");

    expect(await forja.cancelar("whatsapp", "34612345678", 7)).toBe("ok");
    expect(llamadas[1].metodo).toBe("DELETE");
    expect(llamadas[1].cuerpo).toEqual({ canal: "whatsapp", contacto: "34612345678", sesion: 7 });
  });

  it("si el programa no contesta o rechaza la clave, devuelve «error» en vez de romperse", async () => {
    const caido = crearConexionForja("https://gestion.ejemplo", "clave", programaFalso(() => new Error("sin red")).fetchFalso);
    expect(await caido.reservar("whatsapp", "34612345678", RESERVA)).toEqual({ codigo: "error" });
    expect(await caido.listar("whatsapp", "34612345678")).toBeNull();
    expect(await caido.cancelar("whatsapp", "34612345678", 7)).toBe("error");

    const sinPermiso = crearConexionForja("https://gestion.ejemplo", "mala", programaFalso(() => ({ status: 401, json: { error: "Clave no válida" } })).fetchFalso);
    expect(await sinPermiso.reservar("whatsapp", "34612345678", RESERVA)).toEqual({ codigo: "error" });
  });
});

describe("atender con Forja Gestión conectado", () => {
  async function cargar(contestar: Parameters<typeof programaFalso>[0]) {
    const programa = programaFalso(contestar);
    vi.stubGlobal("fetch", programa.fetchFalso);
    vi.resetModules();
    delete (globalThis as Record<string, unknown>).__almacenBot;
    const { atender } = await import("@/lib/atender");
    const { almacen } = await import("@/lib/almacen");
    return { atender, almacen, llamadas: programa.llamadas };
  }

  beforeEach(() => {
    vi.stubEnv("FORJA_API_URL", "https://gestion.ejemplo");
    vi.stubEnv("FORJA_API_KEY", "clave-secreta");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("GOOGLE_CLIENT_EMAIL", "");
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const c = { canal: "whatsapp" as const, persona: "34612345678", nombre: "Ana" };

  it("a un socio le reserva en su cuenta y se lo dice", async () => {
    const { atender, almacen, llamadas } = await cargar(() => ({ json: { codigo: "ok", tipo: "socio" } }));
    let ultima;
    for (const p of reservarSabado) ultima = await atender(c, p, AHORA);

    expect(ultima!.respuestas[0].texto).toContain("¡Reserva hecha!");
    expect(ultima!.respuestas[0].texto).toContain("Te he reconocido como socio");
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].cuerpo).toMatchObject({ canal: "whatsapp", contacto: "34612345678", fecha: "2026-11-28", hora: "10:00", clase: "Entreno funcional" });
    // El bot guarda su copia para el panel del negocio.
    expect(await almacen.listarReservas()).toHaveLength(1);
  });

  it("una clase de prueba se confirma sin el mensaje de socio", async () => {
    const { atender } = await cargar(() => ({ json: { codigo: "ok", tipo: "prueba" } }));
    let ultima;
    for (const p of reservarSabado) ultima = await atender(c, p, AHORA);
    expect(ultima!.respuestas[0].texto).toContain("¡Reserva hecha!");
    expect(ultima!.respuestas[0].texto).not.toContain("socio");
  });

  it.each([
    ["completa", "se acaba de llenar"],
    ["ya_reservada", "Ya tienes una plaza"],
    ["prueba_usada", "una por persona"],
    ["plan_sin_clases", "tu plan no incluye clases"],
    ["no_activo", "tu cuenta no está activa"],
    ["no_existe", "no está disponible"],
  ])("si el programa contesta «%s», lo explica y no guarda nada", async (codigo, frase) => {
    const { atender, almacen } = await cargar(() => ({ json: { codigo, tipo: "prueba" } }));
    let ultima;
    for (const p of reservarSabado) ultima = await atender(c, p, AHORA);
    expect(ultima!.respuestas).toHaveLength(1);
    expect(ultima!.respuestas[0].texto).toContain(frase);
    expect(await almacen.listarReservas()).toHaveLength(0);
  });

  it("si el programa está caído, avisa y no da la reserva por hecha", async () => {
    const { atender, almacen } = await cargar(() => new Error("sin red"));
    let ultima;
    for (const p of reservarSabado) ultima = await atender(c, p, AHORA);
    expect(ultima!.respuestas[0].texto).toContain("no puedo consultar el sistema de reservas");
    expect(await almacen.listarReservas()).toHaveLength(0);
  });

  it("«mis reservas» enseña las del programa y cancela allí", async () => {
    const enPrograma = [
      { id: "ses-41", sesion: 41, clase: "Entreno funcional", entrenador: "Laura", tipo: "socio", fecha: "2026-11-28", hora: "10:00", dia: "sábado 28/11" },
      // Esta la reservó en la web de socios: el bot no la tenía, pero la enseña igual.
      { id: "ses-52", sesion: 52, clase: "Boxeo", entrenador: "Álex", tipo: "socio", fecha: "2026-11-30", hora: "20:00", dia: "lunes 30/11" },
    ];
    const { atender, almacen, llamadas } = await cargar((l) =>
      l.metodo === "GET" ? { json: { reservas: enPrograma } } : l.metodo === "DELETE" ? { json: { codigo: "ok" } } : { json: { codigo: "ok", tipo: "socio" } },
    );
    for (const p of reservarSabado) await atender(c, p, AHORA);

    const lista = await atender(c, texto("mis reservas"), AHORA);
    const respuesta = lista.respuestas[0];
    expect(respuesta.tipo).toBe("lista");
    if (respuesta.tipo !== "lista") return;
    expect(respuesta.secciones[0].filas.map((f) => f.id)).toEqual(["anular_ses-41", "anular_ses-52"]);

    const anulada = await atender(c, opcion("anular_ses-41"), AHORA);
    expect(anulada.respuestas[0].texto).toContain("Reserva cancelada");
    const borrado = llamadas.find((l) => l.metodo === "DELETE");
    expect(borrado?.cuerpo).toEqual({ canal: "whatsapp", contacto: "34612345678", sesion: 41 });
    // La copia del bot también queda cancelada.
    expect((await almacen.listarReservas())[0].cancelada).toBeTruthy();
  });

  it("no cancela una reserva que no es suya", async () => {
    const { atender, llamadas } = await cargar((l) => (l.metodo === "GET" ? { json: { reservas: [] } } : { json: { codigo: "ok" } }));
    const r = await atender(c, opcion("anular_ses-99"), AHORA);
    expect(r.respuestas[0].texto).toContain("ya no está activa");
    expect(llamadas.some((l) => l.metodo === "DELETE")).toBe(false);
  });
});
