(function exposeReminders(global) {
  const MAX_OBSERVACAO_LENGTH = 200;
  const MAX_PROMOTION_TITLE_LENGTH = 100;
  const MAX_PROMOTION_NOTE_LENGTH = 500;

  function dateKey(date) {
    const value = new Date(date);
    if (Number.isNaN(value.getTime())) return '';
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function isValidDateKey(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
    const [year, month, day] = key.split('-').map(Number);
    const value = new Date(year, month - 1, day);
    return value.getFullYear() === year && value.getMonth() === month - 1 && value.getDate() === day;
  }

  function isValidHora(hora) {
    if (hora === undefined || hora === null || hora === '') return true;
    if (typeof hora !== 'string' || !/^\d{2}:\d{2}$/.test(hora)) return false;
    const [hours, minutes] = hora.split(':').map(Number);
    return hours <= 23 && minutes <= 59;
  }

  function isBirthdayToday(birthday, now = new Date()) {
    if (!isValidDateKey(birthday)) return false;
    const [, month, day] = birthday.split('-');
    return month === String(now.getMonth() + 1).padStart(2, '0')
      && day === String(now.getDate()).padStart(2, '0');
  }

  function validatePromotion(dados) {
    const titulo = String(dados?.titulo || '').trim();
    if (!titulo) return { ok: false, error: 'Informe o nome da promoção' };
    if (titulo.length > MAX_PROMOTION_TITLE_LENGTH) {
      return { ok: false, error: `O nome da promoção deve ter no maximo ${MAX_PROMOTION_TITLE_LENGTH} caracteres` };
    }
    const data = String(dados?.data || '');
    if (!isValidDateKey(data)) return { ok: false, error: 'Data da promoção invalida' };
    if (data < dateKey(new Date())) return { ok: false, error: 'A data da promoção deve ser hoje ou futura' };
    const observacao = String(dados?.observacao || '').trim().slice(0, MAX_PROMOTION_NOTE_LENGTH);
    return { ok: true, dados: { titulo, data, observacao } };
  }

  function normalizePromotions(value) {
    if (!Array.isArray(value)) return [];
    return value
      .filter(entry => entry && typeof entry === 'object' && entry.id && isValidDateKey(entry.data))
      .map(entry => ({
        id: String(entry.id),
        titulo: String(entry.titulo || '').trim().slice(0, MAX_PROMOTION_TITLE_LENGTH),
        data: entry.data,
        observacao: String(entry.observacao || '').trim().slice(0, MAX_PROMOTION_NOTE_LENGTH),
        criadoEm: typeof entry.criadoEm === 'string' ? entry.criadoEm : new Date(0).toISOString()
      }))
      .filter(entry => entry.titulo);
  }

  function validate(dados) {
    const data = String(dados?.data || '');
    if (!isValidDateKey(data)) return { ok: false, error: 'Data do retorno invalida' };
    const hora = dados?.hora === undefined || dados?.hora === null ? '' : String(dados.hora);
    if (!isValidHora(hora)) return { ok: false, error: 'Hora do retorno invalida' };
    const observacao = String(dados?.observacao || '').trim().slice(0, MAX_OBSERVACAO_LENGTH);
    return { ok: true, dados: { data, hora, observacao } };
  }

  function normalize(value) {
    const source = value && typeof value === 'object' ? value : {};
    const result = {};
    for (const [clientId, entry] of Object.entries(source)) {
      if (!clientId || !entry || typeof entry !== 'object' || !isValidDateKey(entry.data)) continue;
      result[clientId] = {
        clientId,
        data: entry.data,
        hora: isValidHora(entry.hora) ? String(entry.hora || '') : '',
        observacao: String(entry.observacao || '').trim().slice(0, MAX_OBSERVACAO_LENGTH),
        criadoEm: typeof entry.criadoEm === 'string' ? entry.criadoEm : new Date(0).toISOString(),
        atualizadoEm: typeof entry.atualizadoEm === 'string' ? entry.atualizadoEm : new Date(0).toISOString()
      };
    }
    return result;
  }

  function statusOf(reminder, now = new Date()) {
    if (!reminder || !isValidDateKey(reminder.data)) return null;
    const today = dateKey(now);
    if (reminder.data < today) return 'atrasado';
    if (reminder.data === today) return 'hoje';
    return 'futuro';
  }

  function summary(reminders, now = new Date()) {
    const counts = { hoje: 0, atrasados: 0, futuros: 0 };
    for (const reminder of Object.values(reminders || {})) {
      const status = statusOf(reminder, now);
      if (status === 'hoje') counts.hoje += 1;
      else if (status === 'atrasado') counts.atrasados += 1;
      else if (status === 'futuro') counts.futuros += 1;
    }
    return counts;
  }

  function format(reminder) {
    if (!reminder || !isValidDateKey(reminder.data)) return '';
    const [year, month, day] = reminder.data.split('-').map(Number);
    const label = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
      .format(new Date(year, month - 1, day));
    return reminder.hora ? `${label} às ${reminder.hora}` : label;
  }

  const api = Object.freeze({
    MAX_OBSERVACAO_LENGTH,
    MAX_PROMOTION_TITLE_LENGTH,
    MAX_PROMOTION_NOTE_LENGTH,
    dateKey,
    isValidDateKey,
    isValidHora,
    isBirthdayToday,
    validate,
    validatePromotion,
    normalizePromotions,
    normalize,
    statusOf,
    summary,
    format
  });
  global.CrmReminders = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
