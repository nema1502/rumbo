# Renovar pases e insignias / Renew passes and badges

Desde `app/`, solo en Stellar Testnet. / From `app/`, Stellar Testnet only.

```sh
node scripts/extender-ttl.mjs           # Consultar / Preview
node scripts/extender-ttl.mjs --execute # Pagar la renovación / Pay for renewal
```

**ES.** Revisá el JSON antes de ejecutar con las cuentas del servidor. Usá las variables del proceso: el script no carga `.env` ni se programa solo. Revisa los pases de eventos publicados y todas las colecciones de `badge_contracts` (desde la migración 049). Renueva lo que tenga menos de 30 días de vigencia, en tandas de hasta 25. Incluye la instancia y el WASM aunque no haya insignias, y conserva la marca de cada insignia borrada para que no vuelva a emitirse. No restaura datos archivados.

**EN.** Review the JSON before spending from server accounts. Set process environment variables: the script neither loads `.env` nor schedules itself. It checks passes for published events and every collection in `badge_contracts` (migration 049 onwards). It renews entries with less than 30 days left in batches of up to 25. This includes the instance and WASM even for empty collections, and preserves burned badge records to prevent reissuance. It does not restore archived data.

| Salida / Exit | Resultado / Result |
| --- | --- |
| `0` | Completo / Complete |
| `1` | Revisar `issues` y los conteos de `confirmed` / Check `issues` and `confirmed` counts |
| `2` | Uso incorrecto o fallo operativo. Si figura `sending`, verificar la transacción y el TTL antes de reintentar. / Invalid usage or operational failure. If `sending` is present, check the transaction and TTL before retrying. |
