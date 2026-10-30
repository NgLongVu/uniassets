(function (root) {
  'use strict';
  class DonVi {
    constructor(id, name, type, parentId = null) { Object.assign(this, {id,name,type,parentId}); }
  }
  class Phong {
    constructor(id, name, unitId) { Object.assign(this, {id,name,unitId}); }
  }
  class ThietBi {
    constructor(id, name, unitId, room = '') { Object.assign(this, {id,name,unitId,room}); }
  }
  function subtree(units, id) {
    if (!units.some(u => u.id === id)) return new Set();
    const result = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const unit of units) {
        if (result.has(unit.parentId) && !result.has(unit.id)) { result.add(unit.id); changed = true; }
      }
    }
    return result;
  }
  const api = {DonVi, Phong, ThietBi, subtree};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.UniDomain = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
