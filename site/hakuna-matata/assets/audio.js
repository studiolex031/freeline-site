/* Hakuna Matata ambiance-motor — 100 % egen genererad ljudbild (WebAudio).
   Lager: varma pads (detunade oscillatorer genom lågpass), marimba-/klock-
   melodier med stereo-panorering, syntetiserade naturljud (filtrerat brus:
   vågor/vind/regn; fågelkvitter och nattglitter som tonsvep), convolver-
   reverb med genererad impuls, kompressor, mjuk fade in/out och timer.
   Startas endast efter användartryck. */
(function (root) {
  'use strict';
  var Core = root.HakunaCore;

  function Ambience() {
    this.ctx = null; this.playing = false; this.current = null;
    this.volume = 0.8; this.timers = []; this.nodes = [];
    this.chordIdx = 0; this.onEnded = null;
  }

  Ambience.prototype._build = function () {
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) throw new Error('WebAudio stöds inte i den här webbläsaren.');
    var ctx = new AC(); this.ctx = ctx;
    this.master = ctx.createGain(); this.master.gain.value = 0;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(ctx.destination);
    /* Reverb: genererad stereo-impuls med exponentiellt avtagande brus. */
    var len = Core.impulseLength(ctx.sampleRate, 3.2);
    var ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch);
      for (var i = 0; i < len; i++)
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    this.reverb = ctx.createConvolver(); this.reverb.buffer = ir;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.45;
    this.reverb.connect(this.wet); this.wet.connect(this.master);
    this.bus = ctx.createGain(); this.bus.gain.value = 1;
    this.bus.connect(this.master); this.bus.connect(this.reverb);
    /* Delat brusbuffer för naturljud. */
    var nlen = ctx.sampleRate * 4;
    this.noiseBuf = ctx.createBuffer(1, nlen, ctx.sampleRate);
    var nd = this.noiseBuf.getChannelData(0), last = 0;
    for (var j = 0; j < nlen; j++) { /* rosa-aktigt brus */
      var white = Math.random() * 2 - 1;
      last = last * 0.94 + white * 0.06; nd[j] = last * 3.2;
    }
  };

  Ambience.prototype._later = function (fn, ms) {
    var id = setTimeout(fn, ms); this.timers.push(id); return id;
  };
  Ambience.prototype._track = function (node) { this.nodes.push(node); return node; };

  Ambience.prototype._padChord = function (freqs, seconds, cutoff) {
    var ctx = this.ctx, t = ctx.currentTime;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = cutoff; filter.Q.value = 0.4;
    var g = ctx.createGain(); g.gain.value = 0;
    g.gain.linearRampToValueAtTime(0.16, t + seconds * 0.35);
    g.gain.setValueAtTime(0.16, t + seconds * 0.65);
    g.gain.linearRampToValueAtTime(0, t + seconds * 1.25);
    filter.connect(g); g.connect(this.bus);
    var self = this;
    freqs.forEach(function (f, i) {
      [-6, 5].forEach(function (cents) {
        var o = ctx.createOscillator();
        o.type = i === 0 ? 'sine' : 'triangle';
        o.frequency.value = f; o.detune.value = cents;
        var og = ctx.createGain(); og.gain.value = i === 0 ? 0.5 : 0.26;
        var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        o.connect(og);
        if (pan) { pan.pan.value = (i / Math.max(1, freqs.length - 1)) * 1.2 - 0.6; og.connect(pan); pan.connect(filter); }
        else og.connect(filter);
        o.start(t); o.stop(t + seconds * 1.3);
        self._track(o);
      });
    });
  };

  Ambience.prototype._pluck = function (freq, vol, bright) {
    var ctx = this.ctx, t = ctx.currentTime;
    var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) { pan.pan.value = Math.random() * 1.4 - 0.7; pan.connect(this.bus); }
    var out = pan || this.bus;
    [[1, vol, 'sine'], [2, vol * 0.35, 'triangle'], [3.01, vol * (bright ? 0.16 : 0.06), 'sine']]
      .forEach(function (part) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = part[2]; o.frequency.value = freq * part[0];
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(part[1], t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + 2.5);
      });
  };

  Ambience.prototype._chirp = function () { /* fågelkvitter: litet tonsvep */
    var ctx = this.ctx, t = ctx.currentTime;
    var o = ctx.createOscillator(), g = ctx.createGain();
    var base = 2400 + Math.random() * 1400;
    o.type = 'sine';
    o.frequency.setValueAtTime(base, t);
    o.frequency.exponentialRampToValueAtTime(base * (1.25 + Math.random() * 0.3), t + 0.09);
    o.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.2);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.035, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    var pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    o.connect(g);
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; g.connect(pan); pan.connect(this.bus); }
    else g.connect(this.bus);
    o.start(t); o.stop(t + 0.3);
  };

  Ambience.prototype._nature = function (kind, gainVal) {
    var ctx = this.ctx;
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    var filter = ctx.createBiquadFilter();
    var g = ctx.createGain(); g.gain.value = gainVal;
    if (kind === 'waves') {
      filter.type = 'lowpass'; filter.frequency.value = 520;
      var lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = 0.08; lg.gain.value = gainVal * 0.75;
      lfo.connect(lg); lg.connect(g.gain); lfo.start(); this._track(lfo);
      var flfo = ctx.createOscillator(), fg = ctx.createGain();
      flfo.frequency.value = 0.05; fg.gain.value = 220;
      flfo.connect(fg); fg.connect(filter.frequency); flfo.start(); this._track(flfo);
    } else if (kind === 'rain') {
      filter.type = 'bandpass'; filter.frequency.value = 1600; filter.Q.value = 0.35;
    } else if (kind === 'birds') {
      filter.type = 'lowpass'; filter.frequency.value = 380; /* mjuk vind */
      var wlfo = ctx.createOscillator(), wg = ctx.createGain();
      wlfo.frequency.value = 0.06; wg.gain.value = gainVal * 0.5;
      wlfo.connect(wg); wg.connect(g.gain); wlfo.start(); this._track(wlfo);
    } else { /* night: nästan stilla luft */
      filter.type = 'lowpass'; filter.frequency.value = 300;
    }
    src.connect(filter); filter.connect(g); g.connect(this.bus);
    src.start(); this._track(src);
  };

  Ambience.prototype._schedule = function (sc) {
    var self = this;
    var chordLoop = function () {
      if (!self.playing) return;
      self._padChord(sc.chords[self.chordIdx % sc.chords.length], sc.chordSeconds, sc.padCutoff);
      self.chordIdx++;
      self._later(chordLoop, sc.chordSeconds * 820);
    };
    chordLoop();
    var noteIdx = 2;
    var melody = function () {
      if (!self.playing) return;
      noteIdx = Math.max(0, Math.min(sc.scale.length - 1,
        noteIdx + [ -2, -1, -1, 0, 1, 1, 2 ][Math.floor(Math.random() * 7)]));
      self._pluck(sc.scale[noteIdx], 0.11, sc.nature === 'night');
      if (Math.random() < 0.3)
        self._later(function () { if (self.playing) self._pluck(sc.scale[noteIdx] / 2, 0.06, false); }, 420);
      var wait = sc.noteEvery[0] + Math.random() * (sc.noteEvery[1] - sc.noteEvery[0]);
      self._later(melody, wait * 1000);
    };
    this._later(melody, 900);
    if (sc.nature === 'birds' || sc.nature === 'rain') {
      var chirpLoop = function () {
        if (!self.playing) return;
        if (sc.nature === 'birds') { self._chirp(); if (Math.random() < 0.5) self._later(function(){ if (self.playing) self._chirp(); }, 320); }
        else self._pluck(1400 + Math.random() * 1200, 0.03, true); /* regndroppe */
        self._later(chirpLoop, 1800 + Math.random() * 4200);
      };
      this._later(chirpLoop, 1400);
    }
  };

  Ambience.prototype.play = function (id, timerMinutes) {
    var sc = Core.SOUNDSCAPES[id];
    if (!sc) return Promise.reject(new Error('Okänt ljudlandskap'));
    if (!this.ctx) this._build();
    var self = this;
    return this.ctx.resume().then(function () {
      self.stop(true);
      self.playing = true; self.current = id; self.chordIdx = 0;
      var t = self.ctx.currentTime;
      self.master.gain.cancelScheduledValues(t);
      self.master.gain.setValueAtTime(Math.max(0.0001, self.master.gain.value), t);
      self.master.gain.linearRampToValueAtTime(self.volume, t + 2.5);
      self._nature(sc.nature, sc.natureGain);
      self._schedule(sc);
      if (timerMinutes > 0) {
        self._later(function () {
          self.fadeOut(6);
          if (self.onEnded) self.onEnded();
        }, timerMinutes * 60 * 1000);
      }
    });
  };

  Ambience.prototype.setVolume = function (v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.playing)
      this.master.gain.linearRampToValueAtTime(this.volume, this.ctx.currentTime + 0.3);
  };

  Ambience.prototype.fadeOut = function (seconds) {
    if (!this.ctx) return;
    var t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
    this.master.gain.linearRampToValueAtTime(0.0001, t + (seconds || 2));
    var self = this;
    this._later(function () { self.stop(true); }, (seconds || 2) * 1000 + 100);
  };

  Ambience.prototype.stop = function (immediate) {
    this.timers.forEach(clearTimeout); this.timers = [];
    this.nodes.forEach(function (n) { try { n.stop(); } catch (e) {} });
    this.nodes = [];
    var was = this.playing;
    this.playing = false; this.current = null;
    if (this.ctx && immediate) {
      var t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
      this.master.gain.linearRampToValueAtTime(0.0001, t + 0.4);
    }
    return was;
  };

  root.HakunaAmbience = Ambience;
})(typeof window !== 'undefined' ? window : globalThis);
