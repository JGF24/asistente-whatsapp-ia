"use client";

import { Fragment, useEffect, useRef, useState, type FormEvent } from "react";
import type { Entrada, Fila, Respuesta } from "./bot";

type Mensaje =
  | { de: "cliente"; texto: string; sinRespuesta?: boolean }
  | { de: "bot"; respuesta: Respuesta }
  | { de: "equipo"; texto: string }
  | { de: "sistema"; texto: string };

interface CitaPanel {
  id: string;
  nombre: string;
  dia: string;
  hora: string;
  servicio: string;
  precioOrientativo: string;
  creada: string;
  cancelada: boolean;
}

interface DatosPanel {
  citas: CitaPanel[];
  pausado: boolean;
  ia: boolean;
}

const sugerencias = ["Hola", "¿Cuánto cuesta el aceite?", "Quiero pedir cita"];

function nuevaSesion() {
  return crypto.randomUUID();
}

/** Negrita de WhatsApp y el enlace a la política de ejemplo. */
function TextoWhatsApp({ texto }: { texto: string }) {
  const partes = texto.split(/(\*[^*\n]+\*|\/taller\/privacidad)/g);
  return (
    <>
      {partes.map((p, i) => {
        if (p.startsWith("*") && p.endsWith("*") && p.length > 2) return <strong key={i}>{p.slice(1, -1)}</strong>;
        if (p === "/taller/privacidad")
          return (
            <a key={i} href="/taller/privacidad">
              {p}
            </a>
          );
        return <Fragment key={i}>{p}</Fragment>;
      })}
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
  const [panel, setPanel] = useState<DatosPanel>({ citas: [], pausado: false, ia: false });
  const finalRef = useRef<HTMLDivElement>(null);
  const clienteHaEscrito = mensajes.some((m) => m.de === "cliente");

  useEffect(() => setSesion(nuevaSesion()), []);

  useEffect(() => {
    if (!sesion) return;
    fetch(`/api/taller/simular?sesion=${sesion}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: DatosPanel | null) => d && setPanel(d))
      .catch(() => {});
  }, [sesion]);

  useEffect(() => {
    finalRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [mensajes, enviando]);

  async function pedir(cuerpo: Record<string, unknown>) {
    const res = await fetch("/api/taller/simular", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sesion, ...cuerpo }),
    });
    if (!res.ok) throw new Error();
    return (await res.json()) as DatosPanel & { respuestas: Respuesta[]; pausadoAhora?: boolean };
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
        setMensajes((m) => m.map((x, i) => (i === m.length - 1 && x.de === "cliente" ? { ...x, sinRespuesta: true } : x)));
      }
      for (const r of datos.respuestas) {
        await new Promise((ok) => setTimeout(ok, 350));
        setMensajes((m) => [...m, { de: "bot", respuesta: r }]);
      }
      if (datos.pausado && !panel.pausado) {
        setMensajes((m) => [...m, { de: "sistema", texto: "Chat en pausa: ahora contesta una persona del taller (panel de la derecha)." }]);
      }
      setPanel(datos);
    } catch {
      setError("No se ha podido conectar con el asistente. Inténtalo de nuevo.");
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
        setMensajes((m) => [
          ...m,
          { de: "sistema", texto: "El equipo ha devuelto el chat al asistente." },
          ...datos.respuestas.map((r) => ({ de: "bot" as const, respuesta: r })),
        ]);
      }
      setPanel(datos);
    } catch {
      setError("No se ha podido enviar. Inténtalo de nuevo.");
    } finally {
      setEnviando(false);
    }
  }

  function enviarTexto(e?: FormEvent) {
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
    setPanel((p) => ({ ...p, citas: [], pausado: false }));
    setListaAbierta(null);
    setError(null);
  }

  return (
    <div className="demo">
      <section className="movil" aria-label="Chat de WhatsApp simulado del taller">
        <div className="chat-cabecera">
          <div className="avatar" aria-hidden="true">
            6P
          </div>
          <div>
            <p className="chat-nombre">Taller Seis Pistones</p>
            <p className="chat-estado">
              {enviando ? "escribiendo…" : panel.pausado ? "Te atiende una persona del taller" : "Ferrol · asistente de IA · demo"}
            </p>
          </div>
          <button type="button" className="reiniciar" onClick={reiniciar}>
            Reiniciar
          </button>
        </div>

        <div className="chat-cuerpo" aria-live="polite">
          {mensajes.length === 0 && (
            <p className="aviso-inicio">
              Escribe como un cliente del taller. En el primer mensaje de la conversación el asistente avisa de que es una IA y enlaza la privacidad.
            </p>
          )}
          {mensajes.map((m, i) => {
            if (m.de === "cliente")
              return (
                <div key={i} className="burbuja cliente">
                  {m.texto}
                  {m.sinRespuesta && <span className="sin-respuesta">✓✓ lo leerá el taller</span>}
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
                  <span className="firma-equipo">Nerea · Taller Seis Pistones</span>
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
          {enviando && (
            <div className="burbuja bot escribiendo" aria-label="El asistente está escribiendo">
              <span />
              <span />
              <span />
            </div>
          )}
          {error && <p className="error">{error}</p>}
          <div ref={finalRef} />
        </div>

        {!clienteHaEscrito && (
          <div className="sugerencias">
            {sugerencias.map((s) => (
              <button key={s} type="button" disabled={!sesion || enviando} onClick={() => void mandar({ tipo: "texto", texto: s }, s)}>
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

      <aside className="panel" aria-label="Panel del taller">
        <h2>Lo que recibe el taller</h2>
        <p className="panel-nota">
          Se actualiza al momento.{" "}
          {panel.ia
            ? "Lo que no está en el menú lo contesta la IA solo con la ficha del taller, sin inventar."
            : "La IA está desactivada: lo que no está en el menú o en las preguntas frecuentes no se inventa y se ofrece pasar con una persona."}
        </p>

        <h3>Chat con el cliente</h3>
        {panel.pausado ? (
          <div className="caja-equipo">
            <p className="estado-pausa">Bot en pausa: el cliente ha pedido hablar con una persona. Le contestas tú, como recepción.</p>
            <textarea
              value={textoEquipo}
              onChange={(e) => setTextoEquipo(e.target.value)}
              placeholder="Escribe como si fueras de recepción…"
              maxLength={1000}
              rows={3}
              aria-label="Respuesta del taller"
            />
            <div className="acciones-equipo">
              <button type="button" className="primario" disabled={enviando || !textoEquipo.trim()} onClick={() => void accionEquipo("responder")}>
                Responder
              </button>
              <button type="button" disabled={enviando} onClick={() => void accionEquipo("reanudar")}>
                Devolver al asistente
              </button>
            </div>
          </div>
        ) : (
          <p className="vacio">El asistente está atendiendo. Si el cliente pide «hablar con el taller», se pausa y el chat aparece aquí.</p>
        )}

        <h3>Citas de la demo</h3>
        {panel.citas.length === 0 ? (
          <p className="vacio">Todavía no hay citas. Pide una desde el chat y, si quieres, prueba a pedir el mismo hueco dos veces.</p>
        ) : (
          <ul className="lista-panel">
            {panel.citas.map((r) => (
              <li key={r.id} className={r.cancelada ? "cancelada" : undefined}>
                <strong>
                  {r.nombre} {r.cancelada && <em>· anulada</em>}
                </strong>
                <span>{r.servicio}</span>
                <span className="detalle">
                  {r.dia} a las {r.hora} · {r.precioOrientativo} · recibida a las {hora(r.creada)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
