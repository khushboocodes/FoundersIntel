import { useState } from "react";
import { Building2, Rocket, DollarSign, Users } from "lucide-react";
import { z } from "zod";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Logo } from "./Logo";
import type { FundingRoundStage } from "../context/AppContext";
import { toast } from "sonner";

const onboardingSchema = z.object({
  name: z.string().min(2, "Startup name must be at least 2 characters"),
  industry: z.string().min(2, "Please specify your industry"),
  stage: z.enum(["pre-seed", "seed", "series-a"]),
  teamSize: z.coerce.number().int().min(1, "Team size must be at least 1"),
  cashBalance: z.coerce.number().min(0, "Cash balance cannot be negative"),
  monthlyBurn: z.coerce.number().min(0, "Monthly burn cannot be negative"),
});

interface OnboardingProps {
  userName: string;
  onComplete: (data: {
    name: string;
    industry: string;
    stage: FundingRoundStage;
    teamSize: number;
    cashBalance: number;
    monthlyBurn: number;
  }) => void;
  onSkipWithSample: () => void;
}

export function Onboarding({ userName, onComplete, onSkipWithSample }: OnboardingProps) {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("SaaS / B2B Software");
  const [stage, setStage] = useState<FundingRoundStage>("seed");
  const [teamSize, setTeamSize] = useState("5");
  const [cashBalance, setCashBalance] = useState("500000");
  const [monthlyBurn, setMonthlyBurn] = useState("35000");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const parsed = onboardingSchema.safeParse({
      name,
      industry,
      stage,
      teamSize,
      cashBalance,
      monthlyBurn,
    });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    toast.success(`Workspace "${parsed.data.name}" initialized!`);
    onComplete(parsed.data);
  };

  return (
    <div className="min-h-screen w-full bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-xl p-6 md:p-8 bg-card border-border space-y-6">
        <div className="flex items-center justify-between">
          <Logo size="md" showText={true} />
          <span className="font-mono text-xs text-muted-foreground">Workspace setup</span>
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Welcome, {userName}!</h1>
          <p className="text-sm text-muted-foreground">
            Set up your startup workspace so dashboards, runway, and AI insights reflect your company.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="org-name">Startup Name</Label>
              <div className="relative">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="org-name"
                  placeholder="Acme AI Inc."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="pl-10"
                />
              </div>
              {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="org-industry">Industry</Label>
              <Input
                id="org-industry"
                placeholder="SaaS / FinTech / AI"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
              />
              {errors.industry && <p className="text-xs text-destructive">{errors.industry}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Current Funding Stage</Label>
              <Select value={stage} onValueChange={(v) => setStage(v as FundingRoundStage)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pre-seed">Pre-seed Round</SelectItem>
                  <SelectItem value="seed">Seed Round</SelectItem>
                  <SelectItem value="series-a">Series A</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="org-team">Team Size</Label>
              <div className="relative">
                <Users className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="org-team"
                  type="number"
                  min={1}
                  value={teamSize}
                  onChange={(e) => setTeamSize(e.target.value)}
                  className="pl-10"
                />
              </div>
              {errors.teamSize && <p className="text-xs text-destructive">{errors.teamSize}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="org-cash">Cash Balance ($)</Label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="org-cash"
                  type="number"
                  min={0}
                  value={cashBalance}
                  onChange={(e) => setCashBalance(e.target.value)}
                  className="pl-10"
                />
              </div>
              {errors.cashBalance && <p className="text-xs text-destructive">{errors.cashBalance}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="org-burn">Monthly Burn ($)</Label>
              <div className="relative">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  id="org-burn"
                  type="number"
                  min={0}
                  value={monthlyBurn}
                  onChange={(e) => setMonthlyBurn(e.target.value)}
                  className="pl-10"
                />
              </div>
              {errors.monthlyBurn && <p className="text-xs text-destructive">{errors.monthlyBurn}</p>}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button type="submit" className="flex-1 gap-2">
              <Rocket className="w-4 h-4" />
              Launch Workspace
            </Button>
            <Button type="button" variant="outline" onClick={onSkipWithSample}>
              Load Sample Startup Data
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
