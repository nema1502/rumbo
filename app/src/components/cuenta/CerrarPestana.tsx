"use client";
// Cierra la pestaña que abrió el ingreso con Google. Algunos navegadores no la dejan cerrar desde la página: si
// después de probar sigue abierta, se dice.
import { useState } from "react";
import { Aviso, Boton } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";

export function CerrarPestana() {
  const t = useT();
  const [sigueAbierta, setSigueAbierta] = useState(false);
  function cerrar() {
    window.close();
    setTimeout(() => setSigueAbierta(true), 300);
  }
  return sigueAbierta ? (
    <Aviso>{t("cuenta.listo.noCierra")}</Aviso>
  ) : (
    <Boton grande onClick={cerrar}>
      {t("cuenta.listo.cerrar")}
    </Boton>
  );
}
