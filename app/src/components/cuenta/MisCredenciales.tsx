// Las credenciales de quien entró, cada una con su enlace. Si Pollar no pudo confirmar el correo se dice arriba: las
// que faltan no se perdieron, solo no se pueden mostrar sin saber de quién son.
import { Aviso, BotonEnlace, Chip, Tarjeta } from "@/components/ui.tsx";
import { EventBanner } from "@/components/world/cover/EventBanner.tsx";
import { getLang, getT } from "@/i18n/server.ts";
import type { MyCredential } from "@/server/cuenta.ts";
import { formatEventWhen, formatEventWhere } from "@/server/evento/fecha.ts";
import { eventIslands } from "@/server/evento/tapa.ts";
import type { PollarPerson } from "@/server/pollar-persona.ts";

export async function MisCredenciales({ credenciales, persona }: { credenciales: MyCredential[]; persona: PollarPerson["kind"] }) {
  const lang = await getLang();
  const t = await getT();
  const islands = await eventIslands(credenciales.map(({ event }) => event));
  return (
    <>
      {(persona === "unavailable" || persona === "unknown") && <Aviso>{t("cuenta.credenciales.sinRespuesta")}</Aviso>}
      {persona === "no_email" && <Aviso>{t("cuenta.credenciales.sinCorreo")}</Aviso>}
      {credenciales.length === 0 ? (
        <>
          {persona === "confirmed" && <p className="secundario">{t("cuenta.credenciales.vacio")}</p>}
          <p>
            <BotonEnlace href="/eventos" variante="secundario">
              {t("cuenta.sin.eventos")}
            </BotonEnlace>
          </p>
        </>
      ) : (
        <ul className="lista">
          {credenciales.map(({ passId, event, ticketName, holder, checkedIn, href }, i) => {
            const when = formatEventWhen(lang, event);
            return (
              <li key={passId}>
                <Tarjeta>
                  <EventBanner island={islands.get(event.id)} />
                  <p className="fila">
                    <Chip estado="listo">{checkedIn ? t("estado.entro") : t("cuenta.credenciales.lista")}</Chip>
                    <Chip>{ticketName}</Chip>
                  </p>
                  <h3>{event.name}</h3>
                  <p>
                    {when.date}, {when.time}
                  </p>
                  <p>{formatEventWhere(event)}</p>
                  <p>{t("cuenta.credenciales.aNombre", { nombre: holder })}</p>
                  <div className="fila tarjeta-pie">
                    {/* La del evento más nuevo es a lo que se viene: es la acción principal de la página. */}
                    <BotonEnlace href={href} variante={i === 0 ? "primario" : "secundario"} prefetch={false}>
                      {t("cuenta.credenciales.ver")}
                    </BotonEnlace>
                  </div>
                </Tarjeta>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
