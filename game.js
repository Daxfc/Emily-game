/* ===========================================================
   THE BEGINNING TO ADULTS LIFE - full part
   game.js
   Sounds (drop them in the sounds/ folder, exact names):
   btnsClick.mp3, beginningTheme.mp3, blip.mp3, blipTwo.mp3,
   walkingOnWoodSound.mp3, walkingOnGravelSound.mp3,
   doorOpenSound.mp3, forestSound.mp3, heartbeatSound.mp3,
   bonesBreakOne.mp3, bonesBreakTwo.mp3, chasingScream.mp3,
   finalJumpScare.mp3, happyBirthDaySound.mp3
   Any missing file = that sound stays silent, game runs fine.
   =========================================================== */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };

  /* ---------------- device ---------------- */
  var params = new URLSearchParams(location.search);
  var forceMobile = params.get('mobile') === '1';
  var forcePC = params.get('pc') === '1';
  var hasTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  var mobileUA = /Android|iPhone|iPad|iPod|IEMobile|Opera Mini|Mobile|Silk/i.test(navigator.userAgent);
  var IS_PC = forcePC ? true : (forceMobile ? false : (!mobileUA && !hasTouch));

  /* ---------------- game state ---------------- */
  var G = {
    stage: 0,          // 0 intro, 1 calendar, 2 cal done, 3 go-outside, 4 outside,
                       // 5 figure far lock, 6 approach, 7 dialogue, 8 twist+chase,
                       // 9 caught, 10 safe inside, 11 second look, 12 jumpscare, 13 end
    playing: false,
    name: 'Emily',
    sens: 1,
    nightT: 0,
    nightOn: false,
    dlgIdx: 0,
    outsideOnce: false
  };
  try { G.name = localStorage.getItem('emilyName') || 'Emily'; } catch (e) {}

  /* ---------------- sound manager ---------------- */
  var Sfx = {
    loops: {},   // name -> {a:Audio, ok:bool, vol:number, playing:bool}
    paused: [],  // loops paused by the settings menu

    def: function (name, file, vol) {
      this.loops[name] = { a: null, ok: true, vol: vol, playing: false, file: file, fade: null };
    },
    load: function (name) {
      var L = this.loops[name];
      if (!L || L.a || !L.ok) return L;
      var a = new Audio(L.file);
      a.preload = 'auto';
      a.loop = true;
      a.volume = L.vol;
      a.addEventListener('error', function () { L.ok = false; L.a = null; });
      L.a = a;
      return L;
    },
    startLoop: function (name, fadeMs) {
      var L = this.load(name);
      if (!L || !L.ok || !L.a) return;
      if (L.playing) return;
      L.playing = true;
      var a = L.a;
      var target = L.vol;
      if (fadeMs) {
        a.volume = 0;
        this._fade(a, target, fadeMs);
      } else {
        a.volume = target;
      }
      var p = a.play(); if (p && p.catch) p.catch(function () {});
    },
    stopLoop: function (name, fadeMs) {
      var L = this.loops[name];
      if (!L || !L.a || !L.playing) { if (L) L.playing = false; return; }
      L.playing = false;
      var a = L.a;
      if (fadeMs) {
        this._fade(a, 0, fadeMs, function () { try { a.pause(); a.currentTime = 0; } catch (e) {} });
      } else {
        try { a.pause(); a.currentTime = 0; } catch (e) {}
      }
    },
    _fade: function (a, target, ms, done) {
      if (a._fadeTimer) clearInterval(a._fadeTimer);
      var steps = Math.max(1, Math.round(ms / 60));
      var from = a.volume;
      var i = 0;
      a._fadeTimer = setInterval(function () {
        i++;
        a.volume = Math.max(0, Math.min(1, from + (target - from) * (i / steps)));
        if (i >= steps) { clearInterval(a._fadeTimer); a._fadeTimer = null; if (done) done(); }
      }, 60);
    },
    pauseAll: function () {
      this.paused = [];
      for (var n in this.loops) {
        var L = this.loops[n];
        if (L.a && L.playing && !L.a.paused) {
          this.paused.push(n);
          try { L.a.pause(); } catch (e) {}
        }
      }
    },
    resumeAll: function () {
      var list = this.paused.slice();
      this.paused = [];
      list.forEach(function (n) {
        var L = Sfx.loops[n];
        if (L && L.a && L.playing) { var p = L.a.play(); if (p && p.catch) p.catch(function () {}); }
      });
    },
    stopAllLoops: function () {
      for (var n in this.loops) this.stopLoop(n);
    }
  };

  // one-shot pool (rapid retrigger sounds)
  function makePool(file, vol, size, rate) {
    var pool = [], ready = false, cur = 0;
    var probe = new Audio();
    probe.preload = 'auto';
    probe.addEventListener('canplaythrough', function () {
      ready = true;
      for (var i = 0; i < size; i++) {
        var a = new Audio(file);
        a.preload = 'auto'; a.volume = vol;
        pool.push(a);
      }
    }, { once: true });
    probe.addEventListener('error', function () {}, { once: true });
    probe.src = file;
    return {
      play: function () {
        if (!ready) return;
        var a = pool[cur++ % pool.length];
        try {
          a.pause(); a.currentTime = 0;
          if (rate) a.playbackRate = rate[0] + Math.random() * (rate[1] - rate[0]);
          var p = a.play(); if (p && p.catch) p.catch(function () {});
        } catch (e) {}
      }
    };
  }

  function makeShot(file, vol) {
    var a = null, ok = true;
    var probe = new Audio();
    probe.preload = 'auto';
    probe.addEventListener('canplaythrough', function () {
      a = new Audio(file); a.preload = 'auto'; a.volume = vol;
    }, { once: true });
    probe.addEventListener('error', function () { ok = false; }, { once: true });
    probe.src = file;
    return {
      play: function () {
        if (!ok || !a) return;
        try { a.pause(); a.currentTime = 0; var p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
    };
  }

  // pools + shots + loops
  var Blip   = makePool('sounds/blip.mp3', 0.35, 4, [0.93, 1.09]);
  var Blip2  = makePool('sounds/blipTwo.mp3', 0.42, 4, [0.7, 0.82]);
  var BtnClk = makePool('sounds/btnsClick.mp3', 0.55, 3, null);
  var ShotDoor  = makeShot('sounds/doorOpenSound.mp3', 0.9);
  var ShotBone1 = makeShot('sounds/bonesBreakOne.mp3', 0.9);
  var ShotBone2 = makeShot('sounds/bonesBreakTwo.mp3', 0.9);
  var ShotJump  = makeShot('sounds/finalJumpScare.mp3', 1.0);
  var ShotBday  = makeShot('sounds/happyBirthDaySound.mp3', 0.95);
  var ShotWake  = makeShot('sounds/gettingUpFromBedSoumd.mp3', 0.9);

  Sfx.def('theme',   'sounds/beginningTheme.mp3', 0.55);
  Sfx.def('wood',    'sounds/walkingOnWoodSound.mp3', 0.6);
  Sfx.def('gravel',  'sounds/walkingOnGravelSound.mp3', 0.65);
  Sfx.def('forest',  'sounds/forestSound.mp3', 0.55);
  Sfx.def('heart',   'sounds/heartbeatSound.mp3', 0.7);
  Sfx.def('scream',  'sounds/chasingScream.mp3', 0.85);

  /* ---------------- dialogue bar ---------------- */
  var Dlg = {
    box: $('#dialog'),
    nameEl: $('#dialogName'),
    textEl: $('#dialogText'),
    nextEl: $('#dialogNext'),
    full: '', i: 0, typing: false, done: false, timer: 0,
    onAdvance: null, auto: false, autoTimer: 0, opts: null,

    show: function () { this.box.classList.remove('hidden'); this.box.classList.add('show'); },
    hide: function () {
      this.box.classList.remove('show');
      this.nextEl.classList.remove('show');
      this.done = false; this.typing = false; this.auto = false;
      clearTimeout(this.timer); clearTimeout(this.autoTimer);
    },
    say: function (text, onAdvance, opts) {
      clearTimeout(this.timer); clearTimeout(this.autoTimer);
      opts = opts || {};
      this.opts = opts;
      this.full = text;
      this.i = 0;
      this.typing = true;
      this.done = false;
      this.auto = !!opts.autoMs;
      this.onAdvance = onAdvance || null;
      this.textEl.textContent = '';
      this.nextEl.classList.remove('show');
      this.nameEl.textContent = opts.horror ? '???' : (opts.name || G.name);
      this.box.classList.toggle('horror', !!opts.horror);
      this.show();
      this.step();
    },
    _esc: function (s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;'); },
    _render: function () {
      var part = this.full.slice(0, this.i);
      if (this.opts && this.opts.redShake) {
        var html = '';
        for (var k = 0; k < part.length; k++) {
          var c = part.charAt(k);
          html += (c === ' ') ? ' ' : '<span class="shake">' + this._esc(c) + '</span>';
        }
        this.textEl.innerHTML = html;
      } else {
        this.textEl.textContent = part;
      }
    },
    step: function () {
      if (!this.typing) return;
      if (this.i >= this.full.length) { this.finish(); return; }
      var ch = this.full.charAt(this.i++);
      this._render();
      var slow = this.opts && this.opts.redShake;
      if (ch !== ' ') (this.opts && this.opts.horror ? Blip2 : Blip).play();
      var delay = slow ? 170 : 33;
      if (!slow) {
        if (ch === ' ') delay = 48;
        if (ch === ',' || ch === '.') delay = 150;
        if (ch === '?') delay = 190;
      }
      var self = this;
      this.timer = setTimeout(function () { self.step(); }, delay);
    },
    finish: function () {
      clearTimeout(this.timer);
      this.typing = false;
      this.done = true;
      this.i = this.full.length;
      this._render();
      if (this.auto) {
        var self = this;
        var ms = (this.opts && this.opts.autoMs) || 2000;
        this.autoTimer = setTimeout(function () {
          var cb = self.onAdvance;
          self.onAdvance = null;
          self.hide();
          if (cb) cb();
        }, ms);
        return;
      }
      this.nextEl.classList.add('show');
    },
    tap: function () {
      if (this.auto) {
        if (this.typing) { this.finish(); return true; }
        return true; // auto lines dismiss themselves
      }
      if (this.typing) { this.finish(); return true; }
      if (this.done && this.box.classList.contains('show')) {
        var cb = this.onAdvance;
        this.onAdvance = null;
        this.done = false;
        this.nextEl.classList.remove('show');
        if (cb) cb(); else this.hide();
        return true;
      }
      return false;
    }
  };

  /* ---------------- task list ---------------- */
  var Tasks = {
    el: $('#tasks'),
    body: $('#taskBody'),
    set: function (text, done) {
      this.body.innerHTML = '<div class="task-item"><i class="fa-solid fa-circle-dot"></i><span></span></div>';
      var item = this.body.querySelector('.task-item');
      item.querySelector('span').textContent = text;
      if (done) {
        item.classList.add('done');
        item.querySelector('i').className = 'fa-solid fa-check';
      }
      this.el.classList.add('show');
      this.el.classList.remove('flash');
      void this.el.offsetWidth;
      this.el.classList.add('flash');
    },
    complete: function () {
      var item = this.body.querySelector('.task-item');
      if (!item) return;
      item.classList.add('done');
      var icon = item.querySelector('i');
      if (icon) icon.className = 'fa-solid fa-check';
    },
    hide: function () { this.el.classList.remove('show'); }
  };

  /* ---------------- input: joystick + keys + look ---------------- */
  var Input = {
    joy: { x: 0, y: 0, active: false, id: null, cx: 0, cy: 0 },
    look: { active: false, id: null, x: 0, y: 0, moved: 0 },
    keys: {},
    enabled: false,
    onTap: null,
    onDoorKey: null
  };

  function bindInput() {
    var stick = $('#stick');
    var knob = $('#stickKnob');

    function joyMove(x, y) {
      var dx = x - Input.joy.cx, dy = y - Input.joy.cy;
      var r = 40;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > r) { dx = dx / len * r; dy = dy / len * r; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      Input.joy.x = dx / r;
      Input.joy.y = dy / r;
    }
    function joyEnd() {
      Input.joy.x = 0; Input.joy.y = 0; Input.joy.active = false; Input.joy.id = null;
      knob.style.transform = '';
    }

    // desktop pointer lock: mouse look without holding a button (cursor hidden)
    function lockPointer() {
      if (!IS_PC || !View.renderer) return;
      try {
        var el = View.renderer.domElement;
        var p = el.requestPointerLock();
        if (p && p.catch) p.catch(function () {});
      } catch (e) {}
    }
    G.lockPointer = lockPointer;
    document.addEventListener('mousemove', function (e) {
      if (IS_PC && document.pointerLockElement) {
        View.look(e.movementX || 0, e.movementY || 0);
      }
    });

    window.addEventListener('pointerdown', function (e) {
      var t = e.target;
      if (t && t.closest && t.closest('button, #doorPrompt, #settingsPanel, input, a')) return;
      if (t && t.closest && t.closest('#gate')) return;
      if (G.stage >= 12) {
        // cinematic/jumpscare: no pointer re-lock, but still track the press so a
        // left click / tap can advance the dialogue (was Space-only before)
        Input.look.active = true;
        Input.look.id = e.pointerId;
        Input.look.x = e.clientX;
        Input.look.y = e.clientY;
        Input.look.moved = 0;
        return;
      }
      // re-lock after Esc or any lock loss while playing (click = the needed gesture)
      if (IS_PC && G.playing && !document.pointerLockElement) lockPointer();
      var rect = stick.getBoundingClientRect();
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      var dx = e.clientX - cx, dy = e.clientY - cy;
      var inJoy = !IS_PC && stick.classList.contains('show') &&
        Math.sqrt(dx * dx + dy * dy) < rect.width * 1.25;

      if (inJoy) {
        Input.joy.active = true;
        Input.joy.id = e.pointerId;
        Input.joy.cx = cx; Input.joy.cy = cy;
        joyMove(e.clientX, e.clientY);
        return;
      }
      Input.look.active = true;
      Input.look.id = e.pointerId;
      Input.look.x = e.clientX;
      Input.look.y = e.clientY;
      Input.look.moved = 0;
    }, { passive: true });

    window.addEventListener('pointermove', function (e) {
      if (Input.joy.active && e.pointerId === Input.joy.id) { joyMove(e.clientX, e.clientY); return; }
      if (Input.look.active && e.pointerId === Input.look.id) {
        var dx = e.clientX - Input.look.x;
        var dy = e.clientY - Input.look.y;
        Input.look.x = e.clientX; Input.look.y = e.clientY;
        Input.look.moved += Math.abs(dx) + Math.abs(dy);
        View.look(dx, dy);
      }
    }, { passive: true });

    function up(e) {
      if (Input.joy.active && e.pointerId === Input.joy.id) { joyEnd(); return; }
      if (Input.look.active && e.pointerId === Input.look.id) {
        // PC: a left click is always a tap (mouse movement while pointer-locked
        // must not cancel it). Touch: only count it as a tap if the finger did not drag.
        var tapped = IS_PC ? (e.button === 0) : Input.look.moved < 14;
        Input.look.active = false;
        Input.look.id = null;
        if (tapped && Input.onTap) Input.onTap();
      }
    }
    window.addEventListener('pointerup', up, { passive: true });
    window.addEventListener('pointercancel', up, { passive: true });

    // keyboard (PC)
    window.addEventListener('keydown', function (e) {
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      var k = e.key.toLowerCase();
      Input.keys[k] = true;
      if (k === 'arrowup' || k === 'arrowdown' || k === 'arrowleft' || k === 'arrowright' || k === ' ') e.preventDefault();
      if (k === 'f' && Input.onDoorKey) Input.onDoorKey();
      if (k === ' ' && Input.onTap) Input.onTap();
    });
    window.addEventListener('keyup', function (e) {
      Input.keys[e.key.toLowerCase()] = false;
    });

    window.addEventListener('gesturestart', function (e) { e.preventDefault(); });
    document.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    }, { passive: false });
  }

  /* ---------------- three.js world ---------------- */
  var View = {
    renderer: null, scene: null, camera: null,
    colliders: [], lamp: null, lampBase: 0.95,
    ready: false, enabled: false, standing: false,
    yaw: 2.4, pitch: 0.95, pos: null, eyeY: 1.02,
    walkSpeed: 1.85, baseSpeed: 1.85, area: 'room'
  };

  function canvasTex(w, h, draw, repeatX, repeatY) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    var t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeatX) t.repeat.set(repeatX, repeatY || repeatX);
    return t;
  }

  function noise(g, w, h, amount, alpha) {
    for (var i = 0; i < amount; i++) {
      var x = Math.random() * w, y = Math.random() * h;
      var v = Math.random();
      g.fillStyle = 'rgba(' + (v > 0.5 ? '255,255,255' : '0,0,0') + ',' + (Math.random() * alpha) + ')';
      g.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
  }

  var TEX = {};

  function drawScaryFace(g, w, h) {
    // procedural black face - hollow eyes, torn grin
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    var cx = w / 2;
    var grd = g.createRadialGradient(cx, h * 0.42, 10, cx, h * 0.42, w * 0.6);
    grd.addColorStop(0, 'rgba(38,38,44,.9)');
    grd.addColorStop(0.6, 'rgba(8,8,10,.6)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    // eyes: white hollow ovals, slightly tilted
    function eye(x, y, rx, ry, rot) {
      g.save();
      g.translate(x, y); g.rotate(rot);
      var eg = g.createRadialGradient(0, 0, 1, 0, 0, rx);
      eg.addColorStop(0, 'rgba(255,250,240,.98)');
      eg.addColorStop(0.55, 'rgba(230,220,205,.85)');
      eg.addColorStop(1, 'rgba(230,220,205,0)');
      g.fillStyle = eg;
      g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 6.3); g.fill();
      g.fillStyle = 'rgba(0,0,0,.9)';
      g.beginPath(); g.ellipse(0, ry * 0.15, rx * 0.28, ry * 0.42, 0, 0, 6.3); g.fill();
      g.restore();
    }
    eye(cx - w * 0.16, h * 0.34, w * 0.085, h * 0.075, -0.18);
    eye(cx + w * 0.16, h * 0.34, w * 0.085, h * 0.075, 0.18);
    // wide torn grin
    g.strokeStyle = 'rgba(235,228,215,.92)';
    g.lineWidth = w * 0.02;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - w * 0.24, h * 0.60);
    g.quadraticCurveTo(cx, h * 0.78, cx + w * 0.24, h * 0.60);
    g.stroke();
    // teeth notches
    g.lineWidth = w * 0.012;
    for (var t = -4; t <= 4; t++) {
      var tx = cx + t * w * 0.045;
      var ty = h * 0.60 + (1 - Math.abs(t) / 5) * h * 0.085;
      g.beginPath(); g.moveTo(tx, ty - h * 0.02); g.lineTo(tx + w * 0.006, ty + h * 0.035); g.stroke();
    }
    // cracks / veins
    g.strokeStyle = 'rgba(120,118,125,.35)';
    g.lineWidth = 1.5;
    for (var c = 0; c < 12; c++) {
      var sx = Math.random() * w, sy = Math.random() * h;
      g.beginPath(); g.moveTo(sx, sy);
      for (var s = 0; s < 4; s++) {
        sx += (Math.random() - 0.5) * w * 0.16;
        sy += Math.random() * h * 0.09;
        g.lineTo(sx, sy);
      }
      g.stroke();
    }
    // dark drips under the grin
    g.fillStyle = 'rgba(70,8,14,.5)';
    for (var d = 0; d < 7; d++) {
      var dx = cx - w * 0.2 + Math.random() * w * 0.4;
      var dy = h * 0.66 + Math.random() * h * 0.05;
      g.fillRect(dx, dy, w * 0.008, h * (0.04 + Math.random() * 0.1));
    }
  }

  function buildTextures() {
    TEX.wall = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = '#3a2a1e'; g.fillRect(0, 0, w, h);
      var boards = 6, bh = h / boards;
      for (var i = 0; i < boards; i++) {
        var v = 50 + Math.random() * 24;
        g.fillStyle = 'rgb(' + Math.round(v) + ',' + Math.round(v * 0.72) + ',' + Math.round(v * 0.52) + ')';
        g.fillRect(0, i * bh, w, bh - 3);
        for (var k = 0; k < 44; k++) {
          g.strokeStyle = 'rgba(22,13,8,' + (0.04 + Math.random() * 0.14) + ')';
          g.beginPath();
          var y = i * bh + Math.random() * bh;
          g.moveTo(0, y);
          g.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 7, w * 0.7, y + (Math.random() - 0.5) * 7, w, y + (Math.random() - 0.5) * 5);
          g.stroke();
        }
        g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, i * bh + bh - 4, w, 4);
        g.fillStyle = 'rgba(255,226,190,.06)'; g.fillRect(0, i * bh, w, 2);
        if (Math.random() < 0.7) {
          var kx = Math.random() * w, ky = i * bh + 8 + Math.random() * (bh - 20);
          g.strokeStyle = 'rgba(30,18,10,.35)';
          for (var n = 1; n < 4; n++) { g.beginPath(); g.ellipse(kx, ky, 3 + n * 2.4, 2 + n * 1.6, 0, 0, 6.3); g.stroke(); }
        }
      }
      var grad = g.createLinearGradient(0, h, 0, h * 0.55);
      grad.addColorStop(0, 'rgba(0,0,0,.45)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      noise(g, w, h, 3200, 0.05);
    }, 2, 1);

    TEX.floor = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = '#2a2019'; g.fillRect(0, 0, w, h);
      var planks = 8, ph = h / planks;
      for (var i = 0; i < planks; i++) {
        var v = 34 + Math.random() * 16;
        g.fillStyle = 'rgb(' + (v + 10) + ',' + (v + 4) + ',' + (v) + ')';
        g.fillRect(0, i * ph, w, ph - 1);
        g.strokeStyle = 'rgba(0,0,0,.55)';
        g.beginPath(); g.moveTo(0, i * ph); g.lineTo(w, i * ph); g.stroke();
        for (var k = 0; k < 26; k++) {
          g.strokeStyle = 'rgba(0,0,0,' + (Math.random() * 0.22) + ')';
          g.beginPath();
          var y = i * ph + Math.random() * ph;
          g.moveTo(Math.random() * w, y);
          g.lineTo(Math.random() * w, y + (Math.random() - 0.5) * 3);
          g.stroke();
        }
      }
      noise(g, w, h, 5000, 0.06);
    }, 2, 2);

    TEX.calendar = canvasTex(320, 400, function (g, w, h) {
      g.fillStyle = '#d9d0bd'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#8d1a25'; g.fillRect(0, 0, w, 62);
      g.fillStyle = '#efe7d6';
      g.font = 'bold 30px Georgia, serif';
      g.textAlign = 'center';
      g.fillText('NOVEMBER', w / 2, 42);
      var days = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
      g.font = '13px Arial'; g.fillStyle = '#5b5346';
      for (var d = 0; d < 7; d++) g.fillText(days[d], 26 + d * 40, 88);
      g.font = '16px Arial';
      for (var r = 0; r < 5; r++) {
        for (var c2 = 0; c2 < 7; c2++) {
          var n = r * 7 + c2 + 1;
          if (n > 30) break;
          var x = 26 + c2 * 40, y = 116 + r * 54;
          g.fillStyle = '#3b342b';
          g.fillText(String(n), x, y);
          if (n === 30) {
            g.strokeStyle = 'rgba(150,20,30,.9)'; g.lineWidth = 3;
            g.beginPath(); g.arc(x, y - 5, 15, 0, 6.3); g.stroke();
          }
        }
      }
      noise(g, w, h, 1400, 0.07);
    });

    TEX.door = canvasTex(256, 512, function (g, w, h) {
      g.fillStyle = '#241a15'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 8;
      g.strokeRect(26, 26, w - 52, 200);
      g.strokeRect(26, 260, w - 52, 210);
      g.strokeStyle = 'rgba(120,90,60,.16)'; g.lineWidth = 2;
      g.strokeRect(36, 36, w - 72, 180);
      g.strokeRect(36, 270, w - 72, 190);
      noise(g, w, h, 2200, 0.06);
    });

    TEX.wood = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#2a1e18'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 70; i++) {
        g.strokeStyle = 'rgba(0,0,0,' + (0.05 + Math.random() * 0.2) + ')';
        g.beginPath();
        var y = Math.random() * h;
        g.moveTo(0, y);
        g.bezierCurveTo(w * 0.3, y + (Math.random() - 0.5) * 12, w * 0.7, y + (Math.random() - 0.5) * 12, w, y);
        g.stroke();
      }
      noise(g, w, h, 1800, 0.05);
    });

    TEX.mirror = canvasTex(256, 384, function (g, w, h) {
      var grad = g.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#3d4550'); grad.addColorStop(0.45, '#232a33'); grad.addColorStop(1, '#141a20');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(220,230,240,.45)';
      for (var i = 0; i < 9; i++) {
        g.lineWidth = 0.6 + Math.random();
        g.beginPath();
        var x = w * (0.3 + Math.random() * 0.4), y = h * (0.3 + Math.random() * 0.4);
        g.moveTo(x, y);
        for (var s = 0; s < 4; s++) { x += (Math.random() - 0.5) * 110; y += (Math.random() - 0.5) * 110; g.lineTo(x, y); }
        g.stroke();
      }
      noise(g, w, h, 1200, 0.05);
    });

    TEX.clock = canvasTex(256, 256, function (g, w, h) {
      g.fillStyle = '#d8d0bd'; g.beginPath(); g.arc(128, 128, 120, 0, 6.3); g.fill();
      g.strokeStyle = '#241a14'; g.lineWidth = 6; g.stroke();
      g.fillStyle = '#2a201a';
      for (var i = 0; i < 12; i++) {
        var a = i / 12 * Math.PI * 2;
        g.save(); g.translate(128 + Math.cos(a) * 96, 128 + Math.sin(a) * 96);
        g.rotate(a); g.fillRect(-2, -9, 4, 18); g.restore();
      }
      g.strokeStyle = '#1b1410'; g.lineWidth = 7;
      g.beginPath(); g.moveTo(128, 128); g.lineTo(128, 62); g.stroke();
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(128, 128); g.lineTo(178, 152); g.stroke();
      g.fillStyle = '#7d1120'; g.beginPath(); g.arc(128, 128, 7, 0, 6.3); g.fill();
      noise(g, w, h, 700, 0.06);
    });

    TEX.web = canvasTex(256, 256, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(225,225,225,.5)'; g.lineWidth = 1.2;
      var cx = 20, cy = 20;
      for (var i = 0; i < 8; i++) {
        var a = i / 8 * Math.PI / 2 + 0.1;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * 250, cy + Math.sin(a) * 250); g.stroke();
      }
      for (var r = 26; r < 220; r += 30) {
        g.beginPath(); g.arc(cx, cy, r, 0.06, Math.PI / 2 - 0.02); g.stroke();
      }
    });

    // gravel path
    TEX.gravel = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = '#6b6257'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 2600; i++) {
        var v = 80 + Math.random() * 90;
        g.fillStyle = 'rgb(' + Math.round(v) + ',' + Math.round(v * 0.94) + ',' + Math.round(v * 0.85) + ')';
        var r = 1 + Math.random() * 3.4;
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h, r, r * (0.6 + Math.random() * 0.6), Math.random() * 3, 0, 6.3);
        g.fill();
      }
      for (var d = 0; d < 260; d++) {
        g.fillStyle = 'rgba(30,26,20,' + (0.05 + Math.random() * 0.12) + ')';
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h, 4 + Math.random() * 16, 3 + Math.random() * 10, Math.random() * 3, 0, 6.3);
        g.fill();
      }
      noise(g, w, h, 2600, 0.06);
    }, 1, 14);

    // forest floor
    TEX.grass = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = '#33402a'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 3200; i++) {
        var v = Math.random();
        g.strokeStyle = 'rgba(' + Math.round(40 + v * 50) + ',' + Math.round(62 + v * 55) + ',' + Math.round(30 + v * 32) + ',' + (0.3 + Math.random() * 0.5) + ')';
        g.lineWidth = 1;
        var x = Math.random() * w, y = Math.random() * h;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 5, y - 3 - Math.random() * 6); g.stroke();
      }
      for (var d = 0; d < 160; d++) {
        g.fillStyle = 'rgba(18,22,12,' + (0.1 + Math.random() * 0.2) + ')';
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h, 6 + Math.random() * 22, 4 + Math.random() * 14, Math.random() * 3, 0, 6.3);
        g.fill();
      }
      noise(g, w, h, 1500, 0.05);
    }, 26, 18);

    // wooden siding for the house exterior (horizontal planks, US house)
    TEX.siding = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = '#6d5136'; g.fillRect(0, 0, w, h);
      for (var y = 0; y < h; y += 42) {
        var v = 0.85 + Math.random() * 0.3;
        g.fillStyle = 'rgb(' + Math.round(124 * v) + ',' + Math.round(94 * v) + ',' + Math.round(63 * v) + ')';
        g.fillRect(0, y + 2, w, 38);
        g.fillStyle = 'rgba(20,12,6,.55)';
        g.fillRect(0, y, w, 3);
        for (var s = 0; s < 6; s++) {
          g.strokeStyle = 'rgba(70,48,28,' + (0.15 + Math.random() * 0.25) + ')';
          g.lineWidth = 1;
          var yy = y + 6 + Math.random() * 30;
          g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(w * 0.3, yy + 3, w * 0.7, yy - 3, w, yy + 2); g.stroke();
        }
      }
      noise(g, w, h, 1400, 0.06);
    }, 3, 3);

    // gray asphalt path (clearly different from the grass)
    TEX.brick = canvasTex(512, 512, function (g, w, h) {
      g.fillStyle = '#3f3f43'; g.fillRect(0, 0, w, h);
      noise(g, w, h, 5200, 0.10);
      // small pale stones in the asphalt
      for (var d = 0; d < 430; d++) {
        var v = Math.round(95 + Math.random() * 110);
        g.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 8) + ',' + (0.10 + Math.random() * 0.20) + ')';
        g.beginPath();
        g.ellipse(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.4, 1 + Math.random() * 2.0, Math.random() * 3, 0, 6.3);
        g.fill();
      }
      // a few faint cracks
      g.strokeStyle = 'rgba(18,18,20,0.28)'; g.lineWidth = 1;
      for (var c = 0; c < 7; c++) {
        g.beginPath();
        var cx = Math.random() * w, cy = Math.random() * h;
        g.moveTo(cx, cy);
        for (var s = 0; s < 5; s++) { cx += (Math.random() - 0.5) * 60; cy += (Math.random() - 0.5) * 60; g.lineTo(cx, cy); }
        g.stroke();
      }
    });

    // soft cloud
    TEX.cloud = canvasTex(256, 128, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      for (var i = 0; i < 16; i++) {
        var x = 30 + Math.random() * (w - 60), y = 34 + Math.random() * (h - 62);
        var r = 15 + Math.random() * 26;
        var gr = g.createRadialGradient(x, y, 2, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,.5)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    });

    // the figure's face
    TEX.face = canvasTex(256, 320, function (g, w, h) { drawScaryFace(g, w, h); });
  }

  function box(w, h, d, x, y, z, mat, collide) {
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    View.scene.add(m);
    if (collide) View.colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    return m;
  }

  var Door = { group: null, angle: 0, target: 0, open: false, animating: false };
  var DOOR = { hingeX: -1.225, z: 2.47, cx: -0.75 };

  function buildRoom() {
    var scene = View.scene;
    var matWall = new THREE.MeshStandardMaterial({ map: TEX.wall, roughness: 0.96, metalness: 0 });
    var matFloor = new THREE.MeshStandardMaterial({ map: TEX.floor, roughness: 0.9, metalness: 0 });
    var matCeil = new THREE.MeshStandardMaterial({ color: 0x2e2419, roughness: 1 });
    var matWood = new THREE.MeshStandardMaterial({ map: TEX.wood, roughness: 0.85 });
    var matCloth = new THREE.MeshStandardMaterial({ color: 0x2a2733, roughness: 1 });
    var matSheet = new THREE.MeshStandardMaterial({ color: 0x4a4653, roughness: 1 });
    var matPillow = new THREE.MeshStandardMaterial({ color: 0x5a5563, roughness: 1 });
    var matMetal = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.5, metalness: 0.6 });

    var floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), matFloor);
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    var ceil = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), matCeil);
    ceil.rotation.x = Math.PI / 2; ceil.position.y = 2.5; scene.add(ceil);

    // walls: front wall built around the doorway (door gap x -1.22..-0.28)
    box(1.78, 2.5, 0.12, -2.11, 1.25, 2.56, matWall);   // left of door
    box(3.34, 2.5, 0.12, 1.39, 1.25, 2.56, matWall);    // right of door
    box(0.94, 0.45, 0.12, -0.75, 2.275, 2.56, matWall); // above door
    box(0.12, 2.5, 5, -3.06, 1.25, 0, matWall);
    box(0.12, 2.5, 5, 3.06, 1.25, 0, matWall);
    // back wall around window
    box(3.8, 2.5, 0.12, -1.1, 1.25, -2.56, matWall);
    box(0.8, 2.5, 0.12, 2.6, 1.25, -2.56, matWall);
    box(1.4, 0.95, 0.12, 1.5, 0.475, -2.56, matWall);
    box(1.4, 0.45, 0.12, 1.5, 2.275, -2.56, matWall);
    // skirting
    box(6, 0.09, 0.05, 0, 0.045, 2.49, matWood);
    box(0.05, 0.09, 5, -2.99, 0.045, 0, matWood);
    box(0.05, 0.09, 5, 2.99, 0.045, 0, matWood);

    // bed
    var bedX = -2.28, bedZ = -0.95;
    box(1.3, 0.22, 2.1, bedX, 0.34, bedZ, matWood, true);
    box(1.3, 0.16, 0.06, bedX, 0.72, bedZ - 1.05, matWood);
    box(1.22, 0.18, 2.0, bedX, 0.54, bedZ, matCloth);
    box(1.24, 0.1, 1.5, bedX, 0.6, bedZ + 0.22, matSheet);
    box(0.5, 0.12, 0.3, bedX, 0.68, bedZ - 0.78, matPillow);
    [[-0.55, -0.95], [0.55, -0.95], [-0.55, 0.95], [0.55, 0.95]].forEach(function (p) {
      box(0.08, 0.24, 0.08, bedX + p[0], 0.12, bedZ + p[1], matWood);
    });

    // nightstand + lamp + calendar
    var nsX = -1.32, nsZ = -2.1;
    box(0.44, 0.52, 0.44, nsX, 0.26, nsZ, matWood, true);
    box(0.46, 0.04, 0.46, nsX, 0.54, nsZ, matWood);
    box(0.36, 0.02, 0.02, nsX, 0.36, nsZ + 0.225, matMetal);
    box(0.16, 0.05, 0.16, nsX, 0.58, nsZ, matMetal);
    var lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 8), matMetal);
    lampStem.position.set(nsX, 0.72, nsZ); scene.add(lampStem);
    var shade = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.2, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x3a2c22, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x2a1408, emissiveIntensity: 0.6 }));
    shade.position.set(nsX, 0.9, nsZ); scene.add(shade);
    View.lamp = new THREE.PointLight(0xffb070, 1.15, 6.5, 2);
    View.lamp.position.set(nsX, 0.88, nsZ); scene.add(View.lamp);

    var cal = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.52),
      new THREE.MeshStandardMaterial({ map: TEX.calendar, roughness: 0.95 }));
    cal.position.set(-1.16, 1.28, -2.485); scene.add(cal);
    View.calendarPoint = new THREE.Vector3(-1.16, 1.0, -2.2);

    // table + chair
    var tX = 1.55, tZ = -1.55;
    box(0.9, 0.05, 0.9, tX, 0.74, tZ, matWood, true);
    [[-0.38, -0.38], [0.38, -0.38], [-0.38, 0.38], [0.38, 0.38]].forEach(function (p) {
      box(0.06, 0.72, 0.06, tX + p[0], 0.36, tZ + p[1], matWood);
    });
    box(0.42, 0.05, 0.42, tX, 0.45, tZ + 0.78, matWood, true);
    box(0.42, 0.5, 0.05, tX, 0.7, tZ + 0.98, matWood);
    [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]].forEach(function (p) {
      box(0.05, 0.45, 0.05, tX + p[0], 0.22, tZ + 0.78 + p[1], matWood);
    });

    // wardrobe
    box(0.55, 2.05, 1.3, 2.7, 1.02, 0.55, matWood, true);
    box(0.02, 1.9, 0.02, 2.41, 1.02, 0.55, matMetal);
    box(0.03, 0.06, 0.03, 2.39, 1.05, 0.35, matMetal);
    box(0.03, 0.06, 0.03, 2.39, 1.05, 0.75, matMetal);

    // door on a hinge group
    var doorMat = new THREE.MeshStandardMaterial({ map: TEX.door, roughness: 0.85 });
    Door.group = new THREE.Group();
    Door.group.position.set(DOOR.hingeX, 0, DOOR.z);
    var doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.94, 2.05, 0.06), doorMat);
    doorMesh.position.set(0.475, 1.02, 0);
    doorMesh.castShadow = true;
    Door.group.add(doorMesh);
    var knob = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 10), matMetal);
    knob.position.set(0.87, 1.0, -0.05);
    Door.group.add(knob);
    scene.add(Door.group);
    box(0.08, 2.15, 0.14, -1.26, 1.07, 2.47, matWood);
    box(0.08, 2.15, 0.14, -0.24, 1.07, 2.47, matWood);
    box(1.1, 0.1, 0.14, -0.75, 2.14, 2.47, matWood);

    // window + curtains
    var frameMat = new THREE.MeshStandardMaterial({ color: 0x1d1714, roughness: 0.9 });
    box(1.46, 0.06, 0.1, 1.5, 0.95, -2.5, frameMat);
    box(1.46, 0.06, 0.1, 1.5, 2.05, -2.5, frameMat);
    box(0.06, 1.1, 0.1, 0.79, 1.5, -2.5, frameMat);
    box(0.06, 1.1, 0.1, 2.21, 1.5, -2.5, frameMat);
    box(0.05, 1.1, 0.06, 1.5, 1.5, -2.5, frameMat);
    box(1.4, 0.05, 0.06, 1.5, 1.5, -2.5, frameMat);
    var glass = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x9fb8cc, transparent: true, opacity: 0.07, roughness: 0.1, metalness: 0.2 }));
    glass.position.set(1.5, 1.5, -2.52); scene.add(glass);
    var curMat = new THREE.MeshStandardMaterial({ color: 0x241d22, roughness: 1, side: THREE.DoubleSide });
    var curL = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 1.4), curMat);
    curL.position.set(0.68, 1.45, -2.4); curL.rotation.y = 0.12; scene.add(curL);
    var curR = curL.clone(); curR.position.set(2.32, 1.45, -2.4); curR.rotation.y = -0.12; scene.add(curR);

    // forest seen through the window (back side, -z); trees stand on the main grass plane
    var trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2b1f, roughness: 1 });
    var leafMat = new THREE.MeshStandardMaterial({ color: 0x35482c, roughness: 1 });
    var leafMat2 = new THREE.MeshStandardMaterial({ color: 0x2b3c26, roughness: 1 });
    View.treeMats = { trunk: trunkMat, leaf: leafMat, leaf2: leafMat2 };
    for (var i = 0; i < 26; i++) {
      var tx = -16 + Math.random() * 34, tz = -4.2 - Math.random() * 18, hgt = 3.2 + Math.random() * 4.5;
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, hgt, 6), trunkMat);
      trunk.position.set(tx, hgt / 2 - 0.35, tz); scene.add(trunk);
      for (var c = 0; c < 3; c++) {
        var cone = new THREE.Mesh(new THREE.ConeGeometry(1.0 - c * 0.24, 1.7, 7), c % 2 ? leafMat2 : leafMat);
        cone.position.set(tx, hgt - 0.1 + c * 0.6, tz); scene.add(cone);
      }
    }
    [[0.2, -4.6, 5.2], [2.6, -5.4, 6.0], [-1.6, -6.2, 5.6], [3.4, -8.5, 6.8]].forEach(function (p) {
      var tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, p[2], 7), trunkMat);
      tr.position.set(p[0], p[2] / 2 - 0.35, p[1]); scene.add(tr);
      for (var c2 = 0; c2 < 4; c2++) {
        var cn = new THREE.Mesh(new THREE.ConeGeometry(1.5 - c2 * 0.28, 2.0, 8), c2 % 2 ? leafMat : leafMat2);
        cn.position.set(p[0], p[2] - 0.4 + c2 * 0.75, p[1]); scene.add(cn);
      }
    });
    for (var b = 0; b < 10; b++) {
      var bush = new THREE.Mesh(new THREE.SphereGeometry(0.4 + Math.random() * 0.5, 8, 6), leafMat2);
      bush.position.set(-2 + Math.random() * 8, 0.1 + Math.random() * 0.2, -3.4 - Math.random() * 2.5);
      scene.add(bush);
    }

    // rug, frames, beams, props (unchanged)
    var rug = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.9),
      new THREE.MeshStandardMaterial({ color: 0x211a1e, roughness: 1 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0.1, 0.005, 0.5); rug.receiveShadow = true; scene.add(rug);
    var frameMat2 = new THREE.MeshStandardMaterial({ color: 0x2b2118, roughness: 0.8 });
    var artMat = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 1 });
    [1.35, 2.0].forEach(function (x) {
      box(0.4, 0.5, 0.03, x, 1.65, 2.48, frameMat2);
      var art = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.42), artMat);
      art.position.set(x, 1.65, 2.46); art.rotation.y = Math.PI; scene.add(art);
    });
    var beamMat = new THREE.MeshStandardMaterial({ color: 0x2b1f16, roughness: 1 });
    [-1.5, 0, 1.5].forEach(function (z) { box(6, 0.14, 0.18, 0, 2.4, z, beamMat); });
    box(6, 0.1, 0.1, 0, 2.42, 2.4, beamMat);
    var bearMat = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 1 });
    var bear = new THREE.Group();
    var body = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), bearMat); body.position.set(0, 0.11, 0);
    var head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), bearMat); head.position.set(0, 0.26, 0.01);
    var earL = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), bearMat); earL.position.set(-0.07, 0.33, 0.01);
    var earR = earL.clone(); earR.position.x = 0.07;
    bear.add(body, head, earL, earR);
    bear.position.set(-2.05, 0.63, -0.35); bear.rotation.y = -0.5; bear.castShadow = true; scene.add(bear);
    var bookCols = [0x4a2b2b, 0x2f3a44, 0x3a3526];
    for (var bi = 0; bi < 3; bi++) {
      box(0.26, 0.045, 0.19, 1.42, 0.79 + bi * 0.047, -1.68, new THREE.MeshStandardMaterial({ color: bookCols[bi], roughness: 0.95 }));
    }
    var candle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.16, 10),
      new THREE.MeshStandardMaterial({ color: 0xcfc4a8, roughness: 0.9 }));
    candle.position.set(1.75, 0.85, -1.45); scene.add(candle);
    var flame = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffb45e }));
    flame.position.set(1.75, 0.94, -1.45); scene.add(flame);
    View.flame = flame;
    var candleLight = new THREE.PointLight(0xffa04a, 0.55, 2.6, 2);
    candleLight.position.set(1.75, 0.96, -1.45); scene.add(candleLight);
    var mirror = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.9),
      new THREE.MeshStandardMaterial({ map: TEX.mirror, roughness: 0.25, metalness: 0.5 }));
    mirror.position.set(2.97, 1.5, -1.3); mirror.rotation.y = -Math.PI / 2; scene.add(mirror);
    box(0.66, 0.06, 0.06, 2.96, 1.96, -1.3, beamMat);
    var clock = new THREE.Mesh(new THREE.CircleGeometry(0.17, 24),
      new THREE.MeshStandardMaterial({ map: TEX.clock, color: 0x8d8579, roughness: 0.85 }));
    clock.position.set(0.55, 1.95, 2.47); clock.rotation.y = Math.PI; scene.add(clock);
    var slipMat = new THREE.MeshStandardMaterial({ color: 0x2c2622, roughness: 1 });
    [-0.12, 0.12].forEach(function (dx) {
      var s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.04, 0.22), slipMat);
      s.position.set(-1.52 + dx, 0.03, 0.28); s.rotation.y = dx > 0 ? 0.2 : -0.1; scene.add(s);
    });
    var webMat = new THREE.MeshBasicMaterial({ map: TEX.web, transparent: true, opacity: 0.5, depthWrite: false });
    [[-2.95, 2.45, -2.45, 0], [2.95, 2.45, -2.45, Math.PI / 2], [-2.95, 2.45, 2.45, 0]].forEach(function (p) {
      var web = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), webMat);
      web.position.set(p[0], p[1], p[2]); web.rotation.z = p[3]; scene.add(web);
    });
    var dustGeo = new THREE.BufferGeometry();
    var dcount = 260, dpos = new Float32Array(dcount * 3);
    for (var di = 0; di < dcount; di++) {
      dpos[di * 3] = -2.6 + Math.random() * 5.2;
      dpos[di * 3 + 1] = 0.2 + Math.random() * 2.1;
      dpos[di * 3 + 2] = -2.4 + Math.random() * 4.6;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
    var dotTex = canvasTex(32, 32, function (g, w, h) {
      var gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(255,242,214,1)'); gr.addColorStop(0.5, 'rgba(255,242,214,.35)'); gr.addColorStop(1, 'rgba(255,242,214,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    View.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0xffeccc, size: 0.03, map: dotTex, transparent: true, opacity: 0.22,
      depthWrite: false, blending: THREE.AdditiveBlending
    }));
    scene.add(View.dust);
  }

  /* ---------------- the outside world ---------------- */
  // winding asphalt path: forward, gradual bend right until fully right, forward,
  // gradual bend left until fully left, then the creature. About a 3 minute walk
  // (~320 m at the 1.85 m/s walking speed).
  var PATH = (function () {
    var pts = [];
    var x = -0.75, z = 4.15;          // flush at the bottom of the stairs
    var head = 0;                     // 0 faces +z; turning right increases it
    function step(dist) { x += Math.sin(head) * dist; z += Math.cos(head) * dist; }
    function straight(len) { for (var d = 0; d < len; d += 3) { pts.push([x, z]); step(3); } }
    function bend(totalAngle, radius) {
      var arc = Math.abs(totalAngle) * radius, steps = Math.ceil(arc / 3);
      for (var i = 0; i < steps; i++) { pts.push([x, z]); head += totalAngle / steps; step(arc / steps); }
    }
    straight(80);
    bend(Math.PI / 2, 38);            // gradual bend right until fully right
    straight(55);
    bend(-Math.PI, 38);               // gradual bend left until fully left
    straight(6);                      // the last stretch, creature at its end
    pts.push([x, z]);
    return pts;
  })();
  var PATH_HALF = 2.0;                // corridor half width (a bit wider than before)
  var FIGURE_AT = [PATH[PATH.length - 1][0], PATH[PATH.length - 1][1]];   // where the figure stands
  View.poleColliders = [];
  View.poleLights = [];

  function distToPath(x, z) {
    var best = 1e9;
    for (var i = 0; i < PATH.length - 1; i++) {
      var ax = PATH[i][0], az = PATH[i][1], bx = PATH[i + 1][0], bz = PATH[i + 1][1];
      var dx = bx - ax, dz = bz - az;
      var len2 = dx * dx + dz * dz;
      var t = len2 ? ((x - ax) * dx + (z - az) * dz) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      var px = ax + dx * t, pz = az + dz * t;
      var d = Math.sqrt((x - px) * (x - px) + (z - pz) * (z - pz));
      if (d < best) best = d;
    }
    return best;
  }

  function terrainH(x, z) {
    if (z < 3.3) return 0;                 // room + porch
    if (z < 3.65) return -0.17;            // step 1
    if (z < 4.0) return -0.35;             // step 2
    return -0.35;                          // ground
  }

  function buildOutside() {
    var scene = View.scene;
    var tm = View.treeMats;

    // ---- house exterior shell: wood siding, openings for the door and window ----
    var extMat = new THREE.MeshStandardMaterial({ map: TEX.siding, roughness: 0.95 });
    var trimMat = new THREE.MeshStandardMaterial({ map: TEX.wood, roughness: 0.9 });
    // walls span from the exterior ground (-0.35) up to the roof (2.9): h 3.25, cy 1.275
    // front wall (z=2.62) with a doorway gap (x -1.27..-0.23, y -0.35..2.14)
    box(1.88, 3.25, 0.16, -2.21, 1.275, 2.62, extMat);   // left of door
    box(3.38, 3.25, 0.16, 1.46, 1.275, 2.62, extMat);    // right of door
    box(1.04, 0.76, 0.16, -0.75, 2.52, 2.62, extMat);    // above the door
    // back wall (z=-2.62) with a window gap (x 0.79..2.21, y 0.95..2.05)
    box(3.94, 3.25, 0.16, -1.18, 1.275, -2.62, extMat);  // left of window
    box(0.94, 3.25, 0.16, 2.68, 1.275, -2.62, extMat);   // right of window
    box(1.42, 1.3, 0.16, 1.5, 0.3, -2.62, extMat);       // below the window
    box(1.42, 0.85, 0.16, 1.5, 2.475, -2.62, extMat);    // above the window
    // side walls
    box(0.16, 3.25, 5.4, -3.12, 1.275, 0, extMat);
    box(0.16, 3.25, 5.4, 3.12, 1.275, 0, extMat);
    // gable roof: two sloped slabs + ridge
    var roofMat = new THREE.MeshStandardMaterial({ color: 0x241a13, roughness: 1 });
    var r1 = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.12, 3.4), roofMat);
    r1.position.set(0, 3.55, -1.35); r1.rotation.x = 0.62; r1.castShadow = true; scene.add(r1);
    var r2 = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.12, 3.4), roofMat);
    r2.position.set(0, 3.55, 1.35); r2.rotation.x = -0.62; r2.castShadow = true; scene.add(r2);
    box(6.9, 0.14, 0.24, 0, 4.42, 0, trimMat);
    // gable triangles
    var triShape = new THREE.Shape();
    triShape.moveTo(-3.15, 0); triShape.lineTo(3.15, 0); triShape.lineTo(0, 1.55); triShape.closePath();
    var triGeo = new THREE.ShapeGeometry(triShape);
    [-2.62, 2.62].forEach(function (z) {
      var tri = new THREE.Mesh(triGeo, extMat);
      tri.position.set(0, 2.9, z);
      if (z < 0) tri.rotation.y = Math.PI;
      scene.add(tri);
    });

    // ---- porch + small stairs ----
    var deckMat = new THREE.MeshStandardMaterial({ map: TEX.floor, roughness: 0.95 });
    box(2.2, 0.12, 1.1, -0.75, -0.06, 3.05, deckMat);            // porch deck
    box(0.14, 0.5, 0.14, -1.75, -0.2, 2.85, trimMat);            // posts
    box(0.14, 0.5, 0.14, 0.25, -0.2, 2.85, trimMat);
    box(1.7, 0.12, 0.5, -0.75, -0.23, 3.5, deckMat);             // step 1
    box(1.7, 0.12, 0.5, -0.75, -0.4, 3.9, deckMat);              // step 2

    // wooden railings on both sides, attached to the house wall
    [-1.78, 0.28].forEach(function (rx) {
      box(0.07, 0.9, 0.07, rx, 0.45, 2.68, trimMat);             // post against the house
      box(0.07, 0.9, 0.07, rx, 0.45, 3.5, trimMat);              // post at the porch edge
      box(0.07, 0.07, 0.95, rx, 0.86, 3.09, trimMat);            // porch top rail
      box(0.06, 0.06, 0.95, rx, 0.5, 3.09, trimMat);             // porch mid rail
      // sloped rail down the stairs
      var slope = Math.atan2(0.35, 0.95);
      var rail = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 1.06), trimMat);
      rail.position.set(rx, 0.68, 3.98); rail.rotation.x = slope; rail.castShadow = true; scene.add(rail);
      box(0.07, 0.55, 0.07, rx, 0.27, 4.35, trimMat);            // post at the bottom of the stairs
    });

    // ---- big grass floor (covers the whole walk) ----
    TEX.grass.repeat.set(150, 150);
    var groundMat = new THREE.MeshStandardMaterial({ map: TEX.grass, roughness: 1 });
    var ground = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(60, -0.36, 220);
    ground.receiveShadow = true;
    scene.add(ground);

    // ---- brick path ribbon ----
    TEX.brick.repeat.set(2, Math.max(1, Math.round(PATH.length / 2.2)));
    var half = 1.9;
    var verts = [], uvs = [], idx = [];
    for (var i = 0; i < PATH.length; i++) {
      var p = PATH[i];
      var pn = PATH[Math.min(i + 1, PATH.length - 1)];
      var pp = PATH[Math.max(i - 1, 0)];
      var dx = pn[0] - pp[0], dz = pn[1] - pp[1];
      var len = Math.sqrt(dx * dx + dz * dz) || 1;
      var nx = -dz / len, nz = dx / len;
      verts.push(p[0] + nx * half, -0.33, p[1] + nz * half);
      verts.push(p[0] - nx * half, -0.33, p[1] - nz * half);
      uvs.push(0, i, 1, i);
      if (i > 0) {
        var a = (i - 1) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);   // wound so the top face is the front face
      }
    }
    var pathGeo = new THREE.BufferGeometry();
    pathGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    pathGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    pathGeo.setIndex(idx);
    pathGeo.computeVertexNormals();
    var pathMesh = new THREE.Mesh(pathGeo, new THREE.MeshStandardMaterial({ map: TEX.brick, roughness: 1 }));
    pathMesh.receiveShadow = true;
    scene.add(pathMesh);

    // ---- trees (keep clear of the path) ----
    function tree(x, z, h) {
      var g = new THREE.Group();
      var trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.22, h, 6), tm.trunk);
      trunk.position.y = h / 2;
      g.add(trunk);
      for (var c = 0; c < 3; c++) {
        var cone = new THREE.Mesh(new THREE.ConeGeometry(1.25 - c * 0.28, 2.1, 7), c % 2 ? tm.leaf2 : tm.leaf);
        cone.position.y = h - 0.2 + c * 0.72;
        cone.castShadow = false;
        g.add(cone);
      }
      g.position.set(x, -0.35, z);
      scene.add(g);
      return g;
    }
    // only two decorative trees, near the start of the path
    tree(-4.6, 9.0, 5.6);
    tree(4.0, 12.5, 6.4);

    // plain green walls on both sides of the path, a little away from the road
    // (lamp posts stay visible between road and wall). They follow the path as
    // continuous vertical ribbons, so the void behind them is completely hidden:
    // no gap or opening anywhere along the way.
    var WALL_OFF = 6.5, WALL_H = 4.8, WALL_Y0 = -0.36;
    var wallMat = new THREE.MeshStandardMaterial({ color: 0x2f5d2a, roughness: 1, side: THREE.DoubleSide });
    for (var wside = 0; wside < 2; wside++) {
      var wsgn = wside === 0 ? 1 : -1;
      var wv = [], wn = [], wi = [];
      for (var i = 0; i < PATH.length; i++) {
        var p = PATH[i];
        var pn = PATH[Math.min(i + 1, PATH.length - 1)];
        var pp = PATH[Math.max(i - 1, 0)];
        var dx = pn[0] - pp[0], dz = pn[1] - pp[1];
        var len = Math.sqrt(dx * dx + dz * dz) || 1;
        var nx = -dz / len, nz = dx / len;
        var wx = p[0] + nx * wsgn * WALL_OFF, wz = p[1] + nz * wsgn * WALL_OFF;
        wv.push(wx, WALL_Y0, wz, wx, WALL_Y0 + WALL_H, wz);
        // normals face the path so both walls light correctly
        wn.push(-wsgn * nx, 0, -wsgn * nz, -wsgn * nx, 0, -wsgn * nz);
        if (i > 0) {
          var a = (i - 1) * 2;
          if (wsgn > 0) wi.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
          else wi.push(a + 2, a + 1, a, a + 2, a + 3, a + 1);
        }
      }
      var wallGeo = new THREE.BufferGeometry();
      wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wv, 3));
      wallGeo.setAttribute('normal', new THREE.Float32BufferAttribute(wn, 3));
      wallGeo.setIndex(wi);
      var wall = new THREE.Mesh(wallGeo, wallMat);
      wall.receiveShadow = true;
      scene.add(wall);
    }

    // ---- lamp posts: regular spacing, between the road and the green wall ----
    var poleMat = new THREE.MeshStandardMaterial({ color: 0x1c1c20, roughness: 0.6, metalness: 0.5 });
    var lampHeadMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2e, emissive: 0xffca7a, emissiveIntensity: 0.9, roughness: 0.5 });
    var LAMP_EVERY = 12;              // path points (~36 m) between lamps
    for (var s = 6; s < PATH.length - 2; s += LAMP_EVERY) {
      var p2 = PATH[s];
      var q = PATH[Math.min(s + 1, PATH.length - 1)], q0 = PATH[Math.max(s - 1, 0)];
      var ddx = q[0] - q0[0], ddz = q[1] - q0[1];
      var ll = Math.sqrt(ddx * ddx + ddz * ddz) || 1;
      var nnx = -ddz / ll, nnz = ddx / ll;
      var side = (Math.floor(s / LAMP_EVERY) % 2 === 0) ? 1 : -1;
      var px = p2[0] + nnx * side * 2.5, pz = p2[1] + nnz * side * 2.5;   // right beside the asphalt; the green wall is farther back
      var pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 3.4, 8), poleMat);
      pole.position.set(px, 1.35, pz);
      pole.castShadow = false;
      scene.add(pole);
      var headBox = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.34), lampHeadMat);
      headBox.position.set(px, 3.1, pz);
      scene.add(headBox);
      // only every other lamp carries a real light (mobile budget); heads always glow
      if (Math.floor(s / LAMP_EVERY) % 2 === 0) {
        var pl = new THREE.PointLight(0xffd9a0, 0.0, 9.5, 2);
        pl.position.set(px, 3.0, pz);
        scene.add(pl);
        View.poleLights.push(pl);
      }
      View.poleColliders.push({ minX: px - 0.14, maxX: px + 0.14, minZ: pz - 0.14, maxZ: pz + 0.14 });
    }

    // ---- clouds ----
    View.clouds = [];
    var cloudMat = new THREE.MeshBasicMaterial({ map: TEX.cloud, transparent: true, opacity: 0.85, depthWrite: false, fog: false });
    for (var cl = 0; cl < 12; cl++) {
      var cw = 14 + Math.random() * 16;
      var cm = new THREE.Mesh(new THREE.PlaneGeometry(cw, cw * 0.5), cloudMat.clone());
      cm.position.set(-70 + Math.random() * 140, 22 + Math.random() * 14, -20 + Math.random() * 90);
      cm.rotation.x = -0.15;
      scene.add(cm);
      View.clouds.push({ m: cm, v: 0.2 + Math.random() * 0.4, o: cm.material.opacity });
    }
  }

  /* ---------------- the figure ---------------- */
  var Fig = {
    group: null, head: null, armL: null, armR: null, legL: null, legR: null,
    home: new THREE.Vector3(FIGURE_AT[0], -0.35, FIGURE_AT[1]),
    mode: 'idle'   // idle | twist | chase
  };

  function buildFigure() {
    var black = new THREE.MeshBasicMaterial({ color: 0x050507 });
    var g = new THREE.Group();

    var body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 1.5, 10), black);
    body.position.y = 0.95;
    g.add(body);
    var shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), black);
    shoulders.position.y = 1.68; shoulders.scale.set(1.15, 0.6, 0.9);
    g.add(shoulders);

    Fig.head = new THREE.Group();
    var skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), black);
    Fig.head.add(skull);
    // the face looks out of the head's local -z side, just outside the skull
    var face = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.42),
      new THREE.MeshBasicMaterial({ map: TEX.face, transparent: true }));
    face.position.z = -0.2;
    face.rotation.y = Math.PI;
    Fig.head.add(face);
    Fig.head.position.y = 1.95;
    g.add(Fig.head);

    function limb(x, y, len, r) {
      var piv = new THREE.Group();
      piv.position.set(x, y, 0);
      var m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 0.8, len, 6), black);
      m.position.y = -len / 2;
      piv.add(m);
      g.add(piv);
      return piv;
    }
    Fig.armL = limb(-0.32, 1.62, 0.95, 0.05);
    Fig.armR = limb(0.32, 1.62, 0.95, 0.05);
    Fig.legL = limb(-0.12, 0.75, 0.78, 0.06);
    Fig.legR = limb(0.12, 0.75, 0.78, 0.06);

    g.position.copy(Fig.home);
    // stand facing AWAY down the path's last stretch (back to the approaching player)
    var lp = PATH[PATH.length - 1], lq = PATH[PATH.length - 2];
    Fig.homeYaw = Math.atan2(-(lp[0] - lq[0]), -(lp[1] - lq[1]));
    g.rotation.y = Fig.homeYaw;
    View.scene.add(g);
    Fig.group = g;
  }

  /* ---------------- camera + player ---------------- */
  var LYING = { x: -2.26, y: 1.04, z: -1.12, yaw: Math.PI + 0.34, pitch: 0.82 };
  var STAND = { x: -1.05, y: 1.58, z: -0.55, yaw: Math.PI + 0.55, pitch: -0.02 };
  var EYE = 1.58;

  View.look = function (dx, dy) {
    if (!View.enabled) return;
    View.lookTarget = null;
    View.yaw -= dx * 0.0032 * G.sens;
    View.pitch -= dy * 0.0028 * G.sens;
    View.pitch = Math.max(-1.1, Math.min(1.1, View.pitch));
  };

  function blocked(x, z) {
    var r = 0.28;
    var inDoorway = Door.open && x > -1.06 && x < -0.44;
    if (z <= 2.42) {
      if (x < -2.72 || x > 2.72 || z < -2.22) return true;
      for (var i = 0; i < View.colliders.length; i++) {
        var c = View.colliders[i];
        if (x > c.minX - r && x < c.maxX + r && z > c.minZ - r && z < c.maxZ + r) return true;
      }
      return false;
    }
    if (z <= 2.62) return !inDoorway;              // front wall plane
    if (z <= 3.35) return (x < -1.78 || x > 0.32); // porch
    if (z <= 4.15) return (x < -1.62 || x > 0.08); // steps
    if (distToPath(x, z) > PATH_HALF) return true; // invisible barrier
    for (var p = 0; p < View.poleColliders.length; p++) {
      var pc = View.poleColliders[p];
      if (x > pc.minX - r && x < pc.maxX + r && z > pc.minZ - r && z < pc.maxZ + r) return true;
    }
    return false;
  }

  function tryMove(dx, dz) {
    var p = View.pos;
    if (!blocked(p.x + dx, p.z)) p.x += dx;
    if (!blocked(p.x, p.z + dz)) p.z += dz;
  }

  function setLying() {
    View.pos = new THREE.Vector3(LYING.x, LYING.y, LYING.z);
    View.yaw = LYING.yaw; View.pitch = LYING.pitch; View.eyeY = LYING.y;
  }

  function easeInOut(t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; }

  /* tiny tween helper */
  var tweens = [];
  function tween(dur, fn, done) { tweens.push({ t: 0, dur: dur, fn: fn, done: done }); }
  function stepTweens(dt) {
    for (var i = tweens.length - 1; i >= 0; i--) {
      var tw = tweens[i];
      tw.t += dt;
      var k = Math.min(1, tw.t / tw.dur);
      tw.fn(easeInOut(k));
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
  }

  var stepSound = null;
  function setStepSound(name) {
    if (stepSound === name) return;
    if (stepSound) Sfx.stopLoop(stepSound, 180);
    stepSound = name;
    if (name) Sfx.startLoop(name, 120);
  }

  function updatePlayer(dt, time) {
    if (View.anim) {
      var a = View.anim;
      a.t += dt / a.dur;
      var k = easeInOut(Math.min(1, a.t));
      View.pos.set(a.from.x + (a.to.x - a.from.x) * k, a.from.y + (a.to.y - a.from.y) * k, a.from.z + (a.to.z - a.from.z) * k);
      View.yaw = a.from.yaw + (a.to.yaw - a.from.yaw) * k;
      View.pitch = a.from.pitch + (a.to.pitch - a.from.pitch) * k;
      View.eyeY = View.pos.y;
      if (a.t >= 1) {
        View.anim = null;
        View.standing = true;
        View.enabled = true;
        Input.enabled = true;
        View.pos.set(STAND.x, STAND.y, STAND.z);
        View.eyeY = STAND.y;
        if (!IS_PC) { $('#stick').classList.remove('hidden'); $('#stick').classList.add('show'); }
        $('#hud').classList.add(IS_PC ? 'pc' : 'stickOn');
        $('#menuBtn').classList.remove('hidden');
      }
    } else if (View.standing) {
      var jx = 0, jy = 0;
      if (Input.enabled) { jx = Input.joy.x; jy = Input.joy.y; 
      var kk = Input.keys;
      var kx = ((kk['d'] || kk['arrowright']) ? 1 : 0) - ((kk['a'] || kk['arrowleft']) ? 1 : 0);
      var ky = ((kk['s'] || kk['arrowdown']) ? 1 : 0) - ((kk['w'] || kk['arrowup']) ? 1 : 0);
      jx += kx; jy += ky;
      }
      var mag = Math.sqrt(jx * jx + jy * jy);
      if (mag > 0.1) {
        var fx = -Math.sin(View.yaw), fz = -Math.cos(View.yaw);
        var rx = Math.cos(View.yaw), rz = -Math.sin(View.yaw);
        var mx = fx * -jy + rx * jx;
        var mz = fz * -jy + rz * jx;
        var len = Math.sqrt(mx * mx + mz * mz) || 1;
        mx /= len; mz /= len;
        var speed = View.walkSpeed * Math.min(1, mag);
        tryMove(mx * speed * dt, mz * speed * dt);
        setStepSound(View.pos.z < 3.3 ? 'wood' : 'gravel');
      } else {
        setStepSound(null);
      }
      if (!Input.enabled) setStepSound(null);
      if (View.lookTarget !== null && View.lookTarget !== undefined) {
        var diff = View.lookTarget - View.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        View.yaw += diff * Math.min(1, dt * 4);
      }
    } else {
      setStepSound(null);
    }

    var th = terrainH(View.pos.x, View.pos.z);
    var targetEye = (View.standing ? th + EYE : View.eyeY);
    if (View.standing) {
      View.eyeY += (targetEye - View.eyeY) * Math.min(1, dt * 10);
      View.eyeY += Math.sin(time * 1.7) * 0.0009;
    }
    View.camera.position.set(View.pos.x, View.eyeY, View.pos.z);
    View.camera.rotation.set(View.pitch, View.yaw, 0);
  }

  function facePoint(x, z) {
    var dx = x - View.pos.x, dz = z - View.pos.z;
    View.lookTarget = Math.atan2(-dx, -dz);
  }

  function standUp() {
    if (View.standing || View.anim) return;
    View.anim = { t: 0, dur: 2.1,
      from: { x: LYING.x, y: LYING.y, z: LYING.z, yaw: LYING.yaw, pitch: LYING.pitch },
      to: { x: STAND.x, y: STAND.y, z: STAND.z, yaw: STAND.yaw, pitch: STAND.pitch } };
  }

  /* ---------------- door ---------------- */
  var doorPrompt = null;
  function doorUnlocked() { return G.stage >= 3 || G.stage === 11; }

  function updateDoor(dt) {
    if (Door.angle !== Door.target) {
      var d = Door.target - Door.angle;
      var step = Math.min(Math.abs(d), dt * 0.75);
      Door.angle += Math.sign(d) * step;
      Door.group.rotation.y = Door.angle;
    }
    // prompt visibility
    var near = View.standing && !Door.open && doorUnlocked() && !G.settingsOpen &&
      Math.abs(View.pos.x - DOOR.cx) < 1.3 && Math.abs(View.pos.z - DOOR.z) < 1.6 &&
      (G.stage < 5 || G.stage === 11);
    if (doorPrompt) {
      if (near) doorPrompt.classList.remove('hidden');
      else doorPrompt.classList.add('hidden');
    }
  }

  function openDoor() {
    if (Door.open || Door.animating || !doorUnlocked()) return;
    if (!View.standing) return;
    Door.open = true;
    Door.target = -1.85;
    ShotDoor.play();
    if (G.stage === 11) setTimeout(startSecondLook, 2600);
  }

  function closeDoor() {
    Door.open = false;
    Door.target = 0;
    ShotDoor.play();
  }

  /* ---------------- night ---------------- */
  var cDayBg = new THREE.Color(0x9fb6c8), cNightBg = new THREE.Color(0x04060c);
  var cDayFog = new THREE.Color(0xa3b8c8), cNightFog = new THREE.Color(0x05070d);

  function applyNight(dt) {
    if (!G.nightOn || G.nightT >= 1) return;
    G.nightT = Math.min(1, G.nightT + dt / 7);
    var t = G.nightT;
    View.sun.intensity = 2.9 + (0.04 - 2.9) * t;
    View.ambient.intensity = 0.72 + (0.2 - 0.72) * t;
    View.hemi.intensity = 0.45 + (0.08 - 0.45) * t;
    View.scene.background = cDayBg.clone().lerp(cNightBg, t);
    View.scene.fog.color = cDayFog.clone().lerp(cNightFog, t);
    View.scene.fog.density = 0.022 + (0.05 - 0.022) * t;
    for (var i = 0; i < View.poleLights.length; i++) View.poleLights[i].intensity = 0.3 + 1.5 * t;
    for (var c = 0; c < View.clouds.length; c++) View.clouds[c].m.material.opacity = 0.85 * (1 - t);
  }

  /* ---------------- flashing blood words ---------------- */
  var BWORDS = ['AD*LT', 'J*B', 'EMPL*YMENT', 'OLD'];
  var bwTimer = null;
  function startWords() {
    stopWords();
    var box = $('#bloodWords');
    bwTimer = setInterval(function () {
      var el = document.createElement('div');
      el.className = 'bword pop';
      el.textContent = BWORDS[Math.floor(Math.random() * BWORDS.length)];
      el.style.left = (8 + Math.random() * 74) + '%';
      el.style.top = (12 + Math.random() * 66) + '%';
      el.style.fontSize = (16 + Math.random() * 30) + 'px';
      box.appendChild(el);
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 420);
    }, 240);
  }
  function stopWords() {
    if (bwTimer) { clearInterval(bwTimer); bwTimer = null; }
    $('#bloodWords').innerHTML = '';
  }

  /* ---------------- the figure encounter ---------------- */
  var DLG = [
    { s: 'p', t: '...' },
    { s: 'p', t: 'Hey... Are you lost Mister?' },
    { s: 'f', t: "You've arrived..." },
    { s: 'p', t: 'What do you mean?' },
    { s: 'f', t: "Don't you Realize it yet?..." },
    { s: 'p', t: 'What are you talking about...' },
    { s: 'p', t: 'Who are you? And what do you want?' },
    { s: 'p', t: "Please stand aside sir. I'm busy right now." },
    { s: 'f', t: "You're not going anywhere." },
    { s: 'f', t: 'You belong to here now...' },
    { s: 'p', t: 'Belong to where exactly?' },
    { s: 'p', t: 'What are you talking about?' },
    { s: 'f', t: 'Ad*lts life.', red: true },
    { s: 'p', t: 'wait... no...' },
    { s: 'p', t: 'NO NO NO NO NO NO NO NO NOOO!!!!!' },
    { s: 'p', t: "NO I DON'T WANT THIS..." },
    { s: 'f', t: "It's not your choice anymore." },
    { s: 'p', t: "I'M NOT READY YET TO BE AN AD*LT!" },
    { s: 'p', t: "I DON'T WANNA FACE THE SCARY OUTSIDE AND GET A J*B!!" },
    { s: 'f', t: "If you won't come." },
    { s: 'f', t: 'I will take you myself.' }
  ];
  var CHECKPOINT = 19; // "If you won't come."

  function figDist() {
    return Math.sqrt(Math.pow(View.pos.x - Fig.group.position.x, 2) + Math.pow(View.pos.z - Fig.group.position.z, 2));
  }

  function lockPlayer() { Input.enabled = false; Input.joy.x = 0; Input.joy.y = 0; Input.keys = {}; setStepSound(null); }
  function unlockPlayer() { Input.enabled = true; }

  function dlgNext() {
    if (G.dlgIdx >= DLG.length) { Dlg.hide(); startTwist(); return; }
    var line = DLG[G.dlgIdx++];
    var opts = line.s === 'f' ? { horror: true } : {};
    if (line.red) {
      opts.redShake = true;
      G.nightOn = true;   // day turns to night while he says it
    }
    Dlg.say(line.t, dlgNext, opts);
  }

  function onFigureSpotted() {
    G.stage = 5;
    lockPlayer();
    Sfx.stopLoop('forest', 2600);
    facePoint(Fig.group.position.x, Fig.group.position.z);
    Dlg.say('Huh...', function () {
      Dlg.say('Who is this?', function () {
        Dlg.say('Maybe I should take a look closer?', function () {
          Dlg.hide();
          Sfx.startLoop('heart', 800);
          View.walkSpeed = 0.95;
          unlockPlayer();
          G.stage = 6;
        });
      });
    });
  }

  function onFigureReached() {
    G.stage = 7;
    G.dlgIdx = 0;
    lockPlayer();
    Sfx.stopLoop('heart', 700);
    facePoint(Fig.group.position.x, Fig.group.position.z);
    dlgNext();
  }

  /* ---------------- the twist + chase ---------------- */
  function startTwist() {
    G.stage = 8;
    Fig.mode = 'twist';
    lockPlayer();
    ShotBone1.play();
    // neck snaps around fast, face stays
    var hy0 = Fig.head.rotation.y;
    tween(0.25, function (k) { Fig.head.rotation.y = hy0 + Math.PI * k; });   // head snaps 180 deg: the face
    // 500ms later: limbs twist, body grows
    setTimeout(function () {
      var n = 0;
      var iv = setInterval(function () {
        ShotBone2.play();
        Fig.armL.rotation.z = (Math.random() - 0.5) * 3.4;
        Fig.armR.rotation.z = (Math.random() - 0.5) * 3.4;
        Fig.armL.rotation.x = (Math.random() - 0.5) * 2.2;
        Fig.armR.rotation.x = (Math.random() - 0.5) * 2.2;
        Fig.legL.rotation.x = (Math.random() - 0.5) * 1.6;
        Fig.legR.rotation.x = (Math.random() - 0.5) * 1.6;
        if (++n >= 4) clearInterval(iv);
      }, 350);
      var s0 = Fig.group.scale.x;
      tween(1.6, function (k) { var s = s0 + (1.32 - s0) * k; Fig.group.scale.set(s, s, s); });
    }, 500);
    // then it runs at you
    setTimeout(startChase, 2300);
  }

  function startChase() {
    Fig.mode = 'chase';
    Fig.chaseT = 0;            // first 3s it is slower than the player, then it matches
    G._chaseSpot = [View.pos.x, View.pos.z];   // where the player stood when it started chasing
    Fig.head.rotation.y = 0;   // body turns to face the player now
    Tasks.set('RETURN TO HOME');
    startWords();
    Sfx.startLoop('scream', 300);
    View.walkSpeed = 3.5;
    unlockPlayer();
  }

  function onCaught() {
    if (G.stage !== 8) return;
    G.stage = 9;
    Fig.mode = 'idle';
    lockPlayer();
    if (document.exitPointerLock) document.exitPointerLock();   // the Retry button needs a real click
    stopWords();                     // the words stop when it catches you
    Sfx.stopLoop('scream', 120);
    Tasks.hide();
    if (doorPrompt) doorPrompt.classList.add('hidden');
    var fade = $('#fade');
    fade.classList.add('instant');
    setTimeout(function () {
      $('#retry').classList.remove('hidden');
      setTimeout(function () { $('#btnRetry').classList.add('show'); }, 1000);
    }, 60);
  }

  function onRetry() {
    BtnClk.play();
    var retry = $('#retry');
    var fade = $('#fade');
    fade.classList.add('instant');           // hard black until the respawn has rendered
    $('#btnRetry').classList.remove('show');
    retry.classList.add('hidden');
    $('#btnRetry').classList.remove('away');
    Fig.mode = 'idle';
    Fig.group.position.copy(Fig.home);
    Fig.group.scale.set(1, 1, 1);
    Fig.group.rotation.y = Fig.homeYaw;
    Fig.head.rotation.set(0, 0, 0);
    Fig.armL.rotation.set(0, 0, 0); Fig.armR.rotation.set(0, 0, 0);
    Fig.legL.rotation.set(0, 0, 0); Fig.legR.rotation.set(0, 0, 0);
    var rp = G._chaseSpot || [Fig.home.x, Fig.home.z - 6];
    View.pos.set(rp[0], 1.2, rp[1]);
    View.eyeY = 1.23;
    facePoint(Fig.home.x, Fig.home.z);
    View.pitch = 0;
    G.stage = 7;
    G.dlgIdx = CHECKPOINT;
    // wait for several rendered frames at the new spot, still under black, then fade open
    var frames = 0;
    (function wait() {
      if (++frames < 8) { requestAnimationFrame(wait); return; }
      setTimeout(function () {
        fade.classList.remove('instant');
        fade.classList.remove('on');        // fades open (transition) at the chase-start spot
        dlgNext();
      }, 500);
    })();
  }

  function onSafeInside() {
    G.stage = 10;
    Fig.mode = 'idle';
    stopWords();                     // and they stop once you are home
    closeDoor();
    Fig.group.visible = false;       // the creature outside vanishes completely
    Tasks.hide();
    // the scream hangs on for a moment outside, then dies
    setTimeout(function () { Sfx.stopLoop('scream', 1200); }, 1500);
    // 2 seconds of silence, then Emily speaks
    setTimeout(function () {
        Dlg.say("It's silent now.", function () {
          Dlg.say('Is it gone?', function () {
            Dlg.say('Maybe I should take a look.', function () {
              Dlg.hide();
              G.stage = 11;   // the door works again
            });
          });
        });
    }, 4700);
  }

  /* ---------------- second look outside ---------------- */
  // smooth turn toward a yaw, always the short way round (no 360 spins)
  function yawTo(dur, target, done) {
    var y0 = View.yaw;
    var d = target - y0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    tween(dur, function (k) { View.yaw = y0 + d * k; }, done);
  }

  function startSecondLook() {
    G.stage = 12;
    lockPlayer();
    Fig.mode = 'idle';
    Fig.group.visible = false;   // nobody is out there
    // she steps onto the porch (never down the stairs)
    var y0 = View.pos.y, z0 = View.pos.z, x0 = View.pos.x;
    tween(1.4, function (k) {
      View.pos.x = x0 + (-0.75 - x0) * k;
      View.pos.z = z0 + (2.95 - z0) * k;
      View.pos.y = y0 + (EYE - y0) * k;
      View.eyeY = View.pos.y;
    }, function () {
      yawTo(0.6, Math.PI, function () {              // face ahead, down the path
        yawTo(0.7, Math.PI * 1.5, function () {      // look left
          setTimeout(function () {
            yawTo(0.9, Math.PI / 2, function () {    // look right
              setTimeout(function () {
                yawTo(0.6, Math.PI, function () {    // ahead again: nothing there
                  Dlg.say('I think he is gone now...', function () {
                    Dlg.say("I better not go out now... I will stay home today and maybe tomorrow I'll go tell my friends about my birthday.", function () {
                      Dlg.hide();
                      // she turns around toward the apartment (behind her)
                      yawTo(0.9, 0, function () {
                        var g = Fig.group;
                        // the creature appears IMMEDIATELY (no pause) INSIDE the apartment and rushes at her face
                        g.visible = true;
                        g.position.set(-0.75, 0, -2.2);
                        g.rotation.y = Math.PI;      // facing the doorway / her
                        g.scale.set(1, 1, 1);
                        Fig.mode = 'idle';
                        var zStart = g.position.z;
                        tween(0.38, function (k) {   // ~12 m/s, far faster than the 3.5 m/s chase
                          g.position.z = zStart + (2.35 - zStart) * k;
                          var sc = 1 + 0.3 * k; g.scale.set(sc, sc, sc);
                        }, jumpscare);
                      });
                    });
                  });
                });
              }, 400);
            });
          }, 400);
        });
      });
    });
  }

  /* ---------------- jumpscare + ending ---------------- */
  function jumpscare() {
    G.stage = 13;
    lockPlayer();
    setStepSound(null);
    Tasks.hide();
    if (doorPrompt) doorPrompt.classList.add('hidden');
    var cv = $('#jumpFace');
    drawScaryFace(cv.getContext('2d'), cv.width, cv.height);
    $('#hud').classList.add('hidden');
    if (document.exitPointerLock) document.exitPointerLock();
    $('#jumpscare').classList.remove('hidden');
    ShotJump.play();
    setTimeout(function () {
      $('#fade').classList.add('instant');           // full black: nothing of the apartment shows
      $('#jumpscare').classList.add('hidden');
      setTimeout(function () {
        // the birthday words, one span per word so they can vanish one by one
        var bt = $('#birthdayText');
        bt.innerHTML = '';
        ('Happy birthday, ' + G.name + ' :3').split(' ').forEach(function (w) {
          var s = document.createElement('span');
          s.className = 'bw';
          s.textContent = w;
          bt.appendChild(s);
          bt.appendChild(document.createTextNode(' '));
        });
        $('#birthday').classList.remove('hidden');
        setTimeout(function () {
          bt.classList.add('show');
          ShotBday.play();
        }, 120);
        // 2 seconds after the text appears, the click prompt shows below
        setTimeout(function () { $('#birthdayClick').classList.remove('hidden'); }, 2000);
      }, 2000);
    }, 4000);
  }

  // click on the birthday screen: words disappear one by one, then the main menu
  var _bdBusy = false;
  function onBirthdayClick() {
    if (_bdBusy) return;
    var click = $('#birthdayClick');
    if (click.classList.contains('hidden')) return;
    _bdBusy = true;
    BtnClk.play();
    click.classList.add('hidden');
    var words = document.querySelectorAll('#birthdayText .bw');
    for (var i = 0; i < words.length; i++) {
      (function (el, n) { setTimeout(function () { el.classList.add('gone'); }, n * 350); })(words[i], i);
    }
    setTimeout(resetToMenu, words.length * 350 + 800);
  }

  // back to the starter menu, exactly as at game start (no page refresh)
  function resetToMenu() {
    if (document.exitPointerLock) document.exitPointerLock();
    Sfx.stopAllLoops();
    stopWords();
    // world state
    G.stage = 0; G.playing = false; G.nightOn = false; G.nightT = 0; G.dlgIdx = 0; G._forestOn = false;
    View.sun.intensity = 2.9; View.ambient.intensity = 0.72; View.hemi.intensity = 0.45;
    View.scene.background = cDayBg.clone();
    View.scene.fog.color = cDayFog.clone(); View.scene.fog.density = 0.022;
    for (var i = 0; i < View.poleLights.length; i++) View.poleLights[i].intensity = 0;
    for (var c = 0; c < View.clouds.length; c++) View.clouds[c].m.material.opacity = View.clouds[c].o;
    Door.open = false; Door.target = 0; Door.angle = 0; Door.group.rotation.y = 0;
    Fig.mode = 'idle';
    Fig.group.position.copy(Fig.home);
    Fig.group.scale.set(1, 1, 1);
    Fig.group.rotation.y = Fig.homeYaw;
    Fig.head.rotation.set(0, 0, 0);
    Fig.armL.rotation.set(0, 0, 0); Fig.armR.rotation.set(0, 0, 0);
    Fig.legL.rotation.set(0, 0, 0); Fig.legR.rotation.set(0, 0, 0);
    setLying();
    View.standing = false; View.enabled = false; View.anim = null; View.lookTarget = null;
    View.walkSpeed = View.baseSpeed;
    Input.enabled = false; Input.joy.x = 0; Input.joy.y = 0; Input.keys = {};
    // interface
    $('#hud').classList.add('hidden');
    $('#hud').classList.remove('pc', 'stickOn');
    $('#menuBtn').classList.add('hidden');
    $('#stick').classList.add('hidden'); $('#stick').classList.remove('show');
    var retry = $('#retry');
    retry.classList.add('hidden'); retry.classList.remove('away');
    $('#btnRetry').classList.remove('show', 'away');
    $('#jumpscare').classList.add('hidden');
    var bd = $('#birthday');
    bd.classList.add('hidden');
    $('#birthdayText').classList.remove('show');
    $('#birthdayClick').classList.add('hidden');
    _bdBusy = false;
    var fade = $('#fade');
    fade.classList.remove('on', 'instant');
    fade.style.transition = ''; fade.style.opacity = '';
    var eyes = $('#eyes');
    eyes.classList.remove('on', 'open');
    Dlg.hide();
    Tasks.hide();
    if (doorPrompt) doorPrompt.classList.add('hidden');
    // starter menu + its music
    $('#start').classList.remove('hidden');
    Sfx.startLoop('theme', 1500);
  }

  /* ---------------- figure movement (glide, no animation) ---------------- */
  function updateFigure(dt) {
    if (Fig.mode !== 'chase') return;
    var g = Fig.group;
    var dx = View.pos.x - g.position.x, dz = View.pos.z - g.position.z;
    var d = Math.sqrt(dx * dx + dz * dz);
    if (d < 0.78) { onCaught(); return; }
    Fig.chaseT = (Fig.chaseT || 0) + dt;
    // the player is faster for the first 3 seconds of the chase, then it matches
    var sp = 3.5 * (Fig.chaseT < 3 ? 0.7 : 1);
    g.position.x += dx / d * sp * dt;
    g.position.z += dz / d * sp * dt;
    if (g.position.z < 3.3) g.position.z = 3.3;    // it cannot come inside
    g.rotation.y = Math.atan2(-dx, -dz);
    g.position.y = -0.35 + Math.sin(performance.now() / 90) * 0.02;
  }

  /* ---------------- render loop ---------------- */
  var lastT = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    if (!View.ready) return;
    var t = now / 1000;
    var dt = lastT ? Math.min(0.05, t - lastT) * (window.__TS || 1) : 0.016;
    lastT = t;

    stepTweens(dt);
    updatePlayer(dt, t);
    updateDoor(dt);
    updateFigure(dt);
    applyNight(dt);

    if (View.lamp) {
      var f = 0.92 + 0.06 * Math.sin(t * 3.3) + 0.03 * Math.sin(t * 13.1);
      if (Math.random() < 0.006) f *= 0.35;
      View.lamp.intensity = View.lampBase * f;
    }
    if (View.flame) {
      var fs = 0.85 + Math.random() * 0.35;
      View.flame.scale.set(fs, fs * 1.4, fs);
    }
    if (View.dust) View.dust.rotation.y += dt * 0.02;
    for (var c = 0; c < View.clouds.length; c++) {
      var cm = View.clouds[c];
      cm.m.position.x += cm.v * dt;
      if (cm.m.position.x > 90) cm.m.position.x = -90;
    }

    // forest loop follows being outside (until the figure hushes it)
    if (View.standing && G.stage >= 3 && G.stage < 5) {
      if (View.pos.z > 4.2 && !G._forestOn) { G._forestOn = true; Sfx.startLoop('forest', 1200); }   // starts when she first steps on the path
      if (View.pos.z < 2.6 && G._forestOn) { G._forestOn = false; Sfx.stopLoop('forest', 900); }
    }

    // story triggers
    if (G.stage === 1 && View.standing) {
      var d = Math.sqrt(Math.pow(View.pos.x - View.calendarPoint.x, 2) + Math.pow(View.pos.z - View.calendarPoint.z, 2));
      if (d < 1.35) {
        G.stage = 2;
        facePoint(View.calendarPoint.x, View.calendarPoint.z);
        View.pitch = -0.12;
        Tasks.complete();
        setTimeout(function () {
          Dlg.say('Oh... My birthday is soon...', function () {
            Dlg.hide();
            setTimeout(function () {
              Dlg.say('I will go out and tell my friends.', function () {
                Dlg.hide();
                setTimeout(function () {
                  Tasks.set('Go outside and invite your friends');
                  G.stage = 3;
                }, 800);
              });
            }, 500);
          });
        }, 700);
      }
    }
    if (G.stage === 3 && View.pos.z > 3.7) {
      G.stage = 4;
      Dlg.say("It's a beautiful day today", null, { autoMs: 2000 });
    }
    if (G.stage === 4 && figDist() < 11) onFigureSpotted();
    if (G.stage === 6 && figDist() < 4.2) onFigureReached();
    if (G.stage === 8 && View.pos.z < 2.5) onSafeInside();

    View.renderer.render(View.scene, View.camera);
  }

  /* ---------------- lights ---------------- */
  function buildLights() {
    var scene = View.scene;
    View.ambient = new THREE.AmbientLight(0x26303e, 0.72);
    scene.add(View.ambient);
    View.hemi = new THREE.HemisphereLight(0x7d9cbc, 0x241a12, 0.45);
    scene.add(View.hemi);
    var sun = new THREE.DirectionalLight(0xffdcae, 2.9);
    sun.position.set(6.5, 8.5, -11);
    sun.target.position.set(0.4, 0.2, 0.6);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 1024; sun.shadow.mapSize.height = 1024;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 40;
    sun.shadow.camera.left = -9; sun.shadow.camera.right = 9;
    sun.shadow.camera.top = 9; sun.shadow.camera.bottom = -9;
    sun.shadow.bias = -0.0008;
    scene.add(sun); scene.add(sun.target);
    View.sun = sun;
    var skyFill = new THREE.PointLight(0xa9c6e0, 0.95, 9, 2);
    skyFill.position.set(1.5, 1.45, -2.0);
    scene.add(skyFill);
  }

  /* ---------------- screens ---------------- */
  function initThree() {
    var canvas = $('#scene');
    var renderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: 'high-performance' }); }
    catch (e) { renderer = null; }
    if (!renderer) return false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    View.renderer = renderer;
    View.scene = new THREE.Scene();
    View.scene.background = cDayBg.clone();
    View.scene.fog = new THREE.FogExp2(0xa3b8c8, 0.022);
    View.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 160);
    View.camera.rotation.order = 'YXZ';
    buildTextures();
    buildRoom();
    buildOutside();
    buildFigure();
    buildLights();
    setLying();
    View.camera.position.set(LYING.x, LYING.y, LYING.z);
    View.camera.rotation.set(LYING.pitch, LYING.yaw, 0);
    View.ready = true;
    requestAnimationFrame(loop);
    return true;
  }

  function runLoading() {
    var fill = $('#loadFill');
    var note = $('#loadNote');
    var notes = ['waking the dark up', 'finding the room', 'lighting a candle', 'something is breathing'];
    var p = 0, i = 0;
    var tick = setInterval(function () {
      p += 4 + Math.random() * 10;
      if (p > 100) p = 100;
      fill.style.width = p + '%';
      if (p > (i + 1) * 26 && i < notes.length - 1) { i++; note.textContent = notes[i]; }
      if (p >= 100) {
        clearInterval(tick);
        $('.load-title').textContent = 'LOADED';
        setTimeout(finishLoading, 650);
      }
    }, 120);
  }

  function finishLoading() {
    var loading = $('#loading');
    loading.style.transition = 'opacity .9s ease';
    loading.style.opacity = '0';
    setTimeout(function () {
      loading.classList.add('hidden');
      $('#gate').classList.remove('hidden');
    }, 900);
  }

  function checkOrientation() {
    var banner = $('#portraitBanner');
    var portrait = window.innerHeight > window.innerWidth;
    if (G.playing && portrait && !IS_PC) banner.classList.remove('hidden');
    else banner.classList.add('hidden');
  }

  function beginIntro() {
    Dlg.say('Hmm...', function () {
      Dlg.say("It's morning already...?", function () {
        Dlg.hide();
        setTimeout(function () {
          standUp();
          setTimeout(function () {
            Tasks.set('Check the calendar');
            G.stage = 1;
          }, 1500);
        }, 550);
      });
    });
  }

  function onPlay() {
    if (G.playing) return;
    G.playing = true;
    if (IS_PC && G.lockPointer) G.lockPointer();   // desktop: mouse look, hidden cursor
    Sfx.stopLoop('theme', 1600);
    var fade = $('#fade');
    var eyes = $('#eyes');
    var start = $('#start');
    var flash = $('#flash');
    fade.classList.add('on');
    setTimeout(function () {
      start.classList.add('hidden');
      eyes.classList.add('on');
      fade.style.transition = 'none';
      fade.classList.remove('on');
      fade.style.opacity = '0';
      void fade.offsetWidth;
      fade.style.transition = ''; fade.style.opacity = '';
      $('#scene').classList.add('on');
      $('#hud').classList.remove('hidden');
      checkOrientation();
      setTimeout(function () {
        eyes.classList.add('open');
        ShotWake.play();
        flash.classList.add('on');
        setTimeout(function () { flash.classList.remove('on'); }, 1500);
      }, 600);
      setTimeout(function () {
        eyes.classList.remove('on');
        beginIntro();
      }, 2800);
    }, 2600);
  }

  /* ---------------- surprise video ---------------- */
  function onSurprise() {
    if (G._surprise) return;
    G._surprise = true;
    var fade = $('#fade');
    fade.style.transition = 'opacity 3s ease';   // slow fade to black
    fade.classList.add('on');
    Sfx.stopLoop('theme', 3000);                 // the menu music fades down with it
    setTimeout(function () {
      setTimeout(function () {
        $('#surprise').classList.remove('hidden');   // full-screen video, looping
        var v = $('#surpriseVideo');
        try { v.currentTime = 0; var p = v.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
        fade.classList.remove('on');                 // the black video screen sits over the fade
        setTimeout(function () { fade.style.transition = ''; }, 400);
      }, 1000);                                      // one second of full black first
    }, 3000);
  }
  function onSurpriseClose() {
    var v = $('#surpriseVideo');
    try { v.pause(); v.currentTime = 0; } catch (e) {}
    $('#surprise').classList.add('hidden');      // menu returns immediately, no fade
    G._surprise = false;
    Sfx.startLoop('theme', 800);                 // and its music plays again
  }

  /* ---------------- settings ---------------- */
  G.settingsOpen = false;
  function openSettings(mode) {
    G.settingsOpen = true;
    if (document.exitPointerLock) document.exitPointerLock();   // panel needs the cursor
    $('#nameInput').closest('.row').classList.toggle('hidden', mode !== 'menu');
    $('#sensRow').classList.toggle('hidden', mode !== 'game');
    $('#backMenu').classList.toggle('hidden', mode !== 'game');
    $('#fsToggle').classList.toggle('hidden', mode !== 'menu');
    $('#settingsPanel').classList.remove('hidden');
    if (mode === 'game') Sfx.pauseAll();
  }
  function closeSettings() {
    G.settingsOpen = false;
    $('#settingsPanel').classList.add('hidden');
    Sfx.resumeAll();
    if (IS_PC && G.playing && G.lockPointer) G.lockPointer();   // click is the gesture
  }

  function isFs() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function toggleFull() {
    var d = document, el = d.documentElement;
    if (!isFs()) {
      var req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) { try { req.call(el, { navigationUI: 'hide' }); } catch (e) { try { req.call(el); } catch (e2) {} } }
    } else {
      var exit = d.exitFullscreen || d.webkitExitFullscreen;
      if (exit) try { exit.call(d); } catch (e) {}
    }
  }
  function syncFsBtn() {
    $('#fsToggle').innerHTML = '<i class="fa-solid fa-expand"></i> Full Screen: ' + (isFs() ? 'On' : 'Off');
  }

  function onResize() {
    if (!View.renderer) return;
    var w = window.innerWidth, h = window.innerHeight;
    View.renderer.setSize(w, h);
    View.camera.aspect = w / h;
    View.camera.updateProjectionMatrix();
    checkOrientation();
  }

  /* ---------------- boot ---------------- */
  function boot() {
    var banner = document.createElement('div');
    banner.id = 'portraitBanner';
    banner.className = 'hidden';
    banner.innerHTML = '<i class="fa-solid fa-rotate"></i>Best to rotate your phone';
    document.body.appendChild(banner);

    doorPrompt = $('#doorPrompt');
    doorPrompt.innerHTML = IS_PC
      ? '<i class="fa-solid fa-keyboard"></i>Press F To Open The Door'
      : '<i class="fa-solid fa-hand-pointer"></i>Click To Open The Door';
    doorPrompt.addEventListener('click', openDoor);

    bindInput();
    Input.onTap = function () { Dlg.tap(); };
    Input.onDoorKey = function () {
      if (doorPrompt && !doorPrompt.classList.contains('hidden')) openDoor();
    };

    // every button click plays the click sound
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('button')) BtnClk.play();
    });

    // name
    var nameInput = $('#nameInput');
    nameInput.value = G.name;
    nameInput.addEventListener('input', function () {
      G.name = nameInput.value.trim() || 'Emily';
      try { localStorage.setItem('emilyName', G.name); } catch (e) {}
    });
    $('#sensRange').addEventListener('input', function () {
      G.sens = parseFloat($('#sensRange').value) || 1;
    });

    initThree();

    // gate: browser needs a gesture before any sound
    $('#gate').addEventListener('pointerdown', function () {
      BtnClk.play();
      var gate = $('#gate');
      gate.classList.add('away');
      setTimeout(function () {
        gate.classList.add('hidden');
        $('#start').classList.remove('hidden');
        Sfx.startLoop('theme', 1500);
      }, 2650);
    }, { once: true });

    $('#btnPlay').addEventListener('click', onPlay);
    $('#btnSettings').addEventListener('click', function () { openSettings('menu'); });
    $('#menuBtn').addEventListener('click', function () { openSettings('game'); });
    $('#settingsClose').addEventListener('click', closeSettings);
    $('#fsToggle').addEventListener('click', function () { toggleFull(); setTimeout(syncFsBtn, 300); });
    $('#backMenu').addEventListener('click', function () { location.reload(); });
    $('#btnRetry').addEventListener('click', onRetry);
    $('#birthday').addEventListener('click', onBirthdayClick);
    $('#birthday').addEventListener('pointerdown', function (e) { if (e.button === 0 || e.pointerType === 'touch') onBirthdayClick(); });
    $('#btnSurprise').addEventListener('click', onSurprise);
    $('#surpriseClose').addEventListener('click', onSurpriseClose);

    document.addEventListener('fullscreenchange', syncFsBtn);
    document.addEventListener('webkitfullscreenchange', syncFsBtn);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', function () { setTimeout(onResize, 250); });
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    runLoading();

    // test hook
    window.__dbg = { G: G, View: View, Dlg: Dlg, Tasks: Tasks, Sfx: Sfx, Fig: Fig, Door: Door, tweens: tweens, startTwist: startTwist, jumpscare: jumpscare, onCaught: onCaught, onRetry: onRetry, onSafeInside: onSafeInside, startSecondLook: startSecondLook, startChase: startChase };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
