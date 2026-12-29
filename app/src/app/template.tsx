"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Contar } from "@/components/Contar.tsx";

// Solo los tipos fijos y el slug público. La verificación nunca entrega el código al contador.
export default function Template({ children }: { children: ReactNode }) {
  const path = usePathname();
  const signup = /^\/e\/([a-z0-9-]{1,60})\/(?:inscripcion|equipo)$/.exec(path);
  return (
    <>
      {children}
      {signup && <Contar page="/e/[slug]/inscripcion" slug={signup[1]} />}
      {path === "/scan" && <Contar page="/scan" />}
      {(path === "/" || path === "/eventos") && <Contar page="/" />}
      {/^\/v\/[^/]+$/.test(path) && <Contar page="/v/[passId]" />}
    </>
  );
}
