import Simulador from "@/demos/taller-seis-pistones/Simulador";
import styles from "@/demos/taller-seis-pistones/taller.module.css";

export default function PaginaTaller() {
  return (
    <main className="pagina">
      <header className="cabecera">
        <p className={styles.cintillo}>Taller ficticio · Ferrol · sin número de WhatsApp</p>
        <p className="etiqueta">Demo para la consultoría · artículo 50 y RGPD</p>
        <h1>Asistente de WhatsApp de Taller Seis Pistones</h1>
        <p className="intro">
          Taller mecánico inventado, para enseñar el asistente a un cliente y grabar un vídeo de dos minutos. Contesta con la
          ficha del taller, anota citas sin duplicar el hueco y pasa el chat a recepción cuando hace falta. Es la misma idea
          que el simulador de la plantilla, con otra marca y otra conversación. Forja Gym sigue en la página de inicio.
        </p>
      </header>
      <Simulador />
      <section className="como">
        <h2>Qué enseñar en el vídeo</h2>
        <ol>
          <li>
            <strong>El primer mensaje avisa de que es una IA</strong> (transparencia del artículo 50 del Reglamento de IA de
            la UE) y enlaza una política de privacidad de ejemplo.
          </li>
          <li>
            <strong>Precios orientativos.</strong> Revisión, aceite, neumáticos, frenos, ITV previa y diagnosis, siempre
            marcados como sujetos a revisión en el taller.
          </li>
          <li>
            <strong>La cita se anota con botones</strong> y el mismo hueco no se duplica. El panel de la derecha es lo que
            vería recepción.
          </li>
          <li>
            <strong>Si el cliente pide una persona, el asistente se calla.</strong> Se contesta desde el panel y, al
            terminar, se le devuelve el chat.
          </li>
        </ol>
      </section>
      <footer className="pie">
        Taller Seis Pistones no existe · Demo de Julián para clientes de la consultoría ·{" "}
        <a href="/taller/privacidad">Política de privacidad de ejemplo</a>
      </footer>
    </main>
  );
}
