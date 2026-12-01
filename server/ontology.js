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
  return (state.feed?.raw ?? state.raw)[source] ?? [];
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

export function ontologyLink(state, view, definition, selected) {
  const source = state.objectTypes.find(type => type.apiName === definition.source);
  const target = state.objectTypes.find(type => type.apiName === definition.target);
  const from = ontologyIndex(ontologyRows(state, view, source.source), source.key);
  const to = ontologyIndex(ontologyRows(state, view, target.source), target.key);
  const valid = !from.missing && !from.duplicates && !to.missing && !to.duplicates;
  const stats = { sourceRows:from.index.size + from.missing + from.duplicates, linked:0, unmatched:0, valid };
  const outgoing = [];
  const incoming = [];
  const reference = (type, id, row) => ({ type:type.apiName, id, title:String(row[type.title] ?? id) });
  if (valid) {
    for (const [id, row] of from.index) {
      const value = row[definition.foreignKey];
      const targetId = String(value);
      const match = to.index.get(targetId);
      if (!match || match[target.key] !== value) {
        stats.unmatched++;
        continue;
      }
      stats.linked++;
      if (selected?.type === source.apiName && selected.id === id) outgoing.push(reference(target, targetId, match));
      if (selected?.type === target.apiName && selected.id === targetId) incoming.push(reference(source, id, row));
    }
  }
  const groups = [];
  if (selected?.type === source.apiName) groups.push({ ...definition.forward, valid, objects:outgoing });
  if (selected?.type === target.apiName) groups.push({ ...definition.reverse, valid, objects:incoming });
  return { stats, groups };
}
