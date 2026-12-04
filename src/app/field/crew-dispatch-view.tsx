"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, CircleDot, Construction, Copy, ShieldAlert, Truck, Wrench } from "lucide-react";
import { CLOSED, type Status } from "@/lib/domain";
import {
  BUDGET_PRESETS_INR,
  checkDispatchFeasibility,
  estimateRepair,
  planBudgetAllocation,
  type FeasibilityCheck,
  type MunicipalBudget,
  type ResourcePool,
} from "@/lib/feasibility";
import { inr, formatSla, type Patch, type Triaged } from "@/lib/triage";
import { SlaChip } from "@/components/hud/triage-drawer";
import { cn } from "@/lib/utils";

type StageFilter = "all" | "open" | "verified" | "dispatched" | "stabilized";

const WORKFLOW_STAGES: { status: Extract<Status, "open" | "verified" | "dispatched" | "stabilized">; label: string }[] = [
  { status: "open", label: "Reported" },
  { status: "verified", label: "Verified" },
  { status: "dispatched", label: "Dispatched" },
  { status: "stabilized", label: "Stabilized" },
];

const STAGE_INDEX: Record<Status, number> = {
  open: 0,
  verified: 1,
  dispatched: 2,
  stabilized: 3,
  resolved: 4,
  rejected: -1,
};

const FEASIBILITY_BADGE: Record<FeasibilityCheck["status"], { label: string; cls: string }> = {
  feasible: { label: "FEASIBLE", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300" },
  "verification-needed": { label: "VERIFY 1ST", cls: "border-amber-500/40 bg-amber-500/10 text-amber-300" },
  "crew-constrained": { label: "CREW CAP", cls: "border-red-500/50 bg-red-500/10 text-red-300" },
  "budget-constrained": { label: "OVER CAP", cls: "border-red-500/50 bg-red-500/10 text-red-300" },
  closed: { label: "CLOSED", cls: "border-white/10 text-zinc-500" },
};

interface Props {
  queue: Triaged[];
  pool: ResourcePool;
  budget: MunicipalBudget;
  budgetCapInr: number;
  setBudgetCapInr: (cap: number) => void;
  onAct: (id: string, patch: Patch) => void;
  syncNote: string | null;
}

export function CrewDispatchView({
  queue,
  pool,
  budget,
  budgetCapInr,
  setBudgetCapInr,
  onAct,
  syncNote,
}: Props) {
  const [filter, setFilter] = useState<StageFilter>("all");

  const active = useMemo(() => queue.filter((t) => !CLOSED.includes(t.status)), [queue]);
  const plan = useMemo(() => planBudgetAllocation(active, budgetCapInr, pool.totalCrews), [active, budgetCapInr, pool.totalCrews]);
  const fundedSet = useMemo(() => new Set(plan.fundedIds), [plan.fundedIds]);

  const counts = useMemo(
    () => ({
      all: active.length,
      open: active.filter((t) => t.status === "open").length,
      verified: active.filter((t) => t.status === "verified").length,
      dispatched: active.filter((t) => t.status === "dispatched").length,
      stabilized: active.filter((t) => t.status === "stabilized").length,
    }),
    [active],
  );

  const visible = useMemo(
    () => (filter === "all" ? active : active.filter((t) => t.status === filter)).slice(0, 25),
    [active, filter],
  );

  return (
    <main className="flex flex-col">
      {/* Resource & Municipal Budget Feasibility Console */}
      <section className="space-y-3 border-b border-white/10 bg-[#111827]/75 p-3.5">
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.18em] text-zinc-400">
          <span>FIELD RESOURCE &amp; BUDGET CHECK</span>
          <span className="text-zinc-500 tabular-nums">{plan.totalEffortHours}h WORKLOAD</span>
        </div>

        <div className="grid grid-cols-2 gap-2 font-mono">
          <div className="border border-white/10 bg-[#07080A]/80 px-2.5 py-2">
            <div className="text-[9px] tracking-widest text-zinc-500">MCC CREWS</div>
            <div className={cn("text-sm font-semibold tabular-nums", pool.availableCrews === 0 ? "text-red-400" : "text-zinc-100")}>
              {pool.deployedCrews}/{pool.totalCrews} deployed
            </div>
            <div className="text-[10px] text-zinc-400 tabular-nums">
              {pool.availableCrews} free · {pool.availableShiftHours}h shift cap
            </div>
          </div>

          <div className="border border-white/10 bg-[#07080A]/80 px-2.5 py-2">
            <div className="text-[9px] tracking-widest text-zinc-500">ALLOCATED BUDGET</div>
            <div className={cn("text-sm font-semibold tabular-nums", budget.utilizationPct >= 90 ? "text-red-400" : "text-amber-400")}>
              {inr(budget.committedInr)}
            </div>
            <div className="text-[10px] text-zinc-400 tabular-nums">
              {inr(budget.remainingInr)} left of {inr(budget.totalInr)}
            </div>
          </div>
        </div>

        {/* Budget utilization bar */}
        <div>
          <div className="h-1.5 w-full overflow-hidden bg-white/10">
            <div
              className={cn("h-full transition-all", budget.utilizationPct >= 90 ? "bg-red-500" : "bg-amber-500")}
              style={{ width: `${budget.utilizationPct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] text-zinc-400 tabular-nums">
            <span>
              PLAN: <strong className="text-zinc-100">{plan.fundedIds.length}/{active.length}</strong> fundable
            </span>
            <span>
              {plan.deferredIds.length > 0 ? (
                <span className="text-amber-400">{plan.deferredIds.length} deferred ({inr(Math.max(0, plan.totalBacklogInr - plan.fundedCostInr))})</span>
              ) : (
                <span className="text-emerald-400">All open items covered</span>
              )}
            </span>
          </div>
        </div>

        {/* Budget Cap Presets */}
        <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
          {BUDGET_PRESETS_INR.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setBudgetCapInr(preset.amount)}
              aria-pressed={budgetCapInr === preset.amount}
              className={cn(
                "h-8 border px-1.5 tabular-nums transition-colors",
                budgetCapInr === preset.amount
                  ? "border-amber-500 bg-amber-500/15 text-amber-300"
                  : "border-white/10 bg-[#07080A]/60 text-zinc-400 active:bg-white/5",
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {syncNote && (
          <div role="status" className="border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 font-mono text-[10px] text-amber-200">
            {syncNote}
          </div>
        )}
      </section>

      {/* Stage Filter Strip */}
      <div className="grid grid-cols-5 border-b border-white/10 bg-[#07080A] font-mono text-[10px]">
        {(
          [
            ["all", "ALL"],
            ["open", "RPT"],
            ["verified", "VER"],
            ["dispatched", "DISP"],
            ["stabilized", "STAB"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              "flex h-10 items-center justify-center gap-1 border-r border-white/10 last:border-r-0 tabular-nums",
              filter === key ? "bg-[#111827] text-amber-400" : "text-zinc-500",
            )}
          >
            <span>{label}</span>
            <span className="text-[9px] text-zinc-400">{counts[key]}</span>
          </button>
        ))}
      </div>

      {/* Field Queue List */}
      <div className="divide-y divide-white/10">
        {visible.length === 0 ? (
          <div className="p-6 text-center font-mono text-xs text-zinc-500">No active incidents in this stage.</div>
        ) : (
          visible.map((t) => {
            const check = checkDispatchFeasibility(t, pool, budget);
            const repair = estimateRepair(t);
            const badge = FEASIBILITY_BADGE[check.status];
            const fundedInPlan = fundedSet.has(t.id);
            const currentStageIdx = STAGE_INDEX[t.status];
            const dispatchBlocked = !t.dispatchReady || (!check.withinCrewCapacity && t.status !== "dispatched") || (!check.withinBudget && t.status !== "dispatched");

            return (
              <article key={t.id} className="space-y-2.5 bg-[#07080A] px-3.5 py-3">
                {/* Incident Header */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-zinc-400">
                      <span className="text-zinc-200">{t.id}</span>
                      <span>· {t.locality.toUpperCase()}</span>
                      <SlaChip sla={t.sla} />
                      {!fundedInPlan && (
                        <span className="border border-red-500/40 bg-red-500/10 px-1 text-[9px] text-red-300">DEFERRED</span>
                      )}
                    </div>
                    <h3 className="mt-0.5 text-sm leading-snug font-medium text-zinc-100">{t.title}</h3>
                    {t.note && <p className="mt-0.5 line-clamp-2 text-xs text-zinc-400">{t.note}</p>}
                  </div>
                  <div className="shrink-0 text-right font-mono">
                    <div
                      className={cn(
                        "text-xl leading-none font-semibold tabular-nums",
                        t.band === "critical" ? "text-red-400" : t.band === "high" ? "text-amber-400" : "text-zinc-300",
                      )}
                    >
                      {t.score}
                    </div>
                    <div className="mt-0.5 text-[9px] text-zinc-500 tabular-nums">conf {Math.round(t.confidence * 100)}%</div>
                  </div>
                </div>

                {/* Feasibility & Cost Telemetry */}
                <div className="grid grid-cols-4 border border-white/10 bg-[#111827]/60 font-mono text-[10px] tabular-nums">
                  <div className="border-r border-white/10 px-2 py-1.5">
                    <div className="text-[8px] tracking-widest text-zinc-500">COST</div>
                    <div className="text-zinc-100">{inr(repair.costInr)}</div>
                  </div>
                  <div className="border-r border-white/10 px-2 py-1.5">
                    <div className="text-[8px] tracking-widest text-zinc-500">ETA</div>
                    <div className="text-zinc-100">{repair.etaMin} min</div>
                  </div>
                  <div className="border-r border-white/10 px-2 py-1.5">
                    <div className="text-[8px] tracking-widest text-zinc-500">REPAIR</div>
                    <div className="text-zinc-100">
                      {repair.effortHours}h · {repair.crewSize}p
                    </div>
                  </div>
                  <div className="flex flex-col justify-center px-1.5 py-1">
                    <span className={cn("truncate border px-1 py-0.5 text-center text-[9px] tracking-wider", badge.cls)}>
                      {badge.label}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-zinc-400">
                  <span className="min-w-0 truncate">{check.tradeoffNote}</span>
                  <span className="shrink-0 text-zinc-500 tabular-nums">
                    {t.sla.applies ? formatSla(t.sla) : `${t.evidenceCount} rpt`}
                  </span>
                </div>

                {/* 4-Stage Status Progression Toggle: Reported -> Verified -> Dispatched -> Stabilized */}
                <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
                  {WORKFLOW_STAGES.map((stage, idx) => {
                    const activeStage = t.status === stage.status;
                    const completed = currentStageIdx > idx || (stage.status === "verified" && t.verified && currentStageIdx >= 1);
                    const isDispatchedStep = stage.status === "dispatched";
                    const disabled =
                      activeStage ||
                      (stage.status === "verified" && t.verified && t.status !== "open") ||
                      (isDispatchedStep && dispatchBlocked);

                    const Icon =
                      stage.status === "open"
                        ? CircleDot
                        : stage.status === "verified"
                          ? CheckCircle2
                          : stage.status === "dispatched"
                            ? Truck
                            : Construction;

                    return (
                      <button
                        key={stage.status}
                        type="button"
                        disabled={disabled}
                        onClick={() => onAct(t.id, { status: stage.status })}
                        title={isDispatchedStep && dispatchBlocked ? check.reasons[0] ?? "Verify before dispatch" : stage.label}
                        className={cn(
                          "flex h-11 flex-col items-center justify-center gap-0.5 border px-1 transition-colors",
                          activeStage
                            ? "border-amber-500 bg-amber-500/15 text-amber-300"
                            : completed
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : "border-white/10 bg-[#111827]/40 text-zinc-300 active:bg-white/10",
                          disabled && !activeStage && !completed && "opacity-35",
                        )}
                      >
                        <Icon className="size-3.5" />
                        <span className="truncate">{stage.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Secondary Actions: Resolve (after stabilized) + Hygiene Flags */}
                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                  {t.status === "stabilized" && (
                    <button
                      type="button"
                      onClick={() => onAct(t.id, { status: "resolved" })}
                      className="flex h-8 flex-1 items-center justify-center gap-1 border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 active:bg-emerald-500/20"
                    >
                      <Wrench className="size-3" /> Close / Resolved
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onAct(t.id, { flag: "duplicate" })}
                    className="flex h-8 flex-1 items-center justify-center gap-1 border border-red-500/30 bg-[#111827]/40 text-red-300 active:bg-red-500/10"
                  >
                    <Copy className="size-3" /> Duplicate
                  </button>
                  <button
                    type="button"
                    onClick={() => onAct(t.id, { flag: "false" })}
                    className="flex h-8 flex-1 items-center justify-center gap-1 border border-red-500/30 bg-[#111827]/40 text-red-300 active:bg-red-500/10"
                  >
                    <ShieldAlert className="size-3" /> Flag False
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </main>
  );
}
