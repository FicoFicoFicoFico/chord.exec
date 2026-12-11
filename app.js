function chordTypeInKey(base, definition) {
  const [suffix, name, intervals] = definition;
  const root = pitchClass(base.notes[0]);
  const tones = intervals.map(n => (root + n) % 12);
  const scaleNotes = chords.map(chord => chord.notes[0]);
  const notes = tones.map(pc => scaleNotes.find(note => pitchClass(note) === pc));
  if (notes.includes(undefined)) return null;
  const pitches = intervals.map(n => 60 + root + n % 12).sort((a,b) => a-b);
  return { symbol: base.notes[0] + suffix, name: base.notes[0] + " " + name,
    degree: base.degree + suffix.replace(/^m(?!aj)/, ""), notes, pitches, suffix, tones };
}

// Keep edits scoped to the current page and key. The diatonic triads also
// drive Scales and Progressions, so always leave those source objects intact.
const chordChoices = new Map();

function showTypeButtons(base, onChoose, preset = base) {
  const options = [base];
  for (const definition of catalog) {
    if (base.notes[0] + definition[0] === base.symbol) continue;
    const option = chordTypeInKey(base, definition);
    if (option) options.push(option);
  }
  byId("types").replaceChildren();
  // A borrowed preset remains selectable so a substitution can be undone.
  if (!options.some(option => option.symbol === preset.symbol)) options.push(preset);
  for (const option of options) {
    const button = document.createElement("button");
    button.textContent = option.symbol;
    button.title = option.name;
    button.onclick = () => onChoose(option);
    byId("types").append(button);
  }
}

function displayTypes(base) {
  const choices = chordChoices.get(currentKey) ?? new Map();
  showTypeButtons(base, option => {
    if (option === base) choices.delete(base.symbol);
    else choices.set(base.symbol, option);
    if (choices.size) chordChoices.set(currentKey, choices);
    else chordChoices.delete(currentKey);
    selected = option;
    render();
  });
  selected = choices.get(base.symbol) ?? base;
  render();
}

let chords = makeChords(0, "major");
const keyRootLabels = ["C", "C♯ / D♭", "D", "D♯ / E♭", "E", "F",
  "F♯ / G♭", "G", "G♯ / A♭", "A", "A♯ / B♭", "B"];
let currentKey = "C major";
const byId = id => document.getElementById(id);
let selected = chords[0];
let instrument = storedInstrument();
byId("guitar-settings").hidden = instrument === "piano";
let browse = "chords";

function toneName(midi) {
  return selected.notes.find(note => pitchClass(note) === midi % 12);
}
function pitchName(midi) {
  const note = toneName(midi);
  const octave = (midi - natural[note[0]] - accidental(note)) / 12 - 1;
  return note + octave;
}

function guitarDiagram({frets}) {
  const firstFret = frets.includes(0) ? 1 : Math.min(...frets.filter(fret => fret > 0));
  let diagram = "";
  for (let i = 0; i <= 4; i++) {
    diagram += line(66, 30 + i * 24, 206, 30 + i * 24, i === 0 && firstFret === 1 ? 4 : 1);
  }
  if (firstFret > 1) diagram += label(34, 47, firstFret + " fr");
  frets.forEach((fret, index) => {
    const x = 66 + index * 28;
    diagram += line(x, 30, x, 126);
    if (fret <= 0) {
      diagram += label(x, 19, fret < 0 ? "×" : "○", 17);
    } else {
      const y = 42 + (fret - firstFret) * 24;
      diagram += `<circle cx="${x}" cy="${y}" r="9" fill="var(--accent)"/>`;
    }
    diagram += label(x, 148, stringLabel(index));
  });
  return diagram;
}

function pianoDiagram(pitches) {
  const whiteKeys = [0, 2, 4, 5, 7, 9, 11];
  const start = pitches[0] - pitches[0] % 12;
  const last = pitches[pitches.length - 1];
  const octaves = Math.max(2, Math.floor((last - start) / 12) + 1);
  const width = 266 / (7 * octaves);
  let whites = "", blacks = "", count = 0;
  for (let midi = start; midi < start + octaves * 12; midi++) {
    const x = 2 + count * width;
    if (whiteKeys.includes(midi % 12)) {
      const active = pitches.includes(midi);
      whites += `<rect x="${x}" y="29" width="${width}" height="96" rx="2" fill="${active ? "var(--accent)" : "#ffffff"}" stroke="#333333"/>`;
      if (active) whites += label(x + width / 2, 114, toneName(midi), 12, "#24202a");
      count++;
    } else {
      blacks += `<rect x="${x - width * 0.32}" y="29" width="${width * 0.64}" height="58" rx="2" fill="${pitches.includes(midi) ? "var(--accent)" : "#252525"}" stroke="#333333"/>`;
    }
  }
  return whites + blacks;
}

let voicingAudio;
let soundingOutput;
let playbackRequest = 0;

// Excite a short string delay with a pick, then damp the high harmonics on each pass.
function pluckedString(audio, frequency, duration) {
  const rate = audio.sampleRate;
  const period = Math.max(2, rate / frequency - .5);
  const buffer = audio.createBuffer(1, Math.ceil(rate * duration), rate);
  const samples = buffer.getChannelData(0);
  const lag = Math.floor(period);
  const fraction = period - lag;
  let previous = 0;
  let noise = 0;
  for (let i = 0; i <= lag && i < samples.length; i++) {
    noise = .35 * noise + .65 * (2 * Math.random() - 1);
    samples[i] = .45 * Math.sin(2 * Math.PI * i / period) + .55 * noise;
  }
  for (let i = lag + 1; i < samples.length; i++) {
    const delayed = samples[i - lag] * (1 - fraction) + samples[i - lag - 1] * fraction;
    samples[i] = .499 * (previous + delayed);
    previous = delayed;
  }
  const source = audio.createBufferSource();
  source.buffer = buffer;
  return source;
}

const playbackStyles = {
  original: { attack: .006, sustain: .64, tail: 1.65, layers: [["triangle", 0, 0, 1]] },
  aero: { attack: .055, sustain: .77, tail: 2.45,
    layers: [["sine", 0, 0, .85], ["triangle", 7, .018, .28], ["sine", 1200, .07, .22]] },
  programming: { attack: .004, sustain: .46, tail: .95, layers: [["square", 0, 0, .67]] }
};

function canPlayVoicing() {
  return browse === "chords" || (browse === "progressions" && Boolean(activePattern));
}

byId("cards").addEventListener("click", async event => {
  const button = event.target.closest("button[data-pitches]");
  if (!button || !canPlayVoicing()) return;
  const request = ++playbackRequest;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    voicingAudio ??= new Audio();
    if (voicingAudio.state !== "running") await voicingAudio.resume();
    if (request !== playbackRequest || !button.isConnected || button.closest("[hidden]") ||
        byId("library").hidden || !canPlayVoicing()) return;
    const pitches = button.dataset.pitches.split(",").map(Number);
    const now = voicingAudio.currentTime;
    if (soundingOutput) soundingOutput.gain.setTargetAtTime(0, now, .012);
    const output = voicingAudio.createGain();
    output.gain.value = .38 / pitches.length;
    output.connect(voicingAudio.destination);
    soundingOutput = output;
    const theme = byId("theme-picker").dataset.selected || "original";
    const style = playbackStyles[theme] || playbackStyles.original;
    const piano = instrument === "piano";
    const pluck = style === playbackStyles.original && !piano;
    const duration = style.tail + (piano ? .35 : 0);
    const layers = piano ? [...style.layers, ["sine", -4, .005, .25]] : style.layers;
    let remaining = pitches.length * layers.length;
    pitches.forEach((midi, i) => {
      const start = now + i * (piano ? .005 : .040);
      const frequency = 440 * 2 ** ((midi - 69) / 12);
      const envelope = voicingAudio.createGain();
      const gain = envelope.gain;
      gain.setValueAtTime(0, start);
      gain.linearRampToValueAtTime(1, start + style.attack);
      gain.exponentialRampToValueAtTime(style.sustain, start + .20);
      if (style === playbackStyles.programming) {
        // Short, stepped chip envelope with a smooth final release.
        gain.setValueAtTime(.32, start + .34);
        gain.setValueAtTime(.20, start + .48);
        gain.setValueAtTime(.11, start + .64);
      }
      gain.exponentialRampToValueAtTime(.001, start + duration);
      envelope.connect(output);
      let liveLayers = layers.length;
      for (const [wave, cents, delay, volume] of layers) {
        const source = pluck ? pluckedString(voicingAudio, frequency, duration) : voicingAudio.createOscillator();
        if (!pluck) {
          source.type = wave;
          source.frequency.value = frequency;
          source.detune.value = cents;
        }
        const level = voicingAudio.createGain();
        level.gain.value = volume;
        source.connect(level);
        level.connect(envelope);
        source.onended = () => {
          source.disconnect();
          level.disconnect();
          if (--liveLayers === 0) envelope.disconnect();
          if (--remaining === 0) {
            output.disconnect();
            if (soundingOutput === output) soundingOutput = null;
          }
        };
        source.start(start + delay);
        source.stop(start + duration);
      }
    });
  } catch {
    button.textContent = "Audio unavailable";
  }
});

function voicingCard(title, diagram, caption, hint, pitches, open) {
  const playable = canPlayVoicing();
  const details = `<details${open ? " open" : ""}><summary>
    <div class="card-head"><h3>${title}</h3></div>
    <svg class="diagram" viewBox="0 0 270 155" role="img" aria-label="${title}, ${caption}">${diagram}</svg>
    <div class="caption">${caption}</div>
    </summary><p class="hint">${hint}</p></details>`;
  if (!playable) return details;
  return `<div class="playable-card">${details}
    <button class="play-voicing" type="button" data-pitches="${pitches.join(",")}" aria-label="Play voicing: ${title}">▶ Play</button>
    </div>`;
}

function orderedGuitarShapes(chord, strings) {
  const root = pitchClass(chord.notes[0]);
  const suffix = chord.symbol.slice(chord.notes[0].length);
  const offset = strings[0] - standardTuning[0];
  // Uniform tuning changes preserve every string interval and fret position.
  if (strings.every((pitch, i) => pitch - standardTuning[i] === offset)) {
    const templateRoot = (root - offset % 12 + 12) % 12;
    const shapes = guitarVoicings[templateRoot][suffix];
    if (shapes) return shapes;
  }

  const tones = chord.notes.map(pitchClass);
  const generated = searchShapes(root, tones, strings);
  const unique = new Map();
  const openTones = new Set(strings.map(p => p % 12));
  if (suffix !== "5" && openTones.size === tones.length && tones.every(pc => openTones.has(pc))) {
    const frets = Array(6).fill(0);
    unique.set(frets.join(","), {name: "Open strings", frets});
  }
  for (const grip of generated) {
    const id = grip.frets.join(",");
    if (!unique.has(id)) unique.set(id, grip);
  }
  return [...unique.values()].sort((a,b) => neckPosition(a) - neckPosition(b));
}

function renderVoicings(openCards) {
  const guitar = instrument === "guitar";
  const piano = guitar ? [] : pianoVoicings(selected);
  const shapes = guitar ? orderedGuitarShapes(selected, tuning) : [];
  byId("voicing-count").textContent = guitar ? shapes.length : piano.length;
  byId("tuning").textContent = guitar ? tuningName() + " · " + tuning.map(stringPitchName).join(" ") : "Piano · Keyboard";
  byId("legend").textContent = guitar
    ? "× Muted string   ·   ○ Open string   ·   Expand a card for sounding notes"
    : "Expand a card for hand placement and note names.";
  if (guitar) {
    if (!shapes.length) return "<p>No complete compact fingering found in this tuning.</p>";
    const cards = shapes.map((voicing, i) => {
      const caption = voicing.frets.map(fret => fret < 0 ? "×" : fret).join(" · ");
      const pitches = voicing.frets.flatMap((fret, s) => fret < 0 ? [] : [tuning[s] + fret]);
      const sounding = pitches.map(pitch => pitchName(pitch));
      const bass = Math.min(...pitches);
      const bassName = toneName(bass);
      const title = bassName === selected.notes[0] ? voicing.name : voicing.name + " · " + selected.symbol + "/" + bassName;
      return voicingCard(title, guitarDiagram(voicing), caption,
        "Sounding notes: " + sounding.join(" · ") + ".", pitches, openCards[i]);
    });
    return cards.join("");
  }
  return piano.map(({ name, left, right }, i) => {
    const pitches = [...left, ...right];
    const noteList = notes => notes.map(pitchName).join(" · ");
    let hint = "Right hand: " + noteList(right);
    if (left.length) {
      hint = "Left hand: " + noteList(left) + ". " + hint;
    } else {
      const fingering = {
        2: ["1 · 5", "1 · 5"],
        3: ["1 · 3 · 5", "1 · 2 · 5", "1 · 3 · 5"],
        4: ["1 · 2 · 3 · 5", "1 · 2 · 4 · 5", "1 · 2 · 3 · 5", "1 · 2 · 3 · 5"]
      };
      hint += ". Suggested fingering: " + fingering[right.length][i];
    }
    return voicingCard(name, pianoDiagram(pitches), noteList(pitches), hint, pitches, openCards[i]);
  }).join("");
}

function render(openCards = []) {
  const choices = chordChoices.get(currentKey);
  byId("reset-chords").disabled = !choices?.size;
  for (const [index, button] of Array.from(byId("tiles").children).entries()) {
    const base = chords[index];
    const choice = choices?.get(base.symbol) ?? base;
    setTileLabel(button, choice, base.degree);
    button.setAttribute("aria-pressed", String(chords[index].notes[0] === selected.notes[0]));
  }
  for (const id of ["guitar", "piano"]) byId(id).setAttribute("aria-pressed", String(id === instrument));
  byId("symbol").textContent = selected.symbol;
  byId("name").textContent = selected.name;
  byId("notes").innerHTML = selected.pitches.map(midi => `<span>${toneName(midi)}</span>`).join("");
  for (const button of byId("types").children) {
    button.setAttribute("aria-pressed", String(button.textContent === selected.symbol));
  }
  byId("cards").innerHTML = renderVoicings(openCards);
}

function setTileLabel(tile, chord, degree, position = "") {
  tile.setAttribute("aria-label", position + chord.name + ", degree " + degree);
  tile.innerHTML = `<span>${degree}</span><strong>${chord.symbol}</strong>`;
}

function chordTile(chord, onSelect, position = "") {
  const tile = document.createElement("button");
  tile.className = "tile";
  setTileLabel(tile, chord, chord.degree, position);
  tile.onclick = onSelect;
  return tile;
}

function displayKey() {
  byId("key").textContent = currentKey;
  byId("scale-notes").textContent = chords.map(chord => chord.notes[0]).join(" · ");
  byId("tiles").setAttribute("aria-label", "Chords in " + currentKey);
  byId("tiles").replaceChildren();
  byId("types").replaceChildren();
  for (const chord of chords) {
    const tile = chordTile(chord, () => displayTypes(chord));
    byId("tiles").append(tile);
  }
  displayTypes(chords[0]);
}
function switchInstrument(id) {
  if (instrument === id) return;
  const expanded = Array.from(byId("cards").querySelectorAll("details"), card => card.open);
  instrument = id;
  byId("guitar-settings").hidden = id !== "guitar";
  render(expanded);
  if (browse === "scales" && !byId("library").hidden) {
    displayScale();
    saveScreen("replaceState", "library");
  }
}
for (const id of ["guitar", "piano"]) {
  byId(id).onclick = () => {
    rememberInstrument(id);
    switchInstrument(id);
  };
}
syncInstrumentOnReturn(switchInstrument);
displayKey();

let mode = "major";
let activePattern = null;
let stepIndex = 0;
let useVariation = false;
const stepChoices = new Map();


function variationChord(kind) {
  const dominant = kind === "dominant";
  const base = chords[dominant ? 4 : 3];
  const [name, third, fifth] = base.notes;
  const root = pitchClass(name);
  if (!dominant) {
    return { symbol: name + "m", degree: "iv", name: name + " minor",
      notes: [name, alteredNote(third, -1), fifth], pitches: [0,3,7].map(n => 60 + root + n) };
  }
  const intervals = [0,4,7,10];
  return { symbol: name + "7", degree: "V7", name: name + " dominant seventh",
    notes: [name, alteredNote(third, 1), fifth, chords[3].notes[0]],
    pitches: intervals.map(n => 60 + root + n) };
}

function selectStep(steps, index) {
  stepIndex = index;
  const { preset, slot } = steps[index];
  const base = chords.find(chord => chord.notes[0] === preset.notes[0]);
  const tile = byId("sequence").children[index];
  const position = "Step " + (index + 1) + ", ";
  selected = steps[index].chord;
  showTypeButtons(base, option => {
    if (option.symbol === preset.symbol) stepChoices.delete(slot);
    else stepChoices.set(slot, option.symbol.slice(base.notes[0].length));
    steps[index].chord = option;
    selected = option;
    setTileLabel(tile, option, option.degree, position);
    render();
  }, preset);
  byId("types-label").textContent = preset.notes.every(note =>
    chords.some(chord => pitchClass(chord.notes[0]) === pitchClass(note)))
    ? "Chord types in key" : "In-key alternatives and original variation";
  Array.from(byId("sequence").children).forEach((button, i) =>
    button.setAttribute("aria-pressed", String(i === index)));
  render();
}

// A plain degree uses its diatonic triad. A pair selects a specific chord type.
function patternSequence(pattern) {
  return pattern.steps.map(step => {
    if (typeof step === "number") return chords[step - 1];
    const [degree, suffix] = step;
    const definition = catalog.find(entry => entry[0] === suffix);
    return chordTypeInKey(chords[degree - 1], definition);
  });
}

function showPattern() {
  const steps = patternSequence(activePattern).map((preset, slot) => ({ preset, slot }));
  byId("variation-panel").hidden = !activePattern.variation;
  if (activePattern.variation) {
    const alternative = variationChord(activePattern.variation);
    const dominant = activePattern.variation === "dominant";
    if (useVariation) steps.splice(2, dominant ? 1 : 0, { preset: alternative, slot: "variation" });
    byId("variation").textContent = "Variation · " + alternative.symbol;
    byId("variation").setAttribute("aria-pressed", String(useVariation));
    byId("variation-note").textContent = dominant
      ? alternative.symbol + " is the dominant seventh resolving to " + chords[0].symbol + "."
      : alternative.symbol + " is borrowed from the parallel minor.";
  }
  byId("filters").hidden = true;
  byId("matches").hidden = true;
  byId("progression-title").textContent = activePattern.name;
  byId("all-progressions").hidden = false;
  byId("progression-list").hidden = true;
  byId("workbench").hidden = false;
  byId("sequence").replaceChildren();
  byId("types-label").hidden = false;
  byId("types").hidden = false;
  steps.forEach((step, i) => {
    const { preset, slot } = step;
    const base = chords.find(chord => chord.notes[0] === preset.notes[0]);
    const definition = catalog.find(entry => entry[0] === stepChoices.get(slot));
    const chord = definition ? chordTypeInKey(base, definition) ?? preset : preset;
    step.chord = chord;
    const button = chordTile(chord, () => selectStep(steps, i), "Step " + (i + 1) + ", ");
    byId("sequence").append(button);
  });
  selectStep(steps, stepIndex);
}

function showPatterns() {
  stepChoices.clear();
  byId("types-label").hidden = true;
  byId("types").hidden = true;
  activePattern = null;
  byId("progression-title").textContent = "Progressions in " + currentKey;
  byId("progression-list").hidden = false;
  byId("all-progressions").hidden = true;
  byId("workbench").hidden = true;
  byId("variation-panel").hidden = true;
  byId("sequence").replaceChildren();
  byId("progression-list").replaceChildren();
  byId("filters").hidden = false;
  byId("matches").hidden = false;
  for (const button of byId("filters").children) {
    button.setAttribute("aria-pressed", String(button.value === selectedGenre));
  }
  const matches = progressionBook[mode].filter(pattern => !selectedGenre || pattern.genre === selectedGenre);
  byId("matches").textContent = matches.length + (matches.length === 1 ? " progression" : " progressions");
  for (const pattern of matches) {
    const sequence = patternSequence(pattern);
    const button = document.createElement("button");
    button.className = "progression-card";
    button.innerHTML = `<strong>${pattern.name}</strong><span class="symbols">${sequence.map(c => c.symbol).join(" → ")}</span>
      <span class="degrees">${sequence.map(c => c.degree).join(" · ")}</span>
      <span class="tags"><span>${pattern.genre}</span><span>${pattern.mood}</span>${pattern.aesthetic ? `<span>${pattern.aesthetic}</span>` : ""}</span>`;
    button.onclick = () => {
      saveScreen("replaceState", "library");
      activePattern = pattern;
      stepIndex = 0;
      useVariation = false;
      showPattern();
      saveScreen("pushState", "pattern");
      byId("progression-title").focus();
    };
    byId("progression-list").append(button);
  }
}

let selectedGenre = "";
function buildGenreButtons() {
  const genres = [...new Set(progressionBook[mode].map(pattern => pattern.genre))].sort();
  if (!genres.includes(selectedGenre)) selectedGenre = "";
  const filters = byId("filters");
  filters.replaceChildren();
  for (const genre of ["", ...genres]) {
    const button = document.createElement("button");
    button.type = "button";
    button.value = genre;
    button.textContent = genre || "All";
    button.onclick = () => {
      if (selectedGenre === genre) return;
      selectedGenre = genre;
      showPatterns();
      saveScreen("replaceState", "library");
    };
    filters.append(button);
  }
}

let pendingListKey = null;
function returnToCurrentList() {
  pendingListKey = { root: selection.elements.root.value, mode };
  history.back();
}
byId("all-progressions").onclick = () => {
  if (globalThis.history?.state?.screen === "pattern") return returnToCurrentList();
  showPatterns();
  byId("progression-title").focus();
};
byId("variation").onclick = () => {
  useVariation = !useVariation;
  stepIndex = 2;
  showPattern();
};

const selection = byId("selection");

function updatePicker() {
  const values = selection.elements;
  const view = values.browse.value;

  const keyName = keyRootLabels[values.root.value] + " " + values.mode.value;

  byId("preview-key").textContent = keyName;
  byId("preview-notes").textContent = scales[values.mode.value][values.root.value].split(" ").join(" · ");
  byId("enter").textContent = ({ chords: "Open chord library", progressions: "Open progressions", scales: "Open scale viewer" })[view];
  return true;
}

function showLibrary(open, focusHeading = true) {
  if (!open) {
    stepChoices.clear();
    activePattern = null;
    byId("key-settings").open = false;
  }
  byId("key-label").textContent = browse === "scales" ? "Scale" : "Key";
  document.body.dataset.view = open ? browse : "picker";
  byId("picker").hidden = open;
  byId("library").hidden = !open;
  byId("key-settings").hidden = !open;
  if (focusHeading) byId(open ? "key" : "start-title").focus();
}

selection.onchange = updatePicker;
function openLibrary(inPlace = false) {
  const nextMode = selection.elements.mode.value;
  const nextBrowse = selection.elements.browse.value;
  const root = Number(selection.elements.root.value);
  const nextKey = keyRootLabels[root] + " " + nextMode;
  const changedKey = nextKey !== currentKey;
  const changedBrowse = nextBrowse !== browse;
  const degree = chords.findIndex(chord => chord.notes[0] === selected.notes[0]);
  if (!inPlace || mode !== nextMode || changedBrowse) stepChoices.clear();
  if (!inPlace || changedBrowse) activePattern = null;
  mode = nextMode;
  browse = nextBrowse;
  if (changedKey) {
    chords = makeChords(root, mode);
    currentKey = nextKey;
  }
  if (changedKey || changedBrowse) displayKey();
  if (inPlace && browse === "chords" && degree > 0) displayTypes(chords[degree]);
  const isChords = browse === "chords";
  byId("chord-browser").hidden = !isChords;
  byId("progression-browser").hidden = browse !== "progressions";
  byId("scale-browser").hidden = browse !== "scales";
  byId("types-label").textContent = "Chord types in key";
  byId("types-label").hidden = !isChords;
  byId("types").hidden = !isChords;
  byId("workbench").hidden = browse === "scales";
  if (browse === "progressions") {
    buildGenreButtons();
    if (activePattern) showPattern();
    else showPatterns();
  }
  updateKeyControls(root);
  showLibrary(true, !inPlace);
  if (browse === "scales") displayScale(true, inPlace);
}

// An in-place key selection replaces the current view without adding a Back step.
function switchKey(field, value) {
  if (selection.elements[field].value === value) return;
  if (browse === "progressions" && field === "mode") return;
  selection.elements[field].value = value;
  updatePicker();
  openLibrary(true);
  saveScreen("replaceState", activePattern ? "pattern" : "library");
}

for (const [id, field, values] of [
  ["key-roots", "root", keyRootLabels.map((_, i) => String(i))],
  ["key-modes", "mode", ["major", "minor"]]
]) {
  for (const value of values) {
    const button = document.createElement("button");
    button.type = "button";
    button.value = value;
    button.textContent = field === "root" ? keyRootLabels[value] : (value === "major" ? "Major" : "Minor");
    button.onclick = () => switchKey(field, value);
    byId(id).append(button);
  }
}
function updateKeyControls(root) {
  byId("key-mode-group").hidden = browse === "progressions";
  for (const button of byId("key-roots").children) {
    button.setAttribute("aria-pressed", String(Number(button.value) === root));
  }
  for (const button of byId("key-modes").children)
    button.setAttribute("aria-pressed", String(button.value === mode));
  byId("key-summary").textContent = currentKey;
}

let fromFinder = false;
function openFinderScale() {
  const params = new URLSearchParams(location.search);
  const family = params.get("scale"), root = params.get("root");
  const mode = params.get("mode"), device = params.get("instrument");
  if (!supportsScaleMode(family, mode) || !/^(?:[0-9]|1[01])$/.test(root) ||
      !["major","minor"].includes(mode) || !["guitar","piano"].includes(device)) return false;
  selection.elements.root.value = root;
  selection.elements.mode.value = mode;
  selection.elements.browse.value = "scales";
  instrument = device;
  rememberInstrument(device);
  byId("guitar-settings").hidden = device === "piano";
  updatePicker();
  openLibrary();
  scaleFamily = family;
  fullFretboard = false;
  displayScale(true, true);
  fromFinder = true;
  saveScreen("replaceState", "library");
  return true;
}

function saveScreen(method, screen) {
  if (!globalThis.history) return;
  const {root, mode, browse} = selection.elements;
  history[method]({
    app: "chord-prog", screen, root: root.value, mode: mode.value, browse: browse.value,
    genre: selectedGenre,
    pattern: screen === "pattern" ? activePattern.name : null,
    variation: useVariation, step: stepIndex,
    fromFinder, scaleView: browse.value === "scales" ? { instrument, family: scaleFamily, fullFretboard, rangeIndex } : null,
    degree: chords.findIndex(chord => chord.notes[0] === selected.notes[0])
  }, "");
}

function restoreScreen(state) {
  if (state?.app !== "chord-prog") return;
  fromFinder = Boolean(state.fromFinder);
  selectedGenre = state.genre ?? state.filters?.[0] ?? "";
  for (const id of ["root", "mode", "browse"]) selection.elements[id].value = state[id];
  updatePicker();
  if (state.screen === "picker") {
    showLibrary(false);
    return;
  }
  activePattern = null;
  openLibrary();
  if (browse === "scales" && state.scaleView) {
    instrument = storedInstrument(state.scaleView.instrument ?? instrument);
    byId("guitar-settings").hidden = instrument === "piano";
    scaleFamily = state.scaleView.family ?? (state.scaleView.pentatonic ? "pentatonic" : "full");
    fullFretboard = state.scaleView.fullFretboard;
    if (positions[state.scaleView.rangeIndex]) rangeIndex = state.scaleView.rangeIndex;
    render();
    displayScale();
  }
  if (browse === "chords" && chords[state.degree]) displayTypes(chords[state.degree]);
  if (browse !== "progressions") return;
  const pattern = progressionBook[mode].find(item => item.name === state.pattern);
  if (state.screen === "pattern" && pattern) {
    activePattern = pattern;
    useVariation = state.variation;
    stepIndex = state.step;
    showPattern();
    byId("progression-title").focus();
  }
}

selection.onsubmit = event => {
  event.preventDefault();
  saveScreen("replaceState", "picker");
  openLibrary();
  saveScreen("pushState", "library");
};
byId("home").onclick = byId("back").onclick = () => {
  const screen = globalThis.history?.state?.screen;
  if (fromFinder && screen === "library") {
    fromFinder = false;
    showLibrary(false);
    history.replaceState(null, "", location.pathname);
    saveScreen("replaceState", "picker");
  } else if (screen === "pattern") history.go(-2);
  else if (screen === "library") history.back();
  else showLibrary(false);
};
byId("reset-chords").onclick = () => {
  chordChoices.delete(currentKey);
  const base = chords.find(chord => chord.notes[0] === selected.notes[0]);
  displayTypes(base);
};
updatePicker();

byId("back").textContent = "← Key selection";
byId("all-progressions").textContent = "← All progressions";
if (globalThis.history) {
  if (history.state?.app === "chord-prog") restoreScreen(history.state);
  else if (!globalThis.location?.search || !openFinderScale()) saveScreen("replaceState", "picker");
  window.addEventListener("popstate", event => {
    const target = pendingListKey;
    pendingListKey = null;
    if (target && event.state?.screen === "library") {
      restoreScreen({ ...event.state, ...target });
      saveScreen("replaceState", "library");
    } else restoreScreen(event.state);
  });
  // Update the current entry for inline edits without adding Back steps.
  byId("library").addEventListener("click", event => {
    if (event.target.closest("#tiles, #sequence, #variation, #scale-browser button"))
      saveScreen("replaceState", history.state.screen);
  });
}

setupTuningEditor(() => {
  if (instrument === "guitar") {
    render();
    if (browse === "scales" && !byId("library").hidden) displayScale();
  }
});
