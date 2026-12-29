import type Page from "../src/app/metricas/page.tsx";

// Next checks the page's first argument against PageProps during build.
type PageProps = { searchParams?: Promise<Record<string, string | string[] | undefined>> };
type Check<Props extends PageProps> = Props;
export type MetricsProps = Check<Parameters<typeof Page>[0]>;
