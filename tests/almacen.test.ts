import { describe, expect, it } from "vitest";
import { crearAlmacenMemoria, crearAlmacenRedis, crearEjecutorUpstash, type ReservaGuardada } from "@/lib/almacen";
import { estadoInicial, type Estado } from "@/lib/bot";

// Índices de Redis: los negativos cuentan desde el final.
function rango(lista: string[], inicio: number, fin: number) {
  const n = lista.length;
  const a = inicio < 0 ? Math.max(n + inicio, 0) : inicio;
  const b = fin < 0 ? n + fin : Math.min(fin, n - 1);
  return a > b ? [] : lista.slice(a, b + 1);
}

// Redis falso en memoria que entiende los comandos que usa el almacén.
function redisFalso() {
  const datos = new Map<string, unknown>();
  const comandos: (string | number)[][] = [];
  const conjunto = (clave: string) => {
    if (!datos.has(clave)) datos.set(clave, new Set<string>());
    return datos.get(clave) as Set<string>;
  };
  const ejecutar = async (c: (string | number)[]) => {
    comandos.push(c);
    const [op, clave, ...resto] = c.map(String);
    switch (op) {
      case "GET":
        return (datos.get(clave) as string) ?? null;
      case "SET":
        if (resto.includes("NX") && datos.has(clave)) return null;
        datos.set(clave, resto[0]);
        return "OK";
      case "DEL":
        return datos.delete(clave) ? 1 : 0;
      case "EXPIRE":
        return 1;
      case "LPUSH": {
        const lista = (datos.get(clave) as string[]) ?? [];
        datos.set(clave, [resto[0], ...lista]);
        return lista.length + 1;
      }
      case "RPUSH": {
        const lista = (datos.get(clave) as string[]) ?? [];
        datos.set(clave, [...lista, resto[0]]);
        return lista.length + 1;
      }
      case "LTRIM":
        datos.set(clave, rango((datos.get(clave) as string[]) ?? [], Number(resto[0]), Number(resto[1])));
        return "OK";
      case "LRANGE":
        return rango((datos.get(clave) as string[]) ?? [], Number(resto[0]), Number(resto[1]));
      case "SADD":
        conjunto(clave).add(resto[0]);
        return 1;
      case "SREM":
        conjunto(clave).delete(resto[0]);
        return 1;
      case "SMEMBERS":
        return [...conjunto(clave)];
      case "EVAL": {
        // Solo hay un script: ocupar plaza. c = ["EVAL", script, 1, clave, persona, aforo, ttl]
        const [, , , k, persona, aforo] = c.map(String);
        const s = conjunto(k);
        if (s.has(persona)) return "duplicada";
        if (s.size >= Number(aforo)) return "completa";
        s.add(persona);
        return "ok";
      }
    }
    throw new Error("comando no soportado " + op);
  };
  return { ejecutar, comandos };
}

const estado: Estado = { paso: "pedir_nombre", dia: "jueves", clase: 2 };
const reserva = (nombre: string, id: string): ReservaGuardada => ({
  id,
  nombre,
  dia: "jueves 26/11",
  fecha: "2026-11-26",
  hora: "18:00",
  clase: "Spinning",
  monitor: "David",
  canal: "whatsapp",
  persona: "34600",
  creada: id,
});

for (const [nombre, crear] of [
  ["memoria", (ahora: () => number) => crearAlmacenMemoria(ahora)],
  ["redis", (ahora: () => number) => crearAlmacenRedis(redisFalso().ejecutar, "bot", ahora)],
] as const) {
  describe(`almacén en ${nombre}`, () => {
    it("guarda y recupera el estado de una conversación", async () => {
      const a = crear(Date.now);
      expect(await a.leerEstado("whatsapp:34600")).toEqual(estadoInicial);
      await a.guardarEstado("whatsapp:34600", estado);
      expect(await a.leerEstado("whatsapp:34600")).toEqual(estado);
    });

    it("lista las reservas y avisos, la más reciente primero, y marca las canceladas", async () => {
      const a = crear(Date.now);
      await a.guardarReserva(reserva("Primera", "r1"));
      await a.guardarReserva(reserva("Segunda", "r2"));
      await a.guardarAviso({ canal: "whatsapp", persona: "34600", creada: "3" });
      await a.cancelarReserva("r1");
      const lista = await a.listarReservas();
      expect(lista.map((r) => r.nombre)).toEqual(["Segunda", "Primera"]);
      expect(lista.map((r) => !!r.cancelada)).toEqual([false, true]);
      expect(await a.listarAvisos()).toHaveLength(1);
    });

    it("guarda el historial en orden y solo los últimos 50 mensajes", async () => {
      const a = crear(Date.now);
      for (let i = 1; i <= 55; i++) await a.guardarMensaje("c", { de: "cliente", texto: `m${i}`, fecha: "" });
      const h = await a.historial("c");
      expect(h).toHaveLength(50);
      expect(h[0].texto).toBe("m6");
      expect(h.at(-1)!.texto).toBe("m55");
      expect((await a.historial("c", 2)).map((m) => m.texto)).toEqual(["m54", "m55"]);
    });

    it("pausa, lista y reanuda conversaciones; la pausa caduca sola", async () => {
      let ahora = Date.parse("2026-11-26T10:00:00Z");
      const a = crear(() => ahora);
      const pausa = { clave: "whatsapp:1", canal: "whatsapp" as const, persona: "1", desde: "x", hasta: "2026-11-26T22:00:00Z" };
      await a.pausar(pausa);
      expect(await a.leerPausa("whatsapp:1")).toEqual(pausa);
      expect(await a.listarPausas()).toHaveLength(1);
      await a.reanudar("whatsapp:1");
      expect(await a.leerPausa("whatsapp:1")).toBeNull();
      await a.pausar(pausa);
      ahora = Date.parse("2026-11-26T23:00:00Z");
      expect(await a.leerPausa("whatsapp:1")).toBeNull();
      expect(await a.listarPausas()).toHaveLength(0);
    });

    it("no deja ocupar dos veces la misma plaza ni pasarse del aforo", async () => {
      const a = crear(Date.now);
      expect(await a.ocuparPlaza("clase", "ana", 2)).toBe("ok");
      expect(await a.ocuparPlaza("clase", "ana", 2)).toBe("duplicada");
      expect(await a.ocuparPlaza("clase", "luis", 2)).toBe("ok");
      expect(await a.ocuparPlaza("clase", "eva", 2)).toBe("completa");
      await a.liberarPlaza("clase", "ana");
      expect(await a.ocuparPlaza("clase", "eva", 2)).toBe("ok");
    });

    it("detecta los mensajes repetidos de WhatsApp", async () => {
      const a = crear(Date.now);
      expect(await a.yaProcesado("wamid.1")).toBe(false);
      expect(await a.yaProcesado("wamid.1")).toBe(true);
      expect(await a.yaProcesado("wamid.2")).toBe(false);
    });
  });
}

it("la memoria olvida la conversación tras 24 h", async () => {
  let ahora = 0;
  const a = crearAlmacenMemoria(() => ahora);
  await a.guardarEstado("whatsapp:1", estado);
  ahora = 25 * 60 * 60 * 1000;
  expect(await a.leerEstado("whatsapp:1")).toEqual(estadoInicial);
});

it("redis guarda la conversación con caducidad de 24 h y la plaza con un script atómico", async () => {
  const falso = redisFalso();
  const a = crearAlmacenRedis(falso.ejecutar, "cliente");
  await a.guardarEstado("whatsapp:1", estado);
  expect(falso.comandos[0]).toEqual(["SET", "cliente:conv:whatsapp:1", JSON.stringify(estado), "EX", 86400]);
  await a.ocuparPlaza("2026-11-26|18:00|Spinning", "ana", 12);
  const evalCmd = falso.comandos.at(-1)!;
  expect(evalCmd[0]).toBe("EVAL");
  expect(evalCmd.slice(2, 6)).toEqual([1, "cliente:plazas:2026-11-26|18:00|Spinning", "ana", 12]);
});

it("el ejecutor de Upstash llama a la API REST con el token", async () => {
  const llamadas: { url: string; init: RequestInit }[] = [];
  const fetchFalso = (async (url: string, init: RequestInit) => {
    llamadas.push({ url, init });
    return new Response(JSON.stringify({ result: "OK" }), { status: 200 });
  }) as unknown as typeof fetch;
  const ejecutar = crearEjecutorUpstash("https://ejemplo.upstash.io", "secreto", fetchFalso);
  expect(await ejecutar(["SET", "a", "1"])).toBe("OK");
  expect(llamadas[0].url).toBe("https://ejemplo.upstash.io");
  expect((llamadas[0].init.headers as Record<string, string>).Authorization).toBe("Bearer secreto");
  expect(llamadas[0].init.body).toBe('["SET","a","1"]');

  const conError = crearEjecutorUpstash("https://x", "t", (async () =>
    new Response(JSON.stringify({ error: "WRONGPASS" }), { status: 401 })) as unknown as typeof fetch);
  await expect(conError(["GET", "a"])).rejects.toThrow("WRONGPASS");
});
