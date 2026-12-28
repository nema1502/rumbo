// Si la página está abierta adentro de otra app (el navegador que trae WhatsApp, Instagram o el correo). Lo que guarda
// ese navegador no lo ve Chrome ni Safari: quien se anota ahí después no puede votar desde el suyo.

/**
 * Se mira lo que el navegador dice de sí mismo. Alguna app no se delata: por eso es un aviso y no un freno. `standalone`
 * es la credencial agregada a la pantalla de inicio: en iPhone se presenta igual, pero ahí se puede anotar y votar.
 */
export function insideAnotherApp(userAgent: string, standalone = false): boolean {
  if (standalone) return false;
  if (/FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Telegram-Android|Line\/|TikTok|musical_ly|LinkedInApp|Snapchat|GSA\//i.test(userAgent)) return true;
  // Android marca con "wv" lo que una app abre adentro; en iPhone, a esas ventanas les falta el "Safari/".
  if (/Android.*; wv\)/.test(userAgent)) return true;
  return /iPhone|iPad|iPod/.test(userAgent) && /AppleWebKit/.test(userAgent) && !/Safari\//.test(userAgent);
}
