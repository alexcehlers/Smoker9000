import { saveLastEnvironment } from './storage';
import type { EnvironmentConditions } from './types';

interface OpenMeteoResponse {
  elevation?: number;
  current?: {
    temperature_2m?: number;
    relative_humidity_2m?: number;
    wind_speed_10m?: number;
  };
}

function getCurrentPosition(): Promise<GeolocationPosition> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.reject(new Error('Geolocation is not supported in this browser.'));
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, (err) => {
      switch (err.code) {
        case err.PERMISSION_DENIED:
          reject(new Error('Location permission denied. Enable Location access or enter values manually.'));
          break;
        case err.POSITION_UNAVAILABLE:
          reject(new Error('GPS position unavailable. Enter environmental telemetry manually.'));
          break;
        case err.TIMEOUT:
          reject(new Error('Location request timed out. Try again or enter values manually.'));
          break;
        default:
          reject(new Error('Unable to acquire GPS coordinates.'));
      }
    }, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 180000,
    });
  });
}

export async function syncLiveEnvironment(): Promise<EnvironmentConditions> {
  const pos = await getCurrentPosition();
  const lat = pos.coords.latitude;
  const lon = pos.coords.longitude;

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
    `&current=temperature_2m,relative_humidity_2m,wind_speed_10m&temperature_unit=fahrenheit&wind_speed_unit=mph`;

  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Weather telemetry request failed (${response.status}).`);
  }

  const data = (await response.json()) as OpenMeteoResponse;
  const elevationMeters =
    typeof data.elevation === 'number'
      ? data.elevation
      : typeof pos.coords.altitude === 'number'
        ? pos.coords.altitude
        : 0;

  const altitudeFt = Math.max(0, Math.round(elevationMeters * 3.28084));
  const humidityPct = Math.round(data.current?.relative_humidity_2m ?? 45);
  const windMph = Math.round((data.current?.wind_speed_10m ?? 5) * 10) / 10;
  const ambientTempF = Math.round(data.current?.temperature_2m ?? 70);

  const synced: EnvironmentConditions = {
    altitudeFt,
    humidityPct: Math.min(100, Math.max(1, humidityPct)),
    windMph: Math.max(0, windMph),
    ambientTempF,
    syncedAt: Date.now(),
    locationLabel: `${lat.toFixed(2)}, ${lon.toFixed(2)}`,
  };
  saveLastEnvironment(synced);
  return synced;
}

export function formatRelativeSyncTime(syncedAt?: number, nowMs: number = Date.now()): string | null {
  if (typeof syncedAt !== 'number' || !Number.isFinite(syncedAt) || syncedAt <= 0) {
    return null;
  }
  const diffSec = Math.max(0, Math.floor((nowMs - syncedAt) / 1000));
  if (diffSec < 60) return 'Synced just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Synced ${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 48) return `Synced ${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `Synced ${diffDays}d ago`;
}
