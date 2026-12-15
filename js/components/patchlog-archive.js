/* The left index, compact month jump and optional calendar all use the same sparse months. */
import { t } from '../core/i18n.js';
import { escapeHtml, icon } from '../core/dom.js';
import { formatDot, weekdayIndex } from '../lib/patchlog-index.js';

function monthLabel(month) {
  const zh = '一 二 三 四 五 六 七 八 九 十 十一 十二'.split(' ');
  const en = 'January February March April May June July August September October November December'.split(' ');
  return t(zh[month] + '月', en[month], (month + 1) + '월');
}

export function entryCount(n) {
  return t(`${n} 篇`, `${n} ${n === 1 ? 'entry' : 'entries'}`, `${n}편`);
}

export function weekday(date) {
  return t('星期一 星期二 星期三 星期四 星期五 星期六 星期日',
    'Monday Tuesday Wednesday Thursday Friday Saturday Sunday',
    '월요일 화요일 수요일 목요일 금요일 토요일 일요일').split(' ')[weekdayIndex(date)];
}

function monthOptions(months) {
  return months.map(({ year, month, dates }) => {
    const label = monthLabel(month);
    return `<option value="${dates[0]}">${escapeHtml(t(`${year} 年 ${label}`, `${label} ${year}`, `${year}년 ${label}`))}</option>`;
  }).join('');
}

function monthRow({ year, month, dates }) {
  // Preserve gaps between entries. Each mark represents one calendar day.
  const days = new Date(year, month + 1, 0).getDate();
  const marks = new Map(dates.map(date => [Number(date.slice(-2)), date]));
  let ticks = '';
  for (let i = 1; i <= days; i++) {
    ticks += marks.has(i) ? `<i data-light="${marks.get(i)}"></i>` : '<i></i>';
  }
  return `<button class="pl-month" data-jump="${dates[0]}" type="button"
      aria-label="${escapeHtml(monthLabel(month) + ' · ' + entryCount(dates.length))}">
    <span>${escapeHtml(monthLabel(month))}</span>
    <span class="pl-ticks" aria-hidden="true">${ticks}</span>
    <span class="pl-amount">${String(dates.length).padStart(2, '0')}</span>
  </button>`;
}

export function archiveMarkup(months) {
  const calendar = t('月历', 'Calendar', '달력');
  const byMonth = t('跳到月份', 'Jump to month', '월 선택');
  return `<nav class="pl-archive" aria-label="${byMonth}">
    <div class="pl-archive-head">
      <label class="pl-select pl-compact"><select aria-label="${byMonth}">${monthOptions(months)}</select>${icon('chevron-down')}</label>
      <span class="pl-year"></span>
      <button type="button" data-calendar aria-haspopup="dialog">${icon('calendar')}${calendar}</button>
    </div>
    <div class="pl-months"></div>
    <dialog class="pl-calendar" aria-label="${calendar}"></dialog>
  </nav>`;
}

function calendarMarkup(months, index, current) {
  const { year, month, dates } = months[index];
  const first = weekdayIndex(dates[0].slice(0, 8) + '01');
  const byDay = new Map(dates.map(date => [Number(date.slice(-2)), date]));
  const heads = t('一 二 三 四 五 六 日', 'Mo Tu We Th Fr Sa Su', '월 화 수 목 금 토 일');
  let cells = heads.split(' ').map(d => `<small>${d}</small>`).join('') + '<span></span>'.repeat(first);
  for (let d = 1; d <= new Date(year, month + 1, 0).getDate(); d++) {
    const date = byDay.get(d);
    cells += date
      ? `<button type="button" data-jump="${date}" aria-label="${formatDot(date)}" ${date === current ? 'aria-current="date"' : ''}>${d}</button>`
      : `<span>${d}</span>`;
  }
  return `<header>
      <label class="pl-select"><select aria-label="${t('月份', 'Month', '월')}">${monthOptions(months)}</select>${icon('chevron-down')}</label>
      <button type="button" data-step="1" aria-label="${t('更早月份', 'Earlier month', '이전 달')}" ${index === months.length - 1 ? 'disabled' : ''}>${icon('chevron-left')}</button>
      <button type="button" data-step="-1" aria-label="${t('更新月份', 'Later month', '다음 달')}" ${index === 0 ? 'disabled' : ''}>${icon('chevron-right')}</button>
      <button type="button" data-dismiss aria-label="${t('关闭', 'Close', '닫기')}">${icon('close')}</button>
    </header>
    <div class="pl-days">${cells}</div>`;
}

export function wireArchive(root, months, jump) {
  const list = root.querySelector('.pl-months');
  const compact = root.querySelector('.pl-compact select');
  const calendar = root.querySelector('dialog');
  const yearSlot = root.querySelector('.pl-year');
  const years = [...new Set(months.map(m => m.year))];
  let current;
  let selected;
  let calendarIndex;

  function showCalendar(index) {
    calendarIndex = index;
    const focus = document.activeElement?.dataset?.step;
    calendar.innerHTML = calendarMarkup(months, index, current);
    const select = calendar.querySelector('select');
    select.selectedIndex = index;
    select.onchange = () => showCalendar(select.selectedIndex);
    if (!calendar.open) calendar.showModal();
    (calendar.querySelector(`[data-step="${focus}"]:enabled`) || select).focus({ preventScroll: true });
  }

  root.querySelector('[data-calendar]').onclick = () => showCalendar(months.indexOf(selected));
  compact.onchange = () => jump(compact.value);
  calendar.onclick = event => {
    const button = event.target.closest('button');
    if (button?.dataset.step) showCalendar(calendarIndex + Number(button.dataset.step));
    if (button?.hasAttribute('data-dismiss')) calendar.close();
    if (event.target === calendar) {
      const bounds = calendar.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) calendar.close();
    }
  };
  root.onclick = event => {
    const target = event.target.closest('[data-jump]');
    if (!target) return;
    if (calendar.open) calendar.close();
    jump(target.dataset.jump);
  };

  return date => {
    if (date === current) return;
    current = date;
    const month = months.find(m => m.dates.includes(current));
    if (selected?.year !== month.year) {
      yearSlot.textContent = month.year;
      if (years.length > 1) {
        yearSlot.innerHTML = `<label class="pl-select"><select aria-label="${t('年份', 'Year', '연도')}">${years.map(year =>
          `<option ${year === month.year ? 'selected' : ''}>${year}</option>`).join('')}</select>${icon('chevron-down')}</label>`;
        yearSlot.querySelector('select').onchange = event => {
          jump(months.find(m => m.year === Number(event.target.value)).dates[0]);
        };
      }
      list.innerHTML = months.filter(m => m.year === month.year).map(monthRow).join('');
    }
    if (month !== selected) {
      selected = month;
      compact.value = month.dates[0];
      list.querySelector('[aria-current]')?.removeAttribute('aria-current');
      const active = list.querySelector(`[data-jump="${month.dates[0]}"]`);
      active.setAttribute('aria-current', 'true');
      if (active.offsetTop < list.scrollTop) list.scrollTop = active.offsetTop;
      if (active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight) {
        list.scrollTop = active.offsetTop + active.offsetHeight - list.clientHeight;
      }
    }
    list.querySelector('.is-lit')?.classList.remove('is-lit');
    list.querySelector(`[data-light="${current}"]`)?.classList.add('is-lit');
  };
}
