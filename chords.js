// One entry per scale degree. Pitches are MIDI numbers (middle C = 60).
// Guitar strings run from low E to high e. A fret of -1 is muted, 0 is open.
function shape(name, frets, fingers) {
  return { name, frets, fingers };
}

// Each scale uses its diatonic spelling, including E♯, B♯ or C♭ where needed.
const scales = {
  major: [
    "C D E F G A B", "D♭ E♭ F G♭ A♭ B♭ C", "D E F♯ G A B C♯",
    "E♭ F G A♭ B♭ C D", "E F♯ G♯ A B C♯ D♯", "F G A B♭ C D E",
    "F♯ G♯ A♯ B C♯ D♯ E♯", "G A B C D E F♯", "A♭ B♭ C D♭ E♭ F G",
    "A B C♯ D E F♯ G♯", "B♭ C D E♭ F G A", "B C♯ D♯ E F♯ G♯ A♯"
  ],
  minor: [
    "C D E♭ F G A♭ B♭", "C♯ D♯ E F♯ G♯ A B", "D E F G A B♭ C",
    "E♭ F G♭ A♭ B♭ C♭ D♭", "E F♯ G A B C D", "F G A♭ B♭ C D♭ E♭",
    "F♯ G♯ A B C♯ D E", "G A B♭ C D E♭ F", "G♯ A♯ B C♯ D♯ E F♯",
    "A B C D E F G", "B♭ C D♭ E♭ F G♭ A♭", "B C♯ D E F♯ G A"
  ]
};
const scaleFamilies = {
  full: { label: "Full scale", section: "Major / Minor scales" },
  pentatonic: { label: "Pentatonic", section: "Pentatonic scales" },
  dorian: { label: "Dorian", section: "Modes", baseMode: "minor", degree: 6, change: 1 },
  mixolydian: { label: "Mixolydian", section: "Modes", baseMode: "major", degree: 7, change: -1 },
  lydian: { label: "Lydian", section: "Modes", baseMode: "major", degree: 4, change: 1 },
  phrygian: { label: "Phrygian", section: "Modes", baseMode: "minor", degree: 2, change: -1 },
  harmonic: { label: "Harmonic minor", section: "Other scales", baseMode: "minor" },
  blues: { label: "Minor blues", section: "Other scales", baseMode: "minor" }
};

function supportsScaleMode(family, mode) {
  const base = scaleFamilies[family]?.baseMode;
  return Object.hasOwn(scaleFamilies, family) && (!base || base === mode);
}

function alteredNote(note, change) {
  const signs = ["♭♭", "♭", "", "♯", "♯♯"];
  return note[0] + signs[2 + accidental(note) + change];
}

function scaleNotesFor(root, mode, family = "full") {
  const notes = scales[mode][root].split(" ");
  const definition = scaleFamilies[family];
  if (definition.degree) {
    const index = definition.degree - 1;
    notes[index] = alteredNote(notes[index], definition.change);
    return notes;
  }
  if (family === "harmonic") {
    notes[6] = alteredNote(notes[6], 1);
    return notes;
  }
  if (family === "blues")
    return [notes[0], notes[2], notes[3], alteredNote(notes[4], -1), notes[4], notes[6]];
  if (family === "pentatonic") {
    const degrees = mode === "minor" ? [0,2,3,4,6] : [0,1,2,4,5];
    return degrees.map(index => notes[index]);
  }
  return notes;
}

const degrees = {
  major: ["I", "ii", "iii", "IV", "V", "vi", "vii°"],
  minor: ["i", "ii°", "III", "iv", "v", "VI", "VII"]
};
const natural = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function accidental(note) {
  return ({ "♯": 1, "♯♯": 2, "♭": -1, "♭♭": -2 })[note.slice(1)] || 0;
}
function pitchClass(note) {
  return (natural[note[0]] + accidental(note) + 12) % 12;
}

function neckPosition(grip) {
  const frets = grip.frets;
  if (frets.includes(0) && Math.max(...frets) <= 4) return 0;
  return Math.min(...frets.filter(fret => fret > 0));
}

// Extend the last sounding string toward the treble with the nut or index barre.
function completeTreble(grip, tones, strings) {
  const frets = [...grip.frets], fingers = [...grip.fingers];
  const last = frets.findLastIndex(f => f >= 0);
  const bass = Math.min(...frets.flatMap((f,i) => f < 0 ? [] : [strings[i] + f]));
  const anchor = fingers.lastIndexOf(1);
  const indexFret = frets[anchor];
  const canExtendBarre = anchor >= 0 && frets.slice(anchor, last + 1).every(f => f >= indexFret);
  const options = [];
  if (frets.includes(0)) options.push(0);
  if (canExtendBarre) options.push(indexFret);
  // Try one continuous extension at a time; don't put a barre across an open note.
  let best = grip;
  let bestEnd = last;
  for (const fret of options) {
    let end = last;
    while (end + 1 < strings.length && strings[end + 1] + fret >= bass &&
           tones.includes((strings[end + 1] + fret) % 12)) end++;
    if (end <= bestEnd) continue;
    bestEnd = end;
    best = shape(grip.name, [...frets], [...fingers]);
    best.frets.fill(fret, last + 1, end + 1);
    best.fingers.fill(fret ? 1 : 0, last + 1, end + 1);
  }
  return best;

}

// Intervals are semitones above the root. A ninth is written as 14 even
// when a particular instrument plays that note in a closer octave.
const catalog = [
  ["", "major", [0, 4, 7]], ["m", "minor", [0, 3, 7]],
  ["dim", "diminished", [0, 3, 6]], ["aug", "augmented", [0, 4, 8]],
  ["5", "power chord", [0, 7]], ["sus2", "suspended second", [0, 2, 7]],
  ["sus4", "suspended fourth", [0, 5, 7]], ["add9", "added ninth", [0, 4, 7, 14]],
  ["m(add9)", "minor added ninth", [0, 3, 7, 14]],
  ["6", "major sixth", [0, 4, 7, 9]], ["m6", "minor sixth", [0, 3, 7, 9]],
  ["maj7", "major seventh", [0, 4, 7, 11]], ["7", "dominant seventh", [0, 4, 7, 10]],
  ["m7", "minor seventh", [0, 3, 7, 10]], ["m7♭5", "half-diminished seventh", [0, 3, 6, 10]],
  ["dim7", "diminished seventh", [0, 3, 6, 9]], ["7sus4", "dominant seventh suspended fourth", [0, 5, 7, 10]]
];

const shapeCache = new Map();
function searchShapes(root, tones, strings) {
  const key = [strings.join(","), root, tones.join(",")].join("|");
  if (shapeCache.has(key)) return shapeCache.get(key);
  const power = tones.length === 2 && tones.includes((root + 7) % 12);
  const candidates = [];
  for (let position = 1; position <= (power ? 17 : 12); position++) {
    const low = position === 1 ? 0 : position;
    const high = position + 3;
    const choices = strings.map(open => {
      const frets = [];
      for (let fret = low; fret <= high; fret++) {
        if (tones.includes((open + fret) % 12)) frets.push(fret);
      }
      return frets;
    });
    function extend(start, frets) {
      const played = frets.map((f, i) => strings[start + i] + f);
      const stopped = frets.map((f, i) => ({ f, i })).filter(item => item.f > 0);
      if (power && played.length === 1 && played[0] % 12 !== root) return;
      if (new Set(played.map(n => n % 12)).size === tones.length &&
          (!power || (played[1] - played[0] === 7 && (played.length === 2 || played[2] - played[0] === 12)))) {
        const first = Math.min(...stopped.map(item => item.f));
        const span = stopped.length ? Math.max(...frets) - first : 0;
        const open = frets.includes(0);
        const bass = Math.min(...played);
        const full = Array(6).fill(-1), fingers = Array(6).fill(0);
        full.splice(start, frets.length, ...frets);
        stopped.sort((a,b) => a.f - b.f || a.i - b.i);
        let count = 0;
        for (const item of stopped) {
          const anchor = stopped[0];
          const canBarre = item !== anchor && item.f === first &&
            frets.slice(anchor.i, item.i).every(f => f >= first);
          fingers[start + item.i] = canBarre ? 1 : ++count;
        }
        if (count <= 4) {
          const initial = shape(open ? "Open position" : "Position " + first, full, fingers);
          const grip = power ? initial : completeTreble(initial, tones, strings);
          const sounding = grip.frets.flatMap((f,i) => f < 0 ? [] : [strings[i] + f]);
          const score = (open ? 25 : 0) + (bass % 12 === root ? 14 : 0)
            + 2 * sounding.length - span * 2 - count + (power ? 5 - start : 0);
          candidates.push({ score, position: open ? 0 : first,
            sound: power ? full.join(",") : sounding.sort((a,b) => a-b).join(","), grip });
        }
      }
      if (power && frets.length >= 3) return;
      const next = start + frets.length;
      if (next < 6) for (const fret of choices[next]) extend(start, [...frets, fret]);
    }
    for (let start = 0; start <= 6 - tones.length; start++) extend(start, []);
  }
  candidates.sort((a,b) => b.score - a.score || a.position - b.position);
  const sounds = new Set(), positions = new Set(), shapes = [];
  // Prefer different areas of the neck before filling any remaining slots.
  for (const distinctPosition of [true, false]) {
    for (const item of candidates) {
      if (sounds.has(item.sound) || (distinctPosition && positions.has(item.position))) continue;
      shapes.push(item.grip);
      positions.add(item.position);
      sounds.add(item.sound);
      if (shapes.length === 5) break;
    }
    if (shapes.length === 5) break;
  }
  shapeCache.set(key, shapes);
  return shapes;
}

function makeChords(root, mode) {
  const scale = scales[mode][root].split(" ");
  return scale.map((note, i) => {
    const notes = [note, scale[(i + 2) % 7], scale[(i + 4) % 7]];
    const pc = pitchClass(note);
    const pitches = notes.map(tone => 60 + pc + (pitchClass(tone) - pc + 12) % 12);
    const fifth = pitches[2] - pitches[0];
    const third = pitches[1] - pitches[0];
    const quality = fifth === 6 ? "diminished" : third === 3 ? "minor" : "major";
    const suffix = { diminished: "dim", minor: "m", major: "" }[quality];
    return { symbol: note + suffix, name: note + " " + quality, degree: degrees[mode][i],
      notes, pitches };
  });
}
const standardTuning = [40, 45, 50, 55, 59, 64];
const guitarPresets = {
  "E Standard": standardTuning,
  "Drop D": [38,45,50,55,59,64],
  "E♭ Standard": [39,44,49,54,58,63],
  "D Standard": [38,43,48,53,57,62],
  "Drop C": [36,43,48,53,57,62],
  "DADGAD": [38,45,50,55,57,62],
  "Open G": [38,43,50,55,59,62],
  "Open D": [38,45,50,54,57,62]
};
const instrumentStorageKey = "chord.exec.instrument";
function storedInstrument(fallback = "guitar") {
  try {
    const saved = globalThis.localStorage?.getItem(instrumentStorageKey);
    if (saved === "piano" || saved === "guitar") return saved;
  } catch { /* Storage may be disabled. */ }
  return fallback;
}
function rememberInstrument(value) {
  try { globalThis.localStorage?.setItem(instrumentStorageKey, value); } catch {}
}
function syncInstrumentOnReturn(apply) {
  globalThis.addEventListener?.("pageshow", event => {
    if (event.persisted) apply(storedInstrument());
  });
  globalThis.addEventListener?.("storage", event => {
    if (event.key === instrumentStorageKey || event.key === null) apply(storedInstrument());
  });
}

const tuningStorageKey = "chord-prog.guitar-tuning.v1";
const tuningNoteNames = ["C","C♯","D","E♭","E","F","F♯","G","A♭","A","B♭","B"];
function validTuning(value) {
  return Array.isArray(value) && value.length === 6 &&
    value.every(pitch => Number.isInteger(pitch) && pitch >= 0 && pitch <= 127);
}
function storedTuning() {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(tuningStorageKey) ?? "null");
    return validTuning(saved) ? saved : standardTuning;
  } catch { return standardTuning; }
}
const tuning = [...storedTuning()];
function tuningName(pitches = tuning) {
  return Object.keys(guitarPresets).find(name => guitarPresets[name].every((n,i) => n === pitches[i])) ?? "Custom";
}
function stringPitchName(midi) {
  return tuningNoteNames[midi % 12] + (Math.floor(midi / 12) - 1);
}
function stringLabel(index) {
  return tuningNoteNames[tuning[index] % 12];
}


// Pitches are sorted from the bass upwards. Each voicing stores the actual
// notes played by each hand so the diagram and its expanded card agree.
function pianoVoicings(chord) {
  const tones = chord.pitches;
  const root = tones[0];
  const names = ["Root position", "First inversion", "Second inversion", "Third inversion"];
  const voicings = tones.map((_, inversion) => {
    const right = [...tones.slice(inversion), ...tones.slice(0, inversion).map(n => n + 12)];
    return { name: names[inversion], left: [], right };
  });

  voicings.push({ name: "Doubled root", left: [root - 12], right: [...tones] });
  // Move an inner voice down an octave and keep the other tones above it.
  const dropIndex = tones.length - 2;
  voicings.push({
    name: tones.length === 2 ? "Wide fifth" : "Drop two",
    left: [tones[dropIndex] - 12],
    right: tones.filter((_, i) => i !== dropIndex)
  });
  if (tones.length === 2) {
    voicings.push({ name: "Octave power chord", left: [root - 12, tones[1] - 12], right: [root] });
  }
  return voicings;
}

function label(x, y, value, size = 12, color = "#eeeeee", className = "") {
  return `<text class="${className}" x="${x}" y="${y}" text-anchor="middle" fill="${color}" font-family="inherit" font-size="${size}">${value}</text>`;
}

function line(x1, y1, x2, y2, width = 1, color = "#797580") {
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}"/>`;
}

const neckX = fret => 67 + fret * 42;
const neckY = row => 55 + row * 37;

function guitarNeck(description, drawString = () => "", lastFret = 24, openLabel = "Open", fretWidth = 42) {
  const rows = [...tuning].reverse();
  const x = fret => neckX(0) + fret * fretWidth;
  const y = neckY;
  const nut = x(0) + fretWidth / 2;
  const parts = ['<rect x="' + nut + '" y="36" width="' + (fretWidth * lastFret) + '" height="223" rx="4" fill="#2b2b2b"/>'];
  for (let fret = 0; fret <= lastFret; fret++) {
    parts.push(label(x(fret), 20, fret || openLabel, 13));
    parts.push(line(x(fret) + fretWidth / 2, 37, x(fret) + fretWidth / 2, 258, fret ? 1 : 4));
  }
  const inlayY = (y(4) + y(5)) / 2;
  for (const fret of [1, 3, 5, 7, 9, 12, 15]) {
    if (fret > lastFret) break;
    parts.push(`<circle class="fret-inlay" cx="${x(fret)}" cy="${inlayY}" r="4" fill="#898989" aria-hidden="true" pointer-events="none"/>`);
  }
  rows.forEach((open, string) => {
    parts.push(label(18, y(string) + 4, stringLabel(5 - string), 14));
    parts.push(line(nut, y(string), x(lastFret) + fretWidth / 2, y(string), 1 + string * 0.3));
    parts.push(drawString(open, string));
  });
  return `<svg class="scale-neck" viewBox="0 0 ${104 + lastFret * fretWidth} 270" role="img" aria-label="${description}">${parts.join("")}</svg>`;
}

// Both pages use the same stored six pitches, in physical string order.
function setupTuningEditor(onChange) {
  const panel = document.getElementById("guitar-settings");
  const editor = document.getElementById("tuning-editor");
  const summary = document.getElementById("tuning-summary");
  function updateSummary() {
    summary.textContent = tuningName() + " · " + tuning.map(stringPitchName).join(" ");
  }
  let refreshControls;
  function setTuning(pitches, save) {
    if (!validTuning(pitches) || pitches.every((pitch,i) => pitch === tuning[i])) return;
    tuning.splice(0, 6, ...pitches);
    if (save) {
      try { globalThis.localStorage?.setItem(tuningStorageKey, JSON.stringify(tuning)); } catch {}
    }
    updateSummary();
    refreshControls?.();
    onChange();
  }
  function buildEditor() {
    editor.innerHTML = '<div class="tuning-presets" role="group" aria-label="Tuning presets"></div><div class="string-settings" role="group" aria-label="Individual strings"></div>';
    const presets = editor.querySelector(".tuning-presets");
    const rows = editor.querySelector(".string-settings");
    for (const [name, notes] of Object.entries(guitarPresets)) {
      const card = document.createElement("button");
      card.type = "button";
      card.textContent = name;
      card.onclick = () => setTuning(notes, true);
      presets.append(card);
    }
    const steppers = tuning.map((_, index) => {
      const field = document.createElement("div");
      field.className = "string-stepper";
      const string = "String " + (6 - index);
      field.innerHTML = `<span>${string}</span><button type="button" class="lower" aria-label="Lower string ${6-index} one semitone">−</button><output aria-label="${string} pitch" aria-live="polite"></output><button type="button" class="raise" aria-label="Raise string ${6-index} one semitone">+</button>`;
      rows.append(field);
      const lower = field.querySelector(".lower");
      const raise = field.querySelector(".raise");
      function step(delta) {
        const pitches = [...tuning];
        pitches[index] += delta;
        setTuning(pitches, true);
      }
      lower.onclick = () => step(-1);
      raise.onclick = () => step(1);
      return {lower, raise, output: field.querySelector("output")};
    });
    refreshControls = () => {
      const name = tuningName();
      for (const card of presets.children) card.setAttribute("aria-pressed", String(card.textContent === name));
      steppers.forEach(({lower, raise, output}, index) => {
        output.textContent = stringPitchName(tuning[index]);
        lower.disabled = tuning[index] === 0;
        raise.disabled = tuning[index] === 127;
      });
    };
    refreshControls();
  }
  panel.ontoggle = () => { if (panel.open && !refreshControls) buildEditor(); };
  updateSummary();
  function sync() {
    setTuning(storedTuning(), false);
  }
  globalThis.addEventListener?.("storage", event => {
    if (event.key === tuningStorageKey || event.key === null) sync();
  });
  globalThis.addEventListener?.("pageshow", event => { if (event.persisted) sync(); });
}
