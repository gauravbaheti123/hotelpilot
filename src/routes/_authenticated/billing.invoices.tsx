import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { RequirePermission } from "@/components/RequirePermission";
import { InvoiceListPanel } from "@/components/InvoiceListPanel";

export const Route = createFileRoute("/_authenticated/billing/invoices")({
  head: () => ({ meta: [{ title: "Invoices — HotelPilot" }, { name: "description", content: "Search HotelPilot invoices across all billing records." }, { property: "og:title", content: "Invoices — HotelPilot" }, { property: "og:description", content: "Search and browse hotel invoices." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  validateSearch: (search: Record<string, unknown>): { seg?: "lodge" | "food" | "laundry"; bill?: string; page?: number; status?: string; from?: string; to?: string; paymentMode?: string; audit?: boolean } => ({
    seg: search["seg"] === "food" || search["seg"] === "laundry" ? search["seg"] : "lodge",
    bill: typeof search["bill"] === "string" ? search["bill"] : "",
    page: Number.isFinite(Number(search["page"])) ? Math.max(1, Math.floor(Number(search["page"]))) : 1,
    status: typeof search["status"] === "string" ? search["status"] : "",
    from: typeof search["from"] === "string" ? search["from"] : "",
    to: typeof search["to"] === "string" ? search["to"] : "",
    paymentMode: typeof search["paymentMode"] === "string" ? search["paymentMode"] : "",
    audit: search["audit"] === true,
  }),
  component: InvoicesRoute,
});

function InvoicesRoute() {
  const state = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <AppShell title="Invoices">
      <RequirePermission module="invoices">
        <InvoiceListPanel {...state} pullToRefresh onListChange={(changes) => { void navigate({ search: (prev) => ({ ...prev, ...changes }) }); }} />
      </RequirePermission>
    </AppShell>
  );
}
