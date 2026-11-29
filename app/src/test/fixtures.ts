import type { AdminAlert, AlertTimelinePoint, SchedulerStatus } from "@/types/admin";
import type { Alert } from "@/types/alert";

export function timelinePoint(date: string, moderate = 0, severe = 0, critical = 0): AlertTimelinePoint {
  return {
    date,
    total: moderate + severe + critical,
    bySeverity: { MODERATE: moderate, SEVERE: severe, CRITICAL: critical },
    byType: { USER: moderate + severe, CLIMATIC: critical, CIVIL_DEFENSE: 0 },
  };
}

export function adminAlert(overrides: Partial<AdminAlert> = {}): AdminAlert {
  return {
    id: "1",
    type: "USER",
    username: "Maria",
    severity: "SEVERE",
    active: true,
    location: { lat: -26.3, lng: -48.8 },
    photoUrls: [],
    confirmationCount: 2,
    clearReportCount: 1,
    expirationDate: new Date(Date.now() + 3_600_000).toISOString(),
    creationDate: new Date(Date.now() - 600_000).toISOString(),
    ...overrides,
  };
}

export function scheduler(overrides: Partial<SchedulerStatus> = {}): SchedulerStatus {
  return {
    id: "job",
    name: "Expiração de alertas",
    description: "Desativa alertas expirados",
    interval: "A cada 5 minutos",
    lastRunAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorMessage: null,
    lastDurationMs: 0,
    runCount: 0,
    failureCount: 0,
    nextExpectedRunAt: null,
    status: "NEVER_RAN",
    ...overrides,
  };
}

export function userAlert(overrides: Partial<Alert> = {}): Alert {
  return {
    id: "7",
    location: { lat: -26.3, lng: -48.85 },
    severity: "SEVERE",
    username: "Maria",
    confirmationCount: 2,
    clearReportCount: 0,
    createdAt: new Date(Date.now() - 600_000).toISOString(),
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    photoUrls: [],
    ...overrides,
  };
}
