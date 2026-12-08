const officialAreaColors: Record<string, string> = {
  'programacion': '#a9a9a9',
  'ciencias exactas': '#fff176',
  'ingenieria de software': '#19b5e5',
  'ciencia informatica': '#f47721',
  'redes y sistemas operativos': '#78bd43',
  'idiomas': '#ffffff',
  'electivas': '#16a79d',
  'proyectos': '#a8d8c8',
  'investigacion y modalidad de graduacion': '#f2a2a7',
  'emprendedurismo': '#f7941d',
  // Áreas adicionales que ya aparecen en el catálogo de SKRIMAL.
  'programacion y redes': '#8c8c8c',
  'ciencias de datos e inteligencia artificial': '#2698e8',
  'internet de las cosas': '#59b7a6',
  'innovacion': '#e6b84f',
  'materias complementarias': '#b8a3d6',
}

const fallbackPalette = [
  '#8fc5e8', '#d7a7c9', '#a8c58d', '#e5b77b', '#9fa9d1',
  '#8fc6c0', '#d5a18f', '#b8b8d7', '#b6c6a1', '#d2b6e0',
]

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('es')
}

function stableHash(value: string) {
  let hash = 0
  for (let index = 0; index < value.length; index += 1) {
    hash = (hash * 31 + value.charCodeAt(index)) | 0
  }
  return Math.abs(hash)
}

/**
 * Conserva los colores de la cartilla oficial de Sistemas y mantiene una
 * asignación estable para áreas nuevas, compartida por todas las carreras.
 */
export function getAreaColor(areaName: string) {
  const key = normalize(areaName)
  return officialAreaColors[key] ?? fallbackPalette[stableHash(key) % fallbackPalette.length]
}
