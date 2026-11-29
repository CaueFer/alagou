import { useCallback, useEffect, useState } from "react";
import { recentAlertsClient } from "@/api";
import { useActiveSimulationLevel } from "@/lib/simulation";
import type { RecentAlert } from "@/types/recentAlert";

const POLL_INTERVAL_MS = 30_000;

export type RecentAlertsStatus = "loading" | "ready" | "error";

export function useRecentAlerts() {
  const [alerts, setAlerts] = useState<RecentAlert[]>([]);
  const [status, setStatus] = useState<RecentAlertsStatus>("loading");
  const simulationLevel = useActiveSimulationLevel();

  const fetchAlerts = useCallback(async () => {
    try {
      const data = await recentAlertsClient.listRecent();
      setAlerts(data);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  // simulationLevel: busca de novo quando a simulação de admin muda.
  useEffect(() => {
    fetchAlerts();
    const interval = setInterval(fetchAlerts, POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchAlerts, simulationLevel]);

  return {
    alerts,
    status,
    refetch: fetchAlerts,
  } as const;
}
