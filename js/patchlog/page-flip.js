/* Realistic curled-page book reader adapted from page-flip.html for Patch Log.
   Supports a closed front cover (optional), double-page spreads on wide viewports,
   single-page mode on narrow viewports, direct jumps by diary date, pointer drag/peek,
   reduced-motion fallbacks, and live theme/font/language updates. */

const PAGE_W = 539;
const PAGE_H = 718;
const BOARD_PAD = 7;
const SINGLE_PEEK = 80;
const LINE_H = 31.09375;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function buildRules(fill = 'rgba(38,36,30,0.32)') {
  return 'url("data:image/svg+xml,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="437" height="592" fill="${fill}">` +
    Array.from({ length: 20 }, (_, i) => `<rect y="${i * LINE_H}" width="437" height="1"/>`).join('') +
    '</svg>') + '")';
}

function buildGrain(r = 0.45, g = 0.38, b = 0.22, k1 = 0.24, b1 = -0.07, k2 = 0.12, b2 = -0.04) {
  const noise = (id, freq, k, off) => `<filter id="${id}" x="0" y="0" width="100%" height="100%">` +
    `<feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" stitchTiles="stitch"/>` +
    `<feColorMatrix values="0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} ${k} 0 0 0 ${off}"/></filter>` +
    `<rect width="100%" height="100%" filter="url(#${id})"/>`;
  return 'url("data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260">' +
    noise('a', 0.75, k1, b1) + noise('b', 0.035, k2, b2) + '</svg>') + '")';
}

function makePageEl() {
  const el = document.createElement('div');
  el.className = 'pf-page';
  el.innerHTML = '<div class="pf-body"></div><div class="pf-cover-slot" hidden></div><div class="pf-shade"></div>';
  return el;
}

export class PageFlip {
  constructor(root, {
    chapters = [],
    cover = null,
    endpaper = '',
    onChange,
    onRender,
    minPages = 8,
    keyboard = true,
    label = '',
  } = {}) {
    this.root = root;
    this.chapters = chapters;
    this.coverMarkup = cover;
    this.endpaperMarkup = endpaper;
    this.onChange = onChange;
    this.onRender = onRender;
    this.minPages = minPages;
    this.keyboard = keyboard;

    this.k = 0;
    this.activeDate = null;
    this.hasPlaced = false;
    this.turn = null;
    this.pages = [];
    this.slots = [];
    this.single = false;
    this.W = PAGE_W;
    this.H = PAGE_H;
    this.spine = PAGE_W;
    this.step = 2;
    this.scale = 1;
    this.shift = 0;
    this.raf = 0;
    this.destroyed = false;
    this.reduced = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    if (label) root.setAttribute('aria-label', label);
    root.setAttribute('tabindex', '0');

    const book = this.book = document.createElement('div');
    book.className = 'pf-book';

    const clip = this.clip = document.createElement('div');
    clip.className = 'pf-clip';
    const stage = this.stage = document.createElement('div');
    stage.className = 'pf-stage';
    clip.append(stage);

    this.boardLeft = document.createElement('div');
    this.boardLeft.className = 'pf-board left';
    this.boardLeft.setAttribute('aria-hidden', 'true');
    this.boardRight = document.createElement('div');
    this.boardRight.className = 'pf-board right';
    this.boardRight.setAttribute('aria-hidden', 'true');

    this.left = makePageEl();
    this.under = makePageEl();
    this.front = makePageEl();
    this.flap = makePageEl();
    this.wrap = document.createElement('div');
    this.wrap.className = 'pf-wrap';
    this.wrap.append(this.flap);
    this.edge = null;
    this.strip = null;

    this.measure = makePageEl();
    this.measure.style.visibility = 'hidden';
    this.measure.setAttribute('aria-hidden', 'true');

    stage.append(this.boardLeft, this.boardRight, this.left, this.under, this.front, this.wrap);
    book.append(this.measure, clip);

    const rulesDay = buildRules('rgba(38,36,30,0.32)');
    const rulesNight = buildRules('rgba(212,198,172,0.095)');
    const rulesHorror = buildRules('rgba(212,184,180,0.095)');
    const grainDay = buildGrain();
    const grainNight = buildGrain(0.72, 0.67, 0.58, 0.08, -0.025, 0.045, -0.015);
    book.style.setProperty('--rule-l', rulesDay);
    book.style.setProperty('--rule-r', rulesDay);
    book.style.setProperty('--rule-day', rulesDay);
    book.style.setProperty('--rule-night', rulesNight);
    book.style.setProperty('--rule-horror', rulesHorror);
    book.style.setProperty('--grain', grainDay);
    book.style.setProperty('--grain-day', grainDay);
    book.style.setProperty('--grain-night', grainNight);
    root.append(book);

    this.bind();
    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(root);
    this.layout();
  }

  get hasCover() {
    return this.coverMarkup !== null && this.coverMarkup !== undefined;
  }

  get boardPad() {
    return this.hasCover ? BOARD_PAD : 0;
  }

  sizePage(el, isBoard, side) {
    const pad = isBoard ? this.boardPad : 0;
    const w = this.W + pad;
    const h = this.H + pad * 2;
    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.style.top = pad ? `${-pad}px` : '0px';
    if (el === this.flap) {
      el.style.left = '0';
    } else if (el === this.left) {
      el.style.left = `${this.spine - w}px`;
      el.style.clipPath = this.single ? `inset(0 0 0 ${w - this.spine}px)` : '';
    } else {
      el.style.left = `${this.spine}px`;
    }
  }

  syncBoards({ closed = false, coverTurn = false } = {}) {
    if (!this.hasCover) {
      this.boardLeft.style.display = 'none';
      this.boardRight.style.display = 'none';
      return;
    }
    const showRight = !closed || coverTurn;
    const showLeft = !closed && !coverTurn && !this.left.classList.contains('is-endpaper');
    this.boardLeft.style.display = showLeft ? '' : 'none';
    this.boardRight.style.display = showRight ? '' : 'none';
  }

  /* ---------- Layout & Pagination ---------- */
  layout() {
    if (this.destroyed) return;
    const cw = this.root.clientWidth - 16;
    const ch = this.root.clientHeight - 24;
    if (cw <= 0 || ch <= 0) return;

    const prevDate = this.activeDate;
    const prevWasCover = this.isCover();
    const prevSingle = this.single;
    this.finish({ silent: true });

    this.single = cw < 620;
    this.W = PAGE_W;
    this.H = PAGE_H;
    this.spine = this.single ? SINGLE_PEEK : this.W;
    this.step = this.single ? 1 : 2;

    const pad = this.boardPad;
    const outerW = this.single ? (this.spine + this.W + pad) : (this.spine + this.W + pad * 2);
    const outerH = this.H + pad * 2;
    this.scale = Math.min(cw / outerW, ch / outerH);
    this.book.style.width = `${this.spine + this.W}px`;
    this.book.style.height = `${this.H}px`;
    const bw = this.W + pad;
    const bh = this.H + pad * 2;
    for (const [board, leftPos, clip] of [
      [this.boardLeft, this.spine - bw, this.single ? `inset(0 0 0 ${bw - this.spine}px)` : ''],
      [this.boardRight, this.spine, ''],
    ]) {
      board.style.width = `${bw}px`;
      board.style.height = `${bh}px`;
      board.style.top = pad ? `${-pad}px` : '0px';
      board.style.left = `${leftPos}px`;
      board.style.clipPath = clip;
    }
    for (const el of [this.left, this.under, this.front, this.flap, this.measure, this.wrap]) {
      el.style.width = `${this.W}px`;
      el.style.height = `${this.H}px`;
      el.style.top = '0px';
      el.style.left = `${el === this.left ? this.spine - this.W : this.spine}px`;
    }
    this.left.style.clipPath = this.single ? `inset(0 0 0 ${this.W - this.spine}px)` : '';
    this.flap.style.left = '0';
    this.wrap.style.left = `${this.spine}px`;

    const needsPaginate = !this.pages.length;
    if (needsPaginate) {
      this.paginate();
      this.buildSlots();
    } else if (prevSingle !== this.single) {
      this.buildSlots();
    }

    if (this.hasPlaced) {
      if (this.hasCover && (prevWasCover || prevDate === null)) {
        this.k = 0;
        this.activeDate = null;
      } else if (prevDate) {
        const idx = this.firstSlotForDate(prevDate);
        if (idx >= 0) {
          this.k = idx - (idx % this.step);
          this.activeDate = prevDate;
        }
      }
    }
    this.k = this.clampSpread(this.k);
    this.shift = this.restShift(this.k);
    this.applyBookTransform();
    this.render({ notify: false });
  }

  /** Paginate chapters with diary writing rules:
      1. Line 1 of any page never holds body text (only a date heading, else blank).
      2. When >= 3 blank lines remain after an entry, leave 1 blank line, then the next
         entry's date, then its body immediately on the following line.
      3. Otherwise start the next entry on a fresh page with its date on line 1. */
  paginate() {
    const box = this.measure.querySelector('.pf-body');
    const over = () => box.scrollHeight > box.clientHeight + 1;
    this.pages = [];
    let pageDates = [];
    let pageStartDates = [];

    const flush = () => {
      const hasBodyOrHeading = [...box.children].some(el => !el.classList.contains('pf-gap'));
      if (hasBodyOrHeading) {
        this.pages.push({
          kind: 'page',
          date: pageStartDates[0] ?? pageDates[0] ?? null,
          dates: [...pageDates],
          startDates: [...pageStartDates],
          html: box.innerHTML,
        });
      }
      box.innerHTML = '';
      pageDates = [];
      pageStartDates = [];
    };
    const add = (tag, text, className = '') => {
      const el = document.createElement(tag);
      if (className) el.className = className;
      el.textContent = text;
      box.append(el);
      return el;
    };
    const addGap = () => {
      const el = add('p', '', 'pf-gap');
      el.setAttribute('aria-hidden', 'true');
      return el;
    };
    const addHeading = chapter => {
      const el = add('h2', chapter.title);
      if (chapter.date) el.dataset.date = chapter.date;
      return el;
    };
    const trackDate = (date, isStart = false) => {
      if (!date) return;
      if (!pageDates.includes(date)) pageDates.push(date);
      if (isStart && !pageStartDates.includes(date)) pageStartDates.push(date);
    };
    const hasNonGapContent = (ignoreEl = null) =>
      [...box.children].some(el => el !== ignoreEl && !el.classList.contains('pf-gap'));
    const startContinuation = date => {
      addGap();
      trackDate(date, false);
    };

    for (const chapter of this.chapters) {
      let gapEl = null;
      let headingEl = null;
      const firstText = (chapter.paragraphs || []).find(Boolean) || '';

      if (chapter.title) {
        if (hasNonGapContent()) {
          gapEl = addGap();
          headingEl = addHeading(chapter);
          const probe = add('p', firstText.slice(0, 1) || '字');
          if (over()) {
            probe.remove();
            headingEl.remove();
            gapEl.remove();
            gapEl = null;
            flush();
            headingEl = addHeading(chapter);
          } else {
            probe.remove();
          }
        } else {
          box.innerHTML = '';
          headingEl = addHeading(chapter);
        }
        trackDate(chapter.date, true);
      } else if (!box.childNodes.length) {
        startContinuation(chapter.date);
      } else {
        trackDate(chapter.date, false);
      }

      let afterHeading = Boolean(headingEl);
      for (const para of chapter.paragraphs || []) {
        if (!para) {
          if (hasNonGapContent()) {
            const gap = addGap();
            if (over()) {
              gap.remove();
              flush();
              startContinuation(chapter.date);
            }
          }
          continue;
        }
        let rest = para;
        let cont = false;
        while (rest) {
          const el = add('p', rest, cont ? 'cont' : '');
          if (!over()) {
            afterHeading = false;
            break;
          }
          let lo = 0;
          let hi = rest.length;
          while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            el.textContent = rest.slice(0, mid);
            if (over()) hi = mid - 1;
            else lo = mid;
          }
          // Avoid leading punctuation or mid-word Latin splits.
          while (lo > 1 && (/[，。！？、；：”’）》….,!?;:]/.test(rest[lo] || '') ||
                 /[A-Za-z]{2}/.test(rest.slice(lo - 1, lo + 1)))) lo--;
          if (!lo && afterHeading && gapEl) {
            // Never strand a mid-page date heading without its first body line.
            el.remove();
            headingEl.remove();
            gapEl.remove();
            gapEl = null;
            flush();
            headingEl = addHeading(chapter);
            trackDate(chapter.date, true);
            continue;
          }
          if (!lo && !hasNonGapContent(el)) lo = 1;
          if (lo) {
            el.textContent = rest.slice(0, lo);
            rest = rest.slice(lo);
            cont = true;
            afterHeading = false;
          } else {
            el.remove();
          }
          flush();
          startContinuation(chapter.date);
        }
      }
    }
    flush();

    const targetLen = this.hasCover ? Math.max(this.pages.length, 1) : Math.max(this.pages.length, this.minPages);
    while (this.pages.length < targetLen) {
      this.pages.push({ kind: 'page', date: null, dates: [], startDates: [], html: '' });
    }
  }

  buildSlots() {
    if (this.hasCover) {
      if (this.single) {
        this.slots = [
          { kind: 'cover', date: null },
          ...this.pages,
        ];
      } else {
        this.slots = [
          { kind: 'blank', date: null },
          { kind: 'cover', date: null },
          { kind: 'endpaper', date: null },
          ...this.pages,
        ];
      }
    } else {
      this.slots = [...this.pages];
      if (!this.single && this.slots.length % 2 !== 0) {
        this.slots.push({ kind: 'page', date: null, html: '' });
      }
    }
  }

  slotAt(index) {
    if (index < 0 || index >= this.slots.length) return { kind: 'page', date: null, html: '' };
    return this.slots[index];
  }

  clampSpread(k) {
    if (!this.slots.length) return 0;
    const maxK = Math.max(0, this.slots.length - 1);
    const clamped = clamp(k, 0, maxK);
    return clamped - (clamped % this.step);
  }

  leftSlotFor(k) {
    if (!this.single) return this.slotAt(k);
    if (k <= 0) return null;
    if (this.hasCover && k === 1) return { kind: 'endpaper', date: null };
    return { kind: 'page', date: null, html: '' };
  }

  restShift(k) {
    return this.hasCover && k === 0 ? -this.spine / 2 : 0;
  }

  applyBookTransform() {
    this.book.style.transform = `translateX(${this.shift * this.scale}px) scale(${this.scale})`;
  }

  firstSlotForDate(date) {
    if (!date) return -1;
    const started = this.slots.findIndex(slot => slot.kind === 'page' && slot.startDates?.includes(date));
    if (started >= 0) return started;
    return this.slots.findIndex(slot => slot.kind === 'page' && (slot.dates?.includes(date) || slot.date === date));
  }

  defaultDateForSpread(k) {
    if (this.hasCover && k === 0) return null;
    const start = k;
    const end = Math.min(this.slots.length, k + this.step);
    for (let i = start; i < end; i++) {
      const slot = this.slots[i];
      if (slot.kind === 'page' && (slot.startDates?.[0] || slot.date)) {
        return slot.startDates?.[0] || slot.date;
      }
    }
    for (let i = start - 1; i >= 0; i--) {
      const slot = this.slots[i];
      if (slot.kind === 'page' && (slot.startDates?.[0] || slot.date)) {
        return slot.startDates?.[0] || slot.date;
      }
    }
    return null;
  }

  setSlot(el, slot, side) {
    const body = el.querySelector('.pf-body');
    const coverSlot = el.querySelector('.pf-cover-slot');
    if (slot.kind === 'cover') {
      el.className = `pf-page ${side} is-cover`;
      this.sizePage(el, true, side);
      body.innerHTML = '';
      body.hidden = true;
      coverSlot.innerHTML = this.coverMarkup || '';
      coverSlot.hidden = false;
    } else if (slot.kind === 'endpaper') {
      el.className = `pf-page ${side} is-endpaper`;
      this.sizePage(el, true, side);
      body.innerHTML = '';
      body.hidden = true;
      // Only the 3D flipping flap ever displays the static endpaper ghost; resting `this.left` sits under the live sheet.
      coverSlot.innerHTML = el === this.flap ? (this.endpaperMarkup || '') : '';
      coverSlot.hidden = el !== this.flap;
    } else {
      el.className = `pf-page ${side}`;
      this.sizePage(el, false, side);
      coverSlot.innerHTML = '';
      coverSlot.hidden = true;
      body.hidden = false;
      body.innerHTML = slot.html || '';
    }
  }

  render({ notify = true } = {}) {
    if (!this.slots.length) return;
    for (const el of [this.front, this.flap]) {
      el.style.filter = '';
      el.style.visibility = '';
    }
    this.front.style.display = '';
    this.front.style.transform = '';
    this.wrap.style.opacity = '';
    this.wrap.style.visibility = '';
    this.root.classList.remove('pv-cover-turn');
    if (this.edge) {
      this.edge.style.display = 'none';
      this.edge.style.opacity = '';
    }
    if (this.strip) this.strip.style.display = 'none';

    const closed = this.hasCover && this.k === 0;
    const leftSlot = closed ? null : this.leftSlotFor(this.k);
    this.left.style.display = leftSlot ? '' : 'none';
    if (leftSlot) this.setSlot(this.left, leftSlot, 'left');
    else this.left.className = 'pf-page left';
    this.setSlot(this.front, this.slotAt(this.single ? this.k : this.k + 1), 'right');
    this.front.style.clipPath = 'none';
    this.under.style.display = 'none';
    this.wrap.style.display = 'none';
    this.syncBoards({ closed, coverTurn: false });
    this.shade(this.front);
    this.shade(this.under);
    this.shade(this.flap);

    this.root.dataset.state = closed ? 'cover' : 'open';
    this.root.dataset.mode = this.single ? 'single' : 'spread';
    this.shift = this.restShift(this.k);
    this.applyBookTransform();

    if (notify) {
      this.onChange?.(this.k, this.slots.length, {
        date: this.current(),
        isCover: closed,
        single: this.single,
      });
    }
    this.onRender?.();
  }

  /* ---------- Turning physics ---------- */
  begin(dir, cy) {
    if (this.hasCover && dir < 0 && this.k === 0) return false;
    const toK = dir > 0 ? this.k + this.step : this.k - this.step;
    if (toK < 0 || toK >= this.slots.length) return false;
    return this.beginJump(toK, cy, null);
  }

  beginJump(targetK, cy, targetDate) {
    targetK = this.clampSpread(targetK);
    if (targetK === this.k) return false;
    const dir = targetK > this.k ? 1 : -1;
    const fromK = this.k;
    const toK = targetK;
    const isCoverTurn = this.hasCover && Math.min(fromK, toK) === 0;
    const singleBack = isCoverTurn
      ? { kind: 'endpaper', date: null }
      : { kind: 'page', date: null, html: '' };

    if (dir > 0) {
      const leftSlot = (this.hasCover && fromK === 0) ? null : this.leftSlotFor(fromK);
      this.left.style.display = leftSlot ? '' : 'none';
      if (leftSlot) this.setSlot(this.left, leftSlot, 'left');
      else this.left.className = 'pf-page left';
      this.setSlot(this.front, this.slotAt(this.single ? fromK : fromK + 1), 'right');
      this.setSlot(this.flap, this.single ? singleBack : this.slotAt(toK), this.single ? 'back' : 'left');
      this.setSlot(this.under, this.slotAt(this.single ? toK : toK + 1), 'right');
    } else {
      const leftSlot = (this.hasCover && toK === 0) ? null : this.leftSlotFor(toK);
      this.left.style.display = leftSlot ? '' : 'none';
      if (leftSlot) this.setSlot(this.left, leftSlot, 'left');
      else this.left.className = 'pf-page left';
      this.setSlot(this.front, this.slotAt(this.single ? toK : toK + 1), 'right');
      this.setSlot(this.flap, this.single ? singleBack : this.slotAt(fromK), this.single ? 'back' : 'left');
      this.setSlot(this.under, this.slotAt(this.single ? fromK : fromK + 1), 'right');
    }

    this.syncBoards({ closed: false, coverTurn: isCoverTurn });
    this.under.style.display = '';
    this.wrap.style.display = '';
    this.root.classList.add('is-turning');
    const corner = [dir * this.W, cy];
    this.turn = {
      fromK,
      toK,
      dir,
      cy,
      cur: corner,
      target: corner,
      mode: 'peek',
      fromDate: this.activeDate,
      toDate: targetDate !== null && targetDate !== undefined ? targetDate : this.defaultDateForSpread(toK),
      touchesCover: this.hasCover && (fromK === 0 || toK === 0),
    };
    this.draw();
    this.onRender?.();
    this.loop();
    return true;
  }

  loop() {
    cancelAnimationFrame(this.raf);
    let last = performance.now();
    const tick = now => {
      const t = this.turn;
      if (!t || this.destroyed) return;
      const dt = Math.max(0, now - last);
      last = now;
      if (t.mode === 'auto') {
        const p = Math.min(1, Math.max(0, (now - t.t0) / t.dur));
        const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        const lift = t.lift * Math.sin(Math.PI * e) * (t.cy ? -1 : 1);
        t.cur = [
          t.from[0] + (t.to[0] - t.from[0]) * e,
          t.from[1] + (t.to[1] - t.from[1]) * e + lift,
        ];
        if (p === 1) {
          this.finish();
          return;
        }
      } else {
        const a = 1 - Math.exp(-dt / 40);
        t.cur = t.cur.map((v, i) => v + (t.target[i] - v) * a);
      }
      this.draw();
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  animate(endX, lift = 0) {
    const t = this.turn;
    if (!t) return;
    const dist = Math.abs(endX - t.cur[0]) / (2 * this.W);
    Object.assign(t, {
      mode: 'auto',
      from: t.cur,
      to: [endX, t.cy],
      t0: performance.now(),
      lift,
      dur: this.reduced ? 1 : 260 + 540 * dist,
    });
    this.loop();
  }

  finish({ silent = false } = {}) {
    const t = this.turn;
    if (!t) return;
    cancelAnimationFrame(this.raf);
    const endX = t.mode === 'auto' ? t.to[0] : t.dir * this.W;
    const completed = endX * t.dir < 0;
    this.k = completed ? t.toK : t.fromK;
    this.activeDate = completed ? t.toDate : t.fromDate;
    this.turn = null;
    this.root.classList.remove('is-turning');
    this.render({ notify: !silent && completed });
  }

  drawCoverFlip() {
    const { W, H } = this;
    const pad = this.boardPad;
    const BW = W + pad;
    const BH = H + pad * 2;
    const t = this.turn;
    const o = clamp((W - t.cur[0]) / (2 * W), 0, 1);
    const deg = o * 180;
    const open = deg >= 90;
    if (t.touchesCover) {
      this.shift = -(this.spine / 2) * (1 - o);
      this.applyBookTransform();
    }
    const hinge = BW * 0.055;
    // After 90°, retract the hinge back to the spine so the opened endpaper aligns cleanly.
    const a = hinge * (1 - Math.max(0, (deg - 90) / 90));
    const maxDepth = BW * 0.008;
    const depthScale = Math.min(1, (180 - deg) / 25);
    const depth = maxDepth * depthScale;
    // Smoothly relax perspective over the final 70° of opening so the far left edge settles
    // monotonically into the resting endpaper instead of overshooting left and rebounding right.
    const relaxT = clamp((deg - 110) / 70, 0, 1);
    const relax = relaxT * relaxT * (3 - 2 * relaxT);
    const invP = (1 / (W * 7)) * (1 - relax);
    const persp = invP > 1e-5 ? `perspective(${Math.min(W * 60, Math.round(1 / invP))}px) ` : '';
    const turn = (x, y = BH / 2) =>
      `translateX(${x}px) translateY(${y}px) ${persp}rotateY(${-deg}deg) translateY(${-y}px)`;
    const dimAmt = 0.3 * Math.sin(o * Math.PI);

    if (!this.edge) {
      this.edge = document.createElement('div');
      this.edge.className = 'pv-edge';
      this.edge.setAttribute('aria-hidden', 'true');
      this.stage.append(this.edge);
    }
    if (!this.strip) {
      this.strip = this.front.cloneNode(true);
      this.strip.setAttribute('aria-hidden', 'true');
      this.strip.style.pointerEvents = 'none';
      this.stage.insertBefore(this.strip, this.front);
    }

    this.front.style.transformOrigin = '0 0';
    this.flap.style.transformOrigin = '0 0';
    this.front.style.clipPath = `inset(0 0 0 ${hinge}px)`;
    this.flap.style.clipPath = 'none';
    this.front.style.display = open ? 'none' : '';
    this.front.style.visibility = '';
    this.front.style.transform = `${turn(hinge)} translateX(${-hinge}px)`;

    // Keep the back endpaper & birch-grove ghost completely out of the render tree while deg < 90°,
    // so it can never bleed through the front cover when hovering or starting a cover flip.
    this.wrap.style.display = open ? '' : 'none';
    this.wrap.style.visibility = '';
    this.wrap.style.opacity = '';
    this.root.classList.toggle('pv-cover-turn', !this.single && open);
    this.flap.style.transform = `${turn(a)} translateZ(${-depth}px) scaleX(${(BW - a) / BW}) rotateY(180deg) translateX(${-BW}px)`;

    if (this.strip.style.display !== '') {
      Object.assign(this.strip.style, {
        display: '',
        left: this.front.style.left,
        top: this.front.style.top,
        width: `${BW}px`,
        height: `${BH}px`,
        visibility: '',
        transform: '',
        filter: '',
      });
    }
    this.strip.style.clipPath = `inset(0 ${BW - (open ? a : hinge)}px 0 0)`;
    this.shade(this.under);
    // Compositor-only black overlay matches filter:brightness(1 - dimAmt) without re-rasterizing cover/SVG filters.
    if (open) {
      this.shade(this.front);
      this.dimPage(this.flap, dimAmt);
    } else {
      this.dimPage(this.front, dimAmt);
      this.shade(this.flap);
    }
    const edgeInset = 26;
    if (this.edge.style.display !== 'block') {
      Object.assign(this.edge.style, {
        display: 'block',
        left: this.front.style.left || `${this.front.offsetLeft}px`,
        top: `${-pad + edgeInset}px`,
        width: `${maxDepth}px`,
        height: `${BH - edgeInset * 2}px`,
      });
    }
    const pivot = open ? a : hinge;
    const edgeAlpha = clamp(deg / 6, 0, 1) * clamp((180 - deg) / 10, 0, 1);
    this.edge.style.transform = `${turn(pivot, BH / 2 - edgeInset)} translateX(${BW - pivot - 0.5}px) rotateY(90deg) scaleX(${depthScale})`;
    this.edge.style.filter = `brightness(${1 - dimAmt})`;
    this.edge.style.opacity = String(edgeAlpha);
  }

  dimPage(el, amount) {
    const s = el.querySelector('.pf-shade');
    if (amount <= 0.002) {
      if (s.style.display !== 'none') s.style.display = 'none';
      return;
    }
    if (s.dataset.mode !== 'dim') {
      s.dataset.mode = 'dim';
      Object.assign(s.style, {
        width: '100%',
        height: '100%',
        background: '#000',
        transform: 'none',
      });
    }
    if (s.style.display !== 'block') s.style.display = 'block';
    s.style.opacity = String(amount);
  }

  draw() {
    const t = this.turn;
    if (this.hasCover && Math.min(t.fromK, t.toK) === 0) {
      this.drawCoverFlip();
      return;
    }
    this.front.style.display = '';
    this.root.classList.remove('pv-cover-turn');
    this.shade(this.front);
    const { W, H } = this;
    const cy = t.cy;
    let [x, y] = t.cur;

    // Paper cannot stretch: keep corner within spine endpoints' radii.
    for (const [sy, r] of [[cy, W], [H - cy, Math.hypot(W, H)]]) {
      const d = Math.hypot(x, y - sy);
      if (d > r) {
        x *= r / d;
        y = sy + (y - sy) * r / d;
      }
    }

    if (t.touchesCover) {
      const openFactor = clamp((W - x) / (2 * W), 0, 1);
      this.shift = -(this.spine / 2) * (1 - openFactor);
      this.applyBookTransform();
    }

    const dx = W - x;
    const dy = cy - y;
    const len = Math.hypot(dx, dy);
    if (len < 1) {
      this.front.style.clipPath = 'none';
      this.wrap.style.display = 'none';
      this.shade(this.under);
      return;
    }

    this.wrap.style.display = '';
    this.wrap.style.visibility = '';
    this.wrap.style.opacity = '';
    const nx = dx / len;
    const ny = dy / len;
    const mx = (W + x) / 2;
    const my = (cy + y) / 2;
    const side = p => (p[0] - mx) * nx + (p[1] - my) * ny;
    const cut = sign => {
      const rect = [[0, 0], [W, 0], [W, H], [0, H]];
      const out = [];
      rect.forEach((a, i) => {
        const b = rect[(i + 1) % 4];
        const da = side(a) * sign;
        const db = side(b) * sign;
        if (da >= 0) out.push(a);
        if (da * db < 0) {
          out.push([
            a[0] + (b[0] - a[0]) * da / (da - db),
            a[1] + (b[1] - a[1]) * da / (da - db),
          ]);
        }
      });
      return out;
    };
    const poly = pts => 'polygon(' + (pts.length ? pts.map(p => `${p[0]}px ${p[1]}px`).join() : '0 0,0 0,0 0') + ')';
    const folded = cut(1);
    const d = mx * nx + my * ny;
    this.front.style.clipPath = poly(cut(-1));
    this.flap.style.clipPath = poly(folded.map(p => [W - p[0], p[1]]));
    this.flap.style.transform = `matrix(${2 * nx * nx - 1},${2 * nx * ny},${-2 * nx * ny},${1 - 2 * ny * ny},` +
      `${(1 - 2 * nx * nx) * W + 2 * d * nx},${-2 * nx * ny * W + 2 * d * ny})`;

    const fade = Math.max(0, Math.min(1, len / 60, (x + W) / 80));
    const wide = Math.max(24, Math.min(len / 3, W * 0.3));
    this.shade(this.under, mx, my, Math.atan2(ny, nx), wide, fade,
      'var(--pf-curl-under, linear-gradient(to right,rgba(0,0,0,.34),transparent))');
    this.shade(this.flap, W - mx, my, Math.atan2(ny, -nx), wide, fade,
      'var(--pf-curl-flap, linear-gradient(to right,rgba(0,0,0,.2),rgba(255,255,255,.16) 22%,rgba(0,0,0,.05) 55%,transparent))');
  }

  shade(el, x, y, angle, width, opacity, background) {
    const s = el.querySelector('.pf-shade');
    if (x === undefined) {
      if (s.style.display !== 'none') s.style.display = 'none';
      return;
    }
    const maxW = this.W * 0.3;
    const h = this.H * 3;
    if (s.dataset.mode !== background) {
      s.dataset.mode = background;
      Object.assign(s.style, {
        width: `${maxW}px`,
        height: `${h}px`,
        background,
      });
    }
    if (s.style.display !== 'block') s.style.display = 'block';
    s.style.opacity = String(opacity);
    s.style.transform = `translate(${x}px,${y - h / 2}px) rotate(${angle}rad) scaleX(${width / maxW})`;
  }

  /* ---------- Public navigation & sync API ---------- */
  flip(dir, cy = this.H) {
    this.finish({ silent: true });
    if (!this.begin(dir, cy)) return;
    this.animate(-dir * this.W, this.H * 0.14);
  }

  next() { this.flip(1); }
  prev() { this.flip(-1); }

  goTo(i) {
    this.finish({ silent: true });
    if (!this.slots.length) return;
    const clamped = clamp(i, 0, this.slots.length - 1);
    this.k = clamped - (clamped % this.step);
    this.activeDate = this.defaultDateForSpread(this.k);
    this.hasPlaced = true;
    this.render({ notify: true });
  }

  place(target) {
    this.finish({ silent: true });
    if (!this.pages.length) this.paginate();
    this.buildSlots();
    this.hasPlaced = true;
    if (target === null && this.hasCover) {
      this.k = 0;
      this.activeDate = null;
    } else {
      const idx = this.firstSlotForDate(target);
      if (idx >= 0) {
        this.k = idx - (idx % this.step);
        this.activeDate = target;
      } else {
        this.k = this.hasCover ? 0 : 0;
        this.activeDate = this.defaultDateForSpread(this.k);
      }
    }
    this.render({ notify: false });
  }

  goToDate(target, { animate = true } = {}) {
    this.finish({ silent: true });
    if (!this.slots.length) {
      this.place(target);
      return;
    }
    if (target === null) {
      if (!this.hasCover) return;
      if (this.k === 0) {
        this.activeDate = null;
        return;
      }
      if (!animate || this.reduced) {
        this.k = 0;
        this.activeDate = null;
        this.render({ notify: true });
        return;
      }
      if (this.beginJump(0, this.H, null)) {
        this.animate(this.W, this.H * 0.14);
      }
      return;
    }
    const idx = this.firstSlotForDate(target);
    if (idx < 0) return;
    const targetK = idx - (idx % this.step);
    if (targetK === this.k) {
      const changed = this.activeDate !== target;
      this.activeDate = target;
      if (changed) {
        this.onChange?.(this.k, this.slots.length, {
          date: this.current(),
          isCover: false,
          single: this.single,
        });
      }
      return;
    }
    if (!animate || this.reduced) {
      this.k = targetK;
      this.activeDate = target;
      this.render({ notify: true });
      return;
    }
    const dir = targetK > this.k ? 1 : -1;
    if (this.beginJump(targetK, this.H, target)) {
      this.animate(-dir * this.W, this.H * 0.14);
    }
  }

  isCover() {
    return this.hasCover && this.k === 0;
  }

  current() {
    if (this.isCover()) return null;
    return this.activeDate ?? this.defaultDateForSpread(this.k);
  }

  busy() {
    return Boolean(this.turn);
  }

  setCover(markup) {
    this.coverMarkup = markup;
    if (this.strip) {
      this.strip.remove();
      this.strip = null;
    }
    if (this.isCover() && !this.turn) {
      this.setSlot(this.front, this.slotAt(this.single ? 0 : 1), 'right');
    }
  }

  setEndpaper(markup) {
    this.endpaperMarkup = markup;
  }

  setLabel(label) {
    if (label) this.root.setAttribute('aria-label', label);
  }

  setChapters(chapters) {
    this.chapters = chapters;
    const prevDate = this.current();
    const wasCover = this.isCover();
    this.finish({ silent: true });
    this.paginate();
    this.buildSlots();
    if (wasCover && this.hasCover) {
      this.k = 0;
      this.activeDate = null;
    } else if (prevDate) {
      const idx = this.firstSlotForDate(prevDate);
      if (idx >= 0) {
        this.k = idx - (idx % this.step);
        this.activeDate = prevDate;
      } else {
        this.k = this.clampSpread(this.k);
        this.activeDate = this.defaultDateForSpread(this.k);
      }
    }
    this.render({ notify: false });
  }

  /* ---------- Pointer & keyboard events ---------- */
  bind() {
    const book = this.book;
    let drag = null;

    const spineOrigin = () => {
      const rr = this.root.getBoundingClientRect();
      const centerX = rr.left + rr.width / 2;
      const centerY = rr.top + rr.height / 2;
      return {
        spineX: centerX + (this.shift + (this.spine - this.W) / 2) * this.scale,
        topY: centerY - (this.H / 2) * this.scale,
      };
    };

    const pos = (e, origin = spineOrigin()) => [
      (e.clientX - origin.spineX) / this.scale,
      (e.clientY - origin.topY) / this.scale,
    ];

    const follow = ([x, y]) => [
      this.single ? this.W - (2 * this.W * (this.W - x)) / (this.W + this.spine) : x,
      y,
    ];

    book.addEventListener('pointerdown', e => {
      if (e.button || drag) return;
      if (e.target.closest?.('button, a')) return;
      const origin = spineOrigin();
      const [x, y] = pos(e, origin);
      const closed = this.isCover();
      const dir = closed ? 1 : (x > (this.single ? this.W * 0.3 : 0) ? 1 : -1);
      const cy = y > this.H / 2 ? this.H : 0;
      if (this.turn?.mode === 'auto') this.finish({ silent: true });
      if (this.turn && (this.turn.dir !== dir || this.turn.cy !== cy)) this.finish({ silent: true });
      if (!this.turn && !this.begin(dir, cy)) return;
      book.setPointerCapture?.(e.pointerId);
      this.root.focus?.({ preventScroll: true });
      drag = {
        id: e.pointerId,
        x0: e.clientX,
        y0: e.clientY,
        x: e.clientX,
        time: e.timeStamp,
        v: 0,
        moved: false,
        origin,
      };
    });

    book.addEventListener('pointermove', e => {
      const t = this.turn;
      if (drag) {
        if (e.pointerId !== drag.id || !t) return;
        const p = pos(e, drag.origin);
        const dt = e.timeStamp - drag.time;
        if (dt > 0) drag.v = 0.6 * (e.clientX - drag.x) / dt + 0.4 * drag.v;
        drag.x = e.clientX;
        drag.time = e.timeStamp;
        drag.moved ||= Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6;
        if (drag.moved) {
          t.mode = 'drag';
          t.target = follow(p);
        }
        return;
      }
      if (e.pointerType !== 'mouse' || t?.mode === 'auto') return;
      const p = pos(e);
      const closed = this.isCover();
      const dir = closed ? 1 : (p[0] > 0 ? 1 : -1);
      const cy = p[1] > this.H / 2 ? this.H : 0;
      const cornerX = this.single ? this.W : dir * this.W;
      const near = Math.hypot(p[0] - cornerX, p[1] - cy) < 80 && !((this.single || closed) && dir < 0);
      if (near && (t || this.begin(dir, cy))) {
        this.turn.target = follow(p);
      } else if (t) {
        this.animate(t.dir * this.W);
      }
    });

    const release = e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { moved, time } = drag;
      const v = e.timeStamp - time > 90 ? 0 : drag.v;
      drag = null;
      const t = this.turn;
      if (!t) return;
      const cancelled = e.type === 'pointercancel';
      if (!moved) {
        this.animate((cancelled ? 1 : -1) * t.dir * this.W, cancelled ? 0 : this.H * 0.14);
        return;
      }
      const speed = -t.dir * v;
      const progress = t.dir * t.target[0];
      const go = !cancelled && (speed > 0.3 || (speed > -0.3 && progress < this.W * 0.3));
      this.animate((go ? -1 : 1) * t.dir * this.W);
    };

    book.addEventListener('pointerup', release);
    book.addEventListener('pointercancel', release);
    book.addEventListener('pointerleave', () => {
      if (!drag && this.turn?.mode === 'peek') this.animate(this.turn.dir * this.W);
    });

    if (this.keyboard) {
      this.onKey = e => {
        if (e.key === 'ArrowRight') { e.preventDefault(); this.next(); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); this.prev(); }
      };
      this.root.addEventListener('keydown', this.onKey);
    }
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.root.classList.remove('is-turning');
    this.edge?.remove();
    this.strip?.remove();
    if (this.onKey) this.root.removeEventListener('keydown', this.onKey);
    this.book.remove();
  }
}
