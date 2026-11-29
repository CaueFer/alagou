import { Outlet } from "react-router-dom";
import { SimulationBanner } from "@/components/layout/SimulationBanner";
import { BottomNav } from "@/components/navigation/BottomNav";
import { usePresenceHeartbeat } from "@/hooks/usePresenceHeartbeat";

export function AppLayout() {
  usePresenceHeartbeat();
  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <SimulationBanner />
      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        <Outlet />
        <BottomNav />
      </div>
    </div>
  );
}
