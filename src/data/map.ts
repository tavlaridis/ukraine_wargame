import type { GameMap, MapEdge, MapNode, NodeTag, Side } from '../engine/types';

// Milestone 1 test map: ~45 nodes on a simple longitude/latitude projection.
// Milestone 2 replaces this with the full hand-placed map and an editor.

const LON0 = 25.6;
const LAT0 = 52.7;
const SCALE = 90;
const LAT_SCALE = 1.5; // stretch latitude so the map is not squashed

export function project(lon: number, lat: number): { x: number; y: number } {
  return {
    x: Math.round((lon - LON0) * SCALE),
    y: Math.round((LAT0 - lat) * SCALE * LAT_SCALE),
  };
}

export const MAP_WIDTH = Math.round((40.4 - LON0) * SCALE);
export const MAP_HEIGHT = Math.round((LAT0 - 44.9) * SCALE * LAT_SCALE);

type Row = [id: string, name: string, lon: number, lat: number, tags: NodeTag[], owner?: Side];

const rows: Row[] = [
  // Russian and Belarusian staging areas
  ['mazyr', 'Mazyr (Belarus)', 29.25, 52.05, ['supply_ru', 'foreign'], 'RU'],
  ['homel', 'Homel (Belarus)', 31.0, 52.4, ['supply_ru', 'foreign'], 'RU'],
  ['bryansk', 'Bryansk', 33.6, 52.2, ['supply_ru', 'foreign'], 'RU'],
  ['belgorod', 'Belgorod', 36.6, 50.6, ['supply_ru', 'foreign'], 'RU'],
  ['valuyki', 'Valuyki', 38.1, 50.2, ['supply_ru', 'foreign'], 'RU'],
  ['rostov', 'Rostov', 39.7, 47.3, ['supply_ru', 'foreign'], 'RU'],
  ['dzhankoi', 'Dzhankoi (Crimea)', 34.4, 45.7, ['supply_ru', 'foreign'], 'RU'],
  // Ukrainian western rear
  ['rivne', 'Rivne', 26.25, 50.62, ['supply_ua', 'city']],
  ['khmelnytskyi', 'Khmelnytskyi', 27.0, 49.42, ['supply_ua', 'city']],
  // Kyiv and the north
  ['chernobyl', 'Chernobyl', 30.3, 51.38, []],
  ['ivankiv', 'Ivankiv', 29.8, 51.0, []],
  ['hostomel', 'Hostomel', 29.85, 50.55, ['airfield']],
  ['kyiv', 'Kyiv', 30.52, 50.45, ['major_city', 'kyiv']],
  ['brovary', 'Brovary', 31.1, 50.6, []],
  ['zhytomyr', 'Zhytomyr', 28.66, 50.25, ['city']],
  ['chernihiv', 'Chernihiv', 31.29, 51.49, ['city']],
  ['nizhyn', 'Nizhyn', 31.88, 51.05, []],
  ['konotop', 'Konotop', 33.2, 51.24, []],
  ['sumy', 'Sumy', 34.8, 50.9, ['city']],
  ['okhtyrka', 'Okhtyrka', 34.9, 50.3, []],
  ['poltava', 'Poltava', 34.55, 49.59, ['city']],
  ['cherkasy', 'Cherkasy', 32.06, 49.44, ['city']],
  ['vinnytsia', 'Vinnytsia', 28.47, 49.23, ['city']],
  ['uman', 'Uman', 30.22, 48.75, []],
  // East
  ['kharkiv', 'Kharkiv', 36.23, 49.99, ['major_city']],
  ['kupiansk', 'Kupiansk', 37.6, 49.7, []],
  ['izium', 'Izium', 37.15, 49.3, []],
  ['starobilsk', 'Starobilsk', 38.9, 49.28, ['donbas']],
  ['sievierodonetsk', 'Sievierodonetsk', 38.5, 49.0, ['city', 'donbas']],
  ['luhansk', 'Luhansk', 39.3, 48.57, ['city'], 'RU'],
  ['sloviansk', 'Sloviansk', 37.55, 48.95, ['city', 'donbas']],
  ['kramatorsk', 'Kramatorsk', 37.3, 48.6, ['city', 'donbas']],
  ['bakhmut', 'Bakhmut', 38.05, 48.55, ['donbas']],
  ['donetsk', 'Donetsk', 37.8, 48.0, ['city'], 'RU'],
  ['volnovakha', 'Volnovakha', 37.5, 47.6, []],
  ['mariupol', 'Mariupol', 37.55, 47.1, ['city', 'port', 'donbas']],
  ['dnipro', 'Dnipro', 35.05, 48.46, ['major_city']],
  ['zaporizhzhia', 'Zaporizhzhia', 35.14, 47.84, ['city']],
  // South
  ['berdiansk', 'Berdiansk', 36.8, 46.76, ['port']],
  ['melitopol', 'Melitopol', 35.37, 46.85, ['city']],
  ['nova_kakhovka', 'Nova Kakhovka', 33.35, 46.75, []],
  ['kherson', 'Kherson', 32.6, 46.64, ['city', 'port']],
  ['mykolaiv', 'Mykolaiv', 32.0, 46.97, ['city', 'port']],
  ['kryvyi_rih', 'Kryvyi Rih', 33.39, 47.91, ['city']],
  ['kropyvnytskyi', 'Kropyvnytskyi', 32.26, 48.51, ['city']],
  ['voznesensk', 'Voznesensk', 31.33, 47.56, []],
  ['odesa', 'Odesa', 30.73, 46.48, ['major_city', 'port']],
  ['izmail', 'Izmail', 28.83, 45.35, ['port']],
];

const nodes: MapNode[] = rows.map(([id, name, lon, lat, tags, owner]) => ({
  id,
  name,
  ...project(lon, lat),
  tags,
  owner: owner ?? 'UA',
}));

const e = (a: string, b: string, type: MapEdge['type']): MapEdge => ({ a, b, type });

const edges: MapEdge[] = [
  // Belarus axis to Kyiv west bank
  e('mazyr', 'chernobyl', 'road'),
  e('homel', 'chernobyl', 'minor'),
  e('chernobyl', 'ivankiv', 'road'),
  e('ivankiv', 'hostomel', 'road'),
  e('ivankiv', 'zhytomyr', 'minor'),
  e('hostomel', 'kyiv', 'crossing'), // Irpin river
  e('hostomel', 'zhytomyr', 'highway'),
  e('kyiv', 'zhytomyr', 'highway'),
  // Chernihiv / Sumy axis to Kyiv east bank
  e('homel', 'chernihiv', 'highway'),
  e('chernihiv', 'brovary', 'highway'),
  e('chernihiv', 'nizhyn', 'road'),
  e('nizhyn', 'brovary', 'highway'),
  e('brovary', 'kyiv', 'road'),
  e('bryansk', 'konotop', 'road'),
  e('bryansk', 'chernihiv', 'minor'),
  e('nizhyn', 'konotop', 'highway'),
  e('konotop', 'sumy', 'road'),
  e('konotop', 'poltava', 'minor'),
  e('belgorod', 'sumy', 'road'),
  e('sumy', 'okhtyrka', 'road'),
  e('okhtyrka', 'poltava', 'road'),
  e('belgorod', 'okhtyrka', 'minor'),
  // Kharkiv / Izium
  e('belgorod', 'kharkiv', 'highway'),
  e('kharkiv', 'poltava', 'highway'),
  e('kharkiv', 'izium', 'highway'),
  e('kharkiv', 'kupiansk', 'road'),
  e('valuyki', 'kupiansk', 'road'),
  e('kupiansk', 'izium', 'road'),
  e('kupiansk', 'starobilsk', 'minor'),
  e('valuyki', 'starobilsk', 'road'),
  // Donbas
  e('starobilsk', 'luhansk', 'road'),
  e('starobilsk', 'sievierodonetsk', 'road'),
  e('luhansk', 'sievierodonetsk', 'crossing'), // Siverskyi Donets
  e('sievierodonetsk', 'bakhmut', 'road'),
  e('sievierodonetsk', 'sloviansk', 'crossing'),
  e('izium', 'sloviansk', 'highway'),
  e('sloviansk', 'kramatorsk', 'highway'),
  e('kramatorsk', 'bakhmut', 'road'),
  e('bakhmut', 'donetsk', 'highway'),
  e('luhansk', 'bakhmut', 'road'),
  e('rostov', 'luhansk', 'highway'),
  e('rostov', 'donetsk', 'highway'),
  e('rostov', 'mariupol', 'road'),
  e('donetsk', 'volnovakha', 'highway'),
  e('donetsk', 'mariupol', 'minor'),
  e('volnovakha', 'mariupol', 'highway'),
  e('donetsk', 'dnipro', 'road'),
  e('kramatorsk', 'dnipro', 'road'),
  e('volnovakha', 'zaporizhzhia', 'minor'),
  // Centre
  e('poltava', 'dnipro', 'highway'),
  e('poltava', 'cherkasy', 'crossing'), // Dnipro at Kremenchuk/Cherkasy
  e('kyiv', 'cherkasy', 'road'),
  e('kyiv', 'uman', 'highway'),
  e('cherkasy', 'kropyvnytskyi', 'road'),
  e('kropyvnytskyi', 'uman', 'road'),
  e('kropyvnytskyi', 'kryvyi_rih', 'road'),
  e('kryvyi_rih', 'dnipro', 'highway'),
  e('dnipro', 'zaporizhzhia', 'highway'),
  e('uman', 'vinnytsia', 'road'),
  e('vinnytsia', 'zhytomyr', 'highway'),
  e('vinnytsia', 'khmelnytskyi', 'highway'),
  e('zhytomyr', 'rivne', 'highway'),
  e('rivne', 'khmelnytskyi', 'road'),
  // South
  e('dzhankoi', 'melitopol', 'highway'), // Chonhar
  e('dzhankoi', 'kherson', 'crossing'), // Dnipro (Antonivka bridge)
  e('dzhankoi', 'nova_kakhovka', 'road'),
  e('nova_kakhovka', 'kherson', 'road'),
  e('nova_kakhovka', 'melitopol', 'road'),
  e('nova_kakhovka', 'kryvyi_rih', 'crossing'), // Kakhovka dam
  e('melitopol', 'zaporizhzhia', 'highway'),
  e('melitopol', 'berdiansk', 'road'),
  e('berdiansk', 'mariupol', 'road'),
  e('kherson', 'mykolaiv', 'highway'),
  e('mykolaiv', 'kryvyi_rih', 'road'),
  e('mykolaiv', 'voznesensk', 'road'),
  e('mykolaiv', 'odesa', 'highway'),
  e('voznesensk', 'uman', 'road'),
  e('voznesensk', 'kropyvnytskyi', 'minor'),
  e('odesa', 'uman', 'highway'),
  e('odesa', 'izmail', 'road'),
];

export const TEST_MAP: GameMap = { nodes, edges };

/** Rough outline of Ukraine for the map background, in lon/lat. */
export const UKRAINE_OUTLINE: [number, number][] = [
  [23.6, 51.6], [25.5, 51.95], [27.8, 51.6], [30.2, 51.5], [30.6, 52.0],
  [31.8, 52.1], [33.2, 52.35], [34.4, 51.75], [35.4, 51.2], [35.8, 50.5],
  [37.4, 50.4], [38.2, 50.05], [39.8, 49.6], [40.15, 49.0], [39.7, 48.0],
  [38.3, 47.15], [36.9, 46.7], [35.3, 46.3], [34.7, 46.15], [33.6, 46.1],
  [32.0, 46.45], [30.8, 46.4], [30.2, 45.85], [29.6, 45.3], [28.2, 45.5],
  [28.1, 46.6], [29.0, 47.5], [29.2, 48.0], [27.8, 48.4], [26.6, 48.3],
  [24.9, 47.8], [23.0, 48.0], [22.2, 48.4], [22.6, 49.1], [24.0, 50.5],
];

export const CRIMEA_OUTLINE: [number, number][] = [
  [33.6, 46.1], [34.7, 46.15], [35.3, 45.6], [36.5, 45.4], [35.9, 45.0],
  [34.4, 44.5], [33.5, 44.5], [32.6, 45.4], [33.5, 45.9],
];

/** The Dnipro river, north to south, for decoration. */
export const DNIPRO_RIVER: [number, number][] = [
  [30.55, 51.6], [30.6, 50.9], [30.6, 50.45], [31.3, 49.9], [32.1, 49.5],
  [33.4, 49.0], [34.6, 48.55], [35.1, 47.9], [34.4, 47.5], [33.4, 46.85],
  [32.6, 46.55], [31.9, 46.5],
];
