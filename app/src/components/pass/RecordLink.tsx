import { useT } from "@/i18n/client.tsx";

export function RecordLink({ url, label }: { url: string; label: string }) {
  const t = useT();
  return (
    <a className="pass-record" href={url} target="_blank" rel="noopener noreferrer">
      {t("evento.credencial.registro")}<span className="oculto-visual">: {label}</span>
    </a>
  );
}
