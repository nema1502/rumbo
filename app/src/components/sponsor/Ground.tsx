// El piso de las dos pantallas de quien auspicia: el aro de la brújula, tan grande que solo se ve su borde de arriba, como un
// horizonte. Es el mismo aro que rodea a la isla. Adentro queda el piso, donde se para la gente y se apoyan los números.
import "./ground.css";

/** Las marcas del aro son dos líneas punteadas: una marca cada medio grado, y una más larga cada tres. */
const RADIUS = 493;
const HALF_DEGREE = (2 * Math.PI * RADIUS) / 720;

export function Ground() {
  return (
    <svg className="ground" viewBox="0 0 1000 1000" aria-hidden="true">
      <circle className="ground-ring" cx="500" cy="500" r="500" />
      <circle className="ground-marks" cx="500" cy="500" r={RADIUS + 1} strokeWidth="4" strokeDasharray={`0.9 ${HALF_DEGREE - 0.9}`} />
      <circle className="ground-marks" cx="500" cy="500" r={RADIUS} strokeWidth="8" strokeDasharray={`1.5 ${6 * HALF_DEGREE - 1.5}`} />
      <circle className="ground-floor" cx="500" cy="500" r="484" />
    </svg>
  );
}
