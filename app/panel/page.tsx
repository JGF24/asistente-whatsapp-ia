import type { Metadata } from "next";
import PanelNegocio from "@/components/PanelNegocio";

export const metadata: Metadata = {
  title: "Panel del negocio",
  robots: { index: false, follow: false },
};

export default function Panel() {
  return (
    <main className="pagina">
      <header className="cabecera">
        <p className="etiqueta">Solo para el equipo</p>
        <h1>Panel del bot</h1>
      </header>
      <PanelNegocio />
    </main>
  );
}
