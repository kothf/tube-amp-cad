# Tube Amp CAD

Design and simulate vacuum-tube amplifiers in the browser. You draw a
schematic, and a circuit simulator computes the operating points and
waveforms. A curve tracer, an oscilloscope, a spectrum analyzer and a Bode plotter show
the result as bench instruments would.

**Live:** [kothf.github.io/tube-amp-cad](https://kothf.github.io/tube-amp-cad/) ·
also on [aerocat.tech/tools](https://aerocat.tech/tools/)

![Schematic editor: a 12AX7 with a 150k plate resistor next to a 12AX7 with an MPSA92 current-source load, every wire showing its voltage and current, a scope on both plates](docs/cad.png)

There's nothing to install, no account and no server. Everything runs on
your machine, and the browser saves your circuit.

**Browsers:** tested in Chrome, Edge and other Chromium browsers (Brave,
Vivaldi, Opera), in Safari and in Firefox. The whole test suite runs in
Chromium; every change also runs a smoke test of the main paths in WebKit
(Safari's engine) and Firefox.

## Contents

- [The schematic editor](#the-schematic-editor)
- [Parts](#parts)
- [Measuring on the schematic](#measuring-on-the-schematic)
- [Drawings, documents and exports](#drawings-documents-and-exports)
- [Instruments](#instruments)
- [Board Design](#board-design)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [How the simulator works](#how-the-simulator-works)
- [Accuracy](#accuracy)
- [Run it locally](#run-it-locally) · [Development](#development) · [Contributing](#contributing)

## The schematic editor

- **Placing parts.** Pick a part in the palette on the left and click the
  sheet; Shift-click places several. The search box at the top of the palette
  finds:
  - parts by name;
  - part numbers: 2N3904, IRF540, 1N4742A, 125ESE, 373BX …;
  - tubes: EL84, 6N2P, 300B …;
  - values: `47k` offers a 47 kΩ resistor or potentiometer, `100n` a
    100 nF capacitor, `47u` an electrolytic, `5H` a choke, `300V` a supply.

  ↓ / ↑ walk the results and Enter picks the marked one (or the first). Each
  row shows a small picture of the part's own symbol; pointing at a part shows
  it large in the preview card under the list, with what it is. Drag a part
  onto the sheet to place it there. Right-click a part (or ☆ in the preview)
  to keep it in Favorites; Recent lists the last parts picked. Click a group's
  title to fold it; the browser remembers which groups are open.
- **Wiring.** Click a pin, click the corners, and finish on a pin or a wire.
  <kbd>W</kbd> starts a wire anywhere. A wire ending on another wire joins it
  with a junction dot; plain crossings stay unconnected.
- **Editing.**
  - Drag parts and their wires follow; drag a wire segment sideways to move
    it. <kbd>Esc</kbd> while dragging puts it back.
  - **Group selection:** a box dragged over empty space takes what lies inside
    it (left to right) or everything it touches (right to left);
    <kbd>Shift</kbd>+click or <kbd>Ctrl</kbd>+click adds or takes out one part
    or wire. Drag any selected item and the whole group moves; <kbd>Space</kbd>
    turns it 90° about its middle and <kbd>M</kbd> mirrors it, wires included,
    and wires to parts left out stay on their pins.
  - **Shift+drag copies** (or Ctrl+drag): the selection is copied where it
    stands and the copy follows the pointer, with letter codes of its own; the
    originals stay. In the Board window Shift+drag copies tracks, vias, holes
    and texts (parts come from the schematic).
  - <kbd>Space</kbd> rotates (also while placing or dragging a part; <kbd>R</kbd>
    works too), <kbd>M</kbd> mirrors left to right, <kbd>D</kbd>
    duplicates, <kbd>Del</kbd> deletes, with undo and redo.
  - Mirror works for every part that can rotate, including any part added to
    the library later. So a complementary pair, or a tube taking its grid from
    the right, can be drawn without crossing wires. The oscilloscope mirrors
    too, so its inputs can come in from the right; its screen stays upright.
- **Inspector (right).** Every value of the selected part: resistance
  ("4.7k", "4k7", "4R7"; what is no number is refused), tube type, transformer model and tap, generator level in Vpk, Vrms
  or dBV. With a simulation result it adds:
  - the part's operating point: Va, Vg, Ia, Pa and gain for a tube; Vce, Ic,
    hFE and dissipation for a transistor;
  - for a part a signal or pulses drive, what it does with the signal on (its
    average over the cycle, as on the bench): a rectifier meter's reading, a
    diode's or an LED's current, a neon or gas regulator lit part of the time,
    a magic eye, a battery's drain, a vactrol's cell, a nixie's digit, and the
    dissipation with signal of transistors, op-amps, power amplifier ICs,
    regulators and zeners (a class-B output idles cool); Checks and the BOM's
    *Sim. max* take the worse of rest and signal;
  - checks against the part's ratings.

  With nothing selected it shows a power summary instead: output into the
  speakers, and tube, transistor and resistor dissipation.
- **Live or on demand.** The circuit re-simulates after every edit, or turn
  *Live* off and press *▶ Simulate* (<kbd>Ctrl</kbd>+<kbd>Enter</kbd>).
  - An edit that leaves the circuit electrically as it was (a part moved with
    its wires, a label, a note) keeps the last run's result and runs nothing.
  - Either way, slow power supplies are run until they have fully settled.
  - The button shows the run's progress ("■ Stop · 48 %"); press it again to
    stop a long run.
  - When a steady-state run and the oscilloscope's power-on transient run at
    once, the status line shows both on one line with one progress bar.
- **Checks.** Unconnected pins (a pin left open on purpose gets a no-connect
  X: right-click the pin → Mark pin … not connected; KiCad's no-connect flag
  both ways), shorted parts, a missing ground, sheet
  connectors without a partner, and parts beyond their ratings: resistor
  power, output-transformer DC current, power-transformer HT current and
  heater windings against the tubes on the sheet (with a VA budget in the
  transformer's inspector), transistor Vce and dissipation, zener
  power, and for tubes:
  - anode dissipation (Pa) and screen dissipation (Pg2), averaged over the
    signal cycle; screen voltage; cathode current;
  - heater-to-cathode voltage at its worst instant, against the rating for
    that direction (a rectifier's or a raised cathode's "heater negative"
    rating is often higher). The heater is taken as grounded; set *Heater DC
    potential* on the tube for an elevated heater supply;
  - the grid circuit resistance (grid stopper, grid leak, volume pot) against
    the largest the tube allows with cathode or with fixed bias, where too
    much lets the tube run away as it warms;
  - a rectifier's rectified current and peak inverse voltage.

  The tube's inspector shows each of them as a share of its rating. Ratings
  come from Katsnelson & Larionov for the Soviet tubes and from the makers'
  datasheets for the others (RCA, Philips, Mullard, Western Electric); a
  rating a datasheet does not give is not checked.
- **Window tabs at the bottom.** Like the part / assembly / drawing tabs of a mechanical CAD, a strip under the status bar switches between the schematic, the board, the open instruments and the manual inside one browser tab. Schematic and Board are always there; an instrument or the manual gets a tab when opened (or from **+**). × closes a tab, ⧉ moves it to a window of its own for a second monitor (the tab stays dimmed and brings that window up), and a reload keeps the tabs. *View ▾ → Windows as tabs* (on by default) turns them off: every tool in a window of its own, as before. Each CAD browser tab has its own board: with the CAD open twice, each tab's Board shows its own circuit, and opening another circuit always brings that circuit's board (a late save or a routing run of the board before never lands on it).
- **Room for the circuit.** The panel under the sheet (BOM, Checks … Transient, Code, AI) has buttons at the right of its tabs: *shrink* it to its row of tabs, *grow* it over the whole sheet (Esc or a double-click on the tabs row puts it back), move it to the *right* of the sheet at full height (drag its left edge to widen it), or open it in a *window of its own* for a second monitor, where everything keeps working (a sketch running live, the serial monitor, charts, the CAD's keys). Closing that window shuts the panel; where it sits is remembered.
- **Toolbar.** One row: the *Schematic | Board* switch (the same switch in the Board window leads back; Alt+B and Alt+S from any window; the board is a tab at the bottom of the CAD window), *File ▾*, *View ▾* (the Voltages, Currents and Legend on the schematic (the legend fades while the pointer is over it, so the drawing under it shows), the bill of materials and Design checks (the Checks tab) under it, ticked on or off, Windows as tabs, the interface language and *Settings…*: the app's settings in one window, kept in this browser: **Part animations** on or off for every part at once (glows, heaters, anodes, eyes, nixies, needles, relays; off, the parts are drawn plain and ∿ Animate still runs the current along the wires), **Animate speed** (1–10 s a slowed cycle), **Live time limit** (1–10 s), defaults for **new circuits** (title block Created by and Legal owner, sheet format and orientation, mains 230 V 50 Hz / 220 / 240 / 120 V 60 Hz / 100 V for new mains and transformer parts), the **start-up** switches (language, start screen, Live, windows as tabs, legend), the **Readouts zoomed out** (grow the voltage and current stickers to stay readable at Fit, or keep the sheet's size), the **Board** measure units (mm, mil, inch), **Design knowledge in AI prompts** on or off and the **AI and DigiKey keys** (Edit… opens each)), *Edit ▾* (undo, redo, rotate, mirror, duplicate, delete, copy, paste, select all, reusable blocks, add part by number (Shift+A), renumber), undo / redo, the *Select | Wire | Probe* tool, zoom and *Fit* (wheel zoom and panning stay smooth on big circuits with the stickers and the animation on: the picture is stretched while the wheel turns and drawn sharp when it stops, and only what is on screen is drawn) and on a phone or tablet one finger pans (or drags the part under it), two pinch to zoom, a tap clicks, a double tap double-clicks and a long press opens the menu, *● Live | ▶ Simulate | ∿ Animate*, *Analyze ▾* next to Simulate (the instruments: oscilloscope, spectrum analyzer, Bode plotter and curve tracer, each in a tab at the bottom; the analyses: tolerance runs, power sweep, listen, parameter sweep, noise and hum and RF analysis, each a tab under the schematic), and **?**, the Help menu (quick help and shortcuts, F1; the manual; about). The menus follow other simulators: instruments and analyses sit with simulation (Multisim's and LTspice's Simulate menu), the board is reached by its switch (KiCad's Switch to PCB editor, Proteus's tabs) and the manual is under Help, so there is no Windows menu. *RU / EN* switches the interface between Russian and English (also *View ▾ → Interface*): the CAD (menus with their grey notes, quick help, BOM, the notes in the part lists), the Board window (checks, rules, board maker and thermal notes), the instruments and the hover hints follow, every open window at once, and so does the manual (`help-ru.html`, its Russian translation). The right mouse button on a part or wire opens the editing commands there. At 900 px and below the inspector is a drawer that slides in when something is selected (*Inspector* button).
- **Hints and manual.** Every field, readout, instrument setting and model coefficient explains itself when you rest the pointer on it (labels with a dotted underline). The manual, `help.html` (in Russian `help-ru.html`, chosen by the interface language; the *RU / EN* button at the top of its contents switches it), opens from **?** → *Manual* (the Help menu), the help dialog, or **?** in each instrument. It covers:
  - a quick start, then every part and field;
  - all 99 tubes in a sortable table;
  - every readout and the checks;
  - the instruments and the board layout;
  - a design cookbook, and the simulator's equations and limits.

  It reads like a book of topic pages: a contents tree on the left, one
  topic at a time with Previous / Next, an "On this page" list on long
  pages, and a search that lists every topic it matched with the words
  marked (Enter opens the first, `?q=` in the address searches straight
  away). About 60 pictures and short animations, taken from the app itself
  (the Russian manual has its own, with the Russian interface), show the
  windows, menus, dialogs, analyses, instruments and the board: an
  animation plays while it is on screen (▶ / ❚❚ stops it), a click
  enlarges any picture. `node tests/help/run.mjs [scene …]` takes them again
  after the interface changes (`HELP_LANG=en` or `ru` for one language).
- **AI assistant** (AI ▾ and the AI tab under the schematic), with your own
  key for Claude, ChatGPT or Gemini, or any model with an OpenAI-compatible
  API (OpenRouter, DeepSeek, Mistral, Groq, xAI, Together, or a local Ollama
  or LM Studio, which needs no key: allow the page with OLLAMA_ORIGINS or
  LM Studio's Enable CORS), kept in the browser and sent only to that
  provider:
  - ask about the circuit or the app; the model sees the parts, nets,
    simulated voltages, operating points and Checks, and the manual;
    drag the top edge of the message box to make it taller or shorter
    (double-click resets it);
  - the assistant runs the instruments itself while it answers and reads
    their results: oscilloscope (steady state), spectrum analyzer, free
    transient, power-on, Bode plotter and loop gain margins, noise, power
    sweep, parameter / DC / temperature sweeps, tolerance, Listen, RF, the
    curve tracer and an oscillator test (does it start, frequency, level,
    harmonics, modulation); each run is a line in the conversation with what it
    measured and a Show button, and nothing it runs changes the circuit;
    a running line shows its progress and when it stops: at the time limit
    (Settings → AI instrument runs, 2 min) or on Stop the run ends, what it
    recorded goes back and the assistant still answers;
  - *Design from a description*: the model designs the circuit (an
    amplifier, or anything else by what it must do: a supply, a filter, a
    555 timer, an Arduino project with its sketch), the CAD
    draws it on the sheet live, part by part while the answer is written
    (Stop or Esc puts the old circuit back), the way a person draws a
    schematic: stages left to right in columns joined by straight wires
    with few bends and crossings, each stage's parts where hand-drawn
    stages of the same device have them (learned from the examples, ten
    redrawn published circuits and the circuits you save), push-pull and
    complementary pairs one over the other, differential pairs side by side,
    supplies as rail symbols on top, one ground line along the bottom, net
    labels only for far connections and the scope (laid out in a worker, so
    big designs do not freeze the page), checks the drawing for stray labels
    and overlapping text, simulates it, measures the output
    power at a THD and the gain asked for on the Power tab, and sends the
    Checks and missed targets back for revisions, keeping the best round; when
    the Checks are clear, the AI tests the circuit with all of these
    instruments and redraws it when a reading is not right (an oscillator or
    transmitter is always run over time, as the Checks cannot tell whether it
    starts), so the summary gives measured figures; an answer it cannot use (a part or value the
    library lacks, a net name used by one pin only, JSON cut off at the
    model's length limit) goes back once for a corrected one; asking the assistant to "draw me …"
    draws it the same way, and a change to the sheet's circuit asked of the
    assistant is made in place by Edit by command;
  - *Part from a datasheet*: the datasheet of any component (a PDF, or pictures
    of its pages) made into a whole part. The AI finds what it is and reads its
    pins, packages, ratings and typical values; the app makes the symbol, the
    SPICE model, a footprint and a 3D body for each package, shown on a card for
    review, then saved to My library and placed. Transistors, FETs, diodes and
    zeners are fitted to the datasheet's curves (Gummel–Poon, VDMOS, JFET,
    diode); op-amps, comparators, regulators, references, optocouplers, thyristors, triacs, relays and
    passives get a macromodel written by the app and measured against the
    datasheet; other ICs a behavioural subcircuit written by the AI and tried
    first; tubes a Koren model in the tube library. Footprints are the app's
    own, KiCad's, or drawn from the datasheet's land pattern;
  - *Explain my circuit*, stage by stage;
  - *Fix the checks*: value changes checked against the parts, applied with
    one click, re-simulated and compared;
  - *Find a fault*: type the DC voltages measured on the built amplifier;
    the CAD simulates every common fault (resistors open or drifted,
    capacitors shorted or leaky, tubes weak or dead, transistors and diodes
    failed) and ranks them against the readings, names the point to measure
    next, and the AI writes the diagnosis (the ranking needs no key);
  - *Design review*: every margin to a rating, each part's stress, the
    supply ripple, the power-on surge and the Checks in one sheet (no key
    needed), and the AI's review of it: findings critical first, each with
    its part and number, and value changes to apply;
  - *Schematic from a picture*: a photo or scan (magazine page, hand
    drawing, PDF) read by the AI, drawn live while it reads and simulated, with the values it
    was unsure of listed beside the picture to check;
  - *Why?* on the result tabs (Checks, Tolerance, Power, Noise, Sweep,
    Transient, Listen): the result and the circuit go to the AI, which says
    what causes it and what would change it;
  - *Build and power-up guide*: the voltage to expect at every test point
    with a band to accept, the heater load, the stored charge and a safe
    first switch-on, as a sheet to print; with a key, build notes for the
    circuit (build order, grounds, heater wiring, what to watch for);
  - *Edit by command*: say the change ("replace the 12AX7s with 12AT7s and
    re-bias", "add a grid stopper on V2"); the AI's edits are made in place,
    keeping the drawing, as one step to undo, new parts go next to the parts
    they join (wired straight where a clear wire can run), and the changed
    parts are selected; the answer names new problems in the Checks and gives
    the output before and after; an edit that adds problems or silences the
    output, or whose nets on the sheet differ from those asked for, goes back
    to the AI to be corrected, up to twice; a request about what the circuit
    does ("reduce the harmonics") is measured with the instruments before and
    after, and corrected when the readings miss it;
  - *Substitutes for the selected part*: the library's tubes or transistors
    that could take its place, each simulated in the circuit (bias, stress
    against the rating, output, THD) and ready to use; with a key, what to
    re-bias and how they are said to sound;
  - *Voicing*: say how it should sound ("warmer, less fizz"); the AI
    proposes value changes to the tone-shaping parts, and *Hear before and
    after* plays the Listen clip through the circuit as it was and with the
    changes, switchable as it plays;
  - *Design knowledge*: the AI features carry the app's own design rules
    in their prompts (ratings margins; tube, transistor, op-amp, power-supply,
    555/logic and mixed-signal circuits; feedback and stability; grounding and
    PCB layout), the sections that fit the circuit on the sheet. Settings… →
    AI turns it off for shorter prompts. The same files are a Claude Code
    skill, `.claude/skills/circuit-design` (`node scripts/build-ai-skill.mjs`
    compiles them into `ai-skill.js`; `node scripts/design-check.mjs
    design.json` draws a design netlist in the CAD, simulates it and prints
    the Checks).
- **Auto-tune** (the Tune tab, no key needed): set goals such as "10 W at
  ≤ 1 % THD" and the values that may change; an optimizer tries values, the
  simulator judges each, and the best are rounded to E24/E12. *AI start*
  lets the model pick the values and ranges; *goals in words* ("12 W under
  2 % THD") lets it set the goals too. With no goals yet, one button
  adds the usual pair: the speaker's power a quarter above what it gives now,
  at ≤ 1 % THD.
- **Layout.**
  - Drag the edge of the palette, the inspector or the BOM to resize it, and
    double-click the edge to reset it. The same goes for the side panels of
    the instrument windows.
  - <kbd>F1</kbd> or the **?** button opens the help with every shortcut and a link to the manual.
  - <kbd>Ctrl</kbd>+<kbd>F</kbd> **finds on the schematic**: designator, value, model, net
    name or note text on every sheet; each match framed, Enter steps through them.
  - <kbd>Ctrl</kbd>+<kbd>K</kbd> opens **command search**: type a few words to find any
    menu item, toolbar button or gallery example, with its menu and shortcut;
    Enter runs it. The last line passes the words to the parts search.
  - Shortcuts go by the key's position, so they work with a Russian or any
    other keyboard layout.
- **Reusable blocks** (Edit ▾ → Blocks…): select a stage or a whole
  channel and make it a block, then place it as many times as needed (the
  two channels of a stereo amplifier). A value changed on any copy changes
  on every copy; after changing the drawing of one copy, *Update block from
  selection* redraws the others. Sheet-connector names stay each copy's
  own (a new copy's are renamed IN_2…), designators are numbered per copy,
  a copy drawn differently is flagged with *Update block from this copy*,
  and blocks can be kept in a library in the browser for other circuits
  (*Export library…* / *Import library…* move it between browsers).
- **Hierarchical sheets** (Edit ▾ → Make sheet from selection…): a stage
  moves to a sheet of its own and a box with a pin for every wire that
  crossed its edge takes its place, every net kept (ground stays ground
  symbols). Double-click the box to step in, Alt+Backspace to go back up.
  Place more instances (a second channel): each has a sheet and designators
  of its own, ports join only their own instance's pins, and a change on
  any instance's sheet goes to all. Sheets can hold sheets; the palette has
  an empty *Hierarchical sheet* and *Sheet port*. Simulation, BOM, checks,
  the board and KiCad export (a schematic per sheet) see the flat circuit.
  On the board, *Route ▾ → Copy layout to other copies* places and routes
  the other instances like the first.
- **Files.**
  - File → Open / Save / Save as (JSON). In Chrome and Edge, Save writes back
    to the opened file after asking; in Safari and other browsers it
    downloads the file.
  - File → Close project closes the circuit and its board together (the
    board tab goes back to the schematic, a board window and its 3D view
    close) and shows the start screen; unsaved changes are asked about
    first. A board's 3D view left open follows the next circuit opened.
  - The circuit is also autosaved in the browser, and File → Autosaves…
    keeps a copy every 5 minutes of editing and when the tab closes (the
    newest 60, in this browser only); Open puts one back on the sheet.
  - A damaged or hand-edited file is refused with the reason, or opened
    without what cannot be read; the circuit on the sheet is never lost, and
    text from a file never runs as HTML. A value that is no number and a
    negative resistance are named (status line, Checks), and so is
    everything left out of a damaged board (also in its rule check). A share
    link cut short and an empty KiCad project are said, too.
  - File → Recent files lists the last 8 circuits opened or saved (and the
    examples opened), newest first; a click opens one again. Chrome and Edge
    read the file itself again; when it is gone, not allowed, or the browser
    cannot open files by itself, the copy kept in the browser at the last open
    or save opens instead (the status line says so). *Clear recent files*
    empties the list.
  - File → Revisions… keeps a project's history as numbered revisions (r1,
    r2…) with a message, what changed, pictures of the sheet and the board,
    milestones, Compare on the sheet and Restore. *Kept in* chooses where: on
    aerocat.tech (the site's owner only, `server/share/`), or in a **vault**:
    a folder on your computer that you choose (`cad-vault.js`; Chrome and
    Edge read and write it, Safari and Firefox open it read only), or a
    vault kept in the browser's own storage (every current browser, Safari
    and Firefox included). A vault holds plain files: a folder for each project with
    `project.json`, and each revision as `r<n>.json` (File → Open reads it)
    with its pictures and release files. File → Vaults… (`cad-vaults-ui.js`)
    manages them all in one list, as MöbiusCAD does: On the server, In a
    folder on this computer (New vault in a folder…, Open vault folder…),
    In this browser (New browser vault, Import backup…), with Use, Back up
    (a ZIP of the vault's files) and Forget or Delete on each. Make as many
    vaults as you like, one for each project for example, and switch between
    them in *Kept in*; nothing leaves the computer. The project manager
    (`projects.html`) lists any store and copies a project with all its
    revisions to any other vault or the site (Copy to…); it is in English
    and Russian, works from the keyboard and on a phone, keeps what you typed
    when the connection or the login goes, and Delete has an Undo.
  - File → Share link… packs the whole design (circuit, imported tubes,
    board) into a link; whoever opens it gets the same circuit. On
    aerocat.tech the link is short (`/s/<id>`, kept by the link store in
    `server/share/`); elsewhere the design rides after `#` in the address.
  - Icons: the tools, Fit and Inspector, and every item of the File, View,
    Edit, AI and Windows menus (in Board Design the Route, Board, Export and
    View menus too) carry a line icon from the app's own set (`icons.js`,
    drawn in the text colour, nothing loaded from elsewhere). The names stay
    next to them; a narrower window shows the toolbar buttons by their icon
    alone, the tooltip naming each, so the toolbar keeps one row.
  - The open file's name shows in the toolbar and the browser tab's title; a
    yellow • marks unsaved changes (the board's too). A circuit not saved to
    a file yet (a new one, or an example) shows its title block's title (or
    its identification number) in grey italics, such as "NE555 metronome:
    astable into a speaker"; "Untitled" only when the title block is empty.

## Parts

| Group | Parts |
|---|---|
| Passive | resistor (with power rating, written after the value from 0.5 W up), potentiometer (lin/log), capacitor, electrolytic, choke with DCR, **filter chokes** Hammond 193A–193V and 159M–159ZJ (29, from the drawings: inductance at the rated current, DCR, current and insulation ratings, a gapped core that saturates past its rating), speaker: an ideal resistor, or a **loudspeaker** from its Thiele–Small parameters (Re, Le, fs, Qms, Qes; typical guitar and hi-fi drivers to start from) with its impedance and phase curve in the inspector; **protection**: fuse (5 × 20, 6.3 × 32, TR5, on board clips or in a panel holder; Checks from 75 % of its rating), thermal fuse (102–145 °C, on the transformer), inrush limiter NTC (Ametherm SL series, Amphenol Thermometrics CL-11…CL-90, simulated at its self-heated resistance), varistor (TDK SIOV), **mains common-mode chokes** (Schaffner RN, 13 models); (3.383.0) **resettable fuses** Bourns MF-R010 … MF-R500 (their own temperature: hold, trip in about half the sheet's maximum time, tripped dissipation, reset), **gas discharge tubes** Bourns 2027 (90–600 V sparkover, 10 V arc), **ESD protection** USBLC6-2SC6 (ST's PSpice values) and PESD5V0S1BA (`tests/protparts.test.mjs`); **catalogue capacitors**: JJ TC / TE snap-in and clamp electrolytics and TC 529 / 549 multi-section **can capacitors** with ESR and a ripple-current check, KEMET R46 **X2**, Vishay VY2 **Y2**, Jensen **paper-in-oil**; **power resistors** (Yageo SQP cement, Vishay Dale RH aluminium-housed) with their ratings and patterns; a **Bourns 3296W** multi-turn trimmer; a 24-step **stepped attenuator** (Allo's ladder table); capacitors take a voltage rating that Checks watches; **headphone loads** 32, 250, 300 and 600 Ω with their resonance peaks; **guitar speakers** Jensen C12N / P12N and Celestion G12M Greenback (8 and 16 Ω); a **spring reverb tank** by its Accutronics / Belton number (4AB3C1B, 8EB2C1B …: both coils from the makers' tables, the springs' band and recovery level, no echoes); **potentiometer** tapers lin / log / reverse log, sections R1.1 + R1.2 as one dual-gang (stereo) pot, an optional on–off switch (switched pot) |
| Switches & relays | changeover switch, on–off toggle, standby switch (Checks: one on more than 250 V DC), push buttons (normally open / closed), rotary selector (2–12 ways), all ganged by section names; **3PDT footswitch** (pedal true bypass), **mains switch** (DPST lit rocker with its neon, or a toggle); **relays** Omron G5LE-1 (SPDT), G5V-2, G6K-2 and Panasonic TQ2 (DPDT; the makers' coil tables and PCB patterns) with 5 / 12 / 24 V coils, and the **Amperite thermal delay relay** 115NO30 / 115NO60 (B+ delay: the heater's power closes it after its delay) (coil resistance and inductance, must-operate and release, the armature letting go after the datasheet's release time, timing checked against ngspice; a coil on AC or pulses switches within the cycle (holds and buzzes on mains AC, chatters at a few hertz) and moves its contacts under Animate; Checks ask for a diode across a transistor-switched coil); **vactrols** VTL5C3 and VTL5C1 (the cell following the LED's current, with the datasheet's turn-on and turn-off times); (3.382.0) **solid-state relays** Omron G3MB-202P and SSR-25DA (zero-crossing, with the snubber's leakage) |
| Transformers | generic single-ended and push-pull/UL output transformers with a **Model** list of Hammond (including the 1750A–1750Z guitar-amp replacements) and Edcor parts (the part remembers its model and shows it, marked *(edited)* when you type your own values over it), a saturating core and a **Core material** whose hysteresis loop gives the bass distortion and core loss of a real transformer (silicon steel, nickel or amorphous), and a generic power transformer; **interstage and input transformers** (turns ratio, optional centre-tapped secondary, primary and leakage inductance, winding capacitance, DCRs, the DC the core is gapped for; typical interstage, microphone, moving-coil and line presets, and the Lundahl LL1538 and LL1660 and the moving-coil step-ups LL1931, LL1933, LL1941, LL1943, LL1961, LL9206, LL9226 and LL1678 in each of their connections, from their datasheets), checked against ngspice's coupled inductors; 31 **heater transformers** Hammond 166 (115 V) and 266 (117/234 V, secondaries in series or parallel), 2.5–12.6 V CT, with no-load volts and resistances from the drawings where given and fitted by size elsewhere; the seven **Hammond 125SE** output transformers 25 **Hammond 300-series** and 33 **Hammond 290 / 291** guitar-amp power transformers, 20 **Antek** toroidal power transformers from their test sheets, (one, two or tapped 100–240 V primaries, centre-tapped or single HV, bias tap or separate bias winding), modelled from the maker's drawings (winding resistances, inductance, excitation, no-load voltages, ratings); 300 **Soviet unified mains transformers** ТН1–ТН61 (heater), ТАН1–ТАН138 (anode-heater) and ТПП (low voltage) from the catalogue tables, every winding with its own terminal numbers, primary wired for 220 V, regulation estimated by size |
| Tubes | every tube's anode temperature from its dissipation, glowing red when over-driven (red-plating); **171 tubes**: the Soviet receiving tubes from Katsnelson & Larionov, «Отечественные приёмно-усилительные лампы и их зарубежные аналоги» (1981), including triodes and double triodes (6С2С, 6С33С, 6Н1П…6Н33Б), voltage and output pentodes (6Ж1П, 6Ж32П, 6П1П, 6П3С, 6П14П, 6П27С…), triode-pentodes as two sections (6Ф1П, 6Ф3П, 6Ф4П, 6Ф5П) and kenotrons (5Ц3С, 5Ц4С, 6Ц4П…), with the handbook's ratings and pinouts; plus Western tubes from their makers' datasheets (12AX7, 12BZ7, 5751, 5687, 7044, ECC99, E182CC, 12DW7, 6922, 12AV7, 12BH7A, 6CG7, 6SJ7, 6AU6, EF184, EL84, 6AQ5A, ECL82, ECL86, EL86, 6973, 7591, 7868, EL34, KT66, KT77, KT88, KT90, KT100, KT120, KT150, KT170, EL156, the sweep tubes 6HJ5, 6KD6 and 6LF6, 6AS7G, the directly heated 26, 71A, 101D, 45, PX4, PX25, AD1, 6A3, 6B4G, 10Y, 801A, 300B, 211 (VT-4C), 845, 4П1Л, the transmitting 811A, 813, ГУ-29 and ГУ-81М, the twin detector diode 6AL5 (two sections), the nuvistors 6CW4 and 7586, and the rectifiers GZ34, GZ37, 5U4G, 5R4GY, 5V4G, 5Y3GT, 5Z3, 5Z4, EZ80, EZ81, 6X4 and the damper diodes 6AX4-GT, 6Д22С and 6Д14П…). The TV line-output tetrodes 6П42С and 6П44С (fitted to their handbook curves and test points), and **Korg's Nutube 6P1**: a flat VFD-structure twin triode run with its grid positive (a contact-potential offset in its model), soldered on its own 17-place in-line footprint, with its 0.7 V filament wired from its middle pin. Pentodes can be used triode-connected. **Import SPICE model…** adds any tube model of your own (see below).; **mercury-vapour rectifiers** 83 (full-wave) and 866A (half-wave): a constant 15 V arc drop, glowing blue under Animate; heaters glow and warm up from switch-on under Animate |
| Semiconductors | **diodes**: standard rectifiers 1N4001/1N4004/1N4007, 1N5404/1N5408, fast and ultrafast UF4007, UF5408, MUR160, MUR460, HER108, FR107, Schottky BAT85, 1N5817, 1N5819, 1N5822, SB1100, SiC Schottky C3D02060A, C3D04060A, C4D02120A, the 1N4148, with reverse recovery; more since 3.331.0: 1N914, LL4148, BAS16, MMBD4148, BAV21, BAT41, BAT46, BAT54, 1N5711, SS14, SS34, MBR1045, UF4004, FR207, FR307, 6A10, 10A10 (R-6), MUR860, MUR1560, RHRP860, STTH8R06, C3D10060A, IDH08G65C6, Soviet КД522Б, КД521А, Д226Б, КД105Б, КД209А, КД226Г, КД202Р, КД213А and germanium Д9Б, Д9Е, Д2В, Д7Ж; **bridge rectifiers** DF04M, DF10M, W04G, W10G, B250C2300-1500A, GBU4J, GBU8K, KBU8K, KBPC2510, KBPC3510; zener diodes, the 1 W 1N4728A … 1N4764A series, 0.5 W BZX55C and 1N5221B … 1N5252B, 1.3 W BZX85C and 5 W 1N5349B … 1N5388B (2.4–200 V); SMBJ TVS (3.331.0); LEDs (red, yellow, green, blue) for cathode bias; **NPN** 2N2222A, 2N3904, BC107, BC547B, BD139, MPSA42, MJE340 and **PNP** 2N2907A, 2N3906, BC177, BC557B, BD140, MPSA92, MJE350; **drivers and power output** in complementary pairs: 2SD669A/2SB649A, 2SC4793/2SA1837, MJE15032/MJE15033, TIP41C/TIP42C, Darlingtons TIP142/TIP147 and TIP122/TIP127, 2SC5200/2SA1943, MJL3281A/MJL1302A, MJL21194/MJL21193, and in TO-3 (on wires, for a chassis heatsink) MJ15003/MJ15004, MJ15024/MJ15025, 2N3055/MJ2955; more from 3.332.0: small signal BC337-25/BC327-25, BC639/BC640, 2N4401/2N4403, PN2222A, MPSA18, KSC1845/KSA992, 2SC1815, 2SC2705/2SA1145, ZTX450/ZTX550, ZTX458/ZTX558, 2SC2911/2SA1209; drivers 2SC3298B/2SA1306B, MJE15034/MJE15035, TIP31C/TIP32C; power BD711/BD712, BD911/BD912, TIP3055/TIP2955, NJW0281/NJW0302, 2SC3281/2SA1302, 2SC5242/2SA1962, MJ21193/MJ21194, MJ21195/MJ21196; **Soviet** КТ315/361, КТ3102/3107, КТ502/503, КТ342, КТ3117, КТ940/9115, КТ969, КТ604/605/611, КТ815/814, КТ817/816, КТ961/639, КТ972/973, КТ819/818 (and ГМ), КТ805, КТ808, КТ803, КТ812, КТ838, КТ827/825 and germanium МП20, МП21, П27, П401, ГТ403, ГТ703, ГТ806, ГТ905, П201, П210, П214, П215, П217 (the Type list grouped: small signal, drivers, power, germanium); **germanium** (VBE about 0.2 V, low fT): USSR MP39B, MP40A, MP41A, MP42B, MP25B, MP26B, MP38A (NPN), GT402G/GT404G, P213B (МП39Б … П213Б) and Western AC127/AC128, AC187/AC188, OC71, NKT275, 2N404, AD149, AD161/AD162, with their collector leakage (ICBO, doubling every 10 °C), all listed in the parts panel under Semiconductors › *Germanium transistors*; every bipolar transistor has a **Temperature** (VBE −2 mV/°C, hFE and leakage rising) and **Cooling**: self-heating in free air or on one of four shared heatsinks, the junction at the temperature its own dissipation gives (class-AB bias drift, thermal runaway, a VBE multiplier tracking its outputs on the heatsink); a SPICE part's transistors follow its Temperature by their own XTI, EG, XTB and TNOM, and a lone transistor model can heat itself too; **N-MOSFETs** 2N7000, BS170, IRF510, IRF540, IRF820, IRF840, IRFP240, IRFP250, IRFP460, the laterals 2SK1058 and ECX10N20, and the depletion DN2540 and LND150 for current sources; **P-MOSFETs** BS250, IRF9540, IRF9610, IRF9640, IRFP9240 and the laterals 2SJ162 and ECX10P20; more since 3.334.0: IRF530 / IRF9530, IRF610, IRF740, IRF830, IRFBC40, IRFBE30, IRFZ44, logic-level IRLZ44, AO3400 and BSS138 (SOT-23), IRFP140 / IRFP9140, 1000 V STP5NK100Z, 800 V STF3N80K5 (Crss 0.6 pF), SiC C2M0280120D (1200 V), 2SK3878 (900 V), Soviet КП501А, КП505А, КП707В1, КП809А1; JFETs 2N5458, J111, J112, BF245A/B/C, BF256B, 2N3819 and Soviet КП303В, КП303Е, КП302А, КП302Б, КП307Б, КП307Д, КП307Е, P-channel КП103Ж, КП103Л, КП103М. The power models are fitted to the datasheets (hFE and its fall at high current, VBE, capacitances; for MOSFETs the typical transfer curve); the drivers and power parts (and BD139/BD140) also have base and emitter resistance fitted to the datasheet's typical VBE curve, so their VBE rises with the current as on the bench; **JFETs** (SPICE JFET, checked against ngspice): N-channel J201, J113, J310, 2N5457, MPF102, 2SK170, LSK170B, 2SK30A, P-channel J175, 2N5460, 2SJ74; **3.278.0**: 2N5551/2N5401, KSC3503/KSA1381, BC550C/BC560C, 2SC2240/2SA970, THAT340 and DMMT5401 sections, 2SK3767, IRFBG30, IXTP01N100D, IXCP10M45S current regulator, HFA08TB60, BYV26E, P6KE/1.5KE TVS, current-regulator diodes J505/E-102, PC817 optocoupler, H11F1 photo-FET; **3.341.0**: JFETs 2SK117 (Y/GR/BL), 2SK209, 2SK369 (GR/BL/V), 2SK246, 2SJ103, LSK389 (A–D, one half of the dual), BF862; MOSFETs 2SK2013, 2SK1530/2SJ201, laterals 2SK2221/2SJ352 and BUZ900/BUZ905, FQP30N06/FQP27P06, FQA28N15/FQA36P15, IXTP16N25L2, depletion IXTP3N50D2/IXTP08N50D2; BJTs BF469/BF470, BF871/BF872, 2SC2547/2SA1084 and Soviet ГТ308Б/В, ГТ322А/Б, П13Б, П14Б, П15А, П16Б, МП101Б, МП111Б, МП113А, МП114–МП116; diodes HFA15TB60, HFA25TB60, BYW29-200, BY228, BY255, SB560, MBR20100CT, BAV99, BAX16, germanium 1N34A, 1N60, OA90, OA91, AA119; BZX79-C zeners and 5KP 5 kW TVS; **3.382.0** thyristors (Semiconductors › Thyristors & triacs): SCRs BT151-500R and MCR100-6, triacs BT136-600, BT137-600, BTA16-600B and Z0103MA (gate current per quadrant, latching and holding current fitted to the datasheets), the DB3 DIAC and optotriacs MOC3021M (random phase), MOC3041M and MOC3063M (zero-crossing) (`tests/thyristors.test.mjs`) |
| Sources | DC supplies: DC supply (positive for B+, negative for grid bias, with an internal resistance), power rail (the one-pin VCC arrow: an ideal supply to ground, joined by name), current source (constant current with an output resistance). Logic source (a clock or a bit pattern at set levels behind an output resistance: a microcontroller's pin). AC sources: signal generator (sine, square, triangle; Vpk, Vrms or dBV; and for the Transient tab pulse, piecewise linear, exponential and FM, with SPICE's PULSE, PWL, EXP and SFFM parameters), AC mains (feeds a power transformer). Instruments and records: **guitar pickup** (EMF behind the coil's R and L, its capacitance and the cable; single-coil, P-90 and humbucker presets) and **phono cartridge** (moving magnet or moving coil, playing a tone cut with the RIAA curve, or flat). Controlled sources: voltage-controlled voltage (SPICE E) and current (SPICE G) sources, for behavioural models (a G with ra in parallel is a tube's small-signal model); **batteries**: 9 V PP3, AA cells and packs, Li-ion 18650 and packs, 12 V lead-acid, with the charge left and the internal resistance |
| Gas-discharge tubes | **voltage regulators** 0A2, 0B2 (miniature), 0A3, 0C3, 0D3 (octal): dark until the striking voltage, then the maintaining voltage plus the regulation over the current range, out below the extinction current (so 0.1 µF across one makes a relaxation oscillator); Checks for not striking and the current range; **neon lamps** NE-2, NE-2H, ИН-3, NE-51/NE-51H (bayonet, panel holder) (strike, maintain, either polarity; flashers); **magic eyes** 6E5, 6Е5С, 6U5 (triode fitted to RCA's data, the shadow from the ray-control voltage). Under Animate the neons glow orange, the regulators violet and the eyes open and close; **magic eyes** EM84 / 6Е3П (bars) and 6Е1П (noval fan) from their datasheets; **incandescent lamps** #47, #44, #1869, #327, 60 W 230 V (tungsten resistance by current; the bulb glows on the sheet with a halo and a hot filament, and under Animate follows its current through the filament's heat, so a lamp a slow 555 drives blinks); **magic eyes** EM87 (bars) and EM34 (two shadows of different sensitivity); **nixies**: Soviet ИН-1, ИН-2, ИН-4, ИН-8, ИН-8-2, ИН-12А/Б, ИН-14, ИН-16, ИН-17, ИН-18 and Western ZM1000, ZM1040, ZM1080, Z560M, Z566M, Z568M, Z570M, Z573M, Z574M, Z590M, GN-4, B5991 (the lit digit and decimal points glow; top-view tubes drawn round); **VFDs** ИВ-11 (one digit) and ИВ-18 (eight digits, multiplexed): the lit segments glow green, a scanned display scans under Animate |
| Ground & connectors | Ground, net label, sheet connector; **jacks** (6.35 mm mono switched, mono, stereo, 3.5 mm stereo, RCA), **XLR** female / male (Neutrik NC3FD-LX / NC3MD-LX), **speakON NL4**, binding posts, 4 mm banana sockets, the pedal **2.1 mm DC socket** (switched), **IEC C14 inlet**, **terminal blocks** (2–8 ways, 5.08 / 7.5 mm), **pin headers** (2.54 mm), **Faston tabs** (6.3 / 4.8 mm), **XT power connectors** (Amass XT30 / XT60 / XT90, male and female, right-angle or vertical PCB, solder cups, on a lead, XT90-S anti-spark; Amass order codes in the BOM; detailed 3D / STEP bodies with shroud, pins and sockets), **Molex connectors** (KK 254, Mini-Fit Jr., Micro-Fit 3.0, KK 396, PicoBlade, SL, Mega-Fit, Ultra-Fit, Milli-Grid, C-Grid III: one part per family, every pin count Molex makes, vertical or right-angle; Molex part numbers and ratings in the BOM, Mini-Fit Jr. derated by pin count; footprints and 3D checked against Molex's drawings), with the makers' footprints |
| Integrated circuits | **op-amps**: TL071, TL072 (dual), TL074 (quad) with JFET inputs, LM741, LM301A (compensated by your own capacitor between pins 1 and 8), LM324 (quad, single supply, inputs and output down to V−) and the audio types NE5532 (dual, low noise), OPA134 / OPA2134 (FET input), LM4562 (55 MHz), NE5534, LM833, OPA1612, OPA1656 (CMOS, rail-to-rail output), RC4558 and (3.337.0) OPA627, OPA1642, OPA2156, LME49720, OPA604 / OPA2604; each with its datasheet's open-loop gain, gain-bandwidth, slew rate, output swing, short-circuit current, input bias and supply current. The amplifiers of a dual or quad (U1.1 … U1.4) share one DIP-8 or DIP-14 on the board; **NE555 timer** (DIP-8 on the board): the 5k–5k–5k divider, both comparators, the latch, reset, the output (VCC − 1.4 V high, 8 Ω low, about 120–250 mA at most) and discharge stages and the chip's supply current, from TI's data. Its latch switches at the instant a comparator crosses, not on the time grid, so the timing does not depend on the step; the inspector reads the output's frequency and duty cycle; **logic ICs**: 74HC00/02/04/08/14/32/86 gates, 74HC74 flip-flops, 74HC393 and 74HC4040 counters, the **74HC595** shift register (latched three-state outputs, Q7S to chain, filled by `shiftOut()`), CD4001/4011/4069/4070/4093/40106 gates, CD4013, CD4017 and CD4040, and (3.352.0) the shift registers 74HC164, 74HC165, 74HC166, 74HC299 (3-state I/O, DIP-20 / SO-20 wide), CD4015, CD4021 and CD4094 (latched, 3-state), and (3.356.0) the buffers 74HC125/244/541, the 74HC245 bus transceiver and the TPIC6B595/6C595 power shift registers (open-drain DMOS outputs with a clamp), and (3.358.0) the TLC5916 constant-current LED driver (IOUT = 18.75 V / Rext, 3–120 mA, with its knee); analogue pins (thresholds as shares of the supply, Schmitt hysteresis on the 14/40106/4093, input capacitance, clamp diodes, outputs rail to rail behind 50 or 300 Ω) around the logic simulator, the datasheets' delays; one symbol per gate (U1.1 … U1.4 share a DIP-14/16); the SPICE export writes them as XSPICE subcircuits for ngspice, each matching it edge for edge; **voltage regulators**: LM317, LM317L, LM338, LM337 (adjustable) and 7805, 7809, 7812, 7815, 7824, 78L05, 78L12, 7905, 7912, 7915 (fixed), with the reference, error amplifier, current limit, dropout, line regulation (ripple rejection) and an LM317's minimum load; **TL431** shunt reference and **LM4040** fixed references (2.048–10 V, two leads); **power amplifiers** LM386 (internal gain network, 20–200), TDA2050, LM1875, LM3886 (with its mute current), TDA7293 (mute and standby), TDA7294, TDA7265 (stereo, U1.1 / U1.2), TDA2003A (single supply, 10 W), the TPA6120A2 headphone amplifier and the TDA1308 headphone driver (in the op-amps), their output power at clipping as the datasheets; **regulators 3.278.0**: TL783 (125 V), LR8 (450 V), LM1084, LT1085, LT1083 (7.5 A), LT3080 and LT3045 (SET pin), REF5020…REF5010 precision references (3.341.0), AMS1117, LP5907, TPS7A4700, LM2990 (negative) and LT3042 (3.389.0), LM2576 / LM2596 / MP1584 buck regulator chips, averaged (3.390.0), LM334 current source; **charge-pump inverters** ICL7660 and LM2662 (averaged: −V+ behind the output resistance); **audio ICs**: LM13700 OTA, THAT 2180 VCA, THAT1240/1243/1246 line receivers, THAT1646 line driver, LM3915/LM3916 LED bar-graph drivers; **microphone preamplifiers** INA217, INA163, THAT1510, THAT1512 (gain set by one resistor, three-op-amp model); **class-D amplifiers 3.343.0** TPA3116D2, TPA3118D2, TPA3255, TPA3251 (one BTL channel a section, U1.1 / U1.2): averaged everywhere (gain, clipping, current limit, undervoltage shutdown, body diodes, supply current), switching for real in the Transient tab with every edge landed on; checked against the datasheets' maximum power and against ngspice (`tests/classd-ngspice.mjs`); **motor drivers 3.354.0** L293D, L298, L6203, TB6612FNG, DRV8833, DRV8871, BTS7960B, VNH2SP30-E, VNH5019A-E: each output high, low or open by the maker's truth table through its on-resistance, with sleep, under/overvoltage lockout, overcurrent trip and current limits, current regulation (sense pin, ILIM), current-sense outputs and the junction temperature from the losses; SSOP-24, HTSSOP-16 and HSOP-8 PowerPAD, TO-263-7 and MultiPowerSO-30 footprints; **Gate driver ICs 3.357.0** (part `gdrv`): TC4427, UCC27524, IR2104 (half bridge, built-in dead time) and IR2110 (high and low side, own logic supply), with the datasheets' thresholds, lockouts, delays and output resistances (`tests/gdrv.test.mjs`); **DRV8301 3.359.0**: three-phase gate driver with bootstrap trickle charge, programmable dead time, VDS overcurrent modes, two shunt amplifiers and an averaged 1.5 A buck, its SPI registers as inspector fields (`tests/drv8301.test.mjs`); **Darlington driver arrays 3.356.0** (part `darl`): ULN2003A, ULN2803A sinks with clamp diodes to COM and the UDN2981A source driver, each channel built from its transistors fitted to the datasheets, losses and junction temperature in the inspector (`tests/darl.test.mjs`); **DRV10983 sensorless BLDC driver 3.355.0** (part `bldcdrv`): sine drive, back-EMF observer with a phase-locked loop, open-loop start and hand-off, speed command (analogue, PWM, I²C), current limits, lock detects, standby, FG, its regulator and I²C registers, the EEPROM set for the chosen motor (`tests/bldcdrv.test.mjs`); **protection ICs 3.384.0** (part `protic`): TI TPS2595 eFuses (TPS259521/31/41 with 3.6/5.45/13.55 V output clamps and auto-retry, TPS259540 latch-off, TPS259571 no clamp; 34 mΩ switch, dVdt soft start, current limit 2000 / RILM + 0.04 A, ILM monitor, EN/UVLO, thermal shutdown from the die's own temperature, FLT; WSON-8) and the uPC1237 stereo speaker protector (power-on delay, DC offset, overload, AC-off, latch or auto reset, relay driver; SIP-8) (`tests/protics.test.mjs`); **digital audio ICs 3.386.0** (part `daudio`): PCM5102A and TDA1543 I²S DACs, the PCM1808 I²S ADC and the CS8416 S/PDIF receiver (hardware mode), and since 3.387.0 the ES9038Q2M and AK4493 differential DACs, the ADAU1701 SigmaDSP (2 ADCs, 4 DACs, I²S in/out; its program picked, not simulated), the PCM1794A current-output DAC (6.2 mA ± 3.9 mA per pin, format pins, mono), the WM8805 S/PDIF receiver (hardware mode, straps, UNLOCK), the PCM2704 USB DAC (bus-powered rails, headphone out, a tone as the computer's stream) and the Everlight PLR135 / PLT133 optical S/PDIF receiver and transmitter (light on the fibre as a setting), linked as the waveform their I²S carries when the clocks are shared, one chip is the master and the formats match (inspector and Checks say why a DAC is silent); works in Transient and AC; and the MUSES72320 ladder volume control (bus chip, 3-wire serial, external op-amps) and the PGA2320 (the PGA2311 for ±15 V) (`tests/daudio.test.mjs`, `tests/daudio10c.test.mjs`) |
| Microcontroller boards | **Arduino** UNO R3, Nano, Pro Mini 5 V and 3.3 V (ATmega328P), Mega 2560, Leonardo and Micro (ATmega32U4), UNO R4 Minima (RA4M1, 14-bit ADC, DAC); the bare chips **ATmega328P** (16 MHz crystal or 8 MHz internal) and **ATtiny85** (8 MHz or 1 MHz internal) in their DIP cases; **ESP32**-DevKitC, ESP32-S3-DevKitC-1, ESP32-C3-DevKitM-1 and the bare ESP32-WROOM-32E module (surface mount); the **ESP8266** boards NodeMCU and Wemos D1 mini; **Raspberry Pi Pico** (RP2040); the **Seeed XIAO** ESP32-C3 and RP2040; each with its own sketch (Arduino C/C++) that runs with the circuit in the Transient analysis: pins with their output resistance, pull-ups, thresholds and protection diodes, `analogRead()` of the circuit's voltages, PWM as real edges, the ESP32's LEDC and DAC, `Serial` to a monitor; sleep modes (`avr/sleep.h`, the watchdog, LowPower, the ESP32's light and deep sleep, `ESP.deepSleep()`) with the chip's current asleep and a battery-life estimate; USB or circuit power through the board's regulators; header-socket footprints and 3D bodies |
| Displays | Character LCDs with the HD44780 (**16×1, 8×2, 16×2, 20×2, 24×2, 40×2, 20×4**; 16-pin parallel or a **PCF8574 I²C backpack**; blue, yellow-green or no backlight), graphic LCDs **ST7920** and **KS0108** 128×64 (JHD12864E and GDM12864H pinouts), **Nokia 5110** (PCD8544, 84×48), OLEDs **SSD1306** 128×64 / 128×32 and **SH1106** 128×64, and (3.358.0) LED modules: **MAX7219** 8×8 matrix, 4-in-1 32×8 matrix (FC-16) and 8-digit 7-segment, **HT16K33** 8×8 matrix and 4-digit 7-segment I²C backpacks (Adafruit's, 0x70–0x77), and (3.381.0) **TM1637** 4-digit modules on CLK and DIO, with a colon or with points, and **WS2812B** addressable RGB pixels (single, stick of 8, rings of 12/16/24, 8×8 matrix, strip of 30). The symbol shows the screen the sketch draws; Animate plays a Transient run back |
| Sensors & actuators | **IR receiver** (VS1838B, TSOP38238, KY-022) with **remote control** handsets (21-key and 17-key NEC, Samsung TV, Sony TV, or a key of your own: pressed at a set time in a run, or clicked in Run live; decoded by the IRremote library); **Rotary encoder** with push switch (EC11, KY-040: quadrature contacts, a detent per cycle, optional contact bounce; turns by itself in a run as set, or by clicking its knob in Run live); **NTC temperature sensors** (10 kΩ B3950 and six more, R from the B equation at the temperature set, self-heating in the inspector); **servos** SG90, MG90S, MG996R, S3003 (the pulse width sets the angle, the horn turns at the servo's speed and shows it in the drawing, running current while it turns, checks for a sagging supply, PWM instead of servo pulses and end stops); **buzzers**: active 3/5/12 V, passive 16 Ω and 42 Ω, piezo disc (sounding and its frequency in the inspector). Board footprints: EC11, 3-pin servo header, 12 mm buzzer, NTC bead. **Chips on a bus**, driven by a sketch through their usual libraries and acting in the circuit: **DS18B20** (1-Wire thermometer: search, scratchpad, CRC, conversion time by resolution, alarm limits and the alarm search), **INA219** (I²C current monitor with its shunt), **ADS1115** (16-bit ADC, gain and differential inputs, its ALRT pin as conversion-ready or comparator), **MCP4725** (12-bit DAC with its stored power-up value and the general-call reset), **PGA2311** (SPI stereo volume, +31.5 to −95.5 dB), **PT2258** (I²C six-channel volume, 0 to −79 dB), **MCP4131** (SPI digital potentiometer, 129 steps) |
| Instruments | two-channel oscilloscope (its screen live on the schematic, full window on double-click), with the spectrum analyzer and the Bode plotter reading its channels; **panel meters**: moving-coil ammeter or voltmeter and a VU meter, the needle on the sheet with a meter's ballistics under Animate; **test gear**: reactive **load box / attenuator** or dummy load (power checked against its rating, counted by the power sweep), **variac** for slow bring-up, **bias probe** (1 Ω cathode adapter: cathode current, anode dissipation), dim-bulb lamps for 230 and 120 V |
| Document | IEC 61082 drawing frame with title block, text note |

### Your own tube models (SPICE import)

*Import SPICE model…* in a tube's inspector adds a tube from any SPICE model:
Norman Koren's, Ayumi's, Duncan's, Derk Reefman's or a maker's library.
Paste the `.SUBCKT … .ENDS` text or open the file.

- **It runs as written.** Behavioural sources (`B`, `E`/`G VALUE={…}`, linear
  `E`/`G`) and their expressions are evaluated directly, with `.PARAM`,
  `.FUNC`, `PARAMS:`, continuation lines, unit suffixes and the usual
  functions (`exp`, `ln`, `pwr`, `pwrs`, `uramp`, `limit`, `if`, `atan`, `tanh`
  …). Internal nodes are solved too, such as the grid-current resistor and
  diode of Koren's models. Capacitors are left out, since the simulator's
  tubes have none.
- **Pins:** read from the model's comment (`; P G K`, `A G2 G1 K` …). Without
  a comment, the assignment that behaves like a tube is chosen. You can always
  change it, and the curves show at once whether it is right.
- **What it's like:** each imported tube takes its socket, pinout and heater
  from a tube you choose, so the board footprint and the warnings work. Pa
  and Va maximums are set in the dialog.
- **Parts already placed:** a placed part keeps its own copy. When its
  library part has changed, the library dialog (*Update them*) and the
  part's inspector (*Update from the library*) bring it up to date; values,
  part numbers and wires stay, one Undo takes it back.
- **Where it's kept:** in the browser, and inside every circuit file that
  uses it, so the file opens on another computer. The curve tracer shows it
  with its model, and the SPICE netlist export writes the subcircuit as
  imported.
- **Checked:** Koren's published 12AX7 model gives the same currents as the
  built-in Koren equations with the same parameters.

### Any part from a maker's SPICE model (the SPICE part)

A part the library does not have (another op-amp, a regulator, a power
MOSFET, a transistor, a diode) runs on the model its maker publishes. Place
*SPICE part* (Integrated circuits), press *Model…* in its inspector and paste
the model or open the file.

- **One simulator.** The model is turned into the simulator's own elements,
  so the part runs with the valves in everything the program does: live
  simulation, steady state, tolerance runs, Tune, the instruments.
- **What it reads:** `.SUBCKT … .ENDS` (nested subcircuits, `PARAMS:`,
  `.PARAM`, `.FUNC`) or a lone `.MODEL`; R, C, L, coupled inductors (`K`), DC
  sources, diodes (series resistance, breakdown), bipolar transistors
  (Gummel-Poon with leakage terms and terminal resistances), MOSFETs (levels
  1, 2 and 3 each by its own equations with the bulk as a fourth pin, bulk
  junctions and Meyer's gate capacitances; LTspice's `VDMOS`), JFETs, controlled sources
  `E G F H` (linear, `VALUE={…}`, `TABLE`, `POLY`), behavioural `B` sources
  with `V()` and `I()`, switches `S` and `W`; PSpice, LTspice and ngspice
  spellings.
- **BSIM MOSFETs:** `LEVEL=8`/`49` (BSIM3v3) and `LEVEL=14`/`54` (BSIM4)
  models run Berkeley's own equations, ported line by line from ngspice
  (BSIM3 3.3.0, BSIM4 4.8.2): binning, temperature, the charge model,
  BSIM4's `RDSMOD=1`, `RBODYMOD=1` and `RGATEMOD=1` inner nodes. A lone BSIM
  model gets a four-pin MOSFET symbol (with the bulk). Checked against
  ngspice by `tests/bsim-ngspice.mjs`: device curves exact, AC to 10 GHz
  within 0.001 dB, a ring oscillator's period within 0.05 %.
- **Logic (XSPICE `A` devices):** ngspice's digital code models (`d_and` …
  `d_xnor`, `d_buffer`, `d_inverter`, open collector/emitter, `d_tristate`,
  pull-up/down, `d_dff`, `d_jkff`, `d_tff`, `d_srff`, latches, `d_fdiv`,
  `d_lut`) and `adc_bridge`/`dac_bridge` run in the event-driven logic
  simulator (`sim-digital.js`) beside the analogue solver: 0/1/X states with
  strengths, XSPICE's delays, threshold crossings cutting the time step.
  Checked against ngspice by `tests/digital-ngspice.mjs`.
- **Symbol and pins:** a lone transistor or diode model takes that device's
  symbol; five pins are offered as an op-amp in the usual order; anything
  else is a box with the model's pins. Each pin of the model is set to a pin
  of the symbol, to ground or to nothing.
- **Transfer functions:** `LAPLACE` sources (PSpice's and LTspice's
  spellings), any ratio of polynomials in s, run exactly; `FREQ` tables
  fitted by a ratio of polynomials (vector fitting).
- **Transmission lines:** lossless `T` lines (`Z0=` with `TD=`, or `F=` and
  `NL=`, or PSpice's `L`, `C` and `LEN`), delayed exactly in the waveform and
  as e^(−jωTD) in the frequency response.
- **What it refuses, with the reason:** `LAPLACE` other than a ratio of
  polynomials, a `FREQ` table's `DELAY`, `CHEBYSHEV` filters,
  lossy transmission lines, `d_osc`/`d_source`/`d_state`/`d_ram`, BSIM4's gate resistance
  modes 2 and 3 and non-quasi-static mode, expressions of
  time. Junction capacitances follow the voltage across them and step their
  charge; a transistor's transit times (TF, TR) shape the waveform and the
  frequency response; a VDMOS power MOSFET's gate-drain capacitance follows
  CGDMIN … CGDMAX with its drain voltage (the Miller plateau).
- **Where it's kept:** inside the circuit file. The SPICE export writes the
  part as one line with its model as it came; the board gives it a DIP-8 /
  SOIC-8, a transistor or diode case, or a DIP in the model's pin order.
- **Checked:** a bench of device models, sources, a switch, a table and a
  polynomial gives ngspice's operating point within 0.1 %
  and its frequency response to 10 MHz within 0.02 dB
  (`tests/spicenet.test.mjs`), and `npm run test:ngspice` runs 64 makers'
  op-amp models against ngspice (`tests/models.mjs`): the output voltage
  within 2 %, gain and phase from 10 Hz to 1 MHz within 0.1 dB and 1° up to
  20 kHz, 0.3 dB and 3° up to 1 MHz.

### Pin rules (ERC)

Every pin has a role (an input, an output, a supply pin, a source, a plain
terminal) and the Checks hold the wiring to it (`cad-erc.js`):

- an input with **no DC path**: a grid behind its coupling capacitor without
  a leak, a gate, a base or an op-amp input with nothing but capacitors on
  it (the path is followed through resistors, chokes, windings, switches);
- an IC's **supply pin fed by nothing**, or both supply pins on one net;
- **outputs wired together**, to ground or straight to a supply;
- a supply shorted by its own wiring.

A SPICE part takes the roles of its symbol. All 25 examples pass.

### Your own parts library

*My library* at the top of the parts panel holds your own parts: each is data,
not code, a drawing with pins, a footprint and, if you give it one, a SPICE
model. *Parts library…* in the panel opens it.

- **Add part… by part number** (the panel's *+ Add part…*, *Edit ▾ → Add part
  by number…*, Shift+A, or the start screen) works in three stages. **1 Search:**
  the part number, an alias or a tube's name (6Н23П, 6N23P, ECC88 all find the
  6N23P-EV), the kind of part (*Any kind* says what it found, or tell it: Vacuum
  tube, BJT, JFET / MOSFET, Diode / Zener, Op-amp / IC, Passive), and where to
  look: *AI + online* or *Online libraries only*; the pill at the top right says
  *AI ready: Claude* (or ChatGPT, Gemini, a local model) or *Set up AI ⚙*.
  **2 Pick:** the candidates, each with a badge for where it comes from
  (*Built in · checked*, *Maker's model*, *Community library*, *AI fitted ·
  verify*, *Edited by you*) and a datasheet link; the default package and,
  under *Also bundle*, any other packages, each with its own pin order.
  **3 Check and save:** the symbol and the default package's footprint; the
  SPICE model, highlighted, with *Edit* (read again and checked; file
  includes, control blocks and shell lines are taken out) and *Check operating
  point* (the model must read and find a DC operating point in a small test
  circuit for its kind before it can be saved); and *Pins and pads*, a table
  of each model pin, the symbol pin it is and its pad in every package
  chosen (a pin with no pad in red, one not connected in amber).
  *Save to My library* keeps one part with all its packages (each with the
  pad each pin lands on) and places it; a placed part changes package in its
  inspector (*Package*), keeping its drawing and wires, and the board offers
  the other packages too. *Place without saving* puts it on the sheet as a
  SPICE part. With your own AI key (*AI + online*) the AI is asked when the
  libraries have nothing, or a part's pins can't be told apart: it gives the
  part's aliases and equivalents (looked up in turn), the pinout of every
  package (compared with the app's: *✓ AI* or *⚠ AI differs*; a box's pads
  are put from it), the datasheet's ratings and address, and, when no model
  is published, a model written from the datasheet, marked *AI fitted ·
  verify*. A tube none of the libraries have becomes a custom tube from the
  AI's Koren numbers (*Add to the tube library*). The key stays in this
  browser and goes only to its provider; a refused key (401), a rate limit
  (429) or no answer in 2 minutes is said, with *Try again*. Claude, ChatGPT
  and Gemini search the web first (the maker's datasheet, then the maker's
  model) and *Pages it read* lists the pages; a model copied from a page is
  marked *AI from web · verify*. KiCad's official symbol library is searched
  too: a match is a *KiCad library* candidate (*symbol + footprints*) whose
  symbol and footprints (the one it names, then those its filters allow, one
  of each family) are downloaded from gitlab.com, with the SPICE model of the
  same name (or the AI's) put on its pins by name in a *Symbol pin ↔ SPICE
  node ↔ pad* table; a part without a model is saved unsimulated. A part
  the AI knows that needs no model (a connector, a switch, a fuse holder) is a
  candidate too, badge *AI pinout · verify*: KiCad's symbol and the footprint
  the AI names when KiCad has them, else a box with the AI's pins. The app's
  own parts sold by a number (relays, logic ICs, drivers, sensors…) come
  first; chip resistors and capacitors whose number holds the value (Yageo RC,
  Vishay CRCW, Panasonic ERJ, Samsung CL, Murata GRM, KEMET, TDK) become the
  app's own R or C at that value (and the AI's resistors, capacitors,
  inductors, LEDs, crystals and fuses too); all candidates are one list, best
  match first; an unreadable model (PSpice digital gates) is skipped for the
  next one. The index
  of names is `kicad-index.json` (`node scripts/kicad-index.mjs`). A spinner turns
  while it looks up; *Open the datasheet ↗* sits beside the pin order (the
  maker's PDF via your DigiKey key, else DigiKey's search); the intro and the
  junction data are folded under *How it works* and *Thermal data*. The SPICE model is looked up in the
  public [KiCad-Spice-Library](https://github.com/kicad-spice-library/KiCad-Spice-Library)
  (an index of about 49,000 names ships with the app, `spice-index.json`; the
  one model's file is downloaded when you add the part). The drawing follows
  from what the model is; a dual or quad op-amp becomes a library part with a
  unit per amplifier. Regulators, shunt references, comparators, optocouplers
  and zeners get their own drawings; which pin of such a model is which is
  read from its pin names or its note, or found by trying the model in a small
  test circuit every way round (*Pins and pads* shows it and lets you
  change it). A number the app has built in (2N3904, TL072, LM317T,
  NE555P) is offered as the built-in part first. No model for the number: the dialog says so, offers
  the names close to it (a slip of the keys: TL72 → TL072) and takes the maker's file from you instead.
  A model that uses a value LTspice sets on its symbol (the PC817's `Igain`) asks for it; a part drawn
  as a box gets a pad to choose for each pin of the model in every package, from the datasheet's pinout.

- **From KiCad's libraries:** *Add from KiCad files…* reads symbol libraries
  (`.kicad_sym`) and footprints (`.kicad_mod`), several at once or as a ZIP;
  *Add a folder…* takes a whole folder (a `.pretty` folder, or a library's
  folder with everything in it), and files, folders and ZIPs can be dropped
  on the dialog. A symbol
  library lists its symbols with a Find box; tick the ones to add. Derived
  symbols (`extends`) come with their parent's drawing, also from another file
  of the same import (KiCad 10's one-symbol-a-file `.kicad_symdir` folders);
  one whose parent is missing is left out with a note naming the file to add.
- **Drawn here:** *New part…* and *Edit drawing…* open the symbol editor:
  Line, Rectangle, Circle, Text and Pin tools, Select to move and delete,
  Undo, units of a package, a table of the pins, and *Make a box from a list
  of pins* (one line per pin, as on a DIP or with sides) for ICs. Pins snap
  to the sheet's grid; a pin number used twice is refused.
- **Footprint:** a part takes the footprint its symbol names or its KiCad
  filters allow as soon as that footprint is in the library; the list shows
  the ones with a pad for every pin first. A pin goes to the pad of its
  number.
- **Footprint drawn here:** *Draw…* and *Edit…* beside the Footprint list open
  the footprint editor, in millimetres: *Make a usual package* (DIP, a row,
  SOIC, QFP or two pads from the count, pitch, row distance, pad and hole),
  Pad, Hole, Line, Rectangle and Circle tools, a grid from 2.54 to 0.1 mm,
  typed coordinates, a table of the pads, Undo, zoom. A pin left without a
  pad is named; every part that uses the footprint follows an edit.
- **3D body of a footprint:** the editor's *3D body* section gives a drawn or
  KiCad footprint a body: a box, a lying cylinder (axial), a standing cylinder
  (radial can), the silkscreen outline raised, or a built-in package's body
  (TO-92, TO-220, DIP, SOIC, SOT-23, D²PAK, chips, cans…), moved, raised,
  turned and coloured, with a small 3D preview. It is saved with the footprint
  and used by the 3D view, STEP, the enclosure height check and the thermal
  map. A KiCad footprint with none gets one from its name: the app's own
  package where it draws one (pin headers, terminal blocks, cans, LEDs,
  crystals, relays, TO/SOT/DPAK, chips…, turned to fit the pads), a connector
  body for JST/Molex/TE/IDC headers, USB/RJ45/D-sub shells, jacks and terminal
  blocks (pins, open tops, mouths, screws), a black body with gull-wing leads
  for QFP/SOIC/TSSOP/SOT-23-5 (none for QFN/DFN/BGA), else a box over its F.Fab
  outline. Connector and Leads settings are in the *3D body* section.
  Pin 1 of a connector is red in 3D, with a red dot on the body beside it, pin 2
  is blue, and a latch (Molex Mini-/Micro-/Mega-/Ultra-Fit, JST XH/VH…) is
  shown in orange.
  The app's own connectors also have a pin 1 arrow on the silkscreen.
- **Copy to My library:** any built-in transistor, MOSFET, JFET or diode
  becomes a library part (button in its properties or on the parts panel's
  preview): the built-in drawing, a `.MODEL` of the same numbers with its
  temperature terms, ratings, footprint and 3D body. Every copy is tested to
  simulate as the built-in part (DC 0.01 %, AC 0.01 dB). *Use the copy here*
  swaps the selected part for it.
- **SPICE model:** *Model…* sets a maker's `.SUBCKT` or `.MODEL` on the
  part's own pins; the part is then simulated as written (see the SPICE part
  above). Without a model it is left out of the simulation; *Find NE5532's
  model online…* looks its name up as Add part… does and opens Model… with
  the pins given by role (+, −, V+, V−, output; C, B, E) to check.
- **Units:** a dual op-amp's amplifiers and supply pins are placed together
  (all units on the pointer, stacked; the inspector's *Unit of the package*
  changes one) and share one footprint under one designator (U1.1, U1.2,
  U1.3). They are simulated: a model of one
  amplifier set on unit A goes on every unit drawn like it, with the supply
  pins of the package shared; a model of the whole package is used once.
- **Where it's kept:** in this browser (IndexedDB), and as a file
  (`my-parts.tubelib`) with *Save as a file* / *Open a library file…*. A part
  on the sheet carries its drawing, footprint and model in the circuit file,
  so the circuit opens anywhere.
- **Code:** `part-lib.js` (data, no DOM), `cad-symedit.js` (the symbol
  editor), `cad-fpedit.js` (the footprint editor), `cad-library.js` (the dialog and
  the store), `LIB.part` in `cad-components.js`, `KicadImport.readSymbols` /
  `readFootprint`; tests in `tests/partlib.test.mjs` and
  `tests/e2e/08c-parts-library.mjs`.

### Examples

**File ▾ → Gallery…** opens circuits drawn from published sources and compared
with them (see [Accuracy](#accuracy)), and five transistor power amplifiers of
the app's own (7 to 12 transistors each) on SMD boards, five tube circuits of the
app's own besides the amplifiers (a RIAA phono preamp, a guitar preamp with the
Fender tone stack, an SRPP line stage, a headphone amplifier and a regulated B+
supply), and five amplifier-control
projects on an Arduino Nano, each with its sketch (run it in *Analyze ▾ → Code*). *Blink on an Arduino UNO* is the
sketch to start with: a UNO alone, its own LED blinking, for a first *Run* and a first *Upload…* to a real board. The **start screen** (shown when the CAD
opens on an empty sheet, and from *File ▾ → Gallery…*) has *New circuit*,
*Open file* and every example as a picture of its first sheet, by kind; untick
*Show this when the CAD opens* to start straight on the sheet. It also lists
the newest eight *Recent files* (one click opens one again), and a *Find an
example* box and a button per kind filter the examples. The pictures are
drawn by `node scripts/example-thumbs.mjs` (run it after changing an example):
each shows the circuit itself, cropped from the sheet's border and title block,
so its parts and values can be read on the card. An example (or any file) opens
zoomed to its circuit rather than to the whole sheet; *F* still fits the sheet.

The example schematics are drawn to be read: signal from left to right,
supplies at the top and the bottom, one ground bar with a single ground symbol
per area instead of a symbol at every part, each supply rail as one bus with a
single rail symbol, the transistor amplifiers' supply terminal with its
decoupling capacitors in one block, square corners, and no wire through a part
or a label.

Every example also carries a finished two-layer board, laid out the way a
board designer would place it rather than by the automatic placer: signal
flowing from the input jack across to the output transformer leads, the input
kept away from the output and the supply, grid parts and grid leaks at their
socket pins, cathode parts under their valve, anode loads beside it, heaters
hand-routed as a pair (one wire on each layer, side by side) along an edge or a
corridor between the valves, B+ along the edge, hot resistors kept 10 mm or more
from electrolytics, power devices on the heatsink edge, panel parts (jacks, pots,
terminals) on the board edges, M3 screw holes in the corners and within 40 mm
of every valve socket, and a ground pour on the bottom. The grid router routed
the rest; every board opens with 0 connections open and 0 rule messages. The
boards of the five tube preamp, headphone and supply examples (28 to 32) and of
the Arduino projects are *Design from scratch* as it comes, with M3 holes in the
corners and one within 40 mm of every valve socket:


| Example | Parts | Source |
|---|---|---|
| Gubin three-tube amplifier | tubes | Igor Gubin, radionic.ru: stereo single-ended 6N23P-EV + 2 × 6P14P, no coupling capacitors, pentode / triode switch |
| Gubin stereo amplifier with 5Ц4С supply | tubes | GUB-245-01 (Radio 4/1957; musicangel.ru Fig. 3), three sheets: 373BX transformer, 5Ц4С, capacitor input and 2.5 H choke; two 6N23P-EV + 6P14P channels; with a routed two-layer board (no rule violations) |
| Single-ended 2A3, Hammond 1627SEA | tubes | RCA 2A3 data (250 V, −45 V, 60 mA, 2.5 kΩ, 3.5 W): 6SN7 driver, cathode bias; 3.6 W at 1.8 % THD |
| Push-pull EL84 ultralinear, Hammond 1608 | tubes | Mullard-style: 12AX7 stage, split-load phase splitter, 2 × EL84 UL into 8 kΩ, 14 dB feedback; 11 W at 0.9 % THD, the core saturating at 15 Hz |
| Push-pull 6V6 guitar amplifier, Hammond 1750H | tubes | Tweed-style: 12AX7 stage, split-load splitter, cathode-biased 6V6GT pair, no feedback; 7.7 W at 2 % THD |
| 12AX7: plate resistor vs current source | tube + transistor | J. Broskie, TubeCAD (2000): gain 70 with a 150k plate resistor, 100 with an MPSA92 current source |
| 12AX7 stage + IRF820 follower | tube + MOSFET | The GE 12AX7 data sheet's resistance-coupled stage (gain 50) driving a MOSFET follower, which feeds an 8 Ω speaker through a parafeed output transformer (about 0.5 W) |
| 10 W complementary MOSFET amplifier | MOSFETs | homemade-circuits.com, fig. 1 |
| 2N3904 common emitter, RE unbypassed | transistor | University of Washington lab notes (2017), bench measurements |
| 2N3904 common emitter, RE bypassed | transistor | the same, with 10 µF across RE |
| 12 W amplifier, complementary feedback pairs (SMD) | transistor | this app's own design: ±15 V, current-source input and VAS, CFP outputs in D²PAK; 12 W at 1 % THD; all-SMD board |
| 50 W amplifier, MJL4281A / MJL4302A outputs | transistor | this app's own design: ±30 V, LED-referenced current sinks, CFP outputs in TO-264 on the board edge; 51 W at 1 % THD |
| 14 W class-A amplifier, current-sink output | transistor | this app's own design: ±18 V single-ended class A, 4 × TIP36C, 1.8 A sink; 14 W at 1 % THD |
| 30 W quasi-complementary amplifier (SMD) | transistor | this app's own design: ±25 V, current mirror, bootstrapped VAS, TIP41C outputs in D²PAK; 32 W at 1 % THD; all-SMD board |
| 40 W amplifier, complementary MOSFET output (SMD) | MOSFETs | this app's own design: ±30 V, IRF540N / IRF9540N in D²PAK; 38 W at 1 % THD; all-SMD board |
| RIAA phono preamp, 12AX7 + 12AU7 | preamp | this app's own design: MM cartridge, 12AX7 stage, passive RIAA network (3180, 318, 75 µs), 12AX7 stage, 12AU7 cathode follower; 0.92 V out for 5 mV at 1 kHz, flat within 0.4 dB 20 Hz to 10 kHz |
| Guitar preamp with the Fender tone stack | preamp | this app's own design: Strat-style pickup, 12AX7 stage, the blackface Fender treble-bass-middle stack, 12AX7 make-up stage; about 3 Vrms out |
| SRPP line stage, 6922 | preamp | this app's own design: two 6922 triodes at 10 mA from 250 V, heaters at +80 V; gain 15, output impedance 1.6 kΩ |
| Headphone amplifier, 6N1P + 6N6P | headphones | this app's own design: 6N1P stage direct-coupled to a 6N6P cathode follower at 23 mA, 300 Ω headphones; 1.5 V, 7 mW for 70 mV in |
| Regulated B+ supply, 5Y3GT + IRF820 | power supply | this app's own design: 280-0-280 V, 5Y3GT, 22 µF, IRF820 follower on a zener string; 249 V at 25 mA, ripple 2.8 V → 18 mV rms |
| NE555 astable multivibrator | 555 | 555-timer-circuits.com: 1k / 10k / 100 nF, 678 Hz at 51.8 % (formula 686 Hz, 52.4 %) |
| NE555 flashing LED | 555 | 555-timer-circuits.com: 1K / 470K / 1 µF, 1.51 Hz (formula 1.53 Hz) |
| NE555 metronome | 555 | 555-timer-circuits.com: 250K speed pot at 50k, 22 µF, speaker; 0.641 Hz (formula 0.648 Hz) |
| NE555 car tachometer | 555 | 555-timer-circuits.com: one-shot 47k / 100 nF, 5.16 ms pulses (1.1 RC = 5.17 ms); meter current proportional to the spark rate |
| NE555 simplest oscillator | 555 | 555-timer-circuits.com: output to capacitor through 10k, 100 nF: 572 Hz at 60 % (a full-swing output would give 721 Hz at 50 %) |
| Blink on an Arduino UNO | Arduino | the simplest sketch: an Arduino UNO alone on USB, its own LED (pin 13) blinks once a second; for a first Run and a first Upload… to a real board (no PCB) |
| Soft start and speaker protection | Arduino | this app's own design on an Arduino Nano: a relay bridges the mains inrush limiter after 2 s, a second one connects the speaker 1.5 s later and opens it 0.15 s after 20 V of DC appears at the output |
| Bias monitor with a display | Arduino | this app's own design: two cathode currents over 10 Ω on an I²C LCD (0.1 mA a step), a warning outside 45 to 70 mA or more than 10 % apart |
| Fan control by temperature | Arduino | this app's own design: NTC bead, 12 V fan on a BS170; off below 35 °C, 30 % at 40 °C, full on at 65 °C; 2040 turns a minute at 55 °C |
| Motorised volume pot with a remote | Arduino | this app's own design: IR receiver, L298N, motorised stereo pot; + held for 1.5 s moves the knob 16 %; EQ mutes with a relay |
| Relay input selector with an encoder | Arduino | this app's own design: three stereo inputs on signal relays, break before make, mute on the knob, the input kept in the EEPROM |
| Class-D stereo amplifier, TPA3116D2 | class D | Texas Instruments' TPA3116D2EVM (SLOU336B): 24 V, 26 dB, 10 µH + 680 nF a side, Zobel, 4 Ω; 11 W a channel at 0.5 V in, 92 % efficient; the Transient tab shows the 400 kHz switching |

An example opens unsaved (the toolbar shows its title), so *Save* asks for a
file name. Ctrl+Z brings back
the circuit that was on the sheet.

## Measuring on the schematic

- **Voltage and current on every wire.**
  - Each net carries a sticker with its DC voltage, and each run of wire one
    with its DC current and direction ("↓1.38mA"). In a mains-fed circuit
    both are averaged over the settled window, as a meter reads them.
  - **∿ Animate** plays one signal cycle slowed to 3 s: dots run along each
    wire with its DC or its AC current (from the simulation's terminal
    currents at 120 instants, capacitors' C·dV/dt included), chosen by the
    node's voltage. Where the node's DC voltage is at least its AC rms, violet
    dots flow steadily with the DC current; elsewhere pale dots swing with
    the AC current. Wires in series, also through a resistor or another
    two-pin part, show the same dots; where their nodes disagree, the larger
    part of the current decides. Each node's wires turn
    orange as it swings up and blue as it swings down. Tube heaters glow
    once simulated and, from the moment Animate is pressed, warm up from
    cold over each tube's own warm-up time.
  - **Play it live under Animate**: drag a pot's wiper (or turn it with the
    wheel) and click a switch, button, selector or switched jack; the
    circuit is simulated again as you turn, and letting go is one undo step.
  - AC is marked apart from DC: a net with AC on it adds it in cyan as
    "~20.1Vrms" after the yellow DC ("162V ~20.1Vrms"); a net with no DC
    shows the AC alone. Wires carrying the signal (AC at least 1 % of the DC)
    glow cyan, so the signal path stands out from supply and bias nets.
  - Currents come from every part's terminal currents and are passed along
    the wiring, so a junction shows how the current splits. On the 12AX7
    above, 1.02 mA from the plate resistor splits into 1 mA anode and 15 µA
    into the scope probe.
  - The stickers are placed where they cover no text, no symbol and no other
    sticker. If there is no room at all, a sticker is left out.
  - Hovering a wire shows its voltage, AC swing and current in the status
    bar. *View ▾ → Voltages / Currents* turns the stickers on and off.
- **Voltmeter probe.** The *Probe* tool (<kbd>P</kbd>, beside Select and
  Wire) reads a node like a bench meter. Point at any wire or pin after a
  simulation: a card beside the pointer shows the DC voltage, AC rms,
  peak-to-peak and frequency, with a small scope trace of the waveform
  (DC coupled, triggered, auto-ranging), and the node's wires glow yellow.
  - A click leaves the probe on that node. Its card stays on the sheet and
    keeps reading through edits and new simulations, also after you go back
    to Select: handy with *Live* on while you turn a value in the inspector.
  - <kbd>Esc</kbd>, the card's × or a click on empty sheet removes it.
- **Scope screens on the schematic.** An oscilloscope part shows its two
  channels live; double-click it for the full instrument.
- **Power-on transient.** The oscilloscope can show the first seconds after
  switch-on: capacitors start empty and every source switches on at t = 0.
  In every scenario but *Hot restart* the tubes' cathodes start cold as well and heat with
  their own time constant, from the heater's power and the kind of cathode
  (directly heated 1–2 s, standard indirectly heated 5–8 s, heavy power tubes
  8–12 s, slow-start rectifiers such as the GZ34 10–15 s; or the tube's own
  *Warm-up time constant*), emitting by Richardson's law. The run then
  shows B+ overshooting on cold tubes, draws the capacitors' voltage ratings
  as dashed lines, and warns of a capacitor over its rating, a rectifier
  overdrawn while its cathode is still cold (cathode stripping) and a
  switch-on surge. *Auto* duration covers the slowest warm-up (5–60 s).
  A report strip under the screen lists these events in time order, tagged
  Critical, Warning or Info (B+ settling to ±1 % among them); click one to zoom
  there. Time presets (keys 1–4: Inrush, Warm-up, Settled, Whole) and a log
  time axis show the millisecond inrush and the seconds of warm-up alike.
  Warm-up lanes show each tube's emission rising ("warm at" 90 %, orange
  where it was overdrawn cold); any capacitor can be plotted from the run
  without a probe, and B+ is plotted by itself when no probe is wired.
  *Scenario*: cold start, hot restart, a standby switch (B+ after the
  heaters) or a soft start (a resistor or the NTC shorted by a relay). The
  trace draws as the run goes, with the time left; *Stop* keeps the record.

## Drawings, documents and exports

- **IEC drawings.**
  - Symbols follow IEC 60617.
  - Designators use the American letter codes (IEEE 315, as KiCad has them):
    R1, C1, L1, T1, V1.1 (tubes), Q1, D1, U1, S1, LS1, J1, F1, BT1, with
    automatic renumbering in reading order. A circuit saved
    with the old letters (VL1, VT3, DA1) is renamed as it opens, notes and board
    included; Ctrl+Z brings the old names back.
  - Tube pin numbers sit beside each terminal; the section follows the
    designation (V1.1 / V1.2).
  - Labels are placed per IEC 61082-1: left of vertical symbols, above
    horizontal ones.
- **Sheets.**
  - *File → New* starts a sheet with an ISO 5457 frame, a reference grid and
    an ISO 7200 title block (A4 to A1, landscape or portrait). *File → Add
    sheet* adds further sheets. A title block value too long for its cell
    wraps onto two or three lines instead of running into the next cell.
  - Net labels (L, the Label button, or double-click a wire) name the wire
    they sit on: labels with the same name on the same sheet are one net, as
    in KiCad, drawn as arrows with the name where their wires break off; a
    name used once is written over its wire. The name shows in the probe, on
    the board and in the exports; KiCad import brings local labels in as net labels.
  - Buses (Shift+B) group signals under one name, D[0..7] or {L R GND}: draw
    one like a wire, right-click it → Take a signal for a wire with that
    member's label; sheet ports named like a bus carry every member. KiCad
    export and import keep buses as KiCad's own.
  - Sheet connectors with the same signal name join their wires, on one sheet
    or across sheets, and look like net labels: an arrow with the name. When the
    wire goes on on another sheet, the place is written under the name, sheet
    and zone ("2/C1,4"); hovering any connector shows all its partners.
  - A supply has one mark, an open arrow with its name (+12V, B+), whether a
    power rail, a sheet connector or a net label brings it.
  - Frames are locked against accidental moves; unlock one in its inspector.
  - A circuit with several sheets opens on sheet 1. The Sheet list, or <kbd>F</kbd>
    pressed twice, shows them all.
  - A scroll bar under the drawing marks every sheet: drag it to scroll, click a
    sheet's mark to show it, or step between sheets with its arrows (Page Up /
    Page Down).
- **PDF and PNG.**
  - *Print…* (Ctrl+P) prints the sheet in view, all sheets or the bill of
    materials through the browser's print dialog; in the Board window it prints
    the copper layers at 1:1, the toner-transfer pages, the assembly drawing or
    the drill map.
  - *Save as PDF* writes every sheet as a vector page.
  - *Build report…* writes one PDF for a finished design from the app's own
    results: Checks, power, signal level and THD per scope channel, the
    frequency response with a Bode chart, each tube's and transistor's
    operating point, every part's load against its rating, then the sheets
    and the bill of materials.
  - *Export sheet…* saves the sheet in use, each sheet as its own file, or
    all sheets in one PDF.
  - PNG at 150, 300 or 600 dpi, black on white like the PDF or in the
    editor's colours.
- **Bill of materials.** *View ▾ → Bill of materials* (<kbd>B</kbd>) opens the parts list
  under the schematic (its other tab, *Checks*, lists every wiring problem and part beyond its rating):
  - equal parts on one line with designator ranges (R1-R4); both sections of
    a dual tube count once; a tube-socket line per base;
  - ratings (resistor wattage, transistor Vceo / Ic / Ptot / package,
    transformer ratings), and for each capacitor the first standard voltage
    rating at or above 1.25 × the peak voltage the simulation puts across it
    (a series string of 450 V parts above 550 V for an electrolytic);
  - a part made SMD on the board names its package ("Resistor, SMD 1206"),
    on a line apart from the through-hole parts of the same value;
  - *Load*: the simulated worst case (dissipation, capacitor peak voltage,
    LED current) with a bar against the part's rating, green / amber / red;
  - **Find part numbers** (3.415): every line with no number is searched on
    DigiKey the way the distributors' BOM tools match a line, by its
    parameters: kind and value, a capacitor's voltage rating, twice the
    simulated dissipation for a resistor, a pot's taper, the board
    footprint's mounting and chip size (a numbered part, 1N4007 or Hammond
    1608, by its number). Parts that do not fit are dropped; the rest are
    ranked Active first, then enough stock for the boards, price at the
    quantity bought and no bigger a rating than needed. The best is offered
    on the line (*Use*), up to five with their reasons in the line's details
    (▸), and *Use all best* takes them all in one Undo step;
  - **LCSC numbers** (3.416): Find also looks up each line's LCSC number in
    JLCPCB's stock (jlcsearch, no key): the very part the line or DigiKey's
    best names when JLCPCB has it, else a part that fits (JLCPCB basic
    parts first). *Use* / *Use all best* put it on the line for the LCSC
    order and JLCPCB's assembly; without a DigiKey key only LCSC is searched;
  - **Shop columns** (3.417):
    - *DigiKey #*, *Mouser #* and *LCSC #* are separate columns. Each shows the shop's stock and its price at the quantity bought.
    - Find searches every shop it can reach: DigiKey with your key, Mouser with your key and LCSC with no key. Since 3.419 each shop is searched from the line's own value, kind, rating and package, never from another shop's suggestion. Mouser also looks up the line's own part number exactly. Each suggestion goes only into its own column when you press its *Use*. A ✕ per line and *Clear results* clear the search results.
    - There's a Mouser BOM Tool order file, and each order file carries only its own shop's number.
    - Column widths can be dragged and are remembered, and the shop columns can be hidden.
    - (3.418) A circle in each shop cell picks the shop the line is bought from. The line's unit price and total come from that shop only: if it has no price, the line stays unpriced and no other shop's price stands in. When nothing is picked, the line uses the first shop with a price. Each order file holds only the lines bought from its shop, plus lines with no shop at all. A *Total* row under the lines adds up each shop's lines and the whole bill.
    - (3.418.1) When JLCPCB does not stock the very part a line names, the *LCSC #* cell offers its best part of the same value and ratings, marked *≈ …, another maker*. *Search* beside the LCSC # box searches one line;
    - (3.420) *BOM options ▾ → Best part* sets what Find ranks first: *Balanced*, *Cheapest*, *Most stock* or *JLCPCB basic first*; changing it reorders what was found. ▸ lists Mouser's parts too. *Choose shops…* (in the Total row) shows the bill of each choice before applying it: cheapest per line, the lowest bill with each shop's shipping and minimum order, or one shop only. Through-hole lines JLCPCB does not stock get a link to LCSC's own search (*lcsc.com ↗*); DigiKey and Mouser carry them;
    - (3.423) A best part that does not quite fit (another package or lead pitch, sold only by the reel) is marked ⚠ with the reason and left for you by *Use all best* and *Choose shops*; partial one-shop bills say *without N lines*; SMD trimmers search as TC33X; Mouser gets the rating bought, maker + number, and its disc ceramics. `tests/shop-sim.mjs` simulates DigiKey (v4) and Mouser (v1) search answers in their API formats for tests without keys;
    - (3.422) *Bill of materials and prices* in the Circuit panel opens the BOM. On a narrow panel the Load column, then empty keyless shop columns, then Unit price step aside, so the shop columns and the total stay in view; suggestions sit in one line with *Use*. Order files name the part their own shop number stands for (another maker's part, when it is one);
    - (3.421) Through-hole search fixed in every shop, checked live over 35 valve-amp lines: DigiKey 35, Mouser 34, LCSC 30 (exact values, power read from the maker's number, no safety caps for film or disc lines, C0G first for small ceramics, the footprint's lead pitch first). ▸ puts the shops side by side with *Buy here*;
  - filter chips (*No part number*, *Over rating*, *No price*,
    *Stock / lifecycle*, *No LCSC #*) with counts, a filter box, sorting by any column;
  - an LCSC # (JLCPCB's stock number) in the line's details, saved with the
    circuit and written into JLCPCB's assembly BOM by the board maker export;
  - prices: *Look up* brings DigiKey's price breaks (the cut tape / bulk
    packaging), the *Unit price* at the quantity bought for the *boards*
    count, or your own price typed in; *Line total* (DigiKey's minimum order
    when that is more) and the total for all the boards in the BOM's head and
    exports; the currency is set in *DigiKey key and currency…* (the options
    menu beside *Export ▾*), where *Update prices and stock* refreshes them;
  - *Export ▾ → DigiKey BOM Manager* / *LCSC BOM Tool*: a CSV for DigiKey's BOM Manager or LCSC's BOM
    Tool with the quantities for all the boards (DigiKey's number or the
    maker's part number; LCSC's C number), lines without a number named;
  - a part number you can type in, saved with the circuit. A maker's number
    shows its package under it. *Look up* asks DigiKey's parts database
    (with your own free DigiKey API key, kept in your browser) for the
    package, case size, height and lead spacing; a few things are read from
    the number itself with nothing fetched (a size written in it, a leaded
    resistor series' body and leads, a chip size, a film capacitor's spacing,
    a semiconductor's package from its order code). Amber where it disagrees
    with the schematic. Board Design
    takes the footprint it names, and the silkscreen and 3D body follow the
    real size (or a size set by hand in the board inspector).

  Click a line to select its parts; selecting a part scrolls to its line.
  *Export ▾* saves TXT, CSV, XLSX or PDF.
- **Tolerance runs.** *Analyze ▾ → Tolerance runs* opens the *Tolerance* tab
  under the schematic. It simulates the circuit as drawn and then once per run
  with every resistor, pot and capacitor at a random value within its
  tolerance (±5 % and ±20 % by default) and every tube drawing more or less
  current than its model (±20 %). The table shows each value's nominal, min,
  mean, max and spread over the runs, and how many runs took a part over its
  rating:
  - each tube's Ia, Va and Pa, each transistor's current and dissipation,
    each speaker's output and each scope channel's AC;
  - values are normally distributed with the tolerance as 2σ, cut off at the
    tolerance; a seed repeats the same runs;
  - the runs share every processor core. On a circuit slow to settle (a
    valve-rectified supply, say) each varied run starts from the circuit as
    drawn already settled, so it has only a short way to go: the stereo
    Gubin example's 10 runs take 5.4 s instead of 11 s on 4 cores, with the
    same table.
- **Power sweep.** *Analyze ▾ → Power sweep* opens the *Power* tab under the
  schematic. It simulates the circuit at a row of input levels (from −24 to
  +12 dB of the generator's level by default; every generator is scaled
  together, the mains is not) and reads the output power at 1 %, 5 % and
  10 % THD:
  - the output is a speaker's power or a scope channel's AC;
  - a chart of THD and the 2nd and 3rd harmonics against the output, and a
    table of every level, with *Use* to set the generator to it;
  - around the THD marks the sweep adds levels where the distortion jumps
    between two of them, so a clipping output stage is read closely. The
    stereo Gubin example reads 1.71 W at 1 % THD in 12 s on 4 cores.
- **Listen.** *Analyze ▾ → Listen* opens the *Listen* tab under the schematic: a
  recording played through the simulated circuit, heard through the
  computer's speakers, with A/B between input and output as it plays:
  - a guitar riff made here, the generator's own tone, or your WAV or MP3 file
    (a stereo file drives two generators, two speakers play in stereo);
  - the level in dB from the generator's amplitude, to push the circuit into
    clipping and hear it;
  - rendered at 48 kHz, every sample a simulation step, a piece of the clip per
    core (each with a 0.4 s lead-in from the settled circuit, joined with a
    crossfade, on whole mains periods); *Save WAV* keeps the output.
- **Parameter sweep.** *Analyze ▾ → Parameter sweep* opens the *Sweep* tab under
  the schematic: one value of one part (a resistor, a capacitor, a pot's
  wiper, a supply's voltage, a generator's frequency…) stepped over a range,
  log or linear, the circuit simulated at every step on all cores:
  - a table of every tube's Ia, Va and Pa, transistor current and
    dissipation, speaker power and THD, scope channel AC and THD, each with a
    trend line, its range and the steps over its rating;
  - click a line to plot it against the value; a scope channel also overlays
    its wave at every step; click a step to set the part to it;
  - it starts on a resistor and plots the speaker's power (or the first scope
    channel), so *Run* gives a useful curve straight away.
- **Transient.** *Analyze ▾ → Transient* opens the *Transient* tab under the
  schematic: the circuit run in time from its own start to its own stop, the
  general-purpose time simulation (SPICE's `.tran`):
  - *Stop* and *Max step* (blank = Stop/500), *From* (when the record
    starts), a start from the operating point (also nudged, for oscillators) or from zero (SPICE's `uic`),
    and initial conditions (`.ic`) as `out=4 C3.1=0`;
  - the steps are adaptive (the error of each step is estimated from the
    last three; linear capacitors and inductors are integrated by the
    trapezoid rule, the rest by Gear), and the corners of every source's
    waveform are hit exactly;
  - traces by net name, connector, scope channel (`P1 CH1`) or part pin
    (`R3.2`); the chart draws min/max per pixel, a cursor reads every trace,
    drag to zoom, double-click to show all; min, max, p-p, average, RMS and
    end value per trace, and *CSV* writes them all;
  - a waveform viewer: any part's current (`I(R3)` into its first pin,
    `I(Q1.C)`; a part's pin currents add up to zero at every instant, with
    capacitor currents by the step's own rule and stored charges (a diode's
    reverse recovery, a switch's storage time) in its pins; an ideal input
    such as a 555's trigger reads zero) and expressions over the run (`V(OUT,IN)`,
    `V(R1.1,R1.2)*I(R1)` in W, `d()`, `integ()`, `db`, `abs`, `min`/`max`…,
    with units that follow the arithmetic, `wave-math.js`); several panes,
    each with its own scale, in time, as a spectrum (*FFT*, Hann window,
    the strongest line named) or as *Logic* lanes (high, low, X hatched, as a
    logic analyser); the logic simulator's nets as `D(U1.1:Y)`; *+ Decode…*
    reads lanes as a bus (`logic-decode.js`): I²C (start, address, bytes,
    who answered), SPI (modes 0 to 3, a CS line, either bit order), serial
    text (the baud rate found when not given) and 1-Wire (reset, presence,
    commands by name, a DS18B20's temperature), offered ready for the buses
    a board's sketch uses, each transfer a row that zooms to it; cursors A and B (click, Shift+click) with Δt,
    1/Δt and each trace's values, the figures taken between them; *Keep as
    reference* draws a run dashed under the next ones;
  - **DC sweep** (the tab's first list; SPICE's `.dc`): the operating point at
    2 to 1001 values of a part's value (a supply's voltage, a current source,
    a resistor, a pot…) or of the temperature of every transistor (by its own
    XTI, EG, XTB, as SPICE), each point continuing from the one before; the
    same viewer with the swept value on the axis. Checked against ngspice's
    `.dc` on six circuits (diode, zener knee, BJT output curve, BJT bias
    against temperature, MOSFET transfer curve, current-fed diode) within
    0.5 % of the swing, `tests/dcsweep-ngspice.mjs`;
  - **Measurements** (SPICE's `.meas`): *+ Measure…* adds max, min, p-p,
    average, RMS, integral, value and slope at a point, first crossing of a
    level, rise and fall time (10–90 %), overshoot, settling time (2 %),
    period, frequency and duty cycle of a trace, over the span shown or from
    cursor A to B;
  - the signal generator's *pulse*, *PWL*, *exponential* and *FM* waves and
    the `PULSE`/`SIN`/`EXP`/`SFFM`/`PWL` sources and `time` in B sources of a
    SPICE part play here (the other analyses take their DC value).
  - Checked against ngspice's `.tran` on ten benches (RC, RLC ring,
    rectifier, PWL into RL, EXP, SFFM, current pulse, B source reading time,
    a BJT switch, `uic` with `.ic`): within 1 % of each node's swing (2 % for
    the ring and the switch), `tests/transient-ngspice.mjs`; and four
    switching converters (buck 12→5 V, boost 5→12 V, flyback 24→5 V with
    coupled windings, class-D half bridge): start-up within 2 % of the swing,
    output average within 1 % and ripple within 10 %, `tests/smps-ngspice.mjs`.
- **Arduino and ESP32 code.** A microcontroller board on the sheet (fifteen
  boards: Arduino UNO R3, Nano, Mega 2560, Leonardo, Micro, Pro Mini, UNO R4
  Minima, ESP32-DevKitC, -S3, -C3 and the WROOM-32E module, NodeMCU, Wemos D1
  mini, Raspberry Pi Pico, and the bare chips ATmega328P and ATtiny85 with
  the pins numbered as on their DIP cases, a crystal part for the clock and
  the ATtiny85's own timers and registers) carries its own sketch. A sketch
  that sleeps (power-down with the watchdog, LowPower, ESP deep sleep) draws its
  sleep current, and the Serial monitor says how long each battery lasts. On an
  ESP32 or ESP8266 a web-server sketch (WebServer, WiFiServer) joins a made-up
  network and its page shows beside the sketch (*Web page*): with *Run live* the
  page's links, forms and scripts ask the sketch. *Build* compiles the sketch
  for a real AVR board (UNO R3, Nano, Pro Mini, Mega 2560, Leonardo, Micro,
  ATmega328P, and the ATtiny85 with ATTinyCore) with avr-gcc in the browser (the linker shortens the calls that reach, as `-mrelax`), shows the program's size or the
  compiler's errors (*Tools ▾ → Build*), saves the .hex and uploads it to a UNO, Nano, Pro Mini, Mega 2560, Leonardo
  or Micro over USB (Web Serial; the Leonardo and the Micro are restarted into
  their bootloader, whose port is asked for once). The board on the port is detected: by the port's USB ids
  (genuine boards) and by the chip's signature from the bootloader (clones behind a CH340 or CP210x); another board
  than the sheet's is named and nothing is written. The board on a port the browser knows is named beside
  *Upload…* before any press, and the upload goes there without the port list. A mismatch message carries a
  button that sets the sheet's board; a Nano with the other bootloader is retried by itself. *Real board* in the
  serial monitor shows what the real board prints (and the plotter draws it), and what you type goes to it. The
  Code tab's toolbar keeps Run and Upload in front; *Sketch ▾* and *Tools ▾* hold the rest. *Upload…* shows its
  progress beside the button and leaves the serial monitor in view; the Build panel opens only when something
  needs you. A board fed from USB needs no ground symbol: its GND pins are the circuit's ground. Gallery
  examples with a sketch open on the Code tab; the toolbar menus work with ↓, ↑ and Esc. A library the sketch includes and the app has not
  built in (`#include <DHT.h>`, `<FastLED.h>`, `<U8g2lib.h>`) is fetched from
  the Arduino library list, checked, compiled in the browser and kept with the
  board; *Libraries* in the Build pane searches that list, adds, removes and
  updates. The simulation runs that built program, not its own reading of the
  sketch (*Simulation runs: The built program (exact AVR)* in the Code tab, the
  default; *The sketch (interpreter)* is the quicker, less exact way, and stands
  in while a board has no program yet; the debugger works with both): the
  board's ATmega328P, ATmega2560, ATmega32U4 or ATtiny85 (UNO R3, Nano, Pro Mini, Mega
  2560, Leonardo, Micro, the bare chips; the 32U4 with its USB serial port and
  its timer 4, and what it sends as a USB keyboard and mouse listed under the
  serial monitor; the ATtiny85 with its timer 1, its USI behind Wire and SPI, and
  the core's software serial port; any of them as another board's I²C device
  with `Wire.begin(address)`) is emulated instruction by instruction with
  [avr8js](https://github.com/wokwi/avr8js) (MIT), with its timers, interrupts,
  ADC, serial ports, I²C, SPI, EEPROM, watchdog and sleep modes, so any library
  that builds also runs, with the real chip's timing. *Analyze ▾ → Code*
  (or *Edit code* in the board's inspector) opens the *Code* tab under the
  schematic:
  - an editor with line numbers and colours; the sketch is checked when the
    typing pauses, each problem listed with its line;
  - *▶ Run sketch* (Ctrl+Enter) runs the sketch with the circuit for the time
    set, as a Transient analysis: `delay()`, `millis()`, `digitalWrite()`,
    `digitalRead()`, `analogRead()` of the circuit's voltages, `analogWrite()`
    PWM as real edges (490 / 980 Hz), the ESP32's `ledcWrite()` and
    `dacWrite()`; the pins the sketch uses appear as logic lanes in a pane of
    their own, edge by edge inside a library's transfer (Wire, SPI,
    OneWire), and the oscilloscope's *Power-on* is the sketch's start: a
    channel on a bus pin shows the transfer; a serial port's
    bytes go out on its TX wire as real frames (start, data, parity, stop
    bits at the baud rate), and its RX pin reads the wire bit by bit when
    something other than a board's port drives it (a software serial port,
    a level shifter, an optocoupler), so the Transient tab can decode them;
  - *▶ Run live* runs it on and on, close to real time, until you stop it:
    hold a push button on the sheet, click a switch, turn a pot, type a line
    to the sketch in the serial monitor; LEDs glow by their current, relays
    move, each pin shows its state as a dot (a bar for PWM), and the
    Transient tab draws the last seconds as they come; a pin's edge is one
    step there, so PWM circuits keep closer to the clock (*▶ Run sketch*
    works every edge out in full);
  - a debugger under *Run live*: breakpoints by a click on a line's number
    (F9), *Pause* / *Continue* (F8), *Step over* (F10), *Step into* (F11)
    and *Step out* (Shift+F11), the line the sketch stands at marked in the
    editor, and *Variables* with the names in reach, the globals, the chain
    of calls and a watch list of your own (`count`, `buf[2]`, `pt.x`); the
    circuit's time stands while the sketch does;
  - a serial monitor with what `Serial.print()` wrote, the count of `loop()`
    passes, and restarts after a supply drop;
  - a serial plotter in its place at a press of *Plotter*: the numbers the
    sketch prints as curves over the run's time, read the way the Arduino
    IDE's plotter reads them (`512`, `512,300`, `Temp:23.5,Hum:40`) and the
    way people print them anyway (`T=23.5 H=40`, `Temperature: 23.50 *C`, a
    first line of names), lines of words left out and counted; a legend with
    the last values that hides curves, a read-out under the pointer or the
    arrow keys, the last 10 s or 2 s, *Copy numbers* as CSV, and live curves
    under *Run live*;
  - ready-made modules (*Module…*): a relay board with an optocoupler, a
    MOSFET switch, a push button, a traffic light, a joystick, a rotary
    encoder, a voltage sensor, a thermistor, an active buzzer and the LCD
    keypad shield, each drawn from its real parts; the window offers free
    board pins that fit each module pin (PWM, analogue, interrupt), and the
    module lands on the sheet as a block already wired to them by named
    connectors (`RELAY`, `JOY_X`), with *Write the pin names* for the
    sketch's constants;
  - test scripts (*Test script*): what a hand does on the bench and what should
    follow, a step a line (`at 2 s: press SB1 for 0.2 s`,
    `by 5 s: expect K1 on`, `set RV1 to 80 %`, `turn SE1 2 right`,
    `send "start"`, `expect D1 lit`, `expect D13 high`,
    `expect V(OUT) > 2.5 V`, `expect serial "Done"`, `open /led/on`,
    `expect page "LED is ON"`), run as one Transient
    and judged a line, with what was there when a check fails and when it
    would have been right; kept with the board, *Write a starter* for a
    first script from the circuit;
  - the editor completes as you type (Ctrl+Space for the whole list): the
    board's pins, the nets its pins are wired to (`LED_PIN`, `RELAY_PIN`
    from your net labels), the Arduino functions with their arguments and a
    line of help, your own functions and variables; a constant that no longer
    matches the wiring gets a warning that names the right pin;
  - the whole sketch from the circuit by the AI helper (*AI ▾ → Write code…*,
    your own AI key): the model is given what the app
    finds on the pins by fixed rules (an LED's or a transistor stage's active
    level, a button's pull-up, the modules' libraries) and a starting sketch, and writes the logic for what
    you describe, or, with nothing said, for what the parts suggest; on a
    board that runs its built program the answer is built by the real
    compiler before it is shown, and one that fails goes back once;
  - a pin planner (*Pins*): every pin of the board with what it can do, what
    the circuit wires to it and what the sketch uses it for (found by a dry
    run of the sketch, so pins worked out in the code count too; on a board
    that runs its built program, by a dry run of that program, so a pin
    driven through a register, a pin interrupt's mask and a library's own
    pins are listed with their lines, and a stack that comes close to the
    variables is a note); conflicts
    are listed and noted under the editor: `analogWrite()` on a pin whose
    timer Servo, `tone()` or IRremote takes, `analogRead()` on the ESP32's
    ADC2 in a sketch with Wi-Fi, an output or pull-up on an input-only pin,
    a second job on an I²C, SPI or serial pin, a wired strapping pin, a pin
    used but not wired; *Find a free pin for* a job offers the free pins,
    the plain ones first, and writes the chosen one at the caret;
  - several boards on one sheet: a tab per board with a dot on the one whose
    sketch has an error, a *Name* for each board (drawn over it), the edited
    board framed on the sheet, double-click on a board opens its sketch, the
    serial monitor for *This board* or *All boards* in one log, *Copy from
    another board* in the examples list; boards wired TX to RX (and ground)
    hear each other's `Serial.print()`, also through a series resistor or a
    divider between a 5 V and a 3.3 V board; a baud mismatch gives garbage
    and a warning, as on the bench; `Serial1` to `Serial3` on the Mega,
    `Serial1` on the Leonardo, Micro, UNO R4 and Pico, `Serial2` on the
    ESP32 (or any pins by `begin(baud, SERIAL_8N1, rx, tx)`);
  - an *AI* menu in the editor (your own key, as the other AI features):
    Write the sketch for this circuit, Explain, Fix the error, Check against
    the circuit, Change…; the answer comes as a diff you accept or drop;
    once accepted it is run with the circuit, and what fails goes back to
    the model for one more try;
  - in the steady-state run a PWM pin switches as the square wave it is when
    nothing else sets the cycle, so a filter after it shows its ripple;
  - the ESP chips' strapping pins are checked as a board starts: a load that
    holds one the wrong way keeps the sketch from starting, and the Checks
    say which pin and why; a pin left between the two levels gets a warning;
  - interrupts at the pin's real threshold crossing (`attachInterrupt`,
    `noInterrupts`), `pulseIn`, `shiftOut`/`shiftIn`; on the ATmega328P the
    port registers, the three timers by their registers (your own PWM
    frequency, `ISR(TIMER1_COMPA_vect)` at an exact rate), timer 1's input capture and
    pulse counting from its T1 pin, the analogue comparator and the INT/PCINT
    vectors; on the ESP32 the hardware timers (`timerBegin`, `timerAlarm`);
  - the Servo library (50 Hz pulses on the pin), the EEPROM (it lives
    through a reset within the run) and the ESP32's Preferences;
  - display libraries run as on the chip: `Wire`, `LiquidCrystal`,
    `LiquidCrystal_I2C`, `Adafruit_SSD1306`, `Adafruit_SH1106G`,
    `Adafruit_PCD8544` with `Adafruit_GFX`, `U8g2`, `LedControl` and
    Adafruit LED Backpack (`Adafruit_8x8matrix`, `Adafruit_7segment`), `TM1637Display`, `Adafruit_NeoPixel`; the
    display parts (`sim-lcd.js`) decode the bytes on their pins (HD44780,
    ST7920, KS0108, PCD8544, SSD1306, SH1106, MAX7219, HT16K33, TM1637, WS2812B) and draw the
    screen on their symbol; checks for a wrong I²C address, contrast, supply,
    SPI clock, a MAX7219 left shut down or with too short a scan limit, an
    HT16K33 written in standby, a TM1637 left off (`tests/lcd.test.mjs`, `tests/leddrv.test.mjs`, `tests/tm1637.test.mjs`, `tests/neopixel.test.mjs`);
  - the parts round a board (palette group Sensors & actuators, `sim-digital.js`): a rotary
    encoder whose contacts the logic simulator plays (by its fields in a run,
    by clicks on its knob in Run live, with contact bounce if set), a servo
    that measures its pulses, turns at its speed and takes its running
    current meanwhile, NTC sensors, buzzers, and the 74HC595 for `shiftOut()`
    (`tests/digital.test.mjs`, `tests/mcu.test.mjs`, `tests/e2e/10g-parts.mjs`);
  - chips on a bus (`sim-chips.js`): DS18B20, INA219, ADS1115, MCP4725,
    PGA2311, PT2258 and MCP4131 read their pins bit by bit (1-Wire slots,
    I²C with read-back, SPI mode 0) and stamp what the sketch set into the
    circuit (a gain, a resistance, an output voltage) in DC, transient and
    AC; `SPI`, `OneWire`, `DallasTemperature`, `Adafruit_MCP4725`,
    `Adafruit_ADS1X15` and `Adafruit_INA219` are built in
    (`tests/chips.test.mjs`, `tests/e2e/10h-chips.mjs`);
  - infrared remote control (`sim-digital.js` "irrecv"): an IR receiver
    (VS1838B, TSOP38238, KY-022) and pinless remote handsets (21-key and
    17-key NEC, Samsung TV, Sony TV, a key of your own) whose frames the
    receiver's output plays edge by edge; a key is pressed at a set time in a
    run or clicked in Run live; the `IRremote` library (4.x `IrReceiver` and
    the old `IRrecv` / `decode_results`) decodes NEC, Samsung and Sony
    (`tests/ir.test.mjs`, `tests/e2e/10i-ir.mjs`);
  - the ACS712 Hall current sensor (±5, ±20, ±30 A): an isolated 1.2 mΩ
    path, a ratiometric output of half the supply plus 185, 100 or 66 mV
    per ampere limited 0.3 V inside the rails, the 1.7 kΩ and filter
    capacitor's bandwidth, a zero error to set; the two `ACS712.h`
    libraries (Rob Tillaart's and rkoptev's) are built in
    (`tests/acs712.test.mjs`, `tests/e2e/10j-acs712.mjs`);
  - TMC2208 / TMC2209 StepStick modules (3.355.0, `sim-chips.js` "TMC2208",
    "TMC2209"): step sizes by MS1/MS2, the current from the trimmer or a
    voltage on VREF, the standstill reduction to 17/32 (PDN), EN, INDEX and
    DIAG on a short (`tests/tmc.test.mjs`);
  - stepper motors (`sim-chips.js` "STEPPER", "A4988", "DRV8825"): the
    28BYJ-48 with its ULN2003 board, NEMA 17 motors, and the A4988 and
    DRV8825 STEP/DIR modules (translator, step sizes to 1/16 and 1/32,
    current limit, RST/SLP/EN); the coils are resistors and the rotor
    follows their field within its top speed and acceleration, so steps
    asked too fast are lost and counted; the `Stepper` and `AccelStepper`
    libraries are built in, the latter a port of 1.64 with its own ramps
    (`tests/stepper.test.mjs`, `tests/e2e/10k-stepper.mjs`);
  - DC motors, the L298N module and a motorised pot (`sim-chips.js`
    "MOTOR", "L298N"): a motor is its winding in series with a capacitor
    that stands for its inertia (its voltage is the back-EMF), with
    friction across it, so starting current, coasting, braking and PWM
    come out of the circuit; the L298N's bridges with their 1.2 V and
    0.9 Ω, brake and coast, enable jumpers and 5 V regulator; the pot's
    wipers move with its motor and its clutch slips at the ends; the
    `L298N` library is built in (`tests/motor.test.mjs`,
    `tests/e2e/10l-motor.mjs`);
  - motors and encoders (`sim-chips.js` "FAN", "BLDC", "ACMOTOR",
    "SOLENOID", "AS5600", the encoder in "MOTOR"): fans with tach and
    4-wire PWM, gear motors with Hall encoders, an optical encoder with
    index, the AS5600 angle sensor on I²C, BLDC motors with Hall sensors
    that turn only under a six-step driver, shaded-pole, capacitor-run and
    synchronous AC motors (a PSC motor hums without its capacitor), a
    solenoid, continuous-rotation servos, and more stepper and DC sizes,
    all from the makers' datasheets; shafts turn under Animate and the
    encoders turn by hand in Run live (`tests/motors2.test.mjs`,
    `tests/e2e/10zk-motors.mjs`);
  - motion sensors (`sim-chips.js` "MPU-6050", "MPU-9250", "ICM-20948",
    "LSM6DSO", "ADXL345", "QMC5883L", "HMC5883L", "BNO055"): accelerometers,
    gyroscopes and compasses on I²C at their datasheets' registers, reading
    a pose set on the part (heading, turning, pitch, roll) against 1 g and
    the Earth's field, turned by the wheel in Run live; asleep or powered
    down at start as the real chips are; the Adafruit libraries and
    QMC5883LCompass built in (`tests/imu.test.mjs`);
  - distance, line and motion sensors (`cad-components.js` SONARS,
    IRDISTS, LINESENS, PRESENCE; `sim-digital.js` sonar and presence;
    `sim-chips.js` "VL53L0X", "VL53L1X"): HC-SR04 family echo timing at
    the speed of sound, Sharp IR curves, TCRT5000/FC-51/QTR-8 reflective
    sensors over a chosen surface, PIR/microwave/radar motion modules with
    their hold and blind times, ToF rangers at their registers; the object
    moved by the wheel in Run live; NewPing, Ultrasonic, SharpIR,
    QTRSensors and the Pololu/Adafruit VL53 libraries built in
    (`tests/range.test.mjs`);
  - robot power (`cad-components.js` CHARGERS, DCDCS): Li-ion chargers
    (TP4056 with DW01A protection, MCP73831, IP5306) as CC/CV behavioural
    sources, averaged AC-DC modules HLK-PM01 and Mean Well IRM-05/IRM-10 and the isolated B0505S DC-DC (3.389.0), DC-DC modules (LM2596, MP1584, XL4015, MT3608,
    XL6009), LiPo packs (`tests/robotpower.test.mjs`);
  - motion boards (`sim-chips.js` "PCA9685", MOTOR opt.lim; `cad-components.js`
    LINACTS, PUMPS): the PCA9685 16-channel PWM/servo driver (prescale,
    auto-increment, sleep, full on/off, OE) with Adafruit_PWMServoDriver,
    linear actuators with limit switches and a feedback pot, centrifugal,
    diaphragm and peristaltic pumps, big servos (`tests/motion.test.mjs`);
  - brushless ESCs (`cad-components.js` "esc", ESCS; `sim-chips.js` "ESC" =
    the DRV10983 model with `opt.esc`): servo-pulse throttle, arming, signal
    loss, the 5 V BEC, burst-current and stall stops (`tests/esc.test.mjs`);
  - CD74HC4067 mux (`sim-chips.js` mux4067(): a g stamp SIG–channel picked by S3–S0) and
    MCP3008 ADC (mcp3008(): bitwise SPI with DOUT on the falling edges) with
    Adafruit_MCP3008 (`tests/muxadc.test.mjs`);
  - BME280/BMP280 (`sim-chips.js` bme280(): raw codes found by bisection through the data sheet's compensation,
    BigInt for the pressure) with Adafruit_BME280/BMP280; gas, soil and rain modules (`cad-components.js`
    "envmod", ENVMODS, envNet(): MQ curves ppm = a·(Rs/R0)^b as static resistors) (`tests/pressure.test.mjs`);
  - environment sensors (`sim-chips.js` dht(): the start pulse seen in onSample, the answer as timed pulls via
    tick/nextEvent read by the library's busy loop inside X(); bh1750(), aht20(), sht31() on I²C with the
    Sensirion CRC; the i2c helper's `busy(rd, t)` NACKs the address mid-measurement) with DHT, BH1750,
    Adafruit_AHTX0 and Adafruit_SHT31 (`tests/envsense.test.mjs`);
  - real-time clocks DS3231/DS1307 (`sim-chips.js` rtc(): time from the part's
    `time` field plus run time, BCD registers, alarms, square waves, lost battery)
    with RTClib; DateTime/TimeSpan operators compile to `$.L.op()` (`tests/rtc.test.mjs`);
  - I/O expanders MCP23017 and PCF8574/8574A (`sim-chips.js` mcp23017()/pcf8574():
    BANK = 0 registers, pull-ups, interrupts; quasi-bidirectional pins as a 30 kΩ weak
    high) with Adafruit_MCP23X17 and Rob Tillaart's PCF8574 (`tests/expanders.test.mjs`);
  - TF-Luna lidar (`sim-chips.js` "TFLUNA": 9-byte frames, commands, Amp
    threshold; in TOFS for the wheel) with the TFMPlus library; library methods
    take reference arguments ("ret/lo/hi/&0,1,2" in HEADERS) (`tests/tfluna.test.mjs`);
  - DFPlayer Mini (`sim-chips.js` "DFPLAYER": frames, ACKs, card boot, tracks as
    tones on internal sine nodes "_t0"… picked by the chip's stamps; part footprint
    DFPLAYER-16) with the DFRobotDFPlayerMini library (`mcu-libs.js`, its source's
    waits and ACK quirk) (`tests/dfplayer.test.mjs`);
  - serial modules (`sim-chips.js` "HC05", "NEO6M" with a bit-level 8N1
    `serial()` helper): HC-05 data and AT mode, NEO-6M NMEA bursts; the
    SoftwareSerial and TinyGPS++ libraries (`mcu-libs.js`), software ports
    8–15 played on their pins by `sim-digital.js` uartSync
    (`tests/serialmods.test.mjs`);
  - microphone and amplifier modules (`cad-components.js` "micmod" MICMODS,
    "ampmod" AMPMODS): MAX9814 with its AGC as B sources and a peak-detector
    node, MAX4466 with its gain-bandwidth pole, PAM8403 as four CLASSD halves
    (`tests/audiomod.test.mjs`);
  - power monitors, a fuel gauge and protection boards (`sim-chips.js`
    "INA226", "INA3221", "MAX17048", "BMS"; `cad-components.js` BMS_BOARDS):
    INA226 and INA3221 with conversion timing, alerts and power-valid,
    MAX17048 on the cell's open-circuit curve, 1S–4S boards that latch
    their MOSFETs off on over-/under-voltage and over-current and balance;
    Rob Tillaart's INA226, Adafruit_INA3221 and Adafruit_MAX1704X libraries
    built in (`tests/powermon.test.mjs`);
  - force, magnetic and touch sensors (`cad-components.js` LOADCELLS,
    FSRS, HALLS, REEDS, ENDSTOPS, TOUCHES; `sim-chips.js` "HX711"): load
    cell bridges read by the HX711 bit by bit (gains, power-down,
    settling), FSRs on Interlink's curve, Hall switches and linear Hall
    sensors, reed switches, end stops and the TTP223; the HX711 library
    built in (`tests/force.test.mjs`);
  - angle and touch controllers (`sim-chips.js` "AS5048B", "MPR121"):
    the AS5048B's 14-bit angle, zero, diagnostics, address pins and PWM,
    the MPR121's electrodes, baselines, thresholds and IRQ; the
    AMS_AS5048B and Adafruit_MPR121 libraries built in
    (`tests/angletouch.test.mjs`);
  - ready examples (Blink, Fade, Button, analogue input, fan control,
    soft-start relay, bias monitor, DC protection, frequency meter, timer
    tick, servo sweep, stepper motor, A4988 with AccelStepper, L298N with a DC motor, motorised pot, 74HC595, rotary encoder, IR remote control, NTC thermometer, ACS712 current, buzzer tune, DS18B20, PGA2311 volume, PT2258, MCP4131, INA219, MCP4725 with ADS1115, EEPROM start counter, ESP32 LEDC, DAC and timer, the
    UNO R4's DAC, the Pico's PWM, an ESP8266 button, LCD 16×2, I²C LCD B+
    meter, OLED level bar, ESP32 OLED with U8g2), offered for the boards
    they are written for,
    *Open sketch…* and *Save sketch* for `.ino` files;
  - the other analyses hold the pins as the sketch leaves them at its first
    wait in `loop()`; Checks compare pin currents, pin voltages, VIN and the
    USB current with the board's ratings.
  The sketch is interpreted (`mcu-sketch.js`: Arduino C/C++ with the chip's
  integer widths; no pointers, classes or sensor libraries yet; display libraries in
  `mcu-libs.js`)
  and tested by `tests/mcu.test.mjs`.
- **KiCad.** *Export KiCad project* (File menu) writes a ZIP for KiCad 7 or
  later: the schematic (each symbol as drawn here, dual valves as units of
  one symbol, a sheet per drawing frame), the board when its parts are
  placed, the net classes, custom rules for the clearance by voltage, and
  the symbol and footprint libraries. Pins carry their pads' numbers, so
  *Update PCB from Schematic* pairs the two. Checked with KiCad 7.0.11: on
  every example KiCad's netlist of the schematic joins exactly the pads the
  board joins, and its DRC agrees with the Board window's. A microcontroller
  board goes out under KiCad's own names where KiCad has it
  (`MCU_Module:Arduino_UNO_R3`, `Arduino_Nano_v3.x` on `Module:Arduino_Nano`,
  `RF_Module:ESP32-WROOM-32E`, the bare ATmega328P and ATtiny85 on
  `Package_DIP`), with KiCad's pad numbers, and its sketch is in the ZIP
  (`sketches/A1/A1.ino`).
- **Open KiCad project.** *File ▾ → Open KiCad project…* opens a KiCad
  schematic and its board as a circuit here: select the project's
  `.kicad_sch` sheets, its `.kicad_pcb` and `.kicad_pro` together, or a ZIP
  of the folder (KiCad 6 and later; a schematic or a board alone opens too).
  - Symbols the program has a part for become that part and simulate:
    passives, diodes, transistors (by their pin names), op-amps, the 555,
    connectors, and valves under any of their names (ECC83 = 12AX7 = 6Н2П).
    Everything else is kept as KiCad draws it, an *Imported part*: wired on
    the sheet and the board, in the BOM, left out of the simulation.
  - A board of KiCad's own library (`MCU_Module:Arduino_UNO_R3`,
    `Arduino_Leonardo`, `Arduino_Nano_v3.x`, `WeMos_D1_mini`,
    `RF_Module:ESP32-WROOM-32E`, `ATmega328P-P`, `ATtiny85-20P`) becomes the
    app's board, ready for a sketch, each wired pin joined to KiCad's wire by
    a net label; on the board its footprint is the app's own again.
  - Nets are KiCad's: junctions, local, global and hierarchical labels,
    power symbols, hierarchical sheets (a sheet each), buses by name. On 13
    of KiCad's 14 demo projects the nets equal KiCad's own netlist pin for
    pin (`tests/kicad-oracle.mjs`, with kicad-cli); the one that differs
    has wires drawn on top of each other, which the list points out.
  - The board comes with its outline, footprints as the file has them,
    tracks, vias, pours, keep-outs, holes and texts (top and bottom copper);
    its rules are set from the layout.
  - A project this program exported comes back as it was. A list says what
    came over and what to check.
- **Open LTspice schematic.** *File ▾ → Open LTspice schematic…* opens an
  LTspice `.asc` as a circuit here (with its own `.asy` symbols and model
  files picked with it, if it has any).
  - Resistors, capacitors, inductors, diodes, transistors, MOSFETs, JFETs
    and DC / SINE / PULSE / PWL / EXP sources become the program's parts and
    simulate; a `.model` or `.subckt` written in the schematic is used as
    written (a SPICE part). LTspice's own ICs and controlled sources are kept
    as boxes with their pins: wired, on the board, not simulated.
  - Ground is ground, other flags net labels; comments and SPICE commands go
    on the sheet as text. `.param` values are worked out (a `.step`ped one
    takes its first value); a part with no model gets LTspice's default one.
  - Checked against LTspice itself (`scripts/ltspice-oracle.sh`, LTspice under
    Wine): on 193 public schematics the nets equal LTspice's own netlist in
    163 of the 164 it netlists, and the DC operating point matches pin for pin
    in 37 of 53 simulated by both; the rest differ by models the app lacks.
- **Noise and hum.** *Analyze ▾ → Noise and hum* opens the *Noise* tab under
  the schematic: what the amplifier puts out with no signal:
  - thermal, tube (2.5/gm, pentode partition, 1/f), shot and FET channel
    noise carried to the output; flat and A-weighted over 20 Hz – 20 kHz,
    the input noise, a density chart and each part's share;
  - the supply's ripple at the output (every harmonic of the mains, from the
    steady state with the generators quiet, named after its mains source,
    e.g. "From G1 (230 V 50 Hz mains)") and an estimate of AC heater hum
    (one side grounded, centre-tapped or DC);
  - the signal-to-noise ratio in dB(A), noise and hum together, re 1 W.
- **RF analysis (3.361.0).** *Analyze ▾ → RF analysis* opens the *RF* tab:
  the S-parameters between the circuit's **RF ports** (*Sources › RF port*,
  numbered 1, 2, 3…, each a matched termination of its own Z0, 50 Ω by
  default), linearised at the operating point and swept log or linear up to
  100 GHz. *Show* draws |Sij| in dB or degrees, return loss and VSWR, the
  impedance into each port, group delay, stability (Rollett K, Edwards–Sinsky
  µ) with MAG or MSG, and the noise figure from port 1 to port 2 (290 K, the
  load's own noise excluded: a passive network's NF is 1/G_A). A click on the
  chart moves the marker; cards and tables show every value there. *Export ▾*
  writes Touchstone 1.1 (.s1p … .sNp, MA/DB/RI) or CSV; the SPICE export
  writes ports as ngspice port sources for its `sp` analysis. In the transient
  a port that drives is a sine of its available power in dBm behind Z0.
  Checked against closed forms and against ngspice's `sp` and `noise` on six
  networks within 0.01 dB (`tests/rf.test.mjs`, `tests/rf-ngspice.mjs`).
- **Smith chart, matching and S-parameter blocks (3.362.0).** *Show → Smith
  chart* draws each port's Sii on the impedance grid with the marker. Under
  the tables the *matching network* designer gives the L-networks (one series,
  one shunt L or C) that match the impedance into a port at the marker to a
  resistance, rounded to E24 with the return loss they still give; *Show*
  draws the path on the chart, *Place* puts the parts on the sheet, wired.
  The **S-parameter block** (*Sources › RF*) plays a Touchstone file (.s1p …
  .s4p) in the RF analysis and AC runs, its noise from the file's noise
  parameters or, for passive data, from its loss; open at DC.
- **Large-signal RF tests (3.395.0).** The RF tab's *Test* menu runs four
  tests on the transient, the RF ports set to the test's frequencies and
  powers and the output read in dBm over whole periods once the bias has
  settled: a **power sweep** (Pout, gain and harmonics against Pin, P1dB in and
  out), a **two-tone** test (IM3, IM5, OIP3/IIP3 from the slopes of two
  levels), a **mixer** test (conversion gain, LO and RF leakage at the IF
  port) and an **oscillator** test (start-up time, frequency, amplitude,
  harmonics, pulling with the supply, and Leeson's phase noise from the loaded
  Q). The spectrum analyzer reads dBm into 50 or 75 Ω. Checked against closed
  forms in `tests/rflarge.test.mjs` (tanh P1dB, cubic IIP3, ideal multiplier,
  Colpitts frequency).
- **Routed RF tracks in the simulation (3.397.0).** Tick *Board lines* in the
  RF tab: each RF-class net routed between two pads becomes a lossless line of
  its routed length and calculated Z₀/εeff (length-weighted), in S-parameter,
  AC, transient and large-signal runs; the tab lists the lines used and the
  nets skipped. Track menu *Mitre its corners (RF)* cuts each bend by
  0.57·w·tan(θ/2) (`tests/e2e/10zo-rf-board.mjs`, `tests/rfboard.test.mjs`).
- **RF board lines (3.396.0).** The impedance calculator does coplanar
  waveguide, CPWG and CPW (Ghione–Naldi conformal mapping with strip
  thickness, as KiCad's calculator; within 2 % of a 2D field solve,
  `scripts/cpw-field-solve.mjs`). A net class of your own can be an **RF
  class** with a Z₀ and a line type: its width follows the Z₀ on the top
  layer, its clearance is the CPW gap to the pour, and a check reports its
  tracks more than 10 % off. *Via fence along it* (track menu) puts ground vias
  on both sides every λ/20 or 2.5 mm, skipping places a clearance forbids
  (`tests/rfboard.test.mjs`).
- **Antennas (3.438.0).** *Passive › Antennas*: matched 50 Ω, tuned from its
  data (a 2.45 GHz chip antenna built in), quarter-wave whip, dipole, folded
  dipole, short whip, air loop and ferrite rod, each an equivalent circuit whose
  impedance follows frequency. The inspector gives VSWR, power, EIRP, field
  strength and the strongest harmonic; as a receiving antenna it brings in a
  station of a given field strength, with AM or FM in the transient
  (`tests/antenna.test.mjs`).
- **RF passives (3.365.0).** *Passive › RF*: RF inductors and chokes (L, Q,
  self-resonance), air-core coils (Wheeler, Medhurst) and coils on Amidon
  toroids (AL·N², iron powder or ferrite), trimmer capacitors, and coax cable
  (RG-58/174/316/6 or ideal) as a lossy line whose loss and noise are exact in
  AC and the RF analysis. Crystals are Butterworth–Van Dyke models; capacitors
  take ESR and ESL.
- **RF transformers, ceramic filters, RF connectors (3.370.0).** 1:1 and 1:4
  RF transformers and baluns (T1-1/T4-1 class, FT37-43 hand-wound) with their
  band from magnetising and leakage inductance; 10.7 MHz and 455 kHz ceramic IF
  filters; SMA, BNC, F and U.FL connectors with board footprints and 3D bodies.
- **RF semiconductors (3.385.0).** *Semiconductors › RF semiconductors*: RF
  BJTs with their transit time, so |h21| falls to 1 at the datasheet fT
  (BFR92A, BFR93A, BF199, 2N3866, 2N5109, 2SC3357), the 2N4416 JFET,
  dual-gate MOSFETs (BF998, BF961, KP327) with gate 2 for AGC, varactors
  (BB910, BB112, KV1236) whose capacitance follows the reverse voltage, a PIN
  diode (BAR64-03W) whose RF resistance follows its DC current, and RF
  Schottky detector diodes (BAT15-03W, HSMS-2850). New footprints SOT-89,
  SOD-323, SOT-143.
- **RF ICs (3.388.0).** *Integrated circuits › RF ICs*: SA612A/NE602A mixer
  and oscillator (17 dB conversion gain, internal bias), the ADE-1 diode-ring
  mixer, MMIC gain blocks ERA-3, MAR-6 and PGA-103 (gain against frequency,
  noise figure and P1dB from the data sheets) and the AD8307 log detector
  (25 mV/dB). Mixing shows in a Transient run.
- **Si4735 receiver (3.394.0).** The AM/FM/shortwave Si4735 module driven by
  PU2CLR's SI4735 library: command by command, tune, seek, RSSI, volume.
- **Radio receivers (3.393.0).** The TA7642 one-chip AM receiver (its
  detected audio and AGC from the Toshiba sheet), and the TEA5767 and RDA5807M
  FM radio modules a sketch tunes (TEA5767Radio and PU2CLR's RDA5807
  libraries): the station on the part's own list plays its tone on LOUT/ROUT.
- **RF synthesisers (3.392.0).** Bus chips a sketch programs: the Si5351A
  clock generator (I²C, Etherkit's si5351 library), the AD9850 DDS (F4GOJ's
  AD9850 library) and the ADF4351 PLL synthesiser (SPI). Their outputs run at
  the frequency the registers set, in a Transient run.
- **SPICE.** *Export SPICE netlist* writes an LTspice netlist: tubes as
  behavioural sources with the same equations the simulator uses, transistors
  as Q and M elements with their `.model` lines. A microcontroller board:
  SPICE cannot run a sketch, so each wired pin is written as what it did in
  the last *Analyze ▾ Transient* run, an output as a PWL source of its level
  behind its output resistance (fed from the board's supply), an input as its
  load, with the board's USB supply, regulators and protection diodes beside
  them; with no transient run the pins are as after `setup()`. A comment at
  the board and a line above the netlist say which. Twelve circuits run in
  ngspice like this and follow the app's transient within 25 mV on every net
  (field test 27).

## Instruments

| Curve tracer | Oscilloscope |
|---|---|
| ![Curve tracer: 12AX7 plate curves with the circuit's operating point and its one-cycle load line](docs/curve-tracer.png) | ![Oscilloscope: both 12AX7 plates, with time and volt axes for each channel](docs/oscilloscope.png) |

![Spectrum analyzer on a logarithmic frequency axis with the harmonic table](docs/spectrum.png)

- **Curve tracer.** Select a tube or a transistor in the schematic to see its
  curves (transistors: IC–VCE, IC–VBE and hFE–IC, or ID–VDS, ID–VGS and gm–ID,
  from the simulator's own BJT, MOSFET and JFET models, germanium too) with:
  - the operating point;
  - the curve at the circuit's bias;
  - the simulated load line: the last whole cycle of the signal, an ellipse
    when the load is reactive, with arrows for the direction;
  - Pa max and 70 % Pa (a transistor's Ptot and its voltage and current ratings);
  - dissipation, swing, gain and THD at the plate.

  It also has the tube library with socket pinouts, the Koren parameters, an
  LTspice `.subckt` export, and a fitter for your own measured curves.
- **Reference traces** in all three instruments below: *Keep as reference*
  keeps what the screen shows (dimmed, up to four per instrument, kept in the
  browser) to compare after a change; *Load measured…* draws a measurement
  under the simulation (REW `.txt`/`.frd` export or CSV: frequency, dB,
  phase; or time, volts); *Save CSV* writes the screen to a file. The Bode
  table gives the largest difference from each reference in the audio band,
  the spectrum's harmonic table a *Ref* column.
- **Oscilloscope.**
  - Two channels, DC or AC coupled, with 10× (10 MΩ) or 1× (1 MΩ) probes
    that load the circuit like real ones.
  - Auto volts/div with offset; the timebase locks to the measured frequency;
    edge trigger; X-Y mode.
  - Scale labels on every axis: time below, CH1's volts on the left, CH2's on
    the right. They sit on round values and follow zoom and position.
  - Readouts in Vpp, Vrms, dBV and DC, with the CH1/CH2 gain and phase.
  - Channels with no probe wired are greyed out.
  - *Power-on* shows the switch-on transient with an overview strip of the
    whole record (a tick at each event), the cathodes warming up, capacitor
    ratings, time presets 1–4, *Log time* and a clickable power-on report.
- **Spectrum analyzer.**
  - The FFT is computed over a whole number of cycles, so there is no
    windowing error.
  - A harmonic table up to H10 with THD.
  - Other components (hum, intermodulation) in dBc and dBV.
  - Levels in dBc or dBV.
  - A linear or **logarithmic** frequency axis: on the log axis, 50/100 Hz
    ripple and the audio harmonics read in one view.
- **Bode plotter.** The frequency response at a scope part's channels, from
  1 Hz to 1 MHz:
  - gain in dB (re the generator, or re 1 kHz) and phase, for CH1, CH2, or
    the gain between them (CH2 ÷ CH1, one stage of a chain);
  - the gain and phase at 1 kHz, the −3 dB points either side of it, the
    level at 20 Hz and 20 kHz, and any peak above the 1 kHz gain (an output
    transformer's leakage resonance, a feedback loop short of stability);
  - markers A and B, and wheel zoom on the frequency axis;
  - *Loop gain* mode: the gain around a feedback loop broken at a part (the
    feedback resistor is found and offered first), by Middlebrook's double
    injection, with the unity-gain frequency, phase margin and gain margin
    at both the high and the low end, and a verdict (stable, ringing, will
    oscillate, positive feedback).

  It is the small-signal response: the generator chosen drives the circuit,
  linearized at its idle operating point (signal off; a mains-fed supply at
  its averaged steady state). It reruns after every simulation while the
  window is open.
- **Markers.** Click any graph to place markers A and B:
  - time and voltage with ΔT and ΔV on the scope;
  - frequency and level on the analyzer;
  - Vg, dissipation, gm, rp and µ at a point of the plate curves, with the
    load line through two points.
- **Mouse zoom.** On every graph:
  - the wheel zooms at the pointer (time/div on the scope, the frequency axis
    on the analyzer, both axes on the curves);
  - Ctrl+wheel zooms the vertical axis;
  - right-drag or Shift+drag moves the view.

The windows talk to each other in the browser. The CAD broadcasts each result,
and the instruments only listen, so you can arrange them on several monitors.

## Board Design

![Board Design: two 12AX7 stages placed on a 140 × 84 mm board with rounded corners and four M3 holes, the ratsnest still to route, layers and rules on the right](docs/board.png)

*Board* at the left of the toolbar (or Alt+B) opens the PCB layout of the circuit; *Schematic* in the Board window goes back. The board takes its
parts and connections from the schematic, and the CAD saves the layout inside
the circuit file, so one file holds both.

- **Footprints**: every part has a through-hole footprint, chosen from its
  values, as valve amplifiers are built:
  - resistors by power rating (10.16 mm lead spacing at ¼ W up to 50.8 mm at
    20 W);
  - capacitors: film boxes by value, ceramic disc / silver mica for the
    small values, axial film;
  - electrolytics: radial by size, snap-in cans (Ø22–35 mm) and axial cans;
  - diodes and zeners from DO-35 to DO-201AD, SiC diodes in TO-220-2, bridge
    rectifiers in DIP-4, round WOB, inline SIL-4, GBU and KBU, 3 and 5 mm LEDs;
  - fuse clips for 5 × 20 and 6.3 × 32 mm cartridges and TR5 fuses, varistor and
    inrush-thermistor discs;
  - connectors: Neutrik 6.35 mm jacks, terminal blocks, 2.54 mm pin headers,
    Faston tabs, Amass XT30 / XT60 / XT90 power connectors (right-angle and
    vertical, plated mounting tabs, 3D housing from the spec sheets) and Molex
    KK 254, Mini-Fit Jr., Micro-Fit 3.0, KK 396, PicoBlade, SL, Mega-Fit,
    Ultra-Fit, Milli-Grid and C-Grid III headers (every pin count, vertical and right-angle, Ultra-Fit
    vertical only; pads, pegs, outlines and heights
    checked against Molex's sales drawings; Mini-Fit Jr. derated by pin count);
  - transistors in TO-92 (1.07 × 1.5 mm oval pads, 0.7 mm
    holes: a 0.185 mm ring JLCPCB makes on 2 layers), TO-18, TO-126,
    TO-220, TO-247, TO-3P and TO-264 with each part's own pin order (pinouts
    that differ between makers are flagged); TO-3 power transistors get three
    wire pads, as the can sits on the chassis heatsink;
  - pots (9, 16 and 24 mm) and a 3296W trimmer;
  - real tube sockets (B9A noval, B7G, Magnoval, octal, UX4 with its pins on a
    16.25 mm circle, as real UX4 sockets), drawn from the
    component side; both sections of a dual tube share one socket, each on
    its own pins; a valve with its anode on a top cap gets a "cap" pad for
    the lead to it, and the suppressor grid joins the cathode (a
    triode-connected pentode's screen its anode); valves on bases with no
    board socket here (wire-lead subminiatures, nuvistors, 211, 845, ГМ-70,
    ГУ-50, 6С33С) go on wire pads to a chassis socket;
  - GoodComponent's real sockets (88 of them, for every base the tube library
    uses): pick one in the tube's *Tube socket* field (a dual valve's sections
    share it). The 21 PCB-mount ones with a
    published drawing get their own footprint (tails on the drawing's circle,
    flange screw holes, outline) and 3D model (body, flange, shield); a
    chassis or panel socket puts the valve on wire pads. The BOM lists the
    socket's item number with a link to its shop page; Soviet sockets too (29
    from tec.org.ru: ПЛК9-2П, ПЛК7-1П and ПЛК8-ПО with footprints and 3D from
    the shop's drawings, the rest chassis-mount);
  - a valve's *Tube shield* (B9A / B7G, the standard heights), *Retainer*
    (spring or clamp ring) and *Top cap* connector (1/4" or 9/16"): BOM lines
    after the parts and bodies in the 3D view;
  - board-mount EI transformers and chokes (EI30 to EI96, primary on one
    side, secondary on the other), with pins named as in the schematic;
  - toggle switches (SPDT, DPDT for a two-section switch), screw terminals
    (5.08 mm, 7.5 mm for mains), RCA, 3.5 mm and 6.35 mm jacks;
  - op-amps and the NE555 in DIP-8 and DIP-14; the amplifiers of a dual or
    quad (U1.1 … U1.4) share one package, each on its maker's pins;
  - JFETs in TO-92, regulators in TO-220 or TO-92 and the TL431 in TO-92,
    each with its maker's pin order.

  Dimensions are typical: check them against the part you buy. Parts that
  live on the chassis (transformers, chokes, speaker, pots) can instead get
  wire pads or a screw terminal.
  Every part's footprint can be changed in the inspector.
- **Standing resistors.** An axial resistor can stand up: *Mounting*
  (Horizontal | Vertical) in the inspector, or Shift+V. The lead spacing
  (max(D + d + 2R, the least the pads allow)), the silkscreen (a circle round
  pad 1, a pin 1 notch, the hairpin lead), a courtyard that grows with the
  height for a 5° lean and the height L + R + 2d all come from the body and
  lead sizes; the track ends on its pads follow. Set an enclosure height in
  Design rules and the check reports a part taller than it; the 3D view and
  STEP show the folded lead.
- **Raised parts.** A lying axial resistor or diode has *Height above
  board (mm)* in the inspector (0.4 mm usual, up to 15 mm). Raise a hot
  resistor 5–10 mm on its leads and air flows under it: the thermal map, the
  3D view, STEP and the enclosure height check follow. Example 07's 1 W
  cathode resistors R13/R14 sit 6 mm up.
- **SMD versions.** Tick *SMD* in the inspector to switch a part to its
  surface-mount footprint, or a whole selection at once (each part that has
  one):
  - resistors 0603–2512 chips by power, capacitors 0603–2220 chips by value,
    electrolytics V-chip cans up to Ø18 mm;
  - signal diodes SOD-123, SOD-323 or MiniMELF, rectifiers and zeners SMA,
    SMB or SMC, LEDs 0805 or 1206;
  - small transistors SOT-23 (or SOT-89), TO-126 parts SOT-223 or DPAK,
    TO-220 parts D²PAK or DPAK; the NE555 and op-amps SOIC-8 or SOIC-14; a
    trimmer TC33; JFETs SOT-23 (D-S-G); regulators SOT-223, DPAK, D²PAK or
    SOT-89 (the tab on the pin the maker puts there); the TL431 SOT-23 or
    SOT-89.

  Valves, transformers, panel pots, jacks and big power transistors stay
  through-hole (the checkbox is greyed for them). SMD pads sit on the copper
  of the part's side only, with no hole: the ratsnest, the rule check, pours,
  Auto-route and manual routing all follow that (a track ending on an SMD pad
  on the other side asks for a via first). The 3D view, the part preview and
  STEP show the SMD bodies.
- **Placement.** New parts wait in a row below the board. Drag them on, or
  *Place all on the board*: each part goes where it sits in the schematic
  (the schematic's extent mapped onto the board), big parts first, each in the
  free spot nearest its place, electrolytics 10 mm from hot parts, so the
  signal runs across the board as across the sheet; then the parts spread
  into the room the board has, held near those places. Output and power
  transformers and filter chokes get wire pads by default (chassis-mounted). <kbd>Space</kbd> rotates,
  <kbd>M</kbd> moves a part to the bottom side. When the schematic changes, a
  banner offers the update; placed parts keep their spot.
- **Routing.** <kbd>X</kbd>: click a pad, click the corners (45° bends), end on
  a pad of the same net. <kbd>V</kbd> changes layer with a via. The track width
  comes from the net's class. The ratsnest shows what is still to route.
  The route goes on from its own vias; <kbd>Esc</kbd> right after <kbd>V</kbd>
  removes the via unless it already joins copper on the new layer.
  - While routing, a halo shows the clearance the net's class needs. It turns
    red, and the click is refused, when the next segment would come too close
    to another net's copper or a mounting hole (<kbd>Shift</kbd>+click places
    it anyway).
  - **Push and shove** (*Route ▾ → Push and shove*, <kbd>Shift</kbd>+<kbd>X</kbd>,
    on by default): other nets' tracks in the way step aside by just the
    clearance they lack, with 45° jogs, and push the next ones in turn. Pads,
    vias, holes, keep-outs, locked tracks and track ends stay put; if a push
    needs them to move, nothing moves and the status line says why.
    <kbd>Backspace</kbd> puts pushed tracks back.
  - A track entering a tube pin may pass the socket's other pins as closely as
    the pin itself does: the socket's own pin spacing is a limit no layout can
    beat.
- **Impedance, pairs, lengths.** *Board ▾ → Impedance calculator…*: Z₀ and
  Zdiff of a track or pair on each layer from the stack (εr and each
  dielectric's thickness in Board setup), or the width and gap for a target.
  *Design rules* gets differential pairs (width, gap, skew) and length groups
  (tolerance, target); the check reports skew and short nets, and a track's
  right-click menu routes a pair's partner alongside or adds a meander that
  makes up the missing length. The KiCad export writes them as custom rules.
- **Auto-route** routes the open connections with the board's own grid
  router, in the browser; no server is needed. Ticked in *Route ▾ →
  Freerouting…*, [Freerouting](https://www.freerouting.app) (free, GPL-3)
  routes first and the grid router finishes what it leaves. Freerouting runs
  on this site's server, your own computer, or another one on your network.
  The grid router's search runs as WebAssembly compiled from Rust
  (`wasm/router`, built into `board-router.wasm`): the same routes as its
  JavaScript twin, which takes over where WebAssembly is missing, and about
  1.2x quicker over a whole route (1.7x for the search itself).
  - Start its API server with Java 25 and `freerouting.jar`:

    ```sh
    java -jar freerouting.jar --gui.enabled=false --api_server.enabled=true \
      --api_server.authentication.enabled=false \
      --api_server.cors_origins=https://aerocat.tech
    ```

    or with its Docker image (it then has to listen on all addresses):

    ```sh
    docker run -d --name freerouting --restart unless-stopped -p 37864:37864 \
      ghcr.io/freerouting/freerouting:latest java -jar /app/freerouting-executable.jar \
      --gui.enabled=false --api_server.enabled=true \
      --api_server.endpoints=http://0.0.0.0:37864 \
      --api_server.authentication.enabled=false \
      --api_server.cors_origins=https://aerocat.tech
    ```

    `cors_origins` must name the address the CAD is opened from (use your
    own when you run it locally); without it Freerouting answers but the
    browser keeps the page out. `authentication.enabled=false` turns off its
    API key.
  - Your own Freerouting answers at `http://127.0.0.1:37864` by default
    (until it answers, Auto-route uses the grid router alone). *Route ▾ → Freerouting…* sets another address
    (a PC or server on your network: its IP, and `:port` if not 37864), tests
    it, and shows both start commands ready to copy. When it does not answer,
    the dialog says why: Freerouting runs but was started without this page's
    address in `cors_origins`, something else answers there, it wants an API
    key, or nothing answers.
  - An https page calling a plain http address on another computer: Chrome,
    Vivaldi and other Chromium browsers ask once to allow access to the local
    network; allow it. If the browser refuses, an SSH tunnel makes it local:
    `ssh -N -L 37864:127.0.0.1:37864 user@that-pc`, then use the default
    address.
  - The board goes out with its design rules: each net's track width (its
    class, or its DC current) and the clearance between every two nets, by
    voltage too. Pour nets, and GND with star grounding, are left to the
    pour. A pad crowded by its footprint's neighbours first gets a short
    straight lead to where the full clearance holds.
  - Before routing it clears copper left from where the parts used to be:
    loose ends, copper reaching no pad or joining two nets, tracks breaking a
    clearance. Those connections are routed afresh; locked copper stays.
  - What it cannot route within the rules stays in the ratsnest, and one
    <kbd>Ctrl</kbd>+<kbd>Z</kbd> takes the whole run back. The Gubin board
    (07), routed from scratch, gets 46 of its 59 connections in about 7 s,
    with no rule violations.
  - By hand: *Export ▾ → Freerouting design (DSN)*, route it in
    Freerouting's window or `java -jar freerouting.jar -de board.dsn -do
    board.ses`, then *Route ▾ → Import routes (SES)…*.
- **Finish routing** (*Route ▾*; Route & nudge before 3.131), for when
  Auto-route can't fit everything and you want to keep your layout.
  It routes, then, while connections are left, moves the unlocked parts near
  them a little and routes again, for up to 5 rounds. A round that doesn't help
  is undone. The moves come from simulated annealing on wire length, ratsnest
  crossings, crowding (RUDY wire density) and how far parts go. Every move keeps
  the design rules: the outline, courtyards, mounting holes, keep-outs, the
  heat gap and clearance by voltage. Locked parts, valves, transformers,
  controls and connectors never move. Parts and tracks that wall in a pin
  (found by a max-flow escape check) move or come up too. The nets that
  failed are routed first in each round, and what Freerouting leaves is tried
  once more on a grid (Lee's maze search), kept only if it keeps every rule,
  then exactly: a small window round each leftover becomes a SAT problem
  (one connection per cell, clearances between nets) solved in the page,
  which may take up and relay the tracks walling it in.
  Last, it spreads the movable parts over the whole board (wire length
  against an electrostatic density of their area, shut-in parts counted
  bigger), puts each on the nearest legal grid place and routes afresh,
  keeping that only if it is better. The status line lists what moved, and
  <kbd>Ctrl</kbd>+<kbd>Z</kbd> takes the whole run back. On example 07 routed
  from scratch, it leaves 6 connections open.
- **Design from scratch** (*Route ▾*; Rearrange board before 3.131): an
  automatic layout. Every unlocked part except the panel ones comes off and
  goes back, valves and transformers too. Nine layouts are made in a
  background worker: from the schematic's places, spread over the board
  (valves and high-voltage parts counted bigger), with each part's quarter turn
  chosen as it goes for the shortest wiring and fewest net crossings (as the
  Cypress PCB placer does), then polished by annealing. Each is scored
  without routing (shut-in pins, ratsnest crossings with high-voltage nets
  counted triple, ratsnest length); the best of each kind, three in all, are
  routed, the best routed one stays (the old layout included), and Finish
  routing's rounds work on what is left. The outline, holes, keep-outs,
  locked parts and locked copper hold throughout. A progress bar in the status
  line shows the step and the time so far. With processor cores to spare the
  layouts are made side by side and the routing of each layout picked starts
  ahead of its turn, on up to three more workers: the same board in less than
  half the time.
- **Stitching vias**: a GND pad the pour cannot reach (shut in by other
  copper or a high-voltage pin's clearance) gets a short track on the other
  layer and a via down into the pour, tried nearest first and kept only if it
  joins without a new rule violation. Routing does this by itself.
- **Tidy tracks** is automatic: after each Auto-route, Finish routing and
  Design from scratch pass the unlocked tracks are pulled tight (grid-finisher
  staircases and detours become straight and 45° runs wherever every clearance
  still holds).
- **Unroute** (*Route ▾*) removes every track and via, to route again
  from scratch. Locked tracks and vias stay; <kbd>Ctrl</kbd>+<kbd>Z</kbd>
  brings them all back.
- **Several at once:** drag a box over empty space to select what lies inside
  it (left to right) or what it touches (right to left); <kbd>Shift</kbd>+click
  or <kbd>Ctrl</kbd>+click adds or removes single things, <kbd>Shift</kbd>+drag
  copies the selected tracks, vias, holes and texts. Drag any selected item and everything
  selected moves. <kbd>Space</kbd> turns the group 90° about its middle, the
  arrows nudge it one grid step (<kbd>Shift</kbd>: ten). The inspector aligns
  the selected parts (left, centre, right, top, middle, bottom) or spreads
  them evenly.
- **Locking:** <kbd>L</kbd> locks the selection (parts, tracks, vias, texts,
  holes, pours, keep-outs). Locked things cannot be dragged, nudged, turned or
  deleted, and show a padlock. The mounting holes from Board setup come
  locked.
- **Keep-out areas** (*Keep-out*, <kbd>K</kbd>): on either or both copper
  layers, forbidding tracks, vias, copper pour and, if you choose, parts. Use
  them under a power transformer, round the mains entry or along heater
  wiring. Routing refuses to enter them, pours leave them empty, and the check
  reports anything inside.
- **Editing tracks:** drag a segment sideways and its neighbours follow (a 45°
  corner stays 45°; a track's end gets a jog). <kbd>U</kbd> selects the whole
  connected track, so <kbd>Del</kbd> removes it or the inspector sets its
  width. <kbd>Shift</kbd>+click adds tracks to the selection. Deleting one
  track of a route takes the copper of that route it leaves hanging (stubs
  and vias touching nothing) with it, up to the pads, a pour or copper still
  in use; locked copper stays.
- **Copper pours** (*Pour*, or *+ GND plane* / *+ GND pour round the parts* in
  the board inspector, or *+ GND pour round these parts* for a selection):
  - click its outline or its copper to select it (Del deletes it); it is a
    shape you edit: drag a corner, drag the **+** in the middle of
    an edge to add a corner, double-click a corner to remove it, drag its
    outline or inside it to move it; the copper refills as you drag. Its
    inspector reshapes it round the parts or over the whole board, and the
    board outline (round corners too) cuts it;
  - the pour keeps each other net's clearance (by its class and by voltage),
    the edge clearance and the mounting holes clear, so it shorts nothing;
  - its net's pads join through thermal reliefs (or solidly), its tracks and
    vias solidly; a via dropped in a pour takes its net (stitching);
  - pieces that reach nothing (islands) are removed, and the ratsnest counts
    only what the pour really joins.
- **Nets** tab: every net with its class, its DC current, what is left to
  route, and its track length. Click a net (or point and press <kbd>`</kbd>) to highlight it and dim
  everything else.
- **Cross-probing:** a part picked on the board is selected in the schematic,
  and a part selected in the schematic is selected (and shown) on the board.
  A net highlighted on the board selects its wires in the schematic, and wires
  of one net selected in the schematic light that net up on the board.
- **Comfort:** a card at the pointer for pads, parts, tracks and vias (net,
  class, voltage, current) and, while routing, for the route (net, width,
  layer, length); <kbd>W</kbd> steps the width while routing; a right-click
  menu for what is under the pointer; <kbd>+</kbd> / <kbd>−</kbd>, a zoom bar
  and <kbd>Z</kbd> (zoom to the selection); <kbd>Ctrl</kbd>+<kbd>F</kbd> finds
  a part or net; <kbd>\\</kbd> hides the side panels; the checks and layers
  fold away; values never cover references.
- **Mounting holes** are not plated (NPTH) or plated (PTH): a plated one has a
  copper ring on both sides (Ø 6 mm round an M3 hole by default) and may
  take a net, GND for a grounded chassis screw, which a pour of that net joins.
- **Board outline sketch** (Construct ▾ → Board outline sketch…, Board setup,
  or a double-click on the board's edge): the board can be any shape. Its
  edge is drawn as a 2D sketch of lines and arcs, with circles, rectangles,
  regular polygons, slots and fillets as tools (<kbd>L</kbd> <kbd>A</kbd>
  <kbd>C</kbd> <kbd>R</kbd> <kbd>P</kbd> <kbd>O</kbd> <kbd>F</kbd>); a closed
  shape inside the edge is a cut-out. Sizes are typed by the pointer
  (length and angle, Ø, W H, R, N, X Y); points snap to the sketch's ends,
  middles and centres and to everything on the board. Ends drag (the corner's
  lines follow), an arc bends by its middle mark, a line splits on a
  double-click, and the selected line, arc or circle has its numbers in the
  bar. Finish checks the sketch (closed, not crossing, cut-outs inside) and
  makes it the outline; Cancel leaves the board as it was. The design-rule
  check, copper pours, the grid router and Freerouting, the silkscreen, the
  3D view, STEP (arcs as cylinders), the Gerber Edge_Cuts file (a closed
  contour for the edge and for each cut-out), PDF, SVG and KiCad export and
  import all follow the shape. Board setup also offers a round board by its
  diameter.
- **Construction geometry** (Construct ▾) for placing mounting holes
  exactly: dashed construction lines (<kbd>C</kbd>: two points or one and an
  angle), offsets of a board edge, the whole outline or a construction line
  (<kbd>O</kbd>), circles and arcs round holes and pads (<kbd>Shift</kbd>+<kbd>C</kbd>),
  reference points (<kbd>Shift</kbd>+<kbd>P</kbd>), linear and polar arrays.
  Clicks snap to crossings, centres, quarter points, midpoints, ends and
  tangent points (each kind can be turned off); digits typed while a tool is
  on go into a box by the pointer (θ, d, R, Δx Δy Ø). Everything stays tied
  to what it was drawn from, so resizing the board or moving a hole or part
  moves the construction and the holes placed on it; Detach makes them plain
  coordinates. The hole tool ties a hole to the point it snaps to, Δx Δy from
  a hole, pad or corner; holes go on every point of an array at once. Show,
  lock and clear are in the menu. It is saved with the board and never
  exported. Holes take a tolerance and a counterbore or countersink (listed
  in the Gerber ZIP's README), and a design rule keeps a hole's wall 1 mm
  from the board edge.
- **Driving dimensions** (the Dimension toolbar button, <kbd>D</kbd>; works like
  SolidWorks Smart Dimension: the Modify box pops up on the value, the tool stays
  on, drag a value to move it, click or double-click it to change it):
  place any part (by its origin or a pad), hole, via, text or keep-out by its
  distance from a board edge or corner or from anything else, as in a 2D
  sketcher. Click two things, place the dimension (horizontal, vertical or
  aligned; or a point to a line), type the value: the second one moves, its
  tracks following, and they stay that far apart when either is dragged.
  The board's outline is driven too: two edges give the board's width or
  height, an edge its length, an arc or circle of a sketched outline its radius
  or diameter (the edge picked second moves; lines keep their direction).
  Align horizontally / vertically keeps a selection lined up. A dimension that
  would over-constrain becomes a reference one; the inspector says what is
  fully defined. Dimensions are designer's notes, never exported.
- **A part's own unplated holes** (the locating pegs of the Neutrik NJ2FD-V,
  NJ3FD-V and NJ5FD-V vertical jacks) move with the part, go into the NPTH
  drill file as component holes, open the mask, are drilled through the 3D
  board, and keep the net class's clearance from tracks and pours.
- **Tools:** Select, Route, Via, Text (silkscreen or copper), Mounting hole,
  Pour, Keep-out, Measure (Shift+D; Enter keeps it as a reference dimension),
  Dimension (D), and the Construct menu's construction tools. The board's top-right corner handle resizes it; the origin
  stays put. Silkscreen text uses a
  stroke font, so the screen shows what the board maker gets.
- **Routing** starts on a pad, a track or a via and ends on any of them on the
  same net, exactly on the copper. Corners line up with the net's pads, so
  tracks run straight into pads that are off the grid. The bend follows the
  mouse as in KiCad: leave the last corner along the grid and the straight run
  comes first, leave it at 45° and the diagonal does. <kbd>/</kbd> turns it the
  other way by hand until the next corner; the route does so by itself when
  the chosen way would come too close. Dragging a part takes the ends of its tracks along.
- **Smart measure** (<kbd>D</kbd>) sticks to the board. Its clicks snap to:
  - the centres of pads, vias and holes;
  - track corners and ends;
  - the board's corners, edge middles and centre;
  - failing those, onto a track, a hole's rim or the board edge.

  The pointer shows the snap point and its name. <kbd>Shift</kbd>+click
  measures on the grid only. A card at the bottom left gives the details:
  - one click: the thing's size (a pad's size, drill and annular ring; a via's
    ring; a hole's diameter and distance to the board edge; a track's width,
    segment and whole length; the board's size);
  - a second click: what relates them. Two pads, vias or holes: the pitch,
    the copper edge to edge checked against the clearance rule for those nets,
    drill wall to wall and outer span (<kbd>C</kbd> or Centre / Edge / Outer
    picks the one drawn). A centre against a track or the board edge: square
    to it, with the copper gap against the clearance or edge rule. Parallel
    tracks or edges: their gap; otherwise the angle between them. Red: closer
    than the rules allow.
  - Pin (<kbd>Enter</kbd>) keeps measurements on the board, <kbd>Del</kbd>
    takes the last off; Copy; units mm, mil or inch.
- In the **3D view** the toolbar hides the layout's editing tools (undo, tools,
  layer, grid, construction, Update, routing, Board ▾); they come back with the layout.
- **Grid, axes and sheet:**
  - The grid covers the whole screen as lines or dots, or is off (<kbd>G</kbd>).
  - The origin is the board's bottom-left corner, X to the right and Y up, as in
    the Gerbers. The X / Y axes run through it with a millimetre scale
    (<kbd>A</kbd>).
  - The board lies on a drawing sheet: the ISO 5457 frame, reference grid and
    ISO 7200 title block of the Circuit CAD's frames, with fields taken from
    the schematic. *View ▾ → Sheet* (or *Board ▾ → Board setup…*) sets the format:
    Auto, A4–A0 landscape or portrait, or None. *Lock sheet* keeps the sheet
    where it is while the board changes; unlocked, it follows the board.
    Drag the board's edge to move the board on the sheet; that locks the
    sheet. The board inspector sets the position as numbers and can centre
    the board again.
    <kbd>Shift</kbd>+<kbd>F</kbd> shows the whole sheet.
- **Design rules** (*Board ▾ → Design rules…*):
  - clearances, with a separate high-voltage clearance for nets above a
    threshold voltage;
  - **clearance by voltage**: IPC-2221B table 6-1 (B2 bare board, B4, A6, or
    off) for the largest voltage between two nets, from their simulated DC
    levels and signal swing; an output transformer's anode end counts at twice
    its DC level (its full-drive swing). Mounting holes count as chassis;
  - **heaters**: every indirectly heated valve's heater pins on heater nets
    (`HTR6.3_A` / `HTR6.3_B` per heater voltage) fed from a heater-supply
    connector XH1 carrying the sum of the heater currents; 12AX7-type heaters
    at 6.3 or 12.6 V; a heater joined to its cathode (GZ34) on a winding of its
    own; internal shields (6N23P pin 9) to GND;
  - **under a socket's body, tracks may pass its pins at their own spacing**
    (on by default): a noval socket's pins are 1.27 mm apart, closer than any
    HV clearance, so there a track or via may pass a pin as close as that
    pin's nearest neighbour is. Everywhere else the full clearance holds;
  - the distances of the valve layout checks;
  - **ground scheme**: free, or a **star point** XG1 that every ground return
    (Supply, Output, Input, each small-signal stage, chosen from the circuit
    or set per part) reaches on its own; copper joining two returns elsewhere
    is reported;
  - **teardrops** where tracks meet pads and vias (skipped where one would
    break a clearance);
  - the board-edge clearance;
  - signal and power track widths and the minimum track;
  - via drill and pad, minimum drill, minimum annular ring;
  - the solder-mask opening around pads, and whether vias are covered;
  - the warming allowed at a track's DC current (°C, for the current check);
  - which checks run.

  **Net classes** sort every net into Signal, Power or HV: automatically, from
  its simulated DC voltage (above 60 V by default is HV) and GND being Power,
  or as you set it per net.
  Add **your own classes** (width, clearance, via drill and pad), a
  **clearance matrix** between classes, and a width or clearance of a single
  net's own. **Rule areas** (Board ▾ → Draw a rule area) give the copper
  inside them their own clearance and track width, for a neck-down between
  fine-pitch pins or more room round a mains entry. The live check, both
  routers, pours and the KiCad export (net classes, custom rules) follow them;
  the clearance by voltage (IPC-2221B) is always the floor. Where a power
  track is too wide for a fine-pitch pin (a 0.65 mm HTSSOP), the grid router
  necks its last straight run into the pin down by itself, and the check
  accepts that short neck.
- **Design-rule check**, live:
  - clearance between nets and to mounting holes (a square pin 1 pad as its
    exact rectangle, corners included, as are the grid router, teardrops and
    pour spokes);
  - shorts;
  - copper or parts over or near the board edge;
  - annular rings, drills, minimum and class track widths;
  - **vias in SMD pads**: a via in (or touching) a surface-mount pad is an
    error, since the mask opens over it and the solder paste runs down the
    hole (the grid router keeps its vias 0.15 mm or more off SMD pads);
  - **track width for the current**: each net's DC current comes from the
    simulation, and a track narrower than IPC-2221 asks for that current
    (outer layer, the board's copper weight, the allowed warming) is an
    error. Routing starts wide enough on its own;
  - parts overlapping (courtyards), anything inside a keep-out area;
  - silkscreen over pads, unconnected track ends and vias that join nothing
    or copper on one layer only (warnings);
  - parts not placed yet;
  - pinouts to check;
  - **valve layout** (warnings): a grid stopper away from its grid pin, a grid
    track alongside an anode track (oscillation) or a heater track (hum), an
    electrolytic near a power valve, rectifier or hot resistor, a valve socket
    with no mounting hole near it.

  Nets are named for what they are: `B+`, `+12V`, `V1.1-A`, `V2-G1`,
  `OUT`, `IN`, else the parts they join (`R8_C3`); boards saved with the
  older `Net-(R8-2)` names move over by themselves.

  Click an entry to go to it. The status bar is green only when the board is
  finished: no violations, no warnings, nothing left to route.
- **Board setup** (*Board ▾ → Board setup…*): the outline (a rectangle with its size and corner
  radius, a round board by its diameter, or a sketch of any shape with cut-outs), mounting holes (one
  in each corner, M2.5–M4, chosen inset), board thickness and copper weight, and the
  **layer stack: 2, 4 or 6 copper layers**. Each inner layer is a signal layer or
  a plane of one net (its pour over the whole board; a pour of higher priority on
  it makes a split plane). The grid router and Freerouting route on the inner
  signal layers; Gerbers, the README and the KiCad export (layers and physical
  stack-up) carry them; KiCad 4 and 6 layer boards import with them.
- **Layers:** top and bottom copper, copper pours, both silkscreens, outline, mounting holes,
  ratsnest and rule markers. Each can be shown or hidden, or shown alone
  (*only*). Click a copper layer to make it active, and dim the inactive
  copper with the slider.
- **3D** (*3D* button or <kbd>3</kbd>): the board with every part, valves in
  their glass on the sockets, transformers with core and coil, the copper,
  tinned pads and silkscreen on both faces. Drag to turn, right-drag to move,
  wheel to zoom; Iso, Top, Bottom, Front and Side views; parts and valves can
  be hidden; *Save PNG*. The inspector shows the selected part in 3D, turning
  slowly, and follows a footprint change. Every lead through a drilled pad
  has its solder joint (since 3.410): the solder filling the hole round the
  lead, the fillet on the pad on the far side and a thin meniscus on the
  part's side where nothing of the part covers the pad; with the thermal
  map on, a joint shows the board's temperature there.

  ![The board in 3D: two 12AX7 valves on their noval sockets, electrolytics, resistors and terminal blocks on a green board](docs/board-3d.png)
- **Thermal map** (3D view → **Thermal**, `T`): the board and every part
  coloured by their estimated temperature, from what each part dissipates in
  the simulation (valves with their heaters, resistors, transistors,
  regulators, ICs, diodes; averaged over the cycle with a signal or on the
  mains). A scale, the total heat, the board's hottest point and the parts
  over their limit; hover a part for its heat, where it goes (board, air,
  heatsink), its body or bulb temperature and a semiconductor's junction
  temperature against its limit. Ambient, chassis (open, vented, closed),
  how the board lies and idle or signal heat are set beside the view and
  saved with the board. How a part sits decides its heat path: lying or
  standing resistors by their real leads, SMD parts by their pads, valves by
  their bulb's radiation onto the board and the parts next to it (the bulb
  is coloured by its hottest glass, the band facing the plate; the card
  also gives the glass's mean and its base and top); no heatsink is ever
  assumed: a TO-220 is in free air unless the schematic's **Cooling** or
  its **Heat path** says otherwise (a heatsink with its °C/W, its tab bent
  over onto the board's copper, the chassis), so a part that needs a
  heatsink shows hot and gets a check note; both can pick a **catalogue
  heatsink** (Aavid 5772/5298/5300, Fischer SK 95, SK 104, SK 31, SK 08,
  SK 92, SK 85 with the makers' °C/W, grouped board/chassis, best first),
  picked once: on Auto the board takes the schematic's (MOSFETs and chip
  amps have the field too); one that stands on the board is drawn behind
  the tab in 3D, outlined in the layout and in the overlap check, and the
  transistor's readout gives the °C/W it needs. The board is solved as a plate in two copper sheets with
  the real copper coverage, natural convection and radiation worked out face
  by face as in MöbiusCAD (board faces and edges, every face of the parts'
  3D bodies and leads), each 3D body with its material (conductivity,
  density, heat capacity, emissivity: a part radiates by its own surfaces,
  leads conduct as copper, 385 W/m·K, the values the MöbiusCAD export
  writes; inside, a power transistor's silicon die on its tab, sized to
  the datasheet's junction-to-case resistance, gives its junction (its
  middle lead joined to the tab, so the board takes its heat at that pad), and an
  electrolytic's wound core in its can gives the core temperature its life
  is worked out from; small packages (TO-92, SOT-23, SOIC, DIP) have a
  lead-frame paddle and die inside, the frame joined to its own lead, metal cans a die on the header, axial
  electrolytics a core; a part added by its part number gets its die sized
  to its own Rθjc and its junction checked against its Tjmax, filled from
  DigiKey with your key, else typical for the package; a TO-220's tab and its moulding are separate nodes
  joined where they touch), the leads as the 3D view draws them: an estimate,
  about ±15 °C, for comparing layouts. Save PNG puts the scale in the picture.
  **View ▾ → Thermal overlay** draws the board's field over the layout and
  follows it as you move parts. The map's findings join the design rules
  check as notes: the board past 105 °C, a part over its rating, an
  electrolytic over its rated temperature or with a short life (each
  electrolytic has a rated temperature and life, filled from DigiKey by its
  part number; life doubles for every 10 °C under the rating).

  ![The thermal map of a stereo valve amplifier board: the output valves pale yellow near 200 °C, the cathode resistors red, the board warm round them](docs/board-thermal.png)
- **Export:**
  - **MöbiusCAD assembly…** (also **Export to MöbiusCAD** under the
    thermal scale): the board and every part as MöbiusCAD files, to put the
    board into a chassis or heatsink assembly there and simulate the whole
    thing. Each part is its own `.mcadprt` with exact geometry and a
    material per body with its conductivity, density, heat capacity and
    emissivity, the die and an electrolytic's core inside, and the bodies
    each part makes its heat in for the thermal study (equal parts, such as every 12AX7 or every 1k ½ W
    resistor, share one file; a part drawn alike but of another value gets its own); `<name>.mcadasm` places them and references
    them by file (path and SHA-256, with a copy of each part inside as the
    fallback; a metal can's die sits on a die-attach layer sized to the
    datasheet's junction to case, an SMD power part's die on its tab frame),
    with solder joints round every lead in its hole, on its pad on the far
    side and as a thin meniscus on the part's side, so the lead's heat
    reaches both copper layers by conduction (the same joints the 3D view,
    the STEP and the thermal map have), and carries a
    thermal study made from the thermal map: every part's heat and only the
    heat (MöbiusCAD finds its paths itself: into the board through the
    joints, by air, and into any heatsink or chassis added there), limits, electrolytic life, junctions, and
    the board as "PCB (effective)" whose conductivity follows its copper
    cell by cell. The surroundings (ambient, chassis, which way is down,
    convection and radiation) are set in MöbiusCAD, whose study offers
    **Add surroundings** in one click. Chrome and Edge write into a folder you pick (exporting
    again overwrites the same files, so the assemblies that use them follow);
    **MöbiusCAD assembly (ZIP)** gives the same folder as one ZIP. Described
    in [docs/mobiuscad-export.md](docs/mobiuscad-export.md).
  - **3D model (STEP)**, AP214, of the board (with its holes) and every part,
    in colour, for fitting the board into a chassis in FreeCAD, KiCad or any
    mechanical CAD. Round bodies, leads, the drilled holes and the board's
    rounded corners are true circles and cylindrical surfaces (not facets),
    so they stay smooth and a chassis CAD can snap to a hole's centre.
    Checked with OpenCascade: every solid valid, colours read. The solder
    joints are solids of their own (`R1-solder-1` …), touching the lead and
    the hole wall and overlapping nothing.
    The part bodies are typical shapes and sizes, not a maker's model.
  - **For the board maker…**: one ZIP for JLCPCB, PCBWay or a generic
    maker, with assembly of none, the SMD parts, or SMD and through-hole:
    Gerbers under the maker's names (Protel .GTL/.GBL… for JLCPCB), drill
    files, the maker's BOM (JLCPCB with LCSC Part #) and placement file with
    rotations turned to the maker's zero (package table, plus a per-part
    *Placement turn*), an IPC-D-356 netlist, fab notes and the assembly PDF.
    A check against the maker's published limits (tracks, drills, rings,
    vias, hole spacing, board size, layers), each line showing its spot;
    *Use maker's limits* raises the design rules to them.
  - **Gerber + drill files (ZIP)**, ready to upload to a board maker (JLCPCB,
    PCBWay, Aisler…): copper, solder mask and silkscreen of both sides, the
    outline (Gerber RS-274X with X2 attributes: every aperture says what it
    is, pad, via pad, conductor, washer pad or profile), plated and
    non-plated drill files (Excellon, each tool marked component, via or
    mechanical drill), and a README with the board's specification. With
    SMD parts, the copper and solder mask carry each SMD pad on its own side
    only, and solder paste layers (`F_Paste`, `B_Paste`) and a placement file
    (`-pos.csv`: reference, value, package, centre, rotation, side) come
    along for assembly. The
    silkscreen is cut to the board and kept off every pad and hole; comments
    are plain ASCII. Checked by reading the files back with an independent
    Gerber library (gerbonara): every pad, via and hole in place. Parts not
    on the board are left out; an unfinished board (unrouted, rule violations)
    asks first.
  - **Panel (Export ▾ → Panel…)**: copies of the board, and other boards
    read from their Gerber ZIPs (this program's or KiCad's), on one panel:
    rows, columns and a quarter turn per board; the boards held by tabs with
    mouse bites across a routed gap (found along an edge of any shape, round
    boards too) or cut along V-score lines (rectangles in a grid); rails with
    3 fiducials, 4 tooling holes and the panel's name. Exports the whole
    panel's Gerbers, the edge with its tabs, a V-score file, drill files
    (bites and tooling holes marked as such), a placement file with
    references numbered by board, and a README.
  - **KiCad board (ZIP)**: the `.kicad_pcb` with its project file (net
    classes), custom rules (clearance by voltage, the parts' pin spacing) and
    footprint library, to finish or fabricate the board in KiCad 7 or later.
  - **Print set (PDF)**: assembly drawing, top and bottom copper at 1:1, and a
    drill map with its table. Each page has a 50 mm bar to check the printer's
    scale.
  - **Toner transfer (PDF)**: the top copper mirrored and the bottom copper as
    seen from the top, each meant to be ironed toner side onto its copper.
  - The board drawing as SVG at 1:1 mm, and the board file as JSON.

## Keyboard shortcuts

| Key | Action |
|---|---|
| <kbd>Space</kbd> / <kbd>M</kbd> | rotate / mirror the selection (also while placing; Space also while dragging a part; <kbd>R</kbd> rotates too) |
| <kbd>D</kbd> or <kbd>Ctrl</kbd>+<kbd>D</kbd> | duplicate |
| <kbd>Del</kbd> | delete |
| <kbd>W</kbd> / <kbd>V</kbd> / <kbd>Esc</kbd> | wire tool / select tool / cancel, clear the selection |
| <kbd>P</kbd> | voltmeter probe |
| <kbd>F</kbd> | fit the sheet in use; again: all sheets |
| <kbd>B</kbd> | bill of materials |
| <kbd>+</kbd> / <kbd>−</kbd>, wheel | zoom; <kbd>Space</kbd> held while dragging, or middle-drag, pans |
| <kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd> | undo / redo |
| <kbd>Ctrl</kbd>+<kbd>C</kbd> / <kbd>V</kbd> / <kbd>A</kbd> | copy / paste / select all |
| <kbd>Shift</kbd> or <kbd>Ctrl</kbd>+click / +drag | add to or take out of the selection / copy the selection and drag the copy |
| <kbd>Esc</kbd> while dragging | put the parts back |
| <kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> / <kbd>Ctrl</kbd>+<kbd>O</kbd> | save / save as / open |
| <kbd>Ctrl</kbd>+<kbd>Enter</kbd> | simulate until settled |
| <kbd>F1</kbd> or <kbd>?</kbd> | help |

In the Board window: <kbd>X</kbd> route, <kbd>V</kbd> via / switch the active layer, <kbd>Shift</kbd>+<kbd>V</kbd> via tool, <kbd>T</kbd> text, <kbd>H</kbd> mounting hole, <kbd>D</kbd> smart measure (<kbd>C</kbd> centre / edge / span, <kbd>Enter</kbd> pin, <kbd>Del</kbd> unpin), <kbd>P</kbd> copper pour, <kbd>U</kbd> select the connected track, <kbd>K</kbd> keep-out area, <kbd>3</kbd> 3D view, <kbd>L</kbd> lock / unlock, arrows nudge, <kbd>`</kbd> highlight the net, <kbd>S</kbd> select, <kbd>Space</kbd> rotate (a tap; also while dragging; <kbd>R</kbd> too), <kbd>M</kbd> other side, <kbd>F</kbd> fit, <kbd>Shift</kbd>+<kbd>F</kbd> fit the sheet, <kbd>G</kbd> grid style, <kbd>A</kbd> axes, <kbd>Backspace</kbd> takes back the last corner while routing.

## How the simulator works

`sim-engine.js` is a small SPICE-style engine with no dependencies:

- **Solver.** Modified nodal analysis. Newton-Raphson with gmin and source
  stepping for the DC operating point, then a transient with Gear's
  second-order method (BDF2), which keeps resonances such as a loudspeaker's
  at their true Q, without trapezoidal ringing at a rectifier's switching.
- **Steady state by shooting.** The steady state is the state that one
  period of the signal maps onto itself. Newton's method finds it (Newton–GMRES:
  each direction it needs costs one simulated period), so slow coupling,
  cathode and filter capacitors settle in a few dozen periods instead of
  hundreds: the 10-tube stereo amplifier in 42 periods. If it does not converge
  in its time, plain settling carries on, extrapolating the slowly decaying
  response to the periodic steady state (minimal polynomial extrapolation).
- **Sparse linear solves.** Each Newton iteration stamps into a sparse matrix
  (a 66-unknown amplifier has 286 nonzeros of 4356) and solves it with a sparse
  LU (Gilbert–Peierls, as KLU: minimum-degree column order, partial pivoting),
  whose numeric part runs as WebAssembly: `wasm/solver.ts`, built into
  `sim-solver.wasm`, with the same steps as the JavaScript, which takes over
  where WebAssembly is missing. Work grows about linearly with the circuit.
  The first solve picks the pivots; later Newton iterations refactor the
  numbers on the same pattern and pivots, without the search, and pivot afresh
  only when a kept pivot falls below 10⁻³ of its column (as KLU does). Each
  Newton solve reuses the circuit's scratch arrays (right-hand side, solution,
  the linear parts' kept stamps) rather than allocating them per time step:
  over the 20 examples' live, full, AC and power-on runs, 29.2 s → 23.7 s
  with identical results.
  Together with shooting, this settles the 10-tube stereo EL84 amplifier in
  1.6 s in the browser (36 s with the dense JavaScript solver of 3.50).
- **Fast Newton iterations.** Resistors, capacitors at the step, inductors,
  transformers below saturation and the sources stamp the same numbers on
  every iteration of a time step, so they are stamped once and copied back.
  Tubes (Koren's equations), BJTs and MOSFETs give their Jacobian worked out
  in one evaluation instead of one finite difference per terminal (a test holds
  each to its finite difference); the rest (op-amps, regulators, imported
  SPICE tubes, a warming cathode) are differenced, one evaluation per terminal
  but the last. A time step that fails at its smallest subdivision is solved
  by gmin stepping, then source stepping, as the DC operating point is; the
  operating point's last resort is a pseudo-transient (a conductance to the last
  state on every node, falling fourfold a step, as ngspice's optran). A run
  that fails names the parts on the nodes Newton was still moving most and
  selects them on the sheet. On one core, against 3.204:
  the full run of every example 2.1× faster (the stereo amplifier, ex 07,
  2.3×), the power-on runs 2.1×.
- **Fine steps inside fast edges.** A time step whose third difference over
  the steps before (h³·v‴, Gear-2's error) passes 0.25 V + 1 % of the node and
  ¾ of those steps' own changes held an edge or a sharp kink, and is run again
  as 8 Gear-2 steps (any of those again as 8). The grid stays, so harmonics stay exact;
  a diode's recovery went from 22 % to 0.14 % of its swing off ngspice, a
  saturating switch from 2.9 % to 0.3 %. Junction capacitors and a BJT's
  stored charges (TF · If/qb, TR · Ir) are stepped by their charge.
- **Triodes** use [Koren's](https://www.normankoren.com/Audio/Tubemodspice_article.html)
  published equation unmodified, so their parameters are interchangeable with
  Koren-style SPICE models.
- **Pentodes** keep Koren's space-charge term but divide the current between
  plate and screen with a separate knee and slope. What the plate loses in
  the knee goes to the screen, so full-power behaviour matches the
  datasheets. Below 2 V on the screen the currents fade in smoothly to zero
  at 0 V (Koren's terms do not go to zero there when the grid is above the
  cathode, and that jump stalls the solver at a cold start).
- Grid current and screen current are included, and the exported SPICE
  models use exactly the same equations. Grid current is Child's law on the
  tube's own perveance, shared with the plate (or a pentode's screen) by
  Spangenberg's current division, and starts softly below 0 V; its three
  constants are fitted to the grid current starting points (Ig = +0.3 µA)
  in Philips' ECC83 and ECC82 amplifier tables (36 points, 0.14 V rms).
- **Interelectrode capacitances** are part of every tube: Cgk, Cga and Cak
  for a triode; input, Cg1a and output for a pentode. They come from the
  datasheets (RCA, Philips, Western Electric, GEC), a Soviet tube takes its
  Western analog's, and a tube with neither has typical values for its kind.
  A rectifier has 5 pF from each anode to its cathode (estimated), which
  also gives the transformer's leakage inductance a path when an anode
  stops conducting.
  With them the Miller effect sets a stage's high-frequency corner, in the
  transient and in the frequency response alike.
- **Frequency response (AC analysis).** Every device is linearized at the
  operating point (its Jacobian, by central differences of the same model
  equations), and the complex nodal equations G + jωC are solved at each
  frequency (dense LU, 40 frequencies per decade). Inductors and transformer
  windings keep their inductance matrix; a rectifier at its average voltage
  is off, so a supply reads as its reservoir capacitor.
- **Imported SPICE models** run through the same entry point as the Koren
  equations (`TubeSimEngine.Tube`). They are compiled once per run, in the
  simulation worker too, and cost about twice the built-in models.
- **Loudspeakers** in the Thiele–Small model are the voice coil (Re, Le) in
  series with the motional impedance, a parallel R‖L‖C at fs. The output power
  is the average of voltage times current, and the tube checks use the
  plate's average dissipation over the signal cycle.
- **Rectifier tubes** are vacuum diodes (Child–Langmuir, with perveance from
  datasheet drops).
- **Transistors** use the SPICE Gummel-Poon model (IS, BF, BR, VAF, IKF)
  with junction capacitances. The 2N2222A, 2N3904, 2N3906 and 2N2907A use
  their published SPICE parameters; the others are set to their datasheet's
  typical gain. The power drivers and output transistors are fitted to their
  datasheets, hFE and its fall at high current (a test checks each part's hFE
  at the datasheet's own test point), VBE(on) and output capacitance. The
  2N3055 / MJ2955, TIP41C / TIP42C and MJL21194 / MJL21193 also have base and
  emitter resistance (RB, RE), so VBE rises with the current: at the
  datasheet's VBE(on) test point it reads 0.7 of the guaranteed maximum
  (1.05 V at 4 A for the 2N3055). The other power parts have none yet, so
  their VBE at several amperes reads somewhat low.
- **Op-amps** are a two-stage macromodel: an input transconductance whose
  current is limited (the slew rate), a second inverting stage with the Miller
  capacitor across it (the gain-bandwidth), and an output that follows within
  the datasheet's distance of each rail through its output resistance, with
  its short-circuit current. Bias currents flow at the inputs and every current
  (supply current included) comes from V+ and goes to V−. Not modelled: offset
  voltage, noise, the input common-mode limits (a TL07x's phase reversal near
  V−) and the LM324's crossover distortion. The DC operating point raises the
  loop gain in steps when the full-gain loop does not converge at once.
- **JFETs** are SPICE's JFET: the same square law (KP = 2·BETA) with the
  pinch-off as threshold and a gate junction to the drain and to the source.
  BETA and VTO come from the datasheet's typical IDSS and its transconductance
  at IDSS.
- **Regulators** (LM317 family, 78xx, 79xx) are behavioural: an error
  amplifier of the datasheet's output resistance that only sources, its
  current limited, the pass device fading out below the dropout, line
  regulation from the datasheet (the ripple rejection), and the LM317's
  minimum load current flowing to the output. The **TL431** is the same
  idea as a shunt: the cathode sinks gm·(REF − 2.495 V), gm from the
  datasheet's dynamic impedance. Their gain is stepped up for the DC
  operating point, as an op-amp's.
- **MOSFETs** are square-law (SPICE level 1), with the overdrive smoothed
  over 50 mV around threshold, plus a body diode and gate capacitances. The
  threshold is the middle of the datasheet range, and Kp comes from the
  datasheet's forward transconductance (Kp = gfs²/2Id).
- **Diodes, zeners and LEDs** are exponential junctions. A zener's breakdown
  is a second junction set to its datasheet voltage at the test current and
  its dynamic resistance. Diodes carry SPICE's stored charge (TT, set from the
  datasheet's trr) and junction capacitance, so rectifiers show their reverse
  recovery; it agrees with ngspice's within a few per cent.
- Junction voltages are limited each iteration (SPICE `pnjlim`), and an
  iteration in which one was limited never counts as converged.
- **Transformers** are coupled inductors with a leakage factor. Inductors and
  windings carry their current as an unknown, so a shorted winding is
  reported instead of crashing the solver.
- **Currents.** Every element reports its terminal currents (averaged over
  the window with a rectified supply). The wire currents on the schematic
  are summed from these.

It runs in Web Workers, one per processor core, so the editor stays responsive
while it solves and independent calculations run at once: the live
simulation, the power-on transient and the Bode sweep side by side, tolerance
runs on every core, and the Bode sweep's frequency range cut into pieces
across the free cores. A single steady-state run steps through time, each
step from the one before, so it stays on one core.

## Accuracy

The test suite checks the engine against independent results:

- a resistor divider and RC/RL filters against closed-form answers;
- a 12AX7 stage against a separate solve of the Koren equation and its
  small-signal gain;
- an output transformer against its turns ratio;
- a choke-input supply against an RK4 integration of the same circuit
  (agreement within 0.02 %);
- a 2N3904 stage against a nested bisection of the Gummel-Poon equations, a
  MOSFET follower against the square law;
- relays, vactrols and switches (`tests/switching.test.mjs`): a relay's pull-in
  and drop-out against ngspice on the SPICE export (6.01 ms and 12.88 ms over a
  diode), the release time with nothing across the coil, a DC coil on AC holding
  at 50 Hz and chattering at 5 Hz (the share of the cycle pulled in, its state at
  every animation frame),
  a vactrol's cell at its datasheet points and times, the RIAA cut against IEC
  60098 to 1 ppm, a pickup's resonance against 1/(2π√(LC));
- parts a signal drives and the transient's pin currents
  (`tests/signal-avg.test.mjs`): a half-wave rectifier's average current with
  the signal against (Vpk − VF)/(πR), a neon on 115 V peak lit part of each
  cycle, the pin currents of an RC, a switching 2N3904 and a recovering 1N4007
  adding up to zero at their nodes, a saturated op-amp's DC currents;
- indicators and chip amps (`tests/indicators.test.mjs`): neon lamps either way
  round and a neon flasher's period, magic eyes' shadow against RCA's data (the
  exported triode agrees with ngspice within 0.3 V), the LM386's gains of 20 and
  200, the LM3886's 38 W / 8 Ω and 68 W / 4 Ω, headphone impedance peaks, the
  anode temperature model;
- transformer models (`tests/transformers.test.mjs`): a picked model or interstage
  kind stays shown when a value is typed over it, and every example's output
  transformer names its model with the datasheet's values;
- controlled sources (`tests/sources.test.mjs`) and interstage transformers
  (`tests/gas.test.mjs`): the same AC response as ngspice's E, G and coupled
  inductors to 1 ppm; gas regulators over their current range, and a glow-tube
  relaxation oscillator's period against RC·ln((E − Vm)/(E − Vs));
- op-amps (`tests/opamp.test.mjs`): each type's gain of −10 to 0.1 %, its
  follower bandwidth at the gain-bandwidth and ×101 at GBW/101, slew rate,
  output swing, short-circuit and supply current, against its datasheet;
- Kirchhoff's current law at every node, also for currents averaged over a
  rectifier's window;
- the frequency response against an RC corner (−3.01 dB, −45°) and a series
  resonance (gain Q), a 12AX7 stage's small-signal gain against its transient
  (within 1 %), and its top corner from a 100 kΩ source against the Miller
  estimate 1/(2π·Rs·(Cgk + (1 + A)·Cga));
- an NE555 astable against the exact charge and discharge times between ⅓ and
  ⅔ VCC, and a one-shot against 1.1·R·C (ln 3);
- JFETs (`tests/regulator.test.mjs`): every type's IDSS and self-bias point
  against the square law, and a common-source stage's gain against gm·Rd;
  checked against ngspice's own JFET (DC and AC within 0.05 %);
- every example against ngspice (`tests/ngspice.mjs`, in CI): the circuit's
  SPICE export run through ngspice, its DC operating point within 0.3 % and
  the signal at every node within 3 % of the CAD's, a 555 astable's period
  within 0.5 %;
- waveforms against ngspice (`tests/models.mjs`, `tests/fixtures/trandev.lib`):
  a diode's reverse recovery, transistor switches with and without transit
  times, a CMOS inverter, a VDMOS power switch, a class-B follower clipping
  into 8 Ω and a varactor swung hard, each within 2 % of its swing, point by
  point;
- regulators and the TL431: each type's output against its formula
  (Vout = 1.25 V·(1 + R2/R1) + Iadj·R2), its short-circuit current, its
  dropout and its ripple rejection, the TL431 against
  2.495 V·(1 + R1/R2) + Iref·R1.

Every amplifier tube is fitted to, and tested against, its published
datasheet operating points: plate current and, where the datasheet gives
them, transconductance, plate resistance and screen current. Sources are
listed per tube in [`tests/datasheets.mjs`](tests/datasheets.mjs).

- Fitted currents are within a few percent of the datasheets.
- A triode-connected pentode is fitted to the same tube's pentode model, so
  both modes agree.
- Full simulations of the EL84 and 6V6GT datasheet test circuits
  (cathode-biased) land on the published current and dissipation.

**Reference circuits.** `npm run test:reference` builds classic circuits in
the editor and measures them through the oscilloscope and spectrum analyzer
windows, the way a user would, against published or textbook results (76
comparisons). Highlights:

| Circuit | Measured | Reference |
|---|---|---|
| 12AX7, 370 V / 100 kΩ / 1.6 kΩ bypassed: plate, cathode | 246 V, 1.94 V | 250 V, 1.92 V (RCA 12AX7A point) |
| same stage: gain bypassed / unbypassed | 61.9× / 30.8× | 61.5× / 30.9× (µ·Ra/(Ra+rp…), RCA µ, rp) |
| 12AU7 cathode follower, Rk 810 Ω: cathode, gain | 8.53 V, 0.622× | 8.5 V, 0.618× |
| RC low-pass at its corner: gain, phase | 0.703×, −45.0° | 0.707×, −45.0° |
| 2A3 single-ended, 250 V / −45 V / 2.5 kΩ | 3.8 W, 3.2 % THD, 60.2 mA | 3.5 W, 5 %, 60 mA (RCA) |
| EL84 single-ended (Philips conditions) | 5.9 W, 11 % THD; 53.9 / 55.9 mA | 5.7 W, 10 %; 53.5 / 60.3 mA (idle / full drive) |
| 6V6GT single-ended, 250 V (RCA) | 4.5 W, 9.6 % THD; 50.1 / 57.0 mA | 4.5 W, 8 %; 49.5 / 54 mA |
| 6V6GT single-ended, 315 V / 225 V (RCA) | 5.3 W, 12.0 % THD | 5.5 W, 12 % |
| 6L6GC single-ended (RCA) | 6.4 W, 10.6 % THD, 76.9 mA | 6.5 W, 10 %, 77 mA |
| Full-wave rectifier, 300-0-300 V, 100 µF, 3 kΩ: DC, ripple | 417 V, 12.6 Vpp @ 100 Hz | 416 V, ≈13.9 Vpp (I/2fC) |
| Square / triangle into the analyzer: H3…H9 | within 0.07 dB | Fourier series |

**Published transistor and hybrid circuits.** Five circuits from published
sources were drawn and simulated, two of them against bench measurements:

| Circuit (source) | Simulated | Published |
|---|---|---|
| 2N3904 common emitter, RE unbypassed (UW BEE 332 lab, measured with actual part values) | VE 0.710 V, VC 6.47 V, gain −4.89 | VE 0.7096 V, VC 6.54 V, gain −4.72 |
| same, RE bypassed by 10 µF, small signal | gain −121 | −114 (the lab's Multisim run); hand calculation ≈ −122 |
| 12AX7 with an MPSA92 current-source load from 170 V, against 150k from 300 V (TubeCAD) | gain 104 and 75 at 1 mA, 148 / 146 V plate | 100 and 70 at 1 mA, 150 V |
| IRF820 source follower on 300 V, gate at ~170 V (forum design replacing a 6C4; example 04 now runs it at ~29 mA with a 5.6 kΩ source resistor to drive its output transformer) | 3.53 mA, 0.48 W | ~3.5 mA, ~0.46 W |
| 12AX7 RC stage per the GE datasheet table (300 V, 100k, 900 Ω bypassed) | 40.3 Vrms at 5 % THD; gain 60 | 40 Vrms at 5 % THD; gain 50 |
| 10 W complementary MOSFET amplifier (IRF540 / IRF9540, homemade-circuits.com) | 30 mA idle with the bias preset, gain 11.0, < 0.01 % THD to 4 W, 8.4 W at 1 % on an ideal 30 V supply | ~30 mA, gain ≈ 10, < 0.1 %, 6–7 W on a loaded 30 V supply |

**Limits worth knowing.**

- A model is exact only near the points it was fitted to, and production
  tubes vary ±20 % or more: the Tolerance tab shows what that does to a
  circuit.
- The 12AX7's µ rises to about 106 at 150–170 V plate (it is fitted at
  250 V), so small-signal gains there come out 5–20 % above the
  textbook / GE figures.
- The 6P45S has only a pulse-current specification to fit.
- The knee of pentodes without published full-power data (EL34, KT88, 6P1P,
  GU-50, 6P45S) is the median of the EL84, 6V6GT and 6L6GC fits rather than
  their own.
- Transistor models leave out base resistance and thermal effects, so
  distortion in solid-state stages comes out optimistic.

### Start-up speed

The CAD's start was measured in headless Chromium with the CPU slowed four
times (a slow laptop): 3.2 s before 3.407.0, 1.5 s after; on a 20 Mbit/s link
4.1 s → 2.3 s. Two things made the difference:

- the parts panel draws a part's symbol when its row comes near the panel's
  view (`IntersectionObserver` in `cad-palette.js`), not all 600-odd at start,
  which took a third of the start;
- the Russian dictionaries (`i18n-ru.js`, `i18n-hints-ru.js`, and
  `i18n-info-ru.js` for the circuit editor alone, almost 2 MB together)
  load only when the interface is Russian: each page writes their script tags
  at its start only if `tubecad_lang` is `ru`, and `I18n.set("ru")` fetches
  them before switching (`I18n.dictionaries()`). Texts other scripts add to
  the dictionary (`about.js`) are kept in `I18N_EXTRA` and joined when it loads.

Minifying the scripts was tried too and left out: it saved 0.07 s on the slow
link and nothing on the fast one.

## Run it locally

Any static web server works. The simulator needs `http://` (not `file://`)
for its Web Workers:

```sh
python3 -m http.server 8080   # then open http://localhost:8080/
```

`index.html` is the curve tracer and `circuit_sandbox.html` the CAD; each
opens the others.

## Development

```sh
npm ci
npx playwright install chromium
npm test            # engine accuracy tests, browser end-to-end tests, reference circuits
npm run package     # dist/tube-amp-cad/ and a versioned .tar.gz
npm run build:wasm  # sim-solver.wasm (wasm/solver.ts) and board-router.wasm (wasm/router, Rust), after changing them
node tests/help/run.mjs [scene …]  # the manual's pictures and animations, from the app itself (needs ffmpeg)
```

- The manual's pictures: `tests/help/scenes.mjs` says what each one shows (it
  opens the app, clicks like a person, with a drawn pointer and numbered
  marks) and writes `help/NAME.webp`, `help/NAME.anim.webp` and the Russian
  ones in `help/ru/`, listed in `help/media.js`; `tests/help/figures.py` puts
  a picture into both manuals. A `<figure class="hf" data-fig="NAME">` in
  `help.html` and `help-ru.html` shows it; `tests/i18n.test.mjs` checks that
  both manuals show the same pictures and every file is there.

- `npm run build:wasm` needs [rustup](https://rustup.rs) for the router kernel;
  `wasm/router/rust-toolchain.toml` pins the compiler, so the bytes match CI's
  `npm run build:wasm -- --check`.
- `npm run test:engine` runs the solver and model tests (Node, no browser).
  Some go through the whole parts library, so a part added later is checked
  without being listed: its symbol (pin numbers off the leads, the drawing
  inside its selection box, no overlapping texts: `tests/symbols.test.mjs`),
  its board side (every pin on a pad of each footprint, the 3D body inside
  its courtyard, the same pads and body after saving: `tests/library.test.mjs`),
  a run in a small circuit (`tests/smoke.test.mjs`) and its data (a hover
  hint for the part and each field, Russian for every English label and
  choice, no value that is not a number: `tests/data.test.mjs`). In the
  browser tests, one of every panel part is saved and opened again
  (`tests/e2e/05e-roundtrip.mjs`).
- `npm run test:e2e` drives the real pages in headless Chromium: editing with
  mouse and keyboard, simulation, instruments, exports, BOM, panels and
  stickers.
- `npm run test:browsers` (`tests/browsers.mjs`) is the smoke test in WebKit
  (Safari's engine) and Firefox: the start screen's gallery opens example 14
  and it simulates, a part is added and undone, the circuit is saved and
  opened again, the 555 astable's transient swings its output, Blink on the
  UNO switches D13, the Board opens with the parts, the interface switches to
  Russian and back (a page opened in Russian starts in Russian, an English one
  loads no Russian), and the tracer, oscilloscope, spectrum analyzer, Bode
  plotter and manual load, all with no page errors. CI runs it on the source
  and the packaged build for each browser (`npx playwright install --with-deps
  webkit firefox` first; `BROWSERS=webkit` runs one).
- `npm run test:reference` runs the reference circuits above.
- `npm run test:ngspice` opens every example, simulates it and runs its SPICE
  export through ngspice (`apt install ngspice`), then compares the DC
  operating point and the signal at every node, and a free-running
  oscillator's period (the 555 examples, through the export's behavioural
  `NE555_SIM`; the metronome and the tachometer are listed as known
  differences, with the reason). It also runs `tests/models.mjs` (makers'
  op-amp models, and waveforms of switching benches in
  `tests/fixtures/trandev.lib` point by point), `tests/transient-ngspice.mjs`
  (the Transient tab's run against `.tran`), `tests/dcsweep-ngspice.mjs` (its
  DC sweep against `.dc`), `tests/smps-ngspice.mjs` (buck, boost, flyback and
  class-D converters against `.tran`) and the speed benchmark below.
  CI runs it on each push and pull request.
- `SIM=ltspice node tests/ngspice.mjs` makes the same example comparison
  against LTspice (under Wine on Linux; `LTSPICE=` names `LTspice.exe`).
  On 2026-11-23 with LTspice 26.1.1, 18 of the 20 examples agreed on every
  node. The two that differ are the metronome and the tachometer, the same
  two that are known to differ from ngspice.
- `node tests/bench.mjs` (part of `npm run test:ngspice`) times the live run,
  the full run, the Bode sweep and the power-on run of every example, and
  counts the engine's work (Newton solves and iterations, model evaluations).
  Times depend on the machine, the counts do not: a power-on run taking more
  than 20 % more Newton iterations than `tests/bench-baseline.json`, or a full
  run taking 20 % more iterations per time step, fails it (a full run's number
  of periods swings with the last digits of the arithmetic). `BENCH_UPDATE=1` writes a new baseline, `BENCH_JSON=file` the
  whole report.
- `BROWSER=webkit npm run test:e2e` (and `test:reference`) runs the same
  suites in WebKit, Safari's engine, after `npx playwright install webkit`.

Pages load their scripts with `?v=dev`. Packaging stamps the release version
into every asset URL, so browsers and CDNs never mix two versions. The app shows
that version (`dev` from the source) under its name in the toolbar, or at the
right end of the status bar when the window is too narrow for it there
(below 1560 px, 1760 px in Russian); the board shows it in its status bar.

### Releasing

1. Add the changes under a new version in `CHANGELOG.md`.
2. Bump `version` in `package.json`.
3. `git tag vX.Y.Z && git push origin main vX.Y.Z`, or, once that is on main,
   GitHub's **Actions → Release → Run workflow** (on main): it releases
   `package.json`'s version (or the one typed in) and tags main itself after
   the tests pass. Don't create the release by hand in GitHub's Releases page:
   the workflow makes it.

The Release workflow tests the source and the packaged build, publishes a
GitHub release with `tube-amp-cad-X.Y.Z.tar.gz` and its SHA-256 (the archive
is byte-for-byte reproducible), and deploys it to GitHub Pages.
[aerocat.tech](https://aerocat.tech) embeds released versions only, pinned by
version and checksum; a scheduled workflow there proposes upgrades as pull
requests.

## Contributing

Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) first: it explains how the
files fit together and the rules that keep the engine, exports and viewers
consistent.

## License

[MIT](LICENSE)

Credits for the models, data, software, example circuits and services the app
uses are in Help → *About & credits* and the manual's last section (`about.js`).
