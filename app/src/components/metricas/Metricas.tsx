import { attendanceLabels, metricas, percent } from "@/i18n/metricas.ts";
import type { Lang } from "@/i18n/types.ts";
import { periods, type Dashboard } from "@/server/metricas.ts";
import "./metricas.css";

const highlights = ["views", "browsers", "logins", "organizers", "events", "issued", "checkedIn", "raffleEvents"] as const;
const columns = [...highlights, "selfRegistered", "imported"] as const;
const steps = ["eventViews", "opened", "completed", "checkedIn"] as const;

// Escala propia desde cero. Un hueco corta la línea; un día aislado queda como punto.
function Line({ values }: { values: (number | null)[] }) {
  const max = Math.max(1, ...values.map((n) => n ?? 0));
  const points = values.map((n, i) => n === null ? null : [i * 200 / (values.length - 1), 44 - n * 40 / max]);
  if (!points.some(Boolean)) return null;
  return <svg aria-hidden="true" viewBox="0 0 200 48" preserveAspectRatio="none">
    <path d={points.map((p, i) => p ? `${points[i-1] ? "L" : "M"}${p.join(" ")}` : "").join(" ")}
      fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    {points.map((p, i) => p && !points[i-1] && !points[i+1] && <circle key={i} cx={p[0]} cy={p[1]} r="2" fill="currentColor" />)}
  </svg>;
}

export function Metricas({ data, lang }: { data: Dashboard; lang: Lang }) {
  const t = metricas[lang];
  const { days, totals, previous, attendance, since } = data;
  const last = days[days.length - 1];
  const date = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const number = new Intl.NumberFormat(lang);
  const change = new Intl.NumberFormat(lang, { signDisplay: "exceptZero" });
  const show = (value: number | null) => value === null ? t.missing : number.format(value);
  const split = ["selfRegistered", "imported"] as const;
  return <div className="pantalla pantalla-ancha metricas">
    <div className="fila">
      <h1>{t.title}</h1>
      <nav className="fila" aria-label={t.period}>
        {periods.map((n) => <a key={n} className="boton-icono" href={`?dias=${n}`} aria-current={n === days.length ? "page" : undefined}>{n} {t.days}</a>)}
      </nav>
    </div>
    <div>
      <strong>{date.formatRange(new Date(days[0].day), new Date(last.day))}<br />{t.comparison} ({days.length})</strong>
      <p className="apagado chico">{t.today}: {show(last.events)}<br />{data.chain === "stellar" ? "Stellar" : "Solana"}</p>
    </div>
    <div className="metricas-grid">
      {highlights.map((key) => {
        const value = totals[key], before = previous[key];
        return <section key={key} className="tarjeta">
          <h2>{t[key]}</h2>
          <div className="fila">
            <strong>{show(value)}</strong>
            {value !== null && <span className="chico apagado"><span className="oculto-visual">{t.comparison}: </span>
              {before === null ? t.missing : change.format(value - before)}
            </span>}
          </div>
          <Line values={days.map((day) => day[key])} />
        </section>;
      })}
    </div>
    <p className="chico secundario"><strong>{t.since}: {since ? date.format(new Date(since)) : t.missing}.</strong> {t.signal}</p>
    <div className="fila metricas-split">
      <strong>{t.issued}</strong>
      {split.map((key) => <span key={key}>{t[key]}: <strong>{show(totals[key])}</strong></span>)}
    </div>
    <details className="comprobar">
      <summary>{t.daily}</summary>
      <div className="metricas-tabla" role="region" tabIndex={0} aria-label={t.daily}>
        <table aria-label={t.daily}>
          <thead><tr><th scope="col">{t.date}</th>{columns.map((key) => <th key={key} scope="col">{t[key]}</th>)}</tr></thead>
          <tbody>{days.map((d) => <tr key={d.day}><th scope="row"><time dateTime={d.day}>{d.day}</time></th>
            {columns.map((key) => <td key={key}>{show(d[key])}</td>)}
          </tr>)}</tbody>
        </table>
      </div>
    </details>
    <section className="tarjeta">
      <h2>{t.journey}</h2>
      <p className="chico">{t.note}</p>
      <table aria-label={t.journey}>
        <thead><tr><th scope="col">{t.step}</th><th scope="col">{t.count}</th><th scope="col">{t.share}</th></tr></thead>
        <tbody>{steps.map((key, i) => {
          const count = totals[key], prior = totals[steps[i-1]];
          return <tr key={key}><th scope="row">{key === "checkedIn" ? t.attended : t[key]}</th><td>{show(count)}</td>
            <td>{!i ? "—" : percent(lang, count !== null && prior ? count / prior : null)}</td></tr>;
        })}</tbody>
      </table>
    </section>
    <section className="tarjeta">
      <div className="fila">
        <h2>{t.finished}</h2>
        <a className="boton boton-secundario" download href={`/api/metricas?formato=csv&dias=${days.length}`}>{t.download}</a>
      </div>
      {!attendance.length ? <p>{t.empty}</p> : <table aria-label={t.finished}>
        <thead><tr>{attendanceLabels(lang).map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
        <tbody>{attendance.map((e, i) => <tr key={i}><th scope="row">{e.title ?? t.draft}</th>
          <td>{show(e.issued)}</td><td>{show(e.checkedIn)}</td><td>{percent(lang, e.ratio)}</td></tr>)}</tbody>
      </table>}
    </section>
  </div>;
}
