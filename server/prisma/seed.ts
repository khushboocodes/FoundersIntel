import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password.js";

const prisma = new PrismaClient();

const PERMISSIONS = [
  "*",
  "org:write",
  "startup:read",
  "startup:write",
  "tasks:read",
  "tasks:write",
  "tasks:delete",
  "funding:read",
  "funding:write",
  "finance:read",
  "finance:write",
  "pitches:read",
  "pitches:write",
  "analytics:read",
  "analytics:write",
  "teams:read",
  "teams:write",
  "files:read",
  "files:write",
  "billing:read",
  "billing:write",
  "ai:use",
  "audit:read",
  "investor_view:read",
];

const ROLE_MATRIX: Record<string, string[]> = {
  founder: ["*"],
  co_founder: ["*"],
  admin: ["*"],
  employee: [
    "startup:read",
    "tasks:read",
    "tasks:write",
    "pitches:read",
    "analytics:read",
    "teams:read",
    "files:read",
    "files:write",
    "ai:use",
  ],
  investor: ["investor_view:read", "analytics:read", "pitches:read", "funding:read"],
};

async function main() {
  // 1. Seed permissions and roles
  const permRecords = new Map<string, string>();
  for (const key of PERMISSIONS) {
    const p = await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { key, description: `Permission for ${key}` },
    });
    permRecords.set(key, p.id);
  }

  const roleRecords = new Map<string, string>();
  for (const [roleName, keys] of Object.entries(ROLE_MATRIX)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName, isSystem: true, description: `System ${roleName} role` },
    });
    roleRecords.set(roleName, role.id);

    for (const key of keys) {
      const permId = permRecords.get(key);
      if (permId) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permId } },
          update: {},
          create: { roleId: role.id, permissionId: permId },
        });
      }
    }
  }

  // 2. Seed demo founder & team users
  const demoPasswordHash = await hashPassword("demo123");
  const demoUser = await prisma.user.upsert({
    where: { email: "demo@foundersintel.com" },
    update: {},
    create: {
      email: "demo@foundersintel.com",
      fullName: "Jane Doe",
      passwordHash: demoPasswordHash,
      emailVerifiedAt: new Date(),
    },
  });

  const investorUser = await prisma.user.upsert({
    where: { email: "investor@sequoiacap.example" },
    update: {},
    create: {
      email: "investor@sequoiacap.example",
      fullName: "Alex Partner",
      passwordHash: demoPasswordHash,
      emailVerifiedAt: new Date(),
    },
  });

  // 3. Seed TechVenture Inc. organization
  const org = await prisma.organization.upsert({
    where: { slug: "techventure-inc" },
    update: {},
    create: {
      name: "TechVenture Inc.",
      slug: "techventure-inc",
      stage: "seed",
      industry: "SaaS / B2B Software",
      foundedYear: 2023,
      website: "https://techventure.com",
    },
  });

  await prisma.organizationMembership.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: demoUser.id } },
    update: {},
    create: {
      organizationId: org.id,
      userId: demoUser.id,
      roleId: roleRecords.get("founder")!,
      department: "Executive",
      title: "CEO & Founder",
      status: "active",
    },
  });

  await prisma.organizationMembership.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: investorUser.id } },
    update: {},
    create: {
      organizationId: org.id,
      userId: investorUser.id,
      roleId: roleRecords.get("investor")!,
      department: "External",
      title: "Lead Seed Investor",
      status: "active",
    },
  });

  await prisma.startupProfile.upsert({
    where: { organizationId: org.id },
    update: {},
    create: {
      organizationId: org.id,
      tagline: "Operating intelligence & investor transparency for high-velocity startups",
      problem: "Early-stage founders manage execution, burn, and investor updates across disconnected spreadsheets.",
      solution: "Unified founder command platform connecting tasks, budgets, and real-time investor reporting.",
      targetMarket: "Seed to Series B B2B SaaS startups",
      transparencyScore: 96,
      teamSize: 24,
    },
  });

  await prisma.businessModel.upsert({
    where: { organizationId: org.id },
    update: {},
    create: {
      organizationId: org.id,
      revenueStreams: ["B2B SaaS Subscription", "Enterprise Intelligence Add-on"],
      pricingTiers: [
        { name: "Starter", price: 0 },
        { name: "Growth", price: 49 },
        { name: "Scale", price: 149 },
      ],
      cac: 320,
      ltv: 2400,
      paybackMonths: 4.2,
      grossMargin: 81,
      nps: 68,
    },
  });

  // 4. Financial records (6 months)
  const financeMonths = [
    { periodMonth: "2026-07", revenue: 72000, operatingCost: 175000, cashBalance: 4320000, activeUsers: 910 },
    { periodMonth: "2026-08", revenue: 84000, operatingCost: 172000, cashBalance: 4210000, activeUsers: 1040 },
    { periodMonth: "2026-09", revenue: 95000, operatingCost: 169000, cashBalance: 4100000, activeUsers: 1180 },
    { periodMonth: "2026-10", revenue: 106000, operatingCost: 168000, cashBalance: 3990000, activeUsers: 1310 },
    { periodMonth: "2026-11", revenue: 115000, operatingCost: 166000, cashBalance: 3890000, activeUsers: 1420 },
    { periodMonth: "2026-12", revenue: 124000, operatingCost: 165000, cashBalance: 3800000, activeUsers: 1520 },
  ];

  for (const f of financeMonths) {
    const netBurn = Math.max(0, f.operatingCost - f.revenue);
    await prisma.financialRecord.upsert({
      where: { organizationId_periodMonth: { organizationId: org.id, periodMonth: f.periodMonth } },
      update: {},
      create: {
        organizationId: org.id,
        periodMonth: f.periodMonth,
        revenue: f.revenue,
        operatingCost: f.operatingCost,
        cashBalance: f.cashBalance,
        burnRate: netBurn,
        runwayMonths: netBurn > 0 ? Number((f.cashBalance / netBurn).toFixed(1)) : 24,
        mrr: f.revenue,
        arr: f.revenue * 12,
        activeUsers: f.activeUsers,
      },
    });
  }

  // 5. Subscription plans
  const plans = [
    {
      code: "starter",
      name: "Starter",
      priceMonthly: 0,
      priceYearly: 0,
      features: ["Up to 5 team members", "Core Dashboard & Tasks", "Local/Free AI Assistant"],
    },
    {
      code: "growth",
      name: "Growth",
      priceMonthly: 4900,
      priceYearly: 49000,
      features: ["Up to 25 team members", "Investor View & Pitch Desk", "AI Budget Optimizer"],
    },
    {
      code: "scale",
      name: "Scale",
      priceMonthly: 14900,
      priceYearly: 149000,
      features: ["Unlimited members", "Full AI Co-Founder & Pitch Simulator", "Audit Logs & Priority Support"],
    },
  ];
  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {},
      create: plan,
    });
  }

  // 6. Tasks & Funding Round (only seed if empty)
  const existingTasks = await prisma.task.count({ where: { organizationId: org.id } });
  if (existingTasks === 0) {
    await prisma.task.createMany({
      data: [
        {
          organizationId: org.id,
          title: "Finalize Series A Financial Model",
          status: "in_progress",
          priority: "high",
          assigneeId: demoUser.id,
          tags: ["fundraising", "finance"],
        },
        {
          organizationId: org.id,
          title: "Shift 30% Paid Ads to Organic Content",
          status: "todo",
          priority: "urgent",
          assigneeId: demoUser.id,
          tags: ["marketing", "cac"],
        },
        {
          organizationId: org.id,
          title: "Ship Enterprise SSO Integration Spec",
          status: "done",
          priority: "medium",
          assigneeId: demoUser.id,
          tags: ["product", "engineering"],
        },
      ],
    });
  }

  const demoRounds = [
    {
      roundName: "Pre-seed Round",
      stage: "pre-seed",
      targetAmount: 750000,
      raisedAmount: 750000,
      preMoneyValuation: 3500000,
      status: "closed",
      investor: { name: "Arjun Mehta", firm: "India Angel Syndicate", type: "angel", amount: 750000, equity: 15, stage: "committed" },
    },
    {
      roundName: "Seed Round",
      stage: "seed",
      targetAmount: 4000000,
      raisedAmount: 3800000,
      preMoneyValuation: 12000000,
      status: "closed",
      investor: { name: "Elena Vance", firm: "Horizon Seed Fund", type: "vc", amount: 3800000, equity: 20, stage: "committed" },
    },
    {
      roundName: "Series A",
      stage: "series-a",
      targetAmount: 8000000,
      raisedAmount: 1200000,
      preMoneyValuation: 32000000,
      status: "active",
      investor: { name: "Marcus Sterling", firm: "Apex Growth Capital", type: "institutional", amount: 1200000, equity: 3.5, stage: "due_diligence" },
    },
  ];

  for (const r of demoRounds) {
    let round = await prisma.fundingRound.findFirst({
      where: { organizationId: org.id, stage: r.stage },
    });
    if (!round) {
      round = await prisma.fundingRound.create({
        data: {
          organizationId: org.id,
          roundName: r.roundName,
          stage: r.stage,
          targetAmount: r.targetAmount,
          raisedAmount: r.raisedAmount,
          preMoneyValuation: r.preMoneyValuation,
          status: r.status,
        },
      });
    }

    let investor = await prisma.investor.findFirst({
      where: { organizationId: org.id, name: r.investor.name },
    });
    if (!investor) {
      investor = await prisma.investor.create({
        data: {
          organizationId: org.id,
          name: r.investor.name,
          firm: r.investor.firm,
          type: r.investor.type,
        },
      });
    }

    const existingRel = await prisma.investorRelationship.findFirst({
      where: { organizationId: org.id, investorId: investor.id, fundingRoundId: round.id },
    });
    if (!existingRel) {
      await prisma.investorRelationship.create({
        data: {
          organizationId: org.id,
          investorId: investor.id,
          fundingRoundId: round.id,
          stage: r.investor.stage,
          committedAmount: r.investor.amount,
          equityPercent: r.investor.equity,
          lastContactedAt: new Date(),
        },
      });
    }
  }

  // 7. Budgets, Pitches, DNA, Validation & Notifications
  const existingBudgets = await prisma.budgetAndExpense.count({ where: { organizationId: org.id } });
  if (existingBudgets === 0) {
    await prisma.budgetAndExpense.createMany({
      data: [
        { organizationId: org.id, department: "Engineering", category: "Payroll & Cloud", allocatedAmount: 78000, spentAmount: 74000, periodMonth: "2026-12" },
        { organizationId: org.id, department: "Marketing", category: "Paid Acquisition", allocatedAmount: 38000, spentAmount: 36500, periodMonth: "2026-12" },
        { organizationId: org.id, department: "Sales", category: "Enterprise Outbound", allocatedAmount: 29000, spentAmount: 27000, periodMonth: "2026-12" },
        { organizationId: org.id, department: "Operations", category: "SaaS & Legal", allocatedAmount: 20000, spentAmount: 18500, periodMonth: "2026-12" },
      ],
    });
  }

  const existingPitches = await prisma.pitch.count({ where: { organizationId: org.id } });
  if (existingPitches === 0) {
    const pitch = await prisma.pitch.create({
      data: {
        organizationId: org.id,
        title: "Series A Master Pitch Deck",
        status: "active",
        isPublic: true,
        shareToken: "techventure-series-a-demo",
        createdById: demoUser.id,
      },
    });
    await prisma.pitchVersion.create({
      data: {
        pitchId: pitch.id,
        versionNumber: 1,
        slidesJson: [
          { title: "Problem", summary: "Founders manage execution and burn across disconnected spreadsheets." },
          { title: "Solution", summary: "FoundersIntel unifies execution, budgets, and live investor transparency." },
          { title: "Traction", summary: "$124K MRR, 18% MoM growth, 1,520 active users, NPS 68." },
        ],
        valuationProjection: [
          { month: "Jul 26", actual: 7.2 },
          { month: "Sep 26", actual: 9.5 },
          { month: "Dec 26", actual: 12.0 },
          { month: "Jun 27", projected: 24.0 },
          { month: "Dec 27", projected: 35.0 },
        ],
        createdById: demoUser.id,
      },
    });
  }

  const existingDna = await prisma.startupDnaRecord.count({ where: { organizationId: org.id } });
  if (existingDna === 0) {
    await prisma.startupDnaRecord.create({
      data: {
        organizationId: org.id,
        founderArchetype: "Builder-Optimizer",
        executionVelocityScore: 87,
        pmfSignals: { nps: 68, retentionWoW: 40, adoptionRate: 85 },
        strengths: ["Team velocity 23% above benchmark", "Organic content 3.8x better conversion"],
        risks: ["Paid CAC rose 18% over 60 days", "2 critical hires open"],
      },
    });
  }

  const existingNotifs = await prisma.notification.count({ where: { organizationId: org.id } });
  if (existingNotifs === 0) {
    await prisma.notification.createMany({
      data: [
        {
          organizationId: org.id,
          userId: demoUser.id,
          type: "alert",
          title: "CAC Efficiency Alert",
          body: "Paid acquisition CAC rose 18% — review Budget AI suggestions.",
          link: "/budget-optimizer",
        },
        {
          organizationId: org.id,
          userId: demoUser.id,
          type: "investor",
          title: "Investor Deck Viewed",
          body: "Seed lead investor reviewed your Series A Pitch Desk.",
          link: "/investor-view",
        },
      ],
    });
  }

  console.log("Seed completed successfully! Demo login: demo@foundersintel.com / demo123");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
