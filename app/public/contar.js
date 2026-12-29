// Mismo módulo para la portada estática y la app. Sin cookies ni dirección de la página.
export function skipCounts() {
  try {
    const n = window.navigator;
    return !!(n.webdriver || n.globalPrivacyControl || n.doNotTrack === "1" || n.doNotTrack === "yes" || window.doNotTrack === "1" || /bot|crawler|spider|headless|selenium|playwright|puppeteer/i.test(n.userAgent));
  } catch {
    return true;
  }
}

function send(body) {
  try {
    void window.fetch("/api/contar", {
      method: "POST", mode: "same-origin", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", keepalive: true,
      headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    }).catch(() => {});
  } catch {
    // Tampoco un error sincrónico puede cambiar el resultado de una inscripción.
  }
}

function browserVisit(now) {
  try {
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/La_Paz", dateStyle: "short" }).format(now);
    const key = "rumbo.ultimaVisita";
    const last = window.localStorage.getItem(key);
    window.localStorage.setItem(key, today);
    if (!last) return "primera";
    if (last === today) return "otra";
    return last.slice(0, 7) === today.slice(0, 7) ? "dia" : "mes";
  } catch {
    return undefined; // Sin almacenamiento no se sabe si es la primera.
  }
}

const globalPages = ["/", "/scan", "/v/[passId]"];
const eventPages = ["/e/[slug]", "/e/[slug]/inscripcion", "/p/[passId]", "/admin/[slug]", "/vivo/[slug]"];
const isSlug = value => typeof value === "string" && value.length <= 60 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);

export function visitPage(pagina, evento, now = Date.now()) {
  if (skipCounts()) return;
  if (evento === undefined ? !globalPages.includes(pagina) : !eventPages.includes(pagina) || !isSlug(evento)) return;
  if (pagina === "/scan" || pagina === "/vivo/[slug]") {
    try {
      const key = `rumbo.vista:${pagina}`;
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      return; // No sumar cada recarga automática.
    }
  }
  send({ tipo: "visita", pagina, evento, navegador: browserVisit(now) });
}

export function registrationDone(evento) {
  if (!skipCounts() && isSlug(evento)) send({ tipo: "inscripcion_lista", evento });
}
