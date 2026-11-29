import { FlaskConical } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { getSimulationStage, useActiveSimulationLevel } from "@/lib/simulation";

/** Faixa no topo enquanto o admin estiver com a simulação ligada, para não confundir com dados reais. */
export function SimulationBanner() {
  const navigate = useNavigate();
  const level = useActiveSimulationLevel();
  if (level === 0) {
    return null;
  }

  const stage = getSimulationStage(level);
  return (
    <button
      type="button"
      onClick={() => navigate("/admin?aba=simulacao")}
      className="flex w-full shrink-0 items-center justify-center gap-2 bg-severity-severe px-4 pb-1.5 text-xs font-semibold text-on-severity-severe"
      style={{ paddingTop: "calc(env(safe-area-inset-top, 0px) + 0.375rem)" }}
    >
      <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">
        Simulação ativa · {stage.label} ({level})
      </span>
      <span className="shrink-0 underline underline-offset-2">Ajustar</span>
    </button>
  );
}
