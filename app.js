/**
 * 3D Print Studio
 * A simple image + print workspace that runs entirely in the browser.
 */
(() => {
  'use strict';

  // -------------------------------------------------------
  // DOM
  // -------------------------------------------------------
  const fileInput = document.getElementById('file-input');
  const dropzone = document.getElementById('dropzone');
  const imageList = document.getElementById('image-list');
  const imageCountBadge = document.getElementById('image-count-badge');
  const imageCountHint = document.getElementById('image-count-hint');
  const canvasArea = document.getElementById('canvas-area');
  const canvasEmpty = document.getElementById('canvas-empty');
  const paper = document.getElementById('paper');
  const paperShadow = document.getElementById('paper-shadow');
  const marginGuide = document.getElementById('margin-guide');
  const stageViewport = document.getElementById('stage-viewport');
  const stageMeta = document.getElementById('stage-meta');

  // Print/options controls
  const optPaper = document.getElementById('opt-paper');
  const optMargins = document.getElementById('opt-margins');
  const optFit = document.getElementById('opt-fit');
  const optShowMargins = document.getElementById('opt-show-margins');
  const optPrintBg = document.getElementById('opt-print-bg');
  const orientationInputs = Array.from(document.querySelectorAll('input[name="orientation"]'));

  // Selected image controls
  const optScale = document.getElementById('opt-scale');
  const optRotation = document.getElementById('opt-rotation');
  const optOpacity = document.getElementById('opt-opacity');
  const scaleReadout = document.getElementById('scale-readout');
  const rotationReadout = document.getElementById('rotation-readout');
  const opacityReadout = document.getElementById('opacity-readout');
  const selectionPill = document.getElementById('selection-pill');
  const selectedControls = document.getElementById('selected-controls');
  const noSelection = document.getElementById('no-selection');

  // Buttons
  const btnPrint = document.getElementById('btn-print');
  const btnPrintTop = document.getElementById('btn-print-top');
  const btnExport = document.getElementById('btn-export');
  const btnClear = document.getElementById('btn-clear');
  const btnCenter = document.getElementById('btn-center');
  const btnFitSelected = document.getElementById('btn-fit-selected');
  const btnFlipH = document.getElementById('btn-flip-h');
  const btnFlipV = document.getElementById('btn-flip-v');
  const btnDuplicate = document.getElementById('btn-duplicate');
  const btnDelete = document.getElementById('btn-delete');
  const btnZoomIn = document.getElementById('btn-zoom-in');
  const btnZoomOut = document.getElementById('btn-zoom-out');
  const btnZoomFit = document.getElementById('btn-zoom-fit');
  const zoomReadout = document.getElementById('zoom-readout');

  // -------------------------------------------------------
  // State
  // -------------------------------------------------------
  const PAPER_SIZES = {
    a4:     { name: 'A4',     w: 210,   h: 297,   label: 'A4' },
    letter: { name: 'Letter', w: 215.9, h: 279.4, label: 'Letter' },
    legal:  { name: 'Legal',  w: 215.9, h: 355.6, label: 'Legal' },
    a3:     { name: 'A3',     w: 297,   h: 420,   label: 'A3' },
    a5:     { name: 'A5',     w: 148,   h: 210,   label: 'A5' },
    square: { name: 'Square', w: 200,   h: 200,   label: 'Square' }
  };

  const MARGINS = {
    none: 0,
    narrow: 6,
    normal: 12,
    wide: 20
  };

  const state = {
    items: [],
    selectedId: null,
    zCounter: 1,
    paperSize: 'a4',
    orientation: 'portrait',
    margin: 'normal',
    fitMode: 'free', // free | fit | fill | center
    showMargins: true,
    printBackground: false,
    zoom: 1
  };

  let idCounter = 1;

  // -------------------------------------------------------
  // Utilities
  // -------------------------------------------------------
  function uid() {
    return 'img_' + (idCounter++) + '_' + Date.now().toString(36);
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function getPaperDimensionsMm() {
    const size = PAPER_SIZES[state.paperSize] || PAPER_SIZES.a4;
    const landscape = state.orientation === 'landscape';
    return {
      w: landscape ? size.h : size.w,
      h: landscape ? size.w : size.h
    };
  }

  function getMarginMm() {
    return MARGINS[state.margin] != null ? MARGINS[state.margin] : 12;
  }

  function getCanvasRect() {
    // canvas-area is the printable content area (inside margins)
    return canvasArea.getBoundingClientRect();
  }

  function pxPerMm() {
    // Use the rendered width of the canvas area to derive px/mm.
    const rect = getCanvasRect();
    const dims = getPaperDimensionsMm();
    const margin = getMarginMm();
    const contentWmm = Math.max(1, dims.w - margin * 2);
    return rect.width / contentWmm;
  }

  function getSelectedItem() {
    if (!state.selectedId) return null;
    return state.items.find(it => it.id === state.selectedId) || null;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fileLabel(name) {
    if (!name) return 'Image';
    return name.length > 28 ? name.slice(0, 22) + '...' + name.slice(-5) : name;
  }

  function formatDims(w, h) {
    return Math.round(w) + ' × ' + Math.round(h) + ' px';
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to load image'));
      img.src = src;
    });
  }

  // -------------------------------------------------------
  // Paper / layout
  // -------------------------------------------------------
  function applyPaperSettings() {
    const dims = getPaperDimensionsMm();
    const margin = getMarginMm();

    paper.style.setProperty('--paper-w', dims.w + 'mm');
    paper.style.setProperty('--paper-h', dims.h + 'mm');
    paper.style.setProperty('--paper-margin', margin + 'mm');
    paper.dataset.paper = state.paperSize;
    paper.dataset.orientation = state.orientation;

    paper.classList.toggle('no-margins', margin === 0);
    marginGuide.classList.toggle('hidden', !state.showMargins || margin === 0);

    // Update meta label
    const size = PAPER_SIZES[state.paperSize];
    const orientLabel = state.orientation === 'portrait' ? 'Portrait' : 'Landscape';
    stageMeta.textContent = (size ? size.label : 'Paper') + ' · ' + orientLabel;

    // Update print @page rule
    updatePrintPageStyle(dims.w, dims.h);
  }

  function updatePrintPageStyle(wMm, hMm) {
    let styleEl = document.getElementById('print-page-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'print-page-style';
      document.head.appendChild(styleEl);
    }
    // Use mm for exactness. 'portrait'/'landscape' can conflict with explicit size,
    // so we set explicit size which is the most reliable.
    styleEl.textContent =
      '@page { size: ' + wMm + 'mm ' + hMm + 'mm; margin: 0; }' +
      '@media print { .paper { width: ' + wMm + 'mm !important; height: ' + hMm + 'mm !important; } }';
  }

  function applyZoom() {
    paperShadow.style.setProperty('--paper-scale', String(state.zoom));
    zoomReadout.textContent = Math.round(state.zoom * 100) + '%';
  }

  function zoomIn() {
    state.zoom = clamp(Math.round((state.zoom + 0.1) * 100) / 100, 0.2, 2.5);
    applyZoom();
  }

  function zoomOut() {
    state.zoom = clamp(Math.round((state.zoom - 0.1) * 100) / 100, 0.2, 2.5);
    applyZoom();
  }

  function zoomToFit() {
    // Fit paper-shadow (unscaled paper size) within the viewport.
    const viewportWidth = stageViewport.clientWidth - 64; // padding
    const paperRect = paper.getBoundingClientRect();
    // paperRect is affected by current scale, so unscale it
    const currentScale = state.zoom || 1;
    const paperW = paperRect.width / currentScale;
    const paperH = paperRect.height / currentScale;
    if (paperW <= 0) return;
    const scaleW = viewportWidth / paperW;
    // Also consider height a bit so very tall papers don't overflow badly
    const viewportHeight = Math.max(400, window.innerHeight - 220);
    const scaleH = viewportHeight / paperH;
    let next = Math.min(scaleW, scaleH, 1.2);
    next = clamp(next, 0.2, 2.5);
    state.zoom = Math.round(next * 100) / 100;
    applyZoom();
  }

  // -------------------------------------------------------
  // Selection / UI sync
  // -------------------------------------------------------
  function setSelected(id) {
    state.selectedId = id;
    syncSelectionUI();
    renderList();
    renderCanvasSelection();
  }

  function syncSelectionUI() {
    const item = getSelectedItem();
    const has = !!item;

    selectedControls.classList.toggle('disabled', !has);
    noSelection.classList.toggle('hidden', has);

    if (has) {
      selectionPill.textContent = fileLabel(item.name);
      selectionPill.classList.add('active');
      selectionPill.title = item.name;

      optScale.value = String(Math.round(item.scale * 100));
      optRotation.value = String(Math.round(item.rotation));
      optOpacity.value = String(Math.round(item.opacity * 100));
      scaleReadout.textContent = Math.round(item.scale * 100) + '%';
      rotationReadout.textContent = Math.round(item.rotation) + '°';
      opacityReadout.textContent = Math.round(item.opacity * 100) + '%';
      updateRangeFill(optScale);
      updateRangeFill(optRotation);
      updateRangeFill(optOpacity);
    } else {
      selectionPill.textContent = 'None';
      selectionPill.classList.remove('active');
      selectionPill.title = '';
      optScale.value = '100';
      optRotation.value = '0';
      optOpacity.value = '100';
      scaleReadout.textContent = '100%';
      rotationReadout.textContent = '0°';
      opacityReadout.textContent = '100%';
      updateRangeFill(optScale);
      updateRangeFill(optRotation);
      updateRangeFill(optOpacity);
    }
  }

  function updateRangeFill(rangeEl) {
    const min = parseFloat(rangeEl.min) || 0;
    const max = parseFloat(rangeEl.max) || 100;
    const val = parseFloat(rangeEl.value) || 0;
    const pct = ((val - min) / (max - min)) * 100;
    rangeEl.style.setProperty('--range-pct', pct + '%');
  }

  function updateImageCount() {
    const n = state.items.length;
    imageCountBadge.textContent = String(n);
    if (n === 0) {
      imageCountHint.textContent = 'No images yet. Add one to get started.';
    } else if (n === 1) {
      imageCountHint.textContent = '1 image loaded. Drag it on the page to position it.';
    } else {
      imageCountHint.textContent = n + ' images loaded. Click one to select and edit it.';
    }
    canvasEmpty.classList.toggle('hidden', n > 0);
  }

  // -------------------------------------------------------
  // Image list
  // -------------------------------------------------------
  function renderList() {
    imageList.innerHTML = '';
    state.items.forEach(item => {
      const li = document.createElement('li');
      li.className = 'image-list-item' + (item.id === state.selectedId ? ' selected' : '');
      li.dataset.id = item.id;
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.setAttribute('aria-label', 'Select ' + item.name);
      li.innerHTML =
        '<img class="image-thumb" src="' + escapeHtml(item.src) + '" alt="">' +
        '<div class="image-list-meta">' +
          '<span class="image-list-name" title="' + escapeHtml(item.name) + '">' + escapeHtml(fileLabel(item.name)) + '</span>' +
          '<span class="image-list-size">' + formatDims(item.naturalW, item.naturalH) + '</span>' +
        '</div>' +
        '<button class="image-list-remove" type="button" title="Remove image" aria-label="Remove ' + escapeHtml(item.name) + '" data-remove-id="' + escapeHtml(item.id) + '">' +
          '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>' +
        '</button>';

      li.addEventListener('click', (e) => {
        const removeBtn = e.target.closest('[data-remove-id]');
        if (removeBtn) {
          e.stopPropagation();
          removeItem(removeBtn.getAttribute('data-remove-id'));
          return;
        }
        setSelected(item.id);
      });

      li.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setSelected(item.id);
        }
      });

      imageList.appendChild(li);
    });
  }

  // -------------------------------------------------------
  // Canvas items
  // -------------------------------------------------------
  const itemElements = new Map(); // id -> element

  function createItemElement(item) {
    const el = document.createElement('div');
    el.className = 'canvas-item';
    el.dataset.id = item.id;
    el.style.left = item.x + 'px';
    el.style.top = item.y + 'px';
    el.style.width = item.width + 'px';
    el.style.height = item.height + 'px';
    el.style.zIndex = String(item.z);

    const img = document.createElement('img');
    img.src = item.src;
    img.alt = item.name;
    img.draggable = false;
    el.appendChild(img);

    // Label
    const label = document.createElement('div');
    label.className = 'canvas-item-label';
    label.textContent = fileLabel(item.name);
    el.appendChild(label);

    // Resize handles
    ['nw','n','ne','e','se','s','sw','w'].forEach(dir => {
      const h = document.createElement('div');
      h.className = 'resize-handle ' + dir;
      h.dataset.handle = dir;
      el.appendChild(h);
    });

    // Pointer events for drag/select
    el.addEventListener('pointerdown', onItemPointerDown);

    canvasArea.appendChild(el);
    itemElements.set(item.id, el);
    applyItemTransform(item);
    syncItemSelectionClass(item);
    return el;
  }

  function applyItemTransform(item) {
    const el = itemElements.get(item.id);
    if (!el) return;
    el.style.left = item.x + 'px';
    el.style.top = item.y + 'px';
    el.style.width = item.width + 'px';
    el.style.height = item.height + 'px';
    el.style.zIndex = String(item.z);
    el.style.opacity = String(item.opacity);

    const sx = item.flipH ? -1 : 1;
    const sy = item.flipV ? -1 : 1;
    el.style.transform = 'rotate(' + item.rotation + 'deg) scale(' + sx + ',' + sy + ')';
  }

  function syncItemSelectionClass(item) {
    const el = itemElements.get(item.id);
    if (!el) return;
    el.classList.toggle('selected', item.id === state.selectedId);
  }

  function renderCanvasSelection() {
    state.items.forEach(item => syncItemSelectionClass(item));
  }

  function ensureItemElement(item) {
    let el = itemElements.get(item.id);
    if (!el) {
      el = createItemElement(item);
    } else {
      applyItemTransform(item);
      syncItemSelectionClass(item);
    }
    return el;
  }

  function removeItemElement(id) {
    const el = itemElements.get(id);
    if (el && el.parentNode) el.parentNode.removeChild(el);
    itemElements.delete(id);
  }

  function renderAllCanvasItems() {
    // Remove stale
    Array.from(itemElements.keys()).forEach(id => {
      if (!state.items.find(it => it.id === id)) removeItemElement(id);
    });
    // Create/update
    state.items.forEach(item => ensureItemElement(item));
  }

  // -------------------------------------------------------
  // Add / remove images
  // -------------------------------------------------------
  async function addFiles(fileList) {
    const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
    if (files.length === 0) return;

    for (const file of files) {
      try {
        const src = await readFileAsDataURL(file);
        const img = await loadImage(src);
        addImageItem({
          name: file.name || 'image',
          src,
          naturalW: img.naturalWidth || img.width,
          naturalH: img.naturalHeight || img.height
        });
      } catch (err) {
        console.error('Could not load image:', file.name, err);
      }
    }
  }

  function addImageItem({ name, src, naturalW, naturalH }) {
    const content = getContentSizePx();
    // Default: fit within 70% of content area while preserving aspect ratio
    const maxW = content.w * 0.72;
    const maxH = content.h * 0.72;
    const ratio = naturalW / Math.max(1, naturalH);
    let w = naturalW;
    let h = naturalH;

    // Scale down to fit nicely
    const scale = Math.min(maxW / w, maxH / h, 1);
    w = Math.max(40, w * scale);
    h = Math.max(40, h * scale);

    // If very small, scale up a bit
    if (w < 120 && h < 120) {
      const up = Math.min(maxW / w, maxH / h, 2);
      w *= up;
      h *= up;
    }

    // Center with slight offset for multiple images
    const offset = (state.items.length % 6) * 18;
    const x = Math.max(0, (content.w - w) / 2 + offset);
    const y = Math.max(0, (content.h - h) / 2 + offset);

    const item = {
      id: uid(),
      name,
      src,
      naturalW,
      naturalH,
      x,
      y,
      width: w,
      height: h,
      rotation: 0,
      scale: 1, // we use width/height as the base; scale is an extra multiplier tracked for UI
      opacity: 1,
      flipH: false,
      flipV: false,
      z: ++state.zCounter,
      // store base size for scale slider
      baseWidth: w,
      baseHeight: h
    };

    state.items.push(item);
    ensureItemElement(item);
    updateImageCount();
    setSelected(item.id);

    // If a placement mode is active, apply it to the newly added image.
    if (state.fitMode === 'fit') {
      fitItemToPage(item, 'fit');
    } else if (state.fitMode === 'fill') {
      fitItemToPage(item, 'fill');
    } else if (state.fitMode === 'center') {
      centerItem(item);
    }
  }

  function getContentSizePx() {
    // Use the canvas area's layout size. During initial load this may be 0 if not laid out yet.
    const rect = canvasArea.getBoundingClientRect();
    let w = rect.width;
    let h = rect.height;
    if (w > 0 && h > 0) return { w, h };

    // Fallback: compute from mm dims
    const dims = getPaperDimensionsMm();
    const margin = getMarginMm();
    const wMm = Math.max(10, dims.w - margin * 2);
    const hMm = Math.max(10, dims.h - margin * 2);
    // Approximate px-per-mm using a temporary assumption: 96dpi => 3.7795 px/mm
    // But better to measure the paper element.
    const paperRect = paper.getBoundingClientRect();
    if (paperRect.width > 0) {
      const pxPerMmW = paperRect.width / dims.w;
      return { w: wMm * pxPerMmW, h: hMm * pxPerMmW };
    }
    return { w: wMm * 3.7795, h: hMm * 3.7795 };
  }

  function removeItem(id) {
    const idx = state.items.findIndex(it => it.id === id);
    if (idx === -1) return;
    state.items.splice(idx, 1);
    removeItemElement(id);

    if (state.selectedId === id) {
      const next = state.items[idx] || state.items[idx - 1] || null;
      state.selectedId = next ? next.id : null;
    }
    updateImageCount();
    syncSelectionUI();
    renderList();
    renderCanvasSelection();
  }

  function clearAll() {
    if (state.items.length === 0) return;
    const ok = window.confirm('Remove all images from the canvas?');
    if (!ok) return;
    state.items = [];
    state.selectedId = null;
    itemElements.forEach((el) => { if (el.parentNode) el.parentNode.removeChild(el); });
    itemElements.clear();
    updateImageCount();
    syncSelectionUI();
    renderList();
  }

  // -------------------------------------------------------
  // Image manipulation
  // -------------------------------------------------------
  function setItemScale(item, scalePercent) {
    const s = clamp(scalePercent / 100, 0.05, 4);
    item.scale = s;
    item.width = Math.max(20, item.baseWidth * s);
    item.height = Math.max(20, item.baseHeight * s);
    applyItemTransform(item);
  }

  function setItemRotation(item, degrees) {
    item.rotation = clamp(degrees, -180, 180);
    applyItemTransform(item);
  }

  function setItemOpacity(item, percent) {
    item.opacity = clamp(percent / 100, 0.05, 1);
    applyItemTransform(item);
  }

  function centerItem(item) {
    const content = getContentSizePx();
    item.x = (content.w - item.width) / 2;
    item.y = (content.h - item.height) / 2;
    applyItemTransform(item);
  }

  function fitItemToPage(item, mode) {
    // mode: 'fit' (contain) or 'fill' (cover)
    const content = getContentSizePx();
    const marginPad = 0; // content area already excludes margins
    const availW = Math.max(20, content.w - marginPad * 2);
    const availH = Math.max(20, content.h - marginPad * 2);
    const ratio = item.naturalW / Math.max(1, item.naturalH);
    let w, h;

    if (mode === 'fill') {
      // cover
      if (availW / availH > ratio) {
        w = availW;
        h = w / ratio;
      } else {
        h = availH;
        w = h * ratio;
      }
    } else {
      // fit/contain
      if (availW / availH > ratio) {
        h = availH;
        w = h * ratio;
      } else {
        w = availW;
        h = w / ratio;
      }
    }

    item.width = w;
    item.height = h;
    // Update base/scale so the slider reflects the new size relative to "100%" baseline
    // We keep scale as 1 and reset base to this fitted size for simplicity.
    item.baseWidth = w;
    item.baseHeight = h;
    item.scale = 1;
    item.x = (content.w - w) / 2;
    item.y = (content.h - h) / 2;
    applyItemTransform(item);
    syncSelectionUI();
  }

  function fitSelectedToPage(mode) {
    const item = getSelectedItem();
    if (!item) return;
    fitItemToPage(item, mode);
  }

  function duplicateSelected() {
    const item = getSelectedItem();
    if (!item) return;
    const copy = {
      ...item,
      id: uid(),
      name: item.name.replace(/(\.[^.]+)?$/, '') + ' copy' + (item.name.match(/(\.[^.]+)$/) ? item.name.match(/(\.[^.]+)$/)[1] : ''),
      x: item.x + 20,
      y: item.y + 20,
      z: ++state.zCounter
    };
    // keep baseWidth/baseHeight
    state.items.push(copy);
    ensureItemElement(copy);
    updateImageCount();
    setSelected(copy.id);
  }

  function bringToFront(item) {
    item.z = ++state.zCounter;
    applyItemTransform(item);
  }

  // -------------------------------------------------------
  // Drag & resize
  // -------------------------------------------------------
  let dragState = null;

  function onItemPointerDown(e) {
    // Only primary button
    if (e.button !== 0) return;

    const el = e.currentTarget;
    const id = el.dataset.id;
    const item = state.items.find(it => it.id === id);
    if (!item) return;

    // Bring to front and select
    bringToFront(item);
    if (state.selectedId !== id) {
      setSelected(id);
    } else {
      // still sync z-order in list/visual
      renderCanvasSelection();
    }

    const handle = e.target.closest('.resize-handle');
    const mode = handle ? 'resize' : 'move';
    const dir = handle ? handle.dataset.handle : null;

    dragState = {
      mode,
      dir,
      id: item.id,
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: item.x,
      startY: item.y,
      startW: item.width,
      startH: item.height,
      aspect: item.naturalW / Math.max(1, item.naturalH),
      zoom: state.zoom || 1
    };

    el.setPointerCapture(e.pointerId);
    el.addEventListener('pointermove', onPointerMove);
    el.addEventListener('pointerup', onPointerUp);
    el.addEventListener('pointercancel', onPointerUp);
    e.preventDefault();
  }

  function onPointerMove(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const item = state.items.find(it => it.id === dragState.id);
    if (!item) return;

    const zoom = dragState.zoom || 1;
    const dx = (e.clientX - dragState.startClientX) / zoom;
    const dy = (e.clientY - dragState.startClientY) / zoom;

    if (dragState.mode === 'move') {
      item.x = dragState.startX + dx;
      item.y = dragState.startY + dy;
      applyItemTransform(item);
      return;
    }

    if (dragState.mode === 'resize') {
      resizeItem(item, dragState, dx, dy, e.shiftKey);
      applyItemTransform(item);
    }
  }

  function onPointerUp(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const el = itemElements.get(dragState.id);
    if (el) {
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerUp);
      el.removeEventListener('pointercancel', onPointerUp);
    }
    dragState = null;
  }

  function resizeItem(item, ds, dx, dy, preserveAspect) {
    const dir = ds.dir;
    let x = ds.startX;
    let y = ds.startY;
    let w = ds.startW;
    let h = ds.startH;
    const aspect = ds.aspect;

    const minSize = 30;

    // Determine deltas based on handle
    const affectsLeft = dir.includes('w');
    const affectsRight = dir.includes('e');
    const affectsTop = dir.includes('n');
    const affectsBottom = dir.includes('s');

    if (affectsRight) w = ds.startW + dx;
    if (affectsLeft)  { w = ds.startW - dx; x = ds.startX + dx; }
    if (affectsBottom) h = ds.startH + dy;
    if (affectsTop)    { h = ds.startH - dy; y = ds.startY + dy; }

    // Preserve aspect ratio by default (feels better for images), unless shift is held
    // Actually for images, preserving aspect is usually better. Let's preserve unless shift.
    const keepAspect = !preserveAspect;

    if (keepAspect) {
      // Use the dominant movement axis
      if (affectsLeft || affectsRight) {
        h = w / aspect;
        if (affectsTop) {
          y = ds.startY + (ds.startH - h);
        } else if (!affectsBottom && (affectsLeft || affectsRight)) {
          // horizontal-only handle: center vertically
          y = ds.startY + (ds.startH - h) / 2;
        }
      } else if (affectsTop || affectsBottom) {
        w = h * aspect;
        // center horizontally for vertical-only handle
        x = ds.startX + (ds.startW - w) / 2;
      } else {
        // corner: make consistent
        if (Math.abs(w / ds.startW) > Math.abs(h / ds.startH)) {
          h = w / aspect;
        } else {
          w = h * aspect;
        }
      }
    }

    // Minimum size constraints
    if (w < minSize) {
      w = minSize;
      if (keepAspect) h = w / aspect;
      if (affectsLeft) x = ds.startX + (ds.startW - w);
    }
    if (h < minSize) {
      h = minSize;
      if (keepAspect) w = h * aspect;
      if (affectsTop) y = ds.startY + (ds.startH - h);
    }

    item.x = x;
    item.y = y;
    item.width = w;
    item.height = h;

    // Update base/scale so slider stays consistent.
    // We treat the new size as base * scale.
    item.baseWidth = w / (item.scale || 1);
    item.baseHeight = h / (item.scale || 1);
  }

  // -------------------------------------------------------
  // Export (render to PNG)
  // -------------------------------------------------------
  async function exportAsPng() {
    if (state.items.length === 0) {
      window.alert('Add at least one image before exporting.');
      return;
    }

    const dims = getPaperDimensionsMm();
    const marginMm = getMarginMm();
    // Render at a reasonable resolution: 150 DPI-ish
    const mmToPx = 150 / 25.4; // ~5.91 px/mm
    const W = Math.round(dims.w * mmToPx);
    const H = Math.round(dims.h * mmToPx);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Background
    if (state.printBackground) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
    } else {
      // White background for export by default (more useful than transparent for "print")
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
    }

    const contentX = marginMm * mmToPx;
    const contentY = marginMm * mmToPx;

    // We need to map canvas-area pixel positions to export pixels.
    const content = getContentSizePx();
    const scaleX = (W - marginMm * 2 * mmToPx) / Math.max(1, content.w);
    const scaleY = (H - marginMm * 2 * mmToPx) / Math.max(1, content.h);

    // Draw items in z order
    const sorted = state.items.slice().sort((a, b) => a.z - b.z);

    for (const item of sorted) {
      const img = await loadImage(item.src).catch(() => null);
      if (!img) continue;

      const w = item.width * scaleX;
      const h = item.height * scaleY;
      const x = contentX + item.x * scaleX;
      const y = contentY + item.y * scaleY;

      ctx.save();
      ctx.globalAlpha = item.opacity;
      // Translate to center for rotation/flip
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.translate(cx, cy);
      ctx.rotate((item.rotation * Math.PI) / 180);
      ctx.scale(item.flipH ? -1 : 1, item.flipV ? -1 : 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    canvas.toBlob((blob) => {
      if (!blob) {
        window.alert('Could not export the image.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'print-layout.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 'image/png');
  }

  // -------------------------------------------------------
  // Print
  // -------------------------------------------------------
  function doPrint() {
    // Make sure paper settings are applied (and @page size is up to date)
    applyPaperSettings();
    // Deselecting is optional, but selection outlines are hidden in print anyway.
    // Give the browser a moment to settle layout.
    window.requestAnimationFrame(() => {
      window.print();
    });
  }

  // -------------------------------------------------------
  // Event wiring
  // -------------------------------------------------------
  function bindEvents() {
    // File input
    fileInput.addEventListener('change', async (e) => {
      await addFiles(e.target.files);
      fileInput.value = ''; // allow re-selecting same file
    });

    // Dropzone click/keyboard
    dropzone.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });

    // Drag and drop on dropzone
    ['dragenter', 'dragover'].forEach(evt => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('dragover');
      });
    });
    ['dragleave', 'drop'].forEach(evt => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
      });
    });
    dropzone.addEventListener('drop', async (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files) await addFiles(files);
    });

    // Also allow dropping anywhere on the stage viewport/paper
    stageViewport.addEventListener('dragover', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
      }
    });
    stageViewport.addEventListener('drop', async (e) => {
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
        e.preventDefault();
        await addFiles(e.dataTransfer.files);
      }
    });

    // Paper/background click to deselect
    paper.addEventListener('pointerdown', (e) => {
      // If the click is directly on paper/canvas-area (not on an item), deselect
      if (e.target === paper || e.target === canvasArea || e.target === canvasEmpty || e.target.closest('.canvas-empty')) {
        setSelected(null);
      }
    });

    // Paper size
    optPaper.addEventListener('change', () => {
      state.paperSize = optPaper.value;
      applyPaperSettings();
      // If a "fit/fill/center" mode is active, re-apply to selected image
      reapplyPlacementMode();
      // Refit zoom a bit if needed (optional)
    });

    // Orientation
    orientationInputs.forEach(input => {
      input.addEventListener('change', () => {
        if (input.checked) {
          state.orientation = input.value;
          applyPaperSettings();
          reapplyPlacementMode();
        }
      });
    });

    // Margins
    optMargins.addEventListener('change', () => {
      state.margin = optMargins.value;
      applyPaperSettings();
      reapplyPlacementMode();
    });

    // Fit mode
    optFit.addEventListener('change', () => {
      state.fitMode = optFit.value;
      reapplyPlacementMode();
    });

    // Show margins
    optShowMargins.addEventListener('change', () => {
      state.showMargins = optShowMargins.checked;
      applyPaperSettings();
    });

    // Print background (mainly a visual option; page itself is white)
    optPrintBg.addEventListener('change', () => {
      state.printBackground = optPrintBg.checked;
      // For now paper is always white; this is kept for future use / export consistency.
    });

    // Selected image controls
    optScale.addEventListener('input', () => {
      const item = getSelectedItem();
      if (!item) return;
      setItemScale(item, parseFloat(optScale.value));
      scaleReadout.textContent = Math.round(item.scale * 100) + '%';
      updateRangeFill(optScale);
    });

    optRotation.addEventListener('input', () => {
      const item = getSelectedItem();
      if (!item) return;
      setItemRotation(item, parseFloat(optRotation.value));
      rotationReadout.textContent = Math.round(item.rotation) + '°';
      updateRangeFill(optRotation);
    });

    optOpacity.addEventListener('input', () => {
      const item = getSelectedItem();
      if (!item) return;
      setItemOpacity(item, parseFloat(optOpacity.value));
      opacityReadout.textContent = Math.round(item.opacity * 100) + '%';
      updateRangeFill(optOpacity);
    });

    btnCenter.addEventListener('click', () => {
      const item = getSelectedItem();
      if (item) centerItem(item);
    });

    btnFitSelected.addEventListener('click', () => {
      fitSelectedToPage('fit');
    });

    btnFlipH.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item) return;
      item.flipH = !item.flipH;
      applyItemTransform(item);
    });

    btnFlipV.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item) return;
      item.flipV = !item.flipV;
      applyItemTransform(item);
    });

    btnDuplicate.addEventListener('click', duplicateSelected);
    btnDelete.addEventListener('click', () => {
      if (state.selectedId) removeItem(state.selectedId);
    });

    // Print / export / clear
    btnPrint.addEventListener('click', doPrint);
    btnPrintTop.addEventListener('click', doPrint);
    btnExport.addEventListener('click', exportAsPng);
    btnClear.addEventListener('click', clearAll);

    // Zoom
    btnZoomIn.addEventListener('click', zoomIn);
    btnZoomOut.addEventListener('click', zoomOut);
    btnZoomFit.addEventListener('click', zoomToFit);

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'select' || tag === 'textarea' || e.target.isContentEditable) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectedId) {
        e.preventDefault();
        removeItem(state.selectedId);
      }
      if (e.key === 'Escape') {
        setSelected(null);
      }
      // Ctrl/Cmd + P is handled by browser naturally, but we keep it.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && state.selectedId) {
        e.preventDefault();
        duplicateSelected();
      }
    });

    // Window resize -> adjust zoom-to-fit only if it was roughly fitted? No, leave as is.
    window.addEventListener('resize', () => {
      // keep current zoom; no-op
    });
  }

  function reapplyPlacementMode() {
    const item = getSelectedItem();
    if (!item) return;
    if (state.fitMode === 'fit') fitItemToPage(item, 'fit');
    else if (state.fitMode === 'fill') fitItemToPage(item, 'fill');
    else if (state.fitMode === 'center') centerItem(item);
    // 'free' => do nothing
  }

  // -------------------------------------------------------
  // Init
  // -------------------------------------------------------
  function init() {
    // Sync controls to state
    optPaper.value = state.paperSize;
    optMargins.value = state.margin;
    optFit.value = state.fitMode;
    optShowMargins.checked = state.showMargins;
    optPrintBg.checked = state.printBackground;
    orientationInputs.forEach(input => { input.checked = input.value === state.orientation; });

    applyPaperSettings();
    applyZoom();
    updateImageCount();
    syncSelectionUI();
    renderList();
    renderAllCanvasItems();
    bindEvents();

    // Fit the paper into view after layout settles
    requestAnimationFrame(() => {
      zoomToFit();
      // Second pass after fonts/layout
      setTimeout(zoomToFit, 60);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
