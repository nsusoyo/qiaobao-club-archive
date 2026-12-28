/* 《侨报》俱乐部 · 极简时间线
   - 按时间顺序渲染单元块（单元块内不放置任何图片）
   - 鼠标悬停单元块时打开浮层窗口，按需加载该文件夹的图片
   - 触屏 / 键盘操作时改为底部抽屉
*/
(function () {
  'use strict';

  var DATA = window.QIAOBAO_ARCHIVE;
  var timeline = document.getElementById('timeline');
  var page = document.getElementById('page');
  var preview = document.getElementById('preview');
  var backdrop = document.getElementById('backdrop');

  if (!timeline || !page || !preview || !backdrop) return;
  if (!DATA || !Array.isArray(DATA.units)) return;

  var units = DATA.units.slice().sort(function (a, b) {
    if (a.startDate !== b.startDate) return String(a.startDate).localeCompare(String(b.startDate));
    return (a.index || 0) - (b.index || 0);
  });

  var state = null;          // { unitId, mode: 'hover' | 'sheet', button, unit }
  var activeButton = null;
  var contentUnitId = null;
  var openTimer = 0;
  var closeTimer = 0;
  var lastPointerType = 'mouse';
  var fineHover = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;

  if (fineHover && !fineHover.matches) lastPointerType = 'touch';

  function el(tag, className) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    return node;
  }

  function countsOf(unit) {
    if (unit.counts && typeof unit.counts.total === 'number') {
      return {
        images: unit.counts.images || 0,
        videos: unit.counts.videos || 0,
        total: unit.counts.total
      };
    }
    var images = 0;
    var videos = 0;
    (unit.groups || []).forEach(function (group) {
      (group.items || []).forEach(function (item) {
        if (item.kind === 'video') videos += 1;
        else images += 1;
      });
    });
    return { images: images, videos: videos, total: images + videos };
  }

  function summaryOf(unit) {
    var counts = countsOf(unit);
    var parts = [];
    if (counts.images) parts.push(counts.images + ' 张影像');
    if (counts.videos) parts.push(counts.videos + ' 段视频');
    return parts.length ? parts.join(' · ') : '空文件夹';
  }

  function setActive(button) {
    if (activeButton && activeButton !== button) {
      activeButton.classList.remove('is-active');
      activeButton.setAttribute('aria-expanded', 'false');
    }
    activeButton = button;
    if (button) {
      button.classList.add('is-active');
      button.setAttribute('aria-expanded', 'true');
    }
  }

  /* ---------- 渲染单元块（纯文字，无图片） ---------- */

  units.forEach(function (unit) {
    var item = el('li', 'timeline__item');
    var button = el('button', 'unit');
    button.type = 'button';
    button.dataset.unitId = unit.id;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'preview');
    button.setAttribute('aria-expanded', 'false');

    var date = document.createElement('time');
    date.className = 'unit__date';
    date.dateTime = unit.startDate || '';
    date.textContent = unit.dateLabel || '';

    var node = el('span', 'unit__node');
    node.setAttribute('aria-hidden', 'true');

    var title = el('span', 'unit__title');
    title.textContent = unit.title || unit.folder || '';

    var arrow = el('span', 'unit__arrow');
    arrow.setAttribute('aria-hidden', 'true');

    button.append(date, node, title, arrow);
    item.append(button);
    timeline.append(item);

    button.addEventListener('pointerenter', function (event) {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      if (!fineHover || !fineHover.matches) return;
      if (state && state.mode === 'sheet') return;
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      openTimer = setTimeout(function () {
        openPopover(unit, button);
      }, 70);
    });

    button.addEventListener('pointerleave', function (event) {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      clearTimeout(openTimer);
      if (state && state.mode === 'hover') scheduleClose(150);
    });

    button.addEventListener('click', function (event) {
      if (event.detail === 0 || lastPointerType !== 'mouse' || !fineHover || !fineHover.matches) {
        openSheet(unit, button);
      }
    });
  });

  /* ---------- 文件夹内容 ---------- */

  function buildEmpty(unit) {
    var box = el('div', 'preview__empty');
    var title = el('p', 'preview__empty-title');
    title.textContent = '这个文件夹还是空的';
    var text = el('p', 'preview__empty-text');
    text.textContent = '「' + (unit.folder || '') + '」中暂无影像资料';
    box.append(title, text);
    return box;
  }

  function buildMedia(unit, item) {
    var link = el('a', 'media');
    link.href = item.src || '';
    link.target = '_blank';
    link.rel = 'noopener';
    link.setAttribute('aria-label', (item.kind === 'video' ? '播放视频：' : '查看影像：') + (unit.title || ''));

    var img = document.createElement('img');
    img.src = item.thumb || item.poster || item.src || '';
    img.alt = '';
    img.loading = 'eager';
    img.decoding = 'async';
    link.append(img);

    if (item.kind === 'video') {
      var badge = el('span', 'media__badge');
      badge.textContent = '视频';
      link.append(badge);
    }
    return link;
  }

  function renderPreview(unit) {
    preview.replaceChildren();

    var inner = el('div', 'preview__inner');

    var head = el('header', 'preview__head');
    var heading = el('div', 'preview__heading');
    var meta = el('p', 'preview__meta');
    meta.textContent = '文件夹：' + (unit.folder || '') + ' · ' + summaryOf(unit) +
      (unit.inferredDate ? ' · 推定日期' : '');
    var title = el('h2', 'preview__title');
    title.textContent = unit.title || '';
    heading.append(meta, title);

    var close = el('button', 'preview__close');
    close.type = 'button';
    close.textContent = '关闭';
    head.append(heading, close);

    var scroll = el('div', 'preview__scroll');
    var counts = countsOf(unit);

    if (counts.total === 0) {
      scroll.append(buildEmpty(unit));
    } else {
      var groups = Array.isArray(unit.groups) ? unit.groups : [];
      var showGroups = Boolean(unit.showGroupHeaders) && groups.length > 1;

      groups.forEach(function (group) {
        var items = group.items || [];
        if (!items.length) return;

        var section = el('section', 'preview__group');
        if (showGroups) {
          var groupTitle = el('h3', 'preview__group-title');
          groupTitle.textContent = group.label || '';
          section.append(groupTitle);
        }

        var grid = el('div', 'preview__grid');
        items.forEach(function (item) {
          grid.append(buildMedia(unit, item));
        });
        section.append(grid);
        scroll.append(section);
      });

      if (!scroll.childElementCount) scroll.append(buildEmpty(unit));
    }

    inner.append(head, scroll);
    preview.append(inner);
    preview.dataset.unitId = unit.id;
    preview.setAttribute('aria-label', (unit.title || '') + ' · 文件夹内容');
  }

  function ensureContent(unit) {
    if (contentUnitId === unit.id) return;
    renderPreview(unit);
    contentUnitId = unit.id;
  }

  /* ---------- 悬停浮层定位 ---------- */

  function positionPopover(button) {
    var vw = window.innerWidth || document.documentElement.clientWidth;
    var vh = window.innerHeight || document.documentElement.clientHeight;
    var rect = button.getBoundingClientRect();
    var edge = 16;
    var gap = 14;

    preview.style.left = '';
    preview.style.right = '';
    preview.style.top = '';
    preview.style.width = '';
    preview.style.removeProperty('--pop-max');

    if (vw >= 1100) {
      var width = Math.min(380, Math.max(340, Math.round(vw * 0.27)));
      preview.style.width = width + 'px';
      preview.style.right = '24px';
      preview.style.top = '0px';

      var height = preview.getBoundingClientRect().height;
      var maxTop = Math.max(edge, vh - height - edge);
      var top = Math.min(Math.max(rect.top - 10, edge), maxTop);
      preview.style.top = Math.round(top) + 'px';
      return;
    }

    var w = Math.min(380, Math.max(200, vw - edge * 2));
    preview.style.width = w + 'px';

    var below = vh - rect.bottom - gap - edge;
    var above = rect.top - gap - edge;
    var placeBelow = below >= above;
    var room = Math.max(placeBelow ? below : above, 140);
    preview.style.setProperty('--pop-max', Math.min(620, Math.max(140, room)) + 'px');
    preview.style.left = '0px';
    preview.style.top = '0px';

    var h = preview.getBoundingClientRect().height;
    var left = rect.left + rect.width / 2 - w / 2;
    left = Math.min(Math.max(left, edge), Math.max(edge, vw - w - edge));
    var topPos = placeBelow ? rect.bottom + gap : rect.top - gap - h;
    topPos = Math.min(Math.max(topPos, edge), Math.max(edge, vh - h - edge));

    preview.style.left = Math.round(left) + 'px';
    preview.style.top = Math.round(topPos) + 'px';
  }

  function openPopover(unit, button) {
    if (!unit || !button) return;
    if (state && state.mode === 'sheet') return;

    clearTimeout(closeTimer);

    var wasOpen = Boolean(state && state.mode === 'hover' && !preview.hidden);

    ensureContent(unit);
    setActive(button);
    state = { unitId: unit.id, mode: 'hover', button: button, unit: unit };

    preview.classList.remove('preview--sheet');
    preview.removeAttribute('aria-modal');

    if (!wasOpen) preview.classList.remove('is-open');
    preview.hidden = false;

    positionPopover(button);

    if (wasOpen) {
      preview.classList.add('is-open');
    } else {
      requestAnimationFrame(function () {
        if (state && state.mode === 'hover' && state.unitId === unit.id) {
          preview.classList.add('is-open');
        }
      });
    }
  }

  function scheduleClose(delay) {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(function () {
      if (state && state.mode === 'hover') closePreview();
    }, typeof delay === 'number' ? delay : 150);
  }

  /* ---------- 底部抽屉（触屏 / 键盘） ---------- */

  function openSheet(unit, button) {
    if (!unit || !button) return;

    clearTimeout(openTimer);
    clearTimeout(closeTimer);

    ensureContent(unit);
    setActive(button);

    preview.style.left = '';
    preview.style.right = '';
    preview.style.top = '';
    preview.style.width = '';
    preview.style.removeProperty('--pop-max');

    preview.classList.remove('is-open');
    preview.classList.add('preview--sheet');
    preview.hidden = false;
    preview.setAttribute('aria-modal', 'true');

    state = { unitId: unit.id, mode: 'sheet', button: button, unit: unit };

    backdrop.hidden = false;
    page.inert = true;
    page.setAttribute('inert', '');
    page.setAttribute('aria-hidden', 'true');
    document.documentElement.classList.add('is-locked');

    var close = preview.querySelector('.preview__close');
    if (close) close.focus({ preventScroll: true });

    requestAnimationFrame(function () {
      if (!state || state.mode !== 'sheet' || state.unitId !== unit.id) return;
      backdrop.classList.add('is-open');
      preview.classList.add('is-open');
    });
  }

  function closePreview(options) {
    if (!state) return;

    var opts = options || {};
    var current = state;
    state = null;

    clearTimeout(openTimer);
    clearTimeout(closeTimer);

    setActive(null);

    preview.classList.remove('is-open');
    preview.classList.remove('preview--sheet');
    preview.hidden = true;
    preview.removeAttribute('aria-modal');
    preview.replaceChildren();
    preview.removeAttribute('data-unit-id');
    contentUnitId = null;

    backdrop.classList.remove('is-open');
    backdrop.hidden = true;

    page.inert = false;
    page.removeAttribute('inert');
    page.removeAttribute('aria-hidden');
    document.documentElement.classList.remove('is-locked');

    if (opts.restoreFocus && current.button && current.button.isConnected) {
      try {
        current.button.focus({ preventScroll: true });
      } catch (err) {
        current.button.focus();
      }
    }
  }

  /* ---------- 全局事件 ---------- */

  document.addEventListener('pointerdown', function (event) {
    lastPointerType = event.pointerType || 'mouse';
  }, true);

  preview.addEventListener('pointerenter', function (event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    if (state && state.mode === 'hover') clearTimeout(closeTimer);
  });

  preview.addEventListener('pointerleave', function (event) {
    if (event.pointerType && event.pointerType !== 'mouse') return;
    if (state && state.mode === 'hover') scheduleClose(150);
  });

  preview.addEventListener('click', function (event) {
    var target = event.target;
    var close = target && target.closest ? target.closest('.preview__close') : null;
    if (close) closePreview({ restoreFocus: true });
  });

  backdrop.addEventListener('click', function () {
    closePreview({ restoreFocus: true });
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && state) {
      event.preventDefault();
      closePreview({ restoreFocus: true });
    }
  });

  window.addEventListener('scroll', function (event) {
    if (!state || state.mode !== 'hover') return;
    if (event.target && event.target.nodeType && preview.contains(event.target)) return;
    closePreview();
  }, true);

  window.addEventListener('resize', function () {
    if (state && state.mode === 'hover') closePreview();
  });
})();
