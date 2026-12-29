// La marca de que la credencial es la copia de este celular: el QR vale igual, y lo que retiraste se pone al día con señal.
import { Why } from "@/components/scene/Why.tsx";
import type { T } from "@/i18n/index.ts";
import { Icon } from "@/world/icons.tsx";
import "./lost.css";

export function OfflineMark({ t }: { t: T }) {
  return (
    <div className="offline-mark">
      <Icon name="noSignal" />
      {t("perdido.sinSenal")}
      <Why title={t("perdido.sinSenal")}>{t("evento.credencial.copia")}</Why>
    </div>
  );
}
