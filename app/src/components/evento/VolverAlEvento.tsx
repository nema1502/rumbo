// El enlace chico al final del formulario de inscripción, fuera de la franja fija del botón: sin él, la única salida era la marca, que lleva a la portada.
import Link from "next/link";
import { useT } from "@/i18n/client.tsx";

export function VolverAlEvento({ slug }: { slug: string }) {
  const t = useT();
  return (
    <p>
      <Link className="enlace" href={`/e/${encodeURIComponent(slug)}`}>
        {t("evento.form.volver")}
      </Link>
    </p>
  );
}
