import { createVerify, generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { crearJwt, finDeClase } from "@/lib/agenda";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const clavePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

describe("Google Calendar", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("firma el JWT de la cuenta de servicio con RS256", () => {
    const jwt = crearJwt({ email: "bot@proyecto.iam.gserviceaccount.com", clave: clavePem }, 1_000);
    const [cabecera, cuerpo, firma] = jwt.split(".");
    expect(JSON.parse(Buffer.from(cabecera, "base64url").toString())).toEqual({ alg: "RS256", typ: "JWT" });
    expect(JSON.parse(Buffer.from(cuerpo, "base64url").toString())).toMatchObject({
      iss: "bot@proyecto.iam.gserviceaccount.com",
      scope: "https://www.googleapis.com/auth/calendar.events",
      iat: 1_000,
      exp: 4_600,
    });
    const ok = createVerify("RSA-SHA256").update(`${cabecera}.${cuerpo}`).verify(publicKey, Buffer.from(firma, "base64url"));
    expect(ok).toBe(true);
  });

  it("calcula el final de la clase", () => {
    expect(finDeClase("2026-11-30", "18:30", 60)).toBe("2026-11-30T19:30:00");
    expect(finDeClase("2026-11-30", "07:00", 45)).toBe("2026-11-30T07:45:00");
  });

  it("sin configurar no llama a Google", async () => {
    vi.stubEnv("GOOGLE_CLIENT_EMAIL", "");
    const llamadas = vi.fn();
    vi.stubGlobal("fetch", llamadas);
    const { crearEvento } = await import("@/lib/agenda");
    expect(await crearEvento({ nombre: "Ana", dia: "", fecha: "2026-11-30", hora: "18:30", clase: "Spinning", monitor: "David" }, "+34")).toBeNull();
    expect(llamadas).not.toHaveBeenCalled();
  });

  it("crea el evento en el calendario del negocio con hora de Madrid", async () => {
    vi.stubEnv("GOOGLE_CLIENT_EMAIL", "bot@proyecto.iam.gserviceaccount.com");
    vi.stubEnv("GOOGLE_PRIVATE_KEY", clavePem.replace(/\n/g, "\\n")); // como queda al pegarla en el hosting
    vi.stubEnv("GOOGLE_CALENDAR_ID", "gimnasio@group.calendar.google.com");
    const llamadas: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      llamadas.push({ url, init });
      if (url.includes("oauth2")) return new Response(JSON.stringify({ access_token: "tok", expires_in: 3600 }));
      return new Response(JSON.stringify({ id: "evento123" }));
    }));
    const { crearEvento } = await import("@/lib/agenda");
    const id = await crearEvento({ nombre: "Ana", dia: "lunes 30/11", fecha: "2026-11-30", hora: "18:30", clase: "Spinning", monitor: "David" }, "+34600");
    expect(id).toBe("evento123");
    expect(llamadas[1].url).toContain("/calendars/gimnasio%40group.calendar.google.com/events");
    expect((llamadas[1].init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(JSON.parse(String(llamadas[1].init.body))).toMatchObject({
      start: { dateTime: "2026-11-30T18:30:00", timeZone: "Europe/Madrid" },
      end: { dateTime: "2026-11-30T19:30:00", timeZone: "Europe/Madrid" },
    });
  });
});
