"use client";
// Las páginas que ya miraron la sesión en la base (/entrar, /cuenta, /admin) dejan la cookie de aviso como
// corresponde, así la cabecera y la portada no dicen "Mi cuenta" a quien ya no tiene sesión, ni al revés.
import { useEffect } from "react";
import { writeAccountCookie } from "@/lib/cuenta-navegador.ts";

export function AvisarSesion({ abierta }: { abierta: boolean }) {
  useEffect(() => writeAccountCookie(abierta), [abierta]);
  return null;
}
