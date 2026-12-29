// La moneda: la misma que sale de la mano de quien compra, que da vueltas en el aire mientras la red contesta, y que cae en el frasco.
import "./booth.css";

export const Coin = ({ className = "" }: { className?: string }) => (
  <span className={`pay-coin ${className}`} aria-hidden="true">
    <i>$</i>
  </span>
);
