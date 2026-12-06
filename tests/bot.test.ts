import { describe, expect, it } from "vitest";
import { botonesTrasIA, estadoInicial, proximaFecha, responder, type Entrada, type Estado, type Respuesta } from "@/lib/bot";

// Miércoles 25 de noviembre de 2026, 22:00 en Madrid
const AHORA = new Date("2026-11-25T21:00:00Z");

const texto = (t: string): Entrada => ({ tipo: "texto", texto: t });
const opcion = (id: string): Entrada => ({ tipo: "opcion", id });

function conversar(pasos: Entrada[]) {
  let estado: Estado = estadoInicial;
  let ultimo = responder(estado, pasos[0], AHORA);
  estado = ultimo.estado;
  for (const p of pasos.slice(1)) {
    ultimo = responder(estado, p, AHORA);
    estado = ultimo.estado;
  }
  return ultimo;
}

function comprobarLimitesWhatsApp(r: Respuesta) {
  if (r.tipo === "botones") {
    expect(r.botones.length).toBeLessThanOrEqual(3);
    for (const b of r.botones) expect(b.titulo.length, b.titulo).toBeLessThanOrEqual(20);
  }
  if (r.tipo === "lista") {
    expect(r.boton.length).toBeLessThanOrEqual(20);
    const filas = r.secciones.flatMap((s) => s.filas);
    expect(filas.length).toBeLessThanOrEqual(10);
    for (const f of filas) {
      expect(f.titulo.length, f.titulo).toBeLessThanOrEqual(24);
      expect((f.descripcion ?? "").length).toBeLessThanOrEqual(72);
    }
  }
}

describe("proximaFecha", () => {
  it("devuelve el próximo día a partir de mañana", () => {
    expect(proximaFecha(4, AHORA)).toEqual({ iso: "2026-11-26", corta: "26/11" }); // jueves
    expect(proximaFecha(1, AHORA)).toEqual({ iso: "2026-11-30", corta: "30/11" }); // lunes
    expect(proximaFecha(3, AHORA)).toEqual({ iso: "2026-12-02", corta: "02/12" }); // miércoles: la semana que viene
  });

  it("usa la hora de Madrid, no la UTC", () => {
    // 23:30 UTC del miércoles = 00:30 del jueves en Madrid
    expect(proximaFecha(5, new Date("2026-11-25T23:30:00Z")).iso).toBe("2026-11-27");
  });
});

describe("responder", () => {
  it("saluda con el menú", () => {
    const r = responder(estadoInicial, texto("Hola!"), AHORA);
    expect(r.respuestas[0].tipo).toBe("lista");
    expect(r.respuestas[0].texto).toContain("Forja Gym");
  });

  it("entiende saludos con letras repetidas o variantes", () => {
    for (const saludo of ["Holaa", "HOLAAAA!!", "ola", "Buenasss", "Buenos días", "hey"]) {
      const r = responder(estadoInicial, texto(saludo), AHORA);
      expect(r.respuestas[0].texto, saludo).toContain("¡Hola!");
    }
  });

  it("ordena los días por fecha empezando por mañana", () => {
    const r = responder(estadoInicial, opcion("m_reservar"), AHORA);
    const lista = r.respuestas[0];
    if (lista.tipo !== "lista") throw new Error("esperaba una lista");
    expect(lista.secciones[0].filas.map((f) => f.titulo)).toEqual([
      "Jueves 26/11",
      "Viernes 27/11",
      "Sábado 28/11",
      "Lunes 30/11",
      "Martes 01/12",
      "Miércoles 02/12",
    ]);
  });

  it("entiende preguntas de precio escritas a mano", () => {
    const r = responder(estadoInicial, texto("¿Cuánto cuesta el gimnasio?"), AHORA);
    expect(r.respuestas[0].texto).toContain("29 €/mes");
  });

  it("hace una reserva completa con botones y listas", () => {
    const r = conversar([opcion("m_reservar"), opcion("dia_lunes"), opcion("clase_lunes_3"), texto("Laura García"), opcion("conf_si")]);
    expect(r.reserva).toEqual({
      nombre: "Laura García",
      dia: "lunes 30/11",
      fecha: "2026-11-30",
      hora: "20:00",
      clase: "Boxeo",
      monitor: "Álex",
    });
    expect(r.estado).toEqual(estadoInicial);
  });

  it("acepta el día y la clase escritos a mano", () => {
    const r = conversar([texto("quiero reservar"), texto("el jueves"), texto("yoga")]);
    expect(r.estado).toEqual({ paso: "pedir_nombre", dia: "jueves", clase: 2 });
  });

  it("no acepta una clase de otro día manipulando el id", () => {
    const r = conversar([opcion("m_reservar"), opcion("dia_sabado"), opcion("clase_lunes_3")]);
    expect(r.estado.paso).toBe("elegir_clase");
    expect(r.reserva).toBeUndefined();
  });

  it("no acepta un id de clase que no existe", () => {
    const r = conversar([opcion("m_reservar"), opcion("dia_sabado"), opcion("clase_sabado_9")]);
    expect(r.estado.paso).toBe("elegir_clase");
  });

  it("rechaza nombres no válidos", () => {
    const r = conversar([opcion("m_reservar"), opcion("dia_lunes"), opcion("clase_lunes_0"), texto("<script>")]);
    expect(r.estado.paso).toBe("pedir_nombre");
  });

  it("permite cancelar en cualquier momento", () => {
    const r = conversar([opcion("m_reservar"), opcion("dia_lunes"), texto("cancelar")]);
    expect(r.estado).toEqual(estadoInicial);
  });

  it("si cambia de tema a mitad de reserva, responde a lo nuevo", () => {
    const r = conversar([opcion("m_reservar"), opcion("dia_lunes"), opcion("clase_lunes_0"), texto("¿qué precios tenéis?")]);
    expect(r.respuestas[0].texto).toContain("Planes");
    expect(r.estado).toEqual(estadoInicial);
  });

  it("avisa al equipo cuando piden una persona", () => {
    const r = responder(estadoInicial, opcion("m_persona"), AHORA);
    expect(r.derivar).toBe(true);
  });

  it("no se rompe con mensajes vacíos (audios, fotos...) y no se los pasa a la IA", () => {
    const r = responder(estadoInicial, texto(""), AHORA);
    expect(r.respuestas[0].texto).toContain("no te he entendido");
    expect(r.preguntaLibre).toBeUndefined();
  });

  it("marca las preguntas que no entiende para que las conteste la IA", () => {
    const r = responder(estadoInicial, texto("¿Tenéis parking cerca?"), AHORA);
    expect(r.preguntaLibre).toBe("¿Tenéis parking cerca?");
    expect(r.respuestas[0].tipo).toBe("lista"); // sin IA, sigue mostrando el menú
  });

  it("pide «mis reservas» por texto o por el menú y anula por id", () => {
    expect(responder(estadoInicial, texto("quiero ver mis reservas"), AHORA).accion).toEqual({ tipo: "mis_reservas" });
    expect(responder(estadoInicial, opcion("m_mis"), AHORA).accion).toEqual({ tipo: "mis_reservas" });
    expect(responder(estadoInicial, opcion("anular_0f8e-41aa"), AHORA).accion).toEqual({ tipo: "anular", id: "0f8e-41aa" });
    expect(responder(estadoInicial, opcion("anular_<script>"), AHORA).accion).toBeUndefined();
  });

  it("al pedir una persona avisa de que el bot se queda en pausa", () => {
    const r = responder(estadoInicial, texto("quiero hablar con una persona"), AHORA);
    expect(r.derivar).toBe(true);
    expect(r.respuestas[0].texto).toContain("pausa");
  });

  it("todas las respuestas cumplen los límites de WhatsApp", () => {
    const pasos: Entrada[][] = [
      [texto("hola")],
      [opcion("m_planes")],
      [opcion("m_horario")],
      [opcion("m_reservar")],
      ...["lunes", "martes", "miercoles", "jueves", "viernes", "sabado"].map((d) => [opcion("m_reservar"), opcion(`dia_${d}`)]),
      [opcion("m_reservar"), opcion("dia_sabado"), opcion("clase_sabado_0"), texto("Ana")],
      [opcion("m_reservar"), opcion("dia_sabado"), opcion("clase_sabado_0"), texto("Ana"), opcion("conf_si")],
    ];
    for (const p of pasos) for (const r of conversar(p).respuestas) comprobarLimitesWhatsApp(r);
    for (const b of botonesTrasIA) expect(b.titulo.length, b.titulo).toBeLessThanOrEqual(20);
  });
});
