(function () {
  'use strict';

  var STORE_COUNT = 'pomodoro.count';
  var STORE_SETTINGS = 'pomodoro.settings';

  var els = {
    mode: document.getElementById('mode'),
    time: document.getElementById('time'),
    canvas: document.getElementById('dial'),
    start: document.getElementById('start'),
    pause: document.getElementById('pause'),
    reset: document.getElementById('reset'),
    count: document.getElementById('count'),
    workMin: document.getElementById('workMin'),
    breakMin: document.getElementById('breakMin'),
    msg: document.getElementById('msg')
  };
  var ctx = els.canvas.getContext('2d');

  var state = {
    mode: 'work',        // 'work' | 'break'
    running: false,
    remaining: 25 * 60 * 1000, // ms
    endAt: 0,
    timerId: null
  };
  var settings = { work: 25, brk: 5 };
  var audioCtx = null;

  // ---------- storage (失敗しても動くようにする) ----------
  function load(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* 無視 */ }
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }
  function getCount() {
    var d = load(STORE_COUNT);
    return d && d.date === today() ? d.count : 0;
  }
  function addCount() {
    var c = getCount() + 1;
    save(STORE_COUNT, { date: today(), count: c });
    els.count.textContent = c;
  }

  // ---------- 音 ----------
  function ensureAudio() {
    if (!audioCtx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) { try { audioCtx = new AC(); } catch (e) { audioCtx = null; } }
    }
    if (audioCtx && audioCtx.state === 'suspended') { audioCtx.resume(); }
  }
  function beep() {
    if (!audioCtx) { return; }
    var t0 = audioCtx.currentTime;
    [880, 1175, 1568].forEach(function (f, i) {
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      var t = t0 + i * 0.18;
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.3, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  // ---------- 描画 ----------
  function totalMs() {
    return (state.mode === 'work' ? settings.work : settings.brk) * 60 * 1000;
  }
  function draw() {
    var sec = Math.ceil(state.remaining / 1000);
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    els.time.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    document.title = els.time.textContent + ' ' + (state.mode === 'work' ? '作業' : '休憩');

    var w = els.canvas.width, h = els.canvas.height;
    var cx = w / 2, cy = h / 2, r = w / 2 - 16;
    var color = state.mode === 'work' ? '#d9534f' : '#3a9d5d';
    var ratio = Math.max(0, Math.min(1, state.remaining / totalMs()));

    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#e2ddd5';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    if (ratio > 0) {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.stroke();
    }
  }
  function renderMode() {
    els.mode.textContent = state.mode === 'work' ? '作業中' : '休憩中';
    els.mode.className = 'mode ' + state.mode;
  }
  function renderButtons() {
    els.start.disabled = state.running;
    els.pause.disabled = !state.running;
  }

  // ---------- タイマー ----------
  function tick() {
    state.remaining = state.endAt - Date.now();
    if (state.remaining <= 0) {
      switchMode();
      return;
    }
    draw();
  }
  function switchMode() {
    if (state.mode === 'work') { addCount(); }
    state.mode = state.mode === 'work' ? 'break' : 'work';
    state.remaining = totalMs();
    state.endAt = Date.now() + state.remaining;
    beep();
    renderMode();
    draw();
  }
  function start() {
    if (state.running) { return; }
    ensureAudio();
    state.running = true;
    state.endAt = Date.now() + state.remaining;
    state.timerId = setInterval(tick, 200);
    renderButtons();
  }
  function pause() {
    if (!state.running) { return; }
    tick();
    clearInterval(state.timerId);
    state.running = false;
    renderButtons();
  }
  function reset() {
    clearInterval(state.timerId);
    state.running = false;
    state.mode = 'work';
    state.remaining = totalMs();
    renderMode();
    renderButtons();
    draw();
  }

  // ---------- 設定 ----------
  function clampMinutes(v) {
    var n = parseInt(v, 10);
    if (isNaN(n)) { return null; }
    return Math.max(1, Math.min(60, n));
  }
  function onSettingChange() {
    var w = clampMinutes(els.workMin.value);
    var b = clampMinutes(els.breakMin.value);
    var invalid = (w === null || b === null ||
      String(w) !== String(els.workMin.value).trim() ||
      String(b) !== String(els.breakMin.value).trim());
    els.msg.textContent = invalid ? '1〜60 の整数で入力してください。' : '';
    if (w === null || b === null) { return; }
    settings.work = w;
    settings.brk = b;
    save(STORE_SETTINGS, settings);
    if (!state.running) {
      state.remaining = totalMs();
      draw();
    }
  }
  function onSettingBlur() {
    els.workMin.value = settings.work;
    els.breakMin.value = settings.brk;
    els.msg.textContent = '';
  }

  // ---------- 初期化 ----------
  var saved = load(STORE_SETTINGS);
  if (saved) {
    settings.work = clampMinutes(saved.work) || 25;
    settings.brk = clampMinutes(saved.brk) || 5;
  }
  els.workMin.value = settings.work;
  els.breakMin.value = settings.brk;
  els.count.textContent = getCount();
  state.remaining = totalMs();

  els.start.addEventListener('click', start);
  els.pause.addEventListener('click', pause);
  els.reset.addEventListener('click', reset);
  els.workMin.addEventListener('input', onSettingChange);
  els.breakMin.addEventListener('input', onSettingChange);
  els.workMin.addEventListener('blur', onSettingBlur);
  els.breakMin.addEventListener('blur', onSettingBlur);

  renderMode();
  renderButtons();
  draw();
})();
