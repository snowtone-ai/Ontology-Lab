import { sources } from './data.js';

export const ontologySources = {
  ...Object.fromEntries(Object.entries(sources).map(([id, source]) => [id, source.name])),
  canonicalPathways:'Pipeline · Pathway output',
  theatreObjects:'Pipeline · Theatre Sessions',
};
export const builtInTypes = ['Patient', 'Pathway', 'RTTPathway', 'TheatreSession', 'ElectiveAlert'];

export function ontologyRows(state, view, source) {
  if (!Object.hasOwn(ontologySources, source)) return [];
  if (source === 'canonicalPathways') return view.pathways;
  if (source === 'theatreObjects') return view.sessions;
  return (state.feed?.raw ?? state.raw)[source];
}

export function ontologyColumns(rows) {
  const columns = new Map();
  for (const row of rows) {
    for (const [name, value] of Object.entries(row)) {
      if (!columns.has(name)) columns.set(name, new Set());
      if (value != null) columns.get(name).add(Array.isArray(value) ? 'array' : typeof value);
    }
  }
  return [...columns].map(([name, types]) => ({
    name, type:types.size ? [...types].join(' / ') : 'null', keyEligible:types.size === 1 && ['string','number'].includes([...types][0]),
  }));
}

export function ontologyIndex(rows, key) {
  const index = new Map();
  let missing = 0;
  let duplicates = 0;
  for (const row of rows) {
    const value = row[key];
    const valid = typeof value === 'string' ? value.trim().length > 0 : Number.isFinite(value);
    if (!valid) {
      missing++;
      continue;
    }
    const id = String(value);
    if (index.has(id)) duplicates++;
    else index.set(id, row);
  }
  return { index, missing, duplicates };
}

export function ontologyObject(definition, id, row) {
  const origin = definition.source === 'canonicalPathways' ? { mode:'operations', tab:'pathways', id:row.id } :
    definition.source === 'theatreObjects' ? { mode:'operations', tab:'sessions', id:row.id } :
      { mode:'data', tab:definition.source, id:row.row ?? row.id };
  return {
    id, title:String(row[definition.title] ?? id), origin,
    properties:Object.fromEntries(definition.properties.map(key => [key, row[key] ?? null])),
  };
}
