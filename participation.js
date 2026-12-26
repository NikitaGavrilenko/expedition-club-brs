const retiredEventTypes = new Set(['organize', 'lead']);
const sportTripCategories = [1, 2, 3, 4, 5, 6];
const sportTripBonusPerCategory = 5;

function availableEventTypes() {
  return s.types.filter(t => !retiredEventTypes.has(t.id));
}

function defaultRole(typeId) {
  if (typeId === 'organize') return 'Организатор';
  if (typeId === 'lead') return 'Инструктор';
  return 'Участник';
}

function participationRole(e, p) {
  return p.role ?? defaultRole(e.type);
}

function eventDateLabel(e) {
  const end = esc(e.date);
  return e.startDate && e.startDate !== e.date ? esc(e.startDate) + ' — ' + end : end;
}

function eventTitle(e) {
  const difficulty = e.type === 'sport-trip' && sportTripCategories.includes(e.difficulty)
    ? ' · ' + e.difficulty + ' к. с.'
    : '';
  return esc(e.title) + difficulty;
}

function sportTripPoints(template, difficulty) {
  const configured = template.categoryPoints?.[difficulty];
  if (configured !== undefined) return configured;
  const base = Math.round(template.points * 100);
  return (base + (difficulty - 1) * sportTripBonusPerCategory * 100) / 100;
}

function sportTripCategoryField(category) {
  return 'sport-trip-category-' + category;
}

function eventTemplateRows() {
  return availableEventTypes().filter(t => t.id !== 'custom').flatMap(t => t.id === 'sport-trip'
    ? sportTripCategories.map(category => ({
      id: sportTripCategoryField(category),
      name: t.name + ' · ' + category + ' к. с.',
      cat: t.cat,
      points: sportTripPoints(t, category),
    }))
    : [t]);
}

function saveTemplatePoints(data) {
  for (const t of availableEventTypes()) {
    if (t.id === 'sport-trip') {
      t.categoryPoints = Object.fromEntries(sportTripCategories.map(category => {
        const value = data.get(sportTripCategoryField(category));
        return [category, value === null ? sportTripPoints(t, category) : Number(value)];
      }));
      t.points = t.categoryPoints[1];
    } else if (data.has(t.id)) {
      t.points = Number(data.get(t.id));
    }
  }
}

function pointsBreakdown(e, p) {
  if (p.proposedPoints === undefined) return fmt(p.points);
  if (e.type === 'custom') {
    if (p.points === null) return fmt(p.proposedPoints) + ' предложено';
    return fmt(p.points) + ' · предложено ' + fmt(p.proposedPoints);
  }
  const adjustment = Math.round((p.proposedPoints - e.points) * 100) / 100;
  const display = fmt(p.points ?? p.proposedPoints);
  if (adjustment === 0) return display;
  const sign = adjustment > 0 ? ' + ' : ' − ';
  return display + ' (' + fmt(e.points) + sign + fmt(Math.abs(adjustment)) + ')';
}

function participationComment(p) {
  return p.comment ? `<small class="participation-comment">${esc(p.comment)}</small>` : '';
}

function participationSummary(e, p) {
  const summary = [user(p.id)?.name, participationRole(e, p), pointsBreakdown(e, p)];
  if (p.comment) summary.push('Комментарий: ' + p.comment);
  return summary.join(' · ');
}

function newEvent() {
  const nameCounts = new Map();
  for (const {name} of s.users) nameCounts.set(name, (nameCounts.get(name) ?? 0) + 1);
  return `<div class="card"><h2>Добавить событие</h2>
  <form class="event-form" onsubmit="saveClubEvent(event)">
    <div class="grid">
      <div><label for="etype">Тип события</label>
        <select id="etype" onchange="updateForm()">${availableEventTypes().map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>
        <div id="sport-trip-fields" hidden>
          <label for="sport-trip-category">Категория сложности</label>
          <select id="sport-trip-category" onchange="syncParticipation()" disabled>
            ${sportTripCategories.map(category => `<option value="${category}">${category} к. с. · ${fmt(sportTripPoints(type('sport-trip'), category))} балл.</option>`).join('')}
          </select>
        </div>
      </div>
      <div>
        <label id="event-date-label" for="edate">Дата события</label>
        <input id="edate" type="date" required max="${TODAY}" value="${TODAY}" oninput="updateEventDates()">
        <label class="period-toggle"><input id="event-period" type="checkbox" onchange="updateEventDates()"> Указать начало и конец</label>
        <div id="event-end-fields" hidden>
          <label for="event-end">Дата окончания</label>
          <input id="event-end" type="date" required disabled max="${TODAY}">
        </div>
      </div>
    </div>
    <label for="etitle">Название</label><input id="etitle" required placeholder="Например: ПВД в Подмосковье">
    <label for="edesc">Описание / результат</label><textarea id="edesc" rows="3" placeholder="Что произошло или что сделано"></textarea>
    <div id="customFields" hidden><div class="grid">
      <div><label for="epoints">Баллы по умолчанию</label><input id="epoints" type="number" inputmode="decimal" min="0.01" max="1000" step="0.01" required value="10" oninput="syncParticipation()"></div>
    </div></div>
    <fieldset class="participants">
      <legend>Участники</legend>
      <p class="muted">Отметьте участников. Форма подставит роль и баллы по умолчанию для каждого.</p>
      <div class="participant-tools">
        <div><label for="member-search">Поиск участников</label>
          <input id="member-search" type="search" placeholder="Имя или фамилия" oninput="filterParticipants()" onkeydown="if(event.key==='Enter') event.preventDefault()">
        </div>
        <label class="member-choice"><input id="selected-only" type="checkbox" onchange="filterParticipants()"> Только выбранные</label>
      </div>
      <div class="row"><button id="select-members" type="button" onclick="selectMembers(true)">Выбрать всех</button><button id="clear-members" type="button" onclick="selectMembers(false)">Снять весь выбор</button></div>
      <div class="participation-list">${s.users.map(u => `<div class="participation-row">
        <label class="member-choice"><input class="member" type="checkbox" value="${u.id}" onchange="syncParticipation()"> ${esc(u.name)}${nameCounts.get(u.name) > 1 ? ` <small>${memberLogin(u.id)}</small>` : ''}</label>
        <div class="participation-fields" hidden>
          <div class="role-fields">
            <label>Роль<select class="participation-role" onchange="syncRole(this)">
              <option value="Участник">Участник</option>
              <option value="Руководитель">Руководитель</option>
              <option value="custom">Своя роль</option>
            </select></label>
            <label hidden>Название роли<input class="custom-role" required disabled maxlength="80"
              placeholder="Например, завпит" oninvalid="revealInvalidParticipation(this)"></label>
          </div>
          <div class="participation-score">
            <label for="points-${u.id}">Баллы</label>
            <div class="score-stepper">
              <button type="button" aria-label="Уменьшить на полбалла" onclick="stepParticipation(this, -0.5)">−</button>
              <input id="points-${u.id}" class="participation-points" type="number" inputmode="decimal" min="0" max="1000" step="0.01" required oninput="markParticipationEdit(this)" oninvalid="revealInvalidParticipation(this)">
              <button type="button" aria-label="Увеличить на полбалла" onclick="stepParticipation(this, 0.5)">+</button>
            </div>
          </div>
          <button type="button" class="participation-reset" onclick="resetParticipation(this)" title="Вернуть роль и баллы по умолчанию">Сбросить</button>
          <span class="participation-adjustment" hidden></span>
          <label class="participation-note">Комментарий об участии
            <textarea class="participation-note-input" rows="2" maxlength="500" placeholder="Например, составил меню и закупил продукты"></textarea>
          </label>
        </div>
      </div>`).join('')}</div>
      <p id="no-participants" class="muted" hidden></p>
    </fieldset>
    <div class="note" id="preview"></div>
    <div class="event-actions">
      <span id="selected-count" aria-live="polite">Выбрано 0 из ${s.users.length}</span>
      <button class="primary" type="submit">Отправить на согласование</button>
    </div>
  </form></div>`;
}

function formType() {
  return type(document.getElementById('etype').value);
}

function basePoints(t) {
  if (t.id === 'custom') return document.getElementById('epoints').value;
  if (t.id === 'sport-trip') return String(sportTripPoints(t, Number(document.getElementById('sport-trip-category').value)));
  return String(t.points);
}

function updateEventDates() {
  const period = document.getElementById('event-period').checked;
  const start = document.getElementById('edate').value;
  const end = document.getElementById('event-end');
  document.getElementById('event-date-label').textContent = period ? 'Дата начала' : 'Дата события';
  document.getElementById('event-end-fields').hidden = !period;
  end.disabled = !period;
  end.min = start;
  if (period && !end.value) end.value = start;
}

function updateForm() {
  const kind = formType().id;
  const custom = kind === 'custom';
  const fields = document.getElementById('customFields');
  fields.hidden = !custom;
  fields.querySelectorAll('input').forEach(input => input.disabled = !custom);
  document.getElementById('sport-trip-fields').hidden = kind !== 'sport-trip';
  document.getElementById('sport-trip-category').disabled = kind !== 'sport-trip';
  syncParticipation();
}

function updateDefault(input, value) {
  if (!input.dataset.edited) input.value = value;
  input.dataset.default = value;
}

function markParticipationEdit(input) {
  if (input.value === input.dataset.default) delete input.dataset.edited;
  else input.dataset.edited = 'true';
  if (input.classList.contains('participation-points')) showAdjustment(input);
}

function showAdjustment(input) {
  const fields = input.closest('.participation-fields');
  const label = fields.querySelector('.participation-adjustment');
  const [minus, plus] = fields.querySelectorAll('.score-stepper button');
  minus.setAttribute('aria-disabled', String(input.valueAsNumber <= Number(input.min)));
  plus.setAttribute('aria-disabled', String(input.valueAsNumber >= Number(input.max)));
  const base = Number(input.dataset.default);
  const change = Math.round((input.valueAsNumber - base) * 100) / 100;
  label.hidden = !input.dataset.default || !input.validity.valid || !change;
  if (!label.hidden) {
    label.textContent = fmt(input.valueAsNumber) + ' = ' + fmt(base) +
      (change > 0 ? ' + ' : ' − ') + fmt(Math.abs(change));
  }
}

function stepParticipation(button, step) {
  const input = button.closest('.score-stepper').querySelector('input');
  const value = Number.isFinite(input.valueAsNumber)
    ? input.valueAsNumber
    : Number(input.dataset.default);
  const adjusted = Math.round((value + step) * 100) / 100;
  input.value = Math.max(Number(input.min), Math.min(Number(input.max), adjusted));
  markParticipationEdit(input);
}

function syncParticipation() {
  const t = formType();
  const points = basePoints(t);
  for (const row of document.querySelectorAll('.participation-row')) {
    const selected = row.querySelector('.member').checked;
    row.querySelector('.participation-fields').hidden = !selected;
    const role = row.querySelector('.participation-role');
    const score = row.querySelector('.participation-points');
    role.disabled = score.disabled = !selected;
    score.max = Math.max(1000, Number(points));
    syncRole(role);
    updateDefault(score, points);
    showAdjustment(score);
  }
  document.getElementById('preview').textContent = t.id === 'custom'
    ? 'Администраторы голосуют за событие и предложенные баллы. Для утверждения нужны два голоса «За».'
    : 'Базовые баллы по шаблону · ' + points + ' · версия правил ' + s.rules.version;
  filterParticipants();
}

function syncRole(select) {
  const input = select.closest('.role-fields').querySelector('.custom-role');
  input.parentElement.hidden = select.value !== 'custom';
  input.disabled = select.disabled || input.parentElement.hidden;
}

function filterParticipants() {
  const search = document.getElementById('member-search').value.trim().toLocaleLowerCase('ru');
  const selectedOnly = document.getElementById('selected-only').checked;
  let visible = 0;
  let selected = 0;
  const rows = document.querySelectorAll('.participation-row');
  for (const row of rows) {
    const checked = row.querySelector('.member').checked;
    const name = row.querySelector('.member-choice').textContent.toLocaleLowerCase('ru');
    row.hidden = !name.includes(search) || (selectedOnly && !checked);
    if (!row.hidden) visible++;
    if (checked) selected++;
  }
  const empty = document.getElementById('no-participants');
  empty.hidden = visible > 0;
  if (!empty.hidden) empty.textContent = selectedOnly && !search
    ? 'Пока никто не выбран.'
    : 'Участники по этому запросу не найдены.';

  const select = document.getElementById('select-members');
  select.hidden = selectedOnly;
  select.disabled = visible === 0;
  select.textContent = search ? 'Выбрать найденных' : 'Выбрать всех';
  document.getElementById('clear-members').disabled = selected === 0;
  const count = document.getElementById('selected-count');
  const countText = 'Выбрано ' + selected + ' из ' + rows.length;
  if (count.textContent !== countText) count.textContent = countText;
}

function revealInvalidParticipation(input) {
  if (!input.closest('.participation-row').hidden) return;
  document.getElementById('member-search').value = '';
  filterParticipants();
}

function selectMembers(selected) {
  const members = selected ? '.participation-row:not([hidden]) .member' : '.member';
  document.querySelectorAll(members).forEach(input => input.checked = selected);
  syncParticipation();
}

function resetParticipation(button) {
  const fields = button.closest('.participation-fields');
  const role = fields.querySelector('.participation-role');
  role.value = 'Участник';
  fields.querySelector('.custom-role').value = '';
  syncRole(role);
  const score = fields.querySelector('.participation-points');
  score.value = score.dataset.default;
  markParticipationEdit(score);
}

function saveClubEvent(ev) {
  ev.preventDefault();
  const t = formType();
  const startDate = document.getElementById('edate').value;
  const period = document.getElementById('event-period').checked;
  const date = period ? document.getElementById('event-end').value : startDate;
  const title = document.getElementById('etitle').value.trim();
  const custom = t.id === 'custom';
  const selected = [...ev.target.querySelectorAll('.member:checked')];
  if (!title) return alert('Введите название');
  if (!selected.length) return alert('Выберите участников');
  if (selected.some(input => day(startDate, user(Number(input.value)).joined) < 0)) {
    return alert('Дата события раньше вступления одного из участников');
  }
  const participantsRows = selected.map(input => input.closest('.participation-row'));
  const blankRole = participantsRows.map(row => row.querySelector('.custom-role'))
    .find(input => !input.disabled && !input.value.trim());
  if (blankRole) {
    revealInvalidParticipation(blankRole);
    blankRole.focus();
    return alert('Введите название своей роли');
  }
  const participants = selected.map(input => {
    const row = input.closest('.participation-row');
    const proposedPoints = row.querySelector('.participation-points').valueAsNumber;
    const role = row.querySelector('.participation-role').value;
    return {
      id: Number(input.value),
      role: role === 'custom' ? row.querySelector('.custom-role').value.trim() : role,
      comment: row.querySelector('.participation-note-input').value.trim(),
      proposedPoints,
      points: null,
    };
  });

  const e = {
    id: s.next++, type: t.id, cat: t.cat, title, date,
    ...(period ? {startDate} : {}),
    ...(t.id === 'sport-trip' ? {difficulty: Number(document.getElementById('sport-trip-category').value)} : {}),
    points: Number(basePoints(t)), version: s.rules.version,
    status: 'pending',
    participants, votes: [],
    desc: document.getElementById('edesc').value,
  };
  s.events.push(e);
  const breakdown = participants.map(p => participationSummary(e, p));
  audit('Создание события', e.title + ' · базовые баллы ' + fmt(e.points) + '\n' + breakdown.join('\n'));
  go('approve');
}


const adminIds = ['admin', 'admin2', 'admin3'];
const choiceLabels = {yes: 'За', no: 'Против'};

function approvalBallots(e) {
  return e.votes.filter(v => adminIds.includes(v.admin));
}

function approvalProgress(e) {
  const ballots = approvalBallots(e);
  return adminIds.map(admin => {
    const choice = ballots.find(v => v.admin === admin)?.choice;
    return ' <span>' + roleNames[admin] + ' · ' + (choiceLabels[choice] ?? 'Ожидается голос') + '</span>';
  }).join('');
}

function approve() {
  const pending = s.events.filter(e => e.status === 'pending');
  const decisions = s.events.filter(e => e.votes.length && e.status !== 'pending');
  return `<div class="card"><h2>Согласование</h2>
    <p>Два голоса «За» утверждают событие и предложенные баллы. Два голоса «Против» отклоняют заявку.</p></div>
    ${pending.length ? pending.map(e => `<div class="card">
      <h3>${eventTitle(e)}</h3><p>${eventDateLabel(e)}${e.desc ? ' · ' + esc(e.desc) : ''}</p>
      <div class="approval-progress">${approvalProgress(e)}</div>
      <div class="participation-list">${e.participants.map(p => `<div class="review-participation">
        <div><strong>${esc(user(p.id)?.name)}</strong><small>${esc(participationRole(e, p))}</small>${participationComment(p)}</div>
        <div>${fmt(p.proposedPoints ?? p.points)} балл.</div>
      </div>`).join('')}</div>
      ${approvalBallots(e).some(v => v.admin === demoRole)
        ? '<p class="muted">Ваш голос учтён. Ожидается решение остальных администраторов.</p>'
        : `<div class="row review-actions"><button type="button" class="primary" onclick="castApprovalVote(${e.id},'yes')">За</button>
          <button type="button" onclick="castApprovalVote(${e.id},'no')">Против</button></div>`}
    </div>`).join('') : '<div class="card">Нет заявок на согласовании.</div>'}
    <div class="card"><h3>Завершённые решения</h3>
      ${decisions.map(e => `<details><summary>${eventTitle(e)} · ${eventDateLabel(e)} · ${e.status === 'approved' ? 'Подтверждено' : e.status === 'void' ? 'Аннулировано' : 'Отклонено'}</summary>
        <ul>${e.participants.map(p => `<li>${esc(user(p.id)?.name)} · ${esc(participationRole(e, p))} · ${pointsBreakdown(e, p)}${participationComment(p)}</li>`).join('')}</ul>
        ${e.votes.map(v => v.admin
          ? `<p><b>${roleNames[v.admin]}</b> · ${choiceLabels[v.choice]}</p>`
          : `<p><b>${esc(v.reviewer)}</b> · ${e.participants.map(p => esc(user(p.id)?.name) + ' ' + fmt(v.scores?.[p.id] ?? v.points)).join(', ')}<br>${esc(v.reason)}</p>`).join('')}
      </details>`).join('') || 'Пока нет решений.'}</div>`;
}

function castApprovalVote(id, choice) {
  if (!adminIds.includes(demoRole) || (choice !== 'yes' && choice !== 'no')) return;
  const e = s.events.find(e => e.id === id);
  if (e?.status !== 'pending') return;
  const ballots = approvalBallots(e);
  if (ballots.some(v => v.admin === demoRole)) return;

  e.votes.push({admin: demoRole, choice});
  const hasMajority = ballots.some(v => v.choice === choice);
  if (hasMajority) {
    e.status = choice === 'yes' ? 'approved' : 'rejected';
    if (e.status === 'approved') {
      for (const p of e.participants) p.points = p.proposedPoints ?? p.points;
    }
  }
  audit('Голос администратора', e.title + ' · ' + roleNames[demoRole] + ' · ' + choiceLabels[choice] +
    (hasMajority ? ' · ' + (choice === 'yes' ? 'Событие утверждено' : 'Событие отклонено') : ''));
  render();
}
