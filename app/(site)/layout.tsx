import type { ReactNode } from "react";
import { JsonLd } from "@/components/json-ld";
import { SiteShell } from "@/components/site-shell";
import { siteGraph } from "@/lib/json-ld";

export default function SiteLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <JsonLd data={siteGraph()} />
      <SiteShell>{children}</SiteShell>
    </>
  );
}
