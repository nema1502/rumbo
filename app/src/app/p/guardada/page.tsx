import type { Metadata } from "next";
import "@/components/evento/evento.css";
import "@/components/evento/credencial.css";
import { CredencialGuardada } from "@/components/evento/CredencialGuardada.tsx";

export const metadata: Metadata = { manifest: null };

// Página genérica: no leer el enlace, el usuario ni la base. Es el único HTML que guarda el celular.
export default function Guardada() {
  return <CredencialGuardada />;
}
