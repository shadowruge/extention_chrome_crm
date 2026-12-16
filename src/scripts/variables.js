(function exposeVariables(global) {
  const NAME_TOKEN = '{nome}';

  function applyName(text, nome) {
    const source = typeof text === 'string' ? text : '';
    const name = typeof nome === 'string' ? nome.trim() : '';
    if (!name) return source;
    return source.split(NAME_TOKEN).join(name);
  }

  const api = Object.freeze({ NAME_TOKEN, applyName });
  global.CrmVariables = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
