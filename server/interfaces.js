import { ontologyColumns, ontologyIndex, ontologyRows } from './ontology.js';

export const interfacePropertyTypes = ['string', 'number', 'boolean'];

export function interfaceShape(properties) {
  return Array.isArray(properties) && properties.length >= 1 && properties.length <= 6 &&
    properties.every(property => typeof property?.apiName === 'string' && /^[a-z][a-zA-Z0-9]{0,49}$/.test(property.apiName) &&
      interfacePropertyTypes.includes(property.type) && typeof property.required === 'boolean') &&
    new Set(properties.map(property => property.apiName)).size === properties.length;
}

export function interfaceMapping(state, view, definition, type, mapping) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping) ||
    Object.keys(mapping).some(key => !definition.properties.some(property => property.apiName === key))) return null;
  const columns = new Map(ontologyColumns(ontologyRows(state, view, type.source)).map(column => [column.name, column.type]));
  const entries = definition.properties.map(({ apiName, type:expected, required }) => {
    const name = Object.hasOwn(mapping, apiName) ? mapping[apiName] : null;
    return name == null ? [apiName, null, !required] :
      [apiName, name, type.properties.includes(name) && columns.get(name) === expected];
  });
  return entries.every(([, , valid]) => valid) ? Object.fromEntries(entries.map(([key, value]) => [key, value])) : null;
}

export function interfaceResult(state, view, definition, options = {}) {
  const { limit = 15, offset = 0, q = '', onlyId = null } = options;
  const term = q.trim().toLowerCase();
  const rows = [];
  const invalid = [];
  let total = 0;
  for (const { objectType, mapping } of definition.implementations) {
    const type = state.objectTypes?.find(item => item.apiName === objectType);
    if (!type) {
      invalid.push(objectType);
      continue;
    }
    const { index, missing, duplicates } = ontologyIndex(ontologyRows(state, view, type.source), type.key);
    if (missing || duplicates) {
      invalid.push(objectType);
      continue;
    }
    let failed = false;
    for (const [objectId, row] of index) {
      const id = objectType + '/' + objectId;
      const properties = Object.fromEntries(definition.properties.map(({ apiName }) => [apiName,
        mapping[apiName] === null ? null : row[mapping[apiName]] ?? null]));
      if (definition.properties.some(({apiName, type:expected}) => properties[apiName] !== null && typeof properties[apiName] !== expected)) {
        failed = true;
        break;
      }
      const title = String(row[type.title] ?? objectId);
      if ((onlyId !== null && onlyId !== id) || term && ![title, id, ...Object.values(properties)]
        .some(value => String(value ?? '').toLowerCase().includes(term))) continue;
      if (total >= offset && rows.length < limit) rows.push({ id, objectId, objectType, title, properties });
      total++;
    }
    if (failed) invalid.push(objectType);
  }
  return invalid.length ? { invalid, total:0, rows:[] } : { invalid, total, rows };
}
