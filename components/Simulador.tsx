"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import type { Entrada, Fila, Respuesta } from "@/lib/bot";

type Mensaje =
  | { de: "cliente"; texto: string; sinRespuesta?: boolean }
  | { de: "bot"; respuesta: Respuesta }
  | { de: "equipo"; texto: string }
  | { de: "sistema"; texto: string };

interface ReservaPanel {
  nombre: string;
  dia: string;
  hora: string;
  clase: string;
  monitor: string;
  creada: string;
  cancelada: boolean;
}

interface DatosPanel {
  reservas: ReservaPanel[];
  pausado: boolean;
  ia: boolean;
}

const sugerencias = ["Hola", "¿Hay parking cerca?", "Quiero reservar una clase"];

function nuevaSesion() {
  return crypto.randomUUID();
}

/** Muestra el formato de WhatsApp: *negrita* y saltos de línea. */
function TextoWhatsApp({ texto }: { texto: string }) {
  const partes = texto.split(/(\*[^*\n]+\*)/g);
  return (
    <>
      {partes.map((p, i) =>
        p.startsWith("*") && p.endsWith("*") && p.length > 2 ? (
          <strong key={i}>{p.slice(1, -1)}</strong>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

function hora(iso: string) {
  return new Date(iso).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
}

export default function Simulador() {
  const [sesion, setSesion] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [textoEquipo, setTextoEquipo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listaAbierta, setListaAbierta] = useState<Extract<Respuesta, { tipo: "lista" }> | null>(null);
  const [panel, setPanel] = useState<DatosPanel>({ reservas: [], pausado: false, ia: false });
  const finalRef = useRef<HTMLDivElement>(null);

  // La sesión se crea en el navegador para que cada visitante tenga su propia conversación.
  useEffect(() => setSesion(nuevaSesion()), []);

  useEffect(() => {
    if (!sesion) return;
    fetch(`/api/simular?sesion=${sesion}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DatosPanel | null) => d && setPanel(d))
      .catch(() => {});
  }, [sesion]);

  useEffect(() => {
    finalRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes, enviando]);

  async function pedir(cuerpo: Record<string, unknown>) {
    const res = await fetch("/api/simular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sesion, ...cuerpo }),
    });
    if (!res.ok) throw new Error();
    return (await res.json()) as DatosPanel & { respuestas: Respuesta[]; pausadoAhora?: boolean; deEquipo?: boolean };
  }

  async function mandar(entrada: Entrada, mostrado: string) {
    if (!sesion || enviando) return;
    setError(null);
    setListaAbierta(null);
    setMensajes((m) => [...m, { de: "cliente", texto: mostrado }]);
    setEnviando(true);
    try {
      const datos = await pedir({ entrada });
      if (datos.pausadoAhora) {
        // El bot está en pausa: el mensaje le llega al equipo, pero el bot no contesta.
        setMensajes((m) => m.map((x, i) => (i === m.length - 1 && x.de === "cliente" ? { ...x, sinRespuesta: true } : x)));
      }
      // Pequeña pausa entre mensajes para que se lea como un chat real.
      for (const r of datos.respuestas) {
        await new Promise((ok) => setTimeout(ok, 350));
        setMensajes((m) => [...m, { de: "bot", respuesta: r }]);
      }
      if (datos.pausado && !panel.pausado) {
        setMensajes((m) => [...m, { de: "sistema", texto: "Chat en pausa: ahora contesta una persona del gimnasio (panel de la derecha)." }]);
      }
      setPanel(datos);
    } catch {
      setError("No se ha podido conectar con el bot. Inténtalo de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  async function accionEquipo(accion: "responder" | "reanudar") {
    if (!sesion || enviando) return;
    const limpio = textoEquipo.trim().slice(0, 1000);
    if (accion === "responder" && !limpio) return;
    setEnviando(true);
    setError(null);
    try {
      const datos = await pedir({ equipo: { accion, texto: limpio } });
      if (accion === "responder") {
        setTextoEquipo("");
        setMensajes((m) => [...m, { de: "equipo", texto: limpio }]);
      } else {
        setMensajes((m) => [...m, { de: "sistema", texto: "El equipo ha devuelto el chat al bot." }, ...datos.respuestas.map((r) => ({ de: "bot" as const, respuesta: r }))]);
      }
      setPanel(datos);
    } catch {
      setError("No se ha podido enviar. Inténtalo de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  function enviarTexto(e?: React.FormEvent) {
    e?.preventDefault();
    const limpio = texto.trim().slice(0, 500);
    if (!limpio) return;
    setTexto("");
    void mandar({ tipo: "texto", texto: limpio }, limpio);
  }

  function elegir(id: string, titulo: string) {
    void mandar({ tipo: "opcion", id, titulo }, titulo);
  }

  function reiniciar() {
    setSesion(nuevaSesion());
    setMensajes([]);
    setPanel((p) => ({ ...p, reservas: [], pausado: false }));
    setListaAbierta(null);
    setError(null);
  }

  return (
    <div className="demo">
      <section className="movil" aria-label="Chat de WhatsApp simulado">
        <div className="chat-cabecera">
          <div className="avatar" aria-hidden="true">FG</div>
          <div>
            <p className="chat-nombre">Forja Gym</p>
            <p className="chat-estado">
              {enviando ? "escribiendo…" : panel.pausado ? "Te atiende una persona del equipo" : panel.ia ? "Cuenta de empresa · asistente con IA" : "Cuenta de empresa · bot"}
            </p>
          </div>
          <button type="button" className="reiniciar" onClick={reiniciar}>
            Reiniciar
          </button>
        </div>

        <div className="chat-cuerpo" aria-live="polite">
          {mensajes.length === 0 && (
            <p className="aviso-inicio">Escribe un mensaje como si fueras un cliente del gimnasio.</p>
          )}
          {mensajes.map((m, i) => {
            if (m.de === "cliente")
              return (
                <div key={i} className="burbuja cliente">
                  {m.texto}
                  {m.sinRespuesta && <span className="sin-respuesta">✓✓ lo leerá el equipo</span>}
                </div>
              );
            if (m.de === "sistema")
              return (
                <p key={i} className="aviso-inicio">
                  {m.texto}
                </p>
              );
            if (m.de === "equipo")
              return (
                <div key={i} className="burbuja bot equipo">
                  <span className="firma-equipo">Laura · Equipo Forja Gym</span>
                  {m.texto}
                </div>
              );
            return (
              <div key={i} className="grupo-bot">
                <div className="burbuja bot">
                  <TextoWhatsApp texto={m.respuesta.texto} />
                </div>
                {m.respuesta.tipo === "botones" &&
                  m.respuesta.botones.map((b) => (
                    <button key={b.id} type="button" className="boton-wa" disabled={enviando} onClick={() => elegir(b.id, b.titulo)}>
                      {b.titulo}
                    </button>
                  ))}
                {m.respuesta.tipo === "lista" && (
                  <button
                    type="button"
                    className="boton-wa"
                    disabled={enviando}
                    onClick={() => setListaAbierta(m.respuesta as Extract<Respuesta, { tipo: "lista" }>)}
                  >
                    ☰ {m.respuesta.boton}
                  </button>
                )}
              </div>
            );
          })}
          {enviando && <div className="burbuja bot escribiendo" aria-label="El bot está escribiendo"><span /><span /><span /></div>}
          {error && <p className="error">{error}</p>}
          <div ref={finalRef} />
        </div>

        {mensajes.length === 0 && (
          <div className="sugerencias">
            {sugerencias.map((s) => (
              <button key={s} type="button" disabled={!sesion} onClick={() => void mandar({ tipo: "texto", texto: s }, s)}>
                {s}
              </button>
            ))}
          </div>
        )}

        <form className="chat-entrada" onSubmit={enviarTexto}>
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Escribe un mensaje"
            maxLength={500}
            aria-label="Mensaje"
          />
          <button type="submit" disabled={!texto.trim() || enviando || !sesion} aria-label="Enviar">
            ➤
          </button>
        </form>

        {listaAbierta && (
          <div className="hoja-fondo" onClick={() => setListaAbierta(null)}>
            <div className="hoja" role="dialog" aria-label={listaAbierta.boton} onClick={(e) => e.stopPropagation()}>
              <div className="hoja-titulo">
                <button type="button" onClick={() => setListaAbierta(null)} aria-label="Cerrar">
                  ✕
                </button>
                <span>{listaAbierta.boton}</span>
              </div>
              {listaAbierta.secciones.map((s) => (
                <div key={s.titulo}>
                  <p className="hoja-seccion">{s.titulo}</p>
                  {s.filas.map((f: Fila) => (
                    <button key={f.id} type="button" className="fila" onClick={() => elegir(f.id, f.titulo)}>
                      <span className="fila-titulo">{f.titulo}</span>
                      {f.descripcion && <span className="fila-desc">{f.descripcion}</span>}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <aside className="panel" aria-label="Panel del gimnasio">
        <h2>Lo que recibe el gimnasio</h2>
        <p className="panel-nota">
          Se actualiza al momento. {panel.ia ? "Las preguntas libres las contesta la IA con los datos del gimnasio." : "La IA está desactivada en esta demo: las preguntas libres muestran el menú."}
        </p>

        <h3>Chat con el cliente</h3>
        {panel.pausado ? (
          <div className="caja-equipo">
            <p className="estado-pausa">⏸️ Bot en pausa: el cliente ha pedido hablar con una persona. Le contestas tú.</p>
            <textarea
              value={textoEquipo}
              onChange={(e) => setTextoEquipo(e.target.value)}
              placeholder="Escribe como si fueras del gimnasio…"
              maxLength={1000}
              rows={3}
              aria-label="Respuesta del equipo"
            />
            <div className="acciones-equipo">
              <button type="button" className="primario" disabled={enviando || !textoEquipo.trim()} onClick={() => void accionEquipo("responder")}>
                Responder
              </button>
              <button type="button" disabled={enviando} onClick={() => void accionEquipo("reanudar")}>
                Devolver al bot
              </button>
            </div>
          </div>
        ) : (
          <p className="vacio">El bot está atendiendo. Si el cliente pide «hablar con una persona», el bot se pausa y el chat aparece aquí.</p>
        )}

        <h3>Reservas de clase de prueba</h3>
        {panel.reservas.length === 0 ? (
          <p className="vacio">Todavía no hay reservas. Prueba a reservar una clase desde el chat (y a reservarla dos veces).</p>
        ) : (
          <ul className="lista-panel">
            {panel.reservas.map((r) => (
              <li key={r.creada} className={r.cancelada ? "cancelada" : undefined}>
                <strong>
                  {r.nombre} {r.cancelada && <em>· cancelada</em>}
                </strong>
                <span>
                  {r.clase} con {r.monitor}
                </span>
                <span className="detalle">
                  {r.dia} a las {r.hora} · recibida a las {hora(r.creada)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
