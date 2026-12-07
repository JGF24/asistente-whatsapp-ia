import type { Metadata } from "next";
import styles from "@/demos/taller-seis-pistones/taller.module.css";

export const metadata: Metadata = {
  title: { absolute: "Demo · Taller Seis Pistones" },
  description:
    "Simulador del asistente de WhatsApp de Taller Seis Pistones, un taller mecánico ficticio de Ferrol. Sin número real.",
};

export default function LayoutTaller({ children }: { children: React.ReactNode }) {
  return <div className={styles.marca}>{children}</div>;
}
