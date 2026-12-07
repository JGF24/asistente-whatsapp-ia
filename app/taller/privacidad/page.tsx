import type { Metadata } from "next";
import { politicaEjemplo } from "@/demos/taller-seis-pistones/privacidad";
import styles from "@/demos/taller-seis-pistones/taller.module.css";

export const metadata: Metadata = {
  title: { absolute: "Privacidad de ejemplo · Taller Seis Pistones" },
  description: "Política de privacidad de ejemplo de la demo ficticia Taller Seis Pistones. No es un documento legal real.",
};

export default function PrivacidadTaller() {
  return (
    <article className={styles.prosa}>
      <a className={styles.volver} href="/taller">
        ← Volver al simulador
      </a>
      <p className="etiqueta">Ejemplo · no es un taller real</p>
      <h1>{politicaEjemplo.titulo}</h1>
      <p>
        {politicaEjemplo.entidad} · {politicaEjemplo.actualizacion}
      </p>
      <p className={styles.nota}>{politicaEjemplo.aviso}</p>
      {politicaEjemplo.secciones.map((s) => (
        <section key={s.titulo}>
          <h2>{s.titulo}</h2>
          {s.parrafos.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </section>
      ))}
    </article>
  );
}
