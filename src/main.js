import { Midi } from '@tonejs/midi';
import * as Tone from 'tone';
import { initLibrary } from './library.js';

const BLACK_NOTES = new Set([1, 3, 6, 8, 10]);
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const PIXELS_PER_SECOND = 200;
const PLAYLINE_Y_RATIO = 0.85;

function getKeyHeight() {
  return window.innerHeight < 500 ? 32 : 48;
}

let midi = null;
let allNotes = [];
let noteRange = { min: 48, max: 72 };
let playing = false;
let startTime = 0;
let pausedAt = 0;
let speed = 1;
let synth = null;
let scheduledEvents = [];
let animFrame = null;

const fileInput = document.getElementById('file-input');
const playBtn = document.getElementById('play-btn');
const stopBtn = document.getElementById('stop-btn');
const speedInput = document.getElementById('speed');
const speedLabel = document.getElementById('speed-label');
const timeDisplay = document.getElementById('time-display');
const fileNameEl = document.getElementById('file-name');
const canvas = document.getElementById('roll');
const ctx = canvas.getContext('2d');

function isBlack(n) {
  return BLACK_NOTES.has(n % 12);
}

function getTrackColor(trackIndex) {
  const colors = [
    '#e94560', '#00d2ff', '#ffd700', '#50fa7b',
    '#ff79c6', '#bd93f9', '#ff6e40', '#69ff94',
  ];
  return colors[trackIndex % colors.length];
}

function getTrackActiveColor(trackIndex) {
  const colors = [
    '#ff6b83', '#33ddff', '#ffe433', '#76ff96',
    '#ff9ad8', '#d1b3ff', '#ff9573', '#8fffb0',
  ];
  return colors[trackIndex % colors.length];
}

function noteToX(noteNum) {
  const range = noteRange.max - noteRange.min + 1;
  const colW = canvas.width / range;
  return (noteNum - noteRange.min) * colW;
}

function colWidth() {
  const range = noteRange.max - noteRange.min + 1;
  return canvas.width / range;
}

function drawFrame(currentTime) {
  const KEY_HEIGHT = getKeyHeight();
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const playLineY = h * PLAYLINE_Y_RATIO;
  const pps = PIXELS_PER_SECOND;
  const cw = colWidth();
  const range = noteRange.max - noteRange.min + 1;

  // background lanes
  for (let n = noteRange.min; n <= noteRange.max; n++) {
    const x = noteToX(n);
    ctx.fillStyle = isBlack(n) ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.07)';
    ctx.fillRect(x, 0, cw, h - KEY_HEIGHT);
    // subtle separator
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(x, 0, 1, h - KEY_HEIGHT);
  }

  // C markers
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.font = '10px system-ui';
  for (let n = noteRange.min; n <= noteRange.max; n++) {
    if (n % 12 === 0) {
      const x = noteToX(n);
      ctx.fillRect(x, 0, 1, h - KEY_HEIGHT);
    }
  }

  // play line
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, playLineY);
  ctx.lineTo(w, playLineY);
  ctx.stroke();

  // notes
  const gap = 2;
  const noteFontSize = Math.max(7, Math.min(11, cw * 0.55));
  const showNoteLabels = cw >= 12;
  for (const note of allNotes) {
    const timeDelta = note.time - currentTime;
    const noteTopY = playLineY - timeDelta * pps - note.duration * pps;
    const noteBottomY = playLineY - timeDelta * pps;

    if (noteBottomY < -50 || noteTopY > h) continue;

    const x = noteToX(note.midi);
    const noteH = Math.max(note.duration * pps, 4);
    const active = currentTime >= note.time && currentTime < note.time + note.duration;

    ctx.fillStyle = active ? getTrackActiveColor(note.track) : getTrackColor(note.track);
    ctx.globalAlpha = active ? 1 : 0.8;

    const r = Math.min(3, cw / 4);
    roundRect(ctx, x + gap / 2, noteTopY, cw - gap, noteH, r);

    if (showNoteLabels && noteH >= noteFontSize + 2) {
      const name = NOTE_NAMES[note.midi % 12];
      const octave = Math.floor(note.midi / 12) - 1;
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.font = `bold ${noteFontSize}px system-ui`;
      ctx.textAlign = 'center';
      ctx.fillText(name + octave, x + cw / 2, noteTopY + noteFontSize + 2);
      ctx.textAlign = 'start';
    }

    ctx.globalAlpha = 1;
  }

  // piano keys at bottom
  drawKeys(playLineY);
}

function drawKeys(playLineY) {
  const KEY_HEIGHT = getKeyHeight();
  const w = canvas.width;
  const h = canvas.height;
  const keyTop = h - KEY_HEIGHT;
  const cw = colWidth();

  // white keys first
  for (let n = noteRange.min; n <= noteRange.max; n++) {
    const x = noteToX(n);
    if (!isBlack(n)) {
      ctx.fillStyle = '#e8e8e8';
      ctx.fillRect(x, keyTop, cw, KEY_HEIGHT);
      ctx.strokeStyle = '#999';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, keyTop, cw, KEY_HEIGHT);
    }
  }
  // black keys on top
  for (let n = noteRange.min; n <= noteRange.max; n++) {
    const x = noteToX(n);
    if (isBlack(n)) {
      ctx.fillStyle = '#222';
      ctx.fillRect(x, keyTop, cw, KEY_HEIGHT * 0.65);
    }
  }

  // active key highlights
  for (const note of allNotes) {
    const t = getCurrentTime();
    if (t >= note.time && t < note.time + note.duration) {
      const x = noteToX(note.midi);
      ctx.fillStyle = getTrackColor(note.track);
      ctx.globalAlpha = 0.7;
      if (isBlack(note.midi)) {
        ctx.fillRect(x, keyTop, cw, KEY_HEIGHT * 0.65);
      } else {
        ctx.fillRect(x, keyTop, cw, KEY_HEIGHT);
      }
      ctx.globalAlpha = 1;
    }
  }

  // note labels
  ctx.textAlign = 'center';
  const showAll = cw >= 14;
  const showWhite = cw >= 8;
  if (showWhite) {
    const fontSize = Math.max(8, Math.min(13, cw * 0.6));
    ctx.font = `bold ${fontSize}px system-ui`;
    for (let n = noteRange.min; n <= noteRange.max; n++) {
      const x = noteToX(n) + cw / 2;
      const name = NOTE_NAMES[n % 12];
      const octave = Math.floor(n / 12) - 1;
      if (isBlack(n) && showAll) {
        ctx.fillStyle = '#ccc';
        ctx.fillText(name, x, keyTop + KEY_HEIGHT * 0.55);
      } else if (!isBlack(n)) {
        ctx.fillStyle = '#555';
        ctx.fillText(name + octave, x, h - 5);
      }
    }
  }
  ctx.textAlign = 'start';
}

function roundRect(ctx, x, y, w, h, r) {
  if (h < 1 || w < 1) return;
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.fill();
}

function resize() {
  const container = document.getElementById('roll-container');
  const rect = container.getBoundingClientRect();
  canvas.width = rect.width;
  canvas.height = rect.height;
  canvas.style.width = rect.width + 'px';
  canvas.style.height = rect.height + 'px';
}

function getCurrentTime() {
  if (!playing) return pausedAt;
  return pausedAt + (Tone.now() - startTime) * speed;
}

function formatTime(s) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

function animate() {
  const t = getCurrentTime();
  drawFrame(t);
  timeDisplay.textContent = formatTime(t);

  if (midi && t > midi.duration + 2) {
    stopPlayback();
    return;
  }
  animFrame = requestAnimationFrame(animate);
}

function scheduleNotes(fromTime) {
  cancelScheduled();
  if (!synth) {
    synth = new Tone.PolySynth(Tone.Synth, {
      maxPolyphony: 32,
      voice: Tone.Synth,
      options: {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.02, decay: 0.3, sustain: 0.4, release: 0.8 },
      },
    }).toDestination();
    synth.volume.value = -6;
  }

  for (const note of allNotes) {
    if (note.time + note.duration < fromTime) continue;
    const delay = (note.time - fromTime) / speed;
    if (delay < 0) continue;
    const dur = note.duration / speed;
    scheduledEvents.push(
      setTimeout(() => {
        if (playing) {
          synth.triggerAttackRelease(
            Tone.Frequency(note.midi, 'midi').toFrequency(),
            dur,
            undefined,
            note.velocity,
          );
        }
      }, delay * 1000),
    );
  }
}

function cancelScheduled() {
  for (const id of scheduledEvents) clearTimeout(id);
  scheduledEvents = [];
  if (synth) synth.releaseAll();
}

async function startPlayback() {
  await Tone.start();
  playing = true;
  startTime = Tone.now();
  playBtn.textContent = 'Pause';
  stopBtn.disabled = false;
  scheduleNotes(pausedAt);
  animate();
}

function pausePlayback() {
  pausedAt = getCurrentTime();
  playing = false;
  playBtn.textContent = 'Play';
  cancelScheduled();
  if (animFrame) cancelAnimationFrame(animFrame);
}

function stopPlayback() {
  pausedAt = 0;
  playing = false;
  playBtn.textContent = 'Play';
  stopBtn.disabled = true;
  cancelScheduled();
  if (animFrame) cancelAnimationFrame(animFrame);
  drawFrame(0);
  timeDisplay.textContent = '0:00';
}

function loadMidi(arrayBuffer, fileName) {
  midi = new Midi(arrayBuffer);
  allNotes = [];
  midi.tracks.forEach((track, i) => {
    track.notes.forEach((note) => {
      allNotes.push({
        midi: note.midi,
        time: note.time,
        duration: note.duration,
        velocity: note.velocity,
        track: i,
      });
    });
  });
  allNotes.sort((a, b) => a.time - b.time);

  if (allNotes.length > 0) {
    const midiNotes = allNotes.map((n) => n.midi);
    noteRange.min = Math.max(0, Math.min(...midiNotes) - 2);
    noteRange.max = Math.min(127, Math.max(...midiNotes) + 2);
  }

  fileNameEl.textContent = fileName;
  playBtn.disabled = false;
  stopPlayback();
}

// --- Events ---

fileInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => loadMidi(reader.result, file.name);
  reader.readAsArrayBuffer(file);
});

playBtn.addEventListener('click', () => {
  if (playing) pausePlayback();
  else startPlayback();
});

stopBtn.addEventListener('click', stopPlayback);

speedInput.addEventListener('input', () => {
  const wasPlaying = playing;
  if (wasPlaying) pausePlayback();
  speed = parseFloat(speedInput.value);
  speedLabel.textContent = speed + 'x';
  if (wasPlaying) startPlayback();
});

// Tap/click to play/pause, swipe/scroll to seek
let touchStartY = null;
let touchMoved = false;
let touchAccum = 0;

canvas.addEventListener('click', (e) => {
  if (!midi) return;
  if (playing) pausePlayback();
  else startPlayback();
});

canvas.addEventListener('wheel', (e) => {
  if (!midi) return;
  e.preventDefault();
  seekBy((e.deltaY > 0 ? -1 : 1) * 5);
}, { passive: false });

canvas.addEventListener('touchstart', (e) => {
  if (e.touches.length === 1) {
    touchStartY = e.touches[0].clientY;
    touchMoved = false;
    touchAccum = 0;
  }
}, { passive: true });

canvas.addEventListener('touchmove', (e) => {
  if (touchStartY === null || !midi) return;
  e.preventDefault();
  touchMoved = true;
  const dy = e.touches[0].clientY - touchStartY;
  touchStartY = e.touches[0].clientY;
  touchAccum += dy;
  const threshold = 15;
  while (touchAccum > threshold) { seekBy(3); touchAccum -= threshold; }
  while (touchAccum < -threshold) { seekBy(-3); touchAccum += threshold; }
}, { passive: false });

canvas.addEventListener('touchend', (e) => {
  if (!touchMoved && midi) {
    e.preventDefault();
    if (playing) pausePlayback();
    else startPlayback();
  }
  touchStartY = null;
  touchAccum = 0;
});

function seekBy(seconds) {
  const wasPlaying = playing;
  if (wasPlaying) pausePlayback();
  pausedAt = Math.max(0, getCurrentTime() + seconds);
  if (midi && pausedAt > midi.duration) pausedAt = midi.duration;
  if (wasPlaying) startPlayback();
  else {
    drawFrame(pausedAt);
    timeDisplay.textContent = formatTime(pausedAt);
  }
}

function handleResize() {
  resize();
  drawFrame(getCurrentTime());
}
window.addEventListener('resize', handleResize);
screen.orientation?.addEventListener('change', handleResize);
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', handleResize);
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && midi) {
    e.preventDefault();
    if (playing) pausePlayback();
    else startPlayback();
  }
});

resize();
drawFrame(0);
initLibrary(loadMidi);
