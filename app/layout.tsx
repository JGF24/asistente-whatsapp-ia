import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bot de WhatsApp · Forja Gym",
  description:
    "Demo de un bot para la API oficial de WhatsApp: responde precios y horarios y reserva clases de prueba. Hecho con NextJS y TypeScript.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
