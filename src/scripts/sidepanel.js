let data = { clientData: {}, quickReplies: [], attendanceHistory: [], calendarNotes: {}, clientReminders: {}, promotionReminders: [] };
let editingReplyId = null;
let hasPrivacyConsent = false;
let panelSide = 'right';
let calendarYear = new Date().getFullYear();
let calendarMonth = new Date().getMonth();
let selectedDateKey = CrmCalendar.dateKey(new Date());
let editingNoteId = null;
let editingReminderId = null;
let editingBirthdayId = null;
let activeClientId = null;
const PRIVACY_CONSENT_VERSION = '1';

function showPanelNotice(message) {
  let notice = document.getElementById('panelNotice');
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'panelNotice';
    document.body.appendChild(notice);
  }
  notice.textContent = message;
  notice.classList.add('visible');
  window.setTimeout(() => notice.classList.remove('visible'), 3200);
}

const clienteNome = document.getElementById('clienteNome');
const clienteTelefone = document.getElementById('clienteTelefone');
const clienteEtiqueta = document.getElementById('clienteEtiqueta');
const clientesList = document.getElementById('clientesList');
const mensagem = document.getElementById('mensagem');
const respostasList = document.getElementById('respostasList');
const salvarRespostaBtn = document.getElementById('salvarRespostaBtn');

async function send(action, dados) {
  return chrome.runtime.sendMessage({ action, dados });
}

async function refreshData() {
  if (!hasPrivacyConsent) return;
  const stored = await send('getData');
  if (stored?.type !== 'data') {
    showPanelNotice(stored?.error || 'Nao foi possivel carregar os dados do CRM.');
    return;
  }
  data = {
    clientData: stored.clientData && typeof stored.clientData === 'object' ? stored.clientData : {},
    quickReplies: Array.isArray(stored.quickReplies) ? stored.quickReplies : [],
    attendanceHistory: Array.isArray(stored.attendanceHistory) ? stored.attendanceHistory : [],
    calendarNotes: stored.calendarNotes && typeof stored.calendarNotes === 'object' ? stored.calendarNotes : {},
    clientReminders: CrmReminders.normalize(stored.clientReminders),
    promotionReminders: CrmReminders.normalizePromotions(stored.promotionReminders)
  };
  renderClients();
  renderPromotions();
  renderReplies();
  renderStats();
  renderCalendar();
}

function renderClients() {
  const clients = Object.values(data.clientData || {});
  if (!clients.length) {
    clientesList.className = 'list-empty';
    const emptyMessage = document.createElement('p');
    emptyMessage.textContent = 'Nenhum cliente cadastrado ainda';
    clientesList.replaceChildren(emptyMessage);
    return;
  }

  clientesList.className = 'list-items';
  const clientElements = clients.map(client => {
    const id = String(client.id || '');
    const name = String(client.nome || '');
    const article = document.createElement('article');
    article.className = 'crm-client-item';
    article.dataset.id = id;

    const details = document.createElement('div');
    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'client-open';
    openButton.dataset.id = id;
    openButton.title = 'Abrir conversa no WhatsApp';
    const nameElement = document.createElement('strong');
    nameElement.textContent = name;
    openButton.append(nameElement);

    const tagSelect = document.createElement('select');
    tagSelect.className = 'client-tag-select';
    tagSelect.dataset.id = id;
    tagSelect.setAttribute('aria-label', `Etiqueta de ${name}`);
    for (const [value, label] of [
      ['novo', 'Novo'],
      ['qualificado', 'Qualificado'],
      ['em-negociacao', 'Em Negociação'],
      ['cliente', 'Cliente']
    ]) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      option.selected = client.etiqueta === value;
      tagSelect.append(option);
    }

    const phone = document.createElement('span');
    phone.className = client.telefone ? 'client-phone' : 'client-phone muted';
    phone.textContent = client.telefone || 'Telefone nao informado';
    details.append(openButton, tagSelect, phone);

    if (id === activeClientId) {
      article.classList.add('selected');
      const focusBadge = document.createElement('span');
      focusBadge.className = 'client-focus-badge';
      focusBadge.textContent = 'Em foco para {nome}';
      details.append(focusBadge);
    }

    const actions = document.createElement('div');
    actions.className = 'client-actions';
    const openChatButton = document.createElement('button');
    openChatButton.type = 'button';
    openChatButton.className = 'client-open-chat';
    openChatButton.dataset.id = id;
    openChatButton.textContent = 'Abrir conversa';
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'client-delete';
    deleteButton.dataset.id = id;
    deleteButton.setAttribute('aria-label', `Excluir ${name}`);
    deleteButton.textContent = 'Excluir';
    actions.append(openChatButton, deleteButton);
    article.append(details, actions, buildBirthdayRow(client), buildReminderRow(client));
    return article;
  });
  clientesList.replaceChildren(...clientElements);

  const openClient = async button => {
    const client = data.clientData[button.dataset.id];
    if (!client) return;
    activeClientId = String(client.id || '');
    renderClients();
    const phone = String(client.telefone || '').replace(/\D/g, '');
    if (!phone) {
      showPanelNotice('Cadastre o telefone para abrir a conversa.');
      return;
    }
    const url = `https://web.whatsapp.com/send/?phone=${encodeURIComponent(phone)}&text=`;
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const whatsappTabs = await chrome.tabs.query({ url: 'https://web.whatsapp.com/*' });
    const targetTab = (activeTab?.url?.startsWith('https://web.whatsapp.com/') && activeTab)
      || whatsappTabs.find(tab => tab.windowId === activeTab?.windowId)
      || whatsappTabs[0]
      || activeTab;

    if (!targetTab?.id) {
      showPanelNotice('Nao foi possivel encontrar uma aba para abrir a conversa.');
      return;
    }

    try {
      await chrome.tabs.update(targetTab.id, { url, active: true });
      const response = await chrome.runtime.sendMessage({ action: 'recordClientAttendance', clientId: client.id });
      if (!response?.success) {
        showPanelNotice(response?.error || 'Nao foi possivel registrar o atendimento.');
        return;
      }
      await refreshData();
    } catch (error) {
      showPanelNotice(`Nao foi possivel abrir a conversa: ${error.message}`);
    }
  };

  clientesList.querySelectorAll('.client-open, .client-open-chat').forEach(button => {
    button.addEventListener('click', () => openClient(button));
  });

  clientesList.querySelectorAll('.client-tag-select').forEach(select => {
    select.addEventListener('change', async () => {
      const response = await send('updateClientTag', {
        id: select.dataset.id,
        etiqueta: select.value
      });
      if (!response?.success) {
        showPanelNotice(response?.error || 'Nao foi possivel atualizar a etiqueta.');
      } else {
        showPanelNotice('Etiqueta atualizada.');
      }
      await refreshData();
    });
  });

  clientesList.querySelectorAll('.client-delete').forEach(button => {
    button.addEventListener('click', async () => {
      const response = await send('deleteClient', { id: button.dataset.id });
      if (!response?.success) showPanelNotice(response?.error || 'Nao foi possivel excluir o cliente.');
      if (editingReminderId === button.dataset.id) editingReminderId = null;
      if (activeClientId === button.dataset.id) activeClientId = null;
      if (editingBirthdayId === button.dataset.id) editingBirthdayId = null;
      await refreshData();
    });
  });

  clientesList.querySelectorAll('.client-birthday-edit').forEach(button => {
    button.addEventListener('click', () => {
      editingBirthdayId = button.dataset.id;
      renderClients();
      clientesList.querySelector('.birthday-date')?.focus();
    });
  });

  clientesList.querySelectorAll('.birthday-cancel').forEach(button => {
    button.addEventListener('click', () => {
      editingBirthdayId = null;
      renderClients();
    });
  });

  clientesList.querySelectorAll('.birthday-save').forEach(button => {
    button.addEventListener('click', async () => {
      const article = button.closest('.crm-client-item');
      const clientId = article?.dataset.id;
      const dateInput = article?.querySelector('.birthday-date');
      if (!clientId || !dateInput) return;
      const response = await send('saveClientBirthday', {
        clientId,
        aniversario: dateInput.value
      });
      if (!response?.success) {
        showPanelNotice(response?.error || 'Nao foi possivel salvar o aniversário.');
        return;
      }
      editingBirthdayId = null;
      await refreshData();
      showPanelNotice(dateInput.value ? 'Aniversário salvo.' : 'Aniversário removido.');
    });
  });

  clientesList.querySelectorAll('.client-reminder-add, .reminder-edit').forEach(button => {
    button.addEventListener('click', () => {
      editingReminderId = button.dataset.id;
      renderClients();
      clientesList.querySelector('.reminder-date')?.focus();
    });
  });

  clientesList.querySelectorAll('.reminder-cancel').forEach(button => {
    button.addEventListener('click', () => {
      editingReminderId = null;
      renderClients();
    });
  });

  clientesList.querySelectorAll('.reminder-save').forEach(button => {
    button.addEventListener('click', async () => {
      const article = button.closest('.crm-client-item');
      const clientId = article?.dataset.id;
      const dateInput = article?.querySelector('.reminder-date');
      const timeInput = article?.querySelector('.reminder-time');
      const noteInput = article?.querySelector('.reminder-note');
      if (!clientId || !dateInput) return;
      if (!dateInput.value) {
        showPanelNotice('Escolha a data do retorno.');
        dateInput.focus();
        return;
      }
      const response = await send('saveClientReminder', {
        clientId,
        data: dateInput.value,
        hora: timeInput?.value || '',
        observacao: noteInput?.value || ''
      });
      if (!response?.success) {
        showPanelNotice(response?.error || 'Nao foi possivel salvar o retorno.');
        return;
      }
      editingReminderId = null;
      await refreshData();
      showPanelNotice('Retorno salvo.');
    });
  });

  clientesList.querySelectorAll('.reminder-done').forEach(button => {
    button.addEventListener('click', async () => {
      const response = await send('deleteClientReminder', { clientId: button.dataset.id });
      if (!response?.success) {
        showPanelNotice(response?.error || 'Nao foi possivel concluir o retorno.');
        return;
      }
      if (editingReminderId === button.dataset.id) editingReminderId = null;
      await refreshData();
      showPanelNotice('Retorno concluído.');
    });
  });
}

function buildReminderRow(client) {
  const clientId = String(client.id || '');
  const reminder = data.clientReminders[clientId];
  const row = document.createElement('div');
  row.className = 'client-reminder';

  if (editingReminderId === clientId) {
    row.classList.add('editing');
    const fields = document.createElement('div');
    fields.className = 'reminder-fields';

    const buildField = (className, labelText, input) => {
      const field = document.createElement('label');
      field.className = className;
      field.append(labelText, input);
      return field;
    };

    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.className = 'reminder-date';
    dateInput.value = reminder?.data || '';
    dateInput.setAttribute('aria-label', `Data do retorno de ${client.nome}`);

    const timeInput = document.createElement('input');
    timeInput.type = 'time';
    timeInput.className = 'reminder-time';
    timeInput.value = reminder?.hora || '';
    timeInput.setAttribute('aria-label', `Hora do retorno de ${client.nome}`);

    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'reminder-note';
    noteInput.maxLength = CrmReminders.MAX_OBSERVACAO_LENGTH;
    noteInput.value = reminder?.observacao || '';
    noteInput.placeholder = 'Ex.: Ligar para fechar o pedido';
    noteInput.setAttribute('aria-label', `Observação do retorno de ${client.nome}`);

    fields.append(
      buildField('reminder-field', 'Data', dateInput),
      buildField('reminder-field', 'Hora (opcional)', timeInput),
      buildField('reminder-field reminder-note-field', 'Observação', noteInput)
    );

    const actions = document.createElement('div');
    actions.className = 'item-actions';
    for (const [className, label] of [
      ['reminder-save', 'Salvar retorno'],
      ['reminder-cancel', 'Cancelar']
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = className;
      button.dataset.id = clientId;
      button.textContent = label;
      actions.append(button);
    }

    row.append(fields, actions);
    return row;
  }

  if (!reminder) {
    row.classList.add('empty');
    const addButton = document.createElement('button');
    addButton.type = 'button';
    addButton.className = 'client-reminder-add';
    addButton.dataset.id = clientId;
    addButton.textContent = 'Agendar retorno';
    row.append(addButton);
    return row;
  }

  const status = CrmReminders.statusOf(reminder);
  if (status) row.classList.add(status);

  const line = document.createElement('div');
  line.className = 'client-reminder-line';

  const info = document.createElement('div');
  info.className = 'client-reminder-info';
  const label = document.createElement('span');
  label.className = 'client-reminder-label';
  const prefix = status === 'atrasado'
    ? '⏰ Retorno atrasado — '
    : status === 'hoje'
      ? '📅 Retorno para hoje — '
      : '🗓 Retorno agendado — ';
  label.textContent = `${prefix}${CrmReminders.format(reminder)}`;
  info.append(label);
  if (reminder.observacao) {
    const note = document.createElement('span');
    note.className = 'client-reminder-note';
    note.textContent = reminder.observacao;
    info.append(note);
  }

  const actions = document.createElement('div');
  actions.className = 'item-actions reminder-actions';
  for (const [className, buttonLabel] of [
    ['reminder-edit', 'Editar'],
    ['reminder-done', 'Concluir']
  ]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.dataset.id = clientId;
    button.textContent = buttonLabel;
    actions.append(button);
  }

  line.append(info, actions);
  row.append(line);
  return row;
}

function formatBirthday(birthday) {
  if (!CrmReminders.isValidDateKey(birthday)) return '';
  const [, month, day] = birthday.split('-');
  return `${day}/${month}`;
}

function buildBirthdayRow(client) {
  const clientId = String(client.id || '');
  const row = document.createElement('div');
  row.className = 'client-birthday';

  if (editingBirthdayId === clientId) {
    const dateInput = document.createElement('input');
    dateInput.type = 'date';
    dateInput.className = 'birthday-date';
    dateInput.value = client.aniversario || '';
    dateInput.setAttribute('aria-label', `Aniversário de ${client.nome}`);
    const actions = document.createElement('div');
    actions.className = 'item-actions';
    for (const [className, label] of [['birthday-save', 'Salvar'], ['birthday-cancel', 'Cancelar']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = className;
      button.dataset.id = clientId;
      button.textContent = label;
      actions.append(button);
    }
    row.classList.add('editing');
    row.append(dateInput, actions);
    return row;
  }

  const label = document.createElement('span');
  label.className = 'client-birthday-label';
  label.textContent = client.aniversario
    ? `🎂 Aniversário: ${formatBirthday(client.aniversario)}`
    : 'Sem aniversário cadastrado';
  const editButton = document.createElement('button');
  editButton.type = 'button';
  editButton.className = 'client-birthday-edit';
  editButton.dataset.id = clientId;
  editButton.textContent = client.aniversario ? 'Editar' : 'Adicionar aniversário';
  row.append(label, editButton);
  return row;
}

function renderPromotions() {
  const list = document.getElementById('promotionsList');
  const promotions = [...data.promotionReminders].sort((a, b) => a.data.localeCompare(b.data));
  if (!promotions.length) {
    list.className = 'list-empty';
    const emptyMessage = document.createElement('p');
    emptyMessage.textContent = 'Nenhuma promoção agendada';
    list.replaceChildren(emptyMessage);
    return;
  }

  list.className = 'list-items promotion-items';
  const elements = promotions.map(promotion => {
    const item = document.createElement('article');
    item.className = 'promotion-reminder';
    const title = document.createElement('strong');
    title.textContent = promotion.titulo;
    const date = document.createElement('span');
    date.className = 'promotion-date';
    date.textContent = CrmReminders.format({ data: promotion.data });
    item.append(title, date);
    if (promotion.observacao) {
      const note = document.createElement('p');
      note.textContent = promotion.observacao;
      item.append(note);
    }
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'promotion-delete';
    remove.dataset.id = promotion.id;
    remove.textContent = 'Excluir';
    item.append(remove);
    return item;
  });
  list.replaceChildren(...elements);

  list.querySelectorAll('.promotion-delete').forEach(button => {
    button.addEventListener('click', async () => {
      const response = await send('deletePromotionReminder', { id: button.dataset.id });
      if (!response?.success) {
        showPanelNotice(response?.error || 'Nao foi possivel excluir o lembrete.');
        return;
      }
      await refreshData();
      showPanelNotice('Lembrete de promoção excluído.');
    });
  });
}

function renderReplies() {
  if (!data.quickReplies.length) {
    respostasList.className = 'list-empty';
    const emptyMessage = document.createElement('p');
    emptyMessage.textContent = 'Nenhuma resposta salva ainda';
    respostasList.replaceChildren(emptyMessage);
    return;
  }

  respostasList.className = 'list-items';
  const replyElements = data.quickReplies.map(reply => {
    const id = String(reply.id || '');
    const article = document.createElement('article');
    article.className = 'crm-reply-item';
    article.dataset.id = id;
    const message = document.createElement('p');
    message.textContent = String(reply.mensagem || '');
    const actions = document.createElement('div');
    actions.className = 'item-actions';
    for (const [className, label] of [
      ['reply-use', 'Usar'],
      ['reply-edit', 'Editar'],
      ['reply-delete', 'Excluir']
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = className;
      button.dataset.id = id;
      button.textContent = label;
      actions.append(button);
    }
    article.append(message, actions);
    return article;
  });
  respostasList.replaceChildren(...replyElements);

  respostasList.querySelectorAll('.reply-use').forEach(button => {
    button.addEventListener('click', async () => {
      const reply = data.quickReplies.find(item => item.id === button.dataset.id);
      if (!reply) return;
      const client = activeClientId ? data.clientData[activeClientId] : undefined;
      const texto = CrmVariables.applyName(reply.mensagem, client?.nome);
      const response = await chrome.runtime.sendMessage({
        action: 'sendQuickReply',
        mensagem: texto
      });
      showPanelNotice(response?.error || (response?.success ? 'Resposta enviada ao campo do WhatsApp.' : 'Nao foi possivel usar a resposta.'));
    });
  });

  respostasList.querySelectorAll('.reply-edit').forEach(button => {
    button.addEventListener('click', () => {
      const reply = data.quickReplies.find(item => item.id === button.dataset.id);
      if (!reply) return;
      editingReplyId = reply.id;
      mensagem.value = reply.mensagem;
      salvarRespostaBtn.textContent = 'Atualizar Resposta';
      mensagem.focus();
    });
  });

  respostasList.querySelectorAll('.reply-delete').forEach(button => {
    button.addEventListener('click', async () => {
      const response = await send('deleteQuickReply', { id: button.dataset.id });
      if (!response?.success) showPanelNotice(response?.error || 'Nao foi possivel excluir a resposta.');
      if (editingReplyId === button.dataset.id) resetReplyForm();
      await refreshData();
    });
  });
}

function resetReplyForm() {
  editingReplyId = null;
  mensagem.value = '';
  salvarRespostaBtn.textContent = 'Salvar Resposta';
}

function renderStats() {
  const report = CrmMetrics.calculate(data.clientData, data.attendanceHistory);
  const totalClientes = Object.keys(data.clientData || {}).length;
  const totalRespostas = data.quickReplies.length;
  document.getElementById('totalClientes').textContent = totalClientes;
  document.getElementById('totalAtendimentos').textContent = report.totalAtendimentos;
  document.getElementById('clientesAtendidos').textContent = report.totalClientesAtendidos;
  document.getElementById('mediaDiaria').textContent = report.mediaDiaria.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  document.getElementById('dashboardClientes').textContent = totalClientes;
  document.getElementById('dashboardRespostas').textContent = totalRespostas;
  const retornos = CrmReminders.summary(data.clientReminders, new Date());
  document.getElementById('retornosHoje').textContent = retornos.hoje;
  document.getElementById('retornosAtrasados').textContent = retornos.atrasados;
  renderAttendanceCharts(report);
}

function renderAttendanceCharts(report) {
  const clientChart = document.getElementById('clientAttendanceChart');
  const clients = report.byClient;

  if (!clients.length) {
    clientChart.className = 'chart-empty';
    clientChart.textContent = 'Ainda não há atendimentos registrados.';
  } else {
    clientChart.className = 'client-chart';
    const maxCount = clients[0].count;
    clientChart.replaceChildren(...clients.slice(0, 10).map(client => {
      const row = document.createElement('div');
      row.className = 'client-chart-row';
      const label = document.createElement('span');
      label.className = 'client-chart-label';
      label.textContent = client.name;
      const track = document.createElement('div');
      track.className = 'chart-track';
      const bar = document.createElement('div');
      bar.className = 'chart-bar';
      bar.style.width = `${Math.max(4, (client.count / maxCount) * 100)}%`;
      track.appendChild(bar);
      const count = document.createElement('strong');
      count.className = 'chart-count';
      count.textContent = client.count;
      row.append(label, track, count);
      return row;
    }));
  }

  const frequencyChart = document.getElementById('attendanceFrequencyChart');
  const days = report.days;
  const maxDailyCount = Math.max(...days.map(day => day.count), 1);
  frequencyChart.replaceChildren(...days.map(day => {
    const column = document.createElement('div');
    column.className = 'frequency-column';
    const count = document.createElement('span');
    count.className = 'frequency-count';
    count.textContent = day.count;
    const track = document.createElement('div');
    track.className = 'frequency-track';
    const bar = document.createElement('div');
    bar.className = 'frequency-bar';
    bar.style.height = `${day.count ? Math.max(6, (day.count / maxDailyCount) * 100) : 0}%`;
    track.appendChild(bar);
    const label = document.createElement('span');
    label.className = 'frequency-label';
    label.textContent = day.label;
    column.append(count, track, label);
    return column;
  }));
}

function shiftCalendarMonth(delta) {
  const next = new Date(calendarYear, calendarMonth + delta, 1);
  calendarYear = next.getFullYear();
  calendarMonth = next.getMonth();
  renderCalendar();
}

function renderCalendar() {
  document.getElementById('calendarMonthLabel').textContent = CrmCalendar.monthLabel(calendarYear, calendarMonth);
  const weekdays = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map(label => {
    const element = document.createElement('span');
    element.className = 'calendar-weekday';
    element.textContent = label;
    return element;
  });
  const days = CrmCalendar.monthGrid(calendarYear, calendarMonth).map(day => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'calendar-day';
    if (!day.inMonth) button.classList.add('outside');
    if (day.key === selectedDateKey) button.classList.add('selected');
    if (CrmCalendar.notesForDay(data.calendarNotes, day.key).length) button.classList.add('has-notes');
    button.dataset.date = day.key;
    button.textContent = String(day.day);
    button.setAttribute('aria-label', new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(new Date(`${day.key}T12:00:00`)));
    button.addEventListener('click', () => {
      selectedDateKey = day.key;
      editingNoteId = null;
      document.getElementById('calendarNoteText').value = '';
      document.getElementById('calendarSaveNoteBtn').textContent = 'Salvar anotação';
      renderCalendar();
    });
    return button;
  });
  document.getElementById('calendarGrid').replaceChildren(...weekdays, ...days);
  renderCalendarNotes();
}

function renderCalendarNotes() {
  const list = document.getElementById('calendarNotesList');
  const notes = CrmCalendar.notesForDay(data.calendarNotes, selectedDateKey);
  document.getElementById('calendarSelectedDate').textContent = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'full' })
    .format(new Date(`${selectedDateKey}T12:00:00`));

  if (!notes.length) {
    list.className = 'list-empty';
    const empty = document.createElement('p');
    empty.textContent = 'Nenhuma anotação para esta data';
    list.replaceChildren(empty);
    return;
  }

  list.className = 'list-items';
  list.replaceChildren(...notes.map(note => {
    const article = document.createElement('article');
    article.className = 'crm-note-item';
    const text = document.createElement('p');
    text.textContent = note.texto;
    const actions = document.createElement('div');
    actions.className = 'item-actions';
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'note-edit';
    editButton.dataset.id = note.id;
    editButton.textContent = 'Editar';
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.className = 'note-delete';
    deleteButton.dataset.id = note.id;
    deleteButton.textContent = 'Excluir';
    actions.append(editButton, deleteButton);
    article.append(text, actions);
    return article;
  }));

  list.querySelectorAll('.note-edit').forEach(button => {
    button.addEventListener('click', () => {
      const note = CrmCalendar.notesForDay(data.calendarNotes, selectedDateKey).find(item => item.id === button.dataset.id);
      if (!note) return;
      editingNoteId = note.id;
      document.getElementById('calendarNoteText').value = note.texto;
      document.getElementById('calendarSaveNoteBtn').textContent = 'Atualizar anotação';
      document.getElementById('calendarNoteText').focus();
    });
  });

  list.querySelectorAll('.note-delete').forEach(button => {
    button.addEventListener('click', async () => {
      const response = await send('deleteCalendarNote', { id: button.dataset.id });
      if (!response?.success) {
        showPanelNotice(response?.error || 'Nao foi possivel excluir a anotação.');
        return;
      }
      if (editingNoteId === button.dataset.id) {
        editingNoteId = null;
        document.getElementById('calendarNoteText').value = '';
        document.getElementById('calendarSaveNoteBtn').textContent = 'Salvar anotação';
      }
      await refreshData();
    });
  });
}

function updatePanelSideButton() {
  const button = document.getElementById('positionBtn');
  document.body.dataset.panelSide = panelSide;
  button.textContent = panelSide === 'right' ? '◧' : '◨';
  button.title = `Painel na ${panelSide === 'right' ? 'direita' : 'esquerda'} — clique para alternar`;
}

async function initializePanelSide() {
  const response = await send('getPanelSide');
  if (response?.success && (response.side === 'left' || response.side === 'right')) {
    panelSide = response.side;
  }
  updatePanelSideButton();
}

async function initializePrivacy() {
  const stored = await chrome.storage.local.get('privacyConsentVersion');
  if (stored.privacyConsentVersion === PRIVACY_CONSENT_VERSION) {
    hasPrivacyConsent = true;
    document.getElementById('privacyConsent').hidden = true;
    await refreshData();
    return;
  }
  document.getElementById('privacyConsent').hidden = false;
  document.getElementById('acceptPrivacyBtn').focus();
}

document.getElementById('acceptPrivacyBtn').addEventListener('click', async () => {
  const response = await chrome.runtime.sendMessage({ action: 'acceptPrivacyConsent' });
  if (!response?.success) {
    showPanelNotice(response?.error || 'Nao foi possivel registrar sua escolha.');
    return;
  }
  hasPrivacyConsent = true;
  document.getElementById('privacyConsent').hidden = true;
  await refreshData();
});

document.getElementById('declinePrivacyBtn').addEventListener('click', () => window.close());

document.getElementById('exportDataBtn').addEventListener('click', () => {
  const backup = {
    exportedAt: new Date().toISOString(),
    clientData: data.clientData,
    quickReplies: data.quickReplies,
    attendanceHistory: data.attendanceHistory,
    calendarNotes: data.calendarNotes,
    clientReminders: data.clientReminders,
    promotionReminders: data.promotionReminders
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `whatsapp-crm-backup-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showPanelNotice('Backup exportado. Guarde o arquivo com segurança.');
});

document.getElementById('deleteDataBtn').addEventListener('click', async () => {
  const confirmed = window.confirm('Isso apagará clientes, respostas, anotações, retornos, promoções e indicadores deste perfil do navegador, além de revogar o consentimento. Deseja continuar?');
  if (!confirmed) return;
  const response = await chrome.runtime.sendMessage({ action: 'clearCrmData' });
  if (!response?.success) {
    showPanelNotice(response?.error || 'Nao foi possivel apagar os dados.');
    return;
  }
  hasPrivacyConsent = false;
  data = { clientData: {}, quickReplies: [], attendanceHistory: [], calendarNotes: {}, clientReminders: {}, promotionReminders: [] };
  editingNoteId = null;
  editingReminderId = null;
  editingBirthdayId = null;
  activeClientId = null;
  document.getElementById('calendarNoteText').value = '';
  document.getElementById('calendarSaveNoteBtn').textContent = 'Salvar anotação';
  renderCalendar();
  renderPromotions();
  document.getElementById('privacyConsent').hidden = false;
});

document.getElementById('pixKey').textContent = CrmPix.key;
document.getElementById('copyPixBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(CrmPix.copyPaste);
    showPanelNotice('Código Pix copiado. Confirme o recebedor antes de pagar.');
  } catch (error) {
    showPanelNotice(`Nao foi possivel copiar o codigo Pix: ${error.message}`);
  }
});

document.querySelectorAll('nav a').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault();
    document.querySelectorAll('nav a').forEach(item => item.classList.remove('active'));
    document.querySelectorAll('.section').forEach(section => section.classList.remove('active'));
    link.classList.add('active');
    document.getElementById(link.dataset.section)?.classList.add('active');
  });
});

document.getElementById('calendarPrevBtn').addEventListener('click', () => shiftCalendarMonth(-1));
document.getElementById('calendarNextBtn').addEventListener('click', () => shiftCalendarMonth(1));

document.getElementById('calendarSaveNoteBtn').addEventListener('click', async () => {
  const texto = document.getElementById('calendarNoteText').value.trim();
  if (!texto) {
    showPanelNotice('Escreva uma anotação antes de salvar.');
    return;
  }
  const response = editingNoteId
    ? await send('updateCalendarNote', { id: editingNoteId, texto })
    : await send('saveCalendarNote', { dia: selectedDateKey, texto });
  if (!response?.success) {
    showPanelNotice(response?.error || 'Nao foi possivel salvar a anotação.');
    return;
  }
  editingNoteId = null;
  document.getElementById('calendarNoteText').value = '';
  document.getElementById('calendarSaveNoteBtn').textContent = 'Salvar anotação';
  await refreshData();
  showPanelNotice('Anotação salva.');
});

document.getElementById('savePromotionBtn').addEventListener('click', async () => {
  const titleInput = document.getElementById('promotionTitle');
  const dateInput = document.getElementById('promotionDate');
  const noteInput = document.getElementById('promotionNote');
  const response = await send('savePromotionReminder', {
    titulo: titleInput.value,
    data: dateInput.value,
    observacao: noteInput.value
  });
  if (!response?.success) {
    showPanelNotice(response?.error || 'Nao foi possivel salvar a promoção.');
    return;
  }
  titleInput.value = '';
  dateInput.value = '';
  noteInput.value = '';
  await refreshData();
  showPanelNotice('Lembrete de promoção salvo.');
});

document.getElementById('positionBtn').addEventListener('click', async () => {
  const nextSide = panelSide === 'right' ? 'left' : 'right';
  const response = await send('setPanelSide', { side: nextSide });
  if (!response?.success) {
    showPanelNotice(response?.error || 'Nao foi possivel alterar a posição do painel.');
    return;
  }
  panelSide = response.side;
  updatePanelSideButton();
  showPanelNotice(response.layoutApplied
    ? `Painel movido para a ${panelSide === 'right' ? 'direita' : 'esquerda'}.`
    : 'Posição salva. Neste navegador, quem define a posição da barra lateral é o navegador.');
});

document.getElementById('closeBtn').addEventListener('click', () => window.close());

document.getElementById('addClienteBtn').addEventListener('click', async () => {
  const nome = clienteNome.value.trim();
  const telefone = clienteTelefone.value.replace(/\D/g, '');
  if (!nome) {
    clienteNome.focus();
    return;
  }
  if (telefone && (telefone.length < 10 || telefone.length > 15)) {
    showPanelNotice('Informe o telefone com DDD e codigo do pais.');
    clienteTelefone.focus();
    return;
  }
  const response = await send('saveClient', { nome, telefone, etiqueta: clienteEtiqueta.value });
  if (!response?.success) {
    showPanelNotice(response?.error || 'Nao foi possivel salvar o cliente.');
    return;
  }
  clienteNome.value = '';
  clienteTelefone.value = '';
  await refreshData();
});

clienteNome.addEventListener('keydown', event => {
  if (event.key === 'Enter') document.getElementById('addClienteBtn').click();
});

salvarRespostaBtn.addEventListener('click', async () => {
  const texto = mensagem.value.trim();
  if (!texto) {
    mensagem.focus();
    return;
  }
  const response = await send(editingReplyId ? 'updateQuickReply' : 'saveQuickReply', {
    id: editingReplyId,
    mensagem: texto
  });
  if (!response?.success) {
    showPanelNotice(response?.error || 'Nao foi possivel salvar a resposta.');
    return;
  }
  resetReplyForm();
  await refreshData();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes.panelSide) {
    panelSide = changes.panelSide.newValue === 'left' ? 'left' : 'right';
    updatePanelSideButton();
  }
  if (hasPrivacyConsent && (
    changes.clientData || changes.quickReplies || changes.attendanceHistory || changes.calendarNotes || changes.clientReminders || changes.promotionReminders
  )) {
    refreshData();
  }
});

initializePanelSide().catch(error => {
  showPanelNotice(`Nao foi possivel carregar a posição do painel: ${error.message}`);
});

initializePrivacy().catch(error => {
  showPanelNotice(`Nao foi possivel carregar as preferencias de privacidade: ${error.message}`);
});
