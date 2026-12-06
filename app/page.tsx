import Simulador from "@/components/Simulador";

export default function Inicio() {
  return (
    <main className="pagina">
      <header className="cabecera">
        <p className="etiqueta">Demo · API oficial de WhatsApp · IA</p>
        <h1>Asistente de WhatsApp con IA para Forja Gym</h1>
        <p className="intro">
          Contesta cualquier pregunta con la información del gimnasio, reserva la clase de prueba sin duplicados y pasa el
          chat a una persona cuando hace falta. Pruébalo aquí: es la misma lógica que contesta en WhatsApp.
        </p>
      </header>
      <Simulador />
      <section className="como">
        <h2>Cómo funciona</h2>
        <ol>
          <li>
            <strong>El cliente escribe por WhatsApp, Instagram o Messenger.</strong> Todo llega a un mismo webhook con las
            APIs oficiales de Meta, sin apps no oficiales que puedan bloquear el número.
          </li>
          <li>
            <strong>Menú con botones e IA para lo demás.</strong> Lo habitual va con listas y botones; las preguntas
            escritas («¿hay parking?», «¿puedo congelar la cuota?») las contesta la IA solo con los datos del gimnasio, sin
            inventar.
          </li>
          <li>
            <strong>Reservas sin duplicados y con aforo.</strong> Cada clase tiene sus plazas; el cliente puede ver y
            cancelar sus reservas, y cada una se apunta en el Google Calendar del gimnasio y se avisa por email.
          </li>
          <li>
            <strong>Si pide hablar con una persona, el bot se calla.</strong> El equipo recibe el aviso con la conversación
            y contesta desde el panel; al terminar, devuelve el chat al bot.
          </li>
        </ol>
      </section>
      <footer className="pie">Hecho por Julián con NextJS, TypeScript y Claude · Forja Gym es un negocio de ejemplo</footer>
    </main>
  );
}
