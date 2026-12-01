import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { civilDefenseClient } from "@/api";
import { CivilDefenseList } from "@/components/civil-defense/CivilDefenseList";
import { RiskLevelFilter } from "@/components/civil-defense/RiskLevelFilter";
import { ScreenHeader } from "@/components/layout/ScreenHeader";
import { Button } from "@/components/ui/button";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { RISK_LEVEL_ORDER } from "@/lib/riskLevel";
import { useActiveSimulationLevel } from "@/lib/simulation";
import { cn } from "@/lib/utils";
import type { CivilDefenseNotice, RiskLevel } from "@/types/civilDefense";

type CivilDefenseStatus = "loading" | "ready" | "error";

export function CivilDefenseScreen() {
  const [notices, setNotices] = useState<CivilDefenseNotice[]>([]);
  const [status, setStatus] = useState<CivilDefenseStatus>("loading");
  const [selectedLevels, setSelectedLevels] = useState<Set<RiskLevel>>(() => new Set(RISK_LEVEL_ORDER));
  const simulationLevel = useActiveSimulationLevel();

  const fetchNotices = useCallback(async () => {
    try {
      setStatus("loading");
      const data = await civilDefenseClient.listNotices();
      setNotices(data);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  // simulationLevel: busca de novo quando a simulação de admin muda.
  useEffect(() => {
    fetchNotices();
  }, [fetchNotices, simulationLevel]);

  const counts = useMemo(() => {
    const result: Record<RiskLevel, number> = { EMERGENCY: 0, ALERT: 0, ATTENTION: 0, NONE: 0 };
    for (const notice of notices) {
      result[notice.riskLevel] += 1;
    }
    return result;
  }, [notices]);

  const visibleNotices = useMemo(
    () => notices.filter((notice) => selectedLevels.has(notice.riskLevel)),
    [notices, selectedLevels],
  );

  function handleToggleLevel(level: RiskLevel) {
    setSelectedLevels((prev) => {
      const next = new Set(prev);
      if (next.has(level)) {
        next.delete(level);
      } else {
        next.add(level);
      }
      return next;
    });
  }

  const { containerRef, pullDistance, refreshing, isDragging, threshold, handlers } = usePullToRefresh<HTMLDivElement>({
    onRefresh: fetchNotices,
  });

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-y-auto"
      style={{ paddingBottom: "var(--bottom-nav-clearance)" }}
      onTouchStart={handlers.onTouchStart}
      onTouchMove={handlers.onTouchMove}
      onTouchEnd={handlers.onTouchEnd}
    >
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{ height: pullDistance, transition: isDragging ? "none" : "height 200ms ease" }}
      >
        <RefreshCw
          className={cn("h-5 w-5 text-muted-foreground", refreshing && "animate-spin")}
          style={{
            opacity: Math.min(pullDistance / threshold, 1),
            transform: refreshing ? undefined : `rotate(${(pullDistance / threshold) * 360}deg)`,
          }}
        />
      </div>

      <ScreenHeader title="Defesa Civil" description="Avisos oficiais e níveis de risco para Joinville." />

      <div className="sticky top-0 z-10 bg-background">
        <RiskLevelFilter selected={selectedLevels} counts={counts} onToggle={handleToggleLevel} />
      </div>

      <div>
        {status === "error" && (
          <div className="flex flex-col items-center gap-3 px-4 py-8 text-center">
            <p className="text-base text-muted-foreground">Não foi possível carregar os avisos</p>
            <Button variant="secondary" className="rounded-full" onClick={fetchNotices}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Tentar novamente
            </Button>
          </div>
        )}

        {(status !== "error" || notices.length > 0) && (
          <CivilDefenseList
            notices={visibleNotices}
            loading={status === "loading"}
            filtered={notices.length > 0 && selectedLevels.size < RISK_LEVEL_ORDER.length}
          />
        )}
      </div>
    </div>
  );
}
