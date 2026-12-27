// Un monto grande, con su moneda chica al lado: en las páginas de quien auspicia se mezclan personas y plata, y con el número solo no se
// sabe cuál es cuál.
export const Usdc = ({ amount }: { amount: string }) => (
  <b className="usdc" data-dato>
    {amount}
    <small>USDC</small>
  </b>
);
