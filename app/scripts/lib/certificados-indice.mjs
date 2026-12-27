import { randomUUID } from "node:crypto";
import { closeSync, openSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Una celda de CSV sin fórmulas (lo mismo que hace el CSV del panel). */
const cell = (value) => {
  const text = /^[=+\-@\t\r]/.test(String(value)) ? `'${value}` : String(value);
  return /[",;\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** El correo solo va en este índice local, nunca en el certificado. */
export function certificateIndex(attendees, files, lang) {
  const header = lang === "en" ? ["pass", "name", "email", "file"] : ["pase", "nombre", "correo", "archivo"];
  const rows = attendees.map((a, i) => [a.passId, a.name, a.email ?? "", files[i]]);
  return `﻿${[header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** Reemplaza el índice sin heredar permisos anteriores ni seguir un enlace en su lugar. */
export function writeCertificateIndex(dir, attendees, files, lang) {
  const file = join(dir, `indice-${lang}.csv`);
  const temp = join(dir, `.indice-${randomUUID()}.tmp`);
  const fd = openSync(temp, "wx", 0o600);
  try {
    try {
      writeFileSync(fd, certificateIndex(attendees, files, lang));
    } finally {
      closeSync(fd);
    }
    renameSync(temp, file);
  } catch (error) {
    rmSync(temp, { force: true });
    throw error;
  }
}
