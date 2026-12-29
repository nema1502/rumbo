"use client";

import { useEffect, useRef } from "react";
import { visitPage, type PageType } from "../../public/contar.js";

export function Contar({ page, slug }: { page: PageType; slug?: string }) {
  const previous = useRef<string | null>(null);
  useEffect(() => {
    const key = `${page}:${slug ?? ""}`;
    if (key === previous.current) return;
    previous.current = key;
    visitPage(page, slug);
  }, [page, slug]);
  return null;
}
