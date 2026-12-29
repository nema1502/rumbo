// Vos, parada en la tapa de tu cuenta: en grande, y se te toca para vestirte (pass/wardrobe).
import { finishOf } from "@/components/pass/glow/finish.ts";
import { GlowPerson } from "@/components/pass/glow/GlowPerson.tsx";
import { OwnPerson } from "@/components/pass/wardrobe/OwnPerson.tsx";
import "./album.css";

interface CoverPersonProps {
  name: string;
  /** El personaje que armó, si armó uno. */
  character: string | null;
  /** Ya entró a ese evento. */
  hasArrived?: boolean;
}

export const CoverPerson = ({ name, character, hasArrived = false }: CoverPersonProps) => (
  <OwnPerson className="cover-person" figure={<GlowPerson seed={name} code={character} finish={finishOf(character)} />} glow={hasArrived ? 2 : 0} hasArrived={hasArrived} />
);
