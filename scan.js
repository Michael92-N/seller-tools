'use strict';
(function () {
  var KEY = 'salty.v1';
  var ZXING_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
  var TESS_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  var $ = function (s) { return document.querySelector(s); };

  var state = { products: {}, cart: [] };

  /* ================= storage ================= */
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return;
      if (s.products && typeof s.products === 'object') state.products = s.products;
      if (Array.isArray(s.cart)) {
        state.cart = s.cart.filter(function (l) {
          return l && l.bc && typeof l.price === 'number' && l.qty > 0;
        });
      }
    } catch (e) { /* corrupt storage: start clean */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { toast('مش قادر أحفظ على الموبايل — المساحة مليانة'); }
  }

  /* ================= numbers ================= */
  var AR = { '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9', '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9' };
  function fixDigits(s) {
    return String(s == null ? '' : s).replace(/[٠-٩۰-۹]/g, function (c) { return AR[c] || c; });
  }
  function normCode(v) { return fixDigits(v).replace(/[\s\u200f\u200e\-]/g, '').trim(); }
  function parsePrice(v) {
    var s = fixDigits(v).replace(/[٫،]/g, '.');
    s = s.replace(/(\d),(\d{1,2})(?!\d)/, '$1.$2');
    s = s.replace(/,/g, '');
    s = s.replace(/[^\d.]/g, '');
    if (!s) return NaN;
    var n = parseFloat(s);
    return isFinite(n) ? Math.round(n * 100) / 100 : NaN;
  }
  function money(n) { return (Math.round((Number(n) || 0) * 100) / 100).toFixed(2); }
  function plural(n, one, few, many) {
    if (n === 1) return one;
    if (n >= 2 && n <= 10) return n + ' ' + few;
    return n + ' ' + many;
  }

  /* ================= totals ================= */
  function totals() {
    var t = 0, p = 0;
    state.cart.forEach(function (l) { t += l.price * l.qty; p += l.qty; });
    return { total: Math.round(t * 100) / 100, pieces: p, lines: state.cart.length };
  }
  function renderTotals() {
    var t = totals();
    $('#total').textContent = money(t.total);
    $('#itemCount').textContent = t.lines === 0 ? 'السلة فاضية' : plural(t.lines, 'صنف واحد', 'أصناف', 'صنف');
    $('#pieceCount').textContent = plural(t.pieces, 'قطعة واحدة', 'قطع', 'قطعة');
    document.title = t.total > 0 ? money(t.total) + ' ج.م — سلتي' : 'سلتي — ماسح الباركود';
  }

  /* ================= render ================= */
  function renderCart() {
    var ul = $('#cartList');
    ul.innerHTML = '';
    state.cart.forEach(function (l) {
      var li = document.createElement('li');
      li.className = 'card line';
      li.setAttribute('data-bc', l.bc);
      li.innerHTML =
        '<div class="info">' +
          '<button class="nm" data-act="edit" type="button"></button>' +
          '<div class="sub"></div>' +
        '</div>' +
        '<div class="qty">' +
          '<button data-act="minus" type="button" aria-label="ناقص">−</button>' +
          '<span></span>' +
          '<button data-act="plus" type="button" aria-label="زائد">+</button>' +
        '</div>' +
        '<div class="lt"></div>';
      li.querySelector('.nm').textContent = l.name;
      li.querySelector('.sub').textContent = money(l.price) + ' ج.م × ' + l.qty;
      li.querySelector('.qty span').textContent = l.qty;
      li.querySelector('.lt').textContent = money(l.price * l.qty);
      ul.appendChild(li);
    });
    $('#cartEmpty').classList.toggle('hidden', state.cart.length > 0);
    $('#btnClear').classList.toggle('hidden', state.cart.length === 0);
  }

  function renderProducts() {
    var q = fixDigits($('#search').value || '').trim().toLowerCase();
    var ul = $('#prodList');
    ul.innerHTML = '';
    var codes = Object.keys(state.products).sort(function (a, b) {
      var pa = state.products[a], pb = state.products[b];
      return (pb.at || 0) - (pa.at || 0);
    });
    var shown = 0;
    codes.forEach(function (bc) {
      var p = state.products[bc];
      if (q && (String(p.name).toLowerCase().indexOf(q) === -1) && bc.indexOf(q) === -1) return;
      shown++;
      var li = document.createElement('li');
      li.className = 'card prod';
      li.setAttribute('data-bc', bc);
      li.innerHTML = '<div class="info"><button class="nm" type="button" data-act="edit"></button>' +
        '<div class="bc"></div></div><div class="pr"></div>';
      li.querySelector('.nm').textContent = p.name;
      li.querySelector('.bc').textContent = bc;
      li.querySelector('.pr').textContent = money(p.price) + ' ج.م';
      ul.appendChild(li);
    });
    $('#prodEmpty').classList.toggle('hidden', shown > 0);
    $('#prodEmpty').textContent = codes.length === 0
      ? 'لسه مفيش منتجات محفوظة. أول مرة تمسح حاجة اكتب اسمها وسعرها مرة واحدة، وبعد كده هتتعرف لوحدها.'
      : 'مفيش منتج بالاسم ده.';
  }

  function render() { renderTotals(); renderCart(); renderProducts(); save(); }

  /* ================= cart ops ================= */
  function addToCart(bc, silent) {
    var p = state.products[bc];
    if (!p) return;
    var line = null;
    for (var i = 0; i < state.cart.length; i++) { if (state.cart[i].bc === bc) { line = state.cart[i]; break; } }
    if (line) { line.qty += 1; line.name = p.name; line.price = p.price; }
    else state.cart.push({ bc: bc, name: p.name, price: p.price, qty: 1 });
    render();
    if (!silent) toast('اتضاف للسلة: ' + p.name);
  }

  /* ================= toast ================= */
  var toastTimer = null;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.add('hidden'); }, 2400);
  }

  /* ================= confirm ================= */
  var confirmCb = null;
  function ask(title, text, okLabel, cb) {
    $('#cfTitle').textContent = title;
    $('#cfText').textContent = text;
    $('#cfOk').textContent = okLabel;
    confirmCb = cb;
    $('#confirmUI').classList.remove('hidden');
  }
  $('#cfOk').addEventListener('click', function () {
    $('#confirmUI').classList.add('hidden');
    var cb = confirmCb; confirmCb = null;
    if (cb) cb();
  });
  $('#cfCancel').addEventListener('click', function () {
    $('#confirmUI').classList.add('hidden'); confirmCb = null;
  });

  /* ================= product form ================= */
  var form = { mode: 'new', bc: null };
  function openProductForm(bc, mode) {
    form = { mode: mode, bc: bc };
    var p = state.products[bc];
    $('#prodBc').textContent = 'باركود ' + bc;
    $('#pName').value = (mode === 'edit' && p) ? p.name : '';
    $('#pPrice').value = (mode === 'edit' && p) ? money(p.price) : '';
    $('#prodTitle').textContent = mode === 'edit' ? 'تعديل المنتج' : 'منتج جديد';
    $('#prodHint').textContent = mode === 'edit'
      ? 'لو غيّرت السعر هنا، هيتغير في السلة كمان.'
      : 'اكتب الاسم والسعر أول مرة بس، أو صوّر الرف وأنا أقراهم لك وتعدّلهم.';
    $('#pSave').textContent = mode === 'edit' ? 'حفظ' : 'ضيف للسلة';
    $('#pDelete').classList.toggle('hidden', mode !== 'edit');
    $('#prodUI').classList.toggle('isnew', mode === 'new');
    $('#ocrNote').classList.add('hidden');
    $('#ocrNote').textContent = '';
    $('#prodUI').classList.remove('hidden');
    setTimeout(function () { try { $('#pName').focus(); } catch (e) {} }, 120);
  }
  function closeProductForm() { $('#prodUI').classList.add('hidden'); }

  $('#pSave').addEventListener('click', function () {
    var name = ($('#pName').value || '').trim();
    var price = parsePrice($('#pPrice').value);
    if (!name) { toast('اكتب اسم المنتج'); $('#pName').focus(); return; }
    if (!isFinite(price) || price < 0) { toast('اكتب سعر صح بالأرقام'); $('#pPrice').focus(); return; }
    var old = state.products[form.bc];
    state.products[form.bc] = { name: name, price: price, at: (old && old.at) || Date.now() };
    state.cart.forEach(function (l) { if (l.bc === form.bc) { l.name = name; l.price = price; } });
    if (form.mode === 'new') addToCart(form.bc, true);
    closeProductForm();
    render();
    toast(form.mode === 'new' ? 'اتحفظ واتضاف: ' + name : 'اتحفظ التعديل');
  });
  $('#pCancel').addEventListener('click', closeProductForm);
  $('#pDelete').addEventListener('click', function () {
    var bc = form.bc;
    ask('تمسح المنتج؟', 'هيتمسح من قايمة منتجاتك. اللي في السلة هيفضل زي ما هو.', 'امسح', function () {
      delete state.products[bc];
      closeProductForm();
      render();
      toast('المنتج اتمسح من القايمة');
    });
  });

  /* ================= manual entry ================= */
  function openManual() {
    $('#manualInput').value = '';
    $('#manualUI').classList.remove('hidden');
    setTimeout(function () { try { $('#manualInput').focus(); } catch (e) {} }, 100);
  }
  $('#btnManual').addEventListener('click', openManual);
  $('#btnScanManual').addEventListener('click', function () { stopScan(); openManual(); });
  $('#manualCancel').addEventListener('click', function () { $('#manualUI').classList.add('hidden'); });
  $('#manualOk').addEventListener('click', submitManual);
  $('#manualInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') submitManual(); });
  function submitManual() {
    var v = normCode($('#manualInput').value);
    if (!v) { toast('اكتب رقم الباركود'); return; }
    $('#manualUI').classList.add('hidden');
    handleCode(v);
  }

  /* ================= scan handling ================= */
  var lastCode = '', lastAt = 0;
  function handleCode(code) {
    code = normCode(code);
    if (!code) return;
    var now = Date.now();
    if (code === lastCode && now - lastAt < 2500) return;
    lastCode = code; lastAt = now;
    try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
    stopScan();
    var p = state.products[code];
    if (p) addToCart(code);
    else openProductForm(code, 'new');
  }

  /* ================= lazy libraries ================= */
  var zxPromise = null, tessPromise = null;

  function loadZXing() {
    if (window.ZXing && window.ZXing.BrowserMultiFormatReader) return Promise.resolve(true);
    if (zxPromise) return zxPromise;
    zxPromise = new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = ZXING_URL; s.async = true;
      s.onload = function () { resolve(!!(window.ZXing && window.ZXing.BrowserMultiFormatReader)); };
      s.onerror = function () { zxPromise = null; resolve(false); };
      document.head.appendChild(s);
    });
    return zxPromise;
  }

  function loadTesseract() {
    if (window.Tesseract && window.Tesseract.createWorker) return Promise.resolve(window.Tesseract);
    if (tessPromise) return tessPromise;
    tessPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = TESS_URL; s.async = true;
      s.onload = function () {
        if (window.Tesseract && window.Tesseract.createWorker) resolve(window.Tesseract);
        else { tessPromise = null; reject(new Error('no Tesseract')); }
      };
      s.onerror = function () { tessPromise = null; reject(new Error('load failed')); };
      document.head.appendChild(s);
    });
    return tessPromise;
  }

  /* ================= label parsing ================= */
  function normalizeNum(tok) {
    var s = fixDigits(tok).replace(/[٫]/g, '.');
    s = s.replace(/(\d),(\d{1,2})(?!\d)/, '$1.$2');
    s = s.replace(/,/g, '');
    s = s.replace(/[^\d.]/g, '');
    if (!s || s === '.') return null;
    var n = parseFloat(s);
    if (!isFinite(n)) return null;
    return n;
  }

  function parseLabel(data) {
    var text = (data && data.text) || '';
    var lines = (data && data.lines) || [];
    var price = null, priceRaw = '';
    var candidates = [];
    var tokens = text.split(/[^0-9٠-٩۰-۹٫.,]+/);
    tokens.forEach(function (tok) {
      if (!tok || !/[0-9٠-٩۰-۹]/.test(tok)) return;
      var n = normalizeNum(tok);
      if (n === null) return;
      if (n < 0.25 || n > 9999) return;
      if (String(tok).replace(/[^0-9٠-٩۰-۹]/g, '').length > 6) return;
      candidates.push({ n: n, raw: tok });
    });
    candidates.sort(function (a, b) { return b.n - a.n; });
    if (candidates.length) { price = candidates[0].n; priceRaw = candidates[0].raw; }

    var best = null;
    var ARABIC = /[\u0600-\u06FF]/;
    var LATIN = /[A-Za-z\u00C0-\u024F]/;
    lines.forEach(function (ln) {
      var t = (ln.text || '').replace(/\s+/g, ' ').trim();
      if (!t) return;
      var digits = (t.match(/[0-9٠-٩۰-۹]/g) || []).length;
      var letters = (t.match(/[\u0600-\u06FFA-Za-z\u00C0-\u024F]/g) || []).length;
      if (letters < 2 || letters < digits) return;
      if (!ARABIC.test(t) && !LATIN.test(t)) return;
      var h = (ln.bbox && (ln.bbox.y1 - ln.bbox.y0)) || 0;
      var conf = typeof ln.confidence === 'number' ? ln.confidence : 60;
      var score = h * (0.4 + conf / 100);
      if (!best || score > best.score) best = { score: score, text: t, h: h };
    });
    var name = best ? best.text : '';
    if (name.length > 70) name = name.slice(0, 70).trim();
    if (name && price !== null && fixDigits(name).indexOf(money(price)) !== -1) name = name.replace(/[0-9٠-٩۰-۹٫.,\s]+/g, ' ').trim();

    return { price: price, priceRaw: priceRaw, name: name || '', text: text };
  }

  /* ================= OCR flow ================= */
  var ocrWorkerPromise = null;
  function getOcrWorker() {
    if (ocrWorkerPromise) return ocrWorkerPromise;
    ocrWorkerPromise = loadTesseract().then(function (T) {
      return T.createWorker(['ara', 'eng'], 1, {
        logger: function (m) {
          if (!m) return;
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setOcrStatus('بقرأ الصورة… ' + Math.round(m.progress * 100) + '%');
          } else if (m.status) {
            setOcrStatus('بجهّز القارئ…');
          }
        }
      });
    }).catch(function (e) { ocrWorkerPromise = null; throw e; });
    return ocrWorkerPromise;
  }

  function setOcrStatus(t) {
    var a = $('#ocrStatus'); if (a) a.textContent = t;
    var b = $('#ocrStatus2'); if (b) b.textContent = t;
  }

  function runOcr(canvas) {
    return getOcrWorker().then(function (worker) {
      return worker.recognize(canvas).then(function (res) {
        return parseLabel(res && res.data ? res.data : {});
      });
    });
  }

  /* photo capture for OCR */
  var photo = { stream: null, active: false };

  function openPhoto() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast('المتصفح ده مش بيدعم الكاميرا — اكتب السعر بإيدك');
      return;
    }
    $('#photoUI').classList.remove('hidden');
    document.body.classList.add('noscroll');
    $('#ocrStatus').textContent = 'بفتح الكاميرا…';
    photo.active = true;
    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 }, height: { ideal: 1200 } }
    }).then(function (stream) {
      if (!photo.active) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      photo.stream = stream;
      var v = $('#photoVideo');
      v.setAttribute('playsinline', '');
      v.muted = true;
      v.srcObject = stream;
      var p = v.play(); if (p && p.catch) p.catch(function () {});
      $('#ocrStatus').textContent = 'قرّب الكاميرا من السعر واسم المنتج، وبعدين اضغط صوّر';
    }).catch(function () {
      closePhoto();
      toast('مش قادر أفتح الكاميرا — اكتب السعر بإيدك');
    });
  }

  function closePhoto() {
    photo.active = false;
    if (photo.stream) {
      try { photo.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      photo.stream = null;
    }
    try { var v = $('#photoVideo'); v.pause(); v.srcObject = null; } catch (e) {}
    $('#photoUI').classList.add('hidden');
    document.body.classList.remove('noscroll');
  }

  function shootPhoto() {
    var v = $('#photoVideo');
    if (!v || !v.videoWidth) { toast('استنى الكاميرا تفتح'); return; }
    var w = v.videoWidth, h = v.videoHeight;
    var max = 1600;
    if (w > max) { h = Math.round(h * max / w); w = max; }
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(v, 0, 0, w, h);
    closePhoto();
    ocrPhoto(c);
  }

  function ocrPhoto(canvas) {
    $('#ocrBusy').classList.remove('hidden');
    setOcrStatus('بجهّز القارئ…');
    var started = Date.now();
    runOcr(canvas).then(function (out) {
      $('#ocrBusy').classList.add('hidden');
      applyOcr(out);
    }).catch(function () {
      $('#ocrBusy').classList.add('hidden');
      toast('مش عارف أقرا الصورة — اكتب الاسم والسعر بإيدك');
    });
  }

  function applyOcr(out) {
    var got = [];
    var priceStr = out.price !== null && out.price !== undefined ? money(out.price) : '';
    if (priceStr) {
      if (!$('#pPrice').value.trim()) { $('#pPrice').value = priceStr; got.push('السعر ' + priceStr); }
      else if (parsePrice($('#pPrice').value) !== out.price) { got.push('السعر المقروء ' + priceStr + ' (سيبت اللي كتبته)'); }
    }
    if (out.name) {
      if (!$('#pName').value.trim()) { $('#pName').value = out.name; got.push('الاسم'); }
      else { got.push('اسم مقروء: ' + out.name + ' (سيبت اللي كتبته)'); }
    }
    var note = $('#ocrNote');
    if (got.length) {
      note.textContent = 'من الصورة: ' + got.join(' · ') + ' — راجعهم قبل الحفظ.';
      note.classList.remove('hidden');
    } else {
      note.textContent = 'مقدرتش أطلع اسم أو سعر واضح من الصورة. اكتبهم بإيدك.';
      note.classList.remove('hidden');
    }
    if (!out.price && !out.name) toast('مقدرتش أقرا حاجة واضحة من الصورة');
  }

  $('#btnOcr').addEventListener('click', openPhoto);
  $('#btnShoot').addEventListener('click', shootPhoto);
  $('#btnPhotoCancel').addEventListener('click', closePhoto);

  /* ================= camera scan ================= */
  var cam = { stream: null, timer: null, reader: null, detector: null, lock: null, active: false };

  function stopScan() {
    cam.active = false;
    if (cam.timer) { clearTimeout(cam.timer); cam.timer = null; }
    if (cam.reader) {
      try { cam.reader.reset(); } catch (e) {}
      try { if (cam.reader.stopContinuousDecode) cam.reader.stopContinuousDecode(); } catch (e) {}
      cam.reader = null;
    }
    cam.detector = null;
    if (cam.stream) {
      try { cam.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
      cam.stream = null;
    }
    try { var v = $('#video'); v.pause(); v.srcObject = null; } catch (e) {}
    if (cam.lock) { try { cam.lock.release(); } catch (e) {} cam.lock = null; }
    $('#scanUI').classList.add('hidden');
    document.body.classList.remove('noscroll');
    $('#scanHint').textContent = 'وجّه الكاميرا ناحية الباركود';
  }

  function failCamera(msg) {
    stopScan();
    toast(msg || 'مش قادر أفتح الكاميرا — اكتب الباركود بإيدك');
    openManual();
  }

  function startScan() {
    if (cam.active) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      failCamera('المتصفح ده مش بيدعم الكاميرا — اكتب الباركود بإيدك');
      return;
    }
    cam.active = true;
    $('#scanUI').classList.remove('hidden');
    document.body.classList.add('noscroll');
    $('#scanHint').textContent = 'بفتح الكاميرا…';

    navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    }).then(function (stream) {
      if (!cam.active) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      cam.stream = stream;
      var v = $('#video');
      v.setAttribute('playsinline', '');
      v.muted = true;
      v.srcObject = stream;
      var playing = v.play();
      if (playing && playing.catch) playing.catch(function () {});
      if (navigator.wakeLock && navigator.wakeLock.request) {
        navigator.wakeLock.request('screen').then(function (l) { cam.lock = l; }).catch(function () {});
      }
      $('#scanHint').textContent = 'وجّه الكاميرا ناحية الباركود';
      startDetector();
    }).catch(function (err) {
      var n = err && err.name ? err.name : '';
      if (n === 'NotAllowedError' || n === 'SecurityError') failCamera('الكاميرا مقفولة — اسمح للمتصفح بالكاميرا، أو اكتب الباركود بإيدك');
      else if (n === 'NotFoundError' || n === 'OverconstrainedError') failCamera('مفيش كاميرا متاحة — اكتب الباركود بإيدك');
      else failCamera('مش قادر أفتح الكاميرا — اكتب الباركود بإيدك');
    });
  }

  function startDetector() {
    var BD = window.BarcodeDetector;
    if (BD) {
      var wanted = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'code_93', 'itf', 'codabar', 'qr_code', 'data_matrix'];
      var ready = Promise.resolve(wanted);
      if (BD.getSupportedFormats) {
        ready = BD.getSupportedFormats().then(function (sup) {
          var f = wanted.filter(function (w) { return sup.indexOf(w) !== -1; });
          return f.length ? f : null;
        }).catch(function () { return wanted; });
      }
      ready.then(function (formats) {
        if (!cam.active) return;
        try { cam.detector = formats ? new BD({ formats: formats }) : new BD(); }
        catch (e) { cam.detector = null; }
        if (cam.detector) pollDetector();
        else startZxing();
      }).catch(function () { startZxing(); });
      return;
    }
    startZxing();
  }

  function pollDetector() {
    if (!cam.active || !cam.detector) return;
    var v = $('#video');
    var run = function () {
      if (!cam.active || !cam.detector) return;
      if (v.readyState >= 2) {
        cam.detector.detect(v).then(function (codes) {
          if (!cam.active) return;
          if (codes && codes.length && codes[0].rawValue) { handleCode(codes[0].rawValue); return; }
          cam.timer = setTimeout(run, 140);
        }).catch(function () { cam.timer = setTimeout(run, 350); });
      } else {
        cam.timer = setTimeout(run, 200);
      }
    };
    cam.timer = setTimeout(run, 200);
  }

  function startZxing() {
    if (!cam.active) return;
    $('#scanHint').textContent = 'بجهّز قارئ الباركود…';
    loadZXing().then(function (ok) {
      if (!cam.active) return;
      if (!ok) {
        $('#scanHint').textContent = 'قارئ الباركود محتاج نت أول مرة — اكتب الرقم بإيدك';
        return;
      }
      try {
        cam.reader = new window.ZXing.BrowserMultiFormatReader();
        cam.reader.decodeFromVideoElementContinuously($('#video'), function (result) {
          if (result && result.getText) handleCode(result.getText());
        });
        $('#scanHint').textContent = 'وجّه الكاميرا ناحية الباركود';
      } catch (e) {
        $('#scanHint').textContent = 'حصلت مشكلة في القارئ — اكتب الرقم بإيدك';
      }
    });
  }

  $('#btnScan').addEventListener('click', startScan);
  $('#btnCancelScan').addEventListener('click', stopScan);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (cam.active) stopScan();
      if (photo.active) closePhoto();
    }
  });

  /* ================= cart events ================= */
  $('#cartList').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!btn) return;
    var li = btn.closest('[data-bc]');
    if (!li) return;
    var bc = li.getAttribute('data-bc');
    var act = btn.getAttribute('data-act');
    var line = null;
    for (var i = 0; i < state.cart.length; i++) { if (state.cart[i].bc === bc) { line = state.cart[i]; break; } }
    if (!line) return;
    if (act === 'plus') { line.qty += 1; render(); }
    else if (act === 'minus') {
      if (line.qty > 1) { line.qty -= 1; render(); }
      else {
        state.cart = state.cart.filter(function (l) { return l.bc !== bc; });
        render(); toast('اتشال من السلة: ' + line.name);
      }
    } else if (act === 'edit') {
      openProductForm(bc, 'edit');
    }
  });

  $('#btnClear').addEventListener('click', function () {
    ask('خلصت الدفع؟', 'هيتمسح كل اللي في السلة. منتجاتك وأسعارها هتفضل محفوظة.', 'امسح السلة', function () {
      state.cart = [];
      render();
      toast('السلة اتمسحت — تمام');
    });
  });

  /* ================= products events ================= */
  $('#prodList').addEventListener('click', function (e) {
    var li = e.target.closest ? e.target.closest('[data-bc]') : null;
    if (!li) return;
    openProductForm(li.getAttribute('data-bc'), 'edit');
  });
  $('#search').addEventListener('input', renderProducts);

  /* ================= tabs ================= */
  function showTab(which) {
    var cart = which === 'cart';
    $('#viewCart').classList.toggle('hidden', !cart);
    $('#viewProducts').classList.toggle('hidden', cart);
    $('#tabCart').classList.toggle('active', cart);
    $('#tabProducts').classList.toggle('active', !cart);
    if (!cart) renderProducts();
    window.scrollTo(0, 0);
  }
  $('#tabCart').addEventListener('click', function () { showTab('cart'); });
  $('#tabProducts').addEventListener('click', function () { showTab('prod'); });

  /* ================= online badge ================= */
  function netBadge() {
    var b = $('#netbadge');
    var off = (typeof navigator.onLine === 'boolean') && !navigator.onLine;
    b.classList.toggle('hidden', !off);
  }
  window.addEventListener('online', netBadge);
  window.addEventListener('offline', netBadge);

  /* ================= service worker ================= */
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('scan-sw.js', { scope: './' }).catch(function () {});
    });
  }

  /* ================= boot ================= */
  load();
  render();
  netBadge();
  registerSW();
  try {
    var q = (location.search || '').toLowerCase();
    if (q.indexOf('view=products') !== -1) showTab('prod');
    else if (q.indexOf('view=cart') !== -1) showTab('cart');
  } catch (e) {}

  window.__salty = {
    state: state, handleCode: handleCode, render: render,
    parseLabel: parseLabel, runOcr: runOcr, applyOcr: applyOcr, money: money
  };
})();
