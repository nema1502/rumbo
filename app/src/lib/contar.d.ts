declare module "*public/contar.js" {
  export type PageType = "/" | "/scan" | "/v/[passId]" | "/e/[slug]" | "/e/[slug]/inscripcion" | "/p/[passId]" | "/admin/[slug]" | "/vivo/[slug]";
  export function skipCounts(): boolean;
  export function visitPage(page: PageType, slug?: string): void;
  export function registrationDone(slug: unknown): void;
}
