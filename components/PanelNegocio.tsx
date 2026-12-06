"use client";

import { useCallback, useEffect, useState } from "react";

interface MensajeHistorial {
  de: "cliente" | "bot" | "equipo";
  texto: string;
  fecha: string;
}

interface Chat {
  clave: string;
  canal: string;
  persona: string;
  nombre?: string;
  desde: string;
  hasta: string;
  historial: MensajeHistorial[];
}

interface Reserva {
  id: string;
  nombre: string;
  dia: string;
  hora: string;
  clase: string;
  monitor: string;
  canal: string;
  creada: string;
  cancelada: boolean;
}

const CANAL: Record<string, string> = { whatsapp: "WhatsApp", messenger: "Messenger", instagram: "Instagram" };
const hora = (iso: string) => new Date(iso).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function PanelNegocio() {
  const [clave, setClave] = useState("");
  const [entrada, setEntrada] = useState("");
  const [chats, setChats] = useState<Chat[]>([]);
  const [reservas, setReservas] = useState<Reserva[]>([]);
  const [borradores, setBorradores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    try {
      setClave(sessionStorage.getItem("panel-clave") ?? "");
    } catch {}
  }, []);

  const cargar = useCallback(async () => {
    if (!clave) return;
    const res = await fetch("/api/panel", { headers: { Authorization: `Bearer ${clave}` }, cache: "no-store" });
    if (res.status === 401) {
      setError("Clave incorrecta.");
      setClave("");
      return;
    }
    if (!res.ok) return setError("No se ha podido cargar el panel.");
    const datos = (await res.json()) as { chats: Chat[]; reservas: Reserva[] };
    setChats(datos.chats);
    setReservas(datos.reservas);
    setError(null);
  }, [clave]);

  useEffect(() => {
    if (!clave) return;
    void cargar();
    const id = setInterval(() => void cargar(), 15_000); // chats nuevos sin recargar
    return () => clearInterval(id);
  }, [clave, cargar]);

  async function accion(chat: Chat, tipo: "responder" | "reanudar") {
    const texto = (borradores[chat.clave] ?? "").trim();
    if (tipo === "responder" && !texto) return;
    setOcupado(true);
    try {
      const res = await fetch("/api/panel", {
        method: "POST",
        headers: { Authorization: `Bearer ${clave}`, "Content-Type": "application/json" },
        body: JSON.stringify({ accion: tipo, clave: chat.clave, texto }),
      });
      const datos = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(datos.error ?? "Error");
      if (tipo === "responder") setBorradores((b) => ({ ...b, [chat.clave]: "" }));
      await cargar();
    } catch (e) {
      setError(`No se ha podido enviar: ${(e as Error).message}`);
    } finally {
      setOcupado(false);
    }
  }

  if (!clave) {
    return (
      <form
        className="panel acceso"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            sessionStorage.setItem("panel-clave", entrada);
          } catch {}
          setClave(entrada);
        }}
      >
        <h2>Panel del negocio</h2>
        <p className="panel-nota">Escribe la clave del panel (variable PANEL_CLAVE).</p>
        {error && <p className="error">{error}</p>}
        <input type="password" value={entrada} onChange={(e) => setEntrada(e.target.value)} aria-label="Clave" autoComplete="current-password" />
        <div className="acciones-equipo">
          <button type="submit" className="primario" disabled={entrada.length < 8}>
            Entrar
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="panel-negocio">
      {error && <p className="error">{error}</p>}
      <section className="panel">
        <h2>Chats que esperan a una persona</h2>
        <p className="panel-nota">El bot está en pausa en estos chats. Cuando termines, devuélvelo al bot. Se actualiza solo cada 15 s.</p>
        {chats.length === 0 && <p className="vacio">Ningún cliente esperando. 🎉</p>}
        {chats.map((chat) => (
          <article key={chat.clave} className="caja-equipo chat-panel">
            <p className="estado-pausa">
              <strong>{chat.nombre ?? "Cliente"}</strong> · {CANAL[chat.canal] ?? chat.canal}
              {chat.canal === "whatsapp" && ` · +${chat.persona}`} · desde {hora(chat.desde)}
            </p>
            <div className="historial">
              {chat.historial.map((m, i) => (
                <p key={i} className={`linea ${m.de}`}>
                  <span>{m.de === "cliente" ? "Cliente" : m.de === "bot" ? "Bot" : "Equipo"}</span> {m.texto}
                </p>
              ))}
            </div>
            <textarea
              rows={2}
              maxLength={1000}
              value={borradores[chat.clave] ?? ""}
              onChange={(e) => setBorradores((b) => ({ ...b, [chat.clave]: e.target.value }))}
              placeholder="Tu respuesta…"
              aria-label="Respuesta"
            />
            <div className="acciones-equipo">
              <button type="button" className="primario" disabled={ocupado || !(borradores[chat.clave] ?? "").trim()} onClick={() => void accion(chat, "responder")}>
                Responder
              </button>
              <button type="button" disabled={ocupado} onClick={() => void accion(chat, "reanudar")}>
                Devolver al bot
              </button>
            </div>
          </article>
        ))}
      </section>

      <section className="panel">
        <h2>Últimas reservas</h2>
        {reservas.length === 0 ? (
          <p className="vacio">Todavía no hay reservas.</p>
        ) : (
          <ul className="lista-panel">
            {reservas.map((r) => (
              <li key={r.id} className={r.cancelada ? "cancelada" : undefined}>
                <strong>
                  {r.nombre} · {CANAL[r.canal] ?? r.canal}
                </strong>
                <span>
                  {r.clase} con {r.monitor}, {r.dia} a las {r.hora}
                </span>
                <span className="detalle">Recibida el {hora(r.creada)}{r.cancelada ? " · cancelada" : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
