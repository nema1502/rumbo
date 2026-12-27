// La credencial en pantalla: la entrada, el número, el QR grande sobre blanco, el nombre, el estado y
// lo que le toca a la persona con su chip (siempre palabra y color). El estado y los chips de los canjes se
// ponen al día solos mientras la credencial está abierta (CredencialAlDia), si se pasa la clave de acceso.
import type { ReactNode } from "react";
import { Chip } from "@/components/ui.tsx";
import { PassPath } from "@/components/world/path/PassPath.tsx";
import type { T } from "@/i18n/index.ts";
import { isStaffKind, kindLabelKey } from "@/lib/credential-kinds.ts";
import type { DatosCredencial } from "@/lib/credencial-local.ts";
import type { GuideState } from "@/lib/guia-muestra.ts";
import { BeneficiosCredencial, CredencialAlDia, EstadoCredencial, VisitaContada } from "./CredencialAlDia.tsx";

interface Props {
  view: DatosCredencial;
  evento: string;
  detalle: string;
  t: T;
  qr: ReactNode;
  accessKey?: string;
  /** Solo en el evento de muestra: por dónde va en la guía, y la guía, que va arriba de la credencial. */
  guide?: GuideState;
  guia?: ReactNode;
  children?: ReactNode;
}

export function Credencial({ view, evento, detalle, t, qr, accessKey = "", guide, guia, children }: Props) {
  // Quien no es asistente lleva su tipo en grande (Jurado, Mentora o mentor...): es lo primero que mira quien atiende una mesa.
  const staff = isStaffKind(view.kind);
  return (
    <CredencialAlDia key={view.pass.id} passId={view.pass.id} accessKey={accessKey} initial={{ checkedIn: view.checkedIn, benefits: view.benefits, visit: view.visit, ...(guide ? { guide } : {}) }}>
      {guia}
      <article className={`tarjeta tarjeta-alzada credencial${staff ? " credencial-staff" : ""}`} data-tipo={view.kind} aria-label={t("evento.credencial.titulo")}>
        <header className="pantalla-cabecera credencial-titulo">
          <p className="credencial-ante">{t("evento.credencial.titulo")}</p>
          <h1>{evento}</h1>
          <p className="bajada">{detalle}</p>
        </header>
        <div className="credencial-cabecera">
          <span className="credencial-tipo">{staff ? t(kindLabelKey(view.kind)) : view.ticketType.name}</span>
          <span>{view.number !== null ? t("evento.credencial.numero", { n: view.number, total: view.total }) : t("evento.credencial.sinNumero")}</span>
        </div>
        <div className="credencial-cuerpo">
          {qr}
          {view.path && <PassPath {...view.path} />}
          <div className="credencial-datos">
            <p className="credencial-nombre">{view.person.name}</p>
            <div className="fila credencial-chips">
              <EstadoCredencial paid={view.paid} />
              {view.team && <Chip estado="neutro">{t("kit.credencial.equipo", { nombre: view.team })}</Chip>}
            </div>
            <VisitaContada />
            {view.pass.diet && <p className="apagado chico">{t("kit.credencial.dieta", { texto: view.pass.diet })}</p>}
            <h2 className="evento-subtitulo credencial-subtitulo">{t("evento.credencial.beneficios")}</h2>
            <BeneficiosCredencial />
          </div>
        </div>
      </article>
      {children}
    </CredencialAlDia>
  );
}
