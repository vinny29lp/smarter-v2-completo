import { MAPA_PROJ } from "./ufMapa";

/** Coordenada geográfica → ponto no SVG do mapa do Brasil. Null se faltar coordenada ou cair fora do mapa. */
export function projetar(lat: number | null | undefined, lon: number | null | undefined): { x: number; y: number } | null {
  if (lat === null || lat === undefined || lon === null || lon === undefined) return null;
  const x = (lon - MAPA_PROJ.minLon) * MAPA_PROJ.escala;
  const y = (MAPA_PROJ.maxLat - lat) * MAPA_PROJ.escala;
  if (x < -5 || y < -5 || x > 605 || y > 605) return null;
  return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
}
