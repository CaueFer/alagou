import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { FlaskConical, Map as MapIcon, Power } from "lucide-react";
import { httpWeatherClient } from "@/api/httpWeatherClient";
import { httpZoneClient } from "@/api/httpZoneClient";
import { getWeatherIcon, getWeatherIconColor } from "@/components/map/icons";
import { Button } from "@/components/ui/button";
import { JOINVILLE_CENTER } from "@/lib/constants";
import {
  getSimulationStage,
  setSimulationLevel,
  SIMULATION_MAX_LEVEL,
  SIMULATION_STAGES,
  simulateCivilDefenseNotices,
  simulateUserAlerts,
  simulateWeather,
  simulateZones,
  useSimulationLevel,
} from "@/lib/simulation";
import { cn } from "@/lib/utils";
import { getZoneStatusInfo } from "@/lib/zoneStatus";
import type { Weather } from "@/types/weather";
import type { Zone } from "@/types/zone";

const STAGE_SHORT_LABEL: Record<string, string> = {
  off: "Off",
  cloudy: "Nublado",
  rain: "Chuva",
  heavy: "Forte",
  storm: "Temporal",
  flood: "Enchente",
};

function formatMm(value: number | null | undefined): string {
  return value === null || value === undefined ? "--" : `${value.toFixed(1)} mm`;
}

export function SimulationPanel() {
  const navigate = useNavigate();
  const level = useSimulationLevel();
  const stage = getSimulationStage(level);
  const active = level > 0;

  const [realZones, setRealZones] = useState<Zone[]>([]);
  const [realWeather, setRealWeather] = useState<Weather | null>(null);

  // Dados reais, sem passar pela simulação: a prévia aplica o nível do slider em cima deles.
  useEffect(() => {
    let cancelled = false;
    httpZoneClient
      .list()
      .then((zones) => !cancelled && setRealZones(zones))
      .catch(() => undefined);
    httpWeatherClient
      .getCurrent(JOINVILLE_CENTER)
      .then((weather) => !cancelled && setRealWeather(weather))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const preview = useMemo(() => {
    const zones = simulateZones(realZones, level);
    return {
      zones,
      weather: simulateWeather(realWeather, level),
      reports: simulateUserAlerts(realZones, level).length,
      notices: simulateCivilDefenseNotices(level).length,
      zonesInAlert: zones.filter((zone) => zone.overallStatus === "ALERT" || zone.overallStatus === "CRITICAL").length,
    };
  }, [realZones, realWeather, level]);

  const WeatherIcon = getWeatherIcon(preview.weather?.weatherCode ?? null, preview.weather?.isDay ?? true);
  const weatherColor = getWeatherIconColor(preview.weather?.weatherCode ?? null, preview.weather?.isDay ?? true);

  return (
    <div className="@container flex flex-col gap-4">
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-[linear-gradient(135deg,#0b1c30_0%,#111e38_60%,#162744_100%)] p-5 text-white shadow-md">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.08em] text-on-primary-container">Simulação</span>
            <h2 className="text-2xl font-semibold leading-tight">Simular ocasiões no app</h2>
            <p className="max-w-md text-sm text-white/80">
              Arraste para a direita para piorar o clima e ver o mapa, os alertas e a Defesa Civil reagindo. Vale só
              neste navegador: nenhum usuário real vê a simulação.
            </p>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full px-3 py-1 text-xs font-semibold",
              active ? "bg-severity-severe text-on-severity-severe" : "bg-white/10 text-white/80",
            )}
          >
            {active ? "Ativa" : "Desativada"}
          </span>
        </div>
      </section>

      <section className="flex flex-col gap-5 rounded-2xl border border-border bg-surface-container-lowest p-4 shadow-[0_1px_3px_0_rgba(11,28,48,0.08)] @md:p-5">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-muted">
            {active ? (
              <WeatherIcon className={cn("h-7 w-7", weatherColor)} />
            ) : (
              <FlaskConical className="h-6 w-6 text-muted-foreground" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="truncate text-lg font-semibold text-foreground">{stage.label}</h3>
              <span className="text-sm font-semibold tabular-nums text-muted-foreground">
                {level}/{SIMULATION_MAX_LEVEL}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">{stage.description}</p>
          </div>
        </div>

        <div className="flex flex-col gap-2 px-1">
          <label htmlFor="simulation-level" className="sr-only">
            Intensidade da simulação
          </label>
          <input
            id="simulation-level"
            type="range"
            min={0}
            max={SIMULATION_MAX_LEVEL}
            step={1}
            value={level}
            onChange={(event) => setSimulationLevel(Number(event.target.value))}
            aria-valuetext={`${stage.label}, nível ${level}`}
            className="simulation-range w-full"
          />
          <div className="grid grid-cols-6 gap-1">
            {SIMULATION_STAGES.map((candidate) => (
              <button
                key={candidate.key}
                type="button"
                onClick={() => setSimulationLevel(candidate.key === "off" ? 0 : candidate.minLevel + 10)}
                className={cn(
                  "truncate rounded-md px-0.5 py-1 text-center text-[10px] font-semibold leading-tight transition-colors @md:text-xs",
                  candidate.key === stage.key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {STAGE_SHORT_LABEL[candidate.key]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2 @sm:flex-row">
          <Button className="flex-1 gap-2" disabled={!active} onClick={() => navigate("/")}>
            <MapIcon className="h-4 w-4" />
            Ver no mapa
          </Button>
          <Button variant="outline" className="flex-1 gap-2" disabled={!active} onClick={() => setSimulationLevel(0)}>
            <Power className="h-4 w-4" />
            Desativar simulação
          </Button>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 @2xl:grid-cols-4">
        <PreviewStat label="Clima">
          {preview.weather ? (
            <>
              {Math.round(preview.weather.temperature)}° <span className="text-sm font-medium">{preview.weather.condition}</span>
            </>
          ) : (
            "--"
          )}
        </PreviewStat>
        <PreviewStat label="Zonas em alerta">
          {preview.zonesInAlert}
          <span className="text-sm font-medium text-muted-foreground">/{preview.zones.length}</span>
        </PreviewStat>
        <PreviewStat label="Relatos simulados">{preview.reports}</PreviewStat>
        <PreviewStat label="Avisos Defesa Civil">{preview.notices}</PreviewStat>
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-sm font-semibold text-foreground">Zonas na simulação</h3>
        {preview.zones.length === 0 ? (
          <p className="rounded-2xl border border-border bg-surface-container-lowest p-4 text-sm text-muted-foreground">
            Carregando zonas...
          </p>
        ) : (
          <div className="grid gap-2 @xl:grid-cols-2">
            {preview.zones.map((zone) => {
              const info = getZoneStatusInfo(zone.overallStatus);
              return (
                <div
                  key={zone.zoneId}
                  className="flex items-center gap-3 rounded-xl border border-border bg-surface-container-lowest px-3 py-2.5"
                >
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: info.color }} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{zone.zoneName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      Chuva 1h {formatMm(zone.rain?.lastHour?.averageMm)}
                      {zone.river?.dischargeCubicMetersPerSecond != null
                        ? ` · Rio ${zone.river.dischargeCubicMetersPerSecond.toFixed(0)} m³/s`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold",
                      info.containerBgClass,
                      info.containerTextClass,
                    )}
                  >
                    {info.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Com a simulação ativa, relatos, confirmações e "pista limpa" feitos por você também ficam só neste navegador e
          não chegam à API.
        </p>
      </section>
    </div>
  );
}

function PreviewStat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border border-border bg-surface-container-lowest p-3 shadow-[0_1px_3px_0_rgba(11,28,48,0.08)]">
      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">{label}</span>
      <span className="truncate text-xl font-semibold tabular-nums text-foreground">{children}</span>
    </div>
  );
}
