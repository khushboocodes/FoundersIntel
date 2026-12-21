import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Check, Download, ShieldCheck } from "lucide-react";
import { Card } from "./ui/card";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { useApp } from "../context/AppContext";
import { apiRequest } from "../lib/api";
import { ErrorState, PageLoader } from "./common/StateViews";
import { generateAndDownloadPDF } from "../utils/pdfGenerator";
import { toast } from "sonner";

interface Plan {
  id: string;
  code: string;
  name: string;
  priceMonthly: number;
  priceYearly: number;
  features: string[];
}

interface SubscriptionRecord {
  id: string;
  status: string;
  billingCycle: string;
  currentPeriodEnd: string;
  plan: Plan;
}

interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  amountCents: number;
  currency: string;
  status: string;
  paidAt: string | null;
  createdAt: string;
}

export function PaymentSimulator() {
  const { activeOrg } = useApp();
  const queryClient = useQueryClient();

  const { data: plans = [], isLoading, error, refetch } = useQuery({
    queryKey: ["billing", "plans"],
    queryFn: () => apiRequest<Plan[]>("/api/v1/billing/plans"),
  });

  const { data: subscription } = useQuery({
    queryKey: ["billing", "subscription", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<SubscriptionRecord | null>("/api/v1/billing/subscription"),
  });

  const { data: invoices = [] } = useQuery({
    queryKey: ["billing", "invoices", activeOrg.id],
    enabled: !!activeOrg.id,
    queryFn: () => apiRequest<InvoiceRecord[]>("/api/v1/billing/invoices"),
  });

  const checkoutMutation = useMutation({
    mutationFn: (planCode: string) =>
      apiRequest("/api/v1/billing/checkout", {
        method: "POST",
        body: { planCode, billingCycle: "monthly" },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["billing"] });
      toast.success("Subscription updated and invoice generated");
    },
    onError: (err) => toast.error((err as Error).message),
  });

  if (isLoading) return <PageLoader />;
  if (error) {
    return (
      <div className="p-4 md:p-8 max-w-[1400px] mx-auto">
        <ErrorState description={(error as Error).message} onRetry={() => void refetch()} />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-[1400px] mx-auto">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="gap-1">
            <CreditCard className="w-3 h-3 text-primary" />
            Test mode
          </Badge>
          {subscription && <Badge>Active: {subscription.plan.name}</Badge>}
        </div>
        <h1 className="text-2xl md:text-3xl font-semibold">Billing &amp; subscription plans</h1>
        <p className="text-sm text-muted-foreground">
          Manage your workspace plan, billing cycle, and downloadable invoices.
        </p>
      </div>

      {/* Plans */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {plans.map((plan) => {
          const isCurrent = subscription?.plan?.code === plan.code;
          return (
            <Card key={plan.id} className={`p-6 flex flex-col justify-between space-y-4 ${isCurrent ? "border-primary bg-primary/5" : ""}`}>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{plan.name}</h3>
                  {isCurrent && <Badge>Current Plan</Badge>}
                </div>
                <p className="text-3xl font-bold">
                  ${(plan.priceMonthly / 100).toFixed(0)}
                  <span className="text-sm font-normal text-muted-foreground">/mo</span>
                </p>
                <ul className="space-y-2 text-sm text-muted-foreground">
                  {plan.features.map((f, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-success flex-shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button
                variant={isCurrent ? "outline" : "default"}
                disabled={isCurrent || checkoutMutation.isPending}
                onClick={() => checkoutMutation.mutate(plan.code)}
                className="w-full"
              >
                {isCurrent ? "Subscribed" : "Switch to " + plan.name}
              </Button>
            </Card>
          );
        })}
      </div>

      {/* Invoices */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-primary" />
          <h3 className="font-semibold">Invoices &amp; Payment History</h3>
        </div>
        {invoices.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No invoices yet. Select a plan above to get started.
          </p>
        ) : (
          <div className="space-y-2">
            {invoices.map((inv) => (
              <div key={inv.id} className="flex items-center justify-between p-3 rounded-lg border border-border/50">
                <div>
                  <p className="text-sm font-medium">{inv.invoiceNumber}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(inv.createdAt).toLocaleDateString()} • Status: {inv.status}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold text-sm">${(inv.amountCents / 100).toFixed(2)} {inv.currency}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      generateAndDownloadPDF(
                        {
                          title: `Invoice ${inv.invoiceNumber}`,
                          subtitle: `${activeOrg.name} — Billing Receipt`,
                          date: new Date(inv.createdAt).toLocaleDateString(),
                          sections: [
                            {
                              heading: "Payment Summary",
                              content: [
                                `Amount: $${(inv.amountCents / 100).toFixed(2)} ${inv.currency}`,
                                `Status: ${inv.status}`,
                              ],
                            },
                          ],
                        },
                        `${inv.invoiceNumber}.html`,
                      );
                    }}
                  >
                    <Download className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
