export interface DispatchConfig {
  wave1Km: number;
  wave2Km: number;
  wave3Km: number;
  waveIntervalMs: number;
}

/**
 * Retorna os parâmetros configuráveis das ondas de despacho por proximidade.
 */
export function getDispatchConfig(): DispatchConfig {
  return {
    wave1Km: Number(process.env.DISPATCH_WAVE1_KM) || 6,
    wave2Km: Number(process.env.DISPATCH_WAVE2_KM) || 10,
    wave3Km: Number(process.env.DISPATCH_WAVE3_KM) || 15,
    waveIntervalMs: Number(process.env.DISPATCH_WAVE_INTERVAL_MS) || 180_000,
  };
}

/**
 * Calcula a distância em quilômetros entre dois pontos geográficos usando Haversine,
 * arredondada para 2 casas decimais.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(earthRadiusKm * c * 100) / 100;
}
