"use client";
// Ese correo o esa cuenta ya tenían su credencial en este evento. A quien probó que es suya se le muestra. A quien solo
// escribió el correo se le dice que entre con esa cuenta (o, sin cuentas en este servidor, que use el enlace que
// guardó): si no, cualquiera vería la credencial de otra persona.
import type { FormState } from "@/app/e/[slug]/inscripcion/actions.ts";
import { AlInicio } from "@/components/AlInicio.tsx";
import { BotonEnlace, Pantalla } from "@/components/ui.tsx";
import { useT } from "@/i18n/client.tsx";
import { ACCOUNT_PATH, loginHref } from "@/lib/cuenta.ts";

interface Props {
  slug: string;
  credencial: NonNullable<FormState["existing"]>;
  /** Si en este servidor se entra con cuenta. */
  conCuenta: boolean;
}

export function YaTenias({ slug, credencial, conCuenta }: Props) {
  const t = useT();
  const evento = `/e/${slug}`;
  if (credencial.href) {
    return (
      <Pantalla
        titulo={t("evento.existente.titulo")}
        bajada={t("cuenta.existente.tuya")}
        accion={
          <BotonEnlace href={credencial.href} grande prefetch={false}>
            {t("cuenta.credenciales.ver")}
          </BotonEnlace>
        }
      >
        <AlInicio />
      </Pantalla>
    );
  }
  if (conCuenta && !credencial.revoked) {
    return (
      <Pantalla
        titulo={t("evento.existente.titulo")}
        bajada={t("cuenta.existente.entra")}
        accion={
          <>
            <BotonEnlace href={loginHref(ACCOUNT_PATH)} grande>
              {t("cuenta.existente.entrar")}
            </BotonEnlace>
            <BotonEnlace href={evento} variante="secundario">
              {t("evento.form.volver")}
            </BotonEnlace>
          </>
        }
      >
        <AlInicio />
      </Pantalla>
    );
  }
  return (
    <Pantalla
      titulo={credencial.revoked ? t("cuenta.existente.bajaTitulo") : t("evento.existente.titulo")}
      bajada={credencial.revoked ? t("cuenta.existente.baja") : t("evento.existente.texto")}
      accion={
        <BotonEnlace href={evento} grande>
          {t("evento.form.volver")}
        </BotonEnlace>
      }
    >
      <AlInicio />
    </Pantalla>
  );
}
