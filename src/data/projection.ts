// Longitude/latitude → board coordinates. Latitude is stretched so the map is
// not squashed at Ukraine's latitude (cos 48.5° ≈ 0.66).
export const LON0 = 22.0;
export const LAT0 = 53.2;
export const SCALE = 100;
export const LAT_SCALE = 1.5;

export function project(lon: number, lat: number): { x: number; y: number } {
  return {
    x: Math.round((lon - LON0) * SCALE),
    y: Math.round((LAT0 - lat) * SCALE * LAT_SCALE),
  };
}

export const MAP_WIDTH = Math.round((41.2 - LON0) * SCALE);
export const MAP_HEIGHT = Math.round((LAT0 - 44.3) * SCALE * LAT_SCALE);
