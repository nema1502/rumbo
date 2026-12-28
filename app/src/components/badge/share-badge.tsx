// La imagen que sale al pegar en un chat el enlace de una insignia: la medalla enorme, en el cielo de su hora, y dónde estuvo.
import type { CSSProperties, ReactNode } from "react";
import { fitName } from "@/components/world/cover/fit-name.ts";
import { SHARE_SIZE } from "@/components/world/cover/share-image.tsx";
import { OG_FONTS } from "@/lib/og/fonts.ts";
import type { BadgeFace } from "./face.ts";
import { badgeSkyPicture, medalPicture } from "./picture.tsx";

const MEDAL = { size: 606, left: 574, top: 12 };
const NAME = { width: 500, height: 250 };

interface ShareBadgeProps {
  face: BadgeFace;
  /** "Estuvo en", y adónde. Sin evento que nombrar, `lead` va vacío. */
  lead: string;
  name: string;
  facts: readonly string[];
  logo: ReactNode;
}

export function shareBadge({ face, lead, name, facts, logo }: ShareBadgeProps) {
  const { size, lines } = fitName(name, NAME);
  const layer: CSSProperties = { position: "absolute", left: 0, top: 0, width: SHARE_SIZE.width, height: SHARE_SIZE.height, display: "flex" };
  return (
    <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", overflow: "hidden", fontFamily: OG_FONTS.text, color: "#fff7ec" }}>
      <div style={layer}>{badgeSkyPicture({ ...SHARE_SIZE, x: MEDAL.left + MEDAL.size / 2, y: MEDAL.top + MEDAL.size / 2, sky: face.back })}</div>
      <div style={{ position: "absolute", left: MEDAL.left, top: MEDAL.top, display: "flex" }}>{medalPicture(face, MEDAL.size)}</div>
      <div style={{ ...layer, width: 590, flexDirection: "column", justifyContent: "space-between", padding: "46px 0 50px 54px" }}>
        {logo}
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {lead && <div style={{ display: "flex", fontSize: 36 }}>{lead}</div>}
          <div style={{ display: "flex", flexDirection: "column", fontFamily: OG_FONTS.display, fontSize: size, lineHeight: 0.98, letterSpacing: "-0.035em", whiteSpace: "nowrap" }}>
            {lines.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, fontSize: 32, minHeight: 56 }}>
          {facts.map((fact) => (
            <div key={fact} style={{ display: "flex", padding: "8px 21px 10px", borderRadius: 30, background: "rgba(11, 22, 38, 0.82)" }}>
              {fact}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
