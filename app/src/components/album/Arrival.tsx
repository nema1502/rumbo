"use client";
// Va una sola vez, en el layout: avisa que la página nueva ya está en su lugar, para que el viaje de una isla (travel.ts) termine.
import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { arrive } from "./travel.ts";

export function Arrival() {
  const path = usePathname();
  useLayoutEffect(arrive, [path]);
  return null;
}
