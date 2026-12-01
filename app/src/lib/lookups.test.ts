import { describe, expect, it } from "vitest";
import { ALERT_TYPE_ORDER, getAlertTypeInfo } from "@/lib/alertType";
import { getRiskLevelInfo, RISK_LEVEL_ORDER } from "@/lib/riskLevel";
import { getSchedulerStatusInfo } from "@/lib/schedulerStatus";
import { getSeverityInfo, SEVERITY_ORDER } from "@/lib/severity";
import { getRainStatusInfo, getRiverStatusInfo, getZoneStatusInfo } from "@/lib/zoneStatus";
import { cn } from "@/lib/utils";

describe("static lookups", () => {
  it("describes every alert type", () => {
    expect(ALERT_TYPE_ORDER.map((type) => getAlertTypeInfo(type).label)).toEqual([
      "Cidadãos",
      "Climático",
      "Defesa Civil",
    ]);
  });

  it("describes every risk level", () => {
    expect(RISK_LEVEL_ORDER.map((level) => getRiskLevelInfo(level).label)).toEqual(["Emergência", "Alerta", "Atenção", "Informativo"]);
  });

  it("describes every scheduler status", () => {
    expect(getSchedulerStatusInfo("OK").label).toBe("OK");
    expect(getSchedulerStatusInfo("FAILING").label).toBe("Falhando");
    expect(getSchedulerStatusInfo("NEVER_RAN").label).toBe("Nunca rodou");
    expect(getSchedulerStatusInfo("LATE").label).toBe("Atrasado");
  });

  it("orders severities by growing radius", () => {
    const radii = SEVERITY_ORDER.map((severity) => getSeverityInfo(severity).areaRadiusMeters);
    expect(radii).toEqual([...radii].sort((a, b) => a - b));
    expect(getSeverityInfo("CRITICAL").label).toBe("Crítico");
  });

  it("describes zone, river and rain statuses", () => {
    expect(getZoneStatusInfo("UNKNOWN").label).toBe("Sem dado");
    expect(getRiverStatusInfo("ALERT").label).toBe("Alerta");
    expect(getRainStatusInfo("CRITICAL")).toBe(getZoneStatusInfo("CRITICAL"));
  });

  it("merges tailwind classes", () => {
    const hidden = localStorage.length > 99;
    expect(cn("p-2", hidden && "hidden", "p-4")).toBe("p-4");
  });
});
