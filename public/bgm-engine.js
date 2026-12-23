/**
 * Tournament Random BGM Engine with Smooth Fade-In / Fade-Out
 * Supports:
 *  1. Local MP3/OGG/WAV files in bgm/{LCK,LPL,MSI,Worlds}/
 *  2. Registered YouTube tracks (hidden YouTube IFrame API + error fallback)
 *  3. Built-in Web Audio API broadcast synth themes
 */
class TournamentBgmEngine {
  constructor() {
    this.localAudio = document.getElementById('localAudioPlayer');
    this.localTracks = [];
    this.youtubeTracks = [];
    this.enabledLeagues = new Set(['LCK', 'LPL', 'MSI', 'Worlds']);
    this.volume = 0.45;
    this.currentLevel = 0; // actual faded 0..1 level
    this.isPlaying = false;
    this.currentTrack = null;
    this.onTrackChange = null;

    this.fadeTimer = null;

    this.synthPresets = [
      { id: 'synth-lck', type: 'synth', league: 'LCK', title: 'LCK Broadcast Pulse (내장 신스)', bpm: 124, root: 55, notes: [0, 3, 7, 10, 12, 10, 7, 3] },
      { id: 'synth-lpl', type: 'synth', league: 'LPL', title: 'LPL Arena Tension (내장 신스)', bpm: 132, root: 50, notes: [0, 2, 5, 7, 10, 7, 5, 2] },
      { id: 'synth-msi', type: 'synth', league: 'MSI', title: 'MSI Global Stage (내장 신스)', bpm: 128, root: 57, notes: [0, 4, 7, 11, 12, 11, 7, 4] },
      { id: 'synth-worlds', type: 'synth', league: 'Worlds', title: 'Worlds Finals Draft (내장 신스)', bpm: 118, root: 48, notes: [0, 3, 7, 8, 12, 8, 7, 3] }
    ];

    this.audioCtx = null;
    this.synthTimer = null;
    this.synthGain = null;
    this.synthStep = 0;

    this.ytReady = false;
    this.ytPlayer = null;
    this._initYouTubeApi();
  }

  _initYouTubeApi() {
    if (window.YT && window.YT.Player) {
      this.ytReady = true;
      return;
    }
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      this.ytReady = true;
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(tag);
  }

  setTracks({ localTracks = [], youtubeTracks = [] }) {
    this.localTracks = localTracks;
    this.youtubeTracks = (youtubeTracks || [])
      .filter((t) => t.youtubeId && t.youtubeId.trim().length > 0)
      .map((t) => ({ ...t, type: 'youtube' }));
  }

  setEnabledLeagues(leagues) {
    this.enabledLeagues = new Set(leagues);
  }

  _applyOutputLevel(level01) {
    this.currentLevel = Math.max(0, Math.min(1, level01));
    if (this.localAudio) this.localAudio.volume = this.currentLevel;
    if (this.synthGain && this.audioCtx) {
      this.synthGain.gain.setTargetAtTime(this.currentLevel * 0.35, this.audioCtx.currentTime, 0.04);
    }
    if (this.ytPlayer && typeof this.ytPlayer.setVolume === 'function') {
      try {
        this.ytPlayer.setVolume(Math.round(this.currentLevel * 100));
      } catch {}
    }
  }

  _cancelFade() {
    if (this.fadeTimer) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  _fadeTo(targetLevel, durationMs = 1400, onDone = null) {
    this._cancelFade();
    const startLevel = this.currentLevel;
    const startTime = performance.now();
    if (durationMs <= 0) {
      this._applyOutputLevel(targetLevel);
      if (onDone) onDone();
      return;
    }
    this.fadeTimer = setInterval(() => {
      const elapsed = performance.now() - startTime;
      const t = Math.min(1, elapsed / durationMs);
      // Smooth easeInOutSine curve for broadcast-like audio transitions
      const eased = -(Math.cos(Math.PI * t) - 1) / 2;
      this._applyOutputLevel(startLevel + (targetLevel - startLevel) * eased);
      if (t >= 1) {
        this._cancelFade();
        if (onDone) onDone();
      }
    }, 30);
  }

  setVolume(val01) {
    this.volume = Math.max(0, Math.min(1, val01));
    this._cancelFade();
    this._applyOutputLevel(this.volume);
  }

  getCandidatePool() {
    const filterFn = (t) => this.enabledLeagues.size === 0 || this.enabledLeagues.has(t.league);
    const userTracks = [
      ...this.localTracks.filter(filterFn),
      ...this.youtubeTracks.filter(filterFn)
    ];
    if (userTracks.length > 0) return userTracks;
    const synths = this.synthPresets.filter(filterFn);
    return synths.length > 0 ? synths : this.synthPresets;
  }

  pickRandomTrack(avoidSameId = true) {
    const pool = this.getCandidatePool();
    let filtered = pool;
    if (avoidSameId && this.currentTrack && pool.length > 1) {
      filtered = pool.filter((t) => t.id !== this.currentTrack.id);
    }
    return filtered[Math.floor(Math.random() * filtered.length)];
  }

  playRandom() {
    const track = this.pickRandomTrack(true);
    if (!track) return;
    this.playTrack(track);
  }

  playTrack(track) {
    this.stop();
    this.currentTrack = track;
    this.isPlaying = true;
    this._applyOutputLevel(this.volume); // Start immediately at target volume (no fade-in)

    if (['LCK', 'LPL', 'MSI', 'Worlds'].includes(track.league)) {
      document.body.setAttribute('data-league', track.league);
    }

    if (track.type === 'local') {
      this.localAudio.src = track.url;
      this.localAudio.currentTime = 0;
      this.localAudio.play()
        .catch((e) => console.warn('[BGM] Local play blocked:', e));
    } else if (track.type === 'youtube') {
      this._playYouTube(track.youtubeId);
    } else {
      this._startSynth(track);
    }

    if (this.onTrackChange) this.onTrackChange(track, true);
  }

  togglePlayPause() {
    if (!this.currentTrack) {
      this.playRandom();
      return;
    }
    if (this.isPlaying) {
      this.pause();
    } else {
      this.resume();
    }
  }

  pause(fadeMs = 600) {
    if (!this.isPlaying) return;
    this.isPlaying = false;
    const track = this.currentTrack;
    if (this.onTrackChange) this.onTrackChange(track, false);

    this._fadeTo(0, fadeMs, () => {
      if (this.isPlaying) return; // resumed during fade
      if (track?.type === 'local') {
        this.localAudio.pause();
      } else if (track?.type === 'youtube' && this.ytPlayer?.pauseVideo) {
        try { this.ytPlayer.pauseVideo(); } catch {}
      } else {
        this._stopSynth();
      }
    });
  }

  fadeOutAndStop(fadeMs = 1200) {
    if (!this.isPlaying && this.currentLevel === 0) return;
    this.isPlaying = false;
    if (this.onTrackChange) this.onTrackChange(this.currentTrack, false);
    this._fadeTo(0, fadeMs, () => {
      if (!this.isPlaying) this.stop();
    });
  }

  resume() {
    if (!this.currentTrack) return this.playRandom();
    this.isPlaying = true;
    this._applyOutputLevel(this.volume);
    if (this.currentTrack.type === 'local') {
      this.localAudio.play().catch(() => {});
    } else if (this.currentTrack.type === 'youtube' && this.ytPlayer?.playVideo) {
      try { this.ytPlayer.playVideo(); } catch {}
    } else {
      this._startSynth(this.currentTrack);
    }
    if (this.onTrackChange) this.onTrackChange(this.currentTrack, true);
  }

  stop() {
    this._cancelFade();
    this.isPlaying = false;
    this._applyOutputLevel(0);
    if (this.localAudio) {
      this.localAudio.pause();
      this.localAudio.currentTime = 0;
    }
    if (this.ytPlayer && typeof this.ytPlayer.stopVideo === 'function') {
      try { this.ytPlayer.stopVideo(); } catch {}
    }
    this._stopSynth();
  }

  _playYouTube(videoId) {
    if (!this.ytReady) {
      console.warn('[BGM] YouTube API not ready yet, falling back to synth.');
      this._fallbackToSynth();
      return;
    }
    if (this.ytPlayer && typeof this.ytPlayer.loadVideoById === 'function') {
      try {
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
        this.ytPlayer.loadVideoById(videoId);
      } catch {
        this._fallbackToSynth();
      }
    } else {
      this.ytPlayer = new window.YT.Player('ytPlayerHost', {
        height: '1',
        width: '1',
        videoId,
        playerVars: { autoplay: 1, loop: 1, playlist: videoId },
        events: {
          onReady: (e) => {
            e.target.setVolume(Math.round(this.volume * 100));
            e.target.playVideo();
          },
          onError: (e) => {
            console.warn('[BGM] YouTube embed blocked or error:', e.data, '-> falling back to synth');
            this._fallbackToSynth();
          }
        }
      });
    }
  }

  _fallbackToSynth() {
    const league = this.currentTrack?.league || 'Worlds';
    const fallback = this.synthPresets.find((s) => s.league === league) || this.synthPresets[0];
    this.currentTrack = fallback;
    this._applyOutputLevel(this.volume);
    this._startSynth(fallback);
    if (this.onTrackChange) this.onTrackChange(fallback, true);
  }

  _startSynth(preset) {
    this._stopSynth();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!this.audioCtx) this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') this.audioCtx.resume();

    this.synthGain = this.audioCtx.createGain();
    this.synthGain.gain.value = this.currentLevel * 0.35;
    this.synthGain.connect(this.audioCtx.destination);

    this.synthStep = 0;
    const stepMs = (60 / preset.bpm / 2) * 1000;
    const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

    const tick = () => {
      if (!this.isPlaying || !this.audioCtx) return;
      const now = this.audioCtx.currentTime;
      const step = this.synthStep++;

      if (step % 2 === 0) {
        const bassOsc = this.audioCtx.createOscillator();
        const bassEnv = this.audioCtx.createGain();
        const bassNote = preset.root - 12 + (step % 16 >= 12 ? 5 : step % 16 >= 8 ? 3 : 0);
        bassOsc.type = 'sawtooth';
        bassOsc.frequency.setValueAtTime(midiToFreq(bassNote), now);

        const filter = this.audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(260, now);
        filter.frequency.exponentialRampToValueAtTime(95, now + 0.22);

        bassEnv.gain.setValueAtTime(0.45, now);
        bassEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

        bassOsc.connect(filter);
        filter.connect(bassEnv);
        bassEnv.connect(this.synthGain);
        bassOsc.start(now);
        bassOsc.stop(now + 0.25);
      }

      const noteOffset = preset.notes[step % preset.notes.length];
      const arpOsc = this.audioCtx.createOscillator();
      const arpEnv = this.audioCtx.createGain();
      arpOsc.type = 'triangle';
      arpOsc.frequency.setValueAtTime(midiToFreq(preset.root + 12 + noteOffset), now);

      arpEnv.gain.setValueAtTime(0.18, now);
      arpEnv.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

      arpOsc.connect(arpEnv);
      arpEnv.connect(this.synthGain);
      arpOsc.start(now);
      arpOsc.stop(now + 0.17);

      if (step % 4 === 2) {
        const bufferSize = this.audioCtx.sampleRate * 0.03;
        const buffer = this.audioCtx.createBuffer(1, bufferSize, this.audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        const noise = this.audioCtx.createBufferSource();
        noise.buffer = buffer;
        const hp = this.audioCtx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 6000;
        const nGain = this.audioCtx.createGain();
        nGain.gain.value = 0.12;
        noise.connect(hp);
        hp.connect(nGain);
        nGain.connect(this.synthGain);
        noise.start(now);
      }
    };

    tick();
    this.synthTimer = setInterval(tick, stepMs);
  }

  _stopSynth() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
  }
}

window.TournamentBgmEngine = TournamentBgmEngine;
