// La mira: el aro de la brújula, del lado de quien lee. Va encima de la cámara y nada más.
export function Aim() {
  return (
    <svg className="esc-mira" viewBox="0 0 320 320" aria-hidden="true">
      <circle cx="160" cy="160" r="150" />
      <path d="M160 294v20M6 160h24M290 160h24" />
      <path className="esc-mira-punta" d="M160 2 171 30 160 24 149 30Z" />
    </svg>
  );
}
