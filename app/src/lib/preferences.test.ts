import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { getLastSelectedCameraId, pickDefaultCamera, setLastSelectedCameraId } from "@/lib/cameraPreference";
import { groupCamerasByRegion, parseCameraName } from "@/lib/cameraName";
import { getDeviceId, getDeviceUsername } from "@/lib/deviceIdentity";
import { getZonesVisible, setZonesVisible } from "@/lib/zonePreference";
import {
  getCivilDefenseAlertsEnabled,
  getClimaticAlertsEnabled,
  getDistanceUnit,
  getMapType,
  getNearbyAlertsEnabled,
  getNotificationRadiusKm,
  setCivilDefenseAlertsEnabled,
  setClimaticAlertsEnabled,
  setDistanceUnit,
  setMapType,
  setNearbyAlertsEnabled,
  setNotificationRadiusKm,
  useDistanceUnit,
  useMapType,
} from "@/lib/settingsPreference";
import type { Camera } from "@/types/camera";

const camera = (id: string, name: string) => ({ id, name }) as Camera;

describe("camera naming and preference", () => {
  it("splits region and place", () => {
    expect(parseCameraName("Centro: Terminal")).toEqual({ region: "Centro", place: "Terminal" });
    expect(parseCameraName("Sem região")).toEqual({ region: "Outros pontos", place: "Sem região" });
  });

  it("groups cameras by region preserving order", () => {
    const groups = groupCamerasByRegion([camera("a", "Sul: A"), camera("b", "Norte: B"), camera("c", "Sul: C")]);
    expect(groups.map((group) => [group.region, group.cameras.length])).toEqual([
      ["Sul", 2],
      ["Norte", 1],
    ]);
  });

  it("picks the last selected, then the default, then the first camera", () => {
    const cameras = [camera("x", "X"), camera("centro-terminal-central", "Centro")];
    expect(pickDefaultCamera([])).toBeNull();
    expect(pickDefaultCamera(cameras)?.id).toBe("centro-terminal-central");
    setLastSelectedCameraId("x");
    expect(getLastSelectedCameraId()).toBe("x");
    expect(pickDefaultCamera(cameras)?.id).toBe("x");
    setLastSelectedCameraId("gone");
    expect(pickDefaultCamera([camera("y", "Y")])?.id).toBe("y");
  });
});

describe("device identity", () => {
  it("generates and then reuses a username and id", () => {
    const username = getDeviceUsername();
    expect(username).toMatch(/^Anônimo-/);
    expect(getDeviceUsername()).toBe(username);
    const id = getDeviceId();
    expect(getDeviceId()).toBe(id);
  });
});

describe("settings preferences", () => {
  it("defaults notification toggles to enabled and persists changes", () => {
    expect(getNearbyAlertsEnabled()).toBe(true);
    expect(getClimaticAlertsEnabled()).toBe(true);
    expect(getCivilDefenseAlertsEnabled()).toBe(true);
    setNearbyAlertsEnabled(false);
    setClimaticAlertsEnabled(false);
    setCivilDefenseAlertsEnabled(false);
    expect(getNearbyAlertsEnabled()).toBe(false);
    expect(getClimaticAlertsEnabled()).toBe(false);
    expect(getCivilDefenseAlertsEnabled()).toBe(false);
  });

  it("validates the notification radius", () => {
    expect(getNotificationRadiusKm()).toBe(5);
    setNotificationRadiusKm(10);
    expect(getNotificationRadiusKm()).toBe(10);
    localStorage.setItem("alagou.settings.notifications.radiusKm", "7");
    expect(getNotificationRadiusKm()).toBe(5);
  });

  it("keeps zone visibility", () => {
    expect(getZonesVisible()).toBe(false);
    setZonesVisible(true);
    expect(getZonesVisible()).toBe(true);
  });

  it("notifies subscribers when the map type or distance unit changes", () => {
    const mapType = renderHook(() => useMapType());
    const unit = renderHook(() => useDistanceUnit());
    expect(mapType.result.current).toBe("standard");
    expect(unit.result.current).toBe("km");

    act(() => {
      setMapType("satellite");
      setDistanceUnit("m");
    });

    expect(getMapType()).toBe("satellite");
    expect(getDistanceUnit()).toBe("m");
    expect(mapType.result.current).toBe("satellite");
    expect(unit.result.current).toBe("m");

    const removeSpy = vi.spyOn(window, "removeEventListener");
    mapType.unmount();
    unit.unmount();
    expect(removeSpy).toHaveBeenCalledWith("storage", expect.any(Function));
    removeSpy.mockRestore();
  });
});
