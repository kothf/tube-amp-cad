# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Security
- The store's container runs without any system rights and cannot gain them (`cap_drop`, `no-new-privileges`, a limit on processes). Takes effect with `server/share/update.sh`.
- The store cannot reach the internet, the home network or the NUC any more: its Docker network is closed, and Cloudflare's public sign-in keys come from a file the NUC keeps fresh (`ACCESS_KEYS_FILE`). `server/share/update.sh` makes the switch and tests it.

## [3.444.0] - 2026-12-27

The store of projects, revisions and short links, tested for attacks, mishaps and ease of use.

### Fixed
- Store: one malformed address could stop the whole server, without signing in. It answers "bad request" now.
- Store: deleting several revisions for good at the same moment could delete a wrong one, and release files
  uploaded at the same moment could go missing. Writes now wait for each other.
- Store: importing a project did not count its pictures and release files, so it could go past the space limit;
  the same design shared several times at once was counted several times.
- Store: while Cloudflare's keys could not be read, everyone was asked to sign in again and again. The keys read
  before now serve for up to a day, and without any the store says it is the server's trouble.
- Store: a token that names no person (a service's) was accepted when no list of e-mails was set.
- Store: half-written files left by a crash are cleared at the start; a damaged project or revision is named in the
  log, and a damaged revision no longer stops the download of the others.
- Revisions: a revision saved meanwhile from another computer went unnoticed, and yours did not say which one it was
  made from. It is told of now, and the history shows the branch.
- Revisions: a damaged newest revision no longer prevents saving the next one, and a link to a revision that does not
  exist says so in the dialog.
- Revisions on a phone: the dialog scrolls, so its lower half can be reached.
- Project manager: Enter on *Cancel* did the deletion; now it cancels. An empty name or a lost connection closed the
  dialog and lost what was typed; a status that was not saved stayed shown; *Refresh* without a connection emptied the page.
- The downloaded file of a project with a Russian name keeps its name.

### Added
- Project manager in Russian, with an RU / EN button; the Revisions dialog's remaining English texts, and the summary of
  what changed, in Russian.
- Project manager: *Undo* after a delete, *Try again* after a lost connection, *Sign in* inside a dialog, projects that
  open from the keyboard, and a layout for phones and narrow windows.

### Changed
- The status *Design* of a project is called *In design*.

## [3.443.0] - 2026-12-24

The explanations under a selected part, in Russian.

### Added
- With the interface in Russian, the explanation under a selected part in the inspector (what the part is, how it works,
  what is modelled and what is not, how to wire it, the sketch lines for it) is Russian for every part and model of the
  library, with that part's own values and units in it. Until now these were mostly English.
- Russian as well: the *Mirror* button and the No of its field, the notes of rectifier diodes, fixed regulators, heater
  transformers and optocouplers in the model lists, and the ways of a rotary switch.

### Fixed
- The explanation of the Noctua fans no longer says "undefined dB(A)"; a fan without a noise figure in
  the library shows none.
- Selecting a TA7642 AM radio IC stopped the inspector half way: its explanation and buttons did not appear.
- The explanation of a power transformer without a centre tap had a stray space before a comma.

## [3.442.0] - 2026-12-24

LEDs, thyristors, triacs and relays from their datasheets, tried on real ones.

### Added
- **Part from a datasheet** writes the models of thyristors, triacs and relays itself, instead of the AI. A thyristor or a
  triac fires at the datasheet's gate current (a triac in each quadrant), stays on, lets go at the holding current and
  has the datasheet's on-state voltage. A relay has its coil's resistance and inductance, pulls in and lets go at its
  two voltages, and moves up to four poles. The card shows what was measured on the model.
- A relay is drawn as its coil and its contacts, with pin numbers. The G5LE-1 and the common 5-pin SRD get their known
  pads and numbers.

### Fixed
- A thyristor (the library's BT151 and MCR100 too) with about 200 V DC or more on it could start switched
  on without any gate current. It now blocks until it is fired. (A triac with that much DC on it from the start still can;
  on AC, where a triac works, it blocks.)
- A 5 mm LED (T-1 3/4) got the footprint of a 3 mm one.
- A relay's coil had one end tied to ground in the model, and a contact named NC was taken for an unused pin.
- A datasheet whose drawing has no pin numbers (many relays) was refused: the pins are now numbered, and the card says so.

## [3.441.0] - 2026-12-23

Any part from its datasheet, made whole.

### Added
- **AI ▾ → Part from a datasheet…** reads the datasheet of any component (a PDF, or pictures of its pages), finds out by
  itself what the part is, and makes all of it: the symbol, the SPICE model, a footprint and a 3D body for each package,
  and the ratings. A card shows them for review with what the AI was unsure of; one button saves the part to My library
  and places it. It replaces *Tube from a datasheet* and *Transistor or diode from a datasheet*.
- Models by kind: transistors, FETs, diodes and zeners fitted to the datasheet's curves as before; op-amps, comparators,
  regulators, shunt references, optocouplers and passives written by the app from the typical numbers and measured
  against the datasheet on the card; other ICs a behavioural subcircuit written by the AI, tried in a test circuit and
  corrected once if it fails.
- Several circuits in a package: dual op-amps and gates are separate units with their supply; two diodes with a common
  pin (BAV99, BAT54C) are drawn together, and the model has both.
- Footprints: the app's own where the pads fit, else KiCad's, else drawn from the datasheet's land pattern, exposed pads
  and tabs included.
- Cheaper with models that can't read a PDF themselves (DeepSeek through OpenRouter): OpenRouter's reading of the pages
  is paid for once per datasheet, not with every question.
- Works better with cheap models: a bracket forgotten at the end of an answer is closed, and an answer that is not JSON
  is asked for again once.
- A rectifier tube's datasheet makes a rectifier: its drop from the curve or, when there is none, from the same tube.

## [3.440.1] - 2026-12-23

### Fixed
- **Animate shows one current with one kind of dots.** Each wire chose DC or AC dots by its own node's voltage, so the two
  sides of one resistor could differ: in the Gubin examples the feedback resistor had steady violet dots at the cathode
  and swinging pale ones at the speaker. Wires in series, also through a two-pin part, now share the choice; where their
  nodes disagree, the larger part of the current decides.

## [3.440.0] - 2026-12-23

### Added
- **Bad values in a file are named.** Text where a number belongs, or a negative resistance, is named with its part in the
  status line and in Checks, and the circuit is not simulated until it is put right. A number written as text ("4.7k") is
  read as the number.
- **A damaged board says what it lost.** The status line and the board's rule check list the footprints, tracks, vias,
  holes, texts and pours that could not be read.
- A share link that was cut short, or lost its text on the way, says so. Before, nothing happened.
- A KiCad project with no parts asks before it opens.

### Changed
- **The notes in the part lists are in Russian** in the Russian interface: about 700 of them, for transistors, op-amps,
  transformers, relays, motors, sensors, modules and more. Part numbers and makers' names stay.

## [3.439.0] - 2026-12-23

A test pass over the whole app, and the bugs it found.

### Security
- A part's name in a circuit file or a shared link could run as HTML in Checks and in the inspector, where the AI and
  DigiKey keys are within reach. Text from a file is now always text, and the pages forbid handlers written into HTML.
- A part number that starts with `=` or `@` is written as text in the BOM and order CSV files, so a spreadsheet does not
  run it.

### Fixed
- **Typed values.** `4k7` was read as 4 k, `4n7` as 4 n, `4R7` as 4, `10к` as 10 and `0.022мк` as 0.022 F; `1/0` was
  taken as 1 and `4.7kk` as 4.7 k. All common notations now work, what is no number is refused with a reason, and Escape
  drops what was typed. A resistor may be 0 Ω.
- **Dialogs hold the keyboard.** With Print, Settings, SPICE export and most other windows open, Delete, R, D and Ctrl+Z
  still edited the circuit behind them. The Board's PCB maker and router windows now close with Escape too.
- **Damaged files.** A circuit file with a broken wire or an unknown part crashed the opening and lost the circuit on the
  sheet. It is now refused with a reason. A damaged board opens without the items that cannot be read.
- Two CAD tabs: a reload showed the other tab's circuit.
- A full or blocked browser storage was not reported, and the circuit was gone after a reload.
- Board setup took a width of any size and then failed; the limit is 2 m.
- Escape leaves the wire and bus tools.
- Two links in the manual (Power sweep, Transient) went to the first page.

### Added
- Checks names designators that two parts share.
- Screen readers get a name for every dialog and for the fields that had none; focus moves into a dialog, stays there
  and returns.
- Russian texts for the sweep's fields, the Mouser key and the AI voicing window.

## [3.438.0] - 2026-12-23

An antenna part: a real load for a transmitter and a real signal for a receiver.

### Added
- **Antenna** (Passive › Antennas): matched 50 Ω, tuned from its data sheet (2450AT18A100 built in), quarter-wave
  whip, dipole, folded dipole, short whip, air loop and ferrite rod, with their own symbols. Impedance, resonant
  frequency, bandwidth and gain are fields; the impedance follows frequency in every analysis.
- The inspector plots VSWR and gives the power into the antenna, EIRP, field strength at a distance and the strongest
  harmonic, from the steady state or, for an oscillator or a modulated transmitter, from the last Transient run.
- **Reception**: a station of a given field strength, with AM or FM in the transient, drives the circuit through the
  antenna; the inspector shows the signal, the power the receiver takes and the loss by mismatch.

### Fixed
- The SPICE export wrote an RF inductor without its series resistance, which left the coil unconnected. It now writes
  the resistance, the winding's capacitance and the core's loss.

## [3.437.0] - 2026-12-23

The AI tests its own circuits with the app's instruments before it calls them ready.

### Added
- **Design from a description tests what it drew.** When the Checks are clear, the AI runs any of the app's
  instruments on the circuit and goes by the readings: it draws a corrected circuit, or confirms the design
  with the figures as measured. The box in the dialog turns this off.
- **Oscillators, timers and transmitters are run over time.** The Checks look at a steady state in which an
  oscillator is at rest, so one that never started passed them. Design now measures whether it starts, its
  frequency, level, modulation and harmonics, and sends misses back.
- **Edit by command measures before and after** when the request is about what the circuit does ("reduce the
  harmonics"), and corrects the edit when the readings miss it.
- **Oscillator test**, a new instrument for the assistant, Design and Edit.
- Transient: **Start → Operating point, nudged**, from which an oscillator starts at once.

### Changed
- The Design dialog's text box is lower, so its buttons stay on a small screen.

## [3.436.1] - 2026-12-23

The last marks in the examples that did not follow the rule.

### Fixed
- Examples 01 and 02: the signal input was named VIN, which is drawn as a supply. It is IN now, with a signal's
  filled arrow, and VOUT is OUT.
- Potentiometers in examples 05, 06 and 24 are RV1 (were R8, R1 and R1'), as in the other examples; a new motorised
  potentiometer is RV too.
- Example 07: the names +325V and +230V no longer touch the sheet's frame. Example 27: PVCC no longer touches the text of J1.

## [3.436.0] - 2026-12-22

Edit by command puts moved pins on the nets asked for.

### Fixed
- **A pin the AI moved to another net could stay joined to its old one.** The stub drawn at the pin ran
  into a wire next to it, so a part added in series was shorted. In trial edits on the examples about one
  in five came out with wrong nets. The stub now goes where nothing is in the way, or the connector sits
  on the pin itself.
- A pin moved to ground on a sheet with no ground symbol (an Arduino's GND pin alone) joins that pin's net.
- A net that has net labels gets another label instead of a sheet connector of the same name beside them.
- A wire put in place of a connector keeps clear of ground symbols.

### Added
- **The nets are compared after every edit.** Nets that touch and should not, or a net in pieces, are
  listed with the pins where it happens and go back to the AI to be corrected.

## [3.435.0] - 2026-12-22

One rule for every mark on the schematic, by the European and American standards.

### Changed
- **A supply has one mark**: an open orange arrow with its name (+5V, +12V, B+), whether a power rail,
  a sheet connector or a net label brings it.
- **A wire that goes on elsewhere has one mark**: a filled arrow with the signal's name, for net labels
  and sheet connectors alike. When the other end is on another sheet, its place (sheet and zone, 2/C4)
  is written under the name; on the same sheet the name is enough.
- **American designators** (IEEE 315, as in KiCad): V tubes, Q transistors, D diodes and LEDs, U
  integrated circuits, S switches, LS loudspeakers, J connectors, F fuses, RV potentiometers, BT
  batteries, DS lamps and displays.
- **A circuit saved with the old letters** (VL1, VT3, DA1) is renamed as it opens, with its notes,
  sketch comments and board; the status bar says so and Ctrl+Z brings the old names back. The file
  changes only when it is saved.
- A resistor's power rating is written after its value from 0.5 W up (47 kΩ 2 W); the marks inside the
  symbol are gone.
- A module placed on a board names its supplies with their sign (+5V, +3V3).
- The 32 examples follow the same rules: supplies upright, signals named so that none reads as a part.

## [3.434.0] - 2026-12-22

AI circuits of more kinds tried with the real model (transistor, op-amp, digital, Arduino, relay,
radio-frequency), and what they showed put right.

### Added
- **Edit by command corrects itself.** An edit that adds problems to the Checks, silences the output
  or could not all be made goes back to the AI with what the CAD measured, up to twice; the best
  state is kept, and one Ctrl+Z takes all of it back.
- **Every finished AI drawing is checked** for labels without a partner and for names over names,
  parts, pin numbers and wires, and drawn again when it has any.
- Designs with two RF ports are measured against the gain asked for by their S-parameters.
- Voltage regulators in TO-220 and larger cases have a Heatsink field; the Checks work out the
  chip's temperature on it.

### Changed
- **Net labels are drawn as schematics draw a broken line**: an arrow with the name beside it where
  the wire goes on at another arrow of that name. A name used once is just written over its wire,
  with no arrow and no dot. A wire named like a supply (5V, VCC, B+) has the power rail's open arrow. The examples' output names sit on their wires, not on stubs.
- A net the AI named like a part (D4, R5) takes a pin's name, so a wire is not read as a missing part.
- Part names and values stay clear of leads on tall chips and gates, on the sheet and in AI drawings.
- The AI sees which pins each model of a part has, and an output pin left open on purpose is not
  reported by the Checks.

### Fixed
- AI drawings: a label stayed on a wire whose other end had been wired after all, and looked like a
  broken connection.
- AI drawings: the lower wiper of a two-track motorised pot was left unwired.
- Edit by command: a new part could be joined by two wires that closed a loop, or by a wire through
  its own name.
- The oscilloscope read 0 V for generators above 25 kHz (a 7 MHz signal, for one).
- A supply symbol named "+12V" no longer shows "12V" again after its name.
- The assistant's Transient tool misread a net name with + or - in it (M-) as a sum.

## [3.433.0] - 2026-12-22

AI circuit creation tried with a real model (Claude Opus 5.6 through OpenRouter): designs, edits,
questions, Fix the checks and schematics from pictures.

### Added
- **Edit by command says what the edit did.** The answer names the problems that are new in the
  Checks and gives the output before and after (speaker power, oscilloscope channel 2),
  so a change that silences the circuit shows at once.
- **Claude Opus 5.6, Sonnet 5.6 and Fable 5.2** in the model list; Opus 5.6 is the default.

### Changed
- **Claude through OpenRouter uses the prompt cache.** The manual and the parts library, most of
  every request, were paid for in full on each question.
- **AI drawings keep wires off part names and values** (12 wires through text in 11 designs, now 1).

### Fixed
- Edit by command: a pin moved to a new net shared by several added parts was left unconnected.
- Edit by command: when a pin was moved off a net and a new part put on that net (a volume pot after
  the generator), the net's connector could go on the moved pin, which left the stage without its
  signal.
- Edit by command: a new connector is no longer drawn over a wire when there is a free side.
- Edit by command: a sheet connector without a partner could stay behind when the net already had
  a net label of the same name.
- The AI often wired a potentiometer backwards (silent at full volume): it is now told which end
  is which.

## [3.432.0] - 2026-12-22

AI design, editing and picture reading improved (the list from the 3.431.0 test).

### Added
- **Design measures what you asked for.** The model writes the output power, the THD it is
  measured at and the gain from the description as targets; the CAD runs the Power tab's sweep
  (−20 to +30 dB of the generator's level) and lists the power at that THD and the gain under
  **Measured**. Power short by more than 15 % or gain off by more than 3 dB goes back to the model
  with the readings, like a problem in the Checks.
- **Design keeps the best round.** If the last revision has more problems and missed targets than
  an earlier round, the earlier one goes back on the sheet and the answer says so.
- **Schematic from a picture draws live** while the AI reads the picture, with the bar over the
  sheet; Stop or Esc puts the circuit back.

### Changed
- **A change asked of the assistant is made in place.** "[[EDIT]]" answers go to Edit by command
  instead of redrawing the whole circuit, so your drawing stays and one Ctrl+Z takes it back.
- **Edit by command puts new parts next to what they join** (it searched from the sheet's corner
  before), and replaces a new part's sheet connector with a wire to its net where a clear straight
  or one-bend wire can run.
- **AI drawings are laid out in a worker** (sch-worker.js), so a big design no longer freezes the
  page for 5–15 s while it is placed and wired.

## [3.431.0] - 2026-12-22

AI circuit creation tested end to end: every example circuit given to Design from a description as a
model would answer it, drawn, simulated and compared with the example.

### Fixed
- **A drawn design could short a supply to ground.** A ground or rail symbol with no free place
  went on its first stub anyway, which could end on another net's pin (example 06 as the AI would
  answer it: B+ joined to ground). It now tries longer stubs both ways, and sits on the pin itself
  before it touches another net.
- **A net with no room for a wire or labels was left unjoined** (examples 24 and 25 with an Arduino
  board): it now ends in sheet connectors of its name at both ends.
- **An Arduino board's sketch could not be set** by Design from a description ("Sketch cannot be set
  this way"), so a designed microcontroller project ran the Blink sketch. The model now writes the
  sketch, and only lists the board's pins it uses.
- **A rating between the listed ones was refused** (a 16 V capacitor, an 8 W resistor), costing a
  correction round; it now takes the next listed rating up (never one below).
- **An answer with no readable JSON ended the design** (prose, or JSON cut off at the model's length
  limit, which also said "pick a stronger model"). It now goes back once for a corrected answer, as a
  design with problems does, in Design and in Schematic from a picture; the error says which it was.
- **A misspelt net name** (a net only one pin is on) went through silently and left the pin open; it
  is now a problem sent back to the model (mark a pin left open on purpose "NC").
- **Checks: "No DC path" for a transistor driven from an Arduino pin.** A microcontroller board's
  pins hold their level; a stepper driver module's EN, MS1–MS3 and SLP are pulled on the module
  (RST too on the DRV8825), so RST joined to SLP is fine; and a net label no longer counts as
  something that sets a net's level.
- Example 21's speaker model read "r" (the ideal load is "res"): same simulation, and the AI can
  redraw it.
- Schematic from a picture's card still said every pin ends in a sheet connector; it says how the
  CAD lays the circuit out.

### Changed
- **Design from a description is no longer only for tube amplifiers**: a supply, a filter, a 555
  timer or an Arduino project is designed too (no signal generator on a circuit that makes its own
  signal; the board's sketch written by the model). A 555 example in the dialog.
- **AI drawings are laid out faster**: the wire router keeps its search arrays between wires (the
  same drawings; the 25-part push-pull example 21 s → 11 s in Node).

## [3.430.0] - 2026-12-22

The AI tab's message box can be made taller or shorter.

### Added
- **Resizable message box in the AI tab**: drag its top edge up for room to write a long request (the
  conversation above gives up the space) or down to shrink it; the height is kept in the browser and a
  double-click on the edge goes back to two lines. The Send button stays at the bottom of the box.

## [3.429.0] - 2026-12-22

Touch on the schematic for phones and tablets.

### Added
- **Touch.** One finger on empty sheet pans and two fingers pinch to zoom about their middle; a
  finger on a part or wire drags it as the mouse does; a tap is a click (select, Wire tool corner,
  the wire's voltage and current in the status bar); a double tap is a double click; a long press
  (half a second) opens the part's or the sheet's menu, and the next touch closes it.
  The page no longer scrolls or zooms under the sheet.

## [3.428.0] - 2026-12-22

Voltage and current stickers stay readable when the schematic is zoomed out.

### Added
- **Settings → Readouts zoomed out.** *Grow to stay readable* (default): zoomed out so far that the
  stickers would be under about 8 px high (a big sheet at Fit), each is drawn larger about its own
  middle, up to 3×; where grown stickers would cover each other the signal voltages stay first,
  then DC voltages, then currents, and the rest come back as you zoom in. *Sheet size* keeps the
  old behaviour. Printing and exports always use the sheet size.

## [3.427.0] - 2026-12-21

Start screen: recent files and a filter over the examples; My library folds while empty.

### Added
- **Recent files on the start screen**: the newest eight, with the time or date; one click opens one again.
- **Find an example** box and a button per kind (All, tube amplifiers, transistor circuits…) over the
  gallery; Enter opens the first example left.

### Changed
- The parts panel's **My library** list starts folded while it is empty; *+ Add part…* and *Parts
  library…* sit on one line under its title, folded or not.

### Fixed
- Dialogs sit over the panels' drag handles, which took clicks meant for a dialog.

## [3.426.0] - 2026-12-21

Build report: one PDF with everything needed to build and check the circuit.

### Added
- **File ▾ → Build report….** A deterministic A4 PDF: Checks, power (output, dissipation), THD at
  the signal level, the frequency response of each output (with the generator that drives it), every
  tube's and transistor's operating point, every part against its ratings, then the sheets and the
  bill of materials. The same circuit gives the same bytes.
- `BomLib.pdfPages` gives the BOM's PDF pages to other documents.

## [3.425.0] - 2026-12-21

Find on the schematic.

### Added
- **Find (Ctrl+F, also Edit ▾ → Find…).** A find bar at the top right of the sheet: type a
  designator (R5), a value (47k), a part or tube name or any text of a part; the matches are
  counted, ordered sheet by sheet in reading order and framed in orange; Enter / ↓ and Shift+Enter
  / ↑ step through them, each one selected and centred in view; Esc closes.

## [3.424.0] - 2026-12-21

Command search: every command of the CAD by name, from the keyboard.

### Added
- **Command search (Ctrl+K, also ? ▾ → Command search…).** Type a few letters of any menu item
  or toolbar button (File, View, Edit, Analyze, AI, Help, the tools), an example by its title, or
  a part to find in the parts panel; ↑ ↓ and Enter run it, Esc closes. The commands used last
  come first. In Russian the English names match too.

## [3.423.0] - 2026-12-21

### Fixed
- Find part numbers asked Mouser for twice the simulated heat as the resistor's power ("1M ohm 1/1562546W through hole resistor"); it now asks for the rating bought (the standard step, ¼ W at least through-hole), as DigiKey is asked.
- A surface-mount trimmer (TC33 footprint) was searched as a panel pot (RV16AF suggested for a TC33 line); it is now Bourns' TC33X by its number.
- Mouser: a part by its number was asked by the bare number ("1608" finds every 1608-size part); now with its maker and dashes, as DigiKey ("Hammond 1608", "3296W-1-104"). "Ceramic Disc Capacitors" are ceramics (they were dropped), "Rev Audio" pots are not volume pots (they were taken as log), and an SMD ceramic with no size says SMD.
- A part sold only by the reel (5,000 for one board) could be "best" and Use all best put it on the line (a $632 line in example 31); it is now last, like a part of another package.
- The total row's empty Load and Unit price cells did not step aside with their columns, so the table scrolled sideways.
- The package was said twice ("TO-92-3 / TO-92-3").
- The page's columns grew to their widest content: a wide BOM table pushed the right panel off the screen (the window scrolled sideways, its edge cut off). The sheet's column now shrinks to the window, so the BOM's own narrow-screen layout takes over.

### Changed
- A best part that does not quite fit (another package, lead pitch, power or voltage unsaid, a reel) shows ⚠ and the reason in its shop box; Use all best leaves it and says how many it left; Choose shops does not count it.
- Choose shops: a choice that cannot buy every line shows its total with "without N lines" under it, not in bold.
- With all three shops on 1440–1920 px screens the number cells narrow, Choose shops… sits under Total, and Unit price steps aside below 1100 px of panel, so LCSC # and Line total stay in view.

### Added
- tests/shop-sim.mjs: simulated DigiKey (Product Information v4 KeywordSearch / ProductDetails) and Mouser (Search API v1 keyword / part number) answers in their published formats, with the look-alikes real searches return (other values, lower ratings, SMD look-alikes, trimmers and digital pots, safety capacitors, reels, out of stock, obsolete). Unit tests rank every kind of line through it; `node tests/shop-sim.mjs "<keywords>"` prints both answers; `routeShops(context)` serves them to Playwright.

## [3.422.0] - 2026-12-21

### Fixed
- BOM order files: the LCSC and Mouser files took the line's Part number and maker even when the shop's number was another maker's part of the same value (the shop got two different parts on one line). Each file now names the part its own number stands for.
- BOM: what Use, Use all best, Choose shops, Best part and Clear results did was wiped from the status bar at once by the simulation that followed; it now stays a few seconds.
- BOM: at 1280 px the shop columns were hidden and the prices off the edge. On a narrow panel the Load column goes first, then a keyless shop column with nothing in it, then Unit price; the shops and the Line total stay.
- DigiKey's garbled short descriptions ("100NF4 5%V") are replaced by its detailed one.

### Changed
- BOM: a suggestion sits in its shop's box with Use beside it and its price under it: each line two text lines high (was three or four).
- BOM: Bill of materials and prices button in the Circuit panel. A keyless DigiKey # or Mouser # column says "add key" in its header.
- BOM: valves, speakers, sockets and other parts no shop's search sells have no Find or Search buttons, and Choose shops leaves them out and says so. A line Find found nothing for no longer offers Find again beside "nothing found" (▸ → Search again does).
- Choose shops says why a choice is unavailable (no key, no prices yet) and that shipping must be typed to compare the lowest bill.
- Shorter status after Find ("Found for 15 lines: DigiKey 4 · LCSC 10; 3 no shop sells…"); "0 of 15 with part numbers" instead of "0/15 numbered".

## [3.421.0] - 2026-12-21

Through-hole parts are found in every shop, and a line's details put the shops side by side.

### Added
- BOM: a line's details (▸) put the shops side by side once two have a price: each shop's number (on the line, or found), stock, unit price and cost for all the boards, the lowest marked, with *Buy here*.
- `scripts/bom-shops-live.mjs`: a live check of DigiKey, Mouser and LCSC over 35 through-hole valve-amp lines.

### Fixed
- Through-hole search, checked live over 35 typical lines: DigiKey now finds 35 (was 33), Mouser 34 (was 28), LCSC 30 (was 26).
  - DigiKey: pots were never found (the parameter is now "Resistance (Ohms)", with no unit); safety discs (X1/Y1, rated in VAC or for Safety) are no longer offered for a 47 pF line.
  - Mouser: electrolytics were never found ("Aluminium", "500 Volts", "10volts"); a ½ W part was offered for a 2 W or 5 W line when its words left the power out. The power is now read from the maker's number (CF1/2, MFR-25, PR02, FMP300, KNP500, RSMF2); a part with its power or voltage unsaid comes last.
  - LCSC: leaded film and disc capacitors are looked up in JLCPCB's list at each lead pitch (5–27.5 mm), the board's first: 47 nF, 100 nF, 220 nF and 4.7 nF film at 400–630 V are found now; rows with an empty description take their value and voltage from the list's own fields.
  - Values are exact: a 68.1 kΩ is no longer offered for 68 kΩ (the match was within 1 %).
  - A small ceramic prefers C0G (NP0) to Y5P / Y5S / X7R; the footprint's lead pitch (BOX-15, DISC-5.08, RADIAL-…-P5) puts parts of that pitch first. A part of another package, pitch or mounting comes last whatever *Best part* says.

## [3.420.0] - 2026-12-21

### Added
- BOM: Best part (BOM options ▾): Balanced, Cheapest, Most stock or JLCPCB basic first decides how Find ranks the parts it found in every shop. Changing it reorders what was found without searching again.
- BOM: Choose shops… (in the Total row and BOM options ▾) picks the shop for every line: cheapest per line, the lowest bill with shipping and minimum orders (every set of shops tried), or one shop only. Each choice's parts, shipping, total and left-out lines show before Apply; one Undo takes it back. Shipping, free-shipping threshold and minimum order per shop are typed once.
- BOM: a line's details (▸) list Mouser's parts that fit, best first, each with Use.
- BOM: when JLCPCB has nothing that fits, the LCSC # cell links to LCSC's own search for the line (lcsc.com ↗); LCSC sells far more through-hole parts than JLCPCB stocks.

### Changed
- LCSC search for a through-hole resistor also asks JLCPCB's other body names for the rating and the body one size up.

## [3.419.0] - 2026-12-21

### Changed
- BOM, Find part numbers: each shop is searched from the line's own value, kind, rating and the board's package. LCSC and Mouser were searched with DigiKey's suggested part number even before it was used. The line's own part number (typed, or taken with Use) is still looked for, and comes first when the shop has it.
- BOM: the Part number is filled only by the Use in its own cell (or Use all best). The Mouser # and LCSC # cells' Use fill only their own number.
- LCSC: a through-hole resistor is also asked by value in JLCPCB's body sizes for its rating (the words find few), and the answers are ranked together. A part JLCPCB has none of now still shows, ranked lower, and a part with just enough left ranks lower ("few left").

### Added
- Mouser: with no part number on the line (or none Mouser sells), a search by the line's value, rating and kind, ranked like DigiKey's.
- BOM: ✕ beside a line's Part number clears its search results; Clear results beside Use all best clears every line's. The numbers on the lines stay.

## [3.418.1] - 2026-12-17

### Fixed
- BOM: a line with a part number that JLCPCB does not stock (a 100 Ω Stackpole RNF14FTD100R, say) got no LCSC suggestion, even when JLCPCB has a part of the same value and ratings; the LCSC # cell showed only "—". It now offers the best such part, marked "≈ …, another maker", and its Use puts the LCSC number on the line and keeps the part number. Find counts these lines in "LCSC: numbers for …".

### Added
- BOM: Search (or Retry after a failed search) beside the LCSC # box searches that line alone.

## [3.418.0] - 2026-12-17

### Added
- BOM: pick the shop each line is bought from (DigiKey, Mouser or LCSC) with the circle in its column. The line's unit price and total come from that shop only, never mixed with another shop's price. When nothing is picked, the line uses the first shop with a price (shown with a paler circle). The pick is saved with the circuit.
- BOM: a Total row at the foot of the table, kept in view while scrolling, with each shop's lines and cost and the whole bill.

### Changed
- BOM: each order file (DigiKey, Mouser, LCSC) holds only the lines bought from its shop, plus lines with no shop. The Unit price cell says where its price comes from.

## [3.417.2] - 2026-12-17

### Fixed
- BOM, Find part numbers: LCSC numbers were found for no line after the first line jlcsearch refused. jlcsearch now answers "Invalid search" to vague words (a choke's "2.5H"); such a search now counts as nothing found, and a line whose LCSC search fails no longer stops the search for the other lines (only three failures in a row do, when the service is down). The status says how many lines failed.

## [3.417.1] - 2026-12-17

### Fixed
- BOM: a column's width is saved at every step of the drag, so it is kept however the drag ends, and a width set in another window of the app is no longer put back by this one.

## [3.417.0] - 2026-12-17

The BOM gets a column for each shop. **Find part numbers** now searches every shop it can reach.

### Added
- *DigiKey #*, *Mouser #* and *LCSC #* columns. Each takes a typed number, shows that shop's stock and its price at the quantity bought, links to the part's page, and offers what Find found with Use.
- Mouser: Find part numbers looks up the line's part by its maker's number with your own Mouser Search API key (options ▾ → Mouser key…). The key is kept in this browser only, and searches are paced to Mouser's 30 a minute.
- A *Mouser BOM Tool* order file. Each order file (DigiKey, Mouser, LCSC) carries only its own shop's number, with the maker's number beside it.
- You can drag column widths (a header's right edge, or ← / → on it), and the app keeps them. A double-click or *Reset column widths* sets them back. The options menu can hide each shop's column.
- When the LCSC # is another maker's part than the part number, the line says so. In the details, each "in use" names the field it fills (Part number or LCSC #).

### Changed
- The unit price falls back to Mouser's, then LCSC's, when DigiKey has none.
- LCSC no longer offers fuses, thermistors or varistors for a resistor line.
- The LCSC # input moved from the line's details into its column.

### Fixed
- The column headers showed two tooltips at once (the app's hint and the browser's title).

## [3.416.1] - 2026-12-17

LCSC numbers that Find part numbers suggests fit the board better.

### Fixed
- A line's own part number takes the LCSC part in the board's mounting and package: at LCSC "1N4007"
  is also an SMA diode, and a DO-41 footprint now gets a DO-41 one (an SMA one is marked ⚠).
  SO-8, SOP-8 and SOIC-8 count as one package, and PDIP as DIP.
- A film line is no longer offered safety (X2, Y2) capacitors, nor a ceramic line feed-through ones.
- A Y5V or Z5U ceramic ranks lower, with the reason (it loses most of its value under voltage).
- When jlcsearch's database is busy (503), Find asks again up to three times, waiting longer each
  time, instead of once; a refused request is not asked again.

### Added
- The *No LCSC #* filter chip, shown once LCSC numbers are in use or searched for.

## [3.416.0] - 2026-12-17

**Find part numbers** now also fills in LCSC numbers.

### Added
- Find looks up each line's LCSC number in JLCPCB's stock through jlcsearch (jlcsearch.tscircuit.com, no key). It first asks for the very part the line names, or DigiKey's best for it, then for parts that fit the line's value, rating and board package. Candidates are ranked like DigiKey's, and JLCPCB basic parts rank first.
- The line shows the LCSC suggestion, and its ▸ details list *At LCSC, in stock at JLCPCB* with a Use button and an LCSC link for each part. *Use* and *Use all best* put the LCSC number on the line in the same Undo step.
- Lines that have a part number but no LCSC number are searched too. Without a DigiKey key, Find searches LCSC only and no longer opens the key dialog.
- Tests: tests/bomfind.test.mjs runs against jlcsearch's real answers (tests/fixtures/jlcsearch), and e2e 06 checks the LCSC step.

## [3.415.0] - 2026-12-16

The BOM tab is redesigned, and **Find part numbers** fills in the lines that have none from DigiKey.

### Added
- **Find part numbers** (the BOM's main button): every line with no part number is searched on DigiKey
  (your own key) the way the distributors' BOM tools match a line, by its parameters (bom-find.js):
  kind and value, a capacitor's voltage rating (a film capacitor's DC one), twice the simulated
  dissipation for a resistor, a pot's taper, the mounting and chip size of the board footprint; a
  part named by its number (1N4007, Hammond 1608) by that number. In-stock parts are searched first.
  Parts that do not fit are dropped (another value, a lower rating, trimmers for a resistor, digital
  pots for a pot); the rest are ranked Active first, then stock for all the boards, the price at the
  quantity bought, and no bigger a rating than needed; a part sold only by the reel ranks lower.
  The best is offered on the line with *Use*; the line's details list up to five with their reasons;
  *Use all best* puts them all on in one Undo step, with package, price, stock and lifecycle.
  Checked live on DigiKey with 21 typical lines (19 found on the first try, the two pots after
  their search words were changed); its real answers are kept as test data (tests/fixtures/digikey).
- Filter chips above the table (All, No part number, Over rating, No price, Stock / lifecycle) with
  counts, a filter box, sorting by any column, and a "no lines match" state with *Show all lines*.
- A line's details (▸): LCSC number, schematic and simulation, package, DigiKey's description,
  lifecycle, price breaks, datasheet, and the parts Find found, with *Find others* for an
  alternative to a number already in use.
- The part number cell shows its state: not checked, suggested, stock, out of stock, Not For New
  Designs, Obsolete. Look up keeps DigiKey's lifecycle with the part.

### Changed
- The BOM's head is one row: the summary (lines, parts, how many have a number, cost), boards,
  *Find part numbers*, *Export ▾* (TXT, CSV, XLSX, PDF, DigiKey and LCSC order files) and an options
  menu (tube sockets, sources & instruments, *Update prices and stock*, *DigiKey key and currency…*).
- The table: *Part* (value, with kind and rating under it) replaces Item / Description / Value /
  Rating; *Load* shows the simulated worst case with a bar against the part's rating (green, amber
  over 80 %, red over 100 %); the package moved under the part number; the LCSC number into the
  line's details. Cells one types in look like text until pointed at. The exports keep every column.

### Fixed
- A film capacitor looked up on DigiKey was read at its AC voltage rating (200 V for a 400 V DC
  part), so the BOM warned it was under-rated.
- DigiKey's missing stock figure counted as "none in stock"; it is now "stock not given".
- The panel under the sheet could widen the window's middle column past the screen with a wide
  table, hiding the inspector.

## [3.414.0] - 2026-12-16

The AI assistant no longer gets stuck on a long instrument run.

### Fixed
- **Power-on run by the assistant failed on long runs.** Reading a long power-on record (example 07's
  30 s cold start has 250 000 points) overflowed the stack (`Math.min(...array)`), so the run ended
  with "Maximum call stack size exceeded" instead of its readings.
- **A run could hold the answer up for minutes.** Each instrument run the assistant starts now has a
  time limit (View ▾ → Settings… → *AI instrument runs*, 2 min by default). At the limit the run is
  stopped and what it has goes back to the assistant (a power-on run stopped part way keeps its
  capacitor peaks and tube currents so far), which is told the run was cut short and answers.
- **Stop on a running line stops that run only**; the assistant still answers with what it has.
  Stop while it writes still stops the answer.
- The waiting for the simulation no longer leaves a 5-minute timer behind that failed later.

### Changed
- A running line shows its progress (the power-on run: percent and circuit time reached) and when it
  will be stopped; a run cut short reads "stopped after N s · part of the run".
- The assistant is told which runs are slow and to answer questions about choosing or swapping a
  part from the circuit's voltages and the parts' ratings, running an instrument only when a figure
  only it gives decides the answer, with the shortest duration that shows it.

## [3.413.0] - 2026-12-16

Reference traces in the Bode plotter, the oscilloscope and the spectrum analyzer.

### Added
- **Reference traces.** Each instrument has a *Reference traces* card: *Keep current* stores what
  is on screen now (up to 4, named and coloured, kept in this browser), *Load measurement…* reads a
  CSV or REW text export (frequency, dB, phase for Bode; time, CH1, CH2 for the scope; frequency,
  dB for the spectrum), *Save CSV* writes the live trace. References are drawn dimmed under the live
  one. The Bode table gets a *Δ vs* row (the largest difference 20 Hz–20 kHz, or the level
  difference at 1 kHz for a measurement); the spectrum's harmonic table a *Ref* column; the scope
  says how far off screen a reference's DC level is when it is.

## [3.412.0] - 2026-12-16

The power transformer checks its own load: heaters, HT current and VA.

### Added
- **Power transformer budget.** A catalogue power transformer (Hammond 300, 290/291, Antek) shows in the
  inspector the DC load on its HT winding against its rating (and the current per half), each heater
  winding against what the tubes on the sheet draw from it (with the number of tubes; a 12.6 V heater
  with a centre tap counts on 6.3 V), and the load of all windings in VA against the rated VA.
- **Checks** warn when the HT winding carries more than its rating, when the heaters at one voltage draw
  more than the windings at that voltage give, and when no transformer on the sheet has a winding for a
  tube's heater voltage (add a heater transformer, or note a DC heater supply).
- Tests: heater parsing and budget, HT current from the winding's resistances
  (`tests/transformers.test.mjs`); `tests/e2e/06c-power-budget.mjs` on example 07's 373BX and a 370AX.

## [3.411.0] - 2026-12-16

Every gallery example opens with no warnings, and a pin left open on purpose can say so.

### Added
- **No-connect mark.** Right-click a pin → *Mark pin … not connected*: a blue X is drawn on it and Checks
  no longer lists it as unconnected; right-click → *Clear not connected* takes it off. A marked pin that is
  wired after all turns the X red and Checks says so. Saved with the circuit (`params.nc`), undone with
  Ctrl+Z, written to KiCad as its `no_connect` flag and read back from one when a KiCad project is opened.
- Test `tests/e2e/05f-gallery-clean.mjs`: every gallery example opens with no Checks warnings; the mark,
  its warning, undo and the KiCad round trip; the empty sheet's counts.

### Fixed
- Example 11 (car tachometer): its zener got 1.45 W against a 1 W rating from the 15 Ω feed resistor of the
  original; 100 Ω now, about 0.16 W.
- Example 12 (simplest 555 oscillator) listed the 555's discharge pin as unconnected; it is marked not
  connected.
- An empty sheet showed *Parts · wires · nets* as 1 · 0 · 1 (the title frame counted) and offered
  *Renumber designations*; it shows 0 · 0 · 0 and no button.

## [3.410.0] - 2026-12-16

### Added
- **Solder joints in the board's 3D view, the STEP export and the thermal map.** Every lead through a
  drilled pad has its joint: the solder filling the hole round the lead, the fillet on the pad on the far
  side (under the board for a part on top, on the top copper for a part on the bottom) and a thin
  meniscus on the pad on the part's side, left out where a body of the part covers the pad (a relay, a
  header's base). The STEP writes each as a solid of its own (`R1-solder-1` …); checked in OpenCascade:
  every solid valid, no joint overlapping any part. With the thermal map on, a joint shows the board's
  temperature where it is; the map's plated holes count the solder filling them. Checked against
  MöbiusCAD on example 25's relay board: K1 57.6 °C on average there, 58.8 °C on the map; the board
  57.8 °C at most there, 58.7 °C on the map.

### Fixed
- The MöbiusCAD export gave a part on the bottom of the board no solder joints (they were looked for on
  the unmirrored pads); the joints now also have the meniscus on the part's side, so they show from the
  top in MöbiusCAD instead of reading as plain rings.

## [3.409.0] - 2026-12-16

### Added
- **File ▾ → Close project**: closes the circuit and its board together. The sheet empties,
  the Board tab goes back to the Schematic (a board window of its own and its 3D view close),
  and the start screen comes up. Unsaved changes are asked about first; only this browser
  tab's project closes.

### Fixed
- The board's 3D view, left open while another circuit was opened, kept showing the old
  board (it only followed with the thermal map on). It now shows the new circuit's board at
  once, framed anew, and follows parts placed or given a footprint by their part number.
- Browser storage keeps a circuit and its board as a pair also when a board save from one CAD
  tab comes after another tab stored its circuit.

## [3.408.0] - 2026-12-15

### Added
- **Five new tube examples in the gallery**, in a new group *Tube preamps, headphones, supplies*, each simulated,
  compared with ngspice (all nodes within the usual limits) and with a routed board (0 open, 0 rule messages):
  - *RIAA phono preamp, 12AX7 + 12AU7*: a moving-magnet cartridge playing a record cut with the RIAA curve, a
    12AX7 stage, a passive RIAA network (3180, 318 and 75 µs), a second 12AX7 stage and a 12AU7 cathode follower;
    0.92 V out for 5 mV at 1 kHz, flat within 0.4 dB from 20 Hz to 10 kHz.
  - *Guitar preamp with the Fender tone stack*: a Strat-style pickup, a 12AX7 stage, the blackface Fender
    treble-bass-middle stack (pots that turn under Animate) and a 12AX7 make-up stage; about 3 Vrms out.
  - *SRPP line stage, 6922*: two triodes in series at 10 mA from 250 V, the heaters raised to +80 V for the upper
    cathode's Vhk; gain 15, output impedance 1.6 kΩ.
  - *Headphone amplifier, 6N1P + 6N6P*: a gain stage direct-coupled to a cathode follower at 23 mA, 300 Ω headphones
    (Thiele–Small model); 1.5 V, 7 mW for 70 mV in.
  - *Regulated B+ supply, 5Y3GT + IRF820*: 280-0-280 V, a 5Y3GT full-wave rectifier, an IRF820 source follower on a
    zener string; 249 V at 25 mA, the ripple down from 2.8 V to 18 mV rms.

### Changed
- **Gallery pictures show the circuit, not the sheet.** Each example's picture is cropped to its circuit (the
  border, the zones and the title block left out) and drawn finer, so its parts and values can be read on the
  card; all pictures redrawn.
- **An example, or any file, opens zoomed to its circuit** on the first sheet instead of to the whole sheet, so a
  small circuit on an A3 sheet is not lost in the middle. *F* (Fit) still fits the sheet.

### Fixed
- A resistor rated at a power between the board's steps (4.5, 7, 7.5, 12.5 or 15 W) got the 0.25 W footprint
  on the board; it now gets the next larger axial pattern, and above 20 W wire pads.

## [3.407.0] - 2026-12-15

### Changed
- **The CAD starts about twice as fast.** On a slow computer (Chromium with the CPU slowed four times) it was ready in
  1.5 s instead of 3.2 s, and on a 20 Mbit/s link in 2.3 s instead of 4.1 s.
  - The parts panel draws each part's symbol when its row scrolls near view, instead of drawing all 600-odd at
    start (a third of the start time).
  - The Russian text of the interface and its hover hints (about 1.1 MB) is fetched only when the interface is
    Russian. Switching to Russian fetches it first, so the first switch takes a moment; a page that opens in
    Russian loads it at its start as before.

## [3.406.1] - 2026-12-15

### Fixed
- The board of the circuit before no longer shows up after opening another circuit. Every
  board was listening to every CAD tab in the browser, so with the CAD open in two tabs (or
  a second CAD window) a board took the other tab's circuit and board, and saved it back onto
  the wrong circuit; a board save still on its way when another circuit was opened was kept
  with the new circuit too. Now each board is paired with the CAD tab that opened it (`?cad=`
  in its address) and with the circuit it was loaded for: a save for the circuit before is
  dropped, a board window brought up from another CAD tab takes that tab's circuit, a circuit
  opened while the board routes waits until the routing has stopped, and browser storage keeps
  a circuit with its own board when two tabs write it.

## [3.406.0] - 2026-12-15

### Added
- **Every change is now tested in Safari's engine (WebKit) and in Firefox as well as in Chromium.** A new smoke
  test (`tests/browsers.mjs`, `npm run test:browsers`) walks the main paths a user takes: the start screen's
  gallery opens example 14 and it simulates, a part is added and undone, the circuit is saved and opened again,
  the 555 astable's transient swings its output, Blink on the UNO switches D13, the Board opens with the
  circuit's parts, the interface switches to Russian and back, and the tracer, oscilloscope, spectrum analyzer,
  Bode plotter and manual load, all with no page errors. CI runs it for both browsers on the source and on the
  packaged build. The manual and README now list Firefox as tested.

## [3.405.0] - 2026-12-13

The manual is now a book with pictures and animations.

### Added
- The manual (`help.html`, `help-ru.html`) reads one topic at a time: a contents tree
  that opens by chapter, a home page and chapter pages with picture cards, Previous / Next
  at each topic's foot, an "On this page" list on long topics, a search that lists every
  matching topic with the words marked (Enter opens the first, `?q=` searches at once),
  Alt+← / Alt+→ between topics. Links and `#ids` still open the right place.
- 59 pictures and short animations taken from the app itself, in English and in Russian:
  the CAD window, toolbar, every menu, parts panel and preview, inspector, placing and
  wiring, probe, Checks, all analyses, the four instruments, markers, power-on, the Board
  (screen, drag, auto-route, Design from scratch, rules, thermal map, 3D, exports,
  construction and outline sketch), every dialog, Add part, parts library, blocks, sheets,
  window tabs, Animate and the AI tab. Animations play while on screen, ▶ / ❚❚ stops them,
  a click enlarges any picture. `node tests/help/run.mjs` takes them again.

### Fixed
- In Russian the parts search finds Russian names too ("резистор", "конденсатор", "дроссель").
- Russian texts that were still in English: the Blocks dialog, the Parts library's notes and
  the share link's note.
- Chapter 5.5 (Parts library) sat under chapter 6 in the manual's contents.

## [3.404.1] - 2026-12-13

The AI settings window is laid out cleanly again.

### Fixed
- AI settings: on the Claude, ChatGPT and Gemini tabs the Other tab's base URL field showed up in the label column and pushed every row out of line, leaving the API key and Model fields as narrow empty boxes. Now each tab shows only its own rows: labels in one column, full-width key and model fields, the "Get a key" link under the key, and Load list beside the model. On a narrow window the fields shrink instead of spilling out of the window, and the buttons wrap.

## [3.404.0] - 2026-12-12

The AI assistant runs the app's instruments itself while it answers, and answers with what they measured.

### Added
- AI assistant: it can run the instruments and analyses on the circuit and read their results before it answers: the **oscilloscope** (any net's steady-state waveform: DC, AC, peak to peak, frequency, THD and one cycle), the **spectrum analyzer** (harmonics in dBc, THD, hum lines), the free **transient** (nets, currents and expressions, with frequency, rise time, overshoot, settling and a spectrum), the oscilloscope's **power-on** run (B+ settling, capacitor peaks against their ratings, cold cathodes, surges), the **Bode plotter** from the generator to any net and the **loop gain** with its phase and gain margins, **Noise**, the **Power** sweep, the parameter **Sweep**, the **DC sweep** (a value or the temperature), **Tolerance**, **Listen**, **RF** and the **curve tracer** (a tube's or transistor's curves around its operating point, gm, rp, µ). It runs several rounds when it needs to; nothing it runs changes the circuit.
- Each run is a line in the conversation: the instrument, what it measured and how long it took. Click it to see the readings the assistant got; **Show** opens the instrument's window or tab with the run. Stop stops a run and the answer. A follow-up question keeps the readings.
- Manual 18.16 (English and Russian), README, a new example question in the AI tab.

## [3.403.0] - 2026-12-12

Pin 1 of a connector is now easy to find, in 3D and on the board.

### Added
- 3D: a connector's pin 1 is red, with a red dot on the body next to it, and pin 2 is blue. This covers KiCad connectors (headers, housings, sockets, terminal blocks, shells, jacks) and the app's own pin headers, terminal blocks, jacks and Molex headers.
- 3D: the latch is shown in orange. That covers the app's Molex headers that have one, and KiCad housings of latched families (Molex Mini-Fit, Micro-Fit, Mega-Fit, Ultra-Fit, Nano-Fit, Micro-Lock, Pico-Lock, Sabre; JST XH, VH, XA, PUD), on the wall the pins sit away from.
- Silkscreen: the app's pin headers, terminal blocks and jacks (RCA, 3.5 mm, 6.35 mm, Neutrik) get a small arrow just outside the outline pointing at pin 1, as the Molex headers already had. The courtyard is unchanged. A row of pins made in the footprint editor gets the arrow too. KiCad footprints keep their own mark. The XT connectors keep their + and − marks, since their pin 1 is −.

## [3.402.0] - 2026-12-12

KiCad footprints get real-looking 3D bodies. Before, most of them were a plain grey box: connectors, ICs, relays and cans included.

### Added
- 3D body shape **Connector**. Its kinds are pin header, right-angle pin header, pin socket, wire-to-board header (open on top, pins inside), right-angle header, screw terminal block, shell with a mouth (USB, RJ45, D-sub) and round mouth (barrel, audio jack). The **Mouth** setting says which side the plug goes in. The footprint editor's *3D body* section has it, with a Russian translation.
- **Leads** on a box body: gull-wing leads from the body's sides down onto the surface-mount pads round it.

### Changed
- A KiCad footprint with no body set gets one from its name and pads:
  - The app's own detailed package where it draws one: pin headers, terminal blocks, electrolytic cans, LEDs, HC-49 crystals, the 6 mm button, Omron relays, TO-220/247/126/92, SOT-23/223/89, DPAK, D²PAK, SMA/SMB/SMC, chips, axial resistors, DO-41 and 5×20 fuse holders. It is turned and moved until its pads land on the footprint's.
  - A connector body for JST, Molex, TE, Hirose and IDC headers, USB/RJ45/D-sub/HDMI shells, barrel and audio jacks, and terminal blocks. Heights are typical for the family, and a `_H…mm` in the name wins.
  - A black body at the family's height for QFP, SOIC, SSOP, TSSOP, MSOP, SOT-23-5/6, QFN, DFN and BGA, with leads where the package has them.
- A built-in package body lines up its own leads with pads up to 0.3 mm off (was 0.15 mm), so KiCad's slightly different pad positions keep the package's leads.

## [3.401.0] - 2026-12-12

Add part… finds more of the app's own parts, takes chip resistors and capacitors by their number, and lists every candidate by relevance. These gaps turned up when connectors, passives, LEDs, crystals, relays, switches, fuses and logic ICs were run through the dialog.

### Added
- Add part… looks up every part of the panel that is sold by a number, not just the semiconductors. That covers relays (G5LE-1), logic ICs (74HC595), thyristors (by their own kind), optocouplers, motor and gate drivers, sensors, MOVs and connectors. Before, a G5LE-1 gave only KiCad's unsimulated symbol, though the app has the relay.
- A chip resistor or capacitor whose number holds its value (Yageo RC, Vishay CRCW, Panasonic ERJ, Samsung CL, Murata GRM, KEMET C…C, TDK C…) is the app's own resistor or capacitor at that value, badge *App's part · value from the number*. It is simulated, and the board takes its chip footprint from the number.
- With the AI, a resistor, capacitor (electrolytic when polarized), inductor, LED, crystal or fuse becomes the app's own part at the AI's value, badge *App's part · AI's value*.

### Changed
- All candidates are one list, best match first: the number, then without its ordering letters or under another name, then longer names, then equivalents. At the same match the app's parts come first, then the SPICE library, KiCad and the AI. The kind list still filters all of them.

### Fixed
- A model the app can't read is skipped, with the reason, and the next candidate is shown. One example is a 74LS PSpice model built from PSpice's digital gates, which used to be reported as a "lossy transmission line".
- A KiCad symbol whose footprint filter names another pin count (74LS90: DIP?12* for pins up to 14) gets a footprint with as many pads as its highest pin (DIP-14), not DIP-12.

## [3.400.0] - 2026-12-12

Add part… can add a part the AI finds that needs no SPICE model, such as a connector.

### Fixed
- A part the AI knew but that has no SPICE model (a connector such as Molex 22-23-2031, a switch, a fuse holder) gave no candidate, so nothing could be saved. It is now a candidate marked *AI pinout · verify*. It gets KiCad's symbol and the footprint the AI names when KiCad's libraries have them, else a box with the AI's pins, plus other footprints with as many pads. It is saved and placed like any part, drawn and on the board but not simulated.
- Footprints named by rows × columns (`_1x03_`, `_2x05_`) are counted by their pads when matched to a symbol's pins.

## [3.399.0] - 2026-12-12

Add part… gets the two parts of the FRS left out of 3.398.0: KiCad's own symbols and footprints from GitLab, and the AI searching the web.

### Added
- KiCad's official libraries in Add part…: a part number is also looked up in KiCad's symbol library (22,412 symbols, `kicad-index.json` made by `scripts/kicad-index.mjs` from kicad-symbols and kicad-footprints at pinned commits). A match is a *KiCad library* candidate (*symbol + footprints*). Picking it downloads the symbol (and the symbol it extends) and the footprints the symbol names or its filters allow with as many pads as it has pins (one of each family, through-hole first) from gitlab.com's file API (`kicad-online.js`, `KicadOnline`). The SPICE library's model of the same name, else the AI's, is put on the symbol's pins by name (`AddPartCore.kicadMap`; an op-amp's unnamed output found on its unit); *Pins and pads* is a *Symbol pin ↔ SPICE node ↔ pad* table with the node of each pin to change. *Save to My library* keeps KiCad's units (placed together), the model and every footprint ticked as packages; without a model the part is saved unsimulated. gitlab.com's rate limit (429) is said in words.
- The AI searches the web when Add part… asks it (*AI + online*): Claude's web search tool (`web_search_20260318`, the basic one for older Claude models; a paused search is resumed), ChatGPT's `web_search`, Gemini's Google Search grounding (`AiClient.chat` `web`, `onSources`, `AiClient.sources`). The prompt asks for the maker's datasheet and model first; *Pages it read* lists the pages; a model copied from a page is marked *AI from web · verify* with its address. An OpenAI-compatible service is asked without a search, and the dialog says so.
- Docs: help.html and help-ru.html (*KiCad's own symbols and footprints, and the AI's web search*), README, Russian interface strings.
- Tests: `tests/kicad-online.test.mjs` (index, candidates, a symbol with its parent, footprint choice, 429, pin mapping), `tests/ai.test.mjs` (each provider's web search request, sources, Claude's paused search), e2e `08d-add-part` (KiCad candidate: download, pins by name, a pin taken off blocks Save, save with two footprints, board options); fixtures in `tests/fixtures/kicad` and `tests/fixtures/ktest.lib`.

## [3.398.0] - 2026-12-12

Add part… reworked to Andrey's FRS (AI-assisted online component importer): three stages, parts with several packages, a model checked before it is saved, and the AI of the user's own key.

### Added
- Add part… in three stages (steps shown at the top): **Search** (part number, alias or tube name; kind of part *Any kind* / Vacuum tube / BJT / JFET-MOSFET / Diode-Zener / Op-amp-IC / Passive; *AI + online* or *Online libraries only*; an *AI ready: Claude* / *Set up AI ⚙* pill), **Pick** (candidates with provenance badges *Built in · checked*, *Maker's model*, *Community library*, *AI fitted · verify*, *Edited by you*, and a datasheet link; default package plus *Also bundle* packages, each with its own pin order), **Check and save** (symbol with pins and the default package's footprint; the SPICE model highlighted, *Edit* and *Check operating point*; *Pins and pads*: model pin ↔ symbol pin ↔ pad in every package, red/amber where unmapped).
- The app's own tubes are found by any of their names: Soviet names in either alphabet and without their grade (6Н23П, 6N23P, ECC88 → 6N23P-EV), book analogs too (`AddPartCore.tubesFor`).
- *Save to My library*: one library part with all chosen packages (`part.pkgs`: footprint + the pad each pin is on; the drawing numbered by the default package). A placed part has *Package* in its inspector (all units of a package follow); the board offers the bundled packages and takes each one's pads (`BoardCore.padMap`). `PartLib.pkgOf`, `pkgList`; `differs`/`refreshed` keep the sheet's own package choice. *Place without saving* keeps the old SPICE-part placing.
- The model must read and find a DC operating point in a small test circuit for its kind before it can be saved (`AddPartCore.sanity`); edited text is read again and its pins found again.
- With the user's AI key (*AI + online*): asked when the libraries have nothing or a box's pins are unknown (and *Ask … to check* for any part): description, ratings, datasheet address, aliases and equivalents (looked up in the libraries and tubes in turn), every package's pinout (sets the default and bundled packages and pin orders, a box's pads; each package says ✓ AI or ⚠ AI differs), and a model written from the datasheet when none is published, marked *AI fitted*. A tube none of the libraries have becomes a custom tube from the AI's Koren numbers, checked for a sensible anode current (*Add to the tube library*). 401/429/2-minute timeout said with *Try again*.
- SPICE text from the AI, an edit or a download is made safe: `.include`, file `.lib`, `.control … .endc`, shell lines taken out (`AddPartCore.sanitize`); PSpice `^` written as `**` in AI models.
- New `addpart-core.js` (no DOM): tubes by name, kinds, provenance, sanitize, pads of a package, sanity check, AI prompt and answer reading, library part with packages.
- Parts library lists a part's packages; the panel's My library text and + Add part… hint describe the new flow.
- Docs: help.html and help-ru.html (*The three stages*), README, hints (`part.pkg`), Russian interface strings.
- Tests: `tests/addpart.test.mjs` (tubes by name, kinds, provenance, sanitize, AI answer reading, sanity check, a part with two packages through PartLib and the board), e2e `08d-add-part` (Cyrillic tube, kind filter, bundled SOT-23, edited model, non-converging model refused, save + inspector package switch + board pads, AI-written model and pinout check, AI tube, 429).

## [3.397.0] - 2026-12-08

RF circuit design, phase R5 part 2: the routed board back in the simulation.

### Added
- RF tab *Board lines*: every net of an RF class (a class with Z₀) routed between two pads is simulated as a lossless transmission line of its routed length, with the Z₀ and effective permittivity of its width, layer and stack-up (length-weighted where the width changes); the far pad's parts move to the line's far end. Used by S-parameters, AC, transient and the large-signal tests; the tab names the lines it used and the RF nets it skipped, with the reason (`BoardHs.rfLines`).
- Track menu *Mitre its corners (RF)*: bends of 20° or more cut back by 0.57 × width × tan(θ/2), never more than half a leg (`BoardHs.mitre`).
- Tests: `tests/rfboard.test.mjs` (rfLines on a 4-layer board, mitre geometry), e2e `10zo-rf-board` (a routed quarter-wave 50 Ω track turns a 100 Ω load into 25 Ω only with Board lines on).

## [3.396.0] - 2026-12-08

RF circuit design, phase R5 part 1: RF lines on the board.

### Added
- Impedance calculator: **coplanar waveguide** with ground under it (CPWG) or without (CPW), with the gap to ground; Find width for either. Conformal mapping (Ghione and Naldi) with the strip's thickness (Gupta et al.), as KiCad's calculator (`BoardHs.cpw`, `line`, `lineWidth`, `lineGap`).
- **RF net classes**: a class of your own takes Z₀ (Ω), an RF line (microstrip, CPWG, CPW) and a via-fence frequency; the width is set for the Z₀ on the top layer, the class's clearance is the coplanar gap to the pour.
- Check **Impedance of RF classes (±10 %)**: tracks of an RF class off their Z₀, with the width they need.
- **Via fence along it** in a track's menu: ground vias on both sides just past the gap, every λ/20 at the class's fence frequency (2.5 mm at most), the same count each side; places that would break a clearance are skipped.
- `scripts/cpw-field-solve.mjs`: a 2D finite-difference field solve of CPW/CPWG used for the reference figures.
- Tests: `tests/rfboard.test.mjs` (Wen's exact CPW limit, field-solve agreement within 2 %, widths and gaps solved, RF class rules and check, fence count, pitch and clearance); e2e 07 sets an RF class's Z₀.

## [3.395.0] - 2026-12-08

RF circuit design, phase R4: large-signal RF tests.

### Added
- **Test** menu in the RF tab: beside the S-parameters, four large-signal tests run on the transient (`rf-large.js`, worker kind `rflarge`). The RF ports get the test's frequencies and available powers; the output port's load is read by a Fourier sum over whole periods after the bias and coupling parts settle.
- **Power sweep (P1dB)**: Pout, gain and harmonics against Pin, the small-signal line, P1dB in and out; chart and table.
- **Two-tone (IM3, IP3)**: tones f1 and f1 + Δf at two levels; IM3, IM5 in dBc, OIP3 and IIP3 from the measured slopes, with a note when the IM3 slope is far from 3.
- **Mixer**: RF, LO and IF ports; IF at |fRF − fLO| with frequencies rounded to a common window; conversion gain, LO and RF leakage, the sum product.
- **Oscillator**: from power-on at an RF port or a named net; start-up time, frequency from averaged zero crossings, amplitude, harmonics, pulling with the largest supply (Hz/V, ppm/V); Leeson's phase noise from the loaded Q, NF and 1/f corner.
- Spectrum analyzer units **dBm into 50 Ω or 75 Ω**.
- Tests: `tests/rflarge.test.mjs` (tanh block P1dB within 0.1 dB of the closed form, cubic IIP3 = √(4a1/3|a3|), ideal multiplier conversion gain, BJT Colpitts within 0.5 % of 1/(2π√(L·Cs)), Leeson's slopes and floor); e2e `10zn-rf-large` on a diode limiter.

### Fixed
- The spectrum analyzer's chart in dBV read 6 dB high (it added the peak-to-rms factor instead of subtracting it); the tables were right.

## [3.394.0] - 2026-12-08

RF circuit design, phase R3c part 2c: the Si4735 receiver (last of the RF ICs).

### Added
- **Si4735-D60** AM/FM/shortwave receiver module as a bus chip (Integrated circuits › RF ICs): I²C at 0x11 (SEN low or open) or 0x63, held in reset while RST is low, commands per AN332 with CTS/ERR/STCINT in the status byte: POWER_UP (FM or AM/SW/LW), GET_REV, POWER_DOWN, SET_/GET_PROPERTY (RX_VOLUME, RX_HARD_MUTE, seek band, spacing, RSSI and SNR thresholds), GET_INT_STATUS, FM_/AM_TUNE_FREQ, FM_/AM_SEEK_START (up, wrap), FM_/AM_TUNE_STATUS (BLTF, VALID, frequency, RSSI, SNR), FM_/AM_RSQ_STATUS (pilot, stereo blend). Audio at full volume 80 mV rms on FM and 60 mV rms on AM, as the sheet; unknown commands (SSB patch, RDS, digital audio) answer ERR.
- The stations list now takes AM and shortwave stations too (below 30 MHz, e.g. 0.999/400 for 999 kHz), heard within 5 kHz of the tuned frequency.
- PU2CLR's **SI4735.h** library (`setup`, `getDeviceI2CAddress`, `setFM`, `setAM`, `setFrequency`, `getFrequency`, `frequencyUp/Down`, `setVolume`, `volumeUp/Down`, `setAudioMute`, `seekStationUp/Down`, `seekNextStation`, `getStatus`, `getCurrentReceivedSignalQuality`, `getCurrentRSSI`, `getCurrentSNR`, `getCurrentPilot`, seek limits and thresholds), as its source sends the commands. Sketch skeleton (reset pin, FM or AM by the first station).
- Hints and labels in English and Russian; test in `tests/fmradio.test.mjs` (FM tune and level, RSSI, seek, AM), skeleton test.

## [3.393.0] - 2026-12-08

RF circuit design, phase R3c part 2b: radio receiver ICs.

### Added
- **TA7642** one-chip AM receiver (part `ta7642`, Integrated circuits › RF ICs; also sold as MK484 and UTC7642): TO-92, pin 1 GND, 2 the tuned coil, 3 output and supply (1.2–1.6 V through about 1 kΩ). Modelled from the Toshiba sheet: 3 MΩ input, an RF amplifier that passes nothing below about 20 kHz, an envelope detector, a 30 dB AGC, 0.2 mA; 3 mV of audio at 600 µV of 30 % AM and 15 mV at 10 mV, as the sheet's typical figures. TO-92 footprint (G-I-O) and BOM line.
- FM radio modules as bus chips: the **TEA5767** (I²C at 0x60; five bytes written from the first and five read back: mute, search mode with direction and stop level, the 14-bit PLL word with high/low side injection, mono, left/right mute, standby, band, 32.768 kHz/6.5/13 MHz reference; ready flag, band-limit flag, stereo, IF count, level) and the **RDA5807M** (I²C at 0x10 sequential and 0x11 random access; registers 02h, 03h, 05h, 0Ah, 0Bh: enable, soft reset, mute, high-Z, mono, bass, seek with wrap or stop and threshold, channel/band/spacing tune, volume; STC, SF, stereo, READCHAN, RSSI, FM_TRUE).
- The stations on the air are each module's own list (**Stations**: MHz/tone Hz/level 0–15): tuned within 50 kHz of one, its tone comes out on LOUT and ROUT at the sheets' level (TEA5767 75 mV rms on 0.85 V; RDA5807M 360 mV rms at volume 15 on 1.05 V, 2 dB a step); a search or seek stops at the next station strong enough.
- Arduino libraries: Simon Monk's **TEA5767Radio.h** (`setFrequency`) and PU2CLR's **RDA5807.h** (`setup`, `setFrequency`, `getRealFrequency`, `seek`, `setVolume`, `setMute`, `setMono`, `setBass`, `getRssi`, `isStereo`, `setBand`, `setSpace`, `setSeekThreshold` and the rest, as its source does them over 0x11). Sketch skeletons tune the first station of the list.
- Hints, labels and choices in English and Russian; tests in `tests/rfradio.test.mjs` (TA7642 against its sheet) and `tests/fmradio.test.mjs` (both modules from Arduino Uno sketches).

## [3.392.0] - 2026-12-08

RF circuit design, phase R3c part 2a: RF synthesisers.

### Added
- Bus chips under Integrated circuits › RF ICs (part `chip`): the **Si5351A** clock generator module (I²C at 0x60, registers per AN619: output enable, CLK0–2 control, both PLLs, the multisynths with R dividers and divide-by-4, phase offsets, PLL loss-of-lock flags; 25 or 27 MHz crystal), the **AD9850** DDS module (reset, parallel-to-serial switch by the module's straps, 40-bit serial words and the 8-bit power-down word; ZOUT1/ZOUT2 sine after the 70 MHz low-pass with the DAC's sinc, QOUT1/QOUT2 squares; 125 or 100 MHz clock), the **ADF4351** PLL synthesiser module (six 32-bit registers over SPI with LE; INT/FRAC/MOD, R counter, doubler, RDIV2, RF divider, fundamental or divided feedback, output power; lock 200 µs after R0; LD and MUXOUT digital lock detect; range checks).
- Their outputs run in the Transient run at the frequency the registers set: squares solved at each edge, sines as 16–32 steps a period (`runOuts` in sim-chips.js, the chip's wake times).
- Arduino libraries: Etherkit's **si5351.h** (`Si5351`: init, reset, set_freq, set_freq_manual, set_pll, output_enable, drive_strength, set_phase, set_correction and the rest) and F4GOJ's **AD9850.h** (`DDS.begin`, `setfreq`, `down`, `up`, `calibrate`).
- Sketch skeletons for the three chips; inspector readouts (each output's frequency, VCO and divider, tuning word, lock).
- tests/rfsynth.test.mjs: each chip programmed from an Arduino Uno sketch, its output's period and level measured; skeleton test.

## [3.391.0] - 2026-12-08

### Added
- More digital audio parts (part `daudio`): the TI **PCM1794A** DAC (SSOP-28; balanced current outputs, each sourcing 6.2 mA at silence and ∓3.9 mA at full scale into I/V op-amps; MONO, CHSL, FMT1, FMT0 pick I²S, left- or right-justified, mono and the slow filter; MUTE and RST hold bipolar zero; needs SCK and 10 kΩ on IREF; ZERO flag), the Wolfson **WM8805** S/PDIF transceiver in hardware mode (SSOP-28; RX0, straps for master/slave and the four AIF formats, UNLOCK on CSB, 12 MHz crystal; software mode waits for a controller), the TI **PCM2704** USB DAC (SSOP-28; bus-powered 3.35 V rails from VBUS or self-powered, 0.55 × VCCL p-p around VCCP / 2 into headphones, the computer's stream a tone, silent and suspended when unplugged, TEST pins checked, HID0 mute) and the Everlight **PLR135** / **PLT133** optical S/PDIF receiver and transmitter (TOSLINK-type; "On the fibre" setting: a receiver chip after a dark PLR135 does not lock).
- **PGA2320** (TI) stereo volume control as a bus chip: the PGA2311's 16-bit SPI writes on ±15 V supplies, 12 kΩ inputs, swing to within 0.86 V of VA±, SOIC-16 wide; the sketch skeleton writes it as the PGA2311.
- Footprints SSOP-28 (TI DB0028A land), SOIC-16W and the optical socket OPT-T10 (Everlight T10 housing, two mounting pins), with 3D bodies.
- Hints, labels and choices in English and Russian; tests in `tests/daudio10c.test.mjs` and `tests/chips.test.mjs`.

### Fixed
- The digital audio links no longer fail on a part that neither sends nor takes I²S.

## [3.390.0] - 2026-12-08

### Added
- Buck regulator chips (new part `buckic`, Integrated circuits › Buck regulators): TI LM2576 (52 kHz) and LM2596 (150 kHz), 3 A, fixed 3.3 / 5 / 12 V and ADJ (TO-220-5 staggered or TO-263-5, new footprint with its 3D body), and the MPS MP1584 (current mode, 0.8 V, EN, your COMP network, SOIC-8 with the exposed pad). Averaged in current mode: the switch feeds the external inductor and catch diode what the control asks for, up to the current limit and as far as the switch's saturation allows; VIN draws it times the duty plus the switching losses, so the efficiency lands near the datasheets' figures (LM2576 77 %, LM2596 80 % at 12 V → 5 V 3 A). ON/OFF and EN, UVLO, soft start (MP1584 1.5 ms), standby current. No switching ripple.

## [3.389.0] - 2026-12-08

### Added
- More regulators (part `reg`): AMS1117-3.3, -5.0 and -ADJ (SOT-223, 1.1 V dropout at 0.8 A, 1.1 A limit), TI LP5907-3.3 (250 mA low-noise LDO on its SOT-23-5, EN on IN's pads, 14 µA), TI TPS7A4700 5 V, 12 V and 15 V (36 V, 1 A low-noise LDO, ANY-OUT pins named for each output, VQFN wired as on a module), TI LM2990-5, -12 and -15 negative low-dropout regulators (TO-220 GND-IN-OUT, 0.6 V at 1 A) and the ADI LT3042 (200 mA SET-pin LDO, Vout = 100 µA × Rset).
- AC-DC power modules (new part `acdc`, Sources › Chargers, protection and DC-DC modules): Hi-Link HLK-PM01 (5 V 600 mA) and Mean Well IRM-05-5, IRM-05-12, IRM-10-5 and IRM-10-12. Mains in on L and N, an isolated output; the input resistor, bridge and bulk capacitor are simulated, so the module draws its real peaky current, rides through dips and drops out when the bulk runs down. Load regulation and full-load efficiency as in the datasheets; footprints ACDC-HLK and ACDC-IRM (Mean Well case 222A) with 3D bodies.
- Isolated DC-DC module B0505S (part `dcdc`): Mornsun 1 W, 5 V to 5 V unregulated (about 5.6 V at 10 % load, 5 V at 200 mA, follows its input), 80 % at full load, 1 GΩ between the sides; SIP-4 footprint and body; the inspector warns under 10 % load.

### Fixed
- Adjustable low-dropout regulators (LT3045, now LT3042) kept their SET/ADJ current down near dropout: the turn-on gate now sits within half the part's dropout, so the output holds until the pass device runs out (also in the SPICE export).

## [3.388.0] - 2026-12-08

RF circuit design, phase R3c part 1: analog RF ICs.

### Added
- New palette group Integrated circuits › RF ICs.
- **SA612A** (SO-8) and **NE602A** (DIP-8) double-balanced mixer and oscillator (part `sa612`): inputs 1.5 kΩ ∥ 3 pF biased inside, outputs 1.5 kΩ to the internal supply, 17 dB conversion gain with a 200–300 mV p-p LO on pin 6, input IP3 −13 dBm, the LO and RF balanced out of the outputs, 2.4 mA; the oscillator transistor (pins 6 and 7) is a real transistor for Colpitts or crystal oscillators.
- **ADE-1** diode-ring mixer (part `dbmixer`, CD636 footprint): two centre-tapped baluns and a Schottky ring, 0.5–500 MHz, about 5 dB conversion loss at +7 dBm LO, LO-to-IF isolation over 30 dB.
- MMIC gain blocks (part `mmic`): **ERA-3** (3 GHz) and **MAR-6** (2 GHz) in Micro-X, **PGA-103** (4 GHz, 0.5 dB NF) in SOT-89; 50 Ω in and out, gain against frequency, noise figure and P1dB from Mini-Circuits' data; the ERA/MAR settle at their device voltage through the bias resistor, the PGA-103 draws 97 mA from 5 V.
- **AD8307** logarithmic detector (part `logdet`): 25 mV/dB, intercept −84 dBm, within 1 dB from −74 to +10 dBm (50 Ω), 1.1 kΩ ∥ 1.4 pF input, 12.5 kΩ output, ENB.
- Footprints MICRO-X and CD636 with 3D bodies; resistors can carry a noise factor (the MMIC's input sets its noise figure).
- tests/rfic.test.mjs: MMIC gain, match, NF, bias and P1dB; SA612A bias, gain, LO balance and supply current; ADE-1 loss and isolation; AD8307 law.

## [3.387.0] - 2026-12-08

### Added
- More digital audio ICs (part `daudio`): the ESS ES9038Q2M DAC (QFN-30; register defaults: 32-bit I²S slave, plays with a clock on XI and RESETB high; each output pin AVCC/2 ± 0.453 × AVCC at full scale behind 774 Ω, at ground in reset; 1.2 V DVDD regulator), the AKM AK4493 DAC (LQFP-48, pin control: DIF2-0 format, SMUTE, PDN, INV, LDOE core regulator; 2.8 V peak across each output pair at full scale × (VREFH − VREFL)/5 V around VCML; register control stays silent) and the Analog Devices ADAU1701 SigmaDSP (LQFP-48: current-input ADCs scaled by ADC_RES, four 0.9 Vrms DACs around 1.5 V, inverted, serial in and out on the MP pins, VDRIVE regulator for a PNP; the Program field picks an ADC pass-through, the boot ROM's flow or none, Serial out port master or slave). The I²S judge also says when a chip has no system clock (XI, MCLK, MCLKI), is in register control or has no program. Checks for each chip's needs. Footprints QFN-30-EP and LQFP-48 with 3D bodies. Driver-IC symbols can leave room above the side pins (`pad`) for crowded top rows.

## [3.386.0] - 2026-12-08

### Added
- Digital audio ICs (Integrated circuits › Digital audio, part `daudio`): the TI PCM5102A I²S DAC (2.1 Vrms ground-centred line out, charge pump, PLL from BCK, XSMT soft mute, FMT), the Philips TDA1543 16-bit current-output DAC (sink 0–2.3 mA plus twice VREF's current as bias, compliance 1.8 V … VDD − 1.2 V), the TI PCM1808 I²S ADC (0.6 × VCC p-p full scale, 60 kΩ inputs to VREF, 0.91 Hz high-pass, master or slave by MD1/MD0, FMT) and the Cirrus CS8416 S/PDIF receiver in hardware mode (input select, 47 kΩ straps for master and format, RERR, AUDIO, 96KHZ, a test tone as the incoming stream). The I²S link is carried as the waveform: a DAC plays what the chip on its data line sends when they share BCK and LRCK, one chip on them is the master and the formats match; otherwise it is silent and the inspector and Checks say why. Works in the Transient run and the AC analysis. Footprints TSSOP-14/16/20/24/28 (TI PW land) and SSOP-32.
- MUSES72320 (Nisshinbo) stereo volume control as a bus chip: two resistor ladders a channel around an external op-amp, 0 to −111.5 dB in 0.5 dB steps and mute, 0 to +31.5 dB gain, 16-bit frames on LATCH/CLOCK/DATA, link and chip address (ADR2–ADR0), muted at power-up; SSOP-32 footprint.
- Bus chips may name their top and bottom pins (the drawing uses the chip's own labels) and add room under the side pins.

## [3.385.0] - 2026-12-08

RF circuit design, phase R3b: RF semiconductors.

### Added
- Semiconductors › RF semiconductors: RF NPN transistors **BFR92A**, **BFR93A**, **2SC3357** (SOT-23 / SOT-89), **BF199** (TO-92), **2N3866** and **2N5109** (TO-39), each with its forward transit time TF fitted so |h21| falls to 1 at the datasheet's fT (4.95, 5.93, 6.57 GHz, 540 MHz, 500 MHz, 1.19 GHz); the **2N4416** VHF–UHF JFET.
- New part `dgmos`, dual-gate MOSFET: **BF998** (SOT-143), **BF961** and **КП327** (four leads in a cross), modelled as two depletion channels in series with their capacitances; gate 2 sets the gain (over 30 dB of AGC from +4 to −2 V). Drawn as a MOSFET with two gate plates along its channel.
- Diodes: varactors **BB910**, **BB112**, **KV1236** (new Varactors group; the junction capacitance follows the depletion law at its reverse voltage, behind its Rs, drawn with a capacitor's second plate), the PIN diode **BAR64-03W** (new PIN diodes group; RF resistance k·(I/1 mA)^−b from its DC current, thermal noise), RF Schottky diodes **BAT15-03W** and **HSMS-2850** (zero-bias detector).
- Footprints SOT-89 (tab on the middle pin), SOD-323, SOT-143 and a four-lead cross for leaded dual-gate MOSFETs, with 3D bodies.
- Hints, labels and choices in English and Russian; tests in `tests/rf.test.mjs` (fT of every RF BJT, dual-gate AGC, varactor capacitance at the maker's two bias points, PIN resistance at 1 and 10 mA) and the library-wide tests.

### Changed
- Copy to My library writes TF for a BJT and VJ/M for a varactor; a PIN diode is not copied (its RF resistance law has no SPICE form).

## [3.384.1] - 2026-12-08

### Fixed
- The browser test of Pause on a board running its built program (e2e 10zd) failed about one run in forty, and stopped the 3.382.0 release. Pause takes hold where the chip's current slice ends: during a delay() a slice is at most 5 ms, but a digitalWrite() ends one too (a pin changed), so now and then the pause rightly lands on the line before the delay. The test now checks that every pause lands on a line of loop() and pauses again until one lands in the delay; the app's behaviour is unchanged.

## [3.384.0] - 2026-12-07

Protection ICs, batch 9b of the third parts list.

### Added
- Integrated circuits › Protection ICs, new part `protic`: TI **TPS2595** eFuses (SLVSE57C) in five versions: TPS259521, TPS259531 and TPS259541 clamp the output at 3.6, 5.45 and 13.55 V and retry 93 ms after a thermal shutdown, TPS259540 clamps at 13.55 V and latches off, TPS259571 has no clamp. Modelled: the 34 mΩ switch (rising with temperature) and its body diode, the soft start set by the dVdt capacitor (21.9 V/ms open, 11.6 V/ms with 3300 pF at 5 V), the current limit 2000 / RILM + 0.04 A, the ILM current monitor (276 µA/A), EN/UVLO (1.2 / 1.1 V) and the supply's undervoltage (2.54 / 2.43 V), the die's temperature from its losses (65.6 K/W, fitted to the sheet's shutdown times) with the 157 °C shutdown, FLT, the auto-retry timer or the latch. New footprint WSON-8-EP (TI DSG land pattern).
- **uPC1237** stereo speaker protector (UTC after NEC's µPC1237), SIP-8: the 3.4 V shunt on pin 8, the power-on delay on pin 7, the DC-offset detector (+0.62 / −0.17 V), the overload input (0.67 V), the AC-off input (0.74 V), latch (0.022 µF on pin 3) or automatic reset (pin 3 to GND), the relay driver (80 mA).
- Inspector readouts (state, losses and die temperature, relay and delay), Checks (an eFuse over 18 V or hot enough to shut down at the operating point, a uPC1237 fed straight from a rail or over 80 mA at pin 6), BOM lines, ERC roles (EN must be driven), board thermal data, hints in English and Russian. `tests/protics.test.mjs`.

### Changed
- Board thermal: a soldered exposed pad (a pad named EP: WSON, HTSSOP and HSOP PowerPAD parts) passes heat into the board at 0.05 W/K per mm² (a die paddle on a thin solder layer) instead of the 0.004 W/K per mm² of a lead's pad.

### Notes
- The operating point is the moment of power-on: the eFuse's die is still at 25 °C there and the thermal latch is clear; the readout and Checks work out the steady temperature, and a Transient run shows the shutdown and the retries.

## [3.383.0] - 2026-12-07

Resettable fuses, gas discharge tubes and ESD protection, batch 9a of the third parts list.

### Added
- Bourns MF-R resettable fuses (Passive › Protection), MF-R010 to MF-R500: a thermal model on its own temperature node fitted to Bourns' table (hold and trip current, tripped dissipation, half the maximum time to trip at the test current), resetting when it cools.
- Bourns 2027 gas discharge tubes, 90 to 600 V: sparkover at the DC value either way, a 10 V arc until the current falls low.
- ESD protection: ST USBLC6-2SC6 (SOT-23-6, two USB lines and VBUS, ST's PSpice values) and Nexperia PESD5V0S1BA (SOD-323, bidirectional 5 V).
- Footprints PPTC-P…-W…-T… (radial), GDT-8x6 (axial), SOT-23-6; inspector readouts; Checks for a fuse over its voltage, tripped or above its hold, a GDT near the mains peak, a line above an ESD part's stand-off; BOM, ERC, EN/RU hints.

## [3.382.0] - 2026-12-07

SCRs, triacs, DIAC, optotriacs and solid-state relays, batch 8 of the third parts list.

### Added
- Thyristors (Semiconductors › Thyristors & triacs): SCRs BT151-500R and MCR100-6; triacs BT136-600, BT137-600, BTA16-600B and Z0103MA; the DB3 DIAC. Two-transistor models fitted to each datasheet's gate trigger current (per quadrant for triacs), holding current and on-state voltage; a lamp dimmer's firing angle follows its pot, SCRs turn off at the mains zero.
- Optotriacs MOC3021M (random phase), MOC3041M and MOC3063M (zero-crossing inhibit at about 12 V) in DIP-6.
- Solid-state relays (Switches & relays › Solid-state relays): Omron G3MB-202P (PCB, own SIP-4 footprint) and SSR-25DA (panel, on wires), zero-crossing, with the snubber's leakage current.
- Inspector readouts (state, current, gate current) and Checks: mains peak or DC over VDRM, optotriac LED over 60 mA, SSR input over its maximum or reversed, gate over 2 A. BOM, ERC, thermal map, EN/RU hints.

## [3.381.0] - 2026-12-07

TM1637 display modules and WS2812B pixels, batch 7 of the third parts list.

### Added
- TM1637 4-digit 7-segment LED modules (Displays), with a colon or with decimal points: the chip's two-wire protocol (start, stop, LSB first, its ACK on DIO), auto and fixed addressing, display on/off and the eight pulse widths, the supply current by the lit digits; Checks say when the display is left off or a byte is cut short.
- WS2812B addressable RGB pixels (Displays): single, stick of 8, rings of 12, 16 and 24, an 8×8 matrix and a strip of 30. Each high pulse on DIN read as a 0 or a 1 by its width, 24 bits a pixel in G R B order, latched after 280 µs low; the symbol shows each pixel's colour and the supply current follows the colours; Checks for pulse widths, too many pixels, a cut frame and a run that ends before the latch.
- Adafruit NeoPixel library: begin, show (300 µs apart), setPixelColor, fill, clear, Color, ColorHSV, gamma32/gamma8, setBrightness (scaling as the library does), getPixelColor, numPixels, NEO_ colour orders and 400 kHz; Make sketch writes it for wired pixels.
- TM1637Display library (Avishay Orpaz): setBrightness, setSegments, clear, showNumberDec, showNumberDecEx (the colon), showNumberHexEx, encodeDigit, SEG_A…SEG_DP; Make sketch writes it for a wired module.

## [3.380.0] - 2026-12-07

Pressure, gas, soil and rain sensors, batch 6b of the third parts list.

### Added
- BME280 and BMP280 modules (0x76/0x77): chip id, trimming values, raw readings that the data sheet's compensation turns back into the part's temperature, pressure and humidity; normal and forced modes with their measurement times; with the Adafruit BME280 and BMP280 libraries (readTemperature, readPressure, readHumidity, readAltitude, setSampling, takeForcedMeasurement).
- Gas, soil and rain sensor modules (new part, Sensors & actuators): MQ-2, MQ-3, MQ-7 and MQ-135 with each gas's Rs/R0 curve over the module's load resistor and the LM393's DO; the YL-69 soil fork, the capacitive soil sensor v1.2 and the FC-37 rain board. Make sketch reads them.
- Air pressure field on the pressure sensors.

## [3.379.0] - 2026-12-07

Environment sensors, batch 6a of the third parts list.

### Added
- Temperature and humidity sensors DHT11 and DHT22 (AM2302) on their 3-pin modules: the start pulse, the 80 µs answer and 40 timed bits on the one data line, silent in the first second, with the Adafruit DHT sensor library (read, readTemperature, readHumidity, computeHeatIndex).
- BH1750 light sensor (GY-302, 0x23/0x5C): continuous and one-time modes at high, high-2 and low resolution, MTreg, with the BH1750 library (Christopher Laws).
- AHT20 (0x38) and SHT31 (GY-SHT31-D, 0x44/0x45) temperature and humidity sensors with CRCs, measurement times and the SHT31's heater, with the Adafruit AHTX0 and Adafruit SHT31 libraries.
- Temperature, Relative humidity and Light fields on these parts; Make sketch reads each of them.
- A library's out-parameters can be given as &x (sht31.readBoth(&t, &h)).
## [3.378.0] - 2026-12-07

### Added
- Seeed Studio XIAO ESP32-C3 and XIAO RP2040 boards: D0–D10 as printed on the board, their analogue inputs, the RP2040's red LED as LED_BUILTIN (lit by LOW), USB serial, a 2 × 7 socket footprint (15.24 mm rows) with a 3D body.

### Fixed
- A board's chip name no longer runs into the top-left corner of its symbol.

## [3.377.0] - 2026-12-07

### Added
- I/O expanders: MCP23017 (16 pins in two ports, pull-ups, interrupt on change on INTA/INTB, DIP-28) and PCF8574 / PCF8574A (8 quasi-bidirectional pins, INT, DIP-16), in Sensors & actuators, with the Adafruit_MCP23X17 and PCF8574 (Rob Tillaart) libraries.
- DIP-24 and DIP-28 footprints for bus chips.
- Real-time clocks: DS3231 (ZS-042 module: alarms on SQW, square waves, 32K, temperature, OSF after a lost battery) and DS1307 (Tiny RTC: halted until set after a lost battery, 56 bytes of RAM, square wave on SQ), with the time they start from set in the inspector.
- RTClib in sketches: RTC_DS3231, RTC_DS1307, RTC_Millis, DateTime and TimeSpan, with DateTime ± TimeSpan, DateTime − DateTime and comparisons.
- Make sketch sets a new clock's time from the build time and prints now().
- CD74HC4067 16-channel analogue multiplexer breakout and MCP3008 8-channel 10-bit SPI ADC (single and differential), with the Adafruit_MCP3008 library and Make sketch support.

### Changed
- A chip symbol with two supply pins on top (MCP3008, PCA9685) puts its name above its top left corner, as tall modules do.

## [3.376.0] - 2026-12-07

TF-Luna lidar, batch 5c of the third parts list.

### Added
- **TF-Luna lidar** (bus chip): 9-byte frames at 115200 baud, 100 a second; distance, strength and temperature; the strength threshold (white / grey / black target); commands for the frame rate, trigger, cm/mm, baud rate, output on/off, save and reset; the object moved by the wheel in Run live.
- **TFMPlus** library (Bud Ryerson), and reference arguments for library methods. `tests/tfluna.test.mjs`.

## [3.375.0] - 2026-12-07

DFPlayer Mini, batch 5c of the third parts list.

### Added
- **DFPlayer Mini MP3 player** (bus chip): serial command frames with checksum and ACK, card online after the card is read (1.5 s), play/next/previous/pause/resume/stop/loop/volume/EQ/sleep/reset and the queries, track finished messages, BUSY, IO1/IO2 buttons, ADKEY1/2; tracks as tones driving the bridge speaker outputs and the DAC outputs by volume. Footprint DFPLAYER-16.
- **DFRobotDFPlayerMini** library, with the original's waits (including its ACK time-outs). `tests/dfplayer.test.mjs`.

### Changed
- A serial port handed to a library (`begin(Serial1)`, `begin(mySerial)`) reaches it.
- Tall bus modules (DFPlayer, MPR121, HX711) show their name over the top left corner instead of across the left leads; HC-05, NEO-6M and DFPlayer show their usual names as the value.

## [3.374.0] - 2026-12-07

Serial modules, batch 5b of the third parts list.

### Added
- **HC-05 Bluetooth serial module** (bus chip): data mode at 9600 (or the AT+UART rate), a phone's message at a set time, STATE while linked; AT mode at 38400 with EN high at power-up (AT, NAME, PSWD, UART, VERSION, ROLE, ADDR).
- **NEO-6M GPS module** (bus chip): NMEA RMC/VTG/GGA/GSA/GSV once a second with a set position, altitude and speed; empty fields before the fix.
- **SoftwareSerial** in sketches (was "not in the simulation yet"): up to eight ports on any pins, played and read edge by edge.
- **TinyGPS++** library (`TinyGPS++.h` / `TinyGPSPlus.h`). `tests/serialmods.test.mjs`.

## [3.373.0] - 2026-12-07

Audio modules, batch 5a of the third parts list.

### Added
- **Microphone modules** (part `micmod`): MAX9814 (40/50/60 dB by GAIN, AGC with attack 1.1 ms and release by A/R, output at 1.23 V behind 50 Ω) and MAX4466 (gain 25–125, output at VCC/2, 600 kHz GBW). The sound is a tone, bursts or quiet at a level in dB SPL (−44 dBV/Pa capsule).
- **Audio amplifier module** (part `ampmod`): PAM8403, two filterless class-D channels, 24 dB, 0.47 µF into 18 kΩ, 260 kHz, UVLO; on the CLASSD engine element.
- `tests/audiomod.test.mjs`.

## [3.372.0] - 2026-12-07

Brushless ESC, batch 4d of the third parts list.

### Added
- **Brushless ESC** (part `esc`): 12 A 2–3S, 30 A 2–4S with a 5 V BEC, 40 A opto. Throttle from the servo pulse on SIG (1.06–1.86 ms), arming after 0.3 s at zero throttle, stop and disarm on signal loss; sensorless start and closed loop on the DRV10983 model (`opt.esc`: its own switches, limits, lockout and heating); the inspector shows the state, throttle, speed and phase current. `tests/esc.test.mjs`.

## [3.371.0] - 2026-12-07

Motion boards, batch 4c of the third parts list.

### Added
- **PCA9685** 16-channel PWM / servo board (bus chip): PRE_SCALE from a 25 MHz oscillator, SLEEP at power-up, auto-increment, full on/off bits, ALL_LED, INVRT/OUTDRV, OE; each output drives its pin edge by edge; `Adafruit_PWMServoDriver` library and a code skeleton.
- **Linear actuators** (part `linact`): 12 V 50 mm and 100 mm, Actuonix L16-P with a feedback pot; limit switches with diodes at both ends (MOTOR chip `opt.lim`), the rod drawn where it is.
- **DC pumps** (part `pump`): 5 V submersible centrifugal (load ∝ speed²), R385 diaphragm and peristaltic (steady load); flow in the inspector.
- Big servos DS3235, MG958, HS-805BB. Pin headers up to 40 pins. Protection boards, actuators and pumps report their warnings in Checks.

## [3.370.0] - 2026-12-07

RF design, phase R3a (second part): RF transformers, ceramic filters, RF connectors.

### Added
- **RF transformer** (Passive › RF): T1-1 class 1:1, T4-1 class 1:4 with centre-tapped secondary, FT37-43 bifilar 1:1 and 1:4. An XFMR with k = 1, Lp = 25 Ω/(2π·f_lo) and leakage 100 Ω/(2π·f_hi) split over the windings, so the maker's band edges are its 3 dB points in a 50 Ω system. Footprints RFX-4 / RFX-5 and 3D.
- **Ceramic filter** (Passive › RF): 10.7 MHz 280/180 kHz 330 Ω, 455 kHz ±7.5/±3 kHz 1.5/2 kΩ; a 3-pole Butterworth band-pass (g = 1, 2, 1) designed for z + r between series losses r that give the stated insertion loss. Footprint CERFIL-SIP3 and 3D.
- **RF connector** (Ground & connectors › RF connectors): SMA edge-launch and vertical, BNC and F right angle, U.FL; footprints SMA-EDGE, BNC-RA, F-RA, UFL (SMA-V reused) with 3D bodies; no circuit elements.
- BOM lines, EN+RU hints and labels, help/help-ru, README.
- Tests: T1-1 0 dB mid-band and −3 dB at both corners, T4-1 matched 50 → 200 Ω and balanced as a balun, each ceramic filter's loss at f0, −3 dB band edges and skirts, connectors build nothing (tests/rf.test.mjs).

## [3.369.0] - 2026-12-07

Power monitors and protection, batch 4b of the third parts list.

### Added
- **INA226** module (bus chip): 2.5 µV shunt / 1.25 mV bus steps to 36 V, calibration, current and power registers, conversion timing (readings 0 until the first conversion), Mask/Enable with CVRF and the ALE alert (limits, polarity, latch); Rob Tillaart's `INA226` library (setMaxCurrentShunt normalisation as in 0.6.6, configure, modes, averaging, alerts).
- **INA3221** three-channel module: shunt and bus per channel, channels converted in turn, critical/warning limits on CRI/WAR, power-valid on PV; `Adafruit_INA3221` library.
- **MAX17048** fuel gauge breakout: fed by the cell, VCELL, SOC from the Li-ion open-circuit curve (30 s tracking, quick-start), CRATE, VALERT/low-SOC/1 % alerts on ALRT, reset command without ACK; `Adafruit_MAX1704X` library.
- **Protection boards** (part `bms`): 1S DW01A, 2S 10 A, 3S 20 A and 4S 40 A with balancing; charge and discharge MOSFETs with body diodes that latch off on over-charge, over-discharge, over-current and a short with the real delays and release as the real ones do; inspector shows cells, current and cut-offs.
- Code skeletons for the three chips; Sources sub-group renamed "Chargers, protection and DC-DC modules".
- Box symbols show a trailing − in pin names (B−, P−, OUT−).

## [3.367.0] - 2026-12-07

Robot power, batch 4a of the third parts list.

### Added
- **Li-ion chargers** (part `charger`, Sources): TP4056 module with DW01A protection (and without), R PROG sets 0.13–1 A; MCP73831 (SOT-23-5, PROG sets 1000 V / R, STAT); IP5306 power bank module (2.1 A charger + 5.1 V boost). CC/CV at 4.20 V with trickle charge; protection cut-off below 2.4 V / above 4.3 V; readout with stage, current and heat.
- **DC-DC converter modules** (part `dcdc`): LM2596, MP1584, XL4015 (buck), MT3608 (boost), XL6009 (buck-boost), averaged with dropout, efficiency and quiescent current; readout warnings for current, input range and dropout.
- **LiPo packs** 2S 2200, 3S 2200 and 4S 1500 mAh among the batteries.
- SOT-23-5 footprint.

## [3.366.0] - 2026-12-07

Angle and touch controllers, batch 3b of the third parts list (robotics).

### Added
- **AS5048B** 14-bit magnetic angle sensor (ams adapter board, I²C): ANGLE less the zero position, DIAG (OCF, COMP high/low), AGC, MAGNITUDE, A1/A2 address pins, OTP address bits, 1 kHz PWM output; magnet set in the inspector, turned by the wheel in Run live; a check for 3.3 V supply without VDD3V tied to VDD5V.
- **MPR121** 12-key capacitive touch controller (Adafruit breakout, I²C): electrodes charged by CDC/CDT, filtered data and baselines (CL loading, tracking while not touched), touch/release thresholds, stop-mode write rule, soft reset, IRQ, ADDR 0x5A–0x5D; the finger's electrode and landing time set in the inspector, moved by the wheel in Run live.
- **Sketch libraries**: AMS_AS5048B (ams_as5048b.h) and Adafruit_MPR121. AI ▾ Write code… starts from them.

## [3.365.0] - 2026-12-07

RF design, phase R3a: RF passives.

### Added
- **RF inductor** (Passive › RF): chip/axial inductor or choke (L, Q at fq, self-resonance, DCR; Bourns 78F1R0/78F100/78F101), air-core coil (Wheeler's inductance, Medhurst's self-capacitance) or Amidon toroid (T37/T50 mixes 2 and 6, FT37/FT50 ferrite 43 and 61, L = AL·N²). Series copper loss for the Q at fq, ferrite core loss across, winding capacitance across for the self-resonance. Toroid and trimmer footprints and 3D bodies; chip coils offer 0805/1210.
- **Trimmer capacitor**: 2–6, 5–30, 10–60 pF, set in percent.
- **Coax cable**: RG-58, RG-174, RG-316, RG-6 or ideal; a TLINE with Z0, delay from the velocity factor and loss a·√f + b·f (dB/100 ft, f in MHz). The engine's AC now solves a lossy line exactly (Y11 = coth(γℓ)/Z0, Y12 = −csch(γℓ)/Z0) with Twiss noise; the transient stays lossless.
- **Crystal** Butterworth–Van Dyke motional arm (Rm, Lm, Cm; your own Rm/Cm optional) and presets 7.030 MHz, 10 MHz, 27 MHz third overtone. **Capacitor** ESR and ESL fields.
- AC and RF sweeps take an exact list of frequencies (opts.freqs).
- Tests: RF inductor Q and self-resonance, Wheeler and AL·N², trimmer, crystal series/parallel resonance, capacitor self-resonance, coax loss and NF = loss, λ/4 short → open (tests/rf.test.mjs).

### Fixed
- After **Place** of a matching network the status line's "wire its left end to the port…" note was wiped at once by the live run; it is now held for 6 s (errors and warnings still show). This also ships R2 (3.362.0), whose own release stopped on that check.

## [3.364.0] - 2026-12-07

Force, magnetic and touch sensors, third batch of the third parts list (robotics).

### Added
- **Load cells** (part `loadcell`): straight bars of 1, 5, 10 (TAL220) and 20 kg at 1.0 mV/V, an S-type 50 kg at 2.0 mV/V, as a four-arm bridge; the load set in the inspector.
- **HX711** load cell amplifier module (bus chip): its 4.3 V excitation, DT/SCK protocol with 25 to 27 pulses for A 128 / B 32 / A 64, 10 or 80 readings a second, power-down past 60 µs of SCK high, 400 ms settling (Avia datasheet). The **HX711** sketch library (Bogdan Necula's).
- **Force-sensing resistors** (part `fsr`): Interlink FSR 400, 402, 406 on the datasheet's typical curve.
- **Hall sensors** (part `hall`): A3144 switch, SS49E, DRV5053 OA/PA/RA/VA/CA/EA; the field in mT.
- **Reed switches** (part `reed`, NO and NC), **end stops** (part `endstop`: lever microswitch, mechanical and optical end stop boards) and the **TTP223** touch module (part `touch`, direct or toggle).
- Run live: the mouse wheel changes the load, force, field or magnet distance; holding the mouse button hits an end stop or touches the pad. AI ▾ Write code… starts from the HX711, the Hall sensors, end stops and the touch pad.
- `tests/force.test.mjs`.

## [3.363.0] - 2026-12-07

Distance, line and motion sensors, second batch of the third parts list (robotics).

### Added
- **Ultrasonic rangers** (part `sonar`): HC-SR04, RCWL-1601 (HC-SR04P), JSN-SR04T, US-100. ECHO lasts the sound's way there and back at the set temperature, 38 ms when nothing answers; the JSN-SR04T reads no closer than 25 cm.
- **Sharp IR distance sensors** (part `irdist`): GP2Y0A21YK0F, GP2Y0A02YK0F, GP2Y0A41SK0F, VO from each datasheet's distance curve.
- **Reflective sensors** (part `linesens`): TCRT5000 module (AO + LM393 DO), FC-51 obstacle module, Pololu QTR-8A and QTR-8RC arrays; the surface (white, grey, black tape, nothing), its distance and the line's place are set in the inspector. TCRT5000 current from Vishay's Fig. 9.
- **Motion modules** (part `presence`): HC-SR501 and AM312 PIR, RCWL-0516 microwave (CDS input), LD2410 radar (OUT pin): hold, retrigger and blind times; movement times in the inspector, or hold the mouse button on the part in Run live.
- **VL53L0X and VL53L1X** time-of-flight rangers as I²C bus chips (registers, XSHUT, new address, timing budget, distance modes).
- The mouse wheel moves the object in front of a ranger, Sharp, line sensor or VL53 in Run live.
- **Sketch libraries**: NewPing, Ultrasonic, SharpIR, QTRSensors 4.x, Pololu VL53L0X/VL53L1X, Adafruit_VL53L0X/Adafruit_VL53L1X. AI ▾ Write code… starts from them.
- The sketch language takes compound literals such as `(const uint8_t[]){2, 3, 4}`.
- `tests/range.test.mjs`.

## [3.362.0] - 2026-12-07

RF design, phase R2: Smith chart, matching networks and S-parameter blocks.

### Added
- **Smith chart** (RF tab, Show → Smith chart): each port's Sii over the sweep on the impedance grid, normalised to its Z0, with the marker's point.
- **Matching network designer** (RF tab, under the tables): the L-networks (one series, one shunt L or C; Pozar's two-element match, up to four answers) that match the impedance into a port at the marker to a resistance (the port's Z0 by default). E24 rounding with the return loss the rounded parts still give; Show draws the network's path on the Smith chart; Place puts its parts on the sheet above the circuit, wired as a ladder with its ground, selected.
- **S-parameter block** (Sources › RF): a 1- to 4-port network from a Touchstone 1.1 file (Open .sNp… in the inspector), in the RF analysis and every AC run: S between the data points by magnitude and unwrapped phase, held flat past the ends, as an admittance stamp; DC open. Noise from the file's 2-port noise parameters (NFmin, Γopt, Rn through the chain correlation matrix, Hillbrand–Russer) or, for passive data, Twiss's 2kT(Y + Yᴴ); active data without noise parameters is noiseless. A new block is a flat 3 dB pad. The SPICE export notes it and leaves its ports open.
- Engine: element `SPAR` (sparPrep, sparY, sparNoise); `rf-math.js` lMatch, netZin, e24, smithGrid.
- Tests: a lossy filter's own Touchstone in a block gives its S within 1e-8 and its NF within 0.001 dB; an amplifier block's NF equals Fmin + Rn/Gs·|Ys − Yopt|² for three sources; L-networks match 16 loads exactly; e2e part `10zm-rf-match`.

## [3.361.0] - 2026-12-07

RF design, phase R1: ports, S-parameters, noise figure, Touchstone and the RF tab.

### Added
- **RF port** (Sources › RF port): one end of an S-parameter measurement, numbered 1–8, with its own reference impedance Z0 (50 Ω by default). In the RF tab it is a matched termination driven in turn; in the transient and the scope it is a sine of its available power in dBm behind Z0, or only Z0 (Load only).
- **RF analysis** (Analyze ▾ → RF analysis, the RF tab under the sheet): S-parameters between all the ports, linearised at the operating point, swept log or linear up to 100 GHz. Show: |Sij| in dB or degrees, return loss and VSWR, the impedance into each port, group delay, stability (Rollett K, Edwards–Sinsky µ) with MAG or MSG, and the noise figure from port 1 to port 2 at 290 K. A click on the chart moves the marker; cards and tables give every value there, with the series L or C of each port's reactance.
- On the board the RF port is an SMA jack, vertical through-hole (footprint `SMA-V`: centre pin and four ground legs, 3D body), or wire pads.
- **Export ▾**: Touchstone 1.1 (.s1p … .sNp; MA, DB or RI) and CSV. The SPICE export writes each port as an ngspice port source (`portnum`, `z0`).
- Engine: `sParams` (every port driven in turn, one factorisation per frequency), `noiseFigure`, `acFreqs` with a set number of points and linear spacing. `rf-math.js`: S ↔ Z, Y, ABCD, H (ABCD straight from S, so series networks convert too), VSWR, return loss, K, µ, MAG/MSG, group delay, Touchstone writer and reader.
- `tests/rf.test.mjs` (closed forms: series and π networks, λ/4 transformer, 7-pole Chebyshev, conversions, noise figure of pads and 1/G_A, Touchstone round trips) and `tests/rf-ngspice.mjs` (six networks against ngspice's `sp` and `noise`, BJT and JFET amplifiers among them, within 0.01 dB), e2e part `10zl-rf`.

## [3.360.0] - 2026-12-07

Motion sensors, first batch of the third parts list (robotics).

### Added
- **Motion sensors** (Sensors & actuators, bus chips on their usual modules): MPU-6050 (GY-521), MPU-9250 with its AK8963 compass, ICM-20948 with its AK09916 (SparkFun), LSM6DSO (Pololu), ADXL345 (GY-291), QMC5883L and HMC5883L (GY-271), BNO055 (Adafruit). Registers, addresses, ranges, power-up states and units from the datasheets (InvenSense RM-MPU-6000A, RM-MPU-9250A, TDK DS-000189, ST DS12814, ADI ADXL345 rev G, QST QMC5883L, Honeywell HMC5883L, Bosch BST-BNO055-DS000).
- Inspector fields **Heading**, **Turning**, **Pitch**, **Roll** (and temperature): the accelerometer reads 1 g up, the gyroscope the turning, the compass the Earth's field (25 µT north, 43 µT down); the mouse wheel turns the part 15° in Run live. The symbol shows the board's X, Y, Z axes.
- **Sketch libraries**: Adafruit_MPU6050, Adafruit_ADXL345_U, Adafruit_HMC5883_U, Adafruit_LSM6DSOX, Adafruit_BNO055 (Adafruit Unified Sensor's `sensors_event_t`), QMC5883LCompass.
- `tests/imu.test.mjs`.

### Fixed
- A bus-chip module with VCC left open but fed through its I²C pull-ups no longer stalls the run (its supply draw no longer switches on and off with the supply).

## [3.359.0] - 2026-12-07

DRV8301, the last part of the shift-register and driver-IC list.

### Added
- **DRV8301 three-phase gate driver** (TI SLOS719F) under Integrated circuits › Gate drivers, HTSSOP-56 PowerPAD footprint and 3D. Three half bridges' gate drivers (bootstrap highs with trickle charge, GVDD 11 V from the charge pump), 45 ns propagation plus the DTC dead time, 6- and 3-PWM modes, PVDD1/GVDD lockouts with nFAULT, VDS overcurrent on each MOSFET (cycle-by-cycle limit, latch shut down, report only) with nOCTW, two shunt amplifiers (REF/2 − G·(SN − SP), gain 10–80, DC_CAL), AVDD/DVDD, and the 1.5 A buck averaged as a current-mode converter (soft start, 2.7 A limit, PWRGD, EN_BUCK). The SPI registers are inspector fields; the inspector reads the DTC and RT_CLK resistors (dead time, buck frequency) and warns when the DTC field differs.
- `tests/drv8301.test.mjs`.

## [3.358.0] - 2026-12-07

LED drivers, sixth batch of the shift-register and driver-IC list.

### Added
- **MAX7219 LED modules** (Displays): the 8×8 matrix module, the 4-in-1 32×8 matrix (FC-16, four chained chips) and the 8-digit 7-segment module. The chip's 16-bit words are clocked in on DIN and taken as CS rises; digits, code B decode, intensity (2n + 1)/32, scan limit, shutdown and display test as Maxim's datasheet. Power-up is shut down with one digit scanned; Checks say so when a sketch forgets. VIH 3.5 V at any supply. The supply current follows the lit LEDs and the duty (8 mA + 38 mA a segment from the modules' 10 kΩ RSET).
- **HT16K33 LED backpacks** (Displays): Adafruit's 8×8 matrix and 4-digit 7-segment with colon on I²C at 0x70–0x77. Standby after power-up (only 0x21 is taken), display on and blink at 2, 1 or 0.5 Hz, dimming (n + 1)/16, the display RAM. 10 kΩ pull-ups on SDA and SCL.
- **Sketch libraries**: `LedControl` (MAX7219, bit-banged as the library does) and Adafruit LED Backpack (`Adafruit_8x8matrix` with Adafruit GFX, `Adafruit_7segment` with its print(), writeDigitNum(), drawColon()), ported from their sources.
- **TLC5916** constant-current LED sink driver (Integrated circuits › Driver arrays and Logic): eight outputs sinking 18.75 V / Rext (3–120 mA) past their knee, LE latch, OE blanking, SDO to chain, 300 ns on and 65 ns off. Its SPICE export matches ngspice edge for edge.
- `tests/leddrv.test.mjs`; a field test drives every module from an Arduino sketch and LEDs from the TLC5916.


## [3.357.0] - 2026-12-07

Gate drivers, fifth batch of the shift-register and driver-IC list.

### Added
- **Gate driver ICs** (new part `gdrv`, Integrated circuits › Gate drivers): **TC4427**, **UCC27524** (dual low-side), **IR2104** (half bridge from one input, dead time built in) and **IR2110** (high and low side, separate 3.3–20 V logic supply with thresholds as shares of VDD). Inputs with the datasheets' thresholds, hysteresis and pulls, undervoltage lockouts (VCC; VB–VS on the IR2110), typical delays, output pull-up/pull-down resistances from the rated peak currents, supply currents; the inspector shows the supplies, outputs, losses and junction temperature.
- `tests/gdrv.test.mjs`; a field test switches IRFZ44 MOSFETs with each driver (low-side switch, bootstrapped half bridge at 20 kHz).

## [3.356.0] - 2026-12-06

Buffers, power shift registers and Darlington arrays, fourth batch of the shift-register and driver-IC list.

### Added
- **74HC125, 74HC244, 74HC541** 3-state buffers and the **74HC245** bus transceiver (Integrated circuits › Logic): outputs let go while OE is high; the 245 drives A to B or B to A by DIR. TI datasheets' typical delays; the SPICE export matches ngspice's XSPICE run.
- **TPIC6B595 and TPIC6C595** power shift registers (TI): a 595's logic with open-drain DMOS outputs (4.5 / 6.6 Ω, 50 / 33 V), a body diode and a clamp that takes a coil's kick at about 50 / 37 V, SER OUT to chain, the G-to-drain delays.
- **Darlington driver arrays** (new part `darl`, Integrated circuits › Driver arrays): **ULN2003A**, **ULN2803A** (sinks, clamp diodes to COM) and **UDN2981A** (source driver). Each channel is built from its transistors and resistors as the maker draws them, fitted to the datasheets' typical saturation and input-current figures; the inspector shows each output's current and drop, the losses and the junction temperature. DIP-16/18 and SOIC-16 / SOIC-18 wide footprints (new SOIC-18W).
- `tests/buffers.test.mjs`, `tests/darl.test.mjs`.

## [3.355.0] - 2026-12-06

Stepper and BLDC driver ICs, third batch of the shift-register and driver-IC list.

### Added
- **TMC2208 and TMC2209 stepper modules** as Modules of the stepper driver: step sizes by MS1/MS2 (TMC2209 to 1/64), the current from the trimmer or a voltage wired to VREF, the standstill current reduction to 17/32 (PDN high keeps it full), EN (no pull-down: open is off), INDEX every 4 full steps, DIAG on a short; DIAG, VREF and INDEX pins on the top edge and the 19-pad footprint.
- **DRV10983 sensorless BLDC driver** (part `bldcdrv`, Integrated circuits › Motor drivers): sine drive, back-EMF observer with a phase-locked loop and the commutation advance (modes 0 and 1), align/open-loop start and hand-off, the speed command by voltage, PWM duty or I²C, the acceleration and lock current limits, the lock detects with their 5 s retry, standby, UVLO, the junction temperature, FG, its buck/linear regulator, V3P3, V1P8, the charge pump and its I²C registers (0x52, EEPROM shadow behind SIdata). The EEPROM can be set for any of the brushless motors (Rm, Kt, advance = L/R, limits, start current). HTSSOP-24 PowerPAD footprint and 3D body.
- `tests/tmc.test.mjs`, `tests/bldcdrv.test.mjs`.

## [3.354.0] - 2026-12-06

Motor driver ICs, second batch of the shift-register and driver-IC list.

### Added
- **Nine motor driver ICs** in Integrated circuits › Motor drivers (part `mdrv`), from the makers' datasheets: **L293D**, **L298**, **L6203**, **TB6612FNG**, **DRV8833**, **DRV8871**, **BTS7960B**, **VNH2SP30-E**, **VNH5019A-E**. Each output goes high, low or open by the maker's truth table, through the typical on-resistance (and the bipolar chips' saturation knee); sleep, undervoltage and overvoltage lockout, overcurrent trip, switched or latched current limit, current regulation (sense pin, ILIM resistor), current-sense outputs (IS, CS), nFAULT/DIAG and the junction temperature the losses make are simulated. The inspector shows each bridge's mode, current, PWM duty, losses and junction temperature.
- Footprints with the makers' land patterns and 3D bodies: **SSOP-24** (TB6612FNG), **HTSSOP-16-EP** (DRV8833 PowerPAD), **HSOP-8-EP** (DRV8871), **TO-263-7** (BTS7960B) and **MultiPowerSO-30** (VNH, its three slugs as pads 31–33); the L293D in DIP-16, the L298 and L6203 in Multiwatt15/11.
- `tests/mdrv.test.mjs`: each chip's truth table and drops against its datasheet, its protections and sense outputs; a field test drives a gear motor with each (forward, reverse, PWM).

### Changed
- A motor driver writes its designation over its top left corner, left of its supply pins.

## [3.353.0] - 2026-12-06

Motors and encoders, from the makers' datasheets.

### Added
- **Fans** (Noctua, Sunon, Delta; 5 V and 12 V, 40 to 140 mm): start voltage, speed from voltage, two tach pulses a turn on an open collector, and 4-wire fans read the duty of a PWM on their PWM wire.
- **Gear motors with Hall encoders** (N20, JGA25-370, 37GB): A and B in quadrature at the encoder's pulses × the gearbox ratio a turn.
- **Optical encoder** (Omron E6B2, 100–2000 P/R) with an index pulse Z; it turns by hand in Run live.
- **AS5600 magnetic angle sensor** on I²C with its registers (RAW ANGLE, ANGLE with ZPOS/MPOS/MANG, STATUS, AGC, MAGNITUDE), OUT and DIR; the magnet turns with the mouse wheel in Run live.
- **Brushless motors** with Hall sensors (NEMA 17 and 23 at 24 V), an A2212 outrunner and a gimbal motor: trapezoidal back-EMF, Hall outputs; they turn only under a six-step driver.
- **Small AC motors**: shaded-pole fan motors, capacitor-run motors (230 V 50 Hz, 115 V 60 Hz; they hum without their capacitor), synchronous turntable and geared motors that lock to the mains.
- **Solenoid** (JF-0530B 12 V and 6 V) with pull-in and release currents and a duty-cycle warning.
- **Continuous-rotation servos** (FS90R, SG90 360°): the pulse sets speed and direction.
- More stepper sizes (NEMA 8 to 34, PM15S, 35BYJ46), DC motors (FF-180 to 775, JGB37-520, vibration motors), the DS3218 servo, and 12 and 18 detent rotary encoders (PEC11R).
- Motor shafts, fan blades and the solenoid's plunger move in the drawing under Animate and in Run live.

### Fixed
- The logic source's clock dropped pulses on long runs (from about 0.5 s at 25 kHz): its phase is now counted from whole periods.

## [3.352.0] - 2026-12-06

Shift registers, first batch of the shift-register and driver-IC list.

### Added
- **Seven shift registers** in Integrated circuits › Logic, each simulated in the logic simulator with its analogue pins: **74HC164** (serial in, parallel out; DSA AND DSB), **74HC165** (parallel in, serial out; PL low loads at once, CP OR CE clocks; reads eight buttons with `shiftIn()`), **74HC166** (parallel in, the load waits for the clock), **74HC299** (universal: hold, shift right, shift left, load from its 3-state I/O pins), **CD4015** (two 4-stage registers), **CD4021** (parallel in, PS high loads at once) and **CD4094** (shift and store: the outputs follow the stages while STROBE is high, 3-state by OE, QS and Q'S to chain). Pins and typical delays from Nexperia's and TI's data sheets; active-low pins have a bubble on the symbol; the inspector says how a sketch drives each.
- The SPICE export writes each as an XSPICE subcircuit (3-state outputs as switches), and each matches ngspice edge for edge (`tests/digital-ngspice.mjs`); `tests/shiftregs.test.mjs` runs each through its function table.
- **SOIC-20W** footprint (wide SO-20, 7.5 mm body) with its 3D body; the 74HC299 uses DIP-20 or SOIC-20W.

### Changed
- A tall register or counter (595, the new shift registers, 4017, 4040, 393) writes its designation over the top left corner, beside the supply pin, instead of across its input leads.
- The symbol test reads a pin's own side for its lead (a logic IC's left-hand pins far down a tall symbol were taken for vertical leads).

## [3.351.0] - 2026-12-06

UX pass on adding a part, from the field test's review.

### Added
- **Edit ▾ → Add part by number…** with **Shift+A** over the sheet, and **Add part by number…** on the start screen: the dialog was only reachable from the parts panel. (Chrome keeps Ctrl+Shift+A for its tab search, so the key is Shift+A.)
- **Open the datasheet ↗** beside the pin order (and beside a box's pads, or under the name of a part with no pin order to choose): the maker's PDF when your DigiKey key gave its address, else DigiKey's search for the number.
- **Find NE5532's model online…** for a part of your library that has no SPICE model: the name is looked up as Add part… does, you pick the model, and Model… opens with its pins already given to the part's pins of the same role (an op-amp's +, −, V+, V−, output; a transistor's C, B, E).

### Changed
- A **spinner** turns beside the message while a number is looked up and its model downloaded, and Find is greyed out until the answer comes; typing another number makes Find ready for it at once.
- The dialog is shorter: the intro is one line with **How it works** to unfold, and the junction line is folded under **Thermal data**.
- Placing a **part of several units** from the library (Place on the sheet, or the part in the panel) puts all its units on the pointer, stacked, under one designator (DA1.1, DA1.2, DA1.3), as Add part… already did; before only unit 1 came.

## [3.350.0] - 2026-12-06

Field test of adding a new part (Add part… with 56 real part numbers and live downloads, the parts library with KiCad 10's own files, both languages, keyboard, offline, narrow windows) and what it found.

### Added
- **Did you mean**: a part number that finds nothing offers the names close to it (a letter added, left out, changed or swapped; an O typed for a 0), one press looks it up.
- **Pads of the package** for a part drawn as a box (an AD797, a 6N137): each pin of the model is put on its pad from the datasheet; the board, BOM and the saved file follow (`params.pads`). Before, the model's pins went on pads 1, 2, 3… in the model's order, which put an AD797's + input on the offset pin.
- A model that uses a value it does not set (LTspice's **PC817** takes `{Igain}` from its symbol) asks for it instead of refusing the part; for optocouplers the dialog says what the value does.

### Fixed
- **LM311 from Add part got the wrong pins** (inverting input on the output, output on the emitter) and never switched: the comparator test only steered the + input. Now both inputs must steer the output, and Intusoft's note (`+ IN -  + OUT -  + SUP -`) is read, which also draws the library's LM111, LM139 and LM193 as comparators (they were left for the user to pin).
- **KiCad 10 symbol folders**: a symbol that extends one in another file (NE5532, TL072, LM358 extend LM2904 in `Amplifier_Operational.kicad_symdir`) came in as an empty part with no pins; now the parent is found among all files read together, and a symbol whose parent is missing is left out with a note naming the file to add (shown in the dialog too).
- Zetex/Diodes **ZVN/ZVP MOSFETs** in TO-92 (E-Line) are offered D G S (datasheet), not S G D.
- No connection said in words ("no connection to raw.githubusercontent.com (GitHub)") instead of "Failed to fetch".
- A DIP-6 part's junction says "typical for DIP-6", not DIP-8. The model's source reads "Model from <collection>" without the library's "uncategorized" folder.
- The Add part dialog keeps Tab inside itself and gives the focus back to + Add part… when closed.
- Deleting a library part says that the ones on the sheet keep their own copy.
- Russian: the comparator's "pins taken from the names" line and the new texts.

## [3.349.0] - 2026-12-06

### Added
- **Molex C-Grid III headers** (2.54 mm, dual row, shrouded, latched) in the Molex connector part: 6–68 pins, straight 90130-11nn or right-angle 90130-31nn, 3 A a pin, 350 V. Holes, housing length (A + 4.88), the 9.75 mm housing across the rows, the heights and the right-angle housing's place over its tails are from Molex's drawing SDA-90130 (rev CA6). Pins are numbered in pairs across the rows, like Milli-Grid.

## [3.348.0] - 2026-12-06

### Added
- **Molex Milli-Grid headers** (2 mm, dual row, shrouded) in the Molex connector part: 4–50 pins, vertical 87831-nn20 or right-angle 87833-nn20, 2 A a pin, 125 V. Holes, outlines, heights and the right-angle housing's position over its tails are from Molex's drawings SD-87831-0001 and SD-87833-0001. The pins are numbered as Molex does, in pairs across the rows (pin 1 in the row behind on the right-angle header), and the symbol puts odd pins on the left, even on the right.

## [3.347.0] - 2026-12-06

### Added
- **Molex Mega-Fit and Ultra-Fit headers** in the Molex connector part (Family field, and in the parts panel under Molex connectors).
  - Mega-Fit: 5.7 mm, dual row, 2–12 pins, 23.5 A a pin, 600 V. It comes vertical (76829-00nn) or right-angle (76825-00nn). Pads, Ø 1.8 mm holes, Ø 3 mm pegs, outlines and heights are from SD-76829-0100 and SD-76825-0100. The vertical header's pegs stand on ears past the housing's ends, so the courtyard and the 3D body include them. Rows are 5.7 mm apart on the vertical header and 5.5 mm on the right-angle one.
  - Ultra-Fit: 3.5 mm, dual row, 4–16 pins, 14 A a pin, 600 V, vertical only (172298-11nn, SD-172298-1000). Molex's dual-row right-angle Ultra-Fit header (172316) is obsolete at DigiKey, so a right-angle choice stays vertical and the info says why.
  - The Mount list offers right-angle only for families that come that way.
- Courtyards of Molex footprints now take in their locating pegs.

## [3.346.3] - 2026-12-06

### Fixed
- **Every Molex header checked against Molex's own sales drawings** (KK 254, Mini-Fit Jr., Micro-Fit 3.0, KK 396, PicoBlade, SL; vertical and right-angle). Part numbers, pitches, holes, pads and the Mini-Fit Jr. housings matched. Fixed from the drawings:
  - SL right-angle (SDA-70553): the housing is the table's B plus its two 1.02 mm walls wide (2.545 mm past the end pins, 2.415 mm on the 2-pin one), so 3.346.2's B-wide outline was 2.04 mm too narrow; it keeps 3.346.2's 0.38 mm behind / 13.21 mm in front and 8.89 mm mouth; the pins 2.54 mm above the board.
  - SL vertical (SDA-70543): the same width, 5.08 mm deep, 11.81 mm high, the floor 2.92 mm.
  - KK 396 vertical (SDA-41791): the friction wall 4.90 mm behind the pins, base 3.30 mm, pins 14.73 mm high. Right-angle (SDA-41792): the housing 5.41 to 16.74 mm in front of the tails, 10.01 mm high, its wall a roof over the pins, the pins 5.11 mm up and reaching 20.14 mm (the courtyard ends at their tips).
  - Micro-Fit 3.0 vertical (SD-43045-005): 2.47 mm behind row 1; right-angle (SD-43045-001): pegs 2.15 mm in from the end columns, symmetric.
  - PicoBlade right-angle (530480001-SD): 5.5 mm deep (1.05 mm behind the pins); vertical: floor and pin height.
  - KK 254 and KK 396 vertical in 3D: the friction-lock wall on the correct (rear) side.
- **Mini-Fit Jr. derated by pin count** (Molex catalogue p. K-18, 16 AWG, every pin loaded): 9 A for 2 pins, 8 A for 4–6, 7 A for 8–10, 6 A for 12–24, in the info and the BOM.
- ngspice check: each netlist may run 15 minutes (was 10); example 07's transient takes 4.5–9.5 min on CI runners and timed out twice on a slow one.

## [3.346.2] - 2026-12-06

### Fixed
- **Molex SL right-angle header** (70553) checked against Molex's drawing SDA-70553 rev M: the housing is the pins' span + 3.05 mm wide (5.33 mm for 2 circuits), not (N + 1) · 2.54 mm, so 2 mm narrower, and it reaches from 0.38 mm behind the pins to its mouth 13.21 mm in front of them (was 2.29 / 11.3 mm), with an 8.89 mm deep mouth. Footprint outline, courtyard and 3D body follow.

## [3.346.1] - 2026-12-06

### Fixed
- **Molex KK 254 and SL right-angle headers** (7478, 70553) from Molex's sales drawings instead of an estimate: KK 254 Ø 1.8 mm pads on 1.19 mm holes, the housing from 3.68 mm behind the pins to 7.75 mm in front (the pins' tips), 6.5 mm high; SL Ø 1.75 mm pads on 1.09 mm holes, the shroud (N + 1) · 2.54 mm wide, from 2.29 mm behind the pins to 11.3 mm in front, 6.99 mm high. Footprint, courtyard and 3D body follow.

## [3.346.0] - 2026-12-06

- Nutube 6P1 refitted with a small Koren kvb (Andrey's note): gm no longer collapses at the 5–6 V its anode really
  sees, so Korg's Fig. 2 test stage (12 V, 330 kΩ, +2.5 V) gains 4.7 (sheet 5, 3.7–6.4) instead of 3.0. At 12 V / +2 V
  the model reads 29.9 µA, 43.6 µS, 223 kΩ against the sheet's 32 µA, 54 µS, 330 kΩ (which disagree among themselves:
  gm × Ra is 17.8, µ 14.5). New optional Koren parameter `kgg`, the grid current's own perveance (engine and SPICE
  export), so the Nutube's grid draws the sheet's 6 µA at +2 V, 12 V (was 9.5 µA). New engine test of the Korg stage gain; the datasheet test now honours a point's gm tolerance.

## [3.345.0] - 2026-12-06

- 6П42С and 6П44С TV line-output beam tetrodes (pinouts and outlines from the handbook sheets; 6П42С fitted to its
  plate curves at Ug2 150 V and its transfer curve within 8 %, 6П44С to its Ua 50 V test point). No audio operating
  point is published for either.
- Korg Nutube 6P1 from Korg's sheet: a VFD-structure twin triode with filament cathodes (0.7 V, 17 mA a filament),
  run with the grid positive. New optional Koren parameter `vg0`, a contact-potential grid offset in the plate and
  screen terms (engine, analytic Jacobian, SPICE export, curve plots); the Nutube's is −2 V, giving its sheet's
  32 µA at +2 V and 12 V within 11 %, gm within 10 %. Its own board footprint NUTUBE-6P1 (17 places at 2.0 mm, leads at
  1 2 4 7 8 9 10 14 16 17, 0.9 mm holes, 1.5 mm pads) and a flat glass 3D body; the board wires its filament from pin 9 against the cathode
  pins, and pin 8 (its shield) to ground.

## [3.344.0] - 2026-12-06

- **Molex connectors** (Ground & connectors → Molex connectors): one part per family, KK 254 (2.54 mm), Mini-Fit Jr. (4.2 mm, dual row), Micro-Fit 3.0 (3 mm, dual row), KK 396 (3.96 mm), PicoBlade (1.25 mm) and SL (2.54 mm, latched). The inspector's Family, Pins and Mount (vertical or right-angle) pick the header; the Pins list offers only the counts Molex makes that family with in that mount. A dual-row header is numbered as Molex numbers it, row by row: 1 … n/2 on the symbol's left, n/2 + 1 … n on its right.
- **Their footprints and 3D bodies**: pads, drills, outlines and locating pegs as KiCad's Connector_Molex footprints have them, heights from DigiKey's figures (the KK 254 and SL right-angle housings, which KiCad has no footprint for, from DigiKey's height and the series' other right-angle depths). A right-angle one lies with its mouth at the bottom and can sit flush with the board's edge. In 3D the natural or black nylon housing with its shroud or the KK's friction-lock wall, the latch, tinned square pins, the pegs.
- **BOM**: the Molex part number (0022272041 for a vertical 4-pin KK 254 …; all 190 checked against DigiKey's listings as active parts) and the rating per pin, unless you type another number.

## [3.343.0] - 2026-12-06

### Added
- Class-D amplifier ICs TPA3116D2, TPA3118D2, TPA3255 and TPA3251 (Integrated circuits › Class-D amplifiers), one
  bridged channel a section (DA1.1 / DA1.2 on one HTSSOP-32 or HTSSOP-44; new footprints and 3D bodies, the
  TPA3118D2's exposed pad on GND). New engine element CLASSD, a half bridge: averaged everywhere (the duty cycle
  softly clipped at 3 % / 97 %, the output through RDS(on) under the overcurrent limit, the undervoltage shutdown of
  PVCC and VDD, the body diodes, the idle current), and in the Transient tab switching for real against a triangle at
  the switching frequency, each edge landed on exactly. Gain and switching frequency fields, an inspector readout
  (PVCC, on/off, duty cycles, output current, the channel's dissipation), Checks (PVCC range, undervoltage, VDD,
  dissipation), BOM, ERC, the board thermal map, SPICE export (the averaged half bridge as a subcircuit).
- Checked against the datasheets (maximum power at 1 % and 10 % THD within 5 %: TPA3116D2 43 / 53 W into 4 Ω at
  21 V, TPA3255 260 / 325 W into 4 Ω at 51 V) and against ngspice, averaged and switching, for all four chips
  (`tests/classd.test.mjs`, `tests/classd-ngspice.mjs`, now in `npm run test:ngspice`).
- Example 27: a class-D stereo amplifier after TI's TPA3116D2EVM, with its board (Design from scratch, 1 mm power
  and output tracks, a heatsink on the chip).
- Neck-down into fine-pitch pins: where a net's width (a 1 mm power or output track) does not fit between a chip's
  pins (0.65 mm HTSSOP), the board's own router brings the last straight run into the pin down towards the minimum
  width, and the board check accepts such a short run (up to 6 mm) narrower than its class or its current asks.

### Fixed
- SPICE export of a class-D chip includes its input resistors (the inputs floated, so ngspice found no operating
  point).
- Transient runs step past a switching edge cleanly: a part whose output jumps at an edge (the class-D bridge) no
  longer makes the steps after it start a millionth of their length.

## [3.342.0] - 2026-12-05

### Added
- Batch 11 valves, from Andrey's table and the makers' sheets: KT100 (the KT88's model, 45 W), KT170 (fitted to the
  Tung-Sol 400 V curves), ECC99 (JJ, 9A pinout), 7044 (Tung-Sol, 9H pinout as the 5687), ГУ-81М (12.6 V thoriated
  filament, anode top cap; µ(g1-g2) estimated from its class-B bias) and the 6AL5 twin detector diode, whose two diodes
  with their own cathodes are two sections (VL1.1 pins 7/1, VL1.2 pins 2/5). The VT-4C is listed with the 211.
- Field test: a valve whose sheet gives the current but not the bias is tested at the bias its model needs.

## [3.341.0] - 2026-12-05

### Added
- Batch 10, from the datasheet figures Andrey sent for the parts skipped earlier for want of a sheet:
  - JFETs 2SK117-Y/GR/BL, 2SK209-GR/BL (SOT-23), 2SK369-GR/BL/V, 2SK246-GR/BL, 2SJ103-GR/BL, LSK389A–D (one half of
    the dual, wired to the chip) and BF862 (SOT-23): each grade at its middle IDSS, VGS(off) from the typical Yfs; their
    turn-on rounded over 10 mV (pinch-off near half a volt).
  - MOSFETs 2SK2013, 2SK1530 / 2SJ201, laterals 2SK2221 / 2SJ352 and BUZ900 / BUZ905 (TO-3), FQP30N06 / FQP27P06,
    FQA28N15 / FQA36P15, IXTP16N25L2 and depletion IXTP3N50D2 / IXTP08N50D2: kp from gfs at its current.
  - BJTs BF469 / BF470, BF871 / BF872 (E-C-B), Hitachi 2SC2547 / 2SA1084 (grade E) and Soviet ГТ308Б/В, ГТ322А/Б,
    П13Б, П14Б, П15А, П16Б, МП101Б, МП111Б, МП113А, МП114, МП115, МП116 (h21э at the book's test point). All eight new germanium
    ones are in the parts panel under Germanium transistors; ГТ308 is E-C-B in a row and ГТ322 E, B, C round the can, as
    drawn on rudatasheet.ru.
  - Diodes HFA15TB60, HFA25TB60, BYW29-200, BY228, BY255, SB560, MBR20100CT (one leg), BAV99 (one diode), BAX16,
    germanium point contact 1N34A, 1N60, OA90, OA91, AA119; BZX79-C zeners (2.4–75 V) and 5KP 5 kW TVS (P600).
  - TDA2003A (10 W, 8–18 V single supply, output biased inside at 0.48 of it), TDA1308 (dual headphone driver, as a dual
    op-amp), REF5020 … REF5010 precision references (SOIC-8, sourcing ±10 mA modelled).
  - Parts panel: 2SK369-BL, 2SK1530, 2SJ201, ГТ308В, П15А, TDA2003A, TDA1308, REF5025.
- Field test section `ic10` (TDA2003A, TDA1308, REF50xx).

## [3.340.0] - 2026-12-05

### Added
- Darlingtons TIP142 / TIP147 (100 V 10 A, TO-247) and TIP122 / TIP127 (100 V 5 A, TO-220) from onsemi's sheets:
  one junction with NF 2 (VBE 1.9 V at 10 A against the sheet's 3 V max), hFE twice the 1000 minimum at the test
  point, the sheets giving no typical curve.
- LT1083 7.5 A low-dropout adjustable regulator (TO-247, about 1.3 V at 7.5 A), in the parts panel.
- Amphenol Thermometrics CL-11, CL-21, CL-30, CL-40, CL-50, CL-60, CL-70, CL-80 and CL-90 inrush limiters with the
  makers' resistance under load at 50 % and 100 % of the rated current (CL-60 in the parts panel).
- NE-51 and NE-51H neon lamps (bayonet base for a panel holder, wired from the board; NE-51 in the parts panel).
- `tests/parts9.test.mjs`; field test section `misc` (LT1083, CL series, NE-51): 16 of 16 parts pass.

## [3.339.0] - 2026-12-05

### Added
- Library-wide data test (`tests/data.test.mjs`) for every part, now and added later: a hover hint for each panel
  part and each inspector field, Russian for every panel label, field name and choice in English words, no value
  that is not a number. Save and open again: each part on each footprint keeps its pads and 3D body
  (`tests/library.test.mjs`), and one of every panel part saved and opened in the CAD is the same file with the same
  netlist (`tests/e2e/05e-roundtrip.mjs`).

### Fixed
- The hover hints of the LM13700 OTA, THAT 2180 VCA, mic preamp ICs, THAT balanced receivers and driver, LM3915/3916
  bar-graph driver and ICL7660 charge pump never showed in the parts panel (they were filed as field hints).
- Hints for the can capacitor's Model, the logic source's frequency, duty cycle, repeat, delay, low level and edge
  time, and the drawing frame's title block fields.
- Russian for 97 texts that stayed English: PNP and op-amp panel labels, signal generator and logic source fields,
  fuse, switch, rotary and terminal choices, cable, record and jack choices, IR remote and stepper driver fields.

## [3.338.0] - 2026-12-05

### Added
- **Catalogue heatsinks**: Aavid 577202B (24.4 °C/W clip), 529802B (3.7 °C/W) and 530002B (2.6 °C/W), Fischer
  SK 95 and SK 104 (25.4–63.5 mm, 14–8 °C/W) standing on the board, and the chassis extrusions Fischer SK 31,
  SK 08, SK 92 (50–100 mm) and SK 85 (37.5–100 mm, down to 0.9 °C/W), with the makers' thermal resistance to
  still air. A transistor's Cooling has a **Heatsink** list (its °C/W drives the junction temperature); a board
  part's Heat path "On a heatsink" has the same list for the thermal map, and a board-standing heatsink is drawn
  in 3D behind the TO-220's tab (black anodised aluminium, at its real height). The board check notes two such
  heatsinks in each other's way, or one standing over another part (a courtyard note).
- **Heatsinks picked once** (from a walkthrough of the task): with the Board's Heat path on Auto the board takes the
  schematic's heatsink (thermal map, 3D, overlap check) and says so; a board-standing heatsink is outlined in the 2D
  layout and selects its part, and the check notes one standing past the board's edge. MOSFETs with a tab case and chip amps have the Heatsink field too (for the board).
  Cooling reads in plain words (Fixed temperature (no self-heating), Free air, On heatsink 1–4; saved values
  unchanged); the Heatsink lists are grouped, on the board and chassis, best first; the readout gives the °C/W a part
  needs.
- **Library-wide tests** that cover any part added later: pin numbers never over a lead or another number
  (tests/symbols.test.mjs, CadLib.pinLabels shared with the sheet), every symbol inside its selection box with no
  overlapping texts, every pin on a pad of each footprint and every 3D body inside its courtyard
  (tests/library.test.mjs), and every part solving in a small circuit (tests/smoke.test.mjs).

### Fixed
- TDA7293/TDA7294 symbol: the supply pins' numbers (7,13 and 8,15) no longer run over the STBY and BOOT leads;
  TDA7265's "1,6" clear of MUTE; logic counters' (74HC4040, 74HC393…) numbers a size smaller, clear of the next
  lead, and written along the lead when the part is turned.
- Symbols: crowded pin names along an IC's top or bottom (PGA2311's AGNDL/AGNDR) staggered; THAT1646's box taller
  (S+/O+ apart); IR remote key names fit their keys; switch, NTC, MOV and thermal-fuse marks inside the selection box.
- Board: a valve is offered only the sockets of its own base (a 12AX7 was offered UX4 and B7G sockets that lack its
  pins); Y2 disc capacitors' courtyard as wide as the disc; the
  ESP32-DevKitC's includes the antenna end over its edge.

## [3.337.0] - 2026-12-05

### Added
- **Op-amps** OPA627 (the SOIC-8 Difet made now: 45 MHz, 150 V/µs), OPA1642, OPA2156, LME49720, OPA604 and
  OPA2604, each with its datasheet's open-loop gain, gain-bandwidth, slew rate, swing, output current, bias and
  supply current.
- **Power amplifiers** TDA7294 (the TDA7293's pins, mute and standby; 70 W into 8 Ω from ±35 V) and TDA7265
  (stereo 2 × 25 W in a Multiwatt11: DA1.1 and DA1.2 on one package, MUTE / STAND-BY pin 5 referred to +VS,
  Checks while it is muted).
- **LM4040 fixed references** 2.048, 2.5, 3, 4.096, 5, 8.192 and 10 V on the shunt-reference part: two leads,
  dynamic impedance and minimum current from the datasheet, Checks for too little or too much current, TO-92 and
  SOT-23 with TI's pinouts.
- **Microphone preamplifiers** (new part `micpre`, Integrated circuits › Audio ICs): INA217, INA163, THAT1510,
  THAT1512, the three-op-amp instrumentation amplifier with each datasheet's gain equation, bandwidth, swing and
  bias current; DIP-8 / SOIC-8, the INA163 SOIC-14.
- Field test: every new chip in a small circuit (follower and gain stage, chip amp into its load, reference on a
  resistor, mic preamp at 40 dB).

## [3.336.0] - 2026-12-05

### Added
- **Lundahl moving-coil step-ups** as interstage / input transformer kinds, one per connection: LL1931 and LL1933
  (1:8, 1:16), LL1941 and LL1943 (1:16, 1:32), LL1961 (1:3.2, 1:6.4), LL9206, LL9226 and LL1678 in their
  termination alternatives A, C and E. Turns and copper resistances from the datasheets, inductance from the
  sheet's no-load impedance or from its printed bass corner; leakage and capacitance typical.
- **Soviet unified mains transformers** (new part `sovtx`, Transformers): 300 models of the ТН (heater), ТАН
  (anode-heater) and ТПП (low-voltage) series from the catalogue tables, each winding on its own terminal numbers,
  primary wired for 220 V. Inspector readout of every winding's voltage and current, Checks for an overloaded
  winding or an over-voltage primary, BOM line, wire pads on the board.
- Field test: every MC step-up connection from its datasheet's source into 47 kΩ (gain, flat 20 Hz – 20 kHz),
  every Soviet transformer at rated load and open circuit on 220 V.

## [3.335.0] - 2026-12-05

### Added
- **15 valves** from their makers' datasheets, Koren models fitted to the published points: directly heated
  triodes 26, 71A, 101D, PX25, AD1, 6A3 and 6B4G (the 2A3's data); beam tetrode KT90 and pentode EL156; twin
  triodes 5687, 12BZ7 and E182CC / 7119; rectifiers 5Z3 and 5Z4; the Soviet damper diode 6Д14П (cathode on the
  top cap, slow warm-up). Ratings, interelectrode capacitances, pinouts and rectifier drops from the sheets.
- Each new tube also runs in a small circuit in the field test (triode or pentode stage, rectifier supply).

### Changed
- Datasheet reference points may carry their own current tolerance (`tol: { ia }`), used where a sheet's
  row sits off the law of its other rows (PX25 at 300 V).

## [3.334.0] - 2026-12-05

### Added
- **21 MOSFETs**: IRF530 / IRF9530, IRF610, IRF740, IRF830, IRFBC40, IRFBE30, IRFZ44, IRLZ44, IRFP140 / IRFP9140,
  STP5NK100Z, STF3N80K5, C2M0280120D (SiC), 2SK3878, AO3400 and BSS138 (SOT-23 only), each fitted to its maker's
  typical transfer curve within 0.25 V; Soviet КП501А, КП505А, КП707В1, КП809А1 from the reference tables
  (threshold, S, rDS(on) checked in tests).
- **18 JFETs**: 2N5458, J111, J112, BF245A / BF245B / BF245C, BF256B, 2N3819; Soviet КП303В, КП303Е, КП302А,
  КП302Б, КП307Б, КП307Д, КП307Е, КП103Ж, КП103Л, КП103М (IDSS, pinch-off, VGS at 200 µA, gfs, rDS(on) and
  pins checked in tests/transistor.test.mjs).
- Every added FET also runs in a small circuit in the field test (MOSFET source follower, JFET self-biased
  common-source stage).

### Fixed
- SMD-only MOSFETs (SOT-23) get their SOT-23 footprint as the default; JFETs in metal cans default to TO-18.

## [3.333.0] - 2026-12-05

### Added
- **48 Soviet transistors**: КТ315Г / КТ361Г, КТ3102БМ / КТ3107Б, КТ3102ЕМ / КТ3107Л, КТ342БМ, КТ503Е / КТ502Е,
  КТ3117А-1, КТ940А / КТ9115А, КТ969А, КТ604БМ, КТ605БМ, КТ611БМ, КТ815Г / КТ814Г, КТ817Г / КТ816Г,
  КТ961Б / КТ639Д, КТ972А / КТ973А, КТ819Г / КТ818Г, КТ819ГМ / КТ818ГМ, КТ805А, КТ808А, КТ803А, КТ812Б,
  КТ838А, КТ827А / КТ825Г; germanium МП20Б, МП21Д, П27А, П401, ГТ403Б, ГТ703Г, ГТ806В, ГТ905А, П201АЭ,
  П210А, П214А, П215, П217А. Latin names (KT3102EM), Cyrillic in the description for search. Each takes its
  electrical analogue's model with BF set to the middle of the reference book's h21э range at its test point;
  ratings, Cк and pin order checked in tests/transistor.test.mjs.
- BJT models take NF; the Darlingtons use NF = 2 (two diode drops of VBE), also in SPICE exports.
- Every added part also runs in a small circuit (common-emitter stage, DC + 1 kHz) in the field test.

### Fixed
- Curve tracer: base-current steps for a hot germanium part whose open-base leakage already passes the
  plot's top current (it drew no curves).

## [3.332.0] - 2026-12-05

### Added
- **40 more transistors** fitted to their datasheets: small signal BC337-25 / BC327-25, BC639 / BC640,
  2N4401 / 2N4403, PN2222A, MPSA18, KSC1845 / KSA992, 2SC1815, 2SC2705 / 2SA1145, ZTX450 / ZTX550,
  ZTX458 / ZTX558, 2SC2911 / 2SA1209; drivers 2SC3298B / 2SA1306B, MJE15034 / MJE15035, TIP31C / TIP32C;
  power BD711 / BD712, BD911 / BD912, TIP3055 / TIP2955, NJW0281 / NJW0302, 2SC3281 / 2SA1302,
  2SC5242 / 2SA1962, MJ21193 / MJ21194 and MJ21195 / MJ21196 (TO-3). Drivers and power parts: IS, RB, RE
  least-squares fitted to the sheet's typical VBE(on) curve, BF and IKF to its typical hFE curve; each part
  has its datasheet points and pin order in tests/transistor.test.mjs.

### Changed
- The transistor Type list is grouped: Silicon, small signal / drivers / power, and Germanium.

## [3.331.0] - 2026-12-05

### Added
- **35 more diodes** from their datasheets (VF fitted to the maximum at the sheet's test current): small signal
  1N914, LL4148 (MiniMELF), BAS16 and MMBD4148 (SOT-23), BAV21; small Schottky BAT41, BAT46, BAT54, 1N5711;
  Schottky rectifiers SS14 (SMA), SS34 (SMC), MBR1045 (TO-220AC); fast UF4004, FR207 (DO-15), FR307;
  6A10 / 10A10 in the R-6 package (new footprint and 3D body); ultrafast MUR860, MUR1560, RHRP860, STTH8R06;
  SiC C3D10060A, IDH08G65C6.
- **Soviet diodes** from the handbook tables (rudatasheet.ru): КД522Б, КД521А, Д226Б, КД105Б, КД209А, КД226Г,
  КД202Р and КД213А (stud / heatsink case: wire pads), germanium Д9Б, Д9Е, Д2В and Д7Ж (new kind "germanium").
- **Zener series**: 0.5 W BZX55C (2.4–75 V) and 1N5221B–1N5252B, 1.3 W BZX85C (3.3–75 V); **SMBJ** 600 W TVS
  diodes (5.0–188 V stand-off) in SMB.
- The diode's Model list and the zener's Type list are grouped (rectifiers, fast, signal, Schottky, SiC, germanium;
  zeners by power).

### Changed
- SOT-23 diodes map their pads by name (anode pad 1, cathode pad 3); 0.5 W zeners default to the DO-35 footprint.

## [3.330.1] - 2026-12-04

### Fixed
From a UX walk through the Blink example as a newcomer (gallery → Run → Upload… → Real board):
- A gallery example with a sketch opens with the Code tab in view (it opened on the schematic alone).
- A board alone on USB no longer shows *Unconnected pins: GND* in Checks: with no ground symbol its GND is the ground.
- The upload's status sits at the end of the Code toolbar, so *AI ▾*, *Sketch ▾* and *Tools ▾* no longer jump
  when it appears; a success that went away after 12 s stays away when the panel is redrawn.
- A mismatch message no longer asks to change the Board field by hand when its button does that; the rest reads
  "To write to this port anyway, press Upload… again; for another port, use the port button beside it".
- *Real board* with a sketch that has no `Serial.begin()` says that is why nothing arrives.
- The toolbar menus answer ↓ and ↑, and Esc gives the focus back to the menu's button.

## [3.330.0] - 2026-12-04

### Changed
- **A board on USB needs no ground symbol.** With no ground symbol on the sheet, the GND pins of a board fed
  from USB are the circuit's ground, as the USB cable's is on the bench: a board alone, or with a LED and a
  resistor to its GND pin, simulates as drawn. A board fed from the circuit still needs one. The gallery's
  *Blink on an Arduino UNO* is now the board alone.
- **Upload's progress beside the button.** *Upload…* above the editor no longer opens the Build panel, so the
  serial monitor stays in view: the steps and the result show beside the port button. The Build panel opens by
  itself only when something needs the user (an error, a board that differs, a port to choose).

## [3.329.0] - 2026-12-04

### Added
- **Serial monitor of the real board.** *Real board* in the serial monitor's head shows what the board on the USB
  port prints, in place of the simulation's output, at the speed of the sketch's `Serial.begin()` (or one chosen
  beside it). What is typed goes to the board; the times, *Copy output* and the *Plotter* work on it. *Upload…*
  borrows the port and gives it back.
- **One-press ways out in the upload's messages.** When another board is plugged in than the sheet's, the message
  carries *Set the sheet's board to the …*. A Nano that answers with the other bootloader gets its tick set and
  the upload repeated by itself.

### Changed
- **The Code tab's toolbar is tidied.** In front: *▶ Run sketch*, *▶ Run live*, *Run for* (the simulation), then
  *Upload…* with the port button (the real board), then *AI ▾*. *Sketch ▾* holds the examples, *Open sketch…* and
  *Save sketch*; *Tools ▾* holds *Pins*, *Module…*, *Test script*, *Build* and *Simulation runs*, ticks the tool
  that is open and counts the pin planner's and the test's notes on its button.

## [3.328.0] - 2026-12-04

### Added
- **Upload detects which board is on the port.** A board with its own USB chip (genuine UNO, Mega 2560, Leonardo,
  Micro) is named by the port's USB ids; when it is not the sheet's board this is said before the port is opened
  (*Upload…* again writes anyway). Behind a clone's CH340, CP210x or FT232 bridge the chip's signature tells: when
  the board does not answer as the sheet's board would, the other boards' bootloaders are asked (115,200 and
  57,600 baud, the Mega's STK500v2) and the message names what is plugged in (a Mega 2560, a Nano with the old or
  the new bootloader). Nothing is written in these cases. After an upload the status line says what was on the
  port (*On the port: Arduino UNO R3 (USB 2341:0043), ATmega328P*).
- **The board on USB is named before Upload is pressed.** A button beside *Upload…* names the board on the port
  the browser already knows for this page (*On USB: Arduino UNO R3*), marks it when it is not the sheet's board,
  and follows the cable being plugged in or pulled. *Upload…* then writes to that port without the browser's
  port list; the button chooses another port. Before a port was ever chosen it reads *Port…* (a browser shows a
  page only the ports chosen for it once).

## [3.327.0] - 2026-12-03

### Added
- **Example: Blink on an Arduino UNO.** The simplest sketch in the gallery (Arduino group, first): a UNO alone on
  USB, its own LED on pin 13 blinks once a second. For a first *Run* and a first *Upload…* to a real board.

### Changed
- **Upload… beside Build in the Code tab.** The upload to a real board was only inside the Build panel, where it
  was hard to find. The button above the editor builds the sketch and uploads it in one press: the port is asked
  for first (a long build used to outlast the browser's patience for the click, and Upload had to be pressed
  again), then the sketch is built and written. A sketch that does not build writes nothing and says so.
- **One Write code… in AI ▾.** *Write code…* and *Write from the circuit…* are one item now: *Write code…* always
  reads what is wired to the board's pins and starts from the sketch the app writes from that. With parts on the
  pins the description may be left empty (the model works out what the circuit is for); with nothing wired it is
  asked for.

### Fixed
- **Upload from the panel's own window.** With the panel in a window of its own the port was asked for by the
  CAD's window, which the browser refuses (the click was in the other window). The window with the button asks now.

## [3.326.0] - 2026-12-03

### Added
- **Room for the circuit: the panel under the sheet moves out of the way.** The panel with the BOM, Checks …
  Transient, Code and AI tabs could take half the screen. Four buttons at the right of its tabs row now: *shrink* it
  to its row of tabs (a tab opens it again), *grow* it over the whole sheet for a long sketch (Esc, the button or a
  double-click on the tabs row puts it back), put it on the *right* of the sheet at full height (drag its left edge
  to widen it), or open it in a *window of its own* for a second monitor. In that window everything keeps working: a
  sketch running live, the serial monitor and plotter, the Transient chart, the hover hints, the Russian interface
  and the CAD's keys. Closing the window shuts the panel; where it sits, its height and width are remembered.

### Fixed
- **"Power-on playback failed" on circuits with a board.** With Animate on, a sheet with an Arduino or ESP32 ran the
  power-on playback (made for valves' heaters and LEDs) without the sketch, which failed to converge and left the
  banner on the sheet. A board's LEDs follow its sketch, so the playback is not run there.

## [3.325.0] - 2026-12-03

### Added
- **The oscilloscope on a circuit with a board.** It showed flat lines: Steady state is the board at rest, and the
  power-on run did not show what a library sends on a bus. *Power-on* is now the sketch's start with the circuit
  (Auto: 2 s), the oscilloscope opens on it when the circuit has a board, and a channel on an I²C, SPI, 1-Wire or
  serial pin shows every edge of the transfer. The Scenario (cold start, standby…) is for valves and is hidden.

### Changed
- **Transient tab: a board's pins as logic lanes.** After a run, the pins the sketch used were added as thin lines
  along the bottom of the volts, drawn only where the circuit's steps fell (a bus transfer looked like noise). They
  now come in a logic pane of their own with every edge, after a run from the Transient tab too, and a supply rail
  that was plotted only for want of anything else makes way for them. Taken off, they stay off.
- **A run with a board starts at 2 s.** *Run for* in the Code tab and the Transient tab's Stop began at 10 ms, when
  a sketch has hardly started (a display's library waits a second before it writes anything). On a sheet with a
  board they now begin at 2 s, until you set a time yourself.
- **Transient tab: another circuit starts clean.** A file opened after a run kept the last circuit's result, traces
  and decoders, with the board named by an internal id (*Serial of c3_3997*). Opening a file or a new sheet clears
  them.

## [3.324.1] - 2026-12-03

### Changed
- **View ▾ → Checks is now Design checks.** Its note says what it looks at (ratings and wiring) in place of
  "under the schematic", which under the heading *On the schematic* read as something drawn on the sheet. It opens
  the same Checks tab.

### Removed
- **The From circuit and Pin names buttons in the Code tab.** *AI ▾ → Write from the circuit…* does the job of the
  first and writes the logic too; it still starts from the same fixed rules that read the parts on the pins. Net
  names are offered as you type, as before, a constant that disagrees with the wiring gets a warning that names the
  right pin, and *Write the pin names* stays under the editor after a module is placed.

## [3.324.0] - 2026-12-03

Found by field test 37: a live model wrote 59 sketches for the chips, displays and sensors, each in a style a real
sketch may use, and every one was run in the circuit and checked against what the real part does.

### Added
- **DS18B20: alarm search.** The alarm flag follows the last conversion against TH and TL, and the alarm search
  (0xEC, `sensors.hasAlarm()`) finds the sensor only while it is set.
- **ADS1115: the ALRT pin.** As *conversion ready* it pulses low for 8 µs after each conversion in the continuous
  mode and stays low after a single shot; as a comparator it works in the traditional and the window mode, latched
  or not, after 1, 2 or 4 conversions, in either polarity. Open drain: give it a pull-up.
- **Character LCDs can be read.** With RW wired to a pin (not to ground) a sketch reads the busy flag and the address
  counter, and reads the display's memory back; the module drives the data lines for it.
- **MCP4725: the stored value and the general call.** `setVoltage(code, true)` keeps the power-up value, and the
  I²C general call (reset 0x06, wake-up 0x09) brings the output back to it.
- **Built programs: input capture, the T1 counter, the analogue comparator.** Timer 1's capture input (pin 8 on an
  Uno; the capture pins of a Leonardo and a Mega) stamps edges with the counter and calls `ISR(TIMER1_CAPT_vect)`;
  the timer counts pulses from its T1 pin; the ATmega328P's comparator (`ACSR`, `ISR(ANALOG_COMP_vect)`, the 1.1 V
  reference, the ADC multiplexer, `ACIC`) looks at the circuit's voltages.

### Fixed
- **Short pulses on a pin of a board that runs its built program.** The pins were taken at the start of each slice
  of the program, so one in five of an ADS1115's 8 µs ready pulses never reached the interrupt. The pins are now
  taken at every step of the circuit while something listens.
- **ST7920 over hardware SPI.** U8g2 sends a whole frame at 1 MHz without a pause; the display dropped the bytes
  that came within 72 µs of the last one, which is right for the parallel bus only. The picture is whole now.
- **Sleep woken by a low level woke again at once.** After `detachInterrupt()` in the routine the request stayed
  pending and fired the moment the interrupt was attached again, with the button long released.

## [3.323.1] - 2026-12-03

### Fixed
- **DS18B20 under a built program: a reset while it converts.** A sketch that starts a conversion and comes back for
  the result later without waiting on the line (`sensors.setWaitForConversion(false)`, the usual `millis()` way) got
  "sensor not found" (−127 °C). The sensor answers the first falling edge after a conversion command as a read slot
  (a 0 while it converts) and then missed that this edge was the start of the master's reset pulse. It now sees the
  reset and answers with its presence pulse, as the real part does. Found by a live run of *Write from the circuit…*
  with a real model (field test 36).

## [3.323.0] - 2026-12-03

### Added
- **AI helper: Write from the circuit….** *AI ▾ → Write from the circuit…* in the Code tab reads the circuit on the
  board's pins and writes the whole sketch for it, with your own AI key. The model gets what *From circuit* finds
  by its fixed rules (what each part is and how it is switched, the modules with their libraries, addresses and
  sizes) and the starting sketch with a constant for every pin, keeps those, and writes the logic. Say what the
  circuit should do, or leave the box empty: then it works out from the parts what the circuit is for, or writes a
  sketch that tries every part in turn. With nothing wired it says so and asks nothing.

### Changed
- **The AI helper knows how the board runs.** For a board that runs its built program (the default for the AVR
  boards) the model is told that the real compiler builds the sketch and that libraries from the Arduino list
  work, and every answer with code (Write code, Change, Fix errors too) is built by that compiler before it is
  shown; one that does not build goes back once with the compiler's errors. Before, such answers were judged by
  the interpreter's check, which refused library code. Every request now also carries what the app recognised on
  the pins.

### Fixed
- **A net label called N1, N2 … was mixed up with an unnamed net** in what the AI helper, *From circuit* and
  *Pin names* are told: unnamed nets took those names too. They now take the next name that no label has.

## [3.322.0] - 2026-12-03

### Added
- **A board as another board's I²C device.** A board that runs its built program and calls `Wire.begin(8)` now
  answers at that address on its SDA and SCL pins: another board's `Wire.write()` reaches its `onReceive()`,
  `Wire.requestFrom()` gets what its `onRequest()` writes, and an address nobody has is not acknowledged. The
  ATmega boards do it with their I²C port, the ATtiny85 with its USI (ATTinyCore's Wire as a slave). The
  device's program runs on at once until it has answered each byte, as the real chip holds the clock low for that
  long. The master may be an ATmega board's I²C port or an ATtiny85's USI, which moves the lines edge by edge; the
  device's acknowledge pulls the wire low in the circuit. A device that is still starting up when the master
  first speaks does not answer, as on the bench (a Leonardo's USB start-up, an ATtiny85 at 1 MHz).
- **A Leonardo or a Micro as a USB keyboard and mouse.** What the Keyboard and Mouse libraries send is listed under
  the serial monitor, *As a USB keyboard and mouse*: the keys as a US keyboard types them, key combinations in
  brackets (`[Ctrl+C]`, `[F5]`), the mouse's steps added up, its clicks and its wheel.

### Changed
- **Built programs are 2 to 3 % smaller.** The linker now shortens the calls and jumps that reach their target (as
  `avr-gcc -mrelax`). The Adafruit SSD1306 example, 18 bytes too large for a Leonardo before, fits. The
  debugger's map of the lines is taken from the labels the linker moves with the code.
- **The PC817 optocoupler stays on after its LED goes dark when it was driven into saturation**, as the part does:
  about 45 µs with 8 mA in the LED and a 4.7 kΩ load, on top of its edges. Its edges at a small load still match
  the datasheet (4 µs and 3 µs into 100 Ω, about 30 µs and 20 µs into 10 kΩ), and the delay before the edge is
  now the datasheet's few microseconds. A serial line through it works up to about 9600 baud and no longer at
  115200.

## [3.321.0] - 2026-12-03

### Added
- **The pin planner reads the built program.** On a board that runs its built program the *Pins* panel takes what
  the sketch uses from the program itself: after a build the program runs dry for a moment in the emulated chip
  (its `delay()` calls passed over, its inputs changing) and every use of a pin is booked on the line of the sketch
  that led to it. The panel now lists a pin driven through a register (`DDRB |= _BV(5)`, a tested bit of `PIND`),
  a pin interrupt switched on in `EIMSK` or `PCMSK`, the converter's channel, a timer's output and the pins a
  library takes for itself, for every library that builds. What the reading of the sketch's text finds is added,
  and the status line says where the column comes from.
- **Notes from the built program under the editor**: the planner's conflicts (a servo's pin written with
  `analogWrite()`, a second job on a bus pin …), a pin name that the wiring contradicts, and a new one: the stack
  came within 64 bytes of the sketch's variables in the dry run, with the number.

## [3.320.0] - 2026-12-03

### Added
- **The ATtiny85 builds and runs its built program (exact AVR mode), by default like the other AVR chips.**
  *Build* compiles a sketch for the bare ATtiny85 with ATTinyCore 1.5.2, the core most people install for it in
  the Arduino IDE, for the 8 MHz or 1 MHz internal clock the part is set to, with the core's own Wire, SPI, Servo,
  SoftwareSerial, EEPROM and tinyNeoPixel. The chip is emulated with timer 0, timer 1 (the PWM of pins 1 and 4,
  `tone()`, Servo), the converter, EEPROM, watchdog, sleep, INT0 and the pin-change interrupt, and its USI: Wire
  and SPI move the pins bit by bit, so an I²C display or a 74HC595 is driven by real edges. `Serial` is the core's
  software port: what it sends on PB0 is read back from its bits for the monitor, what is typed is played on PB1,
  and another board's bytes on the wire are heard. A baud rate the core's timing loop cannot make (19200 at 1 MHz)
  comes out as on the chip, and the problems list says so. The debugger works as on the other boards.
  Field test 33 (28 sketches at 8 MHz, 27 at 1 MHz, in the app) found and fixed: jumps that wrap around the end
  of the 8 K flash (a program past 4 K did not start), the third reference bit of ADMUX and the temperature
  channel, and a 250 kHz PWM from the PLL on a 1 MHz chip.
- The chip has no bootloader: *Upload* says how to write the saved .hex with a programmer.

### Fixed
- The debugger had no lines to stop at when the sketch's first function was inlined everywhere it is called
  (a short helper above `setup()`): the linker drops such a function, and the note that names the sketch's file
  went with it.

## [3.319.0] - 2026-12-03

### Added
- **The Leonardo and the Micro run their built program (exact AVR mode), by default like the other AVR boards.**
  The ATmega32U4 is emulated with its ports, timers 0, 1 and 3, the 10-bit timer 4 (the PWM of pins 6 and 13, its
  overflow interrupt), the converter's twelve channels, USART1 (`Serial1` on pins 0 and 1), I²C, SPI, EEPROM,
  watchdog and sleep. `Serial` is the chip's own USB port: the simulation plays the computer, which resets the
  bus, gives the board an address, picks its configuration and opens the port a few milliseconds after the start,
  takes what the sketch prints and hands over what is typed in the monitor. The debugger works as on the other
  boards.

### Fixed
- **A logic chip on the SPI port's pins got nothing from a built program.** `SPI.transfer()` reached displays and
  the SPI parts, but a 74HC595 (or any logic chip) wired to the clock and data pins saw no edges, on every AVR
  board. The byte now goes out as real clock and data edges at the port's own rate when a logic chip listens.
- The manual still said that a chip's own serial port does not talk to a SoftwareSerial port; since 3.318.0 it
  does, both ways.

## [3.318.0] - 2026-12-03

### Added
- **A serial port's bytes are on the wire.** A hardware serial port (Serial, Serial1 …) of a board now plays every
  byte on its TX pin as a real frame at the port's baud rate: start bit, data bits, stop bit, and with the built
  program also the parity bit and the second stop bit the sketch asked for. An oscilloscope trace, the SPICE
  export's pin drive, an LED, a transistor, a gate or a transceiver on the line see them; the logic lane and the
  Serial decoder show the same edges. A TX pin with no wire costs no simulation time.
- **The RX pin reads its wire** where no other board's serial port drives it: a software serial port's pin, a level
  shifter, an optocoupler, an inverter pair. The receiver takes the start bit's fall and samples each bit in its
  middle at its own rate and frame; a byte without a stop bit or with a wrong parity bit is dropped, and the
  board's problems list says so once.

### Changed
- Between two boards wired TX to RX the line is no longer just high: it carries the frames (the bytes still
  arrive whole at the time the last stop bit ends).

## [3.317.0] - 2026-12-03

### Added
- **The debugger works on the built program (exact AVR mode).** Breakpoints, Pause, Step over, Step into, Step out,
  Variables and the watch list under *Run live* now work on a board that runs its built program. The build keeps
  the compiler's map of the program with it (where each line of the sketch starts, where each variable is kept;
  the program's bytes are the same with or without it): globals of every type (numbers, `float`, `bool`, `char`
  arrays, arrays, structs, enums, `String`), the parameters and locals the compiler keeps where the program
  stands, and the chain of calls read from the chip's stack.

### Changed
- A board with breakpoints no longer goes to the interpreter: it stops in its built program. A program built
  before this version is built once more at the next run from the Code tab, to get its map.

## [3.316.0] - 2026-12-03

### Changed
- **Arduino boards run their built program by default.** A UNO R3, Nano, Pro Mini, Mega 2560 or bare ATmega328P
  now runs the program the compiler builds from its sketch (exact AVR mode) unless *Simulation runs: The sketch
  (interpreter)* is chosen for it in the Code tab. *View ▾ → Settings… → Arduino boards run their built program*
  turns the default off for every board with no choice of its own.
- The interpreter stands in, with a note, where the program cannot run: no program built yet (*Run sketch* or
  *Run live* in the Code tab builds it), a program older than the sketch in a run not started from the Code
  tab, and when the compiler cannot be fetched. A board no longer stops with "there is no program yet".
- **Breakpoints work on a board in exact mode**: a board with breakpoints runs its sketch in the interpreter,
  where the debugger is, and its built program again when the breakpoints are off.

## [3.315.0] - 2026-12-03

### Added
- **Exact AVR mode: the simulation runs the built program.** *Simulation runs* in the Code tab chooses, per board,
  between *The sketch (interpreter)* and *The built program (exact AVR)*. In exact mode the program the build made,
  the bytes a real board gets, runs in an emulator of the chip (avr8js 0.21.1, MIT licence) inside the circuit's
  simulation: every instruction with its real cycle count, and the chip's own timers, interrupts, ADC, serial ports,
  I2C and SPI hardware, EEPROM, watchdog and sleep modes. So every library that builds also runs, and code that
  writes registers, `ISR()` routines and assembler work as on the board. For the UNO R3, Nano, Pro Mini (5 V and
  3.3 V), the bare ATmega328P and the Mega 2560.
- The circuit sees the emulated chip as it sees an interpreted sketch: pins through their output resistance,
  pull-ups and thresholds, `analogRead()` of the voltage at the conversion, PWM edges from the timers, the Serial
  monitor, logic traces, the bus decoder, the displays and chips on I2C, SPI and 1-Wire, supply and sleep current.
  The DC operating point runs the program to the first `delay()` of `loop()`.
- ▶ Run sketch and ▶ Run live build the program first when the sketch or its libraries changed; a failed build
  opens the Build pane with the errors. The program is kept with the board in the circuit's file (a share link
  leaves it out). Other analyses say so when the board ran a program from before the sketch's last change.

### Fixed
- A DS18B20 read by a sketch's own 1-Wire code (no library) returned all ones in a circuit: the chip's model took
  the end of its own answer for the start of the next slot.
- The PCF8574 of an LCD's I2C backpack can be read back, as the real chip can: a 0 written reads 0, a pin let go
  reads high but for P3, which the backlight transistor holds low. The hd44780 library finds the backpack's address
  and wiring by such reads (`hd44780_I2Cexp lcd;` with nothing set).

### Notes
- Exact mode has no debugger (pause, steps, breakpoints and variables work with the interpreted sketch), and a run
  takes about as long as the time it covers. A pin written reaches the circuit at its exact time; a pin read is the
  circuit within 2 µs while the program watches pins and within 20 µs while it polls; a pin's interrupt comes
  within 10 µs of its edge. The Leonardo, Micro, ATtiny85, ESP32, ESP8266, Pico and UNO R4 always
  run the interpreted sketch.

## [3.314.0] - 2026-12-03

### Added
- **Boards in the KiCad export.** A microcontroller board goes out under KiCad's own symbol and footprint names
  where KiCad's libraries have it: the Nano as `MCU_Module:Arduino_Nano_v3.x` on `Module:Arduino_Nano`, the D1 mini
  as `WeMos_D1_mini`, the ESP32-WROOM-32E as `RF_Module:ESP32-WROOM-32E`, the bare ATmega328P and ATtiny85 on
  `Package_DIP`'s DIP-28 and DIP-8, with KiCad's pad numbers and the footprint's origin at pad 1, so KiCad's own
  symbol, footprint and 3D model take their place with Update from Library. The UNO and the Leonardo take KiCad's
  symbol names and keep the app's footprint (KiCad's is drawn for a board mounted face down). Each board's sketch is
  in the ZIP as `sketches/A1/A1.ino`. KiCad 7.0.11 opens all of it: its netlist joins the pads the board joins.
- **KiCad's boards open as boards.** A KiCad project with an Arduino UNO, Leonardo, Nano, a Wemos D1 mini, an
  ESP32-WROOM-32 module, an ATmega328P or an ATtiny85 from KiCad's own libraries opens with the app's board in the
  symbol's place, each wired pin joined to KiCad's wire by a net label, and the app's own footprint on the board:
  paste a sketch and it runs.
- **Boards in the SPICE export.** SPICE cannot run a sketch, so each wired pin is written as what it did in the last
  Analyze ▾ Transient run: an output as a PWL source of its level behind its output resistance, fed from the
  board's supply; an input as its load; a pin that is each in turn (an open-drain line) with its conductance as a
  PWL source too. The board's USB supply, regulators, reset pull-up and protection diodes are in the netlist, and
  the `.tran` line runs over the same time in steps short enough for ngspice to keep every edge. With no transient
  run, or after a change to the circuit, the pins are as after `setup()` (a PWM pin as its square wave). A comment
  at the board and a line above the netlist say which. Before, a board's pins were left open. Field test 27:
  twelve circuits run in ngspice and follow the app's transient within 25 mV on every net.

### Fixed
- A board's footprint exported to KiCad had a trailing underscore in its name (`ARDUINO-UNO_`) and came back from
  KiCad as a foreign footprint; a board's pins in the exported symbol were named by whole sentences of advice.

## [3.313.0] - 2026-12-03

### Added
- **A debugger for sketches under Run live.** Click a line's number beside the editor (or press F9) for a
  breakpoint: the sketch stops before that line, the line is marked, and the circuit's time stands with it. The bar
  under the editor has Pause / Continue (F8), Step over (F10), Step into (F11) and Step out (Shift+F11); Pause stops
  in the middle of a `delay()` too. Variables opens the list in the serial monitor's column: the names in reach where
  the sketch stands, the globals, the chain of calls, and a watch list of your own (`count`, `buf[2]`, `pt.x`,
  `readings[i]`) whose values also follow the sketch while it runs. A value a step changed is marked. The circuit is
  worked out a millisecond past each stop, so an LED the last line lit shows on the sheet. Breakpoints stay with
  their lines while the sketch is edited; each board has its own, and a board that stops comes to the front.
  The debugger stops at lines of the sketch, not inside libraries or interrupt routines. Field test 26.

### Fixed
- `Wire.write("text")` stopped a run with an engine error (the Wire library's master_writer example): the text's
  bytes are sent now.

## [3.312.0] - 2026-12-03

### Added
- **Upload for the Mega 2560, the Leonardo and the Micro.** The Build pane's Upload now speaks the Mega's own
  bootloader (STK500v2: framed messages, addresses past 64 k, every page written in order and read back) and the
  bootloader of the Leonardo and the Micro (AVR109). A Leonardo or a Micro is restarted into its bootloader by
  opening its port at 1200 baud, as the Arduino IDE does; the bootloader is another USB port, so the first time
  the Upload button turns into **Choose bootloader port…** and the browser asks once more. It remembers the port:
  later uploads go through without the second question. A board that does not go to its bootloader is told the
  way out (two quick presses of reset).

### Changed
- The line "Upload speaks the bootloader of the UNO, the Nano and the Pro Mini so far" is gone: every board Build
  compiles for can be uploaded to.

## [3.311.0] - 2026-12-03

### Added
- **Arduino libraries for Build.** A header the sketch includes and no library of it has (`#include <DHT.h>`) is looked
  up in the Arduino library list (the Library Manager's), its library fetched from `downloads.arduino.cc`, checked
  against the list's checksum, compiled in the browser and linked; a library it needs in turn comes the same way. The
  pane says what was added and for which header. The libraries and their versions are kept with the board in the
  circuit's file; their compiled files are kept by the browser.
- **Libraries** in the Build pane: this sketch's libraries with *Remove* and *Update to …*, and a search of the Arduino
  list (about 8,000 libraries for AVR boards) with *Add*. The fetching for a missing header can be switched off.
- A library's C files and assembly files build too (the compiler in the browser is a C++ compiler: C is read as C++
  with C's names kept; assembly goes through the preprocessor to the assembler). C that C++ refuses is an error that
  says so.
- HID from the Arduino core is built in, so the Keyboard and Mouse libraries build for a Leonardo or Micro.

### Fixed
- Build stopped ("memory access out of bounds") on a sketch with a very large header (U8g2): the compiler's stack is
  32 MB now.
- `__builtin_avr_sei()`, `_cli()`, `_wdr()` and `_sleep()` stopped the compiler in the browser; they are given as
  their one instruction.

## [3.310.0] - 2026-12-03

### Added
- **Build for the real board.** *Build* in the Code tab compiles the sketch with `avr-gcc` 7.3.0, the compiler the
  Arduino IDE uses, and links it with the Arduino AVR core 1.8.7, here in the browser (WebAssembly, in a worker). The
  pane shows the program's size against the board's flash and the variables against the chip's memory, or the
  compiler's errors with their lines (a click goes to the line). For the UNO R3, Nano, Pro Mini, Mega 2560, Leonardo,
  Micro and the bare ATmega328P. Wire, SPI, EEPROM, SoftwareSerial, Servo, LiquidCrystal and Stepper are built in.
  The compiler (about 21 MB) is fetched on the first build and kept by the browser.
- **Save .hex**: the built program as an Intel HEX file.
- **Upload…** writes the program to a UNO R3, Nano or Pro Mini on a USB port (Web Serial, Chrome and Edge): reset,
  the chip's signature checked against the sheet's board, pages written and read back; the Nano's old bootloader
  (57600 baud) is a tick box.
- `scripts/avr-toolchain.mjs` makes the `avr/` folder (the compiler, the C library, the cores and libraries per
  board); `avr/README.md` lists what it holds and the licences.

## [3.309.0] - 2026-12-02

### Added
- **WiFi on a made-up network.** On the ESP32 and ESP8266 boards `WiFi.begin()` joins a simulated network with any
  name and password (the board is at 192.168.1.50), and `WiFi.softAP()` makes the board its own access point at
  192.168.4.1. `WebServer` / `ESP8266WebServer` (`on()`, `onNotFound()`, `handleClient()`, `send()`, `send_P()`,
  `sendContent()`, `sendHeader()`, `arg()`, `hasArg()`, `pathArg()` with `UriBraces`, `UriGlob`, `UriRegex`) and the
  bare `WiFiServer` with its `WiFiClient` run as written, `MDNS` takes its name. There is no Internet behind the
  network. With WiFi on the board takes its radio's current too.
- **Web page** in the Code tab, beside Plotter: the page the sketch's server gives, shown as a browser would. After
  *Run sketch* it is the first page (the run asks for `/` itself); with *Run live* the page's links, buttons and
  forms ask the sketch, redirects and pages that reload themselves are followed, and the page's own scripts reach
  the sketch with `fetch()` and `XMLHttpRequest`. An address field opens any other page; each answer shows its
  time, status, type and size. A request the sketch never takes up fails after 5 s with the reason.
  A page's script that asks while the circuit is not running gets no answer (and no error), as with a board that
  is switched off.
- **Pages in test scripts:** `at 2 s: open /led/on`, `post /name "n=amp"`, and `expect page "LED is ON"`.
- **In sketches:** raw strings (`R"rawliteral( … )rawliteral"`), lambdas without arguments (`[]() { … }`) and
  function names as arguments of a library's methods, `PROGMEM` after an array's name, `StreamString`, `rand()`,
  `String.printf()`, and the ESP32's `log_e()` family.
- **Examples:** *ESP32: a web page that switches the lamp*, *ESP32: its own network, a page that reads a pin*,
  *ESP8266: a web page that switches the lamp*.

### Changed
- `#include <WiFi.h>` on an ESP board no longer brings the note that WiFi does nothing; `HTTPClient` and `WiFiUDP`
  still answer 0 and say so.

## [3.308.0] - 2026-12-02

### Added
- **Sleep modes.** A sketch can put its chip to sleep. AVR boards and bare chips: `<avr/sleep.h>` (`set_sleep_mode()`,
  `sleep_enable()`, `sleep_cpu()`, `sleep_mode()`, `sleep_bod_disable()`), the watchdog of `<avr/wdt.h>` as a reset or
  as an alarm clock (`WDTCSR`/`WDTCR` with `WDIE`, `ISR(WDT_vect)`), the registers `SMCR`, `MCUSR`, `ADCSRA`, `PRR`,
  and the LowPower library. Interrupts, pin changes and the watchdog wake the chip; `millis()` and the timers stand
  still in every sleep but idle, as on the real chip. ESP32: timer, ext0 and ext1 wake-up sources, light sleep, and
  deep sleep that starts the sketch again with its `RTC_DATA_ATTR` variables kept and the wake-up cause readable.
  ESP8266: `ESP.deepSleep()`, which wakes only with D0 joined to RST. A watchdog reset restarts the sketch and sets
  `WDRF` in `MCUSR`.
- **The chip's current asleep.** In the Transient run the board's supply current follows the sketch: the datasheet's
  typical figure for the sleep mode, plus the watchdog, the brown-out detector and the converter when they are left
  on, plus what the board's regulator, USB chip and lamp take whatever the chip does.
- **Battery life.** After a run of a sketch that sleeps, the Serial monitor gives the share of the time asleep, the
  board's current asleep, awake and on average, and for each battery of the circuit its average current over whole
  sleep-and-wake cycles and how long its charge lasts. A note says so when the converter was left on in sleep, when
  nothing is set to wake the chip, and when an ESP8266's D0 is not joined to RST.
- **Batteries:** a CR2032 coin cell, 2 and 3 AAA, 3 AA, a 1000 mAh LiPo.
- **Examples:** *Sleep: wake by the watchdog, battery life*, *ATtiny85: blink from a coin cell, asleep between*,
  *ESP32: deep sleep, wake by its timer*, *ESP8266: deep sleep (D0 joined to RST)*.

### Changed
- The Arduino Nano takes 22 mA and the Pro Mini 5 V 16 mA at rest (they stood at the UNO's 45 mA). The Pro Mini's
  and the D1 mini's regulators take their own small currents (0.1 mA and 50 µA) instead of 5 mA, and so does the 3.3 V
  regulator of the UNO, Nano and their kin (0.1 mA instead of 6 mA).
- A board's regulators have their output capacitor, so a Transient run that starts from zero brings the board's
  supply up in time instead of asking the solver for a jump (two amplifier-control examples did not start from zero
  once the boards' currents changed).
- Code tab: when a sketch prints nothing, the Serial monitor's note takes the monitor's empty room, so a long note
  is not cut off.

## [3.307.0] - 2026-12-02

### Added
- **Bare chips: ATmega328P and ATtiny85.** The *Microcontroller boards* group has the two chips in their DIP
  cases, with nothing around them: no regulator, no USB, no LED. Each has two entries by clock and supply
  (ATmega328P: 16 MHz crystal at 5 V, 8 MHz internal at 3.3 V; ATtiny85: 8 MHz internal at 5 V, 1 MHz internal
  at 3 V). The drawing shows every pin with its number on the case; VCC is fed by the circuit, and the Checks
  say when the supply is outside what the chip stands at its clock (16 MHz wants 3.8 V).
- **Crystal** in the *Passive* group (4 to 20 MHz in HC-49S, a 32.768 kHz watch crystal), with footprints and 3D
  bodies. The ATmega328P's 16 MHz entry has XTAL1 and XTAL2: without a crystal between them the sketch does not
  start and the serial monitor says why; a crystal of another frequency runs with a warning about the times.
- **The ATtiny85 in sketches**, with ATTinyCore's numbers (pin n is PBn): PWM near 490 Hz on PB0, PB1 and PB4,
  analogRead on A1 to A3, INT0 on PB2, Serial as the core's software port (TX on PB0), Wire on PB0 and PB2,
  512 bytes of EEPROM. Its registers run: PORTB, DDRB, PINB, timer 0, its own timer 1 (TCCR1, GTCCR, OCR1A to
  OCR1C), TIMSK, GIMSK, PCMSK, MCUCR, with ISR(PCINT0_vect), ISR(INT0_vect) and the timer vectors (TIM1_… or
  TIMER1_…). What the chip lacks (pin 13, port D, timer 2) is refused with the reason.
- The chips on the board: DIP-28 and DIP-8 footprints with every pad named by its pin, in the parts list as
  ATMEGA328P-PU and ATTINY85-20PU. AVCC left open gets a warning.

### Fixed
- What a sketch printed before a reset stayed out of the serial monitor after the run; the monitor now keeps it.

## [3.306.0] - 2026-12-02

### Added
- **Ready-made modules for a board.** *Module…* in the Code tab adds one of the little boards the shops sell, drawn
  from its real parts: a relay board with an optocoupler (active LOW), a MOSFET switch, a push button with its
  pull-up, a traffic light, a joystick, a rotary encoder, a 0 to 25 V voltage sensor, a thermistor, an active buzzer
  behind a PNP transistor, and the LCD keypad shield. The window shows the module's drawing, how a sketch uses it and
  a table of its pins with the board pin each would take: free pins that fit (PWM for a gate, analogue inputs for a
  joystick, an interrupt pin for an encoder's clock), best first, yours to change. *Place on the sheet* puts it down
  as a block that is already wired: its connectors and short connectors on the board's pins carry the same names
  (`RELAY`, `JOY_X`, `LCD_RS`). *Write the pin names* then writes the constants into the sketch. A shield takes its
  own pins and says which one is in the way.

### Fixed
- *From circuit* and the pin planner took every sheet connector's name for a supply, so parts wired to a pin through
  a connector were not seen. Only names that are supplies (5V, 3V3, VCC, +12V) count as one now.

## [3.305.0] - 2026-12-02

### Changed
- **Run live keeps closer to the clock.** A live run takes each edge of a board's pin (5 to 20 ns) in one step, starts
  the step after it as after any other corner and lets it grow fourfold where the error allows, accepts a first solver
  pass that is already within the tolerance, and records the plain parts' currents with less work. Of 146 saved
  Arduino and ESP32 circuits, 23 ran below 0.9 of real time and 11 do now; PWM circuits gain most (an ESP32's LEDC
  fade 0.10 → 0.86 of real time, a Pico's fade 0.03 → 0.25, two pins at 20 kHz 0.04 → 0.22, a stepper driver
  0.25 → 0.89). What the circuit does between the edges is unchanged: over ten circuits a net's mean voltage differs
  from the measured run's by 2.2 mV at most. *▶ Run sketch*, test scripts and all other analyses work every edge
  out as before; their results are bit for bit the same.

## [3.304.0] - 2026-12-02

### Added
- **Test scripts for a board and its circuit.** *Test script* in the Code tab opens a script in place of the serial
  monitor: what a hand would do on the bench and what should follow, a step a line. Times: `at 2 s:`,
  `by 5 s:` (at some time up to then), `after 0.2 s:` and `within 0.1 s:` (from the step before). Steps:
  `press SB1 for 0.2 s`, `release`, a remote control's key (`press A2 POWER`), `set SA1 on`, `set RP1 to 80 %`,
  `turn SE1 2 right`, `send "start"`. Checks: a relay `on`/`off`, an LED or a buzzer `lit`/`dark` (its current
  over 20 ms, so PWM counts), a pin or a net `high`/`low`, any expression the Transient tab plots against a
  value (`expect V(OUT) > 2.5 V`, `= 3.3 V ± 0.1`), and text on Serial. *▶ Run test* runs one Transient as long
  as the script's last time with the steps done on the way, then gives a verdict a line; a failed check says
  what was there and from when it would have been right. A line that cannot be read or names a part that
  is not on the sheet is listed before anything runs. The script is kept with the board in the file;
  *Write a starter* writes a first one from the circuit. A click on a verdict shows that moment in the
  Transient tab (`mcu-test.js`).
- The engine's transient takes things done to the circuit on the way (`opts.events`: a resistor's new value,
  an encoder's turn, a remote's key, text typed to a board), each a corner the run lands on, as Run live
  does from the sheet; and its record has the state of each relay, 555 and glow lamp over the run (`latch`).

## [3.303.0] - 2026-12-02

### Added
- **Serial plotter in the Code tab.** *Plotter* in the serial monitor's head draws the numbers a sketch prints
  as curves over the run's time, in place of the text. Lines are read the way the Arduino IDE's plotter reads
  them (`512`, `512,300` with commas, tabs, semicolons or spaces, `Temp:23.5,Hum:40`) and the way sketches
  print without a plotter in mind (`T=23.5 H=40`, `Temperature: 23.50 *C` with its unit, a first line of names
  in front of plain columns). Sentences and hex addresses are left out and counted;
  `nan` and `inf` break the curve. The legend shows each curve's last value and hides a curve at a click (the
  scale then fits the others); the pointer, or the arrow keys on the focused chart, read out every curve at
  a point; the view can be the whole run or its last 10 s or 2 s; *Copy numbers* copies the table as CSV.
  Under *Run live* the curves grow as the board runs. A sketch that prints no numbers gets a note saying so,
  with the formats that plot (`serial-plot.js`).

## [3.302.0] - 2026-12-02

### Added
- **Logic analyser decode in the Transient tab.** *+ Decode…* reads lanes as a bus: I²C (start, address with
  R or W, every byte, stop; an address nobody answers and a refused byte are marked), SPI (modes 0 to 3, a CS
  line to frame the bytes, either bit order, so `shiftOut` too), serial text line by line (the baud rate
  found from the shortest pulse when not given) and 1-Wire (reset and presence, the commands by name, a
  DS18B20's temperature from its scratchpad). The buses a board's sketch uses in the run are offered ready
  with their pins; any other lines (a pin, a logic net, a net by its voltage) can be picked by hand. Each
  decoder draws its lines and what it read under the panes and lists the transfers; a click on a row zooms
  to it, *CSV* saves the list (`logic-decode.js`).
- A board's pins are recorded edge by edge inside a library's transfer (Wire, SPI, OneWire, a display's
  update), at the bus's own speed and with the level the line really has while the board lets it go (a
  chip's ACK, the data it returns, a 1-Wire presence pulse); a hardware Serial port's TX line carries the
  bytes printed, at its baud rate. Before, a transfer was a single point on the pin's logic trace.

### Fixed
- A board listening to another board's Serial had a printed line the instant it was printed. It now gets
  it when the line's last stop bit is through the wire (ten bits a character at the port's baud rate), so
  an answer no longer starts before the question has arrived. Found by decoding both lines in the circuits test.

### Changed
- The logic pane draws a logic net or a board's pin from its own record, every edge at its exact time
  (it was sampled at the run's time points), and edges too close to tell apart as one full-height stroke.
- The time axis of the Transient charts gets the decimals a deep zoom needs (50.02 ms, 50.04 ms… instead
  of 50 ms on every line).

## [3.301.0] - 2026-12-02

### Changed
- **Thermal map: no heatsink is ever assumed.** A TO-220, TO-247 or similar case over 2 W with no Cooling or Heat
  path set was put on a 1.5 °C/W heatsink; it is now in free air, as drawn, so a part that needs a heatsink shows
  hot and the check list says it is over its limit (example 04's VT1: junction about 200 °C). *Auto* in the Heat path
  now means the schematic's Cooling, else free air. The *On an assumed heatsink* line and the free-air card row are gone.

## [3.300.0] - 2026-12-02

### Added

- **Sketch from the circuit** in the Code tab (*From circuit*): a sketch
  written for what is wired to the board. Every wired pin gets a constant
  (named after its net, else after the part: `LED`, `BUTTON`, `RELAY`) and
  the right `pinMode`; modules get their libraries and objects (Servo,
  IRremote, LiquidCrystal and LiquidCrystal_I2C, the Adafruit OLED and Nokia
  displays, L298N, Stepper, AccelStepper, OneWire with DallasTemperature,
  INA219, ADS1115, MCP4725, and helpers for the PT2258, PGA2311, MCP4131
  and 74HC595); the outputs start switched off and `loop()` prints what the
  inputs read, so a first run shows that the wiring works. The active level
  of an LED or of a transistor stage (NPN, PNP, MOSFET, two stages, a
  follower), a button's pull-up or pull-down, an NTC divider's values and
  the bus chips' addresses are taken from the wiring. What does not fit is
  said in `// NOTE:` lines at the top (a button that needs a pull-down, an
  output on an input-only pin, I²C on the wrong pins, no 4.7 kΩ on a 1-Wire
  line). The sketch that was there comes back with one press. Fixed rules,
  no AI: the same circuit always gives the same sketch. On an AVR board an
  analogue input on a digital pin is written by its A name (pin 4 of a
  Leonardo is `A6`), since `analogRead(4)` would read A4.

### Fixed

- A sketch that calls `Wire.begin(SDA, SCL)` on an ESP32 and then starts an
  SSD1306 or SH1106 display kept the display on the default I²C pins in the
  simulation: the display's `begin()` started the bus again. It now leaves a
  bus that is already running on its pins, as the real library does.

## [3.299.0] - 2026-12-02

### Added

- **Pin planner** in the Code tab (*Pins*): every pin of the board with what it
  can do (PWM and its timer, analogue input, interrupt, I²C, SPI, serial,
  strapping), what the circuit wires to it and what the sketch uses it for. The
  uses come from a dry run of the sketch with made-up inputs, so a pin number
  worked out in the code is found too; the dry run also takes each `if` the way
  it never went, so code that waits for a remote's key or a byte on Serial
  counts as well.
- Conflicts the planner reports, also as notes under the editor and as a count
  on the button: `analogWrite()` on a pin whose timer the Servo library,
  `tone()` or IRremote takes (UNO, Nano, Pro Mini, Mega, Leonardo, Micro), a
  timer's registers set by hand, `analogRead()` on the ESP32's ADC2 in a sketch
  with Wi-Fi, an output or a pull-up asked of an input-only pin, a second job on
  an I²C, SPI or serial pin, a wired strapping pin, a pin the sketch uses with
  nothing wired to it, a wired pin the sketch never touches.
- *Find a free pin for* a digital output or input, PWM, an analogue input, an
  interrupt, a DAC or I²C: the pins that are neither wired nor used, the plain
  ones first and those with a catch after them; a click writes the pin at the
  caret in the sketch.

## [3.298.0] - 2026-12-02

### Changed
- **Thermal map: a valve's glass by its hottest band.** The bulb was one node, so the map showed the glass's
  mean (a 12AX7 at 2 W read 53 °C). The electrodes radiate mostly onto the band of glass facing the plate and
  glass conducts poorly, so that band runs well above the mean: the map now colours the bulb by it, and the card
  gives the band, the mean and the base and top (12AX7 at 2 W about 70 °C at the plate, EL84 at 17 W about
  215 °C against its 250 °C datasheet limit). Heat to the board and the air is unchanged.
- **Thermal map: an assumed heatsink is said.** A TO-220 or similar over 2 W with no heatsink set is still put
  on a 1.5 °C/W heatsink, but the summary now lists such parts in amber (*On an assumed heatsink*), the card
  gives what the part would reach in free air, and the check list gets a note when that is over its limit.

## [3.297.0] - 2026-12-02

### Added
- **Amplifier-control projects in the gallery** (File ▾ → Gallery…, group *Amplifier control with Arduino*): five
  finished circuits on an Arduino Nano, the app's own designs, each with its sketch, notes on the sheet that say what
  to watch, and a routed board. Open one, then *Analyze ▾ → Code* → *▶ Run sketch* or *▶ Run live*.
  - **Soft start and speaker protection**: a relay bridges the mains inrush limiter 2 s after switch-on, a second one
    connects the speaker 1.5 s later and opens it for good when the amplifier's output carries more than 2 V of DC
    for 100 ms (0.15 s after 20 V of DC appears in the run).
  - **Bias monitor with a display**: the cathode currents of two output valves over 10 Ω resistors, read against the
    1.1 V reference (0.1 mA a step) and shown on an I²C LCD, with a warning when one leaves 45 to 70 mA or the two
    differ by more than 10 %.
  - **Fan control by temperature**: an NTC bead on the heatsink and a 12 V fan on a MOSFET: off below 35 °C, 30 %
    from 40 °C with a starting kick, full on at 65 °C, the board's LED from 80 °C.
  - **Motorised volume pot with a remote**: an IR receiver, an L298N and a motorised stereo pot: + and − on the
    handset turn the knob for as long as they are held, EQ mutes with a relay that also keeps the outputs shorted
    while the board starts.
  - **Relay input selector with an encoder**: three stereo inputs on signal relays, break before make, a press of
    the knob mutes, and the EEPROM keeps the input for the next start.
- DC motor: an **80 mm 12 V case fan** in the motor list (0.12 A, 2600 turns a minute).

### Changed
- A **relay's** designator and value are drawn beside its contacts, and a **microcontroller board's** over its top
  left corner: above a relay they sat across the coil's and the contacts' wires, and beside a board across the wires
  and labels of its analogue pins.
- Checks: a changeover contact's unused throw may stay open when its pole and its other throw are wired (a relay
  used as a plain on/off contact is no longer named under *Unconnected pins*).

### Fixed
- Board: **Design from scratch** laid out nothing ("no layout fitted the board") on any board with a
  microcontroller board or a display among its parts: the worker that lays out the boards did not know those parts.

## [3.296.0] - 2026-12-02

### Added
- **DC motors, the L298N driver and a motorised pot** (palette group Sensors & actuators):
  - **DC motor**: the yellow TT gear motor (3–6 V), N20 6 V, a 130-size toy motor, JGA25-370 12 V and RS-385 12 V.
    In the circuit it is its winding in series with its own voltage, which grows with the speed, so the starting
    current, coasting, braking, a turn-round at full speed and PWM all come out of the run; friction keeps it still
    on very short pulses. **Load on the shaft** slows it and raises its current. The mark on its rim turns in Run
    live; the inspector shows speed (output shaft and motor), voltage, current now, at most and stalled, and turns.
  - **L298N motor driver** module: two full bridges with about 1.2 V and 0.9 Ω left in each, forward, backward,
    **brake** (both inputs the same) and **coast** (enable low), enable jumpers for pins left unwired, PWM on the
    enable pin or on an input, and the **5 V regulator jumper** (on: the module makes 5 V from 7 to 12 V and can
    feed the board; off: feed its 5V pin). It also runs a two-coil stepper with the `Stepper` library. The
    inspector shows the supply, the logic's 5 V and what each bridge does.
  - **Motorised potentiometer** (Alps RK168 and the like), one or two tracks, audio or linear: its 4.5 V motor
    takes the knob from end to end in 10 s, the wipers move in the drawing and in the circuit, and the clutch
    slips at an end stop.
  - The `L298N` library (Andrea Lombardo's: `setSpeed`, `forward`, `backward`, `run`, `stop`, `reset`,
    `forwardFor`, `backwardFor`, `runFor`, `isMoving`, `getDirection`, `getSpeed`, `L298N::FORWARD`…) is built in.
  - Example sketches **L298N: a DC motor both ways, speed by PWM** and **Motorised pot: the volume knob to a set
    place** in the Code window.
  - **Checks** name a bridge carrying over 2 A (or over 2.5 A for an instant, as at a turn-round at full speed), a motor supply too low for the module's regulator or over 35 V,
    the regulator's jumper left on over 12 V, logic without its 5 V, and a motor with more than one and a half
    times its voltage across it. A motor straight on a board's pin shows as the pin's overload.
  - On the board: a DC motor on a two-way screw terminal or wired from the panel; the module and the pot are
    wired from the panel. Bill of materials and SPICE export notes for all three.
- Not simulated: the winding's inductance (so no current ripple under PWM and no spikes), the bridge's heat, the
  load's own inertia.

### Fixed
- A Transient run with a sketch could stall, its steps shrinking to nothing, when a chip switched an output that
  drives a large capacitance many times a second (PWM): the step that follows such a switch now starts afresh.

## [3.295.0] - 2026-12-02

### Added
- **Stepper motors** (palette group Sensors & actuators):
  - **Stepper motor**: the 28BYJ-48 geared motor (5 V and 12 V, five wires, 2048 steps a turn) and NEMA 17 motors
    (17HS4401 1.7 A, 17HS4023 0.7 A, 42BYGHW208 12 V). Its coils are resistors in the circuit; the rotor follows the
    field their currents make within the motor's top speed and acceleration, so steps asked faster than it can
    follow are **lost** and counted. The mark in the drawing turns with the rotor in Run live and stands where a
    Transient run left it. The inspector shows its position in steps and degrees, whether it turns or holds, the
    coils' current and the steps lost.
  - **ULN2003 driver board**, the one sold with the 28BYJ-48: four switches to ground with their diodes.
  - **Stepper driver** module, **A4988** or **DRV8825** (Pololu's 16 pins): STEP and DIR, step sizes to 1/16 or
    1/32 by MS1–MS3 (M0–M2), a **Current limit** held in the coils whatever the motor supply, RST, SLP and EN as
    the modules have them. The inspector shows the motor supply, the step size, the steps taken, the coils'
    currents and why the outputs are off.
  - The `Stepper` library (`setSpeed`, `step`, with the library's own pin order) and `AccelStepper` (a port of
    1.64: `DRIVER`, `FULL2WIRE`, `FULL4WIRE`, `HALF4WIRE`; `moveTo`, `move`, `run`, `runSpeed`, `runToPosition`,
    `runToNewPosition`, `stop`, `setMaxSpeed`, `setAcceleration`, `setSpeed`, `setEnablePin`, `setPinsInverted`,
    `setMinPulseWidth` and the rest) are built in. Scoped names such as `AccelStepper::DRIVER` compile; an unknown
    one is named with those the library has.
  - Example sketches **Stepper motor 28BYJ-48: a turn there and back** and **A4988 driver: a NEMA 17 with ramps
    (AccelStepper)** in the Code window.
  - **Checks** name a motor that lost steps (with the speed it can follow), coils switched in the wrong order (the
    28BYJ-48 written `Stepper(2048, 8, 9, 10, 11)` only buzzes: the cure is in the message), a coil over its rated
    current, a motor that ran on past its place when stopped at once, a driver that is not powered, asleep, held
    in reset or disabled, a coil missing between a pair of outputs, and STEP pulses too short to count.
  - On the board: the driver module on two rows of eight pins or wired from the panel; the motor's lead and the
    ULN2003 board's wires on a pin header. Bill of materials and SPICE export notes for all three.
- Not simulated: the coils' inductance, the load's torque, resonance, the drivers' chopping and heat; the speeds
  are those of a free shaft.

## [3.294.0] - 2026-12-02

### Added
- **ACS712 current sensor** (palette group Sensors & actuators; ±5 A, ±20 A and ±30 A): the blue Hall-effect module.
  The current runs from IP+ to IP− through 1.2 mΩ, isolated from the rest; OUT is half the supply plus 185, 100 or
  66 mV for each ampere, in both directions, for DC and AC. Middle and sensitivity follow the supply (ratiometric),
  the output stops 0.3 V from the rails past the range, and the chip's 1.7 kΩ with the **Filter capacitor** sets the
  bandwidth. **Zero error** shifts the middle as a real part's is off.
  - The inspector shows the supply, the current and the output with its zero, and says when the supply is too low
    for it or the current is over its range.
  - Example sketch **ACS712: measure a current** in the Code window.
  - The two libraries called `ACS712.h` are built in; the constructor tells which a sketch means. Rob Tillaart's:
    `ACS712 ACS(A0, 5.0, 1023, 185)`, `autoMidPoint`, `autoMidPointDC`, `mA_DC`, `mA_AC`, `mA_AC_sampling`,
    `mA_peak2peak`, `detectFrequency`, the midpoint, form factor and noise calls. rkoptev's:
    `ACS712 sensor(ACS712_05B, A0)`, `calibrate`, `getCurrentDC`, `getCurrentAC`, `setZeroPoint`, `setSensitivity`.
    Their sampling loops are the libraries' own.
  - **Checks** name a sensor whose supply is outside 4.5 to 5.5 V and one whose current's peak is over its range.
- Sketches: `__FILE__`, `__DATE__`, `__TIME__` and `__LINE__`, and the libraries' version texts
  (`ACS712_LIB_VERSION`, `VERSION_IRREMOTE`); they join the texts beside them, so IRremote's and other examples'
  banner lines (`F("START " __FILE__ " from " __DATE__)`) now compile.

### Changed
- `"text" + number` in a sketch is no longer refused: C++ compiles it (it moves along the text and does not join
  the two), so it runs here as on a board, with a note that says what it does and to write `String("text") + number`.
- A changeover switch flipped under **Run live** now changes over in the running circuit; before, the run stopped
  as if the circuit had been redrawn.

### Fixed
- `round()` of anything but a constant stopped a sketch with "v_… is not defined" (since 3.275.0).
  - On the board: the module's footprint (two screw terminals, a 3-pin header) or wired from the panel; a line in
    the bill of materials; its output counts as a driven pin in the electrical rules check.

## [3.293.0] - 2026-12-02

### Added
- **IR remote control** (palette group Sensors & actuators):
  - **IR receiver** (VS1838B, TSOP38238, the KY-022 module): OUT, GND, VS. Its output rests high through its own
    pull-up and goes low for each burst of a remote's frame, edge by edge, to the microsecond.
  - **Remote control** handsets, with no pins and not part of the circuit, the board or the bill: the 21-key Car MP3
    and the 17-key remotes of the Arduino kits (NEC), a Samsung TV and a Sony TV remote, or one key with an address and
    a command of your own. A key is pressed at a set time and held for a set time in a Transient run or ▶ Run; in
    Run live a click on a key holds it for as long as the mouse button is, and the receiver's lens lights.
  - NEC with its repeat code every 110 ms, Samsung, and Sony SIRC (12 bits, three frames) as the remotes send them.
  - The **IRremote** library: the 4.x way (`IrReceiver.begin()`, `decode()`, `resume()`, `decodedIRData`,
    `printIRResultShort(&Serial)`, the repeat flag) and the old one (`IRrecv`, `decode_results`, `results.value` with
    the old codes, 0xFFFFFFFF for a repeat). A frame stays until `resume()`, and a key that comes while the sketch
    is busy is lost, as on the real library. Sketches that time the frame themselves work too.
  - The receiver's inspector shows the frames received and the last one decoded; Checks say when a remote has no
    receiver to see it.
  - Example sketch *IR remote control: volume and mute*; the receiver's 3-pin footprint; the receiver in the bill.
- A library object's own data can be read in a sketch (`IrReceiver.decodedIRData.command`), and `&results` or
  `&Serial` can be handed to a library.

### Changed
- A contact the logic opens or closes (an encoder's, the receiver's output) now shows its edge within a microsecond
  of its time; before, it could come up to 2 % of the time to the next change late.

## [3.292.0] - 2026-12-02

### Added
- **Chips a sketch talks to** (palette group Sensors & actuators, part *Bus chip*), each reading its pins bit by bit
  as the real chip does, and what the sketch sets acting in the circuit in DC, Transient and AC:
  - **DS18B20** 1-Wire thermometer: reset and presence, ROM search (several sensors on one pin, each with its own
    code), scratchpad with CRC, 9 to 12 bits with their conversion times, 85 °C before the first conversion.
  - **INA219** current monitor (the shunt is a real resistor between VIN+ and VIN−), **ADS1115** 16-bit ADC
    (single-ended and differential, six gains, address by where ADDR is wired) and **MCP4725** 12-bit DAC on I²C.
  - **PGA2311** stereo volume control on SPI (+31.5 to −95.5 dB, MUTE, ZCEN, ±5 V analogue supplies),
    **PT2258** six-channel volume control on I²C (0 to −79 dB, the datasheet's clear command and start-up wait)
    and the **MCP4131** digital potentiometer (5 to 100 kΩ, 129 steps, 75 Ω wiper).
- Libraries: `SPI` now clocks real bits on the board's pins (`transfer`, `transfer16`, `beginTransaction` with
  `SPISettings`); `OneWire`, `DallasTemperature`, `Adafruit_MCP4725`, `Adafruit_ADS1X15`, `Adafruit_INA219`.
- Checks: a chip not powered or outside its supply range, a 1-Wire bus with no pull-up, an ADC reading at the end
  of its range, a frame of the wrong length, a command the chip does not know, a PT2258 written too soon.
- Six Code-window examples: *DS18B20: temperature on one wire*, *PGA2311: volume from a rotary encoder*,
  *PT2258: six-channel volume over I2C*, *MCP4131: a pot the sketch turns*, *INA219: voltage, current and power*,
  *MCP4725 and ADS1115: a voltage out and read back*.
- Board: TO-92 for the DS18B20, pin headers for the INA219, MCP4725 and ADS1115 modules, DIP-16, DIP-20 and DIP-8
  for the PGA2311, PT2258 and MCP4131; BOM rows.

### Changed
- Under ▶ Run live the inspector of a bus chip and the screen of a display follow the run (they showed the state
  after `setup()` until the run was stopped).
- Checks no longer call these unconnected: a rotary encoder's switch pins when the switch is not used, a chip's
  unused inputs and channels, a module's address pin that has its own resistor.
- `SPI.transfer()` with nothing on MISO (a chip that only listens) no longer warns of a floating input.
- An SPI sketch on the Arduino Leonardo is told that its SPI pins are on the ICSP header only (the Micro has them);
  the two SPI examples are not offered for the Leonardo.

## [3.291.0] - 2026-12-02

### Added
- **Sensors & actuators** (new palette group), the parts that sit round an Arduino or ESP32:
  - **Rotary encoder** with push switch (EC11, the KY-040 module's): contacts A and B in quadrature to a common, a
    detent per full cycle, the knob's switch. In a Transient run it turns as its fields say (direction, detents,
    speed, start, a press of the knob); in ▶ Run live a click on the right or left half of its knob turns it a
    detent, the mouse wheel turns it, the middle presses it. Optional contact bounce (1 ms, 5 ms) to try a
    sketch's debouncing.
  - **NTC temperature sensor**: seven types by R25 and B (10 kΩ B3950 the default) at the temperature set; the
    divider and the code for °C in its info, self-heating in the inspector.
  - **Servos** SG90, MG90S, MG996R, S3003: the pulse width on the signal pin sets the angle, the horn turns there
    at the servo's speed and shows in the drawing (after a run, played back under ∿ Animate, moving in Run live);
    rest current always, running current while it turns. Checks: the supply sagging while it turns, PWM from
    analogWrite() instead of servo pulses, a pulse past the end stop.
  - **Buzzers**: active 3, 5 and 12 V (sound on DC from their start voltage), passive 16 Ω and 42 Ω coils, a piezo
    disc; the inspector says whether it sounds and at what frequency.
- **74HC595** shift register in the logic ICs: shift and storage registers, MR, OE with three-state outputs, Q7S
  to chain chips; `shiftOut()` from a sketch fills it. SPICE export as XSPICE flip-flops (OE not modelled there).
- Four Code-window examples: *74HC595: eight LEDs from three pins*, *Rotary encoder: count the detents*,
  *NTC thermometer*, *Buzzer: a short tune with tone()*.
- Board: footprints for the encoder (Alps EC11E), the servo's 3-pin header, a 12 mm buzzer and an NTC bead; BOM rows.
- Simulator: a logic part's output can let go of its node (three-state), and a contact the logic closes and opens
  (the encoder's contacts, the servo's motor current).

## [3.290.0] - 2026-12-01

### Added
- **Displays** (new part, palette group Displays): character LCDs with the HD44780 (16×1, 8×2, 16×2, 20×2, 24×2,
  40×2, 20×4) on the 16-pin header or a PCF8574 I²C backpack (0x27/0x20/0x3F/0x38), blue, yellow-green or no
  backlight; graphic LCDs ST7920 and KS0108 128×64 (JHD12864E and GDM12864H pinouts), Nokia 5110 (PCD8544); OLEDs
  SSD1306 128×64 and 128×32 and SH1106 128×64. Each decodes the bytes on its pins as its controller does (busy
  times, 4/8-bit bus, CGRAM, DDRAM addressing of 16×1 and 20×4, the ST7920 serial bus, KS0108 chip halves, the
  SH1106's 132 columns) and its symbol shows the screen, letters and pixels, with contrast from V0 and the backlight's
  current. After Simulate the screen as the sketch leaves it at its first wait in loop(); after Run sketch,
  ∿ Animate plays the run back in real time.
- **Display libraries in sketches**: `Wire`, `LiquidCrystal`, `LiquidCrystal_I2C`, `Adafruit_SSD1306`,
  `Adafruit_SH1106G`, `Adafruit_PCD8544` with `Adafruit_GFX`, and `U8g2` (SSD1306, SH1106, ST7920, KS0108, PCD8544;
  full buffer or page loop) run as on the chip and send the same bytes; four new Code-tab examples.
- Checks: a display not powered or over its supply rating, a sketch talking to an I²C address nobody answers
  (including Adafruit's begin() with no address = 0x3D), text with no setTextColor(), contrast too low or high, a backlight LED with no series resistor (with the value it needs),
  writes lost to a busy controller, an SPI clock over the PCD8544's 4 MHz.
- Board: each module's header footprint named by its pins, mounting holes, outline and visible area in silk; a 3D
  module (PCB, bezel, glass in the backlight's colour, OLED glass, the I²C backpack); a BOM row.

## [3.289.0] - 2026-12-02

### Added
- **Code completion in the sketch editor.** As you type (or Ctrl+Space for the whole list) the editor offers the
  board's pins, the nets its pins are wired to as constants (`LED_PIN` from the net label *LED*), the Arduino functions
  this board has, with their arguments and a line of help, `Serial.` and other objects' methods, your own functions
  and variables, headers after `#include`, and a few snippets. Enter or Tab takes one, Esc closes. A function the
  simulator does not run yet is marked.
- **Pin names.** The *Pin names* button writes `const int NAME = pin;` for every wired pin of the board at the top of
  the sketch, from the net labels. A constant whose name matches a net but whose pin no longer does gets a warning in
  the Checks: *RELAY is 8 here, but net RELAY is wired to D7 (7)*, and *Pin names* sets it to the wiring.
- **Several boards on one sheet.** The Code tab has a tab per board (arrow keys move between them), with a dot on a
  board whose sketch does not compile; each keeps its caret and scroll. A board has a *Name* field, drawn over it; the
  board being edited is framed on the sheet and a double-click on a board opens its sketch. The serial monitor shows
  *This board* or *All boards* in one log with the board's name before each line. The examples list has *Copy from
  another board*.
- **Serial between boards.** Boards wired TX to RX hear each other: what one prints the other reads with
  `Serial.read()`, in the Transient and under Run live, byte by byte at the baud rate. Different baud rates give
  garbage and a warning. A series resistor or a divider's tap in the line is followed (5 V to 3.3 V through 1 kΩ and
  2 kΩ); a line whose high level the receiver cannot read as high says *nothing is received*.
- **Serial1, Serial2, Serial3.** The other hardware serial ports are simulated: three more on the Mega 2560, `Serial1`
  on pins 0 and 1 of the Leonardo, Micro and UNO R4 Minima (whose `Serial` is the USB port only: the monitor says so
  when those pins are wired to another board), `Serial1` and `Serial2` on the Pico, `Serial2` on the ESP32, and on the
  ESP32 family any pins by `begin(baud, SERIAL_8N1, rx, tx)`. The completion offers them with their pins.
- A serial port that has begun holds its TX pin high, at the operating point too, so the Checks see a 5 V TX wired
  straight into a 3.3 V board's RX.
- **AI helper for sketches** (*AI ▾* in the editor, with your own key): *Write the sketch for this circuit*,
  *Explain*, *Fix the error*, *Check against the circuit*, *Change…*. The model gets the board, its wiring (which pin
  goes to which part through what), the sketch and the last run's errors. Its sketch is shown as a diff and replaces
  yours only when you accept it; it is then run once with the circuit, and an error or a raised check goes back for
  one more try; one Undo brings yours back. A sketch the
  app's compiler refuses goes back to the model once by itself before it is shown. A transistor on a pin is described
  with what it switches, so the model knows which pin drives which relay.

### Fixed
- Serial monitor: the note about a strapping pin between two levels no longer hides the notes that follow it.
- A pin read on the line after `pinMode(pin, INPUT_PULLUP)` read the level from before the pull-up was on (a button
  seemed pressed at the start); the circuit is now solved again before the next line.
- Text typed into the serial monitor under Run live while the sketch was in `delay()` cut the delay short; it now
  waits in the buffer, and only a read that is waiting (`readStringUntil`, `parseInt`) goes on at once.

### Tests
- `tests/mcu-complete.test.mjs`, `tests/mcu-ai.test.mjs`, a UART test in `tests/mcu.test.mjs`, and the app test
  `tests/e2e/10e-mcu-code.mjs` (completion, pin names, tabs, two boards over Serial, the AI helper with a canned
  answer).

## [3.288.0] - 2026-12-01

### Added
- **Run live** for the boards' sketches (*Code* tab, *▶ Run live*): the transient goes on in a worker of its own, close
  to real time, until it is stopped. On the sheet a push button is held while the mouse button is, a switch is clicked,
  a pot's wiper dragged or turned with the wheel, and the running circuit takes the new resistance at once; LEDs and
  neons glow by their current averaged over each piece of the run (a PWM's brightness), relays move, the board's own
  LED lights. The serial monitor fills as the sketch prints and has a *To the sketch* line (Enter sends, with the line
  ending chosen) that feeds `Serial.read()`. The Transient tab draws the last seconds as they come, with the pins the
  sketch drives; its Run button reads *■ Stop live*, and the last window stays as a run to zoom and measure. A circuit
  slower to work out than real time runs behind the clock and the monitor says by how much; a change to the sketch or
  the wiring stops the run and says why.
- **Pin dots** on a board under Run live and Animate: red driven high, blue driven low, grey an input (ringed with its
  pull resistor on), a bar filled to its duty for PWM. The on-board LED and the dots also follow the operating point.
- **PWM as a square wave in the steady state.** When nothing else sets the cycle (no generator, mains or free-running
  555), a board's PWM pins switch at their real frequency in the steady-state run, so an RC filter shows its ripple
  (within 1 % of theory in the tests) and Animate shows the pin switching. The slowest PWM sets the cycle; pins at a
  whole multiple play too, others stay at their average, as every PWM pin does at the operating point.
- **Strapping pins.** A board is checked as it leaves reset: GPIO 0 low or GPIO 12 high on the ESP32, GPIO 0 low or
  GPIO 45 high on the ESP32-S3, GPIO 9 or GPIO 2 low on the ESP32-C3, D3 or D4 low or D8 high on the ESP8266 boards
  keep the sketch from starting. The Checks and the serial monitor name the pin, its voltage and what the chip does
  instead. A pin left between the two levels (an LED and its resistor to 3.3 V on GPIO 12) gets a warning, *the sketch
  may not start*. The chip's own pull resistor on such a pin (45 kΩ) is in the circuit until the sketch sets the pin.

### Changed
- The engine's transient is a session (`transientSession`): `transient()` runs it to its stop time as before,
  `transientLive()` keeps it and runs it piece by piece, with `take()`, `patch()` (a resistor's new value) and
  `serial()`. `simulate()` returns each board's report (`result.mcu`).

### Tests
- `tests/mcu.test.mjs`: a live run in pieces with a switch thrown and a line typed, against the batch run; the
  strapping pins of every ESP board; an RC filter's ripple behind a PWM pin against theory.
  `tests/e2e/10d-mcu-live.mjs`: Run live in the app (button held, pot turned, line typed, the live plot, stopping).

## [3.287.0] - 2026-12-01

### Changed
- **The AI's drawings learn from hand-drawn schematics.** Each stage of a circuit the AI designs is drawn the way a
  hand-drawn stage of the same tube, transistor, op-amp or transformer is: the parts hanging off the device (its load,
  its cathode or emitter resistor and bypass capacitor, its grid or base resistor) go where the drawn stage has them,
  and move and turn with the device while the drawing is placed. The stages are learned from the examples and ten
  published amplifier, preamp and op-amp circuits redrawn for it (`sch-learn.js`, `sch-motifs.js`, built by
  `scripts/build-sch-motifs.mjs`), and from every circuit you save: Settings → AI → **Learn my drawing style** (on by
  default, kept in this browser, **Forget mine** clears it). A drawing the AI made and you saved unchanged teaches
  nothing.
- **Pairs drawn as mirror images:** a push-pull pair on one output transformer and a complementary NPN/PNP pair one
  over the other, a long-tailed or differential pair and a current mirror side by side.
- **The signal order follows inputs:** a device is entered only at its grid, base, op-amp input or transformer primary,
  so a feedback loop no longer pulls the output transformer to the left of the output tubes.
- Parts on supplies and ground only (decoupling capacitors, a supply connector) stand in a row at the bottom right.
- Wires cross less: on the 20 examples' netlists drawn again, crossings fell from 5.5 to 3.8 a drawing, bends per part
  from 1.71 to 1.56 and small steps from 7.5 to 5.8; a drawing that would leave a connection open is drawn again
  without the learned stages.
- The ten published circuits are redrawn in full: every part with its value and type (Soviet transistors as their
  nearest Western type), the parts where the original has them, and the wires drawn by the app itself; each drawing
  is checked for open or shorted nets, wires through a part or its text, overlapping symbols and loose wire ends.
- An AI drawing can stand a potentiometer up (wiper to either side), as volume and tone pots are usually drawn.

### Fixed
- An op-amp's designation and type were written over its V+ lead and supply symbol: they now stand above the inputs'
  side.
- A potentiometer's designation and value now go to the side away from its wiper (they were on the wiper's side,
  where its wire leaves).

## [3.286.0] - 2026-12-01

### Changed
- **Simulation about a fifth quicker, results unchanged.** Each Newton solve used to make new working arrays (the
  right-hand side, the solution and the kept stamps of the linear parts) for every time step, about a million times
  over the examples' runs; they are now kept with the circuit and reused. Over the 20 examples' live, full, AC and
  power-on runs: 29.2 s → 23.7 s (power-on 19.9 → 15.9 s), every result bit-identical.

## [3.285.0] - 2026-12-01

### Changed
- **The board grid router's search runs as WebAssembly compiled from Rust** (`wasm/router`, built into
  `board-router.wasm`, loaded by the board worker). It takes the same steps in the same order with the same heap,
  so it lays exactly the copper the JavaScript did: identical on all 33 benchmark boards, where routing took
  50.2 s instead of 61.9 s (1.23x; the search itself 1.7x). The JavaScript stays as the fallback where
  WebAssembly is missing. `npm run build:wasm` builds both kernels (Rust pinned by `rust-toolchain.toml`), CI
  checks the committed .wasm files against their sources, and `tests/router-wasm.test.mjs` routes six real
  boards both ways and requires the same copper.

## [3.284.0] - 2026-12-01

### Added
- **Twelve more microcontroller boards**, each with its drawing, sketch runtime, footprint and 3D body:
  - **Arduino Mega 2560** (ATmega2560: D0 to D53, A0 to A15, PWM on 2 to 13 and 44 to 46 with timer 0's 980 Hz on 4
    and 13, interrupts on 2, 3 and 18 to 21, the 1.1 V and 2.56 V references, 4 kB of EEPROM);
  - **Arduino Leonardo** and **Micro** (ATmega32U4: PWM on 3, 5, 6, 9, 10, 11 and 13, interrupts on 0, 1, 2, 3 and 7,
    A6 to A11 on pins 4, 6, 8, 9, 10 and 12, the 2.56 V reference; the Micro's MISO, SCK, MOSI and SS pins);
  - **Arduino Pro Mini** 5 V / 16 MHz and 3.3 V / 8 MHz (ATmega328P with its registers and vectors; at 8 MHz every
    instruction takes twice as long, PWM is 245 and 490 Hz, `micros()` steps by 8; no USB, RAW through its regulator);
  - **Arduino UNO R4 Minima** (Renesas RA4M1, 5 V: `analogReadResolution()` to 14 bits, the DAC on A0 by
    `analogWrite(DAC, value)`, `analogWriteResolution()` to 12 bits, 8 mA a pin, 8 kB of EEPROM, VIN 6 to 24 V);
  - **ESP32-S3-DevKitC-1** (GPIO 0 to 21 and 35 to 48, analogue inputs on 1 to 20 with 3.1 V full scale) and
    **ESP32-C3-DevKitM-1** (GPIO 0 to 10 and 18 to 21, analogue inputs on 0 to 4 with 2.5 V full scale), each with its
    strapping pins named and its RGB LED as `LED_BUILTIN`;
  - the **ESP32-WROOM-32E module** on its own, surface mount on its 38 pads and ground pad, fed with 3.3 V;
  - **NodeMCU** and **Wemos D1 mini** (ESP8266): the pins by their printed names `D0` to `D8`, `A0` over 0 to 3.2 V
    through the board's divider, the start-up resistors on D3, D4 and D8, the LED on D4 lit when low, software PWM
    with `analogWriteFreq()` and `analogWriteRange()`, no interrupt on D0;
  - **Raspberry Pi Pico** (RP2040 with the Arduino core for the Pico: `GP0` to `GP28`, 10 or 12 bit `analogRead()` on
    GP26 to GP28, PWM on any pin with `analogWriteFreq()`, `analogWriteRange()`, `analogWriteResolution()`; VBUS,
    VSYS and the 3.3 V converter).
- **Examples for the new boards**: a sine wave from the UNO R4's DAC, the Pico's 20 kHz PWM with a 12-bit reading,
  an ESP8266 button with its interrupt. The *Example* list offers each sketch only for the boards it is written for
  (the UNO's sketches also on the Mega, Leonardo, Micro, Pro Mini and UNO R4).
- The *Board* list of the inspector is grouped by maker; *Powered from* offers USB only on boards that have it.

### Changed
- A sketch gets a plain message when it calls what its board does not have: `ledcAttach()`, `dacWrite()` and
  `analogReadMilliVolts()` outside the ESP32, registers and `ISR()` on the chips whose registers are not simulated,
  `EEPROM.commit()` on a board that keeps every write at once.
- `analogRead()` on the ATmega328P boards reads against the supply until `analogReference(EXTERNAL)` is called (a
  wired AREF pin was taken as the reference before).

### Fixed
- `digitalRead()` of an output pin straight after `digitalWrite()` to it returns the level just written (found by the
  ESP8266 example: `digitalWrite(LED_BUILTIN, !digitalRead(D6))` right after toggling D6 read D6's level from before
  the toggle on the fast chips, where the circuit had not yet been solved between the two lines).

### Tests
- `tests/mcu.test.mjs`: every board's pins, constants and Blink, and each family's analogue ranges, PWM, interrupts
  and EEPROM; `tests/board.test.mjs`: every board's footprint against the makers' drawings and its 3D body;
  the end-to-end test compiles and runs every example on every board it is offered for.

## [3.283.0] - 2026-12-01

### Added
- **Reverb tank** (Passive › Guitar amp): a spring reverb tank by its Accutronics / Belton part number, from fields
  (type 1/4/8/9, input coil A–F, output coil A–C, decay, connectors, mounting), e.g. 4AB3C1B and 8EB2C1B. Both coils
  from the impedance and DC-resistance tables (the 8 Ω coil 1 Ω and 1.26 mH), the springs as a 100 Hz–4 kHz band,
  about 2 mV out at the rated drive (28 mA into 8 Ω, the same power for every input). Not simulated: the echoes.
  Checks: drive over 1.25 × rated, DC in the input coil. Board: 4 wire pads; BOM with the code.
- **Guitar speakers** in the Driver list: Jensen C12N and P12N, 8 and 16 Ω (Jensen's Thiele–Small sheets), and the
  Celestion G12M Greenback, 8 and 16 Ω (Celestion's Fs and Re; typical Q and Le). The BOM names the speaker.
- **Test gear** (Instruments › Test gear): a **load box / attenuator** (reactive 12″ cab or resistive, 4/8/16 Ω,
  50–200 W, a speaker output 6–30 dB down; the readout, the power sweep and Checks take its power as a speaker's), a
  **variac** (0–117 % of 230 or 120 V, 1–10 A, 2 % winding drop) and a **bias probe** (1 Ω in the cathode lead;
  cathode current, anode voltage and dissipation). Test gear stays off the board and the bill. A 60 W 120 V
  dim-bulb lamp.
- Tests: tests/hardware8.test.mjs.

## [3.282.0] - 2026-12-01

### Added
- **Relays:** Omron **G6K-2** (G6K-2P) and Panasonic **TQ2**, DPDT signal relays with the makers' coil tables
  (G6K-2 237 / 1,315 / 5,220 Ω, must operate 80 %; TQ2 178 / 1,028 / 2,880 Ω, pick-up 75 %; both release 10 %,
  3 ms / 3 ms), their datasheet PCB patterns and 3D bodies; BOM order codes (G6K-2P DC5, TQ2-12V).
- **Delay relay** (Amperite 115NO30 / 115NO60, thermal, octal base): a 115 V ~2 W heater warms a thermal node, the
  contact closes after the rated delay (shorter on a higher voltage, short again when restarted warm).
- **Footswitch 3PDT** (latching, true bypass), **mains switch** (DPST lit rocker with its neon, or a toggle) and a
  **standby** kind of the on–off switch; Checks for the mains switch's current, a standby switch on more than
  250 V DC and a delay relay's heater voltage.
- **Sockets:** XLR female / male (Neutrik NC3FD-LX / NC3MD-LX: 1 shield, 2 hot, 3 cold), speakON NL4 (NL4MPXX),
  5-way binding posts, 4 mm banana sockets and the switched 2.1 mm DC socket of pedals (its switch on the sleeve).
- **Fuses:** a panel holder option and a **thermal fuse** kind (102–145 °C, wired to the transformer).
- **Valve hardware:** Tube shield (B9A / B7G, the standard heights), Retainer (spring or clamp) and Top-cap
  connector (1/4" or 9/16") fields: BOM lines and 3D bodies.
- Tests: tests/hardware7.test.mjs; G6K-2 / TQ2 in tests/switching.test.mjs.

## [3.281.0] - 2026-12-01

### Added
- **Interrupts in the boards' sketches.** `attachInterrupt()` calls its routine at the edge of the pin (pins 2 and 3 on
  the Arduino UNO R3 and Nano, any pin on the ESP32), at the moment the pin's voltage crosses the chip's input
  threshold: the transient cuts its step there, as it does for a logic input, so a frequency meter on a 555 or a
  comparator counts and times its pulses exactly, also while `loop()` waits in `delay()`. `noInterrupts()`,
  `interrupts()`, `cli()`, `sei()` and `detachInterrupt()` work; a routine that calls `delay()` or runs for more than
  10 ms stops the run with a note that says why. `pulseIn()`, `shiftOut()` and `shiftIn()` are in.
- **The ATmega328P's registers.** Ports B, C and D (`DDRx`, `PORTx`, `PINx`, one with `pinMode` and `digitalWrite`),
  timers 0, 1 and 2 by `TCCRnA/B`, `OCRnA/B`, `ICR1`, `TCNTn` and `TIMSKn` (normal, CTC, fast and phase-correct PWM
  with every top, the prescalers, the compare outputs on their pins), their interrupts as `ISR(TIMER1_COMPA_vect)`
  and the like, and the pin interrupts by `EICRA`/`EIMSK` (`INT0_vect`, `INT1_vect`) and `PCICR`/`PCMSKn`
  (`PCINT0_vect` to `PCINT2_vect`). `analogWrite()` sets the bits the Arduino core sets, so a sketch that changes
  timer 1's prescaler gets 31.4 kHz on pins 9 and 10 as on the board.
- **The ESP32's hardware timers**: `timerBegin()` (the calls of core 3 and of core 2), `timerAttachInterrupt()`,
  `timerAlarm()`, `timerAlarmWrite()`/`Enable()`, `timerRead()` and the rest, `IRAM_ATTR`, and
  `portENTER_CRITICAL()`/`portEXIT_CRITICAL()`.
- **Servo, EEPROM and Preferences.** `#include <Servo.h>` (or `<ESP32Servo.h>`): the pin carries the servo's pulses,
  0.544 to 2.4 ms at 50 Hz. `#include <EEPROM.h>`: `read`, `write`, `update`, `get`, `put`, `EEPROM[i]`, with the
  AVR's 3.3 ms a byte; the memory lives through a reset within a run. On the ESP32 `EEPROM.begin()`/`commit()` and
  the `Preferences` library.
- Five more example sketches: a frequency meter, a timer 1 tick, a servo sweep, an EEPROM start counter and the
  ESP32's timer interrupt.

## [3.280.0] - 2026-12-01

### Added
- **Audio ICs** (Integrated circuits › Audio ICs), each a new part:
  - **LM13700** OTA (one of two in the DIP-16, DA1.1 / DA1.2): output current IABC·tanh(Vd / 2VT), so gm = 19.2 × IABC
    (TI: 9.6 mS at 500 µA), the IABC pin two diodes over V−, linearizing diodes, the Darlington buffer, the output
    cut off near the rails.
  - **THAT 2180** VCA (SIP-8, new footprint and 3D body): current in at a virtual ground, out times
    10^((EC+ − EC−) / 20 / 6.1 mV); V− 2.85 V under Gnd, fed by ISET.
  - **THAT1240 / 1243 / 1246** balanced line receivers (0, −3, −6 dB; the op-amp and its trimmed resistors) and the
    **THAT1646** OutSmarts driver: +6 dB, 25 Ω per output, floating outputs (5.3 dB into 600 Ω, 5.96 dB single-ended,
    as the datasheet).
  - **LM3915 / LM3916** LED bar-graph drivers (DIP-18): ten comparators at 3 dB steps or the VU scale under RHI,
    LED current 10 × the reference's load, bar or dot by the MODE pin.
- Checks for their supplies, IABC, the VCA's signal current and LED currents; BOM rows.
- SPICE export writes behavioural sources (B elements) these parts are built with.
- Tests: tests/ics6.test.mjs.

## [3.279.0] - 2026-12-01

### Added
- **Op-amps:** NE5534 (single, 10 MHz, 13 V/µs), LM833 (dual, 16 MHz), RC4558 (the dual of overdrive pedals),
  OPA1612 (1.1 nV/√Hz bipolar, 40 MHz, 27 V/µs) and OPA1656 (CMOS, 10 pA, output to 0.25 V of the rails, 100 mA),
  each with its datasheet's gain, bandwidth, slew rate, swing, output current, bias and supply current (TI).
- **Power amplifier ICs:** LM1875 (TO-220-5, 25 W into 8 Ω at ±25 V), TDA7293 (Multiwatt15, 80 W into 4 Ω at
  ±29 V; MUTE, STAND-BY, BOOTSTRAP pins, Checks says when it is muted or in standby) and TPA6120A2 (dual
  current-feedback headphone amplifier, 1300 V/µs, 700 mA: DA1.1 left, DA1.2 right). New board footprint
  TO-220-15S for the Multiwatt15 (1.27 mm pitch, rows 5.08 mm apart, ST's drawing), with its 3D body.
- **Charge-pump inverters** (new part): ICL7660 (3–10 V, 55 Ω) and LM2662 (3.5–5.5 V, 3.5 Ω, 200 mA), averaged:
  −V+ behind the output resistance, the load's current drawn from V+; Checks for supply range and output current.
- Tests: tests/ics6.test.mjs; the chip amps' gain and output power in tests/indicators.test.mjs.

## [3.278.0] - 2026-12-01

### Added
- **Transistors:** 2N5551/2N5401 (160/150 V), KSC3503/KSA1381 (300 V, TO-126, low Cob), BC550C/BC560C, Toshiba
  2SC2240/2SA970 (low noise, 120 V), a section of a THAT340 array or a DMMT5401 matched pair (wired on the board);
  MOSFETs 2SK3767 (600 V, fitted to Toshiba's curves), IRFBG30 (1000 V), depletion IXTP01N100D (1000 V) and the
  IXCP10M45S current regulator (450 V, fitted to its plateau-current curve).
- **Diodes:** HFA08TB60 (8 A 600 V hyperfast, TO-220-2), BYV26E (1 A 1000 V); **TVS diodes** P6KE and 1.5KE
  (6.8–400 V, Vishay's VBR, VWM, VC at IPPM) on the zener part, with a stand-off check.
- **Current-regulator diode** (new part): J505 and Semitec E-102, the JFET inside them fitted to the rated current,
  the knee voltage and the dynamic impedance.
- **Regulators:** TL783 (125 V, its dropout curve), LR8 (450 V), LM1084 (5 A LDO), LT1085 (3 A LDO), LT3080 and
  LT3045 (SET-pin regulators: Vout = Iset × Rset). **LM334 current source** (new part): 67.7 mV / Rset,
  1–40 V, +0.336 %/°C.
- **Optocouplers:** PC817 by CTR rank (new part: LED, photocurrent into the transistor's base, fitted to the 4 µs /
  3 µs switching test), H11F1 photo-FET on the vactrol part.
- Checks for current-regulator diodes, the LM334 and optocouplers (voltage, current, power, reversed); BOM rows;
  footprints (TO-92 V+ R V− for the LM334, DIP-4 for the PC817, the makers' pinouts for the rest).
- tests/semis5.test.mjs puts each new part in a small circuit against its datasheet.

### Notes
- Values for LR8, LT3045, LT1085, IRFBG30, HFA08TB60, BYV26E, 2N5551, 2SC2240/2SA970, THAT340, H11F1 and PC817
  are the makers' published figures as known; their PDFs could not be fetched for this release, so the BOM
  part's own datasheet is worth a look before ordering. The others were read from the datasheets.

## [3.277.0] - 2026-12-01

### Added
- **Catalogue electrolytics with ESR and ripple current.** The electrolytic capacitor gets a *Model* field with
  17 JJ Electronic TE 050 / TC 509 snap-in, clamp and axial capacitors (from JJ's sheets: capacitance, voltage,
  size, tan δ, rated ripple at 100 Hz). The model adds the ESR from tan δ in series, Checks compare the ripple
  current from the simulation with the rating, the BOM shows both, and snap-in parts get their footprint and size.
- **Multi-section can capacitor** (new part `capcan`, Capacitors: catalogue): JJ TC 509 cans with two to four
  sections on one negative, each section checked for voltage, polarity and ripple.
- **X2 / Y2 safety and oil capacitors** on the film capacitor's *Model* field: KEMET R46 X2 (310 V AC), Vishay VY2
  Y2 discs (300 V AC) and Jensen paper-in-oil (PIO). Checks warn when the AC rms across an X2/Y2 part is above its
  rating; footprints and 3D bodies follow the datasheet sizes.
- **Power resistor bodies**: the resistor's new *Body* field picks Yageo SQP cement resistors (3 to 20 W) or Vishay
  Dale RH aluminium-housed ones (5 to 50 W, rating with and without a heatsink, chassis or board mount). More
  wattage options (4.5 to 50 W) and a check on the body's voltage limit.
- **Bourns 3296W 25-turn trimmer** on the potentiometer's *Body* field: footprint, part number from the value code,
  and checks on its 0.5 W and 300 V limits.
- **Stepped attenuator** (new part `attn`): 24-step shunt attenuator with the Allo/DACT-style Rx/Ry table, 10k to
  100k, step picked in the inspector.

## [3.276.0] - 2026-12-01

### Added
- **Antek toroidal power transformers** (20 models on *Power transformer*: AS-05T120 … AS-05T320,
  AS-05TC200 … AS-05TC300, AS-1T150 … AS-1T350, AS-2T300, AS-2T350, AS-4T360), each from its test sheet: two
  120 V primaries (120 V or the 240 V tap), the no-load volts and current, and the winding resistances (from the
  short-circuit test where the sheet gives none). The loaded volts of each sheet's load test come out within 8 %.
  In the parts panel: Transformers › Power Antek AS-1T250.
- **Mains common-mode choke** (new part, Passive › Protection): Schaffner RN series, 13 models from RN112 to
  RN152, 0.8 to 10 A, 1.8 to 33 mH. Two windings on one core (dots at 1 and 3) with their resistance and the
  datasheet's 1 % leakage inductance: common-mode noise meets the full inductance, the mains current only the
  resistance. The RN housings' four-pin footprints, a potted body in 3D, and a BOM row.
- **6LF6** sweep tube (compactron, anode top cap, 40 W): ratings, pinout and capacitances from Sylvania's
  sheet. It publishes only pulse characteristics, so the model is the 6KD6's curve shape scaled to its two pulse
  points (both within 3 %).

## [3.275.0] - 2026-12-01

### Added
- **Arduino and ESP32 boards with their own code.** A new palette group, *Microcontroller boards*: **Arduino UNO
  R3** and **Arduino Nano** (ATmega328P, 5 V) and **ESP32-DevKitC** (ESP32-WROOM-32E, 3.3 V). Each board carries a
  sketch (Arduino C/C++, kept in the circuit's file) that runs with the circuit in the Transient analysis, on the
  simulation's own clock: `delay()`, `millis()`, `digitalWrite()` / `digitalRead()` through each pin's output
  resistance, pull-up, thresholds and protection diodes, `analogRead()` of the circuit's voltages (10 bit over
  5 V or AREF; 12 bit over 0.1–3.1 V on the ESP32), `analogWrite()` PWM as real edges (490 Hz on pins 3, 9, 10,
  11, 980 Hz on 5 and 6), the ESP32's `ledcAttach()` / `ledcWrite()` and `dacWrite()`, `Serial`. The board is
  powered from USB or from the circuit (VIN through its regulator, or the 5V pin), starts when its supply is up
  and RESET is high, and restarts after a supply drop. The other analyses hold the pins as the sketch leaves
  them at its first wait in `loop()`, a PWM pin at its average.
- **Code tab** (*Analyze ▾ → Code*, or *Edit code* in the board's inspector): an editor with line numbers and
  colours, the sketch checked when the typing pauses with every problem listed by its line, *▶ Run sketch*
  (Ctrl+Enter) for the time set, a serial monitor (with the time of each line on request), ten ready examples
  (your own sketch comes back with one press), *Open sketch…* and *Save sketch* for `.ino` files. The pins the
  sketch drove appear on the Transient plot as logic traces.
- Checks for the boards: each pin's current against its rating and limit, all pins together, a pin above the
  supply (5 V on an ESP32 pin), VIN out of range, more than 500 mA from USB, a sketch with an error. BOM lines
  with the order numbers; header-socket footprints (ARDUINO-UNO, ARDUINO-NANO, ESP32-DEVKITC) with the boards'
  outlines and 3D bodies. Manual (EN and RU, section 6.11), README, hover hints (EN and RU), Russian interface,
  `tests/mcu.test.mjs`, `tests/e2e/10c-mcu.mjs`.

## [3.274.0] - 2026-12-01

### Added
- **Nixie tubes, Soviet and Western** (23 in all, *Type* on the nixie part): ИН-1, ИН-2, ИН-4, ИН-8, ИН-8-2,
  ИН-12А, ИН-12Б, ИН-14, ИН-16, ИН-17, ИН-18 and Philips ZM1000, ZM1040, ZM1080, RFT Z560M, Z566M, Z568M, Z570M,
  Z573M, Z574M, Z590M, Lorenz GN-4, Burroughs B5991, each with its striking and maintaining voltage at its rated
  current from its data (Soviet ones from the handbook data on rudatasheet.ru, which gives the maintaining voltage as a limit: a value inside it is taken). Decimal points are pins of their own (DL, DR) and glow like the digit; a top-view tube
  is drawn round, a side-view one as its bulb on its side. The note gives the digit height, the view, the anode
  resistor and where the data comes from.
- **Magic eyes EM87** (bars meeting at −10 V on a 100 kΩ plate) and **EM34** (two triodes on one grid, two
  shadows opposite each other closing at −5 V and −16 V; plate 2 is a new pin P2). Both shadows move under
  Animate and the inspector gives both angles.
- **VFDs** (new part, *VFD (vacuum fluorescent display)*): ИВ-11, one digit and a point, and ИВ-18, eight digits
  and a service digit, multiplexed. A filament, a grid per digit and the segment anodes; each segment of each
  digit a triode on its digit's grid, from the handbook's and data sheet's currents. The lit segments glow green
  on the sheet; a scanned ИВ-18 scans under Animate and shows each digit as bright as its share of the time when
  settled. The inspector lists the lit segments; BOM and board (wired) follow.

### Changed
- A magic eye's board wiring counts its pins (5 on the EM34).

## [3.273.0] - 2026-12-01

### Added
- **29 more tubes**, each from its maker's datasheet with its Koren model fitted to the published
  operating points, its ratings, capacitances, socket and pinout: KT77, KT120, KT150, EL86 / 6CW5, 6973, 7591,
  7868 (novar), the sweep tubes 6HJ5 and 6KD6 (compactron), ECL86 / 6GW8 (two sections), 12DW7 / ECC832 (its two
  different triodes as 12DW7-H and 12DW7-L), 5751, 12AV7, 6922, 6SJ7, 6AU6 / EF94, EF184, the directly heated
  triodes 45, PX4, 10Y and 801A, the transmitting 811A, 813 and ГУ-29 / 829B (two tetrodes, anodes on top
  leads), the nuvistors 6CW4 and 7586, and the directly heated pentode 4П1Л. Full-drive single-ended results of
  the EL86, 7591 and ECL86 are checked against their datasheets.
- **6 more rectifiers**: GZ37, 5R4GY, 5V4G, EZ80 and the half-wave damper diodes 6AX4-GT and 6Д22С (cathode on the
  top cap, slow warm-up), with perveances from the datasheets' plate curves and tables; the EZ80's and 5R4GY's
  capacitor-input supplies reproduce their printed output voltages. 146 tubes in all.
- The pentode triode-connection test now checks a transmitting tube at the voltage its model was fitted around.

## [3.272.0] - 2026-12-01

### Added
- **Hammond 290 / 291 guitar-amp power transformers**, 33 models (290AX–290XX, 291AX–291LX) in the catalog power
  transformer (now "Power transformer (Hammond 290 / 291 / 300)"), each read from Hammond's drawing: no-load
  volts, every winding's resistance, the excitation current. Primaries by model: one 120 V (117 V) winding, two
  120 V windings (series 240 V, parallel 120 V, 290SX also a 100 V tap) or one winding tapped 100–240 V; the tap
  moves to the model's nearest when the model changes, and a 120 V-only part says it needs a step-down on 230 V
  mains. Centre-tapped HV or a single winding for a bridge (no CT pin); a bias tap B, or a separate bias winding
  X1 X2 on the models that have one. Parts panel: Power 291KX, guitar amp; search "guitar" or a part number.
  Part number in the BOM; one wire pad per pin on the board.
- **Hammond 1750 guitar-amp output transformers**: the Model list of the push-pull output transformer gains
  1750D–1750Z (20 parts, 1700–10000 Ω, 15–100 W, 2/4/8/16 Ω secondaries) beside the 1750H, and the single-ended
  one 1750A, 1750B and 1750C, from each drawing (whole-primary inductance and leakage, winding resistances, band).
  A 1 kHz leakage figure that would miss the band the part is sold for (1750E, 1750J, 1750Z, 1750A, 1750B), a
  missing one (1750G, 1750X) and the single-ended DC rating Hammond leaves out are worked out from the band and
  the rated power, and the inspector says so. A model's secondary impedance is now its own (2, 3.2, 4, 8 or 16 Ω).
- **Lundahl transformers** in the interstage / input transformer's Kind list: LL1538 microphone input (1:5,
  primaries in parallel), LL1660/10mA single-ended interstage (Alt S, 1:1.125) and single-ended to push-pull grids
  (Alt V, 1:1.78 CT), with the datasheets' ratios, inductances, DC currents and winding resistances; leakage and
  capacitance (and the LL1538's inductance), which Lundahl does not give, are typical values that keep the
  datasheet's band, and the inspector quotes the datasheet. Parts panel: Interstage LL1660, Mic input LL1538.

## [3.271.0] - 2026-12-01

### Added
- **Hammond filter chokes.** Passive › Inductor / choke has a **Model** list: the 193 open-frame chokes 193A–193V
  and the 159 channel-frame chokes 159M–159ZJ, 29 parts read from Hammond's drawings (inductance at the rated DC
  current, DC resistance, rated current, DC volts to the core). New fields *Rated DC current* and *Insulation*:
  with a rating the choke's core is gapped and saturates (sim-engine's soft core with the rated current at half
  the knee, matched to Hammond's 159ZJ sweep: 11 mH unloaded, 10 mH at 5 A, 4.5 mH at 10 A), so the ripple rises
  past the rating. Inspector: DC current as a share of the rating, the inductance at that current, the highest
  DC to ground; Checks for both ratings; BOM with the Hammond number; chassis wire pads on the board. A choke
  without a rating is the ideal inductor it always was.
- **Heater transformers** (Transformers): Hammond 166 (115 V primary) and 266 (117/234 V primaries, secondaries
  in series or parallel), 31 models 2.5–12.6 V CT, 0.15–10 A. No-load volts, resistances and excitation from the
  drawings of 166F6, 166E12, 166M12 and 266M6 (simulated within 0.5 %), fitted by size for the rest (the
  inspector says which). Inspector readings of the primary, the secondary and its rms current; Checks for a
  115 V primary on 230 V mains and for over-current; BOM, ERC, wire pads, new-part primary from the mains
  setting. Manual (EN and RU), README, hover hints (EN and RU), tests/magnetics.test.mjs.

## [3.270.1] - 2026-11-26

### Fixed
- **Browsers no longer fill a saved login into the parts search.** Vivaldi (and other Chromium browsers) put a
  saved site user name such as "admin" in the parts panel's search box, taking it for a login next to the API key
  fields. The DigiKey and AI key fields now sit in their own forms with `autocomplete="new-password"`, and every
  text, search and number field in the CAD and Board (also fields added later), the curve tracer's tube search,
  the manual's search boxes and the project manager's dialogs gets `autocomplete="off"` and the ignore marks of
  LastPass, 1Password, Bitwarden and Dashlane (`UiKit.noAutofill`). Manual (EN and RU) 18.1 says so.

## [3.270.0] - 2026-11-26

### Added
- **Any LLM through an OpenAI-compatible API.** AI settings has a fourth provider, **Other**: pick a service for
  the base URL (OpenRouter, DeepSeek, Mistral, Groq, xAI Grok, Together, Ollama, LM Studio) or type any address,
  paste its key (optional; a local server needs none), type the model or press Load list, and every AI feature
  uses it: the assistant, Draw it for me and live drawing, Design from a description, Edit by command, Fix the
  checks, Design review, Find a fault, Voicing, Substitutes, the build guide, Auto-tune goals in words and the
  design knowledge. Requests go to `<base>/chat/completions` (streamed); a server that refuses streaming or the
  length limit gets one plain retry; a reasoning model's `<think>` text is left out; pictures and PDFs go as
  image and file parts, with an error that names a text-only model. Errors for a local server explain CORS
  (OLLAMA_ORIGINS, LM Studio's Enable CORS). Manual (EN and RU) section 18.1 "Other models", README, hover hints
  and Russian strings updated.

## [3.269.0] - 2026-11-26

### Added
- **Design knowledge for the AI: our own circuit and PCB design skill.** The AI features now carry the app's
  own design rules in their prompts: how to design and the margins a careful builder keeps on every part; tube
  stages (load lines, bias, heater-to-cathode voltage, grid-leak limits, followers, SRPP, phase splitters, SE and
  PP output stages, rectifiers); transistor stages and power amplifiers (bias spreader, idle current, SOA, Zobel);
  op-amp circuits, filters, RIAA, tone stacks; power supplies (fuses, rectifiers, filters, bleeders, heaters,
  linear and switching regulators); the 555, logic and mixed-signal circuits; feedback and stability; grounding,
  hum and PCB layout (clearance by voltage, track width for current, heater pairs, stoppers at the socket, heat
  around electrolytics). Design from a description, Edit by command, Fix the checks, Design review, the build
  guide, Substitutes, Find a fault, Voicing and the Assistant each get the sections that fit the circuit on the
  sheet. View ▾ → Settings… → AI → Design knowledge in AI prompts turns it off for shorter prompts.
- The same knowledge is a Claude Code skill in the repository (`.claude/skills/circuit-design`), compiled into
  `ai-skill.js` by `scripts/build-ai-skill.mjs` (a test fails when they differ). `scripts/design-check.mjs` draws
  a design netlist in the CAD, simulates it and prints the Checks, ERC and operating points.

## [3.268.0] - 2026-11-26

### Changed
- **AI drawings look drawn by a person.** Design from a description ("Draw me…"), Schematic from a picture and the
  parts Edit by command adds are no longer every part on its own with a connector on each pin. A new layout
  (sch-layout.js) places and wires the netlist the way schematics are drawn by hand: signal left to right, the
  blocks the AI names (input stage, driver, output stage, power supply) in order; each stage in a column with its
  load above the tube or transistor and the cathode or emitter parts below it, lined up so wires run straight;
  coupling parts lying flat, parts to a supply or ground standing up; real wires that never run through a part,
  over another net's pin, along another wire or over a part's name, with T-junctions and few crossings; supplies as
  rail symbols on top (a negative supply below), one ground line along the bottom with one ground symbol; net
  labels only for far connections (a feedback loop) and the oscilloscope's probes. Placement is annealing with a
  polish pass, seeded from the netlist, so the same circuit always draws the same; routing is A* on the 10-unit
  grid. Every pin is joined exactly as in the netlist (checked on all 20 examples redrawn from their netlists).
  The live drawing keeps the parts already drawn in place while the AI writes the rest.
- Wires with fewer steps: the router pays more for a bend, and a wire that steps aside a little (two bends close
  together) is straightened by moving the part at its end, alone or with the parts hanging off it, in line and
  wiring again (on the 20 examples: 61 % fewer small steps, a third fewer bends, no more labels).
- The design prompt asks for a block per part and net names that say what the net is.

## [3.267.0] - 2026-11-26

### Changed
- **The MöbiusCAD export carries the heat sources only, not the surroundings.** The ambient, the chassis (open,
  vented, closed), which way is down and the cooling (convection and radiation on every open surface) depend on
  where the board ends up, so they are no longer written into the study: set them in MöbiusCAD, whose study now
  offers **Add surroundings** under Cooling (still air and radiation on every open surface in one click; MöbiusCAD
  1.762.0). Parts, materials, the dies and cores, the solder joints, every part's heat, limits, junctions and the
  board's copper map are exported as before. The map in Tube Amp CAD keeps its own ambient and chassis settings.

## [3.266.0] - 2026-11-26

### Added
- **AI ▾ → Edit by command…: a change said in words, made in place.** "Replace the 12AX7s with 12AT7s and
  re-bias them", "add a 1 kΩ grid stopper in front of VL2", "bypass the first stage's cathode resistor". The AI
  answers with edits against the circuit's designators and nets (set a value, delete a part, move a pin to another
  net, add parts with the nets of their pins); the CAD checks each and makes them on the sheet as one step to undo,
  keeping your drawing: added parts go in the first empty place on the sheet with stubs to ground or sheet
  connectors named after their nets (an unnamed net gets a connector of its name at one of its pins), deleted
  parts take their dangling wires with them, and what changed is selected. Then it simulates and compares the
  Checks with before. Unlike the Assistant's redraw, the rest of the schematic stays where it is.
- **AI ▾ → Substitutes for the selected part: what else fits, simulated in place.** Select a tube or a
  transistor. The CAD takes the library's parts of the same kind (a dual triode for a dual triode, an output
  pentode for an output pentode, an NPN for an NPN rated for the voltage), ranks them by closeness (µ and current
  for triodes, rated dissipation for output tubes, hFE or threshold and power for transistors), by how they fit
  (plugs in, the socket rewired, another socket; the handbook's analogs first) and by the heater, then simulates
  the circuit with each in place of every part of that type. The table lists the current, the dissipation
  against the rating, the output and its THD beside the circuit as drawn; Use puts one in as one step to undo.
  With an AI key, the AI also says what to re-bias for each, the sound builders report and which to avoid.

### Fixed
- **AI answers of the build guide, substitutes, voicing, Edit by command and the datasheet fit came back empty
  with models that always think (Claude Opus 5.5)**: the thinking used up the length limit before any answer was
  written. These calls now allow 16000 tokens, and if a model still thinks to the limit the log says so plainly.

## [3.265.0] - 2026-11-26

### Added
- **AI ▾ → Build and power-up guide: the first switch-on, planned from the simulation.** The voltage to expect at
  every test point (each tube's and transistor's pins, the supply nodes) with a band to accept (±10 % and half a volt
  on a pin, ±5 % on a supply node), the heater load per voltage, the power drawn from the supply and, with mains
  parts, a fuse size; every filter capacitor above 50 V with its stored energy and how long its bleeder takes to
  bring it below 30 V (or a warning when it has none); and the steps of a safe first power-up: current-limited
  (dim-bulb or variac), heaters first, then B+, then signal into a dummy load. Print the sheet opens it on a page
  of its own with a column for your readings. With an AI key, the AI also writes the build notes for this circuit:
  the order to build and test it in, its layout (grounds, heater wiring, lead dress) and what to watch for.
- **AI ▾ → Transistor or diode from a datasheet…: a SPICE model of a part the library lacks.** Pick a bipolar
  transistor's, MOSFET's, JFET's, diode's or zener's datasheet (PDF or a picture of its pages). The AI reads its
  kind, pins, ratings, typical values and points along its typical graphs; the CAD fits the model itself, on the
  simulator's own device laws: Gummel–Poon NPN/PNP (IS, BF, IKF, ISE, NE, RE, VAF, RC, CJE, CJC, TF from hFE and VBE
  against IC, the output curves, VCE(sat), Cib, Cob, fT), LTspice's VDMOS (VTO, KP, KSUBTHRES, RS from the transfer
  curve and threshold, RD from RDS(on), the capacitances and the body diode), NJF/PJF (VTO, BETA from IDSS, VGS(off)
  and the transfer curve) or a diode (IS, N, RS from the forward curve; BV, IBV, NBV from VZ and ZZ; CJO, TT).
  Limits without a typical value are taken as the usual typical part and said so (a normalized hFE curve scaled to
  the middle of the hFE spread, RDS(on) as 0.8 of its maximum, the middle of a Vth, IDSS or VGS(off) range). The card
  shows the model's curves against the datasheet's points with the fit's quality and what the AI was unsure of;
  Place puts it on the sheet as a SPICE part with its ratings and, where the app has its case with those pins, its
  footprint. Tested on onsemi's 2N3904 and Infineon's IRF540N datasheets.
- **AI ▾ → Voicing…: the sound asked in words, heard before and after.** Say how the amplifier should sound
  ("warmer and darker", "less fizz when it breaks up", "more clean headroom"; buttons add the usual words). The AI
  gets the circuit and the harmonics of its output and proposes the fewest value changes to the tone-shaping parts
  (tone stack, coupling and bypass capacitors, cathode and anode resistors, feedback, bright caps, supply sag), each
  with its effect on the sound and the number that moves, checked against the parts and ready to apply. Hear before
  and after renders the Listen clip as the circuit is, keeps it as Before, applies the changes and renders again:
  Listen gets a Before strip and button beside A · Input and B · Circuit, switchable as it plays.
- **Auto-tune goals in words.** A box at the top of the Tune tab: say what you want ("12 W into the speaker under 2 %
  THD, VL2 below its rating") and Set goals (or Enter). The AI gets the list of everything the CAD measures, turns
  the words into goals from it (keys checked, anything it cannot measure left out and said), sets the ratings switch
  and picks the values to change with their ranges, as AI start does.
- **Why? on the result tabs.** The Checks, Tolerance, Power, Noise, Sweep, Transient and Listen tabs have a Why?
  button at the right: what the tab shows goes to the AI with the circuit, and the answer, in the AI tab, says what
  causes the result (the parts, the stage, the supply), whether it is good for this kind of circuit and what would
  change it; on the Checks, why each problem happens and what cures it. A tab with nothing run yet asks for a run.

## [3.264.0] - 2026-11-26

### Added
- **AI ▾ → Design review: the design checked before it is built.** The CAD simulates the circuit (and, for a
  circuit run from the mains, the power-on transient with the cathodes warming) and lays out what it measured in
  one sheet, no key needed: every tube's and transistor's voltage, current and dissipation as a percentage of its
  rating, the parts past their ratings, the ripple on every supply node, the power-on warnings and the Checks.
  With an AI key the AI reviews the circuit and that sheet as an experienced engineer would: a verdict, findings
  marked Critical, Warning or Advice with the part and the number behind each, and value changes checked against
  the parts, ready to apply as Fix the checks has them.
- **AI ▾ → Schematic from a picture…: a photo or scan of a schematic drawn and simulated.** A magazine page, a hand
  drawing or a PDF page (chosen, dropped or pasted, with notes if the picture leaves something out) is transcribed
  by the AI part by part as drawn, in any notation (4k7, 0,1 мк, 6Н2П), checked against the library, drawn on a new
  sheet and simulated. The card shows the picture beside a table of every value or connection the AI could not read
  for sure, what it added so the circuit simulates (a generator, a load, a scope) and the Checks. Ctrl+Z puts back
  the circuit you had.
- The AI tab's More ▾ holds Schematic from a picture, Design review and Find a fault.

## [3.263.0] - 2026-11-26

### Added
- **AI ▾ → Find a fault…: what is wrong with the amplifier you built.** Type the DC voltages measured on the real
  amplifier at idle (the dialog lists each tube's and transistor's pins and the supply nodes, with the simulated value
  beside each; the readings are saved with the circuit). The CAD simulates the circuit as drawn and once with each
  common fault (every resistor open or drifted to twice its value, every capacitor shorted or leaky, every
  electrolytic dried out, every tube weak or dead, a rectifier worn, every transistor and diode shorted or open, every
  choke open) on all the simulator's workers, ranks the faults by how well they match the readings (within 5 % + 0.2 V
  is a match) and names the test point to measure next, where the leading faults disagree most. No key is needed for
  that; with an AI key the AI also writes the diagnosis: the likely fault and why, what else reads the same, how to
  confirm it with the power off. Example 14 with R9 open: R9 open ranks first from six readings in about a second.

## [3.262.0] - 2026-11-26

### Added
- **The AI draws its design on the sheet live.** AI ▾ → Design from a description puts each part on
  the sheet as soon as the model has finished writing it, instead of a blank wait and a finished
  drawing at the end. A bar over the sheet says what is happening ("Design: drawing “SE 2A3” · 14
  parts so far") with a Stop button, the AI tab counts the seconds while the model thinks, and the
  sheet only pans and zooms while it is drawn. Stop or Esc abandons the request and puts back the
  circuit you had. The model is asked to write the parts in signal order, rails first.
- **"Draw me …" in the AI tab draws.** Asking the assistant to draw, design or build a circuit no
  longer gets a page of instructions: the assistant hands the request to Design, which draws it on
  the sheet. Asking for a change to the sheet's circuit ("add a 12AU7 cathode follower output")
  draws the circuit again with the change, from the sheet's own parts and values.

### Fixed
- **The app froze while an AI answer was written.** A table row cut off mid-line (or a row written
  without its closing bar) made the answer formatter loop forever, filling memory until the page
  hung; streamed answers hit it whenever the model wrote a table. Such a line is now shown as text.
  Answers being written also redraw only their own block, not the whole conversation, four times a
  second.

## [3.261.0] - 2026-11-26

### Fixed
- **MöbiusCAD export: SMD power parts ran 30 K hot in MöbiusCAD.** In SOT-89, SOT-223, DPAK and D2PAK the tab's frame
  stopped half a millimetre under the moulding, so the die sat in epoxy and its heat crossed the plastic to reach the
  tab (example 18's BD139s: 99–105 °C in MöbiusCAD against 65–74 °C). The frame now runs on under the moulding past its
  middle, with the die on it, as in the real part.
- **MöbiusCAD export: a metal can's junction (TO-18, TO-1, TO-5, MP) read about 10 K cooler in MöbiusCAD** than the
  thermal map, because a small die on a kovar header alone conducts better than the datasheet's junction to case.
  The die now sits on a die-attach layer (silver epoxy, 2 W/m·K) as thick as makes the junction to case the
  datasheet's; with no rating there is none. Its body is named "Die attach".
- Together with MöbiusCAD 1.761.0, where still air conducts across gaps up to 2 mm, a power resistor lying over the
  board now reads within 4 % of the map's temperature rise in MöbiusCAD (was 13 % hot).

## [3.260.0] - 2026-11-26

### Changed
- **The MöbiusCAD export carries only each part's heat; MöbiusCAD finds the paths.** The study's
  "Heat from package" load no longer has the map's board, heatsink and chassis shares or its Heat
  path: each part is a plain heat source in its die, core, bulb or body, and MöbiusCAD works out where
  the heat goes, into the board, out by air, and into whatever heatsink or chassis you put in the
  assembly there. Before, a heatsink added in MöbiusCAD to a board exported "in free air" left the
  fixed board share in place: the board stayed hot and the part's bodies went far below the ambient.
  On examples 05, 04 and 18 the junctions now read 66, 70 and 85–87 °C with modelled heatsinks, the
  same as an export made "On a heatsink" before, without setting anything in Tube Amp CAD; in free
  air they agree with the map within 1–8 % (field test).

### Added
- **Solder joints in the MöbiusCAD export.** Every lead in a drilled pad gets a solder fill from the
  lead to the hole wall and a fillet under the board on the pad (SAC305, 58 W/m·K), so the lead's heat
  reaches the board by conduction, as it does on the real board.

## [3.259.0] - 2026-11-26

### Fixed
- **A power transistor's middle lead meets its tab.** In TO-126, TO-220, TO-247, TO-3P and TO-264 the
  middle lead (drain, collector) is one piece of copper with the tab, but the 3D model ended all three
  leads in the epoxy moulding. MöbiusCAD, which solves the real geometry, then had the board's share of
  the heat cross the epoxy: an IRF9540 in free air on example 05 read 189 °C there against 165 °C on
  the thermal map, and its leads ran below the ambient. The middle lead now rises under the tab and
  joins it, and the map puts the board's share of a tab case's heat into the board at that lead's pad
  (as a 3D solver finds it), so the pad there runs a few degrees hotter than before. Example 05 now
  reads 176 °C in MöbiusCAD and 171 °C on the map; with a modelled heatsink the junctions agree within
  2 °C (field test on three example boards).
- **A part drawn like another but of another value has its own MöbiusCAD part file.** The export
  shared one file between parts drawn alike, so example 05's IRF9540 went out as an "IRF540
  TO-220-GDS" part and MöbiusCAD's tree and BOM named it so. Equal parts (the same drawing and the same
  value) still share one file.

## [3.258.0] - 2026-11-25

### Changed
- **The lead frame reaches its lead.** In TO-92, SOT-23, SOIC and DIP the copper lead frame now runs
  from the paddle under the die out to the frame's own lead (TO-92 the middle lead up inside the body,
  SOT-23 the lone lead, SOIC and DIP the lead nearest the middle), and the leads of a DIP or SOIC go up
  beside the body to the paddle's height as in the real part. Before, the leads stopped short of the
  body, so a 3D solver had the die's heat cross the epoxy to reach the board. Against MöbiusCAD 1.758.0
  (0.3 W TO-92 in free air on the test board) the junction is now 114 °C here and 112 °C there (it was
  158 °C there); DIP-8 at 0.2 W 60 °C against 65 °C; the thermal map itself hardly moves.

## [3.257.0] - 2026-11-25

### Added
- **A part added by its part number has its junction.** Add part… shows and stores Ptot, Rθjc and
  Tjmax for a semiconductor in a package: from DigiKey with your key (its power rating, a Tc one
  first, and its TJ range; Rθjc = (Tjmax − 25)/Ptot as the app's own transistors, a free-air rating a
  third of that), else typical for the package (a small table by package, not by part). They are
  fields of the part (SPICE and library parts, each unit of a dual or quad), with hints; typing over
  them keeps your values, and Look up in the BOM fills them from DigiKey otherwise. The board's
  thermal map sizes the die inside the package to that Rθjc and checks the junction against that
  Tjmax, and the MöbiusCAD export carries them (the die, and the limit row). Parts saved before
  take the package's typical values.

## [3.256.0] - 2026-11-25

### Added
- **More parts modelled inside.** TO-92, SOT-23, SOIC and DIP: a copper lead-frame paddle with the die
  on it inside the moulding (the moulding in pieces round them, nothing overlapping). Metal cans
  (TO-18, TO-1, TO-5, MP): hollow, the die on the header. Axial electrolytics: a can round a wound
  core, a rubber bung. The MöbiusCAD export names them Frame, Die, Core and Bung.

### Changed
- The thermal map joins a part's bodies by the faces that lie on each other (a paddle in its
  moulding, a body on another's face), and a paddle buried in its moulding spreads its heat out
  through the moulding all round it; the paddle (or a can's header) is the case node, the die's
  junction over it.

## [3.255.0] - 2026-11-25

### Changed
- **A part's bodies as nodes in the thermal map.** Bodies that conduct very differently are a node each,
  joined where they touch (contact area through half of each body): a TO-220's copper tab and its epoxy
  moulding, an electrolytic's can and its bare top. The moulding now runs cooler than the tab, so less
  heat leaves through it: a TO-220 at 1.5 W in free air reads 172 °C at the junction (was 162 °C);
  MöbiusCAD gives 176 °C on the same board.
- A TO-220's tab is drawn as the part behind the moulding and the mounting part above it, so the face
  under the moulding is not cooled.
- A body that touches nothing of the hot one (a valve's socket under its bulb) no longer cools it.

## [3.254.0] - 2026-11-25

### Added
- **Every 3D body has a material.** Conductivity, density, heat capacity and emissivity on each solid
  (`Board3D.MATERIALS`): tinned copper leads, nickel-plated copper tabs (TO-126/220/247/3P/264, DPAK,
  SOT-223), Kovar TO-18 cans, glass bulbs, sleeved aluminium cans with a bare top, steel cores,
  lacquered alumina resistors, epoxy packages and so on.
- **Parts modelled inside.** A power semiconductor in TO-126, TO-220, TO-247, TO-3P, TO-264, SOT-89,
  SOT-223, DPAK or D2PAK has a silicon die soldered on its copper tab, sized so its junction to case
  (silicon, solder, spreading into the tab) is the datasheet's; its moulding is split round it so no
  bodies overlap. An electrolytic (radial, snap-in, SMD) is a can round a wound core over a rubber bung.
- The thermal map works the junction out from the die and an electrolytic's **core** temperature from
  its winding (P / 4π·k·L over the can); the core sets the electrolytic's life and its rating check, and
  the 3D card shows it.
- The MöbiusCAD export writes these materials with `k`, `density`, `cp` and `emis` (the board's
  emissivity 0.9), names the inner bodies Die, Tab, Core and Bung, and lists each part's heat bodies
  (`bodies` on the "Heat from package" rows: the die, the core, a valve's bulb, otherwise every body but
  the leads).

### Changed
- The thermal map radiates each part by the emissivity of its own surfaces (area-weighted over its
  solids) instead of 0.9 for everything: bright metal and bare aluminium radiate less.
- Leads conduct as tinned copper, 385 W/m·K (was 300), the same value the export writes.
- Faces where two bodies of a part touch are no longer cooled in the map; a valve's plate and getter,
  inside the bulb, no longer count as open surface.
- A transformer's winding sits beside its core instead of through it.

## [3.253.2] - 2026-11-25

### Fixed
- **The release number is back on screen.** Since 3.247.0 it left the toolbar below 1560 px
  (1760 px in Russian) to keep the toolbar on one row, and was then only in Help ▾ → About.
  It now moves to the right end of the status bar at those widths, so it is always visible.
  The board shows it at the right end of its status bar too.

## [3.253.1] - 2026-11-23

### Fixed
- docs/mobiuscad-export.md names the MöbiusCAD version that reads where a part's board share goes in
  (`into`): 1.713.0, not 1.712.0. Checked there: the test board's parts agree within 0.6 °C.

## [3.253.0] - 2026-11-23

The board's thermal map and the MöbiusCAD study now work out heat to the air the same way.

### Changed
- Natural convection face by face as MöbiusCAD does it: each face of the board (faces, edges, hole
  walls) and of every part's 3D bodies and leads by which way it looks and its size (C 1.32 up, 0.59
  down with L = area / perimeter, 1.42 upright with L = its height); no floor or ceiling on h. A closed
  chassis keeps 0.55 of free convection (was 0.6), as in MöbiusCAD.
- A through-hole lead conducts by the lead the 3D view draws (its diameter, its length from the board to
  the body), and its heat enters the board over the pad's copper instead of one cell.
- The test board solved in MöbiusCAD now agrees with the map: see docs/mobiuscad-export.md.

## [3.252.0] - 2026-11-23

The board goes to MöbiusCAD as part files and an assembly with its thermal study, in place of the
thermal map ZIP.

### Added
- **Export ▾ → MöbiusCAD assembly…** (and **Export to MöbiusCAD** under the 3D view's thermal scale):
  the board and every part as MöbiusCAD files, laid out as MöbiusCAD's assemblies that reference part
  files expect. Each distinct part is its own `.mcadprt` with exact geometry (planes and cylinders) and
  a material per body (leads copper, bulbs glass, cans aluminium, resistors alumina); equal parts share
  one file. `<name>.mcadasm` places them and links them by path and SHA-256, with a copy of each part
  as the fallback, and carries a thermal study made from the thermal map: every part's heat and where
  it goes, limits, electrolytic life, junctions, the ambient, chassis and which way is down,
  convection and radiation, and the board's copper cell by cell. Chrome and Edge write into a folder
  you pick, and exporting again overwrites the same files; **MöbiusCAD assembly (ZIP)** gives the same
  folder as one ZIP. Checked with MöbiusCAD's own reader and kernel, and solved there.

### Removed
- The thermal map ZIP (.vtu, heat CSV, manifest, STEP, Gerbers) and `docs/thermal-format.md`; the
  MöbiusCAD export replaces it. The STEP, the Gerbers and the 3D view's picture are still exported on
  their own.

## [3.251.1] - 2026-11-23

Hints and texts of the latest releases in Russian.

### Fixed
- Interface in Russian: the grey notes beside menu items (*under the schematic*, *what the colours
  mean*, *ask anything* …) stayed English; they now follow the dictionary, while shortcut keys stay
  keys. The Board window's keys list (*right-click*, *rest the pointer* …) likewise.
- Russian for the hints and texts of the latest releases that were still English: the quick help's
  Label and Bus lines, the BOM's LCSC # and Unit price cells and DigiKey price hints, SMD lines of the
  BOM, the board's check names, net and class rules, differential pairs, length groups, layer stack
  and impedance hints, *Place all on the board*, the routing count, *For the board maker…* notes and
  limits, and the thermal map's note on a part over its rating.

## [3.251.0] - 2026-11-23

LTspice import checked against LTspice itself.

### Added
- `tests/ltspice-oracle.mjs` and `scripts/ltspice-oracle.sh`: each of the 193 public schematics
  (`tests/fixtures/ltspice/corpus.txt`) run through LTspice 26 under Wine (`.op`) and through the app;
  the nets are compared with LTspice's own netlist and the DC operating point pin by pin.
  Result: nets equal in 163 of 164 netlists, operating point equal (1 % + 10 mV) in 37 of 53;
  the rest are models the app lacks or names differently (LTspice's LED, 2N5484, 2N5550, BAT54 models),
  bistables settling in the other state and nodes held only by leakage.
- LTspice import works out `.param` values (`{R*2}` in a value) and gives a `.step param`'s first value.

### Fixed
- LTspice import: an inductor had the app's choke default of 100 Ω in series; now LTspice's 1 mΩ or its Rser.
- LTspice import: a transistor, diode or JFET with no model named gets LTspice's default model
  (NPN, PNP, D, NJF) instead of the app's default part.
- LTspice import: LTspice library names the app has under another name come over as that part
  (2N2222 → 2N2222A, BC847B → BC547B, 1N914 → 1N4148 …); an unknown Schottky stands in as BAT85, not 1N4007.

## [3.250.0] - 2026-11-23

BOM prices and order files.

### Added
- BOM prices: Look up also saves DigiKey's price breaks with the part (the
  packaging sold in the smallest amounts, its DigiKey number, stock and date).
  New *Unit price* (DigiKey's at the quantity bought, grey, or your own typed
  in, saved with the circuit) and *Line total* columns, a *boards* count, and
  the total for all the boards in the BOM's head and in the TXT, CSV, XLSX
  and PDF exports. Look up all refreshes prices older than a week. DigiKey
  key… has *Prices in* (USD, EUR, GBP, CAD, AUD, CHF, SEK, PLN, JPY, CNY).
- BOM *Order → DigiKey / LCSC*: a CSV for DigiKey's BOM Manager or LCSC's BOM
  Tool with the quantities for all the boards (at least DigiKey's minimum
  order); lines without a number are named in the status line.

## [3.249.0] - 2026-11-23

Gerbers in the thermal map package.

### Added
- **Thermal map (ZIP)** now carries the board's Gerber and drill files (the
  same ones the board maker gets) in `gerbers/`. The manifest lists them in
  `files.gerbers` and gives `gerber_offset_mm` (0, −board height), which moves
  a Gerber point (origin bottom left) into the STEP's frame. Format
  `tubecad-thermal` stays version 1: both keys are new and optional.

## [3.248.1] - 2026-11-22

### Fixed
- The built-in TO-92 footprints have 1.07 × 1.5 mm pads with 0.7 mm holes
  (were 1.05 × 1.5 mm with 0.75 mm holes, as KiCad's TO-92_Inline): the ring
  across the oval is 0.185 mm, so JLCPCB's 0.18 mm minimum for 2-layer boards
  is met and For the board maker… no longer flags examples 01–03. The pads stay
  0.2 mm apart; a 0.7 mm hole takes the usual 0.45 × 0.4 mm lead.

## [3.248.0] - 2026-11-22

Files for the board maker.

### Added
- Board **Export ▾ → For the board maker…**: one ZIP for JLCPCB, PCBWay or a
  generic maker. Assembly: none, surface-mount parts, or surface-mount and
  through-hole. Files: Gerbers under the maker's names (Protel extensions for
  JLCPCB), drill files, the maker's BOM (JLCPCB: Comment, Designator,
  Footprint, LCSC Part #; PCBWay: its turnkey columns) and placement file, an
  IPC-D-356 netlist (317/327 records, CUST 0 units, NNAME aliases for long
  nets), fab notes and the assembly drawing. The choice is kept with the board.
- Placement rotations turned to the maker's zero: the app's SOT-23, SOT-223,
  SOT-89 and DPAK footprints a quarter turn to KiCad's IPC-7351 zero, then
  JLCPCB's own correction by package. A part's **Placement turn** (board
  inspector) adds its own.
- A check against the maker's published limits for the layer count (track
  width, drills, annular rings, via sizes, hole-to-hole spacing, board size,
  layer count, the board check's clearance problems), each line showing its
  spot; **Use maker's limits** raises design rules that are below them.
- **LCSC #** field on every part (inspector and BOM column, CSV/XLSX too).
- tests/boardmaker.test.mjs: file names and columns, rotations, IPC-D-356
  read back pad by pad against the board, the check and Use maker's limits.

### Fixed
- The plain Gerber ZIP's placement file gave SOT-23, SOT-223, SOT-89 and DPAK
  parts a quarter turn off KiCad's zero.

## [3.247.0] - 2026-11-22

Buses: a group of signals under one name, drawn and carried between sheets. LTspice import.

### Added
- **Buses** (`Shift+B`, the new **Bus** button after Label): a thick line drawn like a wire, corner
  by corner; a double-click or right-click ends it, selected, its name field ready. Names as in KiCad:
  `D[0..7]` (also `D[7..0]`), `{L R GND}`, `IN{L R}` (IN.L, IN.R). The bus itself joins nothing: the
  net labels on the wires leaving it do.
- **Right-click a bus → Take a signal: D2** puts a wire from the bus on the pointer with that member's
  net label at its end. A 45° entry is drawn wherever a wire leaves the bus.
- **Sheet ports** and sheet-symbol pins named like a bus carry every member's label to and from the
  sheet.
- **Checks**: a wire leaving a bus with no net label, and a label on a bus's wire that is not one of
  its members.
- **KiCad export** writes KiCad's own bus and its name label; **KiCad import** now draws the buses it
  finds, with their entries and names (it used to join their signals by name only).

- **Open LTspice schematic…** (File ▾; File ▾ → Open… and dropping an `.asc` on the sheet work too):
  an LTspice schematic as a circuit. Resistors, capacitors (polarised as electrolytics), inductors,
  diodes, zeners, LEDs, transistors, MOSFETs, JFETs and DC / SINE / PULSE / PWL / EXP voltage sources
  and DC current sources become the app's parts and simulate. Values as LTspice reads them (4k7,
  2.2Meg, M is milli). A `.model` / `.subckt` in the schematic or in a model file opened with it is
  used as written (a SPICE part). LTspice's own ICs, controlled and behavioural sources and switches
  are kept as boxes with their pins (from the `.asy` opened with it, else from the wires ending by it).
  Ground is ground, every other flag a net label; comments and commands go on the sheet as text.
  Checked on 193 schematics from public repositories: every one keeps the nets of its `.asc`
  (`tests/ltspice-field.mjs`).

### Fixed
- Right-clicking a part on the schematic threw an error and opened no menu (a menu command with no
  shortcut key).

## [3.246.0] - 2026-11-22

Net labels: name a wire, join wires by name on a sheet.

### Added
- **Net labels** (`L`, the new **Label** button after Wire, or Ground & connectors → Net label): a
  label names the wire it sits on, and every label with the same name on the same sheet is one net,
  as if wired. A label reaches only its own sheet (its drawing frame; on a hierarchical sheet, that
  instance), as KiCad's local labels do; sheet connectors and power rails still reach every sheet.
- **Double-click a wire** to put a label on it there, named after its net when it has a name.
- A new label takes the next free name, counting on from the last one (IN1 → IN2); the inspector's
  name field is ready for typing after a click. Shift keeps placing.
- The name is the net's name everywhere: the status bar over a wire ("wire · net IN_L"), the probe,
  the Transient tab's nets, the board (ratsnest, net list, design rules per net), the AI's view of the
  circuit, KiCad export (as KiCad's own local labels). A sheet connector's or rail's name wins.
- **Checks**: a label named like a sheet connector or rail it is not joined to, and one net with two
  label names.
- **KiCad import** brings local labels in as net labels (those a bus carries to another sheet, or
  that share a name with a hierarchical label, stay connectors). Checked against kicad-cli on KiCad's
  demo projects: the same results as before.

## [3.245.0] - 2026-11-22

Copy a built-in part to My library.

### Added
- **Copy to My library** for every built-in transistor, MOSFET, JFET and
  diode (113 parts), in the part's properties and on the parts panel's
  preview card. The copy keeps the built-in drawing and pin places, gets a
  SPICE `.MODEL` written from the app's own numbers (BJT with XTI/EG/XTB, so
  Temperature and Cooling work; germanium takes its 90 °C limit), the
  ratings, the built-in footprint (pins on their pads) and its 3D body.
  **Use the copy here** puts it in the selected part's place.
- tests/copypart.test.mjs: every copy simulates as the built-in part, DC
  within 0.01 % and AC within 0.01 dB from 100 Hz to 10 MHz, hot (60 °C) and
  self-heating too.

### Changed
- SPICE VDMOS models read `KSUBTHRES` (the threshold knee's smoothing); BJT
  models read the app's `ICBO`.
- A footprint's 3D body may be any built-in package the app draws.
- The SPICE part's Case list has TO-18, TO-5, TO-220F, TO-3P, TO-1, MP and SOT-9.

## [3.244.0] - 2026-11-22

3D bodies for drawn and imported footprints.

### Added
- **3D body** section in the footprint editor: a box, a lying cylinder
  (axial, leads bent into the pads on its axis), a standing cylinder (radial
  can), the closed silkscreen outline raised, a built-in package's body
  (TO-92, TO-220, TO-247, DIP, SOIC, SOT-23, D²PAK, chips, cans, bridges…), or
  none; moved, raised, turned and coloured, with a small 3D preview that turns
  with the mouse. A suggestion is filled in (DIP pads the DIP body, two
  drilled pads a lying cylinder, else a block over the silkscreen) and
  *Suggest a body* brings it back.
- The body is saved with the footprint (My library, the circuit) and used by
  the board's 3D view, STEP (true cylinders), the enclosure height check and
  the thermal map. Drawn footprints were a grey 5 mm block before.
- KiCad footprints keep their fabrication outline (F.Fab): one with no body
  set shows a box over it, or a can where it is a circle, with its height for
  the checks.

## [3.243.0] - 2026-11-22

Raise a hot resistor off the board.

### Added
- **Height above board (mm)** in the Board inspector for a lying axial
  resistor or diode (AXIAL-/DIODE- footprints): the gap between the board and
  the body, 0.4 mm usual, up to 15 mm. The thermal map counts the air under a
  raised body (mount "raised" in the thermal export), and the 3D view, STEP
  and the enclosure height check lift the body.
- The thermal map's hot-board note now suggests raising the lying part it is
  under (or standing it on end); its message and the new strings are in
  Russian too.

### Changed
- Example 07: the 1 W cathode resistors R13 and R14 are raised 6 mm; the
  board's hottest spot drops from about 112 °C to 104 °C and the hot-board
  note is gone.

## [3.242.0] - 2026-11-21

The thermal map in the layout, in the check list, and capacitor life.

### Added
- **View ▾ → Thermal overlay** (Board): the board's estimated temperature over the copper of the
  layout, for the side of the active layer, with its scale. It follows the board a moment after
  each change.
- **Thermal notes in the design rules check**, each at its place: the board hotter than 105 °C, a
  part whose body or junction is over its rating, an electrolytic over its rated temperature or
  with a life under 10 000 h. Limits in Design rules (Board temperature, max; Electrolytic life,
  min); one switch for the check. With a simulation they replace the distance rule for
  electrolytics near hot parts.
- **Electrolytics: Rated temperature and Life at that temperature** (105 °C, 2000 h by default);
  Look up fills both from DigiKey ("Operating Temperature", "Lifetime @ Temp."). The thermal map
  estimates the life at the capacitor's temperature (doubling per 10 °C under the rating, at most
  130 000 h): in the part's card, the checks and the export's `life_h`.

## [3.241.0] - 2026-11-21

The thermal map as files for other programs.

### Added
- **Export thermal map (ZIP)**: under the scale of the 3D view's Thermal mode and in Export ▾. One
  package in the frame of the STEP export: `<name>-thermal.vtu` (VTK XML UnstructuredGrid: the
  board's faces and edge as quads at the solver's grid, every part's solids as triangles;
  `Temperature_C` on the points, `PartId`, `Face`, `Power_W` and `HeatFlux_W_m2` on the cells),
  `<name>-heat-sources.csv` (a row per part: the names of its STEP solids, box, volume, heat and
  where it goes, body, junction and pad temperatures, limit, margin), `<name>-thermal.json` (the
  manifest, format `tubecad-thermal` version 1, for a program that reads the package), the picture
  with its scale, the STEP of the same moment and a README. `docs/thermal-format.md` describes the
  format for readers. Checked with the VTK library on examples 07, 14 and 17.
- The thermal result carries the heat flux of the board's faces.

## [3.240.0] - 2026-11-21

A thermal map of the board in the 3D view.

### Added
- **Thermal map** (Board → 3D view → **Thermal**, or `T`): the board and every part are coloured by their estimated temperature, from what each part dissipates in the last simulation. Valves count their anode, screen and heater; resistors, transistors, regulators, ICs, diodes and Zeners what the simulator gives, averaged over the cycle when a signal or the mains runs. A scale, the total heat, the board's hottest point, the hottest part and the parts over their limit are shown beside the view.
- **A card for the part under the pointer**: its heat, where it goes (into the board, to the air, to a heatsink), its body, case or bulb temperature, and for a semiconductor the junction temperature against its limit (Rth junction-to-case from the rated dissipation, (Tj max − 25 °C) / Ptot; a transistor with Cooling set keeps the simulation's own junction and heatsink temperatures).
- **Conditions**, saved with the board: ambient (40 °C by default, a closed valve chassis; 25 °C for an open frame), chassis (open frame, vented, closed), how the board lies (parts up, parts down, upright), and heat as simulated or at idle. A slider lets the copper and silkscreen show through the colours.
- **Heat paths by how a part sits**: a lying resistor through its two leads and the air gap under its body, a standing one through its short and long lead, SMD parts through their pads, valves by their bulb's radiation onto the board and the parts beside them. A TO-220, TO-247 or similar case dissipating 2 W or more is taken to be on a heatsink of 1.5 °C/W; the new **Heat path** field of such a part in the Board inspector sets a heatsink of its own °C/W, the tab bent over onto the board's copper (right-angle mounting), free air or the chassis.
- **Save PNG** in the thermal map draws the scale, the ambient and the chassis into the picture (`…-thermal.png`).
- The Circuit CAD sends every part's dissipation to the board with the netlist (`heat`).

### How it is worked out
- `board-thermal.js` (no DOM, tested in Node): the board as a plate in two sheets (top and bottom copper, the laminate between, the plated holes joining them) on a grid of about 1 mm, the copper's real coverage per cell, natural convection (by the face's orientation) and radiation from both faces; every part a node with its surface to the air and its leads or pads to the board; conjugate gradients, a second or less for a 230 × 130 mm board. An estimate, about ±15 °C: the air inside a chassis is not simulated.

### Tests
- `tests/boardthermal.test.mjs`: energy balance, the surface laws on an isothermal board, lying and standing resistors, a TO-220 on a heatsink, in free air and with its tab on the copper, a valve's heater and radiation, shaped boards, the colour scale. The browser tests open the thermal map on an example.

## [3.239.1] - 2026-11-19

### Fixed
- Tests: the browser check "opening a link over a circuit asks first" failed now and then in CI (three times since 8 November). The test page had restored the same circuit, and the link's fragment leaves the address before the design is unpacked, so the test's wait could end before the question was asked. It now waits for the design itself to be loaded. The app was right all along.

## [3.239.0] - 2026-11-19

Add part… draws regulators, references, comparators and optocouplers as what they are, and the parts library takes a whole folder or a ZIP.

### Added
- **Add part…: regulators, shunt references, comparators, optocouplers and zeners have their own drawings** instead of a box. A 7805 or LM317 is the regulator box with IN, OUT and GND or ADJ; a TL431 the reference diode; an LM311, LM393 or LM339 a comparator; a 4N25 an optocoupler (with its base pin when the model has one); a BZX55 a zener.
- **The program finds which pin of such a model is which.** Makers' models mostly number their pins. The pin names and the note above the model are read where they say it; otherwise the model is tried in a small test circuit every way round and the one way that behaves as the part should is taken (a regulator holds its output against line and load with only milliamps in its third pin; a reference holds 2.5 V stiffly and twice that on a divider; an optocoupler's collector falls with the LED lit and nothing passes between the sides; a comparator's output follows its inputs). Names and notes are checked in the same circuit, so a wrong note does not get through. Checked on about 100 regulator, reference and optocoupler models of the public library.
- **Pins of the model** in the dialog shows how the pins were found and lets you change them; when the program cannot tell, it asks you to set them before the part is placed.
- **Regulators and references choose a case and a pin order** like transistors (TO-220, TO-92, SOT-223, DPAK, D²PAK, SOT-89; the usual order for the number is offered: 7805 in-ground-out, 78L05 out-ground-in, 79xx ground-in-out, LM317 adjust-out-in). Optocouplers go into a DIP-4 or DIP-6 (new footprints), comparators into a DIP-8 or SOIC-8.
- **Dual and quad comparators** become library parts with a unit per comparator, like op-amps; a quad is pinned as the LM339.
- **Parts library: Add a folder…** takes a whole folder at once (a `.pretty` folder, or a library's folder with symbol libraries and footprint folders inside). **Add from KiCad files…** also takes a ZIP, and files, folders and ZIPs can be dropped on the dialog. At most 3000 footprints are taken in one go.

### Fixed
- A regulator or reference built of several transistors was drawn as one Darlington transistor; a subcircuit with more than two transistors is no longer taken for a transistor.

### Tests
- `tests/addpart.test.mjs`: families of part numbers, each new kind recognised from the project's own test models (`tests/fixtures/oddparts.lib`) and then simulated on its found pins, a wrong note caught, comparator packages, the footprints. `tests/partlib.test.mjs`: a ZIP of a library, stored and deflated. e2e 08c (ZIP, folder, drop) and 08d (the new parts through the dialog, setting the pins by hand).

## [3.238.0] - 2026-11-19

### Fixed
- Transient: example 07 (5Ц4С supply) stopped at its first step ("did not converge at t = 50 ns"; at 3.35 ms from zero or on a 20 ms run). Two causes: the mains sine starts at its peak while the operating point had it at 0 V, and the step control extrapolated across that jump; and a rectifier anode that stopped conducting left the transformer's leakage inductance nowhere to go. t = 0 is now a corner when a source starts away from its DC value, and each rectifier anode has 5 pF to its cathode (estimated). Example 07 runs 20 ms in under a second and matches ngspice within 1 %; all 20 examples run a 20 ms transient.

## [3.237.0] - 2026-11-19

The other parts checked for the relays' bugs: what a part shows with a signal on, and the Transient tab's pin currents.

### Fixed
- **Parts a signal drives no longer read "at rest".** A signal-driven run kept only the operating point (the circuit with no signal), so a rectifier meter on audio read 0, a neon on a sine's peaks read dark, an LED or a rectifier fed by the generator showed no current, a magic eye on a rectified level stayed open, a battery's runtime ignored the signal's drain and a class-B output transistor showed its idle dissipation only. The run now also keeps its averages over the cycle; the inspector shows them as rows *with signal*: a meter's reading (and its needle), a diode's and an LED's average current, a neon or gas regulator *lit N % of the time*, a magic eye, a battery's load and runtime, a vactrol's cell (average and swing), a nixie's digit, and the *Dissipation with signal (avg)* of transistors, op-amps, power amplifier ICs, regulators, TL431s and zeners. Needles, lamps and LEDs on the sheet follow the averages when Animate is off.
- **Checks and the BOM's Sim. max take the worse of rest and signal**: a transistor, a power amplifier IC or a zener over its rating with the signal on, an LED over its maximum current on average, a diode's or a vactrol's or a nixie's current, a neon's.
- **Transient pin currents add up**: a capacitor's current was taken by backward Euler while the step used the trapezoidal or Gear rule (up to 3 % off at a node, more in a switching transistor's edge); it now uses the step's own rule. A diode's stored charge (TT), a transistor's transit-time charges and a MOSFET's gate charges are now in its pins' currents, so a 1N4007's reverse recovery shows in `I(VD1.A)` and a switch's storage time in `I(Q1.C)`.
- **A saturated op-amp (a comparator) read its supply currents and dissipation wrongly** at the operating point (an LM4562 showed −98 mA into V+): they are now its solution's own.
- **Ideal inputs read zero in the Transient tab** (a 555's trigger and threshold, a controlled source's control pins) instead of "not in this run: run again"; a connector says it carries no current of its own.
- BOM: a pilot lamp is listed by its trade number, #47.

### Tests
- `tests/signal-avg.test.mjs`: a half-wave rectifier's average current with the signal, a neon on 115 V peak lit part of each cycle, the pin currents of an RC, a switching 2N3904 and a recovering 1N4007 adding up at their nodes, a saturated op-amp's DC currents. Browser tests (`tests/e2e/06b-signal-parts.mjs`): a rectifier meter, a neon and an LED on a generator in the inspector, Checks and the sheet; a 555's trigger current and a terminal block's in the Transient tab.

## [3.236.0] - 2026-11-18

Relays: the armature's release time.

### Added
- **The armature lets go after the datasheet's release time** (G5LE-1 5 ms, G5V-2 3 ms max). It follows the coil's current up at once (the coil's inductance already gives the operate time) and lags it down, so a transistor cutting the coil off with nothing across it opens the contacts 5 ms later (was at once), and over a freewheel diode a G5LE-1 drops out in 12.9 ms (was 10.0 ms). The inspector lists the release time.
- **The SPICE export writes the armature** as a node (a 1 F capacitor charged at once and discharged through the release time constant) with the contacts' switches on it; ngspice on that export gives 6.01 ms to pull in and 12.88 ms to drop out, as the app.

### Changed
- **A DC coil on mains AC now holds** through the zero crossings, which last less than the release time; the inspector and Checks say its armature buzzes. At a few hertz it still chatters (12 V rms 5 Hz on a G5LE-1: pulled in about 80 % of the time).

### Tests
- `tests/switching.test.mjs`: pull-in and drop-out over a diode against ngspice on the SPICE export, the release time with a transistor and nothing across the coil, AC on the coil holding at 50 Hz and chattering at 5 Hz. Browser tests: the inspector and Checks for both.

## [3.235.0] - 2026-11-18

Basic editing checked in the real app (place, wire, move, rotate, mirror, delete, undo and redo, copy and paste, zoom and pan, save and open, in the schematic and on the board), and group selection and copying with Shift made complete.

### Added
- **Shift+drag copies** (Ctrl+drag too): in the schematic, hold Shift and drag a part or wire and a copy of the selection, with what you grabbed, follows the pointer while the originals stay. The copy gets letter codes of its own and the wires inside it, and stays selected; one Ctrl+Z takes it back, and a copy dropped back where it started is not added. On the board Shift+drag copies the selected tracks, vias, mounting holes and texts (parts come from the schematic, and the status line says so).
- **Right-to-left selection box in the schematic**: dragged right to left the box takes everything it touches, left to right (as before) what lies wholly inside, as on the board. A sheet frame is taken only when the box holds all of it.
- **Ctrl+click** adds a part or wire to the selection, or takes it out, like Shift+click (schematic and board); Ctrl with the box adds to the selection.
- **Esc while dragging** puts the parts (or the copy) back where they were, in the schematic and on the board.

### Fixed
- **A selected group turns and mirrors as one drawing.** Space (or R) and M used to turn or flip each part of a selection where it stood, so the wires between them came apart. Now a group of two or more parts, or parts with wires, turns 90° about its middle and mirrors about it, the selected wires going round with it and the wires to parts left out stretching to stay on their pins. Space while dragging a group turns it the same way.
- Dragging a wire that is part of a selected group moves the whole group; before, it slid that one wire sideways and dropped the rest of the selection.

### Tests
- e2e `01b-group-editing`: box inside and touching, Shift and Ctrl+click in and out, Shift+box, group drag with a wire stretching to a part left out, Shift+drag and Ctrl+drag copies (letter codes, own wire, one undo, dropped back = nothing), Esc during a drag, the group turned and mirrored with every connection kept, undo and redo, copy and paste and delete of a group. e2e `07-board`: Ctrl+click and Shift+click, Shift+drag copying a via and a hole, a part not copied, Esc during a drag.

## [3.234.0] - 2026-11-18

Relays tested in the app: a transistor-driven G5LE-1 and a G5V-2 (both poles, an audio signal through the contacts) on DC, pulses and AC, in Live, Transient and Animate, with their BOM rows, SPICE and KiCad exports and board footprints. Pull-in (6.1 ms) and drop-out over a diode (8.2 ms) read as before; these were wrong:

### Fixed
- **A coil on AC or pulses read "at rest"**: a run driven by a signal generator reported the relay at its operating point with the signal off, while its contacts were switching in the waveforms. It now reads the share of the cycle it is pulled in (*pulled in 61 % of the time* for 12 V rms 50 Hz on a 12 V G5LE-1) and the coil's AC rms.
- **The contacts did not move under ∿ Animate**: they were drawn at the settled state. The run now records each relay's state at the animation's frames, and the contacts open and close with the cycle.
- **The Transient tab refused every pin current of a part with more than two pins** (`I(Q1.C)`, `I(U1.3)`, `I(K1.A1)`: "has another pin on the same net"), comparing the pin with itself. A relay's coil pins now give the coil's current even when its common contact sits on the coil's supply.
- **The BOM's relay part number** is Omron's ordering code, `G5LE-1 DC12` (was `G5LE-1-12VDC`, which no distributor lists).

### Added
- **Checks: a relay coil a transistor switches with nothing across it** (no diode, zener, varistor or RC snubber): its kick-back reached 3.9 kV on a 2N3904's collector in the transient.
- **Checks: a DC coil with AC across it chatters**; the inspector notes it too. A coil switched by pulses no longer gets "it may not pull in" for its average voltage.

### Tests
- `tests/switching.test.mjs`: a DC coil on 50 Hz AC, the share of the cycle pulled in against its NO contact's waveform, and its state at every animation frame. Browser tests: the diode check, the chattering coil in the inspector, Checks and Animate, a multi-pin part's current in the Transient tab, the BOM's ordering code.

## [3.233.0] - 2026-11-18

Speed: every engine of the app was profiled on the 20 examples and 13 test boards, and the slow ones made faster with the same answers as before (the same check messages, pours, routes and layouts, compared board by board).

### Changed
- **The board's check on every edit is about 5 times faster** (connectivity, teardrops, pours, the rule check: 450 ms → 85 ms on example 07, 250 ms → 35 ms on example 20; all 33 boards together 5.4 s → 0.9 s). Two copper items are never nearer than their bounding boxes, so the checks that go through every pair of items work out the exact distance only for neighbours; the widest clearance any two nets of the board need bounds how far apart a pair is still looked at. The pour's raster tells "within r" from the squares where they are not within a hair of each other, and its flood fill no longer makes four arrays a cell. Same messages, pours and ratsnest on every board.
- **The grid router is 1.4 to 1.9 times faster on real boards** (Auto-route from bare: example 07 10.4 s → 6.7 s, example 20 6.8 s → 3.0 s in the Board window), with the same tracks and vias. The price map of other nets' copper is carried from one net to the next (each net's cells at its different distances lie inside one another, so only the rings between them come off or go on, and which net a cell's price is for is worked out only where a conflict asks); a state bettered after it went into the queue is not looked at twice; the search's state and its queue sit side by side in memory; a pad's entry cells keep the cells their tails are priced at; walls are stamped without a square root wherever the squares already tell.
- **Design from scratch takes less than half the time** on a computer with cores to spare (example 14: 20 s → 8 s). Its nine layouts are made side by side, and the grid router's first run on each of the three layouts picked starts ahead of its turn, on up to three more background workers. Each step gets the same board and gives the same answer as before, so the board that comes out is the same.
- **An edit that leaves the circuit electrically as it was no longer runs the simulation again**: a part moved with its wires, a label, a note or a sticker builds the very netlist of the last run, whose result is kept (on example 07 that was 2 s of work an edit). A quick run's unsettled result is still followed by the full run.
- Measured and left as they were: the simulator's own solver (tuned in 3.205.0; its profile is flat, and keeping the history terms of a step from one Newton iteration to the next made no measurable difference), the 3D view and STEP export (2 to 35 ms a board), and the layouts themselves (0.5 to 1 s each, now side by side).

### Tests
- `tests/board.test.mjs`: no two copper items are nearer than their boxes, and the raster's shortcut agrees with the exact distance on every grid point; `tests/pathfinder.test.mjs`: the same board routed twice gives the same copper; e2e: moving the whole circuit keeps the simulation's result, changing a resistor runs it again.

## [3.232.0] - 2026-11-17

### Added
- **More app settings** in *View ▾ → Settings…*, grouped: *Animations* (Part animations, and **Animate speed**: one slowed-down cycle in 1, 2, 3, 5 or 10 s), *Simulation* (**Live time limit**: 1, 2.5, 5 or 10 s before a Live run stops), *New circuits* (**Created by** and **Legal owner** written into the title block of every new circuit and sheet; the **sheet** format and orientation File ▾ → New offers; **Mains** 230 V 50 Hz, 220 V 50 Hz, 240 V 50 Hz, 120 V 60 Hz, 100 V 50/60 Hz for a new AC mains part, a new generic power transformer's frequency and a new Hammond transformer's nearest primary tap), *Start-up and view* (language, start screen at launch, Live, windows as tabs, legend: the menus' own switches, gathered), *Board* (measure units mm, mil or inch; an open Board window follows) and *Keys* (whether an AI key and a DigiKey key are saved, Edit… opens each dialog). Parts already placed and files opened keep their values.

## [3.231.0] - 2026-11-17

### Added
- **Settings: Part animations on or off.** *View ▾ → Settings…* opens the app's Settings window with one switch for every part at once: LEDs, neon lamps, gas regulators and mercury vapour lighting up, lamps and tube heaters glowing, red-hot anodes, magic eyes, nixie digits, meter needles and relays pulling in. Off, every part is drawn plain, as on paper (the power-on playback that lights LEDs is skipped too); the simulation and its numbers are unchanged, and ∿ Animate still runs the current along the wires. Kept in this browser and followed by its other windows at once.

## [3.230.1] - 2026-11-16

### Fixed
- **Vaults → Import backup…**: the hidden file input stays in place when the vault list redraws (after *Back up*, say), so the picked ZIP is always read. 3.230.0 was never released, so this release brings the Vaults window too.

## [3.230.0] - 2026-11-16

Vaults: on the server, in a folder, in this browser, managed in one place (as in MöbiusCAD).

### Added
- **File ▾ → Vaults…** (`cad-vaults-ui.js`; also *Vaults…* beside Kept in, *Manage vaults…* at the end of the Kept in list, and *Vaults…* in the project manager): every place projects and revisions can be kept, in three groups as MöbiusCAD's Vault menu: **On the server** (aerocat.tech), **In a folder on this computer** (*New vault in a folder…*, *Open vault folder…*, the folders used before) and **In this browser** (the vaults kept there, *New browser vault* with a name, *Import backup…*). The vault in use is marked *In use*; the others have **Use**. Each vault has **Back up** (all its files as one ZIP); a folder has **Forget** (its files stay), a browser vault **Delete…** (for good, after a question that counts what goes with it).
- **Browser vaults**: the same vault files kept in the browser's own private storage (OPFS, `tubecad-vaults/<name>/`): no folder to pick and no leave to give, and they save in **Safari and Firefox** too, where a folder can only be read (Safari before 26 writes through a worker). The page asks the browser to keep its storage when space runs short.
- **Import backup…** turns a backup ZIP into a new browser vault (its own name and id when the original is still in this browser, else its id, so saved files and `#rev=` links still find it).
- **A new vault in a project's folder** offers the designs already there (`*.json` at its top and in its subfolders) as projects, each file as its first revision, where they are. *Open vault folder…* on a folder with no vault asks before making one; *New vault in a folder…* on a folder that holds one opens it.
- **Copy to…** in the project manager copies a project to any other vault (folder or browser) or to aerocat.tech, not just between the site and one folder.

### Changed
- **Kept in** groups its list: On the server / In a folder on this computer / In this browser, then *Manage vaults…* (*New vault…* when there is none). *Add a folder…* and *Forget folder* moved into the Vaults window.
- When nothing is set up yet (away from aerocat.tech), Revisions opens on the Vaults window; away from aerocat.tech the default is a vault wherever the browser can keep one (a browser vault counts).
- The Revisions dialog and the project manager say *Browser vault <name>* for a vault kept in the browser. Russian labels, both manuals and the README updated.

## [3.229.0] - 2026-11-16

### Changed
- **Lamps glow.** An incandescent lamp lights up on the sheet with a halo of light round the bulb (wider and brighter with its light) and its filament (the cross) shining hotter than the glass, dull red to warm white. A neon lamp gets an orange halo and glowing electrodes.
- **Lamps under ∿ Animate** follow their current through the filament's heat: each lamp model has a thermal time constant (about 20 ms for a #1869 to 0.1 s for a 60 W bulb) and the light comes from the power it holds, so a lamp a slow 555 flashes blinks, fading in and out, while one on mains or an audio signal holds steady. Before, a lamp showed only its settled average, lit steadily even in a flasher.

## [3.228.0] - 2026-11-15

### Changed
- **Germanium transistors in the parts panel.** All 20 germanium BJTs (AC127/AC128, AC187/AC188, OC71, NKT275, 2N404, AD149, AD161/AD162; USSR MP39B, MP40A, MP41A, MP42B, MP25B, MP26B, MP38A, GT402G/GT404G, P213B) are listed under Semiconductors › *Germanium transistors*, at the bottom of the transistors, Western first, then USSR, pairs side by side. Before, only AC128, AC127 and MP39B had rows; the rest were reachable only through search or a transistor's Type list. The rows work as every other part: search, Favorites, Recent, drag onto the sheet. The preview card of a germanium part adds a line on what sets it apart (VBE about 0.2 V, low fT, leakage doubling every 10 °C, pinouts vary). Russian labels and manual updated.

## [3.227.0] - 2026-11-15

General-purpose simulation: logic and mixed-signal.

### Added
- **Logic simulator** (`sim-digital.js`), event-driven beside the analogue solver as XSPICE's: states 0, 1 and X with strong, resistive and high-impedance strengths resolved on shared nets, transport delays (a later event replaces a pending one), threshold crossings of analogue inputs cutting the time step, logic events as breakpoints, outputs ramping over their transition time. At the operating point the logic and the analogue are iterated together without delays; the frequency response sees each logic output as its rails. Results carry the logic nets (`result.digital`).
- **XSPICE `A` devices in SPICE parts**: gates, buffers, open collector/emitter, tristate, pull-ups, `d_dff`, `d_jkff`, `d_tff`, `d_srff`, `d_dlatch`, `d_srlatch`, `d_fdiv`, `d_lut`, `adc_bridge`, `dac_bridge`; vectors, `~` and `NULL`. `d_osc`, `d_source`, `d_state` and `d_ram` are refused with the reason.
- **Logic ICs** (Integrated circuits › Logic): 74HC00/02/04/08/14/32/86, 74HC74, 74HC393, 74HC4040, CD4001/4011/4013/4017/4040/4069/4070/4093/40106. One symbol per gate, flip-flop or counter (DD1.1 … share one DIP-14/16, SOIC from the order code), analogue pins around the logic (thresholds as shares of the supply, Schmitt hysteresis, input capacitance, clamp diodes, rail-to-rail outputs behind 50 or 300 Ω, the datasheets' delays). Checks know their inputs, outputs and supply pins.
- **Logic source** (Sources): a clock or a bit pattern at set levels behind an output resistance.
- **Transient tab**: *Logic* shows a pane as lanes (high, low, X hatched; a voltage thresholded at 30/70 % of its swing), the readout gives 0, 1 or X; the logic nets are listed under *Logic nets* in + Plot a net and typed as `D(DD1.1:Y)` or `D(U3:q)`.
- **SPICE export** of logic ICs as XSPICE subcircuits (`LOGIC_74HC14` …: `hyst` and `adc_bridge` inputs, `d_` models, rail-scaled `dac_bridge` outputs; a ripple counter as toggle flip-flops, the 4017 as a Johnson ring with decoding gates) and of a logic source as `PULSE`/`PWL`; a circuit with logic runs from zero (`uic`).
- `tests/digital.test.mjs`, `tests/digital-ngspice.mjs` (eight XSPICE benches and every logic IC against ngspice, edge for edge), e2e part `10b-logic`.

### Fixed (field test against ngspice)
- From zero, a flip-flop whose active-low preset and clear are tied to the supply started at X (the logic read the supplies at 0 V); it now starts at its initial state, and a clock that rises within the first step still counts, as in ngspice.
- The SPICE export named its nets `N1`, `N2` …, which ngspice reads as a model when a card is called `N1` (as BSIM cards often are); the nets then go out as `NET1` ….

## [3.226.0] - 2026-11-14

Schematic: hierarchical sheets, built on reusable blocks; board: copy a channel's layout to the others.

### Added
- **Hierarchical sheets** (`cad-hier.js`). *Edit ▾ → Make sheet from selection…* (right mouse button, *Make sheet…* in the inspector of a selection) moves the selected stage to a sheet of its own, sized for it, and puts a **sheet symbol** in its place: a box with a pin wherever a wire crossed the selection's edge, named after the net (or the pin it reaches, `R2.1`), standing where the wire left the stage so the outside wiring is unchanged. Ground crossings get ground symbols on either side instead of ports; wiring crossing the edge several times as one piece gets one port; wires left ending in nothing are taken back to where they meet something; a part outside with a pin inside the box is named and nothing changes. Checked on both halves of all 20 examples: every net the same.
- Palette (*Ground & connectors*): **Hierarchical sheet** (an empty box with a sheet of its own) and **Sheet port (hierarchy)** (name, signal direction in/out/both/supply, side on the box). A port on a sheet is a pin of its box: renaming renames it, deleting removes it, the box grows for new pins.
- Step in by double-clicking the box (*Open sheet*), out with **Alt+Backspace** (*Up to the sheet above*), which selects the box. The sheet list indents sheets under their parent (↳) with each instance's name.
- **Instances**: *Place another instance* (inspector, or Blocks… → Place) adds a box with a sheet and designators of its own; *Instance name* per box (Left, Right). A port joins only its own instance's pin. A value, part or wire changed on any instance's sheet changes on every instance's sheet, and the instance you edited becomes the drawing for the others (designators, connector names and identities kept). Sheets inside sheets; a sheet holding its own symbol is refused. Deleting a box deletes its sheet; Undo restores it.
- The simulation, BOM, ERC, board netlist and saved file see the flat circuit; KiCad export writes every sheet as its own schematic, ports as global labels.
- **Board: Route ▾ → Copy layout to other copies**: select the parts of one placed and routed copy of a block or sheet instance; every other copy gets the same placement, turn, side and mounting at the same distances (anchored on its part matching the first selected; copies still waiting below a fresh board go beside the first), with the tracks and vias of its own nets (shared nets such as ground and supplies untouched; locked parts and copper stay put). Board netlist parts carry their block tag.
- **Blocks**: a newly placed copy's sheet connectors are renamed at once (IN → IN_2, IN_3), so copies never join by accident; the dashed outline numbers the copies (Channel · 2/2); a copy whose drawing differs from the block (parts moved, added inside, taken out) says so in the inspector with *Update block from this copy*; *Export library…* / *Import library…* (`tubecad-blocks.json`) move the block library between browsers.
- **Panel**: oval holes of the boards read from Gerber ZIPs come through: KiCad's routed slots (`G00`/`M15`/`G01`/`M16`) and `G85` slots are read and written to the panel's drill file as `G85` slots (they were left out with a note; seen on two real KiCad 8 boards). Sizes in the Panel dialog show to 0.01 mm.

### Fixed (field test)
- A new copy of a block whose drawing had two connectors of one name (a feedback loop drawn with two NFB connectors) gave them two different names (NFB_2, NFB_2_2), opening the loop in the copy; one name now gets one new name in a copy. Connectors named like a supply (+325V, B+, −15V, VCC, 12V) or used in three places or more keep their names, so a copy still reaches the power supply. A copy placed from the library into an empty circuit keeps its names.
- A second instance of a hierarchical sheet shared its sheet's connectors with the first (two channels joined through NFB); a new instance's connectors are renamed as for a block's copy.
- Copy layout to other copies left an older layout's copper where the copy now stands, shorting nets; that copper is cleared.

- Tests: e2e part `05c-hier` (make sheet on example 03 with nets compared, step in and out, second instance, sync of values and parts, delete and undo, nested sheet, save and reopen, KiCad sheets, simulation, palette sheet and port) and a Copy layout check in part 07.

## [3.225.0] - 2026-11-14

General-purpose simulation: BSIM MOSFET models.

### Added
- **BSIM3v3 and BSIM4 MOSFETs** in SPICE parts: `.MODEL … NMOS/PMOS (LEVEL=8/49)` runs BSIM3 3.3.0 and `LEVEL=14/54` runs BSIM4 4.8.2, ported line by line from ngspice's sources (`bsim3.js`, `bsim4.js`, generated by `scripts/bsim/port.py`; Berkeley's licence notices kept). Binning, temperature, the charge model (waveform and frequency response), noise as 2/3·gm, BSIM4's bias-dependent Rd/Rs (`RDSMOD=1`), body resistor network (`RBODYMOD=1`) and gate resistance (`RGATEMOD=1`) as inner nodes; `RGATEMOD=2/3` and the non-quasi-static modes are refused with the reason. Sheet resistance (`RSH` × `NRD`/`NRS`) is added as SPICE does.
- A four-pin MOSFET symbol (`nmos4`/`pmos4`, bulk on the right) offered for a lone BSIM model; the SPICE export writes the model with its level.
- `tests/bsim.test.mjs` (engine) and `tests/bsim-ngspice.mjs` (in `npm run test:ngspice`): device curves in six configurations, an OTA and two common-source stages (operating point and AC to 10 GHz), inverter DC sweeps, transient inverter chains and a five-stage ring oscillator, all against ngspice.

## [3.224.0] - 2026-11-14

Board design: panels.

### Added
- **Panel** (Board window, Export ▾ → Panel…): several copies of the board, or other boards read from their Gerber ZIPs, on one panel. Each board has rows, columns and a quarter turn; the boards come apart by tabs with mouse bites across a routed gap (tabs found by rays from each board's sides to the rail or the next board, so any outline works, round boards too) or along V-score lines from edge to edge (refused where a line would cut a board). Rails top and bottom, left and right, all round or none, with 3 fiducials (on the bottom too when it has SMD parts), 4 tooling holes and the panel's name on the silkscreen. A picture of the panel as it will be routed; Export panel Gerbers (ZIP): every layer, Edge_Cuts with the tabs, a V-score file, drill files with the bites and tooling holes marked (X2 `MechanicalDrill,Breakout` / `Tooling`, fiducials `FiducialPad,Panel`), a placement file with references numbered by board, a README.
- Reading Gerber and Excellon files back (`BoardPanel.parseGerber`, `parseExcellon`, `pieceFromFiles`, `unzip`, stored and deflated ZIPs): arcs, regions, KiCad's RoundRect pads, X2 file functions or KiCad/Protel file names.
- `board-panelize.js` (layout, tabs, files; no DOM) and `board-panel-ui.js` (the dialog); `tests/panel.test.mjs`; an e2e check in part 07.

### Changed
- The board's undo history leaves out the panel (`board.panel`, which can hold whole boards); Undo keeps the panel as it is.

## [3.223.0] - 2026-11-14

Board design: fixes from a field test on real boards (4- and 6-layer versions of two valve amplifiers with planes and a split plane, push and shove on three routed boards, a differential pair and a length group on a new balanced-input board).

### Fixed
- **Routing by hand past a square or rectangular pad**: the clearance shown while routing measured every pad as a rounded shape, so a diagonal passing a square pad's corner was accepted and then reported by the check (seen on a TO-247 pad). It now measures the pad as the check does, and the other bend is taken when that one keeps the clearance. Push and shove uses the same measure for what it must not run into.
- **A track joining two pins of one part** (a transformer's or a socket's) is allowed as close to a third pin as the nearer of its two pins is; it took the farther one, so a straight run from pin 3 to pin 2 beside pin 1 was accepted while drawn in two pieces and reported once its corners were merged.
- **Push and shove** near a track's end on a pad: the pushed track now jogs out from the pad itself, steeper than 45°, instead of giving up with "would move the track's end". Only a track whose end the new one reaches past still refuses.
- **Route the partner alongside** failed whenever the partner's pads sat further apart than the pair's gap (any connector or through-hole pad: "too close to XT1-1"). The partner now fans in from its own pad with a 45° bend and runs beside the track from just past it, and fans out at the far end the same way; of the two sides, the shorter partner wins.
- **Add a meander** asked for 4 spacings of straight segment where one bump needs 3, and gave up on a short segment; it now tries the runs closer together, down to the track width plus the clearance. "1 turns" reads "1 turn".

### Added
- `BoardHs.subPath` (a stretch of a path by length along it), with tests for it, the closer meander runs, the push at a track's end and the pin-to-pin allowance.

## [3.222.0] - 2026-11-14

General-purpose simulation, part 4: switching converters checked against ngspice.

### Added
- `tests/smps-ngspice.mjs` (in `npm run test:ngspice`): a 12 V to 5 V buck, a 5 V to 12 V boost, a 24 V to 5 V flyback (coupled windings, RCD snubber, RC across the output diode) and a class-D half bridge (1 kHz sine against a 250 kHz triangle, body diodes, LC filter), each switched by SPICE switches and started from zero, run in the Transient engine and in ngspice's `.tran`. All four agree: the start-up waveform within 0.2 % of its swing (limit 2 %), the output's average over the last periods within 1 % and its ripple within 10 %, the switching node's average within 1 % of the input.
- Manual (*How it steps*) and README: which converters are checked, and why an undamped switching edge (leakage against a diode's capacitance) costs many steps, here as in SPICE.

### Notes
- ngspice's `SW` model reads only `VT`/`VH`; PSpice's `VON`/`VOFF` are ignored there (it switches at 0 V), while this program takes them as PSpice does. The benches use `VT`/`VH` so both read the same switch.

## [3.221.0] - 2026-11-14

General-purpose simulation, part 3: DC and temperature sweeps, and measurements.

### Added
- **DC sweep** (SPICE's `.dc`): the Transient tab's first list switches between *Transient* and *DC sweep*. Sweep any numeric value of a part (a supply's voltage, a current source, a resistor, a pot's wiper…) or the temperature of every transistor (built in or in a SPICE part, by its own XTI/EG/XTB data), from/to, 2 to 1001 points, linear or log. Each point starts from the one before; a value with no operating point leaves a gap and is counted. Traces, currents, expressions, panes, cursors, the reference run and the CSV work as in a transient, against the swept value.
- **Measurements** (SPICE's `.meas`): *+ Measure…* under the table adds a row worked out over the span shown or from cursor A to B, refreshed on every run, zoom or cursor move: maximum, minimum, peak to peak, average, RMS, integral, value at, slope at, first crossing of a level, rise and fall time (10–90 %), overshoot, settling time (2 %), period, frequency and duty cycle.
- Engine: `dcSweep(netlists, {x})` (warm-started Newton per point, operating-point fallback) and a `dcsweep` worker job; `WaveMath.measure`.
- `tests/dcsweep-ngspice.mjs` (in `npm run test:ngspice`): six circuits (diode and resistor, zener knee, BJT output curve, BJT bias against temperature, MOSFET transfer, current-fed diode) against ngspice's `.dc`, every point within 0.5 % of the swing plus 1 mV.

## [3.220.0] - 2026-11-14

General-purpose simulation, part 2: the Transient tab's waveform viewer.

### Added
- **Currents and expressions as traces.** The box next to *+ Plot a net* takes `I(R3)` (into a two-pin part's first pin), `I(Q1.C)` (into one pin), `V(OUT,IN)`, and arithmetic over the run: `+ − * / ^`, SPICE number suffixes, `abs sqrt exp ln log10 db sin cos tan atan sgn min max pow`, `d()` (derivative), `integ()` (running integral), `time`, `pi`. Units follow (V·A = W, V/A = Ω, d(V) = V/s, ∫A = C) and label the axes, the readout, the table and the CSV. A mistake is named before it becomes a trace. The list offers every net and every part's current.
- **Panes.** *+ Pane* adds a chart with its own scale under the others; traces go to the pane picked, ⇅ moves one, × removes a pane. The panes share the time axis, zoom and cursors.
- **FFT.** A pane shows its traces as a spectrum (dB, log frequency) over the time shown or from cursor A to B, Hann-windowed so a sine reads its own amplitude; the strongest line of each trace is named.
- **Cursors A and B.** Click for A, Shift+click for B: their times, Δt and 1/Δt; the table adds each trace at A, at B and B − A, and its figures cover A to B.
- **Reference run.** *Keep as reference* keeps the traces; later runs draw them dashed under the new ones.
- The engine's free transient records every part's terminal current when asked (`opts.currents`, `result.pinI`; a capacitor's from its charge over the step).

### Tests
- `tests/wavemath.test.mjs`: parsing, units, d/integ, error messages, the FFT against a sine and a square's harmonics, and recorded currents against an RC's exact current.
- e2e (Transient tab on example 08): a second pane with a resistor's current and an expression of it, a typo refused, the FFT's peak at the 555's frequency, cursors A/B with Δt and their columns, a reference run drawn dashed.

## [3.219.0] - 2026-11-14

Board design plan, phase B4: impedance, differential pairs and matched lengths.

### Added
- **Impedance calculator** (Board ▾): a track's Z₀ and a pair's Zdiff on each copper layer from the layer stack (microstrip outside, stripline inside; Hammerstad-Jensen and IPC-2141A), delay per mm, and the width for a Z₀ or the gap for a Zdiff.
- **Board setup → Dielectric εr and Dielectric (mm)**: the thickness of each dielectric between copper layers as the fab lists it (empty: the board's thickness shared out); the KiCad stackup uses them.
- **Differential pairs** in Design rules: two nets with width, gap (allowed between the two even below their class's clearance) and skew, with the pair's Zdiff on the top layer; nets named like pairs are offered first. The pair's width goes before its class's; the check reports skew beyond the limit.
- **Length groups** in Design rules: nets whose routed lengths must match within a tolerance of the longest or of a target; the check reports the short ones, the Nets tab shows the lengths.
- A track's right-click menu: **Route the partner alongside** (the pair's other track at the gap, from and to its nearest pads) and **Add a meander** (a serpentine adding just the missing length, clear of other copper).
- KiCad export: pair width, gap and skew, and length groups (skew or a length window) as custom rules; the first pair's width and gap on the net classes.
- `board-hs.js` (no DOM) with `tests/hs.test.mjs`.

## [3.218.0] - 2026-11-14

Board design plan, phase B3: push and shove.

### Added
- **Push and shove while routing** (Route ▾ → *Push and shove*, Shift+X, on by default). When only other nets' tracks are in the way of the track being placed, they step aside instead of refusing the click: the part beside the new track moves out by just the clearance it lacks, with a 45° jog in and out, its ends staying put; a jog that would run past a bend moves the bend. Pushed tracks push the next ones in turn (a chain).
- Pads, vias, holes, keep-outs, locked tracks and track ends never move; a push that would need them to, or would cross two tracks, moves nothing, and the status line says why. The pushed tracks are drawn where they would go while the pointer moves (their old place faint); Backspace past that corner puts them back, and the whole route is one Ctrl+Z step.
- `board-shove.js`: the shove itself, deterministic and tested on its own (`tests/shove.test.mjs`).

## [3.217.0] - 2026-11-14

General-purpose simulation, part 1: a free transient analysis with time sources.

### Added
- **Transient tab** (*Analyze ▾ → Transient*): the circuit run in time with its own stop time, maximum step and record start, from the operating point or from zero (`uic`), with initial conditions (`out=4 C3.1=0`).
  - Traces by net, connector, scope channel or part pin; a chart with min/max per pixel, cursor readout, drag zoom and double-click to show all; min, max, p-p, average, RMS and end value per trace; *CSV* export of every trace.
  - Runs in a worker, with a progress line and *Stop*.
- **Signal generator waves for the time domain**: pulse (low and pulsed level, delay, rise, fall, width, period), piecewise linear (time-value pairs, repeating or not), exponential (SPICE EXP) and FM (SPICE SFFM). The SPICE export writes them as PULSE, PWL, EXP and SFFM.
- **SPICE part sources**: `PULSE`, `SIN`, `EXP`, `SFFM` and `PWL` (with `r=` and `td=`) on V and I lines, and `time` in B-source expressions. They play in the Transient tab; the other analyses take their DC value, and the part says so.

### Changed
- The engine's transient takes variable steps: the error of each step is estimated from a predictor through the last three states, steps grow at most ×2, and the corners of every source are breakpoints (the step restarts small after each). Linear capacitors and inductors are integrated by the trapezoid rule (an LC ring keeps its amplitude), the rest by variable-step Gear-2.

### Tests
- `tests/transient.test.mjs`: source shapes and corners, RC and LC against the closed form, `.ic`, `uic`, record start and thinning, SPICE source lines and `time`, generator waves, the tab's helpers.
- `tests/transient-ngspice.mjs` (in `npm run test:ngspice`): ten benches against ngspice's `.tran`, every probe within 1 % of its swing at 400 instants (2 % for an RLC ring of Q 30 and a BJT switch).
- e2e: the Transient tab on example 08 (the 555's frequency from the edges, initial-condition errors, traces, zoom, CSV, the pulse fields and the export).

## [3.216.0] - 2026-11-14

Board design plan, phase B2: 4 and 6 layers.

### Added
- **4- and 6-layer boards.** Board ▾ → Board setup… → *Copper layers* 2, 4 or 6. Each inner layer (In1.Cu next to the top) is a signal layer or a plane of one net (In1 starts as a GND plane, the others as signal layers), with its own inner copper weight.
- **Planes and split planes.** A plane is a whole-layer pour of its net: through-hole pads and vias of that net join it by thermal spokes, everything else is cleared. Draw a smaller pour of another net on the same layer with a higher *Priority* (zone inspector) for a split plane; the plane is cut round it with the clearance.
- **Routing on inner layers.** Picking an inner signal layer in the layer bar while routing places a via and carries on there; the grid router and Freerouting use the inner signal layers and treat planes as power layers; inner tracks carry less current per width (IPC-2221 k = 0.024), so heavy nets stay outside.
- **Layer bar, inspector and check** know the inner layers: tracks, zones and keep-outs can go on them (keep-outs on *Every copper layer*), and the check flags copper on a missing or plane layer.
- **Gerber** writes one file per inner layer (`In1_Cu.gbr`, X2 `Copper,L2,Inr,Plane|Signal`); **KiCad export** writes the layers and a stackup with dielectrics; **KiCad import** keeps inner tracks and zones of boards up to 6 layers.

## [3.215.0] - 2026-11-14

Board design plan, phase B1: your own design rules.

### Added
- **Your own net classes.** Board ▾ → Design rules… → *+ Add class*: a class with its own track width, clearance and via drill and pad, beside the built-in Signal, Power and HV. Nets are given to it in the net table. The routers drop vias of the class's size on its nets.
- **Clearance between classes.** A matrix in the same window: empty, two classes keep the larger of their clearances; a value there holds between those two classes instead (more or less).
- **A net's own width and clearance**, in the net table (empty: its class's). The order is the net's own clearance, then the matrix, then the classes; the clearance by voltage (IPC-2221B) is always the floor.
- **Rule areas.** Board ▾ → *Draw a rule area* (also in More tools, or a keep-out's *Kind* in the inspector): copper inside keeps the area's own clearance, track width and minimum width: a neck-down between fine-pitch pins, more room round a mains entry. A pair of pieces takes the area's clearance when either lies in it; a track wholly inside takes its widths. While routing, *W* offers the area's widths. Drawn dotted violet with its values.
- The live check, interactive routing, the grid router (per-net via size; an area's larger clearance round routes passing through it), Freerouting (a via padstack per size), pours and teardrops follow all of it.
- **KiCad export:** your classes go into the project file with their vias; the matrix, each net's own rule and the rule areas (named KiCad rule areas with `insideArea` conditions) into the custom rules, before the voltage rules so those stay the floor.

### Tests
- `tests/board.test.mjs`: classes, matrix, net rules and their order; rule areas lowering and raising the clearance, the width inside and outside an area; cleaning of saved rules; the Specctra via padstack; the KiCad project classes and custom rules.
- `tests/pathfinder.test.mjs`: the grid router keeps a wide class's clearance, width and vias and a rule area's larger clearance, with no clearance error after.
- e2e (Board): a class of your own with a net in it, a matrix entry and a net's own width through the Design rules window; a rule area drawn from the Board menu.

## [3.214.0] - 2026-11-14

Phase 5 of the simulation engine plan, item 2: lossless transmission lines.

### Added
- **Lossless transmission lines in a SPICE part.** `T a1 b1 a2 b2 Z0=… TD=…` is simulated, and so are `F=` with `NL=` (a quarter wave when NL is left out) and PSpice's per-length `L`, `C` and `LEN`.
  - The engine's new TLINE element follows Branin's method: each port is Z0 in series with the wave that left the other port TD earlier. The waves of the solved steps are kept, and a time between two steps is interpolated.
  - A line shorter than the time step still works: the delay lands inside the step and is solved with it.
  - At DC the line is a wire. In the frequency response, the noise and the loop gain the delay is exact (e^(−jωTD)).
  - The steady-state search (shooting) runs as before for a line shorter than a step, with the line's currents as part of the state. A longer line keeps waves no state holds, so that circuit settles by plain stepping instead.
  - Refused, with the reason: lossy lines (`O`, `U`, and `T` with R or G).

### Tests
- `tests/fixtures/tlinedev.lib`: a 50 Ω line of 100 µs between mismatched ends, a 600 Ω quarter wave at 50 kHz given by F and NL into a resistor and a capacitor, and a matched 75 Ω line of 1 µs, shorter than a time step. `tests/models.mjs` checks them against ngspice:
  - the operating points, exactly;
  - the response from 10 Hz to 1 MHz, within 0.0001 dB;
  - a 1 kHz square wave through them, within 0.83 % of its swing.
- `tests/spicenet.test.mjs`: the three spellings, a matched line delaying a sine by TD (waveform and AC), and the refusals.
- The ngspice waveform harness deletes the last bench's data before each run, so a run that gives none cannot pass on old data. A bench can settle for fewer periods in ngspice (`settle`).

## [3.213.0] - 2026-11-14

Phase 5 of the simulation engine plan, item 1: LAPLACE sources and FREQ tables.

### Added
- **LAPLACE sources in a SPICE part.** PSpice's `E` or `G … LAPLACE {input} = {H(s)}` and LTspice's `Laplace=` on `E`, `G` and `B` (`B … V=expr Laplace=…` filters the expression) are simulated.
  - H(s) can be any ratio of polynomials in s, written with the model's parameters and functions.
  - It becomes a small state-space circuit of its own: states on capacitors, scaled to the poles' frequency so they keep sensible sizes. The response is therefore exact in the waveform, the frequency response and the operating point (H(0)).
  - Refused, with the reason: anything that is not a ratio of polynomials (a delay `exp(-s·T)`, a root of s), and a numerator of higher degree than the denominator (an ideal differentiator).
- **FREQ tables** (`E` or `G … FREQ {input} = [DB|MAG] [DEG|RAD] [R_I] (f, a, b) …`) are fitted by a ratio of polynomials and then run as a LAPLACE source.
  - The fit is Gustavsen's vector fitting. It is deterministic: the starting poles are spread over the table's decades, then relocated ten times per order, and the order rises in pairs until the fit is within 0.05 dB and 0.5° (16 at most).
  - The fitted order and how close it comes are listed with the model's notes.
  - A table's `DELAY` is refused.

### Tests
- `tests/fixtures/lapdev.lib`: a second-order low-pass, a high-pass, a band-pass on a behavioural input with an offset, a transconductance with a zero and a pole, and a FREQ table of a third-order Butterworth. `tests/models.mjs` checks them against ngspice's XSPICE `s_xfer`:
  - the response from 10 Hz to 100 kHz, within 0.003 dB and 0.1°;
  - a 300 Hz square wave, within 1.1 % of its swing (the transconductance's 100 kHz pole on the edges);
  - the operating points, against H(0). ngspice's `s_xfer` does not give its own operating point right.
- `tests/spicenet.test.mjs`: every LAPLACE spelling's response against H(jω) computed directly (to 1 ppm), the FREQ fit against the Butterworth's (0.01 dB), and the refusals.

## [3.212.0] - 2026-11-14

Phase 5 of the simulation engine plan, item 3: MOSFET levels 2 and 3.

### Changed
- **A SPICE part's MOSFETs run by their own level's equations.** Levels 1, 2 and 3 are ported from ngspice (mos1load.c, mos2load.c, mos3load.c), and each model card is set up the way ngspice sets it up: KP from UO and TOX, PHI, GAMMA and VTO from NSUB. Before, levels 2 and 3 ran as level 1 and lost their mobility and short-channel terms; makers' power MOSFET subcircuits are often level 3. What the levels add:
  - level 2: mobility falling with the gate field (UCRIT, UEXP), Baum's velocity saturation (VMAX, NEFF), Grove-Frohman saturation voltage, short- and narrow-channel thresholds (XJ, DELTA), weak inversion (NFS), channel length modulation from LAMBDA or from the depletion width;
  - level 3: THETA, VMAX, ETA (the drain lowering the threshold), KAPPA, XJ, LD, DELTA, NFS.
- **The bulk is a fourth pin, and all levels have the body effect** (GAMMA, or NSUB). A line with three nodes takes the source as the bulk. The drain and source junctions to the bulk are diodes (IS, or JS by AD/AS) with their capacitances: CBD/CBS or CJ by the area, CJSW by the perimeter, each with its grading (MJ, MJSW).
- **Gate capacitances by Meyer's model** come from the oxide (TOX), on top of the overlaps (CGSO, CGDO, and now CGBO). They act in the waveform and the frequency response as ngspice's do. Level 1 has them only when TOX is given, as in ngspice.
- Level 1 keeps its turn-on rounded over 2 mV, as before, and each bulk junction has SPICE's gmin (1 TΩ) across it: makers' CMOS op-amps tie their output switches' bulks to a node of their own through 1 TΩ, and with a sharp threshold the operating point of the TLV2461 and OPA301 stalled.
- The drain current agrees with ngspice's to 0.002 % on a grid of gate, drain and bulk voltages, forward and reversed, for N and P devices of each level.

### Tests
- `tests/fixtures/mosdev.lib` (own model cards): a level 3 power follower, a level 2 stage on a level 2 mirror, a level 1 stage with its bulk 5 V below the source, a level 3 P-channel stage. `tests/models.mjs` checks it against ngspice: operating points within 0.001 %, 10 Hz to 10 MHz within 0.03 dB and 0.07°. Two waveforms join the transient benches: a level 3 power switch and a level 2 CMOS inverter, both within 1.6 % of ngspice.
- `tests/opamp-survey.mjs` takes ONLY=NAME,NAME to run just those models. All 3798 readable makers' op-amp models: 3764 within 2 % of ngspice (3763 before; the OPA211 now solves), none lost.
- `tests/spicenet.test.mjs` keeps ngspice's numbers for the fixture, the reversed drain and the body effect.
- ngspice's own gm for a level 3 device with VMAX in saturation is about 6 % off the slope of its own current, so its gain there is no reference; the fixture leaves VMAX off the stage whose gain is compared (the drain current is still compared with VMAX).

## [3.211.0] - 2026-11-14

Phase 4 of the simulation engine plan, item 3: grid current.

### Changed
- **Grid current follows a better law, for every tube.** The space current toward the grid is Child's law on the tube's own perveance (2/kg1 · Vg^1.5), and the plate (a pentode's screen) takes the larger share as its voltage rises, by Spangenberg's and Porter's current division: Ig = 2/kg1 · Vg^1.5 / (1 + 40·√(Vacc / (µ·Vg))). With the plate at the cathode the grid takes it all; at a working plate voltage a small share. It starts softly below 0 V, as a real grid does. Its constants are fitted to the grid current starting points (Ig = +0.3 µA) that Philips prints in the ECC83 and ECC82 amplifier tables: 36 points, within 0.14 V rms, the worst 0.35 V. Before, grid current started at exactly 0 V and did not depend on the plate. An ECC83 at 150 V now draws about 0.3 µA at −0.5 V, 80 µA at +1 V and 0.3 mA at +2 V (before: none, 0.29 mA and 0.8 mA); with its plate at 5 V, five times as much. Overdriven stages block a little later, and a stage with its plate low in the swing (a cathode follower, a starved preamp) clamps harder.
- A zero-bias stage gets its grid-leak bias (a few tenths of a volt through 1 MΩ), and the bias finder still names it zero bias.
- The SPICE export writes the same law.
- **The steady-state search retries a stalled Newton step with a tighter inner solve** (GMRES to a hundredth of the residual instead of a tenth) before leaving the rest to plain settling. A lightly damped slow pair, as the EL84 push-pull example's coupling capacitors, grid leaks and feedback make once its output grids reach the grid current, has an all but singular period map: the search stalled just short of its target, and the plain settling then ran to its 20 000-period limit (90 s instead of 0.2 s). It now settles in 28 periods. ngspice, run for 3 s on the same circuit, shows the same slow ring dying away at about 0.5 Hz.

### Added
- The inspector shows a tube's **Ig (grid current)** once it is above 1 nA, in amber above 1 µA.

### Tests
- `tests/bench.mjs`: a settled run that takes more than twice its baseline's steps fails (the per-step check alone let a 400 times longer run pass).
- `tests/engine.test.mjs`: the 36 Philips points (rms under 0.15 V, none over 0.4 V); all the space current reaching the grid with the plate at the cathode, less as the plate rises; the analytic slopes against differences.

## [3.210.0] - 2026-11-14

Phase 4 of the simulation engine plan, item 2: output transformer core hysteresis.

### Added
- **Core material** on every output transformer: *Silicon steel (GOSS)* (a new transformer's), *Nickel (permalloy)*, *Amorphous / nanocrystalline*, or *Ideal (no hysteresis)*, which transformers in files saved before 3.210 keep, so their results do not change. The core's flux now lags its magnetising current in a loop (a Prandtl–Ishlinskii model: four plays carrying 30 % of the flux, the widest 8 % of the knee's magnetising current for silicon steel, 1.5 % nickel, 2 % amorphous, 40 % of that in a gapped single-ended core). The loop's area is the core's hysteresis loss. It does not depend on the frequency, and for small swings it grows as the cube of the swing (Rayleigh's law). It gives a real transformer's bass distortion: a push-pull silicon-steel core driven from 3 kΩ shows about 0.2 % THD at 20 Hz, 0.07 % at 50 Hz and nothing at 1 kHz. In the 2A3 single-ended example at 30 Hz, THD goes from 5.3 % to 5.7 %.
- The plays' states are unknowns of the circuit, carried from step to step by every run (the steady-state search, the power-on run, Listen). The Bode plotter keeps the full primary inductance.

### Tests
- `tests/thermal.test.mjs`: an ideal core loses nothing; a silicon-steel loop loses the same per cycle at 20 and 40 Hz for the same flux, and its loss grows faster than the square of a small swing; new transformers default to silicon steel and old ones stay ideal.

## [3.209.0] - 2026-11-14

Phase 4 of the simulation engine plan, item 4: makers' transistor models at any temperature.

### Added
- **A SPICE part's transistors follow its Temperature** by their own temperature terms: IS by XTI and EG, BF and BR by XTB, ISE and ISC by their emission coefficients, all from the model's TNOM (on the simulator's scale, where SPICE's nominal 27 °C is 25 °C). The field shows on any SPICE part or library part whose model has transistors in it. Checked against ngspice at −20, 75 and 125 °C: within 0.04 %.
- **A lone NPN or PNP model can heat itself**: Cooling, Case and Ptot (its thermal path, as the library's transistors get theirs from their datasheet) and Heatsink Rth, on the same heatsinks as the library's parts. Its readout shows VCE, VBE, IC, IB, the dissipation and the junction temperature.
- The SPICE export writes a lone transistor's temperature on its line (`temp=`), the simulated junction temperature when it heats itself.

### Fixed
- **The band gap's share of a transistor's temperature drift** now uses SPICE's temperature scale, as the thermal voltage already did (25.852 mV is kT/q at SPICE's 27 °C). A transistor at 125 °C sat 2.7 mV off ngspice in VBE; it now agrees within 0.3 mV.

### Tests
- `tests/models.mjs`: three transistor models (silicon NPN with ISE, PNP with ISC and TNOM=25, germanium) at −20, 75 and 125 °C against ngspice.
- `tests/thermal.test.mjs`: a SPICE part at 75 °C, self-heated in a TO-220, and which fields it shows.

## [3.208.0] - 2026-11-14

Phase 4 of the simulation engine plan, part 1: transistors that heat themselves.

### Added
- **Cooling** on every bipolar transistor: *Fixed temperature* (as before), *Self-heating, free air*, or *Self-heating, heatsink 1–4*. A self-heated junction runs at the temperature its own dissipation gives through its package (junction to case (150 − 25)/Ptot for a power part, the package's free-air resistance beyond it; a small part's whole path from its Ptot), and Temperature becomes the air around it. Parts with the same heatsink number share it (**Heatsink Rth**, 1.5 °C/W by default, plus 0.5 °C/W of insulating pad each), so a VBE multiplier on the output transistors' heatsink tracks them, and one left in free air shows the idle current climbing as they warm. In the 50 W CFP example with the multiplier on the heatsink, the idle current goes from 54 mA cold to 74 mA warm and about 110 mA warmed by its test signal (9 W average in each output transistor).
- The operating point is solved again at each set of temperatures until they settle (damped where they swing). With a signal, the run is repeated with the extra heat the signal brings, averaged over the capture.
- **Overheating warning**: a junction that would pass 250 °C (thermal runaway, or more heat than its cooling takes) is held there and flagged; a junction past its 150 °C maximum is flagged too.
- **Warm-up in the power-on run**: every part starts at the air temperature; the case (in free air) and the heatsink warm with their time constants, the junction rides Rjc·P above its case.
- The transistor's readout shows the junction at idle and with the signal, and its heatsink's temperature.
- Bode, loop gain and noise linearize self-heated parts at the temperatures the run settled at. The SPICE export writes each self-heated part at its simulated junction temperature.

### Tests
- `tests/thermal.test.mjs`: the junction at ta + (Rjc + Rca)·P, a shared heatsink, runaway held at 250 °C, the power-on warm-up against 1 − e^(−t/τ), AC at the run's temperatures, and the CAD fields.

## [3.207.0] - 2026-11-14

Phase 3 of the simulation engine plan: never stuck. The two circuits that would not solve now do, and a run that still fails says where.

### Fixed
- **Example 17's power-on run** (the 50 W CFP amplifier switched on from cold) no longer stops at its first step. Its ±30 V rails jump across empty capacitors and drive every junction at once, and Newton wandered off to absurd voltages. A time step that fails at its smallest subdivision is now also solved by source stepping, the sources brought up from nothing within the step. The run now settles to the same operating point the DC solve finds.
- A source written `I1 4 99 DC=62.66U` (DC=value, as in some makers' files) is read; before, the model was refused.
- **Maxim's MAX406/MAX407 models** solve. Their gain node sits at about 1.7 MV and feeds a product of two voltages. Newton's 25 V step limit held it back, so the solve ran out of iterations. A node that only behavioural sources read is now free of the limit, as other linear inner nodes already were. MAX407 agrees with ngspice within 0.00 %, and its "known" mark is gone.

### Added
- **Pseudo-transient for the operating point** (as ngspice's optran), tried when gain, gmin and source stepping all fail. It puts a conductance on every node toward the last state, starting at 1 S and falling fourfold a step (less after a step that fails), and lets the circuit run to rest from nothing. A plain solve from there must then agree.
- **The stuck parts are named.** When a solve or a run fails, the status line names the parts on the nodes Newton was still moving most (devices first) and selects them on the sheet: "… · stuck near Q3, R12 (selected)".

### Tests
- `tests/opamp-survey.mjs` (not in CI) runs any number of the library's five-pin models as ×11 amplifiers here and in ngspice. In a seeded sample of 400, 256 are op-amps that ngspice can run (124 it cannot read, 20 are other parts). Of those 256, 254 agree within 2 %, one transimpedance model is 2 % off, and one uses a single-argument GAUSS() that is not supported.
- An engine test checks that the pseudo-transient finds the same operating point as the ladder, and that a stuck solve names the transistor before its resistors.

## [3.206.0] - 2026-11-13

Phase 1 of the simulation engine plan: fast edges right. Every waveform bench against ngspice now agrees within 2 % of its swing (a diode's reverse recovery was 22 % off, a saturating switch 2.9 %, a switch with transit times 92 %).

### Added
- **Fine steps inside fast edges.** A time step whose third difference over the steps before (Gear-2's error) passes 0.25 V plus 1 % of the node's voltage and ¾ of those steps' own changes held an edge or a sharp kink, and is run again as 8 finer Gear-2 steps (any of them again as 8); a smooth waveform is left alone, even at a power-on run's coarse step. The time grid is kept, so a period still ends on its last step and the harmonics stay exact; the full run, the power-on run and Listen all use it.
- **A transistor's transit times in the waveform.** An imported SPICE BJT's TF stores TF · If/qb between base and emitter and its TR stores TR · Ir between base and collector, so a saturated switch keeps conducting for its storage time, as in ngspice. TR now counts in Bode and noise too.
- **A power MOSFET's Miller capacitance.** An imported VDMOS's gate-drain capacitance follows its CGDMIN … CGDMAX law (with A) in the gate-drain voltage, growing as the drain falls; its drain-source capacitance follows the body diode's junction law (CJO, VJ, M).

### Changed
- **Junction capacitors step their charge,** not their capacitance at the step before, as SPICE does: nothing is lost or gained however far the voltage swings in one step.

### Tests
- `tests/models.mjs`: a VDMOS switch bench; every waveform bench held to 2 %; ngspice's waveform read at a sixteenth of a step so an edge shorter than a step is matched where it is.

## [3.205.0] - 2026-11-13

Phase 2 of the simulation engine plan: faster. On one core, against 3.204.0, the full run of every example is 2.1× faster (the stereo amplifier, example 07, 2.3×; the 50 W amplifier, example 17, 1.8×) and the one-second power-on runs 2.1×; results are unchanged within the solver's tolerance, and every check against ngspice still passes.

### Changed
- **Linear parts stamped once per time step.** Resistors, capacitors at the step, inductors, transformers below saturation, sources, controlled sources and held relays stamp the same numbers on every Newton iteration; they are stamped on the first and copied back on the rest.
- **The LU refactors on the last pivots.** After the first solve, Newton iterations reuse its pattern and pivot order and only redo the numbers (as KLU's refactor), in WebAssembly and in JavaScript alike; a pivot that falls below 10⁻³ of its column brings a fresh factorisation.
- **Worked-out Jacobians** for tubes (Koren's triode and pentode, with grid current, screen current and its knee share, grid shift and current scale), BJTs (Gummel–Poon with Early effect, high injection, leakage and recombination currents) and MOSFETs: one evaluation per Newton iteration instead of one per terminal. Imported SPICE tubes, a warming cathode, op-amps and regulators are still differenced, now one evaluation per terminal but the last (their currents depend only on voltage differences and sum to zero). A test holds every worked-out derivative to its finite difference over a spread of operating points.

### Fixed
- A Newton iteration caught in a two-step cycle (long and short updates in turn, as a floating bridge rectifier's input can be) is now damped and converges; before, such a step could stop the transient ("Transient did not converge").
- A time step that fails at its smallest subdivision is solved by gmin stepping, from 1 S to 1 pS, as the DC operating point is. Example 20's power-on run needs it.

### Tests
- `tests/bench.mjs` holds a full run to its Newton iterations per time step (how many periods the steady-state search takes swings with the last digits of the arithmetic) and a power-on run to its total.

## [3.204.0] - 2026-11-13

Phase 0 of the simulation engine plan: measure before changing.

### Added
- **Speed benchmark** (`tests/bench.mjs`, in `npm run test:ngspice`): the live run, the full run, the Bode sweep and the power-on run of every example, timed, with the engine's own work counters (Newton solves at DC and per time step, their iterations, the model evaluations the Jacobians took, the solves that failed) in each result's `stats`. The counts, which do not depend on the machine, are held to within 20 % of `tests/bench-baseline.json`, so a change that makes the engine work harder fails CI.
- **Waveforms against ngspice** (`tests/fixtures/trandev.lib`): a diode's reverse recovery, a saturating transistor switch (with and without transit time), a CMOS inverter, a class-B follower clipping into 8 Ω and a varactor swung hard, each settled period compared with ngspice's point by point. The class-B stage and the varactor agree within 0.2 % of their swing; fast edges are held at today's error until the error-controlled time step (phase 1).
- **The 555 in the SPICE export.** An NE555 is written as `NE555_SIM`, a behavioural subcircuit with the simulator's own equations, so an exported 555 circuit runs in ngspice and LTspice as it is (a maker's NE555 model with the same pins can still replace it). The five 555 examples are now compared with ngspice instead of skipped: the astable, the flashing LED and the simplest oscillator agree (the period within 0.03 %); the metronome and the tachometer are listed as known differences with the reason.

### Fixed
- The exported op-amp subcircuit used `limit()`, which ngspice's B sources do not have (it read as 0, so in ngspice the op-amp's output and stage currents came half from each supply rail instead of from the rail that sources them); it uses `min`/`max` now.

### Found (for the next phases)
- Example 17's one-second power-on run does not converge at 25 µs with hot cathodes.
- A diode's recovery overshoots for a step after its stored charge runs out when the step is long against the recovery.

## [3.203.0] - 2026-11-13

Found by building six known circuits (a CMoy headphone amplifier, a Distortion+, a silicon Fuzz Face, an LPB-1 booster, a MOSFET headphone follower and a state-variable filter) with *Add part…*, simulating them and designing their boards.

### Added
- **Add part… offers the app's own part first.** A number the program has built in (2N3904, TL072CP, LM317T, LM7805CT, NE555P, OPA2134PA, LM386N-1 …) is offered as the built-in part, whose model and pinout are checked against the datasheet; the maker's SPICE model stays in the *Model* list. This also covers numbers the public library has no usable model for (OPA2134, NE555).
- **Makers' transistors and diodes written as subcircuits are drawn as what they are.** A power MOSFET, a Darlington (TIP120) or a zener whose model is a small subcircuit comes as a transistor or a diode with its usual packages, not as a box on wire pads. A diode subcircuit's anode is found by trying the model both ways.

### Fixed
- A P-channel power MOSFET model (VDMOS with `pchan`) was drawn as an N-channel one.
- Models that use LTspice's lateral PNP (`LPNP`, as the LM386's) could not be read.
- Metal-can transistors (2N2222A, BC108, 2N2907A) are offered in TO-18, not TO-92.

## [3.202.0] - 2026-11-13

### Added
- **Add part… by part number.** *+ Add part…* in *My library*: type the maker's part number (TL072CP, 2N3904, IRF540N, 1N4148), choose the package, place it. The part's SPICE model is looked up in the public KiCad-Spice-Library (an index of about 49,000 names ships with the app) and that one model is downloaded; the drawing follows from what the model is (op-amp, transistor, diode, else a box with the model's pins). The usual package and, for a transistor, the usual pin order of the number's family are offered first. A dual or quad op-amp goes into *My library* with a unit per amplifier and all its units are placed together (DA1.1, DA1.2, DA1.3). The chosen package goes to the board with the part. A number the library does not have is said plainly, with *I have the model file…* as the way on. The parts panel's search offers the dialog for a number it does not know.

### Fixed
- A part number with a saved package is honoured on the board even when no lookup knows the number.
- The Board window no longer throws an error when the Circuit CAD sends it the circuit while it is still loading (the message now waits until the window is ready).
- A new part's designator counts the units already on the sheet (DA1.1 … makes the next one DA2).

## [3.201.0] - 2026-11-13

### Added
- **Library parts of several units are simulated.** A dual or quad op-amp placed unit by unit from *My library* (DA1.1, DA1.2 and the supply unit DA1.3) now runs in the simulation instead of being left out.
  - **A model of one amplifier:** in the Parts library, *Model…* lists the package's pins unit by unit (A, B, C). Give the model's inputs and output to unit A and its supply pins to the pins where they are drawn; every unit drawn like A gets its own copy of the model, and the supply pins are shared.
  - **A model of the whole package** (its pins on all the units) is used once.
  - The dialog says which it is ("one for each of units A, B" or "one model for the whole package"), and an op-amp's usual pin names (inp, inn, vcc, vee, out) find the pins drawn +, −, V+, V− and the output by themselves.
  - The supply unit has to be on the sheet and wired: the checks name a unit whose model needs pins of a unit that is not there. The SPICE export writes one subcircuit call per simulated unit.
- For developers: `PartLib.unitMaps`, `LIB.part.model`, a unit's `net()` reaching its package's other units in `buildNetlist`; tests in `tests/partlib.test.mjs` and `tests/e2e/08c-parts-library.mjs`.

## [3.200.0] - 2026-11-13

### Added
- **Parts on the sheet follow your library when you ask.** A part placed from *My library* carries its own copy, so a circuit never changes behind your back; now it can be brought up to date after you change the library part's drawing, footprint, model or name.
  - **In the Parts library** a part says how many of it are on the sheet and how many were placed before your changes; *Update them* brings all of them up to date.
  - **In the inspector** a placed part whose library part has changed says what has changed (drawing, footprint, SPICE model, name); *Update from the library* updates it, all the units of its package together.
  - The value you typed, the part number and the wires stay. A model set on the sheet stays unless the library part has one of its own. A wire to a pin that moved has to be joined again. One Undo takes the update back.
- For developers: `PartLib.differs` / `refreshed`, `updateFromLibrary` in `cad-app.js`; tests in `tests/partlib.test.mjs` and `tests/e2e/08c-parts-library.mjs`.

## [3.199.0] - 2026-11-13

### Added
- **Footprint editor: draw your own footprints.** In the Parts library, next to a part's *Footprint* list, *Draw…* starts a footprint for the part, with pads already numbered as its pins, and *Edit…* changes the one it has, one taken from KiCad included. Every part that uses the footprint follows the change, a new name too.
  - **Usual packages from a few numbers:** *Make a usual package* lays out two drilled rows (DIP), one row (a header), two rows of surface pads (SOIC, SOT), four sides (QFP) or two pads, from the number of pads, the pitch, the distance between the rows, the pad and the hole. Centred, pad 1 at the top left, counted anticlockwise, with a silkscreen outline and a mark at pad 1.
  - **By hand:** *Pad*, *Hole* (a mounting hole with no copper), *Line*, *Rectangle* and *Circle* (silkscreen) tools; *Select* moves and deletes, the arrow keys nudge by a grid step, Undo (Ctrl+Z). The pointer snaps to a grid of 2.54 down to 0.1 mm; numbers typed at the right or in the table of pads are kept as typed (a comma works as the decimal point).
  - **Pads:** through-hole or surface (top or bottom), round or rectangular, with width, height and hole. A new pad takes the first pin number of the part that has no pad yet; a pin left without a pad, and a hole that leaves no copper round it, are named at the bottom.
  - **View:** the wheel zooms, dragging the empty board moves the view, *Fit* shows it all; *Centre on the pads* puts the footprint's centre, about which the part turns, in the middle of the pads.
- For developers: `cad-fpedit.js` (`FootprintEditor`), `PartLib.fpPattern` / `fpFor` / `fpTidy` / `fpStore`; tests in `tests/partlib.test.mjs` and `tests/e2e/08c-parts-library.mjs`.

## [3.198.0] - 2026-11-13

### Added
- **Symbol editor: draw your own parts.** In the Parts library, *New part…* starts a part of your own and *Edit drawing…* changes the drawing of any part, one taken from KiCad included; *Duplicate* makes a copy to change.
  - **Tools:** Line (point after point), Rectangle, Circle, Text and Pin, Select to move and delete, Undo (Ctrl+Z). The drawing sits on half the sheet's grid, pins on the grid itself, so wires meet them.
  - **Pins:** each has a number (its pad on the footprint), a name, a side of the body and a length, set at the right or in the table of the unit's pins. New pins are numbered on from the highest. A pin number used twice in the package is refused, with the number named.
  - **Make a box from a list of pins:** one line per pin, number then name, makes an IC's box with the pins round it as on a DIP; `left`, `right`, `top` or `bottom` after a pin puts it on that side.
  - **Units:** *+ Unit* adds another unit of the same package (a second amplifier, the supply pins), each with its own drawing and pins.
  - Parts already on a sheet keep the drawing they were placed with. After a drawing changes, a SPICE model keeps the pins that still exist, and the footprint is chosen again if the old one no longer has every pad.
- For developers: `cad-symedit.js` (`SymbolEditor`), `PartLib.boxSymbol` / `pinList` / `tidy` / `bounds`.

## [3.197.0] - 2026-11-13

### Added
- **Your own parts library.** Parts are no longer only the ones built into the program: *My library* at the top of the parts panel holds your own, and each of them is data (a drawing with pins, a footprint, a SPICE model), not code. *Parts library…* in the panel opens it.
  - **From KiCad's libraries:** *Add from KiCad files…* reads symbol libraries (`.kicad_sym`) and footprint files (`.kicad_mod`), several at once. A symbol library lists its symbols with a Find box: tick the ones to add, or take all. Derived symbols come with their parent's drawing; power symbols are left out. KiCad's reference letters become the program's designators (U → DA, Q → VT, D → VD).
  - **Footprint:** a part takes by itself the footprint its symbol names or its KiCad footprint filters allow, once it is in the library. The list offers the footprints that have a pad for every pin first, and a warning names pins the chosen footprint has no pad for. On the board the part has its own footprint, each pin on the pad of its number; it is routed, checked and exported to Gerber and KiCad like any other.
  - **SPICE model:** *Model…* puts a maker's `.SUBCKT` or `.MODEL` on the part's own pins (the model dialog of the SPICE part, with the part's drawing kept). The part is then simulated as written.
  - **Units:** a part of several units (a dual op-amp, a double triode as KiCad draws it) is placed unit by unit with *Unit of the package* in the inspector; units under one designator (DA1.1, DA1.2, DA1.3) share one footprint. Such parts are not simulated yet.
  - **Kept** in this browser, and as a file: *Save as a file* writes `my-parts.tubelib`, *Open a library file…* adds one. A part on the sheet carries its drawing, footprint and model in the circuit file, so a circuit opens on a computer that does not have the library.
- For developers: `part-lib.js` (the library as data, no DOM), `cad-library.js` (store and dialog), `KicadImport.readSymbols` / `readFootprint`, the part type `part`; tests in `tests/partlib.test.mjs` and `tests/e2e/08c-parts-library.mjs`.

## [3.196.0] - 2026-11-13

### Added
- **SPICE parts: the frequency response is checked against ngspice.** `npm run test:ngspice` now compares gain and phase from 10 Hz to 1 MHz for each of the 64 makers' op-amp models (as a ×11 amplifier), after the output voltage: all agree within 0.1 dB and 1° up to 20 kHz and within 0.3 dB and 3° up to 1 MHz. A bench of small amplifiers (`tests/fixtures/acdev.lib`) holds a diode's, a transistor's and a JFET's capacitances to ngspice within 0.02 dB up to 10 MHz.
- **Junction capacitances in a SPICE model follow the voltage across them** (CJO / VJ / M, CJE, CJC, a JFET's CGS and CGD, with FC), in the waveform and in the Bode and Noise windows. They used to stay at their zero-bias values, which made a reverse-biased junction several times too large.
- **A transistor's transit time (TF)** in a SPICE model counts in the frequency response (Bode, noise) with its collector-voltage term, as in SPICE. It is still left out of the waveform, and the dialog says so.

### Fixed
- **JFET and MOSFET inputs in makers' models had the wrong gain near pinch-off.** The simulator rounds a FET's turn-on over 50 mV, which is right for a power stage but changed the gain of an input pair biased at a few tens of millivolts of overdrive: the LM833 and MC33078 came out 0.8 dB off at 1 MHz, the LT1113 1.3 dB. A SPICE part's FETs now keep the model's sharp square law. The library's own FETs are unchanged.

## [3.195.0] - 2026-11-13

### Added
- **Pin rules in the Checks (ERC).** Every pin now has a role: an input (a grid, a gate, a base, an op-amp's inputs, a regulator's ADJ, a 555's trigger and threshold), an output (an op-amp's, a regulator's, a 555's), a supply pin, a source, or a plain terminal. The Checks hold the wiring to the roles:
  - **an input with no DC path**: a grid behind its coupling capacitor with no grid leak, a gate, a base or an op-amp input with nothing but capacitors and other inputs on it. The path is followed through resistors, pots, chokes, transformer windings, switches, fuses and lamps, however far, so a grid stopper leading to a leak, a bias supply or the stage before (DC coupling) is fine;
  - **a supply pin fed by nothing**, or an IC's two supply pins on one net;
  - **outputs wired together** (two op-amps, two regulators), an output wired to ground or straight to a rail or a supply;
  - **a supply shorted** by its own wiring.
- A SPICE part takes the roles of its symbol (an op-amp's, a transistor's); a box only where the model's pin names are plain (`IN+`, `OUT`, `VCC`), every other pin is left alone, so there are no guesses.
- All 20 examples pass the rules without a message. The rules are in a file of their own, `cad-erc.js`, with no drawing code, and tested in `tests/erc.test.mjs`.

## [3.194.0] - 2026-11-13

### Added
- **Dimensions drive the board's outline.** With the Dimension tool (D), click one edge of the board and then another: the dimension between them is the board's width or height, and the value typed moves the edge clicked second, with everything on the board staying in its place. One edge clicked twice (or two of its corners) gives its length.
- **On a sketched outline** every edge, corner and arc centre can be dimensioned; a click on an arc gives its radius (R), on a circle (a round board, a round cut-out) its diameter (⌀). Each line keeps its direction and each arc its angle, so a dimension changes sizes and never the kind of shape; a rounded corner or a round cut-out keeps its radius unless its own dimension changes it.
- A part or a hole dimensioned from an edge moves as before (the edge does not come to it) and follows the edge when the board's size changes.
- A size held by a dimension cannot be changed by Board setup, by dragging the board's edge or by the sketch: the status line says so. A value that would make the outline cross itself or leave a cut-out outside the board is refused. A sketch that removes an edge removes the dimensions on it and says how many.

### Changed
- Two lines clicked in the Dimension tool (two board edges, an edge and a construction line) now give the distance between them; it used to ask for a point.

## [3.193.0] - 2026-11-13

### Added
- **SPICE part: any part from its maker's SPICE model.** A part the library does not have (another op-amp, a regulator, a power MOSFET, a driver IC, a transistor, a diode) now runs on the model its maker publishes. Place **SPICE part** (Parts → Integrated circuits), press **Model…** in its inspector and paste the model or open the file (`.lib`, `.mod`, `.cir` …). The model is turned into the simulator's own elements, so the part runs together with the valves in everything the program does: live simulation, steady state, tolerance runs, Tune, the instruments. No second simulator, no setting to choose.
- **What a model may hold:** `.SUBCKT … .ENDS` with subcircuits inside subcircuits, `PARAMS:`, `.PARAM`, `.FUNC`, or a lone `.MODEL`. Elements: R, C, L and coupled inductors (`K`), DC sources, diodes (series resistance, breakdown), bipolar transistors (Gummel-Poon with the leakage terms ISE / ISC and base, emitter and collector resistance), MOSFETs (levels 1 to 3 as the square law, LTspice's `VDMOS`), JFETs, the controlled sources `E G F H` (linear, `VALUE={…}`, `TABLE`, `POLY`), behavioural `B` sources with `V()` and `I()`, and the switches `S` and `W`. PSpice, LTspice and ngspice spellings are read.
- **The dialog:** a file of many parts lists them (with a Find box for long files) and keeps only the one picked and what it needs. A lone transistor or diode model takes that device's symbol; a subcircuit of five pins is offered as an op-amp in the usual pin order; anything else is a box with the model's pins, whose names can be changed. Each pin of the model is set to a pin of the symbol, to ground or to nothing. What the model leaves out is listed (junction capacitances at their zero-bias values, transit times).
- **What is refused, with the reason:** `LAPLACE` and frequency tables, transmission lines, digital (`A`) devices, BSIM MOSFETs (level 4 and up), expressions of time. A part without a model, or with one that cannot be simulated, shows in the Checks and is left out of the run.
- **Board, files, export:** the model is saved inside the circuit file with the part. The SPICE export writes the part as one line and its model as it came. On the board the part takes a DIP-8 or SOIC-8 with the single op-amp's pinout (an op-amp), the usual transistor and diode cases, or a DIP in the model's pin order (a box); wire pads are always offered.
- **The simulator's behavioural source** (element kind `B` in `sim-engine.js`): a current or a voltage that is any expression of node voltages and branch currents, in the operating point, the transient and the small-signal (Bode, noise) analyses.
- **Checked against ngspice:** a bench of device models, sources, a switch, a table and a polynomial gives ngspice's operating point within 0.1 % (`tests/spicenet.test.mjs`). `npm run test:ngspice` now also runs 64 makers' op-amp models (Texas Instruments, Linear Technology, Analog Devices, Burr-Brown, Maxim, Motorola, Philips, JRC, National) as ×11 amplifiers in both simulators: 63 agree within 2 %, one (MAX407) is not solved yet and is marked so. The model files are not in this repository: the test reads them from the KiCad-Spice-Library project at a fixed commit. Of 283 well-known op-amp models tried while building this, 245 agree with ngspice, none gives a different answer, and ngspice itself cannot read the other 38.

### Fixed
- **Operating point of circuits with very steep linear stages.** Newton's step limit (25 V a step) was taken from every node, also from nodes that only resistors, capacitors and linear sources are on. Inside a maker's macromodel such a node can sit behind a gain of a million, and its huge first step held all the other nodes still, so the operating point was not found. The limit now looks only at nodes a nonlinear part is on. Circuits made of the program's own parts solve as before.
- A diode model with a very large saturation current (IS of 0.1 A, as some macromodels use for ideal clamps) made the junction-voltage limiter take the logarithm of a negative number.
- SPICE libraries: `$` inside a node name (PSpice's `$N_0001`) is no longer read as a comment; `|` and `&` in expressions, `.MODEL name (TYPE …)` and stray control characters in old files are read.

## [3.192.0] - 2026-11-12

### Added
- **Board outline sketch**: the board no longer has to be a rectangle. Construct ▾ → Board outline sketch… (or Board setup → Sketch the outline…, or a double-click on the board's edge) opens the outline as a sketch on the board. Tools: Select (S), Line (L), Arc through three points (A), Circle (C), Rectangle (R), regular Polygon (P), Slot (O) and Fillet (F); lengths, radii, angles and the number of sides can be typed while drawing. Corners drag with the lines that meet there, the mark in the middle of an arc bends it, a double-click on a line adds a corner, Del removes what is selected. The sketch has its own Undo and Redo; Finish makes it the board, Cancel leaves the board as it was.
- **Cut-outs**: a closed shape drawn inside the edge is a cut-out (a window, a slot for a transformer's lugs, a round opening). Any number of them.
- **Round board** in Board setup: Shape → Round and a diameter.
- The sketch is checked as it is drawn: an open end, lines that cross or touch, a cut-out inside another one are named in the bar (a loose end is red), and Finish waits until the shape closes.
- **Everything follows the shape**: the copper pours and their clearance to the edge and to each cut-out, the design-rule check (copper, holes and parts by the real edge), both routers (cut-outs are closed to tracks in the built-in one and in Freerouting), snapping and construction geometry (each edge and arc of the outline can be offset and referenced), the silkscreen, the 3D view and the STEP model (true arcs and cylinders), the printed and SVG drawings.
- **Gerber**: the Edge_Cuts file has one closed contour for the edge and one per cut-out; pours are cut back from them; silkscreen is clipped to the board. **KiCad**: the outline is exported as lines and arcs on Edge.Cuts, and a KiCad board with a shaped outline opens with its shape and cut-outs.
- Tests of the Gerber export for round, polygon and cut-out boards: the outline contours close and lie on the true edge, no copper or silkscreen outside the board or inside a cut-out, drills inside the board; the same files pass the Gerber fabrication check.

### Changed
- A rectangular board, with or without rounded corners, is written and exported exactly as before.

## [3.191.0] - 2026-11-12

### Added
- **Vaults in Safari and Firefox, read only.** These browsers cannot write into a folder, but they can read one you pick. In File ▾ → Revisions… → Kept in → A folder on this computer, **Choose folder…** now opens the browser's folder picker there: pick a vault made in Chrome or Edge (or one project's folder) and its projects and revisions are listed with their pictures, opened, compared on the sheet and with each other, and downloaded. Save revision, New project, milestones, Restore and Delete are off or say that saving needs Chrome or Edge. The folder is asked for again after the page is reloaded. The project manager reads a vault the same way.

## [3.190.0] - 2026-11-11

### Changed
- **More realistic 3D and STEP models of the XT power connectors.** The housing now has its chamfered end (the − side) along its whole length, as on Amass's drawings; a male has its shroud, a hollow mouth with a wall of 0.8 / 1.0 / 1.2 mm (XT30 / XT60 / XT90), round its gold pins with rounded tips; a female has its insert with a gold socket for each pin, open into the mouth; the + and − are moulded on top; the XT30's pegs stand in their ears and the XT60 / XT90's tabs go down into the board; the legs bend down into their holes. Upright ones (XT30UPB, XT60 solder cups) get the same shroud or insert on top and their cups down into the board. The STEP export writes these faces with their holes (inner bounds), checked valid in OpenCascade.
- The 3D view splits a face with holes, or a concave one, into triangles properly (it used to fan from one corner, which only suits a convex face without holes).

## [3.189.0] - 2026-11-11

### Added
- **Open KiCad project** (File ▾ → Open KiCad project…): a KiCad schematic and its board open as a circuit. Select the project's `.kicad_sch` sheets, its `.kicad_pcb` and `.kicad_pro` together in the file dialog (or a ZIP of the project's folder); a schematic or a board alone opens too, and File ▾ → Open… takes the same files. KiCad 6 and later.
- **Symbols become the program's own parts where it has them**, and simulate: resistors, potentiometers, capacitors, chokes, diodes, zeners, LEDs, transistors, MOSFETs and JFETs (told by their pin names), op-amps, the 555, connectors, and valves under any of their names (ECC83, 12AX7, 6Н2П), a dual valve's units as its sections. A type with no model here simulates as the nearest one and the list says so.
- **Imported part**: any other symbol is kept as KiCad draws it, with its pins, value and footprint. It is wired on the sheet and on the board and listed in the bill of materials, but left out of the simulation.
- **KiCad's nets**: wires and junctions, local, global and hierarchical labels, power symbols (GND becomes ground, +12V-like supplies power rails, other names sheet connectors), hierarchical sheets (each a sheet with its frame; a sheet used twice comes twice), buses by the names of their members. Compared with KiCad 7.0.11's own netlist on KiCad's demo projects: 13 of 14 agree pin for pin; the last has wires drawn over each other, which the list points out.
- **The board comes too**: outline, each footprint as the board file has it (pads, silkscreen, holes) in its place and on its side, tracks, vias, copper pours, keep-outs, mounting holes and texts. Top and bottom copper only. The board's rules are set from the layout so that it passes its own check.
- **Round trip**: a project exported with Export KiCad project opens again as the circuit and board it was (all 20 examples do).
- A list after opening says what came over (sheets, parts simulated and kept, tracks, vias) and what to check; **Show the board** opens the board.

### Fixed
- Opening or editing a very large circuit no longer stalls: joining wires at their crossings took time growing with the square of the sheet (87 s on a 2,400-wire sheet), now a fraction of a second.
## [3.188.0] - 2026-11-11

### Added
- **XT power connectors** (Ground & connectors → Power connectors (XT)): the Amass connectors of drone and RC batteries, chargers and controllers. XT30 (20 A), XT60 (35 A) and XT90 (45 A), each male (pins, designator XP) and female (sockets, XS): right-angle on the board (XT30PW, XT60PW, XT90PW), vertical on the board (XT30UPB), the XT60's solder cups upright in the board (XT60-M / -F), on a lead (XT30U, XT90H), and the XT90-S anti-spark female. Pick the model in the inspector's Model list; the parts search finds them by series, "drone", "lipo", "male", "female" and so on.
- **Their footprints and 3D bodies from Amass's spec sheets**: pin pitch (5, 7.2, 10.9 mm) and holes, the plated mounting tabs and pegs (MP pads, no net; the tabs' slots drilled round), the housing's outline on the silkscreen with + and − beside the pins, the yellow housing with its mouth and gold contacts in 3D at its real height. − is the contact at the housing's chamfered end, so a series' male and female are mirror images, as they mate. A right-angle one lies with its mouth at the bottom and can sit flush with the board's edge (no courtyard margin beyond the mouth). Cable versions get wire pads.
- **BOM**: an XT connector's line carries the Amass order code (XT60PW-M30.G.Y …) and its rating (35 A, 500 V DC) unless you type another part number; the inspector shows the code in the Part number field.

## [3.187.1] - 2026-11-10

### Fixed
- **Zooming and panning a big circuit no longer stutters.** With the voltages, currents and the animation on, a large schematic (the 50 W CFP amplifier, example 17) took longer to draw than a wheel notch lasts, so the view froze and jumped. Now the wheel (and dragging the view with the middle button or Space) stretches and moves the picture last drawn, and the sheet is drawn sharp again once the view rests (160 ms; on a long zoom it is redrawn on the way when the picture runs out). On a CPU slowed four times, a wheel step went from 66 ms to 17 ms.
- The sheet draws only what is on screen (parts, wires, stickers, animated dots); the grid, junctions and each wire's dots are filled in one go; the zoom readout no longer makes the hover hints rescan the page on every notch; dragging the view no longer places the stickers anew on every move.

## [3.187.0] - 2026-11-10

### Added
- **Vaults: revisions kept in a folder on your computer.** In File ▾ → Revisions…, the new **Kept in** list chooses where projects and their revisions live: on aerocat.tech as before (the site's owner only), or in a vault, a folder on this computer that you choose with the browser's folder dialog. Everything in the dialog works on the folder: New project, Save revision (Ctrl+Alt+S), the list with its history graph, Open, Compare on the sheet, Compare with…, milestones and their release package, Restore as rN, Download all, the toolbar's r5 chip and Rev. auto. Nothing is sent anywhere and no login is needed, so revisions now work on any copy of the app.
- **Several vaults.** Add a folder… in Kept in adds another vault (one folder for each project, for example), the list switches between them and Forget folder takes one off the list, leaving its files. Each vault has an id in its `tubecad-vault.json`; a circuit saved with File ▾ → Save names the vault its revision is in and switches to it when opened, and a `#rev=…&vault=<id>` address opens a revision from that vault.
- **Plain files in the folder**: a folder for each project, named after it, with `project.json`; each revision as `r<n>.json`, a design that File ▾ → Open reads, with `r<n>.sheet.webp`, `r<n>.board.webp` and its release files in `r<n>.files`. A project's folder may be renamed or moved within the vault (it is found by its id).
- **The project manager on a vault**: `projects.html` has the same Kept in switch; on a vault it lists the folder's projects with status, tags and search, their revisions with pictures and release files, the Trash (30 days) and Import project…. **Copy to folder** and **Copy to aerocat.tech** copy a project with all its revisions, pictures and release files from one store to the other.
- The start screen's **Your projects** shows the projects of the store chosen, the vault's included.

### Notes
- Folders need the File System Access API: Chrome, Edge and other Chromium browsers. Firefox and Safari keep the site's store only. After a browser restart the browser may ask again for leave to use the folder (Allow).

## [3.186.0] - 2026-11-08

### Added
- **Noval magic eyes** from their datasheets: EM84 and the Soviet 6Е3П, bar indicators whose two green bars grow together as the grid goes to −22 V (Philips data), and 6Е1П, a noval fan whose shadow widens from 7° at 0 V to about 55° at −15 V (its datasheet curve). Both move under Animate.
- **Mercury-vapour rectifiers** 83 (full-wave) and 866A (half-wave, top cap): a near constant 15 V arc drop at any current; the vapour glows blue with each conduction pulse under Animate and the filament glows. Checks compare the DC current and each anode's peak inverse voltage with the ratings.
- **Incandescent lamps** #47, #44, #1869, #327 and a 60 W 230 V bulb: the filament's resistance follows its rms current (cold about a twelfth of hot), so a lamp limits current softly (dim-bulb tester); it glows on the sheet from dull red to warm white.
- **Nixie tube** ИН-14: the digit whose cathode is pulled down glows orange; a rotary selector on its cathodes steps the digit with a click under Animate.
- **Panel meters**: a moving-coil ammeter or voltmeter and a VU meter (0 VU at +4 or 0 dBu), the needle drawn on the sheet and moving with a meter's ballistics under Animate; Checks warn when it pins.
- **Batteries**: 9 V PP3, AA cells and packs, Li-ion 18650 cells and packs, 12 V lead-acid, with *Charge left* setting the voltage and internal resistance; the inspector estimates how long it lasts.
- **Potentiometers**: reverse-log taper, dual-gang (stereo) pots by naming sections R1.1 / R1.2 (they turn together on the sheet and in the inspector), and switched pots (an on–off switch at the start of the travel).

## [3.185.0] - 2026-11-08

### Added
- **Glowing tube heaters.** Once a circuit is simulated every tube's heater glows orange on the schematic (a directly heated filament, as on a 2A3, 300B or 5U4G, brighter and yellower). Pressing ∿ Animate switches the amp on: each heater starts cold and warms up over its own warm-up time (the oscilloscope's power-on model), dull red first, orange when hot.
- **Play the circuit live under ∿ Animate.** The sheet becomes the amp's front panel: drag a potentiometer's wiper along its body (or turn it with the mouse wheel, 2 % a notch; Ctrl+wheel still zooms) and a single click flips a switch, presses a button, steps a rotary selector or plugs a switched jack. The circuit runs again as you turn (a quick run, even with Live off), so dots, stickers, LEDs, eyes and the scope parts follow; letting go is one undo step.

## [3.184.0] - 2026-11-08

### Added
- **Window tabs at the bottom of the CAD**, like the part / assembly / drawing tabs of a mechanical CAD: Schematic, Board, the instruments (oscilloscope, spectrum analyzer, Bode plotter, curve tracer) and the manual switch inside one browser tab instead of separate browser windows. **+** opens a tool in a tab, × closes one, ⧉ moves one to a window of its own (for a second monitor; its tab then brings that window up), a reload keeps the open tabs, Alt+S / Alt+B still jump. A tool window of its own (Board or Schematic button) brings up the CAD showing that tab.

### Changed
- *View ▾ → Board in this window* is now **Windows as tabs**, on by default and covering every tool, not only the board; untick it for a window per tool as before.

## [3.183.1] - 2026-11-05

### Fixed
- The project manager no longer stops at *Could not read the store: not found* when the store on the server is older than the page (no trash yet): it lists the projects and says to run `server/share/update.sh`.

## [3.183.0] - 2026-11-05

### Added
- **Performance history.** A revision saved right after a simulation keeps its results (output power, efficiency, dissipation, measurements); the Revisions preview lists them with the change since the revision before and charts one over every revision (click a row). *Compare with…* shows both revisions' results side by side; the manager shows each revision's output power.
- **Release package with a milestone.** Starring the revision on the sheet offers to keep its Gerbers, BOM and schematic PDF with it on the server, listed for download in the preview and the manager and carried in *Download all*.
- **File ▾ → Autosaves…**: copies kept in this browser while you edit (every 5 minutes of editing and when the tab is hidden or closed, the newest 60), each with what changed; Open puts one on the sheet, Ctrl+Z undoes it.
- **Your projects on the start screen** (signed in on aerocat.tech): up to 8 projects with their pictures, revision, status and milestones over the examples; a click opens the newest revision.

## [3.182.0] - 2026-11-05

### Added
- **Compare any two revisions.** *Compare with…* in File ▾ → Revisions… (or Shift+click in the list) shows two revisions side by side with every change between them, without opening either; *Open rB, mark changes since rA* puts the newer one on the sheet with Compare on.
- **Compare by connections.** What a pin is connected to is compared, not how the wires are drawn: a part moved with its wires says *wires redrawn, same connections* instead of a count of wires; a pin that now joins other pins is listed as rewired, with what it joins and leaves.
- **The board in Compare.** Parts placed, taken off, moved or turned, footprints, tracks (with their length), vias, the outline and the rest are listed, and the Board window draws them over the board while Compare is on. Each revision keeps a picture of its board (Sheet | Board in the preview).
- **A saved file remembers its revision**: File ▾ → Save keeps the project and revision the sheet came from, and opening the file again brings the r5 chip back. Each browser tab keeps its own revision.
- **Revision in the title block and on the board**: *auto* in the title block's Rev. field shows r5 (r5+ once changed since) on the sheet, in prints, PDFs and the KiCad export; `${REV}` in a board text puts it on the silkscreen and in the Gerbers.

## [3.181.0] - 2026-11-05

### Added
- **Trash for projects and revisions.** Deleting a project or a revision (in the project manager) moves it to a **Trash** card at the bottom of `projects.html`, where *Restore* brings it back for 30 days; after that it is deleted for good, or at once with *Delete for good*. Revision numbers are never reused.
- **Import project…** in the manager: a *Download all* file, a design saved with File ▾ → Save (as one revision), or a project's folder from a backup (`revisions/<id>/`) becomes a project again, with its numbers, messages, milestones and pictures. *Download all* now also carries the pictures, so nothing is lost on the way out and back.
- **Restore as new.** An older revision can be saved again as the newest one (*Restore as rN* in File ▾ → Revisions…, *Restore as new* in the manager), marked *from rN*, without touching the sheet; the revisions after it stay.
- **History graph** in the Revisions list: each revision is joined to the one before it, and one saved after opening an older revision branches off from that one, so tries that went another way stand out; milestones are gold dots.
- **The manager shows more and finds more**: each project's newest picture, milestones, a **status** (Idea, Design, Building, Done, Archived) picked in the list and a status filter (archived ones hidden by default), **tags** (Edit…), *Open rN ↗* for the newest revision, and a search that looks through every project and revision on the server (names, notes, tags, messages, changes, milestones), listing the revisions it found with the words in bold.
- **Nightly backup of the server's store** (projects, revisions, short links) to the desktop, with a copy kept where the NUC cannot reach it, and restore instructions next to the backups (see `server/share/README.md`).
- The store also keeps a board picture, simulation results and release files with a revision (used by the next versions).

### Changed
- The store accepts up to 48 MB a request under `/api/rev/` (an imported project) and has 256 MB of memory; `update.sh` raises the nginx limit once.

## [3.180.0] - 2026-11-04

### Changed
- **A transformer shows its model when you select it.** The output transformers' *Model* and the interstage's *Kind* are now kept with the part, so the type you picked stays in the inspector (and on the schematic label) when you type your own value over a field: the list marks it *(edited)* and the inspector names each value that differs from the datasheet. *Custom (your datasheet values)* is a transformer of your own. Circuits saved before are recognised by their values, as before.

### Fixed
- **Examples 13 and 14 showed "Your datasheet values" instead of their transformer.** Example 13's 1627SEA had a leakage of 16.2 mH against the model's 20.2 mH, and the 1608's primary DCR of 101.7 Ω (from Hammond's drawing) was rounded to 102 Ω in the catalogue, so neither matched. Example 13 now has the model's leakage (no change at 1 kHz), the catalogue keeps the drawing's 101.7 Ω, and examples 04, 13, 14 and 15 name their transformer (1627SEA, 1608, 1750H). The Gubin examples' output transformers are their own, so they show *Custom*.
- **Capacitances under 1 nF showed as 0 in the inspector** (a transformer's 200 pF winding capacitance, a 100 pF capacitor): the field now shows them in pico (200p). The value itself was always kept and simulated.

## [3.179.1] - 2026-11-03

### Removed
- **Board sockets with no drawing of their tails are no longer offered** (GZC7-Y-B, GZC8-Y-4, GZC9-F-Y-55, GZC9-Y-3, ПЛ9-4К, ПЛ7-4К): no shop, maker or catalogue publishes where their tails come down, and a footprint guessed from photos would not fit. The *Tube socket* list now has 88 GoodComponent and 29 Soviet sockets; chassis sockets stay, as they are wired to the board. A circuit saved with one of them shows *Any socket*.

## [3.179.0] - 2026-11-03

### Added
- **Soviet tube sockets.** The *Tube socket* list also has 31 Soviet sockets (ПЛК, ПЛ, ПП and the Chinese ones made to them), as sold by tec.org.ru, under their designations.
  - **ПЛК9-2П** (noval, tails bent out to Ø20), **ПЛК7-1П** (B7G, tails straight down on Ø9.5) and **ПЛК8-ПО** (octal, straight down on Ø17.5) solder into the board: their footprints and 3D models are taken from the shop's drawings.
  - ПЛ9-4К and ПЛ7-4К (board sockets with no drawing of their tails) and the chassis ones, with mounting screws and cut-outs where the drawings give them (ПЛК9-Ф, ПЛК9-Д40/55/60, ПЛК9-Э46/75, ПЛ9-3ПЭ-55, ПЛК7-Ф, ПЛК7-Д55, ПЛК7-Э46/55/60, ПЛ7-2КЭ-46/55, ПЛ7-1К, ПП-7, ПЛ8-1П, ПЛ8-3П, ПЛ8-1К, ПЛК8-2в, ПЛ24Ш-2К, ПЛКМ-2, ПЛКМ-4/1, ПЛК-300B, ПЛК-ГУ50, ПЛК-6С33С-Gold), go on the BOM.
  - The BOM's socket line gives the designation, its Latin spelling (the PDF fonts have no Cyrillic) and a link to the shop's page.
- **GZC7-Y** (GoodComponent's ceramic B7G board socket) has its footprint and 3D model now, from Parts Connexion's drawing of it (tails straight down on Ø9.5). The other board sockets still without one were looked for elsewhere too (Parts Connexion, the maker Dongxin's pages, the KiCad library work, Russian shops): no drawing of their tails is published, so GZC7-Y-B, GZC8-Y-4, GZC9-F-Y-55, ПЛ9-4К and ПЛ7-4К stay BOM only; Dongxin's GZC9-Y-3 drawing gives its body but not its tail circle.

## [3.178.2] - 2026-11-03

### Fixed
- **The generic UX4 socket footprint (2A3, 300B and other 4-pin valves on *Any socket*) has its pins on a 16.25 mm circle**, as real UX4 sockets do (GoodComponent's GZC4-T-G drawing); it had them on 22.2 mm, so a board made with it would not take a real socket. Example 13's board is re-routed for it (0 to route, 0 rule violations). The other generic sockets were checked against their standards and are right.

## [3.178.1] - 2026-11-03

### Fixed
- **A dual valve's sections share their socket.** Picking a *Tube socket* for one section of a dual triode (VL2.1 in the Gubin amplifier) now sets it on the other section too, and either section's inspector shows it; before, the other section kept *Any socket* and a pick made there was ignored.

## [3.178.0] - 2026-11-03

### Added
- **Real tube sockets from GoodComponent.** The tube's inspector has a **Tube socket** field listing GoodComponent's sockets for the valve's base (92 in all: noval, B7G, Magnoval, octal, UX4, jumbo 4-pin, ГУ-50, ГМ-70, 6С33С), the board ones first.
  - The 20 PCB-mount sockets with a published drawing get their own **board footprint**, measured from the drawing: tails on their own circle (bent-out tails on Ø21.5 for GZC9-Y, for example), drill per tail size, flange screw holes as unplated holes, the flange outline in silk. Picking a socket sets the board footprint once; a footprint picked by hand afterwards stays.
  - Each of them gets its **3D model**: ceramic, bakelite or PTFE body to its heights, the metal flange with its screws, the shield can (PCP9-Y-1, GZS9-B-1), and the valve seated on top of the socket.
  - Chassis, under-chassis and panel sockets put the valve on wire pads.
  - The **BOM** socket line shows the picked socket's item number (and its gold-pin version) with a link to its shop page.

## [3.177.0] - 2026-11-02

### Changed
- **No more Windows menu: the CAD's menus are arranged the way other simulators arrange them.** LTspice, Multisim, Altium and KiCad keep their Window menu for tiling and switching open windows, and put the instruments and analyses with simulation (Multisim's *Simulate → Instruments / Analyses*, LTspice's and Qucs's Simulate menu), the PCB behind a switch (KiCad's *Switch to PCB editor*, Proteus's module tabs) and the manual under Help. So:
  - **Analyze ▾**, next to *▶ Simulate*: *Instruments* (Oscilloscope, Spectrum analyzer, Bode plotter, Curve tracer, each in its own window ↗) and *Analyses* (Tolerance runs, Power sweep, Noise and hum, Parameter sweep, Listen, each a tab under the schematic; they were in *View ▾*). Below 1080 px it shows only its icon, so the toolbar stays one row down to 940 px in English and Russian.
  - **View ▾** keeps what the schematic shows (Voltages, Currents, Legend, Bill of materials, Checks) and takes *Board in this window*, with the interface language.
  - **?** is now the **Help menu**: *Quick help and shortcuts* (F1 or ? still open it straight away), *Manual* ↗ and *About & credits*.
  - *Board layout* left the menus: the *Schematic | Board* switch at the left of the toolbar (Alt+B) is the one way to the board, as before.

## [3.176.0] - 2026-11-02

### Changed
- **A new parts panel**, after the part choosers of KiCad and Altium. Each part is a compact row with a small picture of its own schematic symbol (drawn by the sheet's code), its name and its value in a quieter colour; group titles have line icons and part counts and stay at the top while their parts scroll; sub-groups are small captions instead of bright blue text.
- **Preview card** under the list: point at a part (or reach it with ↓ ↑ from the search box) to see its symbol large, its value and what it is (a tube's type, names, ratings and heater). Its title folds it away. The hover tooltip on palette parts is gone: the card says the same, without covering the sheet.
- **Search**: a search icon and a fold-all button beside the box; the typed text is marked in the names; ↓ ↑ walk the results and Enter picks the marked one.

### Added
- **Drag a part onto the sheet** to place it: its symbol follows the pointer and lands where you let go.
- **Favorites and Recent** at the top of the panel: right-click a part (or ☆ in the preview) to keep it in Favorites; Recent lists the last 8 parts picked. Kept in the browser.
- The palette is 240 px wide by default (was 210).

## [3.175.0] - 2026-11-02

### Changed
- **Example 04 now plays into a speaker.** The IRF820 source follower runs at ~29 mA (R7 5.6 kΩ 10 W, VT1 ~4 W on a heatsink) and feeds a Hammond 1627SEA (2.5 kΩ:8 Ω) through a 10 µF parafeed capacitor (no DC in the transformer), with an 8 Ω speaker on the secondary: about 0.5 W at 1 Vpk in. The board grows to 110 × 96 mm with the transformer's wire pads and a speaker terminal on the right edge, the 10 W resistor along the bottom; 0 to route, no rule violations. Every other amplifier example already drives a speaker.

## [3.174.1] - 2026-11-01

### Changed
- **A dimension's value goes wherever it is dragged**, up, down, left or right, in the Board: the dimension line moves nearer or further and its extension lines follow, still on the things it measures; dragged past an end, the line runs on to the value (it snaps back to the middle near it). A point-to-line dimension can now be moved sideways along its line too. The grab point stays under the pointer.

## [3.174.0] - 2026-11-01

### Changed
- **Board dimensions work like Smart Dimension in SolidWorks.** A **Dimension** button on the toolbar and the **D** key (Smart measure moves to Shift+D). Placing a dimension pops up a **Modify** box on its value with the distance selected: type, Enter or ✓ moves the second thing, Esc or ✗ keeps it, ⇄ flips the side, ↑ ↓ step 0.1 mm (Shift 1 mm). The tool stays on for the next dimension until Esc.
- In the Dimension tool a drag on a dimension's value moves it and a click opens its Modify box; with Select a double-click opens the box (it used to send you to the inspector). A pointer twitch during a click no longer counts as a drag.
- Smart measure's **Pin** is now **Keep** (Enter): a centre-to-centre measurement between pads, part origins, holes, vias, texts or corners becomes a reference dimension that is saved and can be dragged; typing a value into it makes it drive. Other measurements are pinned as before.

## [3.173.0] - 2026-11-01

### Added
- **Oscilloscope power-on scenarios.** *Scenario* replaces the Cathodes warm up box: **Cold start** (heaters and B+ at t = 0), **Hot restart** (hot cathodes, the mains onto empty capacitors), **Standby switch** (the heaters for a set delay, 30 s by default, then B+; time counts from the switch) and **Soft start** (the mains through a set resistor, 47 Ω, or the circuit's NTC inrush limiters, until a relay shorts it at a set time, 2 s; the report lists the relay). Auto duration follows the scenario.
- **The power-on run as it goes.** The record draws left to right every half second while the run goes on, with a line where it has got to and *12.4 s of 30 s · about 15 s left* in the status line. **■ Stop** keeps what has been computed as a shorter run, with its report. The Run button's hint gives the last run's speed and the time to expect.

## [3.172.0] - 2026-11-01

### Added
- **Oscilloscope power-on: warm-up lanes.** Under the record strip, one lane per heated tube on the screen's time axis (linear or log): a bar filling with the cathode's emission, a mark and *warm at* where it reaches 90 %, orange spans where the run found it overdrawn with a cold cathode, and its emission at the cursor on the right.
- **Capacitors plotted without a probe.** *Show…* in the power-on report plots any capacitor's voltage from the run's record (no new run), in its own colour with its own volts/div and rating line; clicking a capacitor's event plots it too. With no probe on the scope, B+ (the first reservoir capacitor) is plotted by itself.

## [3.171.0] - 2026-11-01

### Added
- **Oscilloscope power-on mode: report strip, time presets and log time.** In Power-on mode the controls sit above the screen (Duration, Cathodes warm up, ▶ Run) with time presets **Inrush** (0–200 ms), **Warm-up** (to three time constants of the slowest cathode), **Settled** (the last 200 ms) and **Whole**, keys 1–4, a **Log time** axis (log<sub>10</sub>(t + 1 ms), labelled 1-2-5) so the inrush and the warm-up show on one screen, and **Rating lines** on or off. Under the screen the **Power-on report** replaces the notes in the side panel: every event in time order with its time, part, value against its rating and a tag, **Critical** (a capacitor over 1.15 × its rating, a rectifier surge over its peak rating), **Warning** (a capacitor over its rating, a tube overdrawn while cold) or **Info** (a capacitor within 10 % of its rating, B+ settled to ±1 %), a verdict and **Copy**. Clicking an event zooms the screen to it with marker A on it; the overview strip and the screen's time axis carry a tick per event with its text on hover. On a narrow window the controls, presets, screen and report stack; at medium widths Display fits one row.
- The power-on run keeps a coarser min/max record of every capacitor's voltage (engine `watchPoints`), for B+ settling now and for plotting a capacitor without a probe next.

## [3.170.0] - 2026-11-01

### Changed
- **Cathode warm-up time constants from the heater's power and the kind of cathode.** τ now comes from P<sub>h</sub> = V<sub>h</sub> · I<sub>h</sub>: a directly heated filament 0.8 + 0.25 · I<sub>h</sub> (1–2 s); a standard indirectly heated cathode 4 + 1.2 · √P<sub>h</sub> (5–8 s: 12AX7 5.6 s, 6V6 6 s, EL84 6.6 s); a heavy one, a power tube or rectifier with 5 W of heater or more, 5 + 0.5 · P<sub>h</sub> (8–12 s: 6L6GC 8 s, EL34 9.7 s, KT88 10 s); a slow-start rectifier or damper (GZ34 / 5AR4) 5 + 0.5 · P<sub>h</sub> (10–15 s). The tube's inspector names the class and heater power.

### Added
- **Warm-up time constant** in the tube's inspector: a datasheet or measured value for the power-on run (0 keeps the automatic one).

## [3.169.0] - 2026-11-01

### Added
- **Driving dimensions in the Board window** (Construct ▾ → Dimension, Shift+D), the way a mechanical 2D sketcher does it. Click two things — a pad or a part's origin, a mounting hole, a via, a text, a keep-out corner or edge, a board corner, edge or centre, a construction point or line — place the dimension (above or below: horizontal; to the side: vertical; between: aligned; or H, V, A; a point and a line: the distance square to it), type the value and press Enter: the second thing moves there, the tracks on its pads following. They stay that far apart: drag either and the other follows, and a thing held in one direction only slides in the other; what cannot move goes back and the status line names the dimension that holds it. Locked things never move.
- **Align horizontally / vertically** (Construct ▾) for two or more selected parts, holes, vias or texts: the others line up with the first and stay lined up.
- **Reference dimensions and how defined a thing is.** A dimension that would over-constrain the board becomes a reference one (grey, in brackets: it only reads the distance); one that can no longer be met is drawn red. The inspector of a dimension edits its value and role; a part's, hole's, via's, text's or keep-out's inspector says how many dimensions hold it and whether it is fully defined or still free to move sideways or up and down, with Remove its dimensions. Show and Clear dimensions are in the menu. Our own least-change solver (Newton steps of the smallest move, the thing just dragged held still; the rank of the equations tells redundant dimensions and what is fully defined) solves 100 dimensions in a few milliseconds to 0.001 mm.
- Dimensions are notes for the designer: saved with the board, never exported (silkscreen, Gerbers, drill files, PDFs, KiCad, STEP, SVG). Help, README, hover hints and Russian included.

## [3.168.0] - 2026-11-01

### Added
- **Cathode warm-up in the power-on transient** (oscilloscope → *Power-on*, *Cathodes warm up*, on by default). The tubes' cathodes start cold and heat with their own time constant, typical for their heater: a directly heated filament (5U4G, 5Ц3С, 2A3, 300B) in 1–2 s, an indirectly heated cathode in 5–10 s (12AX7 about 6 s, EL84 7 s, EL34 and GZ34 about 10 s; the tube's inspector shows it). What a cathode can emit follows Richardson's law for an oxide cathode, so a cold tube draws nothing and the current comes up as it warms. The run shows what that does: B+ overshooting on silicon diodes or a fast directly heated rectifier until the amplifier's tubes conduct, a slow indirectly heated rectifier bringing it up gently.
- **Capacitor ratings on the power-on record.** A dashed line marks the voltage rating of every capacitor a channel reads across (its own, or the one the BOM picks from the settled peak), red when the trace goes over it; capacitors over 90 % of their rating during the run are listed under the controls.
- **Cold-cathode and surge warnings.** The power-on run lists a tube overdrawn while its cathode is still cold (below 90 % of its working temperature, the circuit asking 1.5 times or more what it can emit, more than it passes once settled and near its rating: for a rectifier 70 % of its peak current per anode, the handbook's or about 3 × its rated current), which strips a cathode's coating; and a rectifier's switch-on surge over its peak rating (hot cathodes onto empty capacitors, as with a standby switch).
- **Longer power-on runs.** *Duration* has *Auto* (three time constants of the slowest cathode, 5–60 s, opening on the whole record; 1 s with hot cathodes) and 5, 10, 20, 30 and 60 s. A run over 2 s takes at most 600,000 steps.

### Fixed
- The oscilloscope's time axis rounded labels at 2.5 s/div (and other steps with a fraction) to whole numbers (3 s, 8 s, 13 s for 2.5, 7.5, 12.5 s).

## [3.167.0] - 2026-11-01

### Added
- **The manual in Russian** (`help-ru.html`). With the interface in Russian, every way into the manual (*Windows ▾ → Manual*, the help dialog's link, **?** in the instruments and the Board) opens the Russian translation, all 19 sections, using the interface's own Russian names for menus and buttons. The parts reference, the glossary of readouts, the tube table and *About & credits* are built in Russian too, from the same Russian texts as the hover hints. An **RU / EN** button at the top of the manual's contents switches the manual and the interface together, and switching the language in any other window brings an open manual along. A test keeps the two manuals in step (the same sections, anchors, links, lists, tables and code).
- Russian names for the inspector fields and parts that still showed in English (pickup, cartridge, relay, rotary switch, vactrol, interstage transformer, speaker driver fields and others), in the inspector and the manual alike.

## [3.166.0] - 2026-11-01

### Added
- **About & credits** (Help → *About & credits*, and section 19 of the manual): the app's version, who made it and links to the blog post, the source and this changelog; the models and data it is built on (Norman Koren's tube equations, Katsnelson & Larionov's handbook for the Soviet tubes, the makers' datasheets, SPICE's device models, Thiele–Small, ngspice as the test reference, the drawing standards); the software (AssemblyScript, which compiles the solver, and the optional Freerouting); and, under *Show all credits*, the sources of the example circuits, the optional online services (the AI providers, DigiKey, RADIO BOB!) and the fonts and icons. It ends with the MIT licence and a safety note: a simulation is an estimate, not a safety check, and tube amplifiers run at lethal voltages. The dialog is in Russian too, with the Russian blog post.

## [3.165.1] - 2026-10-31

### Changed
- **The 3D view is for looking, not editing.** While it is open, the Board toolbar hides what does nothing there: undo and redo, the tools (Select, Route, Via, Text, Hole, Pour, Keep-out, Measure), the layer and grid, Construct ▾, Fit, Update, Auto-route, Route ▾ and Board ▾. The Schematic | Board switch, View ▾ (to go back), Export ▾, the language and help stay; the tools come back with the layout.

### Fixed
- The construction input box (the small purple frame) showed as an empty pill at the board's top-left corner, also over the 3D view, when it should have been hidden.

### Removed
- **Measure in the 3D view** (added in 3.162.0): the button, D in the 3D view and its readout. Smart measure in the layout (D) stays.

## [3.165.0] - 2026-10-31

### Changed
- **All example schematics tidied for reading (examples 01–20).** One ground bar with a single ground symbol per area instead of a symbol at every part; each supply rail of the transistor amplifiers (16–20) a single bus with one rail symbol, and their supply terminal with its decoupling capacitors in one block; parts moved a grid step or two so that no wire runs through a part, a designator or a value, and no label sits on another; square corners, fewer crossings and zig-zags; notes and the signal generator inside the frame. Nothing electrical changed: every example was checked in the app before and after for the same parts and values, the same nets pin for pin, the same named supplies and board net names, and the same DC operating point at every pin. The boards are untouched (still 0 open, 0 rule messages). Example 07 was already clean and stays as it was. Gallery pictures redrawn.

### Fixed
- **Title block text running into the next cell.** A value too long for its cell (the 555 examples' and the Hammond examples' technical reference) was squeezed into one line and overflowed; it now wraps onto two or three lines.

## [3.164.0] - 2026-10-31

### Added
- **Five transistor power amplifiers with SMD boards (examples 16–20).** The app's own designs, 7 to 12 transistors each, simulated and with a finished two-layer board placed part by part as a board designer would (input jack on the left, outputs and speaker terminal on the right, supply terminal beside the output devices with their decoupling capacitors, M3 holes in the corners, ground pour on the bottom), routed by the grid router to 0 connections open and 0 rule messages: a 12 W amplifier with complementary feedback pairs at ±15 V, all SMD (12 W at 1 % THD); a 50 W amplifier with MJL4281A / MJL4302A outputs on the board edge at ±30 V (51 W); a 14 W single-ended class-A amplifier with a 1.8 A current sink, 4 × TIP36C on heatsinks along two edges (14 W, 64 W of heat at idle); a 30 W quasi-complementary amplifier with a bootstrapped VAS and TIP41C outputs in D²PAK (32 W); a 40 W amplifier with IRF540N / IRF9540N followers in D²PAK (38 W at 1 %, 47 W at 10 %). Each one's Gerber and drill files were checked against its design (drills, copper, the netlist read back from the copper, clearances, mask, paste, placement file): no differences. Gallery pictures, Russian titles and descriptions.
- **Transistor models:** BC546B, BC549C, BC556B, BC559C; TIP35C / TIP36C (TO-247, 25 A); MJL4281A / MJL4302A (TO-264, 230 W), fitted to their data sheets' hFE and V<sub>BE</sub> curves, with pinouts.
- **Rule check: vias in SMD pads.** A via in or touching a surface-mount pad is an error: the mask opens over it and the solder paste runs down the hole, starving the joint (*Design rules → Vias in SMD pads*).

### Fixed
- **The grid router no longer drops vias into SMD pads.** It treated its own net's SMD pads as free copper and put a via in the pad (a ground pad down to the bottom pour, for one); the Gerber check of the new boards found 4 to 7 per board. Vias now keep 0.15 mm or more off every SMD pad, and the track leaves the pad to drop through beside it.
- **DC operating point of circuits with steep bias networks.** The solver's gmin stepping gave up at the first failed step and its source stepping went in fixed twentieths; a CFP output stage with a Vbe-multiplier servo failed to find its bias at some trimmer settings ("singular matrix"). Both now step adaptively (smaller steps where it struggles, larger where it is easy).
- **Silkscreen references on dense SMD boards.** A part's reference went above its body even when a neighbour's pad was there (the maker clips it); it now takes the first spot of above, below, right or left that stays on the board and clear of the pads nearby, in the board view, Gerbers and KiCad export alike.
- **Latch-up found in simulation and designed out (example 17).** Overdriven into clipping, a VAS current sink that shared its LED reference with the input pair saturated, robbed the reference and held the output at the negative rail; a 4.7 kΩ base resistor stops it.

## [3.163.0] - 2026-10-31

### Added
- **Construction geometry for placing mounting holes (Board, Construct ▾).** Dashed construction lines through two points or one point at an angle θ (C; endless, ray or segment; the angle from the X axis, a board edge or another line), offsets of a board edge, a keep-out edge, a construction line or circle, or the whole outline contour with its corners rounded smaller (O; d > 0 into the board), circles and arcs round holes, pads and points with R from the centre or from the hole's rim (Shift+C; also a hole's right-click menu), reference points (Shift+P), and linear and polar arrays by step or total span. Drawn dashed in their own colour, saved with the board, and never in any export (Gerber, drill, PDF, KiCad, STEP, SVG).
- **Snapping and typed numbers.** Clicks stick to construction points, crossings (line–line, line–circle, construction–board edge), circle centres and quarter points, the rounded corners' centres, segment midpoints and ends, tangent points while drawing a line, and onto construction; Construct ▾ → Snap to turns each kind on or off, Alt snaps to the grid only. Smart measure snaps to them too. With a construction tool or the hole tool on, digits go into a box by the pointer (θ, d, R, Δx Δy Ø; Tab, Enter, Esc) and the dashed preview follows.
- **Tied, so it follows.** Every item keeps what it was drawn from: resizing the board or moving a hole, pad or part moves the construction and the mounting holes placed on it. The hole tool ties a hole to the point it snaps to, Δx Δy from a hole, pad, corner or crossing; a hole dragged by hand keeps its tie with the new offset; Detach (inspector, right-click) turns an item or hole into plain coordinates, and deleting an item detaches what was drawn from it. The inspector shows each tie in words (e.g. "Offset = 5.00 mm from board bottom edge") with fields to change it. Board setup's corner holes are now tied to their corners. Holes on all of an item's points, or on every construction point, at once; several selected holes take one diameter and plating. Show, Lock and Clear construction in the menu.
- **Hole tolerance and finish.** A mounting hole takes a diameter tolerance (+/−) and a counterbore (Ø, depth) or countersink (Ø, 82°/90°/100°/120°), drawn on the board and listed for the board maker in the Gerber ZIP's README.
- **Hole to the board edge design rule** (Design rules → Hole to the board edge, 1 mm by default): a mounting hole's wall too near the edge, or cutting it, is reported; the hole tool's ghost turns red there. Help, README, hover hints and Russian included.
## [3.162.0] - 2026-10-31

### Added
- **Smart measure in the Board window** (from the STEP viewer, the parts that fit a board). The Measure tool (D) now knows what it stuck to. One click gives the thing's size in a card at the bottom left: a pad's size, shape, drill, annular ring, side and net; a via's pad, drill and ring; a hole's diameter, copper ring and distance to the nearest board edge; a track segment's length, angle and width with the whole track's length, layer and net; the board's size and area. A second click gives what relates them, and before it the card follows the pointer: two pads, vias or holes give the pitch centre to centre (Δx, Δy, direction), the copper edge to edge checked against the clearance rule for those two nets (high-voltage classes and IPC-2221B included), drill wall to wall and the outer span, with Centre / Edge / Outer (or C) choosing the one drawn; a centre or a point against a track or the board edge gives the distance square to it, where the foot falls and the copper gap against the clearance or edge-clearance rule; parallel tracks or edges give their gap and offset, others the angle and where their lines cross. Copper closer than the rules is red. Pin (Enter) keeps measurements on the board (Del takes the last off, Clear all), Copy puts the details on the clipboard, units mm, mil or inch. A pad now wins over the track end on its centre when snapping.
- **Measuring in the 3D view.** Measure (or D in the 3D view): click a point on the board or a part for its height above the board, a second for the distance in 3D with ΔX, ΔY, ΔZ and along the board; a click sticks to the nearest corner of the surface it hits. Help, README, tooltips and Russian included.

## [3.161.1] - 2026-10-31

### Fixed
- **Square pads' corners in the board's checks.** The design-rule check, teardrops, pour spokes and the grid router measured a square pad (pin 1 of a socket, an IC, a TO-92, a transformer) as a rounded capsule, which reaches past the square's sides but misses its corners by up to 0.26 mm. Copper could pass a corner closer than the rule and still show 0 rule messages: a Gerber check of every example found a track 0.09 mm from the 2N3904's emitter pin (examples 1 and 2) and two teardrops inside their clearance (examples 3 and 10). Square pads are now measured as their rectangle, corners included, everywhere the clearance is checked or kept; the 27 places this showed on 10 example boards were re-routed by hand or by the grid router, and every example again opens with 0 connections open and 0 rule messages. The Gerber and drill files of all 15 examples were checked against their designs (drills, copper, the netlist read back from the copper, clearances, solder mask, silkscreen, outline): no differences. Help, README and the rule-check hover hint (English and Russian) say it.

## [3.161.0] - 2026-10-31

### Changed
- **Every example's board laid out again, by hand, as a board designer would.** All 15 example boards were placed part by part instead of by the automatic placer: the signal flows from the input jack across to the output transformer leads, with the input kept away from the output and the supply; grid leaks and coupling capacitors sit at their socket pins, cathode resistors and bypass capacitors under their valve, anode loads beside it; the heaters are hand-routed as a pair (one wire on each layer, side by side) along an edge or a corridor between the valves instead of wandering across the board; B+ runs along the edge (2A3); 5 W cathode resistors are kept 10 mm or more from electrolytics and hot valves; the MOSFETs of the 10 W amplifier stand on the heatsink edge with the bias trimmer between their gates; the rectifier's anodes face their resistors (5Ц4С supply); jacks, pots and terminals are on the board edges; each board has M3 screw holes in the corners and within 40 mm of every valve socket, and a ground pour on the bottom. Board sizes were changed where the layout needed it, and the 12AX7 / MPSA92 board's high-voltage floor set to 0.6 mm (IPC-2221B still gives each net its own by voltage). The rest is routed by the grid router: every board opens with 0 connections open and 0 rule messages. Help and README describe it.

## [3.160.0] - 2026-10-31

### Added
- **Standing resistors (vertical mounting) on the board.** An axial resistor gets a *Mounting* property in the Board inspector, Horizontal | Vertical (one part or a whole selection), also on the right mouse button and on Shift+V with it selected or while dragging it (with nothing that can stand up selected, Shift+V is still the via tool). Standing, the body sits upright on pad 1 and the top lead bends over in a hairpin down to pad 2. No stored variants: lead spacing = max(D + d + 2R rounded up to 0.05 mm, 2.54 mm and the pads 0.4 mm apart), height = L + R + 2d, from the body length and diameter (part number, standard size or set by hand), the lead diameter and the least bend radius (IPC-A-610 by lead diameter, or set by hand: *Body (mm)* offers lead Ø and bend R while standing). A ¼ W resistor stands on 4.3 mm and is 8.1 mm tall. Silkscreen: the body's circle round pad 1 with a pin 1 notch mark and the hairpin lead; the courtyard grows with the height for a 5° lean when soldered. The track ends on its pads follow when it is stood up or laid down, so nets and routing stay joined. The 3D view and STEP show it standing with the top lead folded over; Gerber, drill, KiCad and Freerouting exports use the worked-out pads (footprint named by its sizes, e.g. `AXIAL-V-D2.5-L6.3-P4.3`).
- **Enclosure height check.** *Design rules → Enclosure height above the board* (0: no limit, the default) and a *Part height under the lid* check: a top-side axial resistor taller than it (standing L + R + 2d, lying Ø + 0.4 mm) is a Z-axis clearance error. Help, README, hover hints and Russian included.

## [3.159.0] - 2026-10-31

### Changed
- **File ▾ → Recent files instead of the examples list.** The File menu no longer lists every example (they are all on the start screen, *File ▾ → Gallery…*, with their pictures); in their place it lists the last 8 circuits opened or saved in this browser, and the examples opened, newest first with the time or date. A click opens one again: Chrome and Edge read the file itself again (asking once for permission) so Save keeps writing to it; if the file was moved or deleted, permission is refused, or the browser cannot open files by itself (Safari, Firefox), the copy kept in the browser at the last open or save opens instead and the status line says so. A file with no copy leaves the list. *Clear recent files* empties it. Hover hints and Russian included.

## [3.158.0] - 2026-10-31

### Added
- **Icons on the buttons and in the menus.** The CAD's Select, Wire, Probe, Fit and Inspector buttons and every item of File ▾, View ▾, Edit ▾, AI ▾ and Windows ▾ have a line icon before their name; so have Board Design's View ▾, Route ▾, Board ▾ and Export ▾ items and its 3D view buttons, the curve tracer's model, CSV and PNG buttons and the oscilloscope's Autoset. They come from one set of 70-odd icons in the app's own style (`icons.js`, 16 px lines in the text colour, no icon font or outside host), and the names stay. A narrower window shows the toolbar buttons by their icon alone (the tooltip names each), so the CAD toolbar now keeps one row from 940 px up in English and Russian, with a sheet list shown too.

## [3.157.0] - 2026-10-30

### Changed
- **STEP export: round parts and holes are really round.** Capacitor cans, resistor and diode bodies, pot shafts and knobs, valve envelopes, leads, every drilled hole and the board's rounded corners now go into the STEP file as circles and cylindrical surfaces instead of 12–32 flat facets, so FreeCAD, KiCad or any MCAD shows them smooth and can snap to a hole's centre or measure a can's diameter. Checked with OpenCascade: all solids valid, volumes right. The 3D view shades the round sides smooth as well. The Export STEP buttons say so in their hover hint (RU and EN).

## [3.156.0] - 2026-10-30

### Added
- **Russian interface, all windows and the hints.** The Board window, the oscilloscope, the spectrum analyzer, the Bode plotter and the curve tracer now follow the RU / EN choice too, and each has its own **RU / EN** button; switching in any window switches every open one. Board covers the toolbar, the Route ▾, Board ▾ and Export ▾ menus, the panels, the design-rule check, Board setup, Design rules, Freerouting and Print dialogs, the footprint descriptions and the status line; the instruments their controls, readouts and tables.
- **Hover hints in Russian.** Every hint (the palette parts, the inspector fields, the readouts and settings of every window, 433 in all) has its Russian text, and an inspector label shown in Russian still finds its hint. Formulas stay as they are.
- Russian toolbars keep one row: the Board tools show as icons below 1880 px in Russian, the Bode plotter's subtitle and the Schematic | Board names give way sooner.

## [3.155.0] - 2026-10-30

### Added
- **Russian interface.** The **RU** button at the right of the CAD toolbar (and *View ▾ → Interface → Русский*) puts the CAD in Russian: the toolbar, the menus, the parts palette, the inspector, the panels under the schematic (BOM, Checks, Tolerance, Power, Noise, Sweep, Listen, Tune), the dialogs, the start screen with every example's description, reusable blocks, and the tooltips. **EN** switches back. Every open CAD window follows, and the browser remembers the choice. Part numbers, values and units are not translated, and neither is the drawing. A text not translated yet stays in English. The Board window, the instruments and the manual come next.

## [3.154.1] - 2026-10-30

### Fixed
- **Noise tab: the mains hum says where it comes from.** The Hum table's ripple lines now sit under "From G1 (230 V 50 Hz mains), through the supply", and the *Noise from* list ends with a "G1 (…mains): hum, see below" line with its A-weighted total. The mains was already counted (as ripple) but was not named, so it looked missing from the list of sources.

## [3.154.0] - 2026-10-30

### Added
- **Reusable blocks.** Select a stage or a whole channel and choose *Edit ▾ → Make block from selection…*; then *Edit ▾ → Blocks… → Place* and a click puts another copy on the sheet (the second channel of a stereo amplifier). Each copy is ordinary parts and wires, so the simulation, the board, the BOM and every export see the flat circuit.
  - **Edit once:** a value changed on a part of any copy changes on the same part of every copy, in one undo step. After adding, moving or rewiring parts in one copy, *Select this copy* (right mouse button) and *Update block from selection* make it the block and redraw every other copy where it stands, keeping its designators, its parts' identities (the board keeps their places) and its own sheet-connector names.
  - Each copy gets its own designators (a dual triode's sections stay one tube); sheet connectors keep each copy's own name, so the channels stay apart (the status bar reminds you to rename a new copy's connectors); power rails are shared.
  - A dashed outline with the block's name marks every copy on screen; the inspector of a part in a copy names the block and the copy and offers *Select this copy*, *Detach* and *Blocks…*; *Make block…* and *Update block from selection* in the inspector of a selection.
  - *Blocks…* lists the circuit's blocks (Place, Rename, Save to library, Delete) and **My library**, kept in the browser, to place a block in any other circuit. Blocks are saved in the circuit file (`blocks`) and travel in share links, revisions and undo.

## [3.152.0] - 2026-10-30

### Added
- **Start screen.** When the CAD opens on an empty sheet (a first visit, or after the sheet was cleared) it shows **New circuit…**, **Open file…** and every example with a picture of its first sheet, in four groups: tube amplifiers, tubes with transistors, transistor amplifiers and the 555 timer. A click opens the example. *File ▾ → Gallery…* brings it up at any time; clear its tick box and it shows only from there. It fits a phone screen too. The pictures are in `examples/thumbs`; `node scripts/example-thumbs.mjs` draws them again after an example changes.

### Changed
- Opening an example asks first only when there is a circuit on the sheet (an empty drawing frame no longer counts as one).
- The legend in the corner of the schematic fades while the pointer is over it, so the drawing under it shows.
- Parameter sweep: with nothing picked yet it steps a resistor (before a capacitor, then the rest) instead of the part whose name sorts first (often the speaker's impedance), and plots the speaker's output (else a scope channel) instead of the first tube's current.
- Auto-tune: with no goal yet, one button adds the usual pair: the speaker's power a quarter above what it gives now, at no more than 1 % THD.

## [3.151.1] - 2026-10-30

### Fixed
- **Every example now comes with a finished board.** Examples 13, 14 and 15 opened with their parts below an empty board, example 06 with 4 connections open and 7 rule violations, example 03 with one open, examples 04 and 05 with a track too close to another. The board's own router has laid out and routed them: every example's board is placed and fully routed with no rule violations (the mounting-hole warnings stay). Example 03's high-voltage clearance is 1.25 mm, as IPC-2221B asks at its voltages: at 2 mm the MPSA92's middle pin could not be reached between its neighbours. A browser test now opens every example's board and checks it.
- Board: when Design from scratch or Finish routing kept the board as it was, the board was not drawn again: it showed the last layout tried, without its tracks, and "67 connections to route" beside "everything routed" until the mouse moved.
- CAD toolbar: on a circuit with several sheets it took two rows below about 1700 px, as the sheet selector kept its full width. The selector now takes the room left over (like the file name) and gives way below 1240 px, where the scroll bar under the drawing and Page Up / Page Down still step through the sheets. One row from 960 px up.
- Escape closes every CAD dialog (Revisions, Share link, Save, Export, Print, SPICE netlist, AI settings and the rest) wherever the focus is; before, most closed only with the focus inside them, and the Revisions dialog not even then, so it stayed over the toolbar.
- The curve tracer has the **Schematic | Board** switch at the left of its toolbar, as the oscilloscope, spectrum analyzer and Bode plotter do, in place of the Circuit CAD ↗ button.
- Board: the help, the Route ▾ menu and the README said Auto-route sends the board to Freerouting and stays grey until Freerouting answers; since 3.140.0 it uses the board's own grid router, Freerouting only when ticked.
- On a phone the CAD no longer scrolls sideways (the closed inspector drawer waiting off the right edge made the page 710 px wide on a 390 px screen).

## [3.151.0] - 2026-10-30

### Added
- **KiCad export.** *File ▾ → Export KiCad project* in the Circuit CAD writes a ZIP with a KiCad 7 project (KiCad 8 and 9 open it too); *Export ▾ → KiCad board (ZIP)* in the Board window writes the board part of it.
  - **Schematic** (`.kicad_sch`): every symbol is the one on the sheet, drawn by the CAD's own code, with its reference and value where the sheet has them; a dual valve's sections are units of one symbol; each drawing frame is a sheet under a root sheet (one frame or none: a single sheet), with its title block. Ground, rails and sheet connectors are power symbols. Valve heaters and internal shields, which the board wires but the schematic does not draw, are an extra unit of their valve; the heater supplies (XH) and the star point (XG) are boxes of their own; both join their nets by global labels.
  - **Board** (`.kicad_pcb`, when its parts are placed): footprints with pads, silkscreen and courtyard (parts on the bottom flipped as KiCad flips them), tracks, vias, mounting holes, texts, the rounded outline, copper pours (KiCad fills them) and keep-out areas. Each footprint names its symbol and each pin carries its pad's number, so *Update PCB from Schematic* pairs the two; net names are the Board window's, and the power and high-voltage nets get a label on the schematic so the names (and their classes) survive an update.
  - **Rules**: the net classes (Signal, Power, HV, with their widths and clearances) in the `.kicad_pro`; in the `.kicad_dru`, the clearance by voltage (IPC-2221B) for each pair of nets that needs more than its classes give, and each part's own pin spacing (a noval socket, a TO-92) and thin rings inside its courtyard, as the Board window's rule check allows them.
  - **Libraries**: the symbols (`TubeAmpCAD.kicad_sym`) and footprints (`TubeAmpCAD.pretty`) the project uses, with the project's library tables.
  - Checked with KiCad 7.0.11 on all fifteen examples: every file loads; KiCad's netlist of the schematic joins exactly the pads the board joins; after KiCad fills the pours the unrouted connections are the Board window's; KiCad's DRC finds the clearance problems the Board window finds, give or take a few near misses.

## [3.150.1] - 2026-10-30

### Fixed
- The Bode plotter no longer waits forever on "No response yet" when the CAD answered its opening before the window's own script had loaded (it asked for the response only when the next simulation came in). This hung CI once on 3.149.0.
- Browser tests: the flashing-LED check waits for a result of the 555's own circuit (a run of the example before it could still land after the switch, read as OUT stuck at 29.39 V), and brings the CAD to the front before Animate (a background tab gets no animation frames, so the LED never blinked). The Bode check reports why when no response arrives instead of stopping the whole run.

## [3.150.0] - 2026-10-30

### Added
- **Loop gain and phase margin** in the Bode plotter: *Measure → Loop gain* answers "will my feedback amplifier oscillate?". The loop is broken at one end of a part (*Break at*; the feedback resistor from the speaker or output transformer is found and listed first, then anode-to-grid and op-amp feedback, then every other resistor and capacitor) and measured by Middlebrook's double injection, exact whatever the impedances either side of the break. The plot shows |T| and its phase with 0 dB and ±180° marked; the panel gives the loop gain and the feedback (|1 + T|) at 1 kHz, the unity-gain frequency, phase margin and gain margin at the high and the low end, and a verdict (stable, ringing, likely to oscillate, oscillates, positive feedback). Example 06: 4.1 dB of loop gain, 8.3 dB of feedback, 46° of margin at 122 kHz and 116° at 37 Hz.
- **Noise and hum**, a *Noise* tab under the schematic (*View ▾ → Noise and hum*). With the generators quiet: every resistor's thermal noise, each tube's (an equivalent noise resistance of 2.5/gm, a pentode's partition noise, a 1/f corner you set), transistor shot noise and FET channel noise, carried to the output by the adjoint of the linearized circuit; the output noise flat and A-weighted over 20 Hz – 20 kHz, the input noise and its density at 1 kHz, a density chart, and each part's share. The supply's ripple at the output, at every harmonic of the mains, from the steady state with the generators quiet; and an estimate of AC heater hum (one side grounded, centre-tapped or DC; 5 pF and 100 MΩ heater to cathode, a directly heated filament in series with its cathode). The signal-to-noise ratio in dB(A), noise and hum together, re 1 W into the speaker. Example 07: 2.1 µV (A) of noise and 47 µV of 100 Hz ripple at the speaker, 109.7 dB(A) re 1 W.
- Engine: `loopGain` and `noiseSweep`; `acSweep` now drives current sources and returns branch currents on request.

### Fixed
- The BOM's line count no longer grows a long note while a simulation runs (now "simulating…", the detail in its tooltip), so the dock's head stops wrapping to another line and back. A line selected on the sheet stays where it was scrolled to when lines above it change height.

## [3.149.0] - 2026-10-30

### Added
- Every example is checked against ngspice on each build: `npm run test:ngspice` opens each example, runs "Simulate until settled", runs the circuit's SPICE export through ngspice and compares the DC operating point (within 0.3 %) and the signal at every node (within 3 %). A circuit on a mains supply is compared averaged over the same window after 8 s of ngspice transient. CI runs it as its own job. The five 555 examples are skipped, since the export leaves the NE555 to the maker's macro model.

### Fixed
- DC operating point: the solve left a 1 nS conductance from every node to ground, which a node fed through a megohm feels: in the new EL84 and 6V6 push-pull examples 50 nA through the cathodyne's 1 MΩ grid resistor put its cathode 0.8 V (1.6 %) low. A last pass at 1 pS, the transient's and ngspice's value, now takes it away; the examples agree with ngspice within 0.01 %.
- SPICE export: transistors ran 2 °C warmer in ngspice than in the CAD, about 7 mV less VBE, so a 2N3904 stage's collector sat 40 mV lower in ngspice. The CAD's thermal voltage at 25 °C (25.85 mV) is SPICE's at its nominal 27 °C, but the models went out with TNOM=25 and ngspice runs at 27 °C. Models now go out with TNOM=27 and a part's temperature on that scale (45 °C is `temp=47.13`); the curve tracer's model export too. The DC operating points of examples 01–05 now match ngspice within 0.1 %.

## [3.148.0] - 2026-10-30

### Changed
- **Auto-tune's progress chart says what it shows.** The Tune tab's chart now has axes with values: the try number across, and how far the circuit is off its goals up the side, in % on a log scale (the rms of each goal's miss; 0 when every goal is met). Each try is a dot (× when it did not settle), the best so far is a line, the best try is marked ("best · try 37"), a dotted line follows the try running now, and a green band at the foot is where every goal is met. Hover a dot for that try's miss and goals met. A line above it reads "Try 17 / 120 · 1 of 2 goals met · best at try 9 · off by 4.2 %", a legend explains the marks, and the goals table has an **Off by** column per goal.

## [3.147.4] - 2026-10-30

### Fixed
- **Release used CI's result only by luck.** It looked at CI three times per round (passed? failed? still running?); when the run finished between the first and the last look, it saw none passed and none running and tested everything again by itself (the 3.147.3 release took 6½ minutes so). It now reads all three from one look.

## [3.147.3] - 2026-10-30

### Changed
- **CI on main starts at once.** Each commit on main gets its own CI run straight away instead of queueing behind the run before it (the first release of the faster CI waited 4 minutes so), and the browser test groups are rebalanced: part 08 alone, every other part in the other group. The browser test of Board in the oscilloscope (Safari) waits up to 15 s for the board, not 3 s: on a busy CI runner it once came later and failed the run.

## [3.147.2] - 2026-10-30

### Changed
- **Faster checks and releases.** CI runs the browser tests in four jobs side by side (source and packaged build, each in two groups of parts; `E2E_PARTS=01,08 node tests/e2e.mjs` runs only some parts), lint and the engine tests in a fifth: about 3½ minutes instead of 10½. The release no longer runs the tests a second time: it waits for CI on the same commit and uses its result (it still tests by itself when that commit has no finished CI run), and CI on main no longer cancels a commit's run when the next one is merged. The browser test of Design from scratch locks all but six resistors, so it routes a few connections per layout instead of the whole board (about 2 minutes less per run).

## [3.147.1] - 2026-10-30

### Fixed
- **Undo button.** The toolbar's Undo and Redo buttons did nothing, and Edit ▾ → Undo / Redo went two steps at a time: the menu items had the same names as the buttons, so both clicks were wired to the menu item. Each now steps once.
- **Ctrl+Z after picking from a list.** With the focus still on a drop-down list, tick box or slider (the Listen source, a Tune goal), Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z did nothing; they now undo and redo the circuit. In a text or number field they still undo the typing.
- **Auto-tune after Undo.** Undoing applied values left the button at "✓ Applied", so the values could not be set again; Apply also showed "the circuit changed since this run" right after it. The tab now follows undo and redo: back at the run's start, Apply is offered again; back at the applied values, they show as applied.
- **AI: the Undo under an applied fix** takes back only that fix. After other edits it says so instead of undoing the last of those.

## [3.147.0] - 2026-10-30

### Added
- **Listen: 70s rock radio (live).** A new choice in Play tunes in to RADIO BOB! 70s Rock, catches the next few seconds of the live broadcast (as long as Length) and plays them through the circuit in stereo, like a file. **↻ Tune in again** catches a fresh piece and renders it; ▶ Render while tuning in stops it. The 192 kbps stream is tried when the 128 kbps one fails, and a station that cannot be reached is said so in the tab.

### Fixed
- **Listen: From** shows only for a file again (it showed for the riff and the tone too, where it does nothing).

## [3.146.0] - 2026-10-30

### Fixed
- **Board: Design from scratch on a fresh board.** Panel parts (pots, jacks, switches, the heater connector) stayed in the row below the board, so the layouts could never reach their pins: a 24-part 6F5P amplifier took 4½ minutes and left 9 connections open. They now go on the board first, where they sit in the schematic (as Place all puts them), and the same board is designed and fully routed in 13 s. Parts still below the board are named as not on the board yet, not as shut in by the board edge.
- **Board: grid stopper check.** The 10 mm now counts from the socket's edge, not from the pin: a grid pin sits about 9 mm inside an octal socket's body, so no stopper outside it could pass. A grid fed directly by the other section's anode (a Williamson's cathodyne) is no longer taken for a stopper's net with its anode resistor as the stopper.

### Changed
- **Board: Design from scratch pulls grid stoppers to their sockets**, and a layout with a stopper far from its socket scores worse.

## [3.145.0] - 2026-10-30

### Added
- **Board: the status line follows the grid router.** While it routes, the status line shows its pass, the crossings (nets too close to each other) it still has to sort out and the connections not joined yet, with a small graph of the crossings falling pass by pass and a thin line under the bar for how far the passes have gone. On Auto-route the bar fills as the crossings go.
- **Stop** in the status line ends any routing run at once (the grid router's background step too); what is routed so far stays.

### Changed
- Without Freerouting, Auto-route, Finish routing and Design from scratch let the grid router go first and the maze search after it, on what it left (before, the maze search laid most tracks one by one, then the grid router took many of them up again). Example 06 from a bare board: routed fully in 8 s instead of 21 s.

## [3.144.1] - 2026-10-30

### Fixed
- **Board: zigzag tracks.** Tidying tracks (pulling the grid finishers' staircases into straight and 45° runs) never ran since 3.131.0: the step was handed an empty list of tracks. It runs again after every Auto-route, Finish routing and Design from scratch, and when one track's new shape would break a rule, only that track keeps its old shape (before, one such track kept them all as they were).
- **Board: tracks laid twice.** When the grid router took up part of an old track that was in the way, the pieces of it left at the pads stayed beside the new route, so a connection was laid twice, side by side (it looked like a short; no two nets touched). The router now takes up a leftover piece whose pads stay joined without it, and cuts a loose end back to where it meets copper instead of dropping the whole segment, which could leave a connection open. Tidying also takes off any doubled copper left on a board, and Auto-route on a fully routed board now tidies it.

## [3.144.0] - 2026-10-30

### Added
- Revisions: **Compare on the sheet** marks on the drawing what changed since a revision (parts added green, changed amber, moved blue; parts and wires taken out drawn faintly in red where they were), with a bar that counts them and steps from one change to the next; it follows your edits; Esc or Done leaves it.
- Revisions: a **preview** of the revision picked, with a picture of its first sheet (saved with each revision), its message, changes and the revision it was made from (**from rN**, when saved after opening an older one).
- Revisions: **milestones** (☆ Milestone…: Sent to fab, Built, Measured…) and a ★ Milestones filter.
- The toolbar's **r5** chip: the revision the sheet came from, with • once it has changed since; click it for the dialog. **Ctrl+Alt+S** opens the dialog ready for the message.
- Project manager: revision pictures (point at one to enlarge), milestones, sorting by last change, name or size, and the page's own dialogs instead of the browser's for editing and deleting.
- Server: each revision may keep a picture (`<n>.thumb`, PNG/JPEG/WebP up to 200 kB), the revision it came from and a milestone name.

## [3.143.0] - 2026-10-30

### Added
- **Revisions** (File ▾ → Revisions…, on aerocat.tech for the site's owner only, behind its Cloudflare Access login): each circuit/board project keeps numbered revisions on the site. **Save revision** keeps the whole design (imported tubes and board included) with a message and a summary of what changed since the last one (parts added, removed, changed with old → new values, moved, wires, board); **Open** puts an earlier revision on the sheet; **Compare** says what differs from the sheet; **Download all** saves a project's revisions in one JSON file. `#rev=<project>.<n>` opens a revision in the CAD.
- **Project manager** (`projects.html`, same login): the space taken by revisions and short links against the 100 MB, and the server's free disk; every project with its revisions (open in the CAD, download, edit the message, delete; rename, download, delete a project) and every short link (open, delete).
- Server (`server/share`): the link store also keeps the projects (`/api/rev/`, in `./revisions`), checks the Cloudflare Access token itself (RS256 against the team's keys, issuer, expiry; optionally the application's AUD tag and e-mails), and refuses changes from other sites' pages. Revisions and links share one budget (`MAX_TOTAL`, 100 MB): a revision makes room by deleting the oldest links, and revisions are never deleted to make room (`MAX_REVISIONS`, `MAX_SHARES` cap each). `update.sh` updates the NUC install in one command.

## [3.142.0] - 2026-10-30

### Added
- **Design from a description** (AI ▾, with your AI key): describe an amplifier or a stage and the model designs it from the library's parts as a netlist. The CAD checks it against the library (a design it cannot use goes back once), draws it on a new sheet in signal order (each pin's stub ends in a ground, a supply rail or a sheet connector named after its net), simulates it, and sends the Checks back with the operating points for up to two revisions. Ctrl+Z brings back the circuit you had.
- **Tube from a datasheet** (AI ▾, with your AI key): a tube's datasheet PDF goes to the model, which reads the type, socket, heater, ratings, pinout and points along the plate curves. A Koren model is fitted to the points (from the most similar library tube), and the AI tab shows what was read, the fit's R² and RMS error, and the model's curves over the datasheet's points. **Add to the library** makes it a custom tube, kept in this browser and in the circuit files that use it.

### Changed
- The curve tracer's Koren fitter is now `koren-fit.js`, shared with the datasheet import.

## [3.141.0] - 2026-10-30

### Added
- **Auto-tune**: a **Tune** tab under the schematic (also AI ▾ → Auto-tune) that changes part values until the simulated circuit meets your goals, with no API key needed.
  - Goals are any measurement (operating points, stage gains, a speaker's power and THD, a scope channel's THD) with ≥, ≤ or = a target, plus "keep every tube and transistor within its ratings".
  - Values to change are any editable values with a range; **Suggest** adds the resistors at the tubes' and transistors' pins. A pattern-search optimizer proposes tries, the simulator runs them on all workers, and the best values are rounded to E24/E12 and simulated once more. A chart shows the progress; **Stop** keeps the best so far; **Apply these values** is one undo step.
  - **AI start** (with an API key): the model picks the values to change, their ranges and starting values for your goals.

### Changed
- The Bill of materials tab under the schematic is labelled **BOM**, so the panel's tabs and tools keep to two rows with the new Tune tab (the list under them stayed too short to show a line at narrow widths).

### Fixed
- AI assistant: answers are now streamed from all three providers and appear in the AI tab while they are written. A long answer (Explain my circuit takes a minute or more on the strongest models) no longer fails with "Could not reach Claude (Failed to fetch)" behind a proxy or firewall that drops a connection after 30 quiet seconds.

## [3.140.0] - 2026-10-30

### Added
- **Board: its own grid router.** Boards that Freerouting could not finish now route to the end. The new router (negotiated congestion, rip-up and reroute, as most FPGA routers work: McMurchie and Ebeling's PathFinder) lays every net on a 0.25 mm grid on both layers in straight and 45° runs, with vias where needed, keeping each net's clearance by voltage from pads, locked copper, holes, keep-outs and the edge. Other nets' tracks are a price, not a wall: nets that come too close are taken up and routed again while that price rises, until none conflict. Freerouting's copper stays except the pieces a new route must pass; those come up and their nets are routed again. Tracks enter pads by a straight run to the middle, which may pass the footprint's own pins as close as they are to each other; grid nets keep off anode and heater tracks on both sides of the board (the coupling check).
  - **Auto-route, Finish routing and Design from scratch use it by default**, with no Freerouting server: the button no longer waits for one. Freerouting runs first only when **Use Freerouting** is ticked in Route ▾ → Freerouting… (the choice is kept in each browser); the grid router then routes whatever it leaves open, round the copper there and, if connections are still open, the whole board afresh, before the older grid finishers. A result stays only if it closes connections and adds no rule message. The tooltip and status line say which router ran.
  - Example 06 (Gubin 6N23P/6P14P), which kept 4 to 6 connections open, now routes fully as it is and from a bare board. On 109 test boards laid out 9 ways each (the layouts from the placement study), the grid router alone, from bare boards, left 131 connections open where Freerouting with the earlier finishers left 736, and routed 98 boards completely within the rules in their best layout (91 before); about 1 s per board on average, 24 s at most.

## [3.139.0] - 2026-10-30

### Changed
- Board: the toolbar stays one row down to 1000 px (it took two rows at 1100 px and below). Below 1180 px Text, Hole, Keep-out and Measure fold into one **More tools ▾** button, which shows the tool last picked from it and is lit while that tool is on; and Fit is hidden (the zoom percentage at the bottom right and F fit the board too). The keys T, H, K and D work as before.
- The oscilloscope, spectrum analyzer and Bode plotter have the same **Schematic | Board** switch as the CAD and the Board, at the left of the toolbar, in place of the single Schematic button; neither is lit, since the instrument is neither. Board brings up the Board window, or, when the CAD keeps the board in its own window (Windows ▾ → Board in this window, the default in Safari), shows it there. Alt+B from an instrument does the same. Below 1240 px the switch shows its icons only, so the Bode plotter's toolbar stays one row down to 1000 px.
- CAD: with the new AI ▾ menu the toolbar took two rows between 1000 and 1120 px. Below 1140 px the separators between its groups give way (the gaps still part them), so it is one row again from about 960 px up.

## [3.138.0] - 2026-10-30

### Added
- **AI assistant**: a new **AI ▾** menu and an **AI** tab under the schematic, with your own API key for **Claude** (Anthropic), **ChatGPT** (OpenAI) or **Gemini** (Google).
  - **AI settings…**: pick the provider, paste its key (a link goes to the provider's key page) and choose a model; **Test** checks them, **Load list** asks the provider which models your key can use. The defaults are Claude Opus 5.5, GPT-6.1 Sol and Gemini 3.1 Pro. Keys stay in this browser and go only to their provider, straight from the page; **Forget keys** removes them.
  - **Ask**: type a question about the circuit or the app. The model gets the circuit (every part with its values and pin nets, the simulated DC and AC voltages, the operating points against their ratings, stage gains and THD, the Checks) and the manual for how-to questions. Answers are formatted, and part designators in them are links that select the part. Follow-up questions keep the conversation; **Clear** starts a new one, **Stop** abandons a question.
  - **Explain my circuit**: what the circuit is, then stage by stage what each part does and why it has its value, how each stage is biased, and what looks unusual.
  - **Fix the checks**: the Checks list turned into value changes, each checked against the part before it is offered (the part exists, the value is one it can take). **Apply** or **Apply all** makes them as one undo step, re-simulates and reports how the Checks changed ("Checks: 6 → 0 problems"), with an **Undo** button.

## [3.137.0] - 2026-10-30

### Added
- **Short share links.** On aerocat.tech, File ▾ → Share link… now gives a link like `aerocat.tech/s/Ab3xK9_qZw`: the packed design is kept by a small link store on the site and found again by its id. The id is the start of the design's SHA-256, so sharing the same design twice gives the same link, and a stored design never changes. Other copies of the app (a local folder) still give the long link with the design inside, and open short links from the site. If the store can't be reached, the dialog gives the long link and says why.
- `server/share/`: the link store (Node, no packages), its Dockerfile and compose file, and the nginx lines for `/s/<id>` and `/api/share` with a rate limit. It keeps only text that unpacks to a Tube Amp CAD design, at most 96k characters each and 512 MB in all.

### Changed
- Share link: the design is packed shorter (parts and wires as rows instead of named fields), so the long link of example 07 is about 3 800 characters without its board and 8 500 with it, instead of 4 200 and 8 900. Links made by 3.135.0 still open.

## [3.136.0] - 2026-10-30

### Added
- **Output transformers modelled as real ones.** Bass power and treble roll-off now look the way they do on a real amplifier, not only a DC warning in Checks.
  - **Leakage inductance** on every winding (the treble roll-off, in series with the source and the load) and a **winding capacitance** across the primary (the leakage resonance above the audio band). In a push-pull transformer each half carries half the leakage, so class B sees half of it.
  - **A core that saturates.** The flux linkage against the magnetising current is straight up to a knee, bends over and leaves only 1 % of the inductance past it. *Rated power* and *Full power down to* (plus *Max DC current* for single-ended) place the knee: at the rated power and that frequency, the rated DC included, the core stands at 75 % of saturation. Below it the power the transformer passes falls with the square of the frequency; past it the bass distorts and the primary current peaks. An ungapped push-pull core with its halves' DC out of balance saturates sooner.
  - The inspector says where the bass and treble fall (−3 dB from a source of the primary impedance), where the leakage resonates, and after a run the **core flux** at its peak as a share of saturation; **Checks** warn when it passes 95 %, and when a single-ended part's DC passes its rating. The BOM's Sim. max shows the DC as a share of the rating.
  - The **Bode plotter** linearises the core at its operating point: DC in a single-ended primary lowers the inductance the bass sees (for a mains-fed circuit, at its averaged magnetising current).
- **Transformer catalogue.** The single-ended and push-pull output transformers have a **Model** list that fills in real parts: Hammond 1608, 1609, 1615, 1620, 1645, 1650F, 1650H, 1650K, 1650N, 1650P, 1650R, 1650T, 1650W and the 1750H guitar replacement (push-pull); Hammond 1627SEA, 1628SEA, 1629SEA and 1640SEA (single-ended); Edcor XSE15-5K, GXSE15-5K, CXSE25-3K, CXSE25-5K, XPP15-8K, GXPP15-8K, CXPP25-6.6K, CXPP30-6.6K and CXPP50-5K. Hammond values come from each part's drawing (inductance and leakage measured at 60 Hz, 10 V; the 16xxSEA inductance and DC rating from Hammond's catalogue). The newer drawings' 1 kHz, 1 V leakage figures (1650E 337 mH, 1620A 550 mH) would put the treble 1 dB down at 2–4 kHz on parts sold for 30 kHz, so those models are left out. Edcor publishes only the power, impedance, DC rating, ±1 dB band and insertion loss, so their inductance, leakage and resistances are worked out from those (the inspector says so); no maker gives the winding capacitance (typical 200 pF single-ended, 300 pF push-pull). Change the secondary impedance to use another tap and the part keeps its model's name; change anything else and it shows your own values. The models are in the part search too (type "1650" or "Edcor").
- The Hammond 125SE part gets the same core (saturating past its rated power below 100 Hz, from its rated DC) and a leakage of 54 mH (1 dB down at 15 kHz, its rated band; not on its drawing).
- **Three classic amplifiers** in File → Examples, each on a real output transformer: a single-ended **2A3** with a 6SN7 driver on a Hammond 1627SEA (RCA's 250 V, −45 V, 60 mA, 2.5 kΩ; 3.6 W at 1.8 % THD at 1 kHz); a Mullard-style push-pull **EL84 ultralinear** amplifier on a Hammond 1608 (12AX7 stage and split-load phase splitter, 14 dB of feedback; 11 W at 0.9 %, 9.4 W at 30 Hz, and at 15 Hz the core saturates: 15 % THD); a tweed-style push-pull **6V6** guitar amplifier, cathode biased, no feedback, on a Hammond 1750H (7.7 W at 2 %, its 21 H primary putting 40 Hz 4 dB down). They come as schematics, without a board.

### Changed
- Output transformers in files saved before this version get the new fields' defaults: 15 mH (single-ended) or 20 mH (push-pull) of leakage, 200 or 300 pF, and a core rated 10 W down to 40 Hz with 100 mA DC (single-ended) or 30 W down to 30 Hz (push-pull). Until now each winding had 0.1 % of its inductance uncoupled (about 40–60 mH of leakage) and the core never saturated. Set *Rated power* to 0 for the old linear core.
- SPICE export writes a transformer's leakage as coupling below 1 between its windings; the saturation is not exported (a comment says so).

### Fixed
- The BOM's Sim. max for a push-pull output transformer showed twice the DC per half: it divided the drop across a half by half of *DCR per half*.

## [3.135.0] - 2026-10-30

### Added
- **File ▾ → Share link…**: the whole design packed into a link. The circuit, the imported SPICE tubes it uses and (ticked by default) its board layout are compressed into the address after `#c=`; Copy link and send it, and whoever opens it on aerocat.tech gets the same circuit with one click. The part after `#` never reaches the server, so nothing is uploaded and the design lives only in the link. Example 07 with its board makes a link of about 9 000 characters, 4 000 without. Opening a link over a circuit on the sheet asks first (Ctrl+Z brings the old one back), and the design is then taken off the address so a reload keeps your edits.

## [3.134.1] - 2026-10-30

### Fixed
- The Board window could crash ("Aw, Snap", out of memory) during Auto-route, Finish routing or Design from scratch. The grid finisher that routes the last open connections exactly in a window round each (a SAT formula) had no limit on its formula's size: a wide window with many connections and high-voltage clearances built more than ten million clauses and took gigabytes. The formula now stops at a million clauses and that window is left to the other finishers. On 2 800 routed test layouts no formula over a million clauses was ever solved in its 3 s, so nothing that used to route is lost; the nine boards that crashed now route to the end.

## [3.134.0] - 2026-10-29

### Removed
- Board: **Route ▾ → Tidy tracks** is gone from the menu. Tidying is part of routing: Auto-route, Finish routing and Design from scratch pull the tracks straight after every pass by themselves.

## [3.133.1] - 2026-10-29

### Fixed
- Example 05 (10 W MOSFET amplifier) kept its 28 mA idle current only without a signal: under signal the transient settled with about 4 A through both output MOSFETs. The simulator was right (ngspice gives the same 4.2 A); the circuit was not. The article feeds the bootstrap capacitor C5 from +30 V through a 1N4148 (to isolate the bootstrapped node from the rail); the diode let C5 charge to the output's negative peaks and never discharge, so the bootstrap node climbed from 29.4 V to 33.2 V, the driver's current rose by a third and the gate-to-gate bias grew from 6.2 V to 8.3 V. A 680 Ω resistor (R9) now takes the diode's place: the idle point is the same, it stays at about 30 mA under signal, and the supply draws 0.46 A at 7.8 W instead of 31 A. A note on the sheet says why. The power sweep now finds about 10 W at 1 % THD from the ideal 30 V supply (the article's 6–7 W is from a loaded supply).

## [3.133.0] - 2026-10-29

### Added
- **Curve tracer for transistors.** The curve tracer draws every BJT, MOSFET and JFET of the library, silicon and germanium, from the simulator's own models (the part built as the CAD builds it: Gummel-Poon with the fitted IS, RB and RE, its temperature and a germanium part's leakage; the square-law FET channel), so a circuit's operating point lies on the tracer's curve. A *Tubes | Transistors* switch above the library; the transistors grouped as the palette groups them, with search and BJT / MOSFET / JFET / Germanium filters.
  - Three plots: **IC–VCE** output curves per base current from IB = 0 (ID–VDS per gate voltage for FETs) with Pd max, 70 % and the VCEO and IC max lines; **IC–VBE** (ID–VGS) transfer curve, a BJT's with a dashed one 25 °C warmer; **hFE–IC** static and small-signal gain on a log axis (gm–ID for FETs).
  - A transistor in the circuit shows its operating point, the curve at its bias and the simulated load line (also along the transfer curve), on axes scaled round them; the CAD now sends the tracer its transistors and selecting one in the schematic shows it.
  - Settings: number of curves, IB / VGS step, VCE axis, VCE for the transfer and gain plots, and a library BJT's temperature (automatic when blank).
  - Click points: IB or VGS, Pd, hFE, gm and ro (FET: gm, rds, µ), the load line through two points, gm between two points of the transfer curve.
  - The package drawn with its pin order from the board footprints; the SPICE `.model` under *Transistor model*.
- Curve tracer: **CSV** saves the curves shown (tubes too).

### Changed
- The simulation's transient now records each transistor's collector or drain current (for the tracer's load line).

## [3.132.0] - 2026-10-29

### Added
- Board: **stitching vias**. When a pad of a poured net (GND) is cut off from its pour, by other copper round it or by a high-voltage pin's wide clearance, Auto-route, Finish routing and Design from scratch now give it a short track on the other layer and a via down into the pour. The track finds its own way out (a small maze, so it can turn corners), the via spots nearest the pad are tried first, and a via stays only if it joins the pad with no new rule violation. A track leaving a pad may pass the footprint's other pads as closely as the pads themselves sit, as the rule check allows. On the stripped Gubin board (example 07) this joins the two transformer GND pins next to the 6P14P anodes that the pour could not reach.
- Board: a click on a pour's copper (where no part, track or via lies under the pointer) selects the pour, so a whole-board GND plane, whose outline sits under the board edge, can be picked and deleted with Del or the right-click menu. Before, only the outline picked it. Dragging from empty space still draws a selection box.

## [3.131.0] - 2026-10-29

### Added
- Board: **Design from scratch** (was Rearrange board) is now an automatic layout of the whole board. It makes nine layouts in the background. Each starts from the schematic's places and spreads the parts over the board, choosing every part's quarter turn as it goes: each part leans to the turn that gives its nets the shortest wiring and the fewest crossings with other nets (orientation-aware placement as in Cypress, ISPD 2025). Annealing (shifts, turns, swaps) then polishes the layout. Valves count as 1.6 times their size and parts with a high-voltage pin as 1.2 times, so their clearances get room. Each layout is scored without routing (shut-in pins, ratsnest crossings with high-voltage ones counting triple, ratsnest length). The best of each kind, three in all, are routed, the best routed one stays, and Finish routing's rounds then work on what is left. While connections stay open, up to three more layouts are routed. The outline, holes, keep-outs, locked parts and locked copper hold throughout.
- Board: **Route ▾ → Tidy tracks** pulls tracks tight. The grid finishers lay tracks along a grid, so a diagonal run came out as a staircase. Now each track is pulled into straight and 45° runs wherever every clearance still holds, and points where other copper of its net joins stay. Auto-route does this after every pass.
- Board: a **progress bar** in the status line while Auto-route, Finish routing, Design from scratch or Tidy tracks runs. It shows the step, what is going on (Freerouting, grid finishers, spreading…) and the time so far.

- Board: **To finish routing** hints in the checks panel (and the status line) when connections stay open: rules stricter than the board needs (track widths, clearance, a high-voltage floor above what IPC-2221B asks at the nets' voltages), pads the ground pour cannot reach, a crowded board, parts shut in against the board edge.
- Board: the grid finishers now also join a poured net's pads the pour cannot reach (behind other copper or the board edge) with a track.

### Changed
- Example 07 (Gubin): board rules 0.6 mm signal and 1 mm power tracks, 0.4 mm clearance and a 1.25 mm high-voltage floor (was 1, 1.25, 0.6 and 2 mm; clearance by voltage from IPC-2221B still applies above that). With the old rules Auto-route left 7 connections open on the stripped board; Design from scratch now leaves one ground pad.
- Board: Route & nudge is now called **Finish routing** (it keeps your layout and moves only a few parts), and Rearrange board is now **Design from scratch**.

### Fixed
- Board: the Route ▾ menu's descriptions no longer wrap under the item names.

## [3.130.0] - 2026-10-29

### Added
- **Look up a part number on DigiKey.** The BOM's Package cell has a *Look up* button (and *Look up all* above the table) that asks DigiKey's parts database for the part's package, case size, height, lead spacing and ratings. The board footprint, silkscreen and 3D body follow what it says, and a *DigiKey ↗* link opens the part's page. Values that disagree with the schematic (capacitance, voltage, power) are flagged in amber.
- It uses your own free DigiKey API key (Client ID and Secret from developer.digikey.com), asked for once in a short dialog (*DigiKey key…* changes it). The key stays in this browser only; the circuit file keeps what was found, never the key, so nothing is looked up again until the number changes.

### Changed
- The built-in table of some 3,000 Nichicon and Panasonic electrolytic numbers is gone (`mpn-data.js`, `scripts/mpn-tables.mjs`): an electrolytic's case size now comes from Look up, or from a size written in the number. The small offline rules stay (resistor series, chip codes, film spacing, package suffixes). Parts already saved in a circuit file keep their size.

## [3.129.0] - 2026-10-29

### Added
- **Manufacturer part numbers set the real part's size.** Type the maker's number in the BOM's *Part number* cell (or the inspector) and the new *Package* column says what it is, built in with nothing fetched: "Nichicon UKW · radial Ø8 × 11.5 mm, 3.5 mm spacing, 50 V 100 µF". It is amber where the number disagrees with the schematic (another capacitance or voltage, a lower power rating, a short number that fits several cases).
  - Electrolytics: about 3,000 Nichicon and Panasonic numbers with their case sizes, read from the makers' dimension tables (`scripts/mpn-tables.mjs` builds `mpn-data.js`), plus any size written in the number (Rubycon's …8X11.5).
  - Leaded resistors: Yageo MFR / CFR-25, Vishay MBA / MBB / MBE, Dale CMF, PR01–PR03 and DIN size codes, with body, lead diameter and the axial spacing that fits. Chips: the size from Murata, Samsung, TDK, Panasonic ERJ, KOA, Yageo, Vishay, Kemet and AVX codes. Film: TDK B3252x, Kemet R82, WIMA MKS2 / FKP2 spacing.
  - Semiconductors and ICs: the package from the order code (SOT-23, SOD-123, MiniMELF, SMA/SMB/SMC, DPAK, D²PAK, SOT-223, TO-92, TO-220, DIP or SOIC from TI / ST / onsemi suffixes).
- **Board Design follows the part number.** A part takes the footprint its number names when the number is typed or changed; the silkscreen outline, the holes (a thicker lead gets a bigger one) and the 3D model and STEP body follow the real size. The board inspector shows the number's result (*Use it* when the footprint was changed by hand) and a *Body (mm)* row to set the size by hand. Snap-in footprints for Ø20 and Ø40 mm cans.
- The part a number names (maker, package, footprint, body size) is saved with the part in the circuit file and read back from there; a new number looks it up again.
- The BOM exports (TXT, CSV, XLSX, PDF) have the Package column.

## [3.128.1] - 2026-10-29

### Changed
- **The manual caught up.** It now lists the examples (*File ▾ → Examples*) with what each one is; every circuit check (capacitor voltage ratings, diode VRRM, regulators and ICs, fuses, varistors, relays, neons and gas regulators, interstage transformers, mismatched rails); the rectifier's peak anode current and the anode temperature among the tube ratings; all six tabs under the sheet; and the Board toolbar's *Route ▾* menu, which still read as if Route & nudge were under *Board ▾*.

## [3.128.0] - 2026-10-29

### Added
- **Parameter sweep** (*View ▾ → Parameter sweep*, the *Sweep* tab under the schematic): one numeric value of one part (resistance, capacitance, a pot's wiper, a supply's voltage, a generator's frequency or amplitude…) stepped from one value to another, log or linear, with the circuit simulated at each step on all cores.
  - From/To default to half and twice the present value. The circuit itself is left unchanged.
  - The table lists every tube's Ia, Va and Pa, every transistor's current and dissipation, every speaker's power and THD, and every scope channel's AC and THD. Each row has a trend line, the first and last values, the range, and how many steps went over the rating.
  - Click a row to plot it against the swept value, with the present value and the rating marked. A scope channel's row also overlays one AC-coupled cycle of its wave at every step, coloured from amber to cyan.
  - The step buttons light their point and wave on hover. Clicking one sets the part to that value (one undo step).
  - `tests/sweep.test.mjs` and the Sweep checks in e2e part `10-analysis` cover it. Example 03's R2 from 100k to 220k: anode current falls step by step.

## [3.127.0] - 2026-10-29

### Added
- **Listen** (*View ▾ → Listen*, the *Listen* tab under the schematic): a recording played through the simulated circuit and heard through the computer's speakers.
  - Sources: a guitar riff made here (Karplus–Strong plucked strings), the generator's own tone, or your WAV or MP3 file (Open file… or drop it on the tab; FLAC, OGG and M4A where the browser decodes them). A stereo file drives the first two generators, and two speakers play in stereo.
  - Settings: From, Length (up to 30 s) and Level (0 dB puts the recording's peak at the generator's amplitude).
  - You can hear a speaker, two speakers in stereo, or a scope channel.
  - ▶ Play runs input and output together. A · Input / B · Circuit switches between them while playing. Match loudness, Loop, Volume, click-to-seek on the waveform strips, and Save WAV (16-bit) of the output.
  - Engine: `TubeSimEngine.audio()` is a fixed-step transient at 48 kHz from the settled state, with a source that plays samples (`VSRC` with `samples`/`rate`). The worker takes `kind: "audio"`.
  - The clip is cut into one piece per core, each with a 0.4 s lead-in from the circuit settled with its generators silent, and joined with 20 ms crossfades on whole mains periods. The joined result matches a single run to within 4e-7. Example 07 renders 3 s in under 5 s on 4 cores.
  - `tests/listen.test.mjs`, an MP3 fixture, and Listen checks in e2e part `10-analysis` (riff, tone against the steady state, MP3 and WAV decoding, A/B, Save WAV) cover it.

## [3.126.0] - 2026-10-29

### Added
- **Power sweep** (*View ▾ → Power sweep*, the *Power* tab under the schematic): the circuit simulated at a row of input levels, from −24 to +12 dB of the generator's level by default, on all cores. Every signal generator, guitar pickup and phono cartridge is scaled together; the mains is not.
  - Cards read the output at 1 %, 5 % and 10 % THD and the small-signal gain. A log–log chart plots THD and the 2nd and 3rd harmonics against the output, with the generator's present level marked. The table lists every level (input, output, THD, H2 and H3 in dBc), and *Use* sets the generator to that level (one undo step).
  - The output is a speaker's power or a scope channel's AC. Where THD jumps past a mark between two levels (a clipping output stage), the sweep adds three levels between them, up to twice.
  - Example 07 reads 1.71 W at 1 % THD, as the study script measured by hand. `tests/power.test.mjs` and e2e part `10-analysis` cover it.

## [3.125.0] - 2026-10-29

### Fixed
- Power and driver transistors: VBE now follows each datasheet's typical VBE curve at 25 °C. IS, base resistance (RB) and emitter resistance (RE) are fitted to the curve for 2SD669A/2SB649A, 2SC4793/2SA1837, MJE15032/MJE15033, TIP41C/TIP42C, 2SC5200/2SA1943, MJL3281A/MJL1302A, MJL21194/MJL21193, MJ15003/MJ15004, MJ15024/MJ15025, 2N3055/MJ2955 and BD139/BD140. The model follows the curve within 0.03 V for most parts and 0.07 V at worst.
  - Before, only six of these parts had RB/RE, set so that VBE read 0.7 × the datasheet's maximum at one test point. That rule was up to 0.2 V off the typical curve (MJL21194 read 1.54 V at 8 A; typical is 1.3 V). The other parts had none, so their VBE at several amperes read low.
  - `tests/transistor.test.mjs` checks every point of every curve.

## [3.124.0] - 2026-10-29

### Fixed
- Every non-valve, non-transistor part checked against its datasheet, and its model against ngspice (resistors, capacitors, inductors, pots, all transformers, sources, diodes, zeners, bridges, LEDs, regulators, TL431, op-amps, chip amps, 555, fuses, NTCs, varistors, gas regulators, neons, relays, vactrols, speaker, pickup, RIAA). These were wrong:
  - **Simulation**: a mains source into a Hammond 300 power transformer with silicon rectifiers stopped with "Transient did not converge at t=0.100 ms" (the mains start at their peak and charge the reservoir through the winding in more Newton steps than a step allowed). The last subdivided step now gets more iterations; the supply settles to ngspice's 463.0 V.
  - **SPICE export**: sine sources carry their phase (the mains start at the peak) and their DC start (without it ngspice's operating point put 40 A of DC through a mains transformer's primary); square and triangle waves go out as the simulator makes them; a transformer's coupling as pairwise K lines (ngspice takes two inductors per K); gas regulators and neons as their lit curve (the breakdown diode conducted forward); the op-amp subcircuit without `if()`; `.tran` with a nonzero time step (ngspice refused 0).
  - **Fuses**: the cold resistance of every rating from the Littelfuse 218 table (the interpolation was up to 58 % off, e.g. 160 mA 3.85 Ω for 2.44 Ω).
  - **Varistors**: capacitance from TDK's SIOV sheet (13–28 % low: S10K275 220 pF, not 195) and the discs' thickness.
  - **NTC inrush limiters**: SL32 10015 is Ø 31 mm on 7.8 mm leads, SL10 5R003 4 mm thick on 0.5 mm leads, SL22 10005 5 mm thick. Boards saved with the old sizes keep them.
  - **UF4007** and **UF5408**: forward voltage refitted to Vishay's curves (UF4007 1.27 V at 1 A, was 0.96 V); junction capacitance 17 and 36 pF. 1N5404/5408 30 pF, 1N5817 125 pF.
  - **LEDs**: the colour's forward voltage at 10 mA is now across the part's pins (the 5 Ω series resistance added 50 mV).
  - **LM386**: gain 200 with pins 1 and 8 bypassed (was 191), 20 open.
  - **Interstage transformer, centre-tapped**: the secondary's resistance is split between its halves (it was all on S1, unbalancing the grids).
  - **TDA2050 / LM3886 footprints**: the odd leads are the ones bent forward, away from the tab (ST's Pentawatt V and TI's NDA0011B drawings); the rows were swapped.
  - **Footprint holes** as KiCad's: DO-41 diodes 1.1 mm, 1 W and larger resistors and 5 W zeners 1.2 mm, DO-201AD 1.6 mm, film capacitors 1.0 mm at 7.5–10 mm and 1.2 mm from 15 mm, radial electrolytics Ø10 1.0 mm and Ø12.5–18 1.2 mm, 7.62 mm discs 1.0 mm. Example 07's board has one track moved 0.25 mm for the larger pads.
  - The negative DC supply's note named its pins the wrong way round for the symbol: the pin by the + mark goes to ground.

## [3.123.1] - 2026-10-29

### Fixed
- Every valve's pinout checked against its datasheet (all 111 of them, not a sample); these were still wrong:
  - **6С41С**: anode on pins 2, 4 and 6 (only 4 was there).
  - **6С15П**: cathode on pins 1, 3, 6 and 9 (pin 1 was missing).
  - **6П15П**: pins 1 and 6 are the suppressor grid and internal screen (they were marked cathode; they still join the cathode on the board).
  - **6П33П**: screen grid on pins 6 and 9, pin 8 unused (it had 6 and 8). It is not pin-compatible with EL86, which it is often listed against.
  - **6С4П** shared the 6С3П entry, but its base is different: grid 1, 2, 7, 8, cathode 3, 6, anode 9. It is now its own tube (same handbook data as the 6С3П).
  - **5Ц8С**, **5Ц9С** and **6Ц13П** are indirectly heated, their cathode joined to a heater pin (1 and 2 on the 5Ц8С/5Ц9С, 5 on the 6Ц13П); the library had them as directly heated filaments.
- Board: 5Ц4С, 5Ц8С and 5Ц9С now get their heater winding like GZ34 and 6Ц13П: a terminal (XH…) from the free heater pin to the cathode's B+ net. Before, the free heater pin had no copper. The shared 6.3 V supply keeps the number XH1.
- Gubin example (07): the 5Ц4С's 5 V heater terminal XH2 is placed and routed.

## [3.123.0] - 2026-10-29

### Fixed
- Every transistor in the library checked against its datasheet (simulation model, ratings, pinout, footprint, 3D); `tests/transistor.test.mjs` now holds the datasheet points for all of them. These were wrong:
  - **TO-18 and the germanium cans (TO-1, TO-5, МП)** were drawn as the makers' bottom view, so on the board emitter and collector were swapped. They are now seen from the top: pin 1 at the right with the tab beside it at the lower right, and the 3D can has its tab. Example 05's BC107/BC177 were turned and their base tracks re-routed.
  - **J175** pin order is D-G-S (was D-S-G), **2N5460** S-D-G (was D-S-G), **2SK30A** S-G-D (was D-S-G). ECX10N20/ECX10P20 G-S-D confirmed, no longer flagged.
  - **MOSFETs** conducted about 0.5–1 V early: threshold and KP now follow the typical transfer curve (IRF510, IRF540, IRF820, IRF840, IRF9540, IRF9610, IRF9640, IRFP240, IRFP250, IRFP460, IRFP9240, DN2540, and the lateral 2SK1058/2SJ162, ECX10N20/ECX10P20, which start near 0.1 V). Gate capacitances from Ciss and Crss (IRFP460's Crss was 60 pF, the datasheet says 350).
  - **JFETs**: J113 on-resistance under its 100 Ω maximum and its capacitances (Ciss was 23 pF, 7 pF is right); 2N5457 at the typical IDSS 3 mA; J310, J175, 2N5460, 2SJ74 capacitances; MPF102 350 mW.
  - **BJTs**: 2N3904's gain at 10 mA was over the 300 maximum (BF 416 → 300); TIP41C/TIP42C, MJL21194/MJL21193, MJL3281A/MJL1302A follow the typical hFE curve (MJL3281A was under its 75 minimum at 5 A), with RB/RE refitted; 2SD669A/2SB649A are 160 V (180 was VCBO) with the datasheet's Cob; Cob of MJL21193, MJ15004, MJ15025 at most the datasheet's; 2N2222A 800 mA, BC107/BC177 200 mA, BC547B/BC557B 625 mW.
  - **Germanium**: МП40А, МП41А, МП42Б, МП25Б, МП26Б gain inside the reference books' h21э range; МП25Б/МП26Б collector capacitance 20/15 pF (was 70); МП42Б 150 mA, МП38А fT 2 MHz, П213Б 10 W; AC128 gain flat to 1 A and fT 1.5 MHz; AD161/AD162 VBE 0.13 V at 5 mA as Siemens gives it; 2N404 100 mA; OC71 20 V, 10 mA, in its black glass body with inline leads (it was a TO-1 can).

## [3.122.0] - 2026-10-28

### Fixed
- Valve pinouts checked against the datasheets; these were wrong:
  - **ГУ-50**: cathode 1, g1 2, g2 3, heater 4 and 8, g3 5, anode 6, internal screen 7 (was heater 1 and 7, anode 5). The heater note said pins 1 & 7.
  - **211** and **845** (RCA basing 4AZ): grid 1, filament 2 and 4, plate 3 (plate and grid were on 2 and 3).
  - **ГМ-70**: filament 2 and 3, anode 5, grid 7, on its own 25 mm base (was a 4-pin layout).
  - **WE417A / 5842** (RCA 9V): plate 1, heater 3 and 9, grids 4, 5, 7, 8, cathode 6 (heater was on 4 and 5, which are grids).
  - **6П45С** (= EL509): grids 1 and 8, beam plates 2 and 7, screen 3 and 6, cathode 9, the anode on the top cap. Its anode had no pin at all, and it got a noval footprint for its magnoval base.
  - **6Ж32П** (= EF86): the control grid (9) and suppressor (8) were missing, so its grid went on no pad.
  - **5Ц4С**: indirectly heated, its cathode joined to heater pin 8 (the note said the filament is the cathode).
- Board: a valve whose anode is on a top cap (6П45С, 6Ц13П) gets a socket with a **cap** pad for the lead to it (`SOCKET-B9D-CAP` …); before, the anode was on no pad.
- Board: the suppressor grid or beam plates (EL34 pin 1, EF86 pin 8, EL509 pins 2 and 7 …) join the cathode, as the symbol draws them, and a triode-connected pentode's screen joins its anode. Before, those pins were left unconnected on the board.
- Board: subminiature valves with wire leads got a B7G socket ("Subminiature" matched "miniature"). They, the nuvistors and the valves on bases with no board socket here (211, 845, ГМ-70, ГУ-50, 6С33С, the glass-base types) now go on wire pads to a chassis socket instead of a made-up round footprint.
- Schematic: directly heated valves (300B, 2A3, 211, 845, ГМ-70, 6С4С, 5U4G …) are drawn with a filament, not an indirectly heated cathode.
- Curve tracer: the socket view says it is the bottom view, places a B7G base's 7 pins on its 8 places with the gap (they were spread evenly), and marks a top-cap anode.

### Added
- 3D board: valves are drawn at their datasheet size where it is known (EL84, 6П1П, EL34, 6L6GC, KT88, 6V6GT, 6AS7G, GZ34, 300B, 2A3/6С4С, 6П45С and their analogs), with the top cap where there is one.

## [3.121.2] - 2026-10-28

### Fixed
- Board: dragging the board outline's corner taller no longer leaves stray bits of copper behind (teardrops and pours stayed where the tracks had been until the mouse stopped). They now move with the tracks while you drag.

## [3.121.1] - 2026-10-28

### Fixed
- Freerouting server page: "Routes from this browser" now names this app to Freerouting (the Freerouting-Environment-Host header). Freerouting 2.5 refused the listing without it ("does not list routes") and logged a warning every 30 s.

## [3.121.0] - 2026-10-28

### Added
- Board: **Status ↗** in Route ▾ → Freerouting… opens a page on the chosen Freerouting (the site's server or your own) instead of its bare JSON. It says in words whether it is up, idle or busy, its version, how long it has run, Java and system, processor load (with a trace while the page is open), Java memory and free disk, and the routes this browser sent: when, which board, done or failed, how long. On the site's server it also lists the limits (sign-in, two boards at once, 90 s per pass, 5 MB). It refreshes every 5 s.

## [3.120.0] - 2026-10-28

### Added
- Board: on aerocat.tech, **Route ▾ → Freerouting…** offers the site's own Freerouting server (at `/freerouting`, behind a login) beside an address of your own. A login the server wants first reads as "sign in", with a **Sign in ↗** button; the choice is kept per browser. A route through an https address asks Freerouting for at most 90 s, under the 100 s a proxy such as Cloudflare allows, and a busy server or one that took too long says so.

### Changed
- Board: a Freerouting address keeps its path (`https://host/freerouting`), and an https address keeps its own port instead of getting 37864.

## [3.119.0] - 2026-10-28

### Added
- Board: Route & nudge first tries **pin-access moves** in each round. For a pin that is shut in, it tries the smallest shift (up to 5 mm on the 1.27 mm grid) or quarter turn of that part, or of a part walling it in. A move is taken when the pin's way out then holds (max-flow check) and a track can run on to the other end, counting the copper in the way as taken up. Only otherwise does the annealing nudge run.

### Fixed
- Board: the exact finisher now knows the valve-socket rule (under a socket's body a track may pass its pins at their own spacing). It checks every grid step at its middle instead of keeping a blanket margin round each cell, which was too strict beside pins. A track it took up and cannot lay again is left whole and the window tried again, so one walled-in cut end no longer makes the whole window fail.

## [3.118.0] - 2026-10-27

### Added
- Board: **Route ▾** menu for everything about routing: Auto-route, Route & nudge, Rearrange board, Unroute, Import routes (SES), Freerouting…. These items left the Board ▾ menu, and Unroute left the toolbar. The Auto-route button stays on the toolbar.
- Board: **Rearrange board** places the board again from scratch. Every unlocked part moves, valves and transformers too; pots, switches, jacks, connectors and fuses stay. The parts go where they sit in the schematic, then spread over the board three ways (held near those places, for the shortest wiring, and with more room round each part). Each layout is routed afresh, and the best one stays, the board as it was included.

## [3.117.0] - 2026-10-27

### Changed
- Board: Auto-route and Route & nudge no longer freeze the window. The exact finisher runs in a background worker (board-worker.js), each solve is capped at 3 s, and the page gets a breath between the other steps. On example 07 the longest freeze went from 15 s to under 1 s.
- Route & nudge says when it tried a layout with the parts spread over the board and went back to the earlier one, because the spread one left more connections open or had longer tracks.

## [3.116.0] - 2026-10-27

### Added
- Board: after Freerouting and the grid pass, each connection still open gets an **exact finisher**. A small window round it is written as a yes/no puzzle (SAT, after Luo and Wong's exact router): each grid cell carries at most one connection, a used cell joins exactly two neighbours, a pad or cut track end one, and cells of different nets keep their clearance (vias too). A small solver in the page (conflict-driven clause learning, as in MiniSat) answers it in well under a second. It may take up the unlocked tracks of the connection's own net and of the nets walling it in, and lay them again. It tries without vias first, then shortens each new track. A result is kept only if it closes connections and adds no rule message. When it proves there is no way, only moving parts can help.
- On example 07 routed from scratch, the finisher joined 6 of the 13 connections Freerouting left, with no rule messages.
- Board: **Place all on the board** now spreads the placed parts into the room the board has, held near their places from the schematic, then puts each on the nearest legal grid place.

## [3.115.0] - 2026-10-27

### Added
- Board: Route & nudge ends with two rounds over the **whole board** when connections are still open. The parts that may move are spread wherever there is room: once for the shortest wiring, once held near where they are. Each part is then put on the nearest grid place that keeps every rule, keeping its turn, and the board is routed afresh. A round is kept only if it is better. Parts with a shut-in pin count as twice their size, and parts at the end of an open connection as one and a half times, so they get room round their pins. The method is analytic placement as chip and board placers do it (ePlace, RePlAce, Cypress): wire length (weighted-average model) against the electrostatic energy of the parts' area, solved on 2.54 mm bins by a cosine transform. Legalization is biggest part first.
- On boards laid out by Place all, spreading and then routing left fewer connections open than routing alone (open connections, Place all → spread): 03 2 → 1, 05 1 → 0, 07 13 → 7. On the examples' own layouts the whole-board rounds didn't beat the rounds near the open connections, so Route & nudge keeps those results.

### Changed
- Route & nudge also moves parts that hang over the board edge, back onto it.

## [3.114.0] - 2026-10-27

### Added
- Board: **pin-escape check**. When connections stay open after Auto-route or Route & nudge, the status line names the pins that are shut in and what walls them in, for example *VT1 pin 2 (shut in by a track on B.Cu, R3)*. All of a part's open pins are counted at once, as a maximum flow from the pins to free space through cells one track apart on both layers (escape routing as network flow).
- Board: what Freerouting leaves is tried once more on a grid (Lee's maze search). A track of the net's width that still fits from end to end past the existing copper is added, and kept only if it closes the connection and adds no rule message.

### Changed
- Route & nudge also moves the parts that wall in a shut-in pin or block the way between an open connection's ends, wherever they are. It takes up the tracks and vias that wall them in, even when no part can move.
- Examples 02, 04 and 06 re-routed. Stripped and routed again with Route & nudge (open connections, was → now): 02 1 → 0, 04 2 → 0, 06 6 → 4, 07 8 → 6.

## [3.113.0] - 2026-10-27

### Changed
- Board: new boards start with narrower design rules: 0.6 mm signal tracks (was 1 mm), 1 mm power and high-voltage tracks (was 2 mm; a net still widens for its DC current) and 0.4 mm clearance (was 0.6 mm). High-voltage clearance stays 2 mm, and IPC-2221B still adds more by voltage, so a 31–150 V net keeps 0.6 mm. With the old rules a track could not get out of crowded pins such as a TO-92's or a DIP's, so Auto-route left the same connections open however large the board was. Boards saved with other rules keep them.
- The example boards were routed again with the new rules (07 keeps its own):

  | Example | Board (mm) | Open connections (was) |
  | --- | --- | --- |
  | 01 | 80 × 50 | 0 (1) |
  | 02 | 64 × 40 | 1 (2) |
  | 03 | 160 × 100 | 1 (4) |
  | 04 | 120 × 75 | 2 (2) |
  | 05 | 96 × 60 | 0 (4) |
  | 06 | 160 × 100 | 6 (28) |
  | 09 | 80 × 50 | 0 (2) |
  | 11 | 120 × 75 | 0 (1) |

## [3.112.1] - 2026-10-27

### Changed
- Every example now comes with a board, made with Place all on the board and Route & nudge. Each board was set to the size that left the fewest connections open, and the open ones are left to finish by hand:

  | Example | Board (mm) | Open connections | Rule messages |
  | --- | --- | --- | --- |
  | 01 | 80 × 50 | 1 | none |
  | 02 | 64 × 40 | 2 | none |
  | 03 | 160 × 100 | 4 | no mounting hole near VL1 and VL2 |
  | 04 | 96 × 60 | 2 | no mounting hole near VL1 |
  | 05 | 96 × 60 | 4 | R8's reference over a pad |
  | 06 | 160 × 100 | 28 | no mounting holes near the valves |
  | 09 | 80 × 50 | 2 | none |
  | 11 | 120 × 75 | 1 | none |

## [3.112.0] - 2026-10-27

### Added
- Board: **Route & nudge** (Board ▾). When Auto-route leaves connections it can't fit, the parts near them are moved a little and the board is routed again, up to 5 rounds. Each round keeps the layout only if it helps. Moves are chosen by simulated annealing on wire length, ratsnest crossings, crowding (RUDY wire density) and how far parts go, and every move keeps the design rules. Locked parts, valves, transformers, controls and connectors stay put. The status line lists what moved, Ctrl+Z takes the whole run back, and the Auto-route button stops it. On example 07 with its tracks removed, Freerouting alone leaves 13 of 59 connections open; Route & nudge leaves 8.
- Auto-route's status line points to Route & nudge when connections are left.
- Examples 08 (555 astable), 10 (metronome) and 12 (simplest oscillator) now come with a board: 64 × 40 mm, placed with Place all on the board and routed with Route & nudge, with every connection routed and no rule violations.

## [3.111.0] - 2026-10-27

### Changed
- Board routing: the bend follows the mouse, as in KiCad. Leave the last corner along the grid and the straight run comes first; leave it at about 45° and the diagonal comes first. Once the pointer is well away (40 px) the bend stays put until you bring the pointer back near the corner. <kbd>/</kbd> turns it the other way by hand until the next corner.

## [3.110.0] - 2026-10-27

### Added
- Neon lamps NE-2, NE-2H and ИН-3 (Gas-discharge tubes › Indicators). A neon strikes at its striking voltage, holds about 60 V, lights either way round, and goes out below its extinction current. Through 330 kΩ on the mains it glows on both half-cycles. With a capacitor across it, it flashes at RC·ln((E − Vm)/(E − Vs)). Checks warn over twice its design current. On the board it is the bulb standing on its leads.
- Magic eyes 6E5, 6Е5С and 6U5: the triode fitted to RCA's data (checked against ngspice), the target, and the shadow worked out from the ray-control voltage. The inspector shows the shadow angle. On the board they get a 6-pin (UX6) or octal socket.
- Glow like the LED: under Animate a neon glows orange with its current, flickering dark at each zero crossing on AC and blinking in a flasher. A magic eye's green fan opens and closes with its grid. A lit gas regulator glows violet. Settled (no Animate) they show their average.
- Power amplifier ICs (Integrated circuits › Power amplifiers):
  - LM386 with its internal gain network: gain 20, or 191 with pins 1 and 8 bypassed; output at half the supply; 0.65 W into 8 Ω from 9 V.
  - TDA2050 (Pentawatt) and LM3886 (TO-220-11): 38 W into 8 Ω and 68 W into 4 Ω from ±28 V, as the datasheet.
  - Checks for the supply range, the package's dissipation, and an LM3886 left muted (no current drawn from its mute pin).
  - On the board: DIP-8 / SOIC-8, and new staggered TO-220-5 and TO-220-11 footprints.
- Headphone loads (speaker Driver presets, also in the parts search): 32, 250, 300 and 600 Ω, each with its impedance peak at resonance.
- Anode temperature: from a tube's average dissipation, radiation-cooled (about 400 °C at the rated Pa). From about twice the rating the anode glows red on the schematic (red-plating), and Checks warn. The inspector shows the temperature and its time constant.

## [3.109.0] - 2026-10-27

### Added
- A new palette group, Switches & relays, holds the changeover switch and these new parts:
  - an on–off switch: a toggle, or a push button that is normally open or normally closed (6 × 6 mm tactile on the board);
  - a rotary selector of 2 to 12 ways, whose sections SA1.1, SA1.2 … turn together.
  Double-click any of them on the sheet to move it on.
- Relays: Omron G5LE-1 (SPDT, 10 A) and G5V-2 (DPDT signal), each with a 5, 12 or 24 V coil.
  - The coil is its resistance and inductance. The relay pulls in at 75 % of the rated voltage and drops out at 10 % (G5LE-1) or 5 % (G5V-2).
  - The inductance gives the operate delay, and a freewheel diode slows the release, both matching ngspice.
  - The schematic shows the contacts pulled in when the simulation has them so.
  - Checks warn about a coil over 130 % of its rating, or under its must-operate voltage.
  - The SPICE export writes the contacts as switches with the relay's hysteresis.
  - On the board the relays use KiCad's patterns, with the datasheet pin numbers.
- Vactrols VTL5C3 and VTL5C1: an LED lighting a CdS cell. The cell's resistance follows the LED's current, using the datasheet's figures at 1 mA and 10 mA and its dark resistance. It brightens within the turn-on time and dims slowly (35 ms to 100 kΩ), so a vactrol tremolo throbs as a real one does. The LED lights up under Animate like an LED part. Checks warn over 40 mA in the LED. On the board it uses KiCad's VTL5C pattern.
- Guitar pickup source with these settings:
  - single-coil, P-90 and humbucker presets;
  - the EMF behind the coil's resistance and inductance;
  - its self-capacitance and an optional cable.
  Into an amp's input it peaks where a real pickup does.
- Phono cartridge source for moving-magnet and moving-coil presets (Ortofon 2M Red, Denon DL-103). It plays a tone at its rated output, cut with the RIAA curve as on a record, or flat. A correct RIAA preamp swept with the Bode plotter comes out level. The cut is exact to the IEC curve, with the 3.18 µs pole.
- The pickup and the cartridge stand for the instrument, so they get no part on the board and are left off the BOM, as the other bench sources are.
- The engine has two new elements: RELAY, a latch on a sensed coil current with its contacts, and LDR, a resistor whose light is an extra unknown that relaxes toward the LED's current.

## [3.108.0] - 2026-10-27

### Added
- Board footprints can have unplated holes of their own, such as the pegs that locate a part. A part's holes move and turn with it and show with the mounting holes. They go into the NPTH drill file as component holes, with the solder mask open over them, and are drilled through the 3D board and the STEP. Pours, tracks being routed, teardrops, the Freerouting export and the design-rule check keep the net class's clearance from them. That clearance is not the chassis clearance, because a peg is not a screw.
- Neutrik NJ2FD-V, NJ3FD-V and NJ5FD-V vertical 6.35 mm jacks, each with its two locating pegs in unplated holes. The switched jack's normalling contact goes on the NJ5FD-V's TN pin.

## [3.107.0] - 2026-10-27

### Added
- Gas voltage regulators 0A2, 0B2, 0A3, 0C3, 0D3 (palette: Gas-discharge tubes). Each is dark until its striking voltage. Once lit it holds its maintaining voltage plus its regulation, and it goes out below about 2 mA, so a capacitor across one makes a relaxation oscillator. The inspector shows whether it is lit. Checks warn when it does not strike or runs outside its current range. On the board it sits in a B7G or octal socket (anode pin 5, cathode pin 2). The SPICE export writes it as a breakdown diode.
- Interstage and input transformers (Transformers) with:
  - a turns ratio and an optional centre-tapped secondary;
  - primary and leakage inductance, winding capacitance and DCRs;
  - the primary DC the core is gapped for (Checks warn above it, or at any DC when ungapped);
  - presets for 1:1 and 1:2 CT interstages, a microphone 1:10, a moving-coil step-up and a line input;
  - EI board footprints.
- Controlled sources (Sources): a voltage-controlled voltage source (SPICE E) and current source (SPICE G), exported as E and G.
- Op-amps NE5532, OPA134, OPA2134 and LM4562.

### Changed
- An op-amp's second stage scales with its gain-bandwidth above 3 MHz, so fast types keep the datasheet's bandwidth.
- A free-running latch (a 555, or a glow tube relaxing) is timed from its second fall to its third, at the instants it flips. Before, the first cycle could start from the DC state, and a strike and an extinction within one step went unseen. A latch that chatters every step is not taken for an oscillator.

### QA
- E, G and the transformer agree with ngspice's E, G and coupled inductors to 1 ppm over 1 Hz–1 MHz. The relaxation oscillator's period matches RC·ln((E − Vm)/(E − Vs)) within 1 %. The op-amps' gain, bandwidth, slew rate, swing and currents match their datasheets.

## [3.106.0] - 2026-10-27

### Added
- Fuse part (Passive › Protection): 100 mA to 10 A, time-lag or fast, 5 × 20 mm, 6.3 × 32 mm (both in PCB clips) or TR5; it simulates at its cold resistance from the makers' tables. Checks: over its rating it blows, above 75 % it warns.
- Inrush limiter NTC (Ametherm SL10/SL22/SL32): the simulation finds its self-heated resistance from the rms current through it, so a loaded supply runs it hot (a fraction of an ohm) and a light one leaves it near cold. The inspector shows the hot resistance, current and dissipation; Checks warn above its Imax.
- Varistor (TDK SIOV S07K275 … S20K275, S10K150, S14K385): 1 mA at the varistor voltage and the clamp voltage at the surge current, both ways; microamps of leakage at the mains peak. Checks: over its rms or DC rating.
- Connectors (Ground & connectors): jack (6.35 mm switched mono, stereo, 3.5 mm, RCA; double-click plugs a plug in or out and the switched jack's tip-to-SW contact follows), IEC mains inlet, terminal blocks (2–8 ways, 5.08 or 7.5 mm), pin headers (2–10), Faston tabs (6.3 and 4.8 mm).
- Capacitor voltage rating: capacitors and electrolytics take a rating (shown in the value and the BOM). Checks warn above 80 % of it, over it, and on a reversed electrolytic.
- Bridges GBU4J, GBU8K (inline), KBU8K and W04G/W10G (round WOB).
- Board: Neutrik NMJ4HCD2/NMJ6HCD2 jack, pin header, Faston, fuse clip, TR5, MOV and NTC disc footprints, and GBU/KBU/WOB bridges, all with 3D bodies.

### Changed
- The SPICE export writes an NTC at its simulated hot resistance (with a comment) and a varistor as two opposed diodes.
- The Newton convergence floor now scales with the largest node voltage, so circuits with high-voltage floating nodes (a bridge on a mains source) settle.

## [3.105.0] - 2026-10-27

### Added
- Twenty diodes in the Model list: standard rectifiers 1N4001, 1N4004, 1N4007, 1N5404, 1N5408; fast and ultrafast UF4007, UF5408, MUR160, MUR460, HER108, FR107; Schottky BAT85, 1N5817, 1N5819, 1N5822, SB1100; SiC Schottky C3D02060A, C3D04060A, C4D02120A; and the 1N4148. Each has its forward curve fitted under the datasheet maximum, its junction capacitance and its ratings; Schottky and SiC diodes draw with the hooked cathode bar.
- Reverse recovery: a diode now stores charge while it conducts (SPICE TT) and keeps conducting backwards until it is gone, a few microseconds for a 1N4007, the datasheet trr for a fast one, none for a Schottky or SiC diode. The trr test reproduces the datasheets (FR107 500 ns, MUR160 50 ns) and agrees with ngspice within a few per cent.
- Bridge rectifier part (Semiconductors): DF04M and DF10M (DIP-4), B250C2300-1500A (inline), KBPC2510 and KBPC3510 (chassis, Faston, wired on the board). The inspector shows the output, its current and the peak reverse voltage.
- Checks: a diode or bridge whose peak reverse voltage over the capture exceeds its VRRM, or whose average current exceeds its rating.
- The whole 1 W zener series 1N4728A … 1N4764A (3.3–100 V) and the 5 W 1N5349B, 1N5352B, 1N5359B, 1N5363B.
- Board: DO-201AD (3 A diodes, 1.5 mm holes), TO-220-2 for SiC diodes, DIP-4 and SIL-4 bridge footprints with 3D bodies; 3 A diodes go to SMC in SMD.

### Changed
- The SPICE export writes each diode's TT and CJO.

## [3.104.0] - 2026-10-27

### Added
- Eleven classic tubes, now 110 in the library: 12BH7A and 6CG7 (drivers and phase splitters), 6AS7G / 6080 (regulators, OTL), KT66, 6AQ5A (the B7G 6V6), ECL82 as triode and pentode sections, the 211 power triode, and the rectifiers 5Y3GT, EZ81 and 6X4. Each has its Koren model fitted to the datasheet's operating point (within 1–3 % of Ia, gm and rp; the 6CG7, 6AQ5A and ECL82 share the models of their electrical twins 6SN7GT, 6V6GT and 6Ф3П), its ratings, socket, pinout and heater, so the board gives it the right socket footprint and 3D valve. The rectifiers' drops follow their datasheets (5Y3GT about 45 V at 100 mA, EZ81 28 V at 150 mA, 6X4 22 V at 70 mA).

### Changed
- The SPICE export writes the tubes' grid current and screen fade-in with min/max instead of if(), so the netlist now runs in ngspice as well as LTspice. The new tubes' DC operating points agree with ngspice within 0.01 %.

## [3.103.0] - 2026-10-27

### Added
- JFETs (Semiconductors › JFETs): N-channel J201, J113, J310, 2N5457, MPF102, 2SK170, LSK170B, 2SK30A and P-channel J175, 2N5460, 2SJ74. Square-law model with channel-length modulation and gate diodes; the inspector shows Id against IDSS and warns when the gate conducts. SPICE export writes native NJF/PJF models. Footprints TO-92, TO-18 and SOT-23; pinouts that vary between makers are marked for checking in DRC.
- Voltage regulators (Integrated circuits › Regulators): LM317, LM317L, LM338, LM337, 7805, 7809, 7812, 7815, 7824, 78L05, 78L12, 7905, 7912, 7915. The model has the reference, adjust-pin current, quiescent current, line regulation, dropout, current limit and ripple rejection; the inspector shows Vin, Vout, the headroom and the dissipation. Checks reports input over the rating, dropout, a missing minimum load on an LM317/337 and dissipation that needs a heatsink. Footprints TO-220, TO-92, SOT-89, SOT-223, DPAK and D2PAK.
- TL431 shunt reference (Integrated circuits › Regulators): Vref 2.495 V, 2.5–36 V, 1–100 mA, with Checks for the cathode current and voltage. TO-92, SOT-23 and SOT-89.
- Simulation checked against ngspice: DC operating points agree within 0.05 %, JFET AC gain matches.

## [3.102.0] - 2026-10-25

### Added
- Power rail (Sources › DC supplies): the one-pin VCC arrow with the rail's name and voltage beside its tip, drawn upright in any rotation. It simulates as an ideal DC supply from its pin to ground. Rails and sheet connectors with the same name (in any case) are one net, fed by one source, so a rail can be placed at every part that needs it; the inspector shows the rail's voltage, current and power. *Shown as* puts your own text next to the arrow ("5V to 9V") while the simulation uses the voltage. Checks reports rails of one net with different voltages and a rail wired to ground. The rail has no footprint; on the Board its net takes the rail's name.

## [3.101.0] - 2026-10-25

### Fixed
- The flashing-LED example showed only a frozen moment: a 555 running freely with no source to follow was simulated for 5 ms, so its slow cycle never appeared and the scope, the probe and the stickers read a flat 0 V. The simulation now finds such a 555's own period after power-on, however slow (1.51 Hz here, 1.53 Hz by the formula), and captures three or more whole cycles; the DC values are averages over the cycle. The oscilloscope shows the square wave, ∿ Animate runs the wire animation (AC and DC dots, node tints) over the 555's cycle, and the LED blinks with it.

### Changed
- An LED lights inside its triangle only, no glow around it.
- ∿ Animate plays a cycle of a quarter second or longer in real time (a flasher blinks at its own rate); faster cycles are still slowed to 3 s. The power-on playback is left for circuits with LEDs but no cycle at all.

## [3.100.0] - 2026-10-25

### Added
- LEDs light up on the schematic: a glow in the LED's colour, brighter with more current (full at 10 mA), from the simulated operating point, and with ∿ Animate on, from the current at the animation's moment.
- ∿ Animate on a circuit with LEDs but no signal generator or mains (a flasher) plays its first 4 seconds after power-on in real time, looping, so the LEDs blink as they would on the bench; the time line at the top left shows the moment. Before, Animate showed a few milliseconds of the settled state and the flashing-LED example's LED never visibly flashed.

### Changed
- The flashing-LED example's note now points to ∿ Animate.

## [3.99.0] - 2026-10-25

### Changed
- Space rotates parts, in the schematic and on the Board: the part being placed, the parts being dragged (letting go commits the move and the turn as one undo step) and the selection. Space held down while dragging still pans, so a quick tap rotates and a hold pans. R still rotates too. Space never scrolls the page or presses a toolbar button that kept the focus, types a space in a text field, and leaves the buttons of a dialog or menu alone. Edit ▾, the Board's right-click menu, tooltips, the help and the README show Space.

## [3.98.6] - 2026-10-25

### Fixed
- Picking Bottom copper (the layer list, the Layers panel or "only") while a track was already being placed left the track on the top, so it was drawn in the top's red while the bottom showed as active. The layer picked now carries the track with it: before its first corner the track simply starts on the new side; after a corner a via goes in, as V does. A track starting on an SMD pad stays on that pad's side and says so.

## [3.98.5] - 2026-10-25

### Fixed
- A Board window left open from an older release kept its old toolbar (a "CAD ↗" button on the right instead of the Schematic | Board switch at the left): the Board button only brought that window forward. A tool window from another release is now reloaded when a button brings it up, and the pages the CAD opens (the Board window and the Board in this window, the instruments) carry the release stamp in their address, so a browser cannot answer with an old cached page.

## [3.98.4] - 2026-10-25

### Fixed
- The Schematic | Board switch worked only once in Safari: Safari lets a page bring forward only a window it opened itself, so the Board window's Schematic button could not raise the CAD's tab. In Safari the board now opens inside the CAD window by default (Windows ▾ → Board in this window, still untickable), so the switch flips both ways every time. With separate windows, a button in Safari that cannot bring its window up (Schematic in the Board window or an instrument) now says so instead of doing nothing.

## [3.98.3] - 2026-10-25

### Changed
- Code structure only, no change in behaviour: the oscilloscope, spectrum analyzer, Bode plotter and help pages keep only their markup and styles; their scripts, until now written into the pages, are files of their own (`scope-app.js`, `spectrum-app.js`, `bode-app.js`, `help-app.js`), so the lint checks them too.

## [3.98.2] - 2026-10-25

### Changed
- Tests only: the 2,245-line end-to-end test is split into nine parts in `tests/e2e/` (editing, instruments, circuits, windows, sheets and files, BOM and semiconductors, board, ratings/SPICE/examples, tolerance UI) with the shared setup in `tests/e2e/harness.mjs`. `npm run test:e2e` runs them in the same order with the same 360 checks.

## [3.98.1] - 2026-10-25

### Changed
- Code structure only, no change in behaviour: the Board window's script is split like the CAD's. Auto-route (`board-autoroute.js`), the side panels (`board-panels.js`) and the drawing (`board-draw.js`) are files of their own; `board-app.js` is down from 2,082 to 1,420 lines. Every example board's Gerbers, SVG, rule check, panels and on-screen drawing were compared with 3.98.0 and are identical.

## [3.98.0] - 2026-10-25

### Added
- **Lint.** `npm run lint` runs ESLint over every script, test and build script, and `npm test` runs it first, so a name a code change forgets (the scripts share one global scope) fails the tests instead of the app.

### Fixed
- The hint for an op-amp's *Output current* readout showed the NE555's text (the hints held the label twice, and the second won). One text now covers both parts.

### Changed
- Dead code the lint found is gone: unused helpers in the bias solver, the CAD (an inline confirm, a counter and a topology call in the SPICE export), the Board window and the packaging script.

## [3.97.6] - 2026-10-25

### Changed
- Code structure only, no change in behaviour: what the CAD reads from a simulation result (node voltages, pin and wire currents, power, tube data and ratings) moved out of `cad-app.js` into `cad-results.js`. `cad-app.js` is now about 2,470 lines, down from 3,176.

## [3.97.5] - 2026-10-25

### Fixed
- **The placement file puts every SMD part at its real centre.** `pos.csv` gave the mean of a part's pads, which is not its centre on parts whose pads are not symmetric: 0.38 mm off on an SOT-23, 0.5 mm on the TC33 trimmer, 1.6 mm on an SOT-223 and 2.4 mm on a D²PAK, enough for the assembly machine to set it beside its pads. It now gives the centre of the land pattern (the pads' extents), as IPC-7351 does.
- **Solder paste on a DPAK's or D²PAK's tab in windowpanes.** The stencil opened the whole tab, which floats the part on the molten solder and traps voids. The tab now gets a grid of openings, about 3 mm apart, on 70 % of it; the pins keep their full openings.
- Checked with an independent Gerber reader on four example boards made SMD (also with parts on the bottom): paste only on SMD pads and inside them, none on plated holes, every SMD pad opened in the mask, every placement within 0.001 mm of its land pattern's centre, on the right side.

## [3.97.4] - 2026-10-25

### Changed
- Code structure only, no change in behaviour: the CAD's side of Board Design (the board window or tab, the netlist and board it shares, cross-probing) moved out of `cad-app.js` into `cad-board-link.js`.

## [3.97.3] - 2026-10-25

### Changed
- Code structure only, no change in behaviour: Save as PDF, the Export dialog and Print moved out of `cad-app.js` into `cad-export.js`. Every example's PDF, PNG and on-screen drawing was compared byte for byte with 3.97.2.

## [3.97.2] - 2026-10-25

### Changed
- Code structure only, no change in behaviour: the voltmeter probe (P) moved out of `cad-app.js` into `cad-probe.js`.

## [3.97.1] - 2026-10-25

### Changed
- Code structure only, no change in behaviour: the current animation (View ▾ → Animate) moved out of `cad-app.js` into its own file, `cad-anim.js`, the first step of splitting the CAD's 3,000-line script into parts.

## [3.97.0] - 2026-10-25

### Changed
- **Auto-route finishes what the pour leaves.** A net with a copper pour (a ground plane) is left to the pour, which fills again around the new tracks. Pads of that net the pour does not reach (cut off by tracks, or in a gap of the pour) now get a second Freerouting pass that joins just those pads with tracks; the status line says how many. Ctrl+Z still takes the whole run back in one step.

### Fixed
- **No loose crumbs of copper in a pour.** Where two clearances nearly touch, or beside a removed island, a pour could leave specks of copper narrower than 0.1 mm, cut off from everything (up to 18 on the Gubin board's ground plane). A board maker's check flags such slivers, and they can flake off and short. A pour now keeps another 0.075 mm off everything and its own outline at the end, which takes them all; every pad it joined stays joined. Checked with an independent Gerber reader on seven example boards: no slivers, spacing, annular ring, edge, mask and silkscreen all within common 2-layer fab rules.

## [3.96.0] - 2026-10-25

### Added
- **Print (Ctrl+P) in the Circuit CAD.** *File ▾ → Print…* prints the sheet in view, all sheets or the bill of materials through the browser's print dialog. The pages are the same vector, black-on-white pages as *Save as PDF*, each sheet at its own paper size (A4…A1, 1:1); the dialog can also save them as a PDF.
- **Print (Ctrl+P) in the Board window.** *Export ▾ → Print…* picks the pages: assembly drawing, top and bottom copper, drill map, and the two toner-transfer pages (top copper mirrored, bottom copper). *Print set* and *Toner transfer* tick the usual sets. The copper prints at 1:1 on A4 or A3 with the 50 mm check bar; choose *Actual size* in the print dialog.
- Chromium-based browsers open their print dialog straight away; Firefox and Safari open the PDF in a new tab to print from there.

## [3.95.0] - 2026-10-25

### Added
- **The board as a tab of the CAD window.** *Windows ▾ → Board in this window* (off by default): the Schematic | Board switch then flips one window between the schematic and the board layout, which suits a single screen. Untick it to give the board a window of its own again, for a second monitor.
- **Alt+B and Alt+S** go to the board and back to the schematic from any window (the CAD, the Board, the instruments).
- **Nets cross-probe.** Highlighting a net on the board (the Nets tab or the backtick key) selects its wires in the schematic; selecting wires of one net in the schematic highlights that net on the board until the selection is cleared. Parts already cross-probed.
- **A Schematic button in the instruments.** The oscilloscope, spectrum analyzer and Bode plotter have it at the left of the toolbar, as in the Board window, in place of *Circuit CAD ↗* at the right; their help button uses the same icon as the CAD's.

### Changed
- **The Board toolbar stays one row down to 1100 px.** Below 1450 px the tools (Select, Route, Via, Text, Hole, Pour, Keep-out, Measure) show as icons, and below 1250 px so do Update, Auto-route and Unroute; their tooltips name them and their keys.
- **The CAD toolbar stays one row down to 1000 px**: below 1080 px *Windows ▾* becomes an icon.

## [3.94.0] - 2026-10-25

### Added
- **Schematic | Board switch.** The same two-button switch sits at the left of the Circuit CAD's toolbar and of the Board window's toolbar: the lit one is the window you are in, the other brings its window up (the CAD's *Board* opens the layout the first time; the Board's *Schematic* replaces the old *CAD ↗* button at the far right). On narrow screens it shows only its two icons. *Windows ▾ → Board layout* still works.

### Fixed
- **The Board toolbar no longer runs off the window.** Below about 1340 px its right end (Board ▾, Export ▾, help and the way back to the schematic) was cut off and out of reach; now a narrow window gets a second toolbar row. The status pill shows its full text on hover when it is cut short.
- **The CAD's toolbar stays one row from 1100 px up** (it took two rows between about 1180 and 1300 px): the file name gives way before the toolbar wraps, and the compact layout starts at 1300 px.

### Changed
- The Board window's undo, redo and help buttons use the same icons as the CAD's.

## [3.93.1] - 2026-10-25

### Changed
- **The manual and the README catch up with 3.86–3.93.** The manual gains the NE555 (its model, the five examples, its DIP-8 or SOIC-8), Auto-route set out step by step (starting Freerouting, `cors_origins` and the API key flag, Docker's `endpoints` flag, another computer on the network and the browser's local-network prompt, the SSH tunnel), deleting a track taking its loose ends, and the paste layers and placement file in the Gerbers. The README gains the voltmeter probe, the faster tolerance runs, capacitor voltage ratings and SMD packages in the BOM, the toolbar naming an example by its title, the SMD footprints, Auto-route and Unroute, the socket-body clearance rule and the SMD assembly files; it no longer says the bipolar model has no base or emitter resistance.

## [3.93.0] - 2026-10-25

### Added
- **SMD versions of the board's small parts.** An **SMD** checkbox in the Board window's inspector switches a part to its surface-mount footprint, or a whole selection at once (each part that has one). Resistors become 0603–2512 chips by power, capacitors 0603–2220 chips by value, electrolytics V-chip cans up to Ø18 mm; signal diodes SOD-123, SOD-323 or MiniMELF, rectifiers and zeners SMA, SMB or SMC, LEDs 0805 or 1206; small transistors SOT-23 (or SOT-89), TO-126 parts SOT-223 or DPAK, TO-220 parts D²PAK or DPAK; the NE555 and the op-amps SOIC-8 or SOIC-14; a trimmer TC33. The footprint list then shows the SMD choices. Valves, transformers, panel pots, jacks and big power transistors stay through-hole (the checkbox is greyed for them).
- **SMD pads are on one side only.** They sit on the copper of the part's side (the bottom copper for a part on the bottom), with no hole. Connectivity, the ratsnest, the design-rule check (no drill or ring rule for them; silkscreen checked against the pads of its own side), pours, Auto-route (each SMD pad a padstack on its own layer, its escape lead on that layer) and manual routing follow it: a track started on an SMD pad starts on its layer, and one ending on an SMD pad of the other side asks for a via first.
- **Gerbers for SMD assembly.** Copper and solder mask carry each SMD pad on its own side only; new solder paste layers (`F_Paste`, `B_Paste`) and a placement file (`-pos.csv`: reference, value, package, centre, rotation, side) come with the files when the board has SMD parts. No drill holes for them, in the drill file, the drill map, the 3D board or the PDFs.
- **3D models of the SMD packages**: chips with their end caps (resistors black, capacitors tan), diodes with the cathode band, V-chip cans on their base, SOT-23, SOT-89, SOT-223, DPAK and D²PAK with their leads and tab, SOIC, the trimmer. In the 3D view, the part preview and STEP.
- **The BOM names SMD parts.** A part made SMD on the board shows its package in the Circuit CAD's bill of materials ("Resistor, SMD 1206"), on a line apart from the through-hole parts of the same value.

## [3.92.0] - 2026-10-25

### Added
- **Unroute.** A toolbar button beside Auto-route removes every track and via from the board, to route again from scratch. Locked tracks and vias stay. One step: **Ctrl+Z** brings them all back.

### Changed
- **Deleting a track takes the loose ends of its route with it.** Removing one track of a route used to leave the rest of it hanging: stubs and vias touching nothing, which still counted against the clearances (on the Gubin board one such stub broke the 2 mm high-voltage rule). Now the copper of that route left unconnected where it met the deleted piece goes too, up to the pads, a pour or copper still in use. Locked copper stays, and **Ctrl+Z** brings everything back.
- **Auto-route clears the copper left from where the parts were.** After parts moved, the old tracks stayed where they had been: ends in the air, across other nets' pads, too close to them. Auto-route kept them and routed around them, and they piled up with each run. Now it first removes the copper that hangs loose, reaches no pad, joins two nets or breaks a clearance, then routes those connections afresh; the status line says how many old pieces went. Locked copper stays, and one **Ctrl+Z** takes the whole run back.

## [3.91.0] - 2026-10-25

### Changed
- **An example (or a new circuit) shows its name in the toolbar.** A circuit not saved to a file yet went by "Untitled" in the toolbar and the tab title, even when its title block had a title. It now shows the title block's title (or, without one, its identification number), in grey italics until it is saved to a file; the tooltip gives both. Opening an example shows, for instance, "NE555 metronome: astable into a speaker". "Untitled" stays for a circuit whose title block is empty.

## [3.90.1] - 2026-10-25

### Fixed
- **Auto-route no longer pushes the Board view off to the side.** Pressed while Freerouting did not answer, it wrote the whole start command into the status bar, and that one long line made the window wider than the screen: the board slid away and the toolbar was cut off. Long status messages now end in "…" (the full text is in the tooltip), and the window keeps its width.
- **Auto-route tells you why it cannot reach Freerouting.** Pressed while Freerouting does not answer, it opens **Board ▾ → Freerouting…**, which now tells the cases apart: Freerouting runs but does not let this page in (it was started without this page's address after `--api_server.cors_origins`), something else answers at that address, or nothing answers (the API server is off, Freerouting listens only inside Docker or on its own computer, or the browser refused the address). An API key demand is named too. The first answer of a freshly started Freerouting can be slow, so the check waits 3 s.

## [3.90.0] - 2026-10-25

### Added
- **Auto-route with Freerouting.** A new **Auto-route** button in the Board window sends the open connections to [Freerouting](https://www.freerouting.app) (free, GPL-3) and adds the tracks and vias it finds. Freerouting runs on your own computer, or another one on your network: start its API server with Java 25 and `freerouting.jar`, or its Docker image. The button stays grey until Freerouting answers. **Board ▾ → Freerouting…** sets the address (an IP, and `:port` if not 37864), tests it, and shows both start commands ready to copy. The board goes out with its design rules: each net's track width (its class, or its DC current), and the clearance between every two nets, by voltage (IPC-2221B) too. Pour nets, and GND with star grounding, are left to the pour. A pad crowded by its footprint's neighbours first gets a short straight lead to where the full clearance holds. Wires Freerouting leaves unfinished are dropped. What it cannot route within the rules stays in the ratsnest, and **Ctrl+Z** takes the whole route back. The Gubin board (07), routed from scratch, gets 46 of its 59 connections in about 7 s, with no rule violations.
- **Freerouting by hand.** **Export ▾ → Freerouting design (DSN)** and **Board ▾ → Import routes (SES)…** for routing in Freerouting's own window or its command line.
- **Design rule: under a socket's body, tracks may pass its pins at their own spacing** (on by default). A noval socket's pins are 1.27 mm apart, closer than any HV clearance. Under the socket's body, a track or via may now pass a pin as close as that pin's nearest neighbour is; the socket fixes that spacing anyway. Everywhere else the full clearance still holds. The check, manual routing and Auto-route all follow it; turn it off in Design rules.

## [3.89.0] - 2026-10-25

### Added
- **Voltmeter probe.** A *Probe* tool beside Select and Wire (key <kbd>P</kbd>). Point at any wire or pin after a simulation and a card beside the pointer reads the node like a bench meter: DC voltage, AC rms, peak-to-peak and frequency, with a small oscilloscope trace of the waveform (DC coupled with automatic position, triggered, 2–5 periods; the same auto-ranging as the scope parts). The node's wires glow yellow. A click leaves the probe on that node: its card stays on the sheet and keeps reading through edits and new simulations (handy with Live while turning a value in the inspector), also after you go back to Select. <kbd>Esc</kbd>, the card's × or a click on empty sheet with the probe removes it.

## [3.88.0] - 2026-10-24

### Added
- **NE555 timer.** A new *Integrated circuits* group in the parts list holds the NE555, pins numbered as on the chip. The simulator models what is inside: the 5k–5k–5k divider (CV at ⅔ VCC), the trigger and threshold comparators, the latch, reset below 0.7 V with a weak pull-up (an open RESET reads high), the output stage from TI's data (high VCC − 1.4 V less 3 Ω, sourcing only, about 13.3 V at 100 mA from 15 V; low 8 Ω, 0.4 V at 50 mA), the discharge transistor (12 Ω) and the chip's own supply current. The latch switches at the instant a comparator crosses its level, found inside the time step, so the timing does not depend on the step; the latch is part of the circuit's state, so a 555 triggered by a signal generator settles to its steady state like any other circuit. The inspector reads the output's frequency and duty cycle, or its level and load at rest. A free-running 555 is captured after one window, past its first, longer cycle; the oscilloscope's power-on transient (now 20000 steps when a 555 is in the circuit) shows slow timers. The SPICE export writes it as an `NE555` subcircuit on pins 1–8.
- The 555 goes on the board in the DIP-8 footprint by default (or on wires).
- **Five 555 examples** from 555-timer-circuits.com, each checked against its formula: astable multivibrator (1k / 10k / 100 nF: 678 Hz at 51.8 %, formula 686 Hz at 52.4 %; the discharge transistor's 0.1 V with R1's 9 mA makes the difference), flashing LED (1.51 Hz, formula 1.53 Hz), metronome (0.641 Hz, formula 0.648 Hz), car tachometer one-shot (5.16 ms pulses, 1.1 RC = 5.17 ms; meter current proportional to the spark rate within 3 %), simplest oscillator (572 Hz at 60 % high: the output reaching only VCC − 1.4 V makes it slower than the 721 Hz of the ideal formula).
- 1N4739A (9.1 V) zener.

## [3.87.0] - 2026-10-25

### Added
- **Op-amps: TL071, TL072, TL074, LM741, LM301A and LM324.** A new *Integrated circuits* group in the palette. Each op-amp has its datasheet's open-loop gain, gain-bandwidth (TL07x 3 MHz, LM741 and LM301A 1 MHz, LM324 1.2 MHz), slew rate (13 V/µs for the JFET TL07x, 0.5 V/µs for the others), output swing (within 1–1.5 V of the rails; the LM324 down to V−), output resistance, short-circuit current, input bias current and supply current, all drawn from the V+ and V− pins. The LM301A has no compensation of its own: its pins 1 and 8 are on the symbol for your capacitor (30 pF for unity gain). Checked in the textbook circuits against the datasheets: inverting ×10 to 0.1 %, a follower's bandwidth at the gain-bandwidth, ×101 at a hundredth of it, the slew rate on a square wave, clipping into 10 kΩ, the short-circuit current into 10 Ω, plus single-supply followers, comparators and Schmitt triggers. The inspector shows the output, its current and swing (amber when it clips), the voltage between the inputs and the dissipation; the checks flag a supply over the type's maximum. The SPICE export writes each type as a subcircuit of behavioural sources.
- **Op-amps on the board.** DIP-8 and DIP-14 footprints (and their 3D bodies). The amplifiers of a dual or quad named DA1.1 … DA1.4 share one package, each on its own pins from the maker's pinout, the supply pins shared. The schematic shows the package's pin numbers beside each lead.

## [3.86.0] - 2026-10-24

### Changed
- **Faster tolerance runs on circuits slow to settle.** When the circuit as drawn takes long to settle (its shooting method does not converge, as with the stereo Gubin example's valve-rectified supply), each varied run starts from that settled state instead of from cold, and has only a short way to go: the stereo Gubin example's 10 runs take 5.4 s instead of 11 s on 4 cores, with the same table (means within 0.01 %). The runs still settle to the same test, so where they end does not change. The state comes from the last simulation when it was of the same circuit, so all the runs start at once; otherwise the varied runs wait for the run of the circuit as drawn. Circuits that settle in a few cycles start cold as before. The engine's `simulate` takes it as `opts.warm` and returns its settled state as `result.warm`.

## [3.85.0] - 2026-10-22

### Added
- **Horizontal scroll bar in the schematic editor.** A bar under the drawing shows which part of it is on screen, with every sheet marked on its track by number. Drag the bar to scroll left and right, click a sheet's mark to show that sheet, click the bare track to move a screen's width; the ‹ › buttons at its ends, and Page Up / Page Down, step to the previous and next sheet. It appears with two or more sheets, or when the drawing runs past the sides of the view. A sideways swipe on a touchpad now scrolls the drawing too, instead of being ignored.

## [3.84.0] - 2026-10-21

### Changed
- **Gubin 5Ц4С example gives more power.** The 6P14P's grid swing was the limit: the direct coupling left it 72 V on the cathode, 247 V across the tube and only −6.6 V of bias, and the 1.5 kΩ feedback kept a phone well short of even that. R7 and R9 are now 47 kΩ (the 6P14P's grid, and so its cathode, sit lower), R13 and R14 1.6 kΩ, R3 100 Ω (B+ 327 → 351 V) and R11 and R12 2.2 kΩ: the 6P14P runs at 276 V, 39 mA, −8.5 V bias (10.5 W of 12 W), the 5Ц4С still delivers 106 mA. Triode position: 1.1 W from a phone at full volume (−5.6 dBV, 0.32 % THD, was 0.72 W), 1.7 W at 1 % THD and 2.0 W at 3 % (were 1.07 W and 1.27 W). Pentode position: 2.05 W from a phone (was 1.2 W), 3.7 W at 3 % THD; up to clipping the distortion is mostly second harmonic. The board keeps its layout: with the anode swinging to about 700 V the output transformers' ground pads lost their pour, so each gets a short ground stub, and one VL3 anode track moves clear of the socket's pin 6.

## [3.83.0] - 2026-10-20

### Fixed
- **Animate picks DC or AC by the node's voltage.** Each wire's dots now follow its node: where the DC voltage is at least the AC rms the violet DC dots flow, elsewhere the pale AC dots swing. The choice is made over the whole settled capture, so the mains, a power transformer's windings and a rectifier's anodes show AC (before, against a 1 kHz signal the 50 Hz mains barely moved in the one animated cycle and passed for DC). Ground wires still go by their current, and a filter capacitor on a DC rail, which passes only the ripple, shows AC.

## [3.82.0] - 2026-10-20

### Changed
- **Animate shows each wire's main current.** Each wire's dots now show only the part of its current that carries most of it. Where the DC is at least the AC (rms), violet dots flow steadily in the DC's direction, so a plate's supply lead or a cathode resistor shows its standing current instead of a small ripple; elsewhere the pale dots swing with the AC as before, as at a grid or through a coupling capacitor. The legend explains both.

## [3.81.0] - 2026-10-19

### Added
- **Capacitor voltage ratings in the bill of materials.** After a simulation the Rating / data column gives each capacitor the first standard voltage its makers build at or above 1.25 × the peak voltage across it (it runs at 80 % of its rating or less): electrolytics 6.3, 10, 16, 25, 35, 50, 63, 100, 160, 200, 250, 350, 400, 450, 500, 550 V; film and ceramic 50, 63, 100, 160, 200, 250, 400, 630 V, 1, 1.25, 1.6, 2, 3 kV. Above 550 V an electrolytic line asks for a series string of 450 V parts. Capacitors of one value that need different ratings get lines of their own, in the panel and in every export.
- **Release from GitHub's website.** *Actions → Release → Run workflow* on main releases `package.json`'s version (or the version typed in): the same tests and package as a pushed tag, then it tags main itself and publishes the release. Pushing a tag works as before.

## [3.80.0] - 2026-10-19

### Changed
- **The engine uses every processor core.** The CAD keeps one simulation worker per core (all of them, as the browser reports), loaded once and shared by every calculation, instead of a new worker per run. The live simulation, the power-on transient and the Bode sweep run side by side on cores of their own; tolerance runs fill all the cores (before: one per core less one, at most 8), and a simulation started meanwhile still begins at once beside them. The Bode plotter's sweep is cut into pieces of its frequency range that run on all the cores at once and are joined point for point, so its curves are exactly what one worker computed. One steady-state run steps through time, each step built on the one before, so it stays on one core.

## [3.79.0] - 2026-10-19

### Changed
- **Tolerance runs use several cores.** The runs go to one simulation worker per core (less one for the page, up to 8) instead of one after another, so a slow circuit's runs finish several times sooner: the stereo Gubin example's 10 runs took 50 s, now 22 s on a 4-core computer (3 workers). All runs are drawn before any starts, so a seed gives the same table as before.

## [3.78.0] - 2026-10-19

### Changed
- **One DC supply for B+ and bias.** The palette's *B+ supply*, *Bias supply* and *Low-voltage supply* are now a single *DC supply* (300 V by default). Its inspector has a *Polarity* switch, positive (the + pin is the rail) or negative (the - pin is the bias rail, the + pin to ground), and the *Voltage* field shows the size of the voltage; typing a minus sign still makes it negative. Circuits saved before open unchanged: a supply saved at −20 V shows as Negative, 20 V.

## [3.77.0] - 2026-10-19

### Added
- **Current source** (*Sources → DC supplies*): a constant DC current with a parallel output resistance (10 mA and 10 MΩ by default), drawn as a circle with the arrow of the current. A quick stand-in for a transistor or MOSFET current source as a plate load, a long-tail or cathode sink. The inspector reads the voltage across it and its dissipation, and warns when it is driving current uphill (delivering power, which a real transistor source cannot). It simulates in DC, transient and AC analysis (open circuit), exports to SPICE as an `I` element, goes to the BOM with the bench parts and to the board as a two-pin terminal.
- *Low-voltage supply* (12 V) in the palette, for transistor and LED rails.

### Changed
- **The Sources group is organized**: *DC supplies* (B+, bias, low-voltage, current source) and *AC sources* (signal generator, AC mains) under their own headings. Ground and the sheet connector, which are not sources, moved to a new *Ground & connectors* group.
- The signal generator's inspector is in three sections, *Signal* (waveform, frequency, phase), *Level* (Vpk, Vrms, dBV, DC offset) and *Output* (output impedance). Inspector fields can now carry a heading (`kind: "heading"` in `cad-components.js`).
- The DC supply and the signal generator explain their pins in the inspector; the DC supply says whether it is an ideal regulated rail or sags by its internal resistance.

## [3.76.0] - 2026-10-18

### Added
- **Base and emitter resistance (RB, RE) in the transistor model**, set for the 2N3055 / MJ2955, TIP41C / TIP42C and MJL21194 / MJL21193 from their datasheets' VBE(on) maxima: VBE now rises with the current as a real power transistor's does (2N3055: 1.05 V at 4 A, was 0.71 V), so emitter-follower output stages and their bias show the drop they have on the bench. The junctions sit on inner nodes behind the resistances; VBE, VCE and the dissipation in the inspector, the checks and the BOM are read at the pins.

## [3.75.0] - 2026-10-18

### Added
- **Tolerance runs (Monte Carlo).** *View ▾ → Tolerance runs* opens a *Tolerance* tab under the sheet that simulates the circuit as drawn and then once per run with every resistor, pot and capacitor at a random value within its tolerance and every tube drawing more or less current than its model (R ±5 %, C ±20 %, tubes ±20 % by default; normally distributed with the tolerance as 2σ, seeded). For each tube's Ia, Va and Pa, each transistor's current and dissipation, each speaker's output and each scope channel's AC it shows the nominal value, min, mean, max and spread, and how many runs took the part over its rating (`cad-tolerance.js`).

## [3.74.0] - 2026-10-18

### Added
- **Germanium transistors in the parts list.** Semiconductors → Transistors has *PNP, germanium* (AC128), *NPN, germanium* (AC127) and *PNP, germanium (USSR)* (MP39B). Until now the 20 germanium parts were only reachable through the search or a transistor's Type list.
- **Silicon and Germanium headings in a transistor's Type list**, so the germanium parts no longer hide among the silicon ones. The search finds the silicon ones by "silicon" too.
- A catalog transistor in the parts list (MJE340, AC128 …) shows once in the search, not twice.

## [3.73.0] - 2026-10-18

### Added
- **The version under the name** in the CAD's toolbar (*v3.73.0*; *dev* when run from the source), so a screenshot or a bug report shows which release it came from.

## [3.72.0] - 2026-10-18

### Added
- **Edit ▾ menu and a right-click menu on the sheet.** The right mouse button on a part or wire selects it (unless it already is) and offers Rotate, Mirror, Duplicate, Delete, Copy and Paste; on empty sheet Paste, Select all, Fit, Undo and Redo. Edit ▾ has all of them plus Renumber designations. A right-click while placing or wiring still cancels it. Rotate, Mirror and Delete left the toolbar to make room; they are also in the part's inspector, as before.
- **Checks tab** next to the bill of materials in the panel under the sheet (View ▾ → Checks): the inspector's Checks list, wider, with the number of problems on its tab.
- **The inspector on narrow windows** (900 px and below), where it used to be hidden: a drawer over the right of the sheet that slides in when something is selected and out when the selection is cleared; the toolbar's *Inspector* button shows or hides it.

### Changed
- **Each part's inspector comes from the part library.** Its live readout, its line of text and its panel (the loudspeaker's impedance plot, the scope's Open in buttons) are defined with the part in `cad-components.js`; the inspector shows exactly what it did before.
- **The CAD's bill of materials and its runs for the instrument windows** (power-on transient, Bode) are in their own files, `cad-bom.js` and `cad-analysis.js`.
- **One table of commands in the CAD.** Its keyboard shortcuts, the toolbar and View-menu buttons that do the same and the help's *Keyboard* list now come from one table (`ui-kit.js`), so a new feature is one entry and the help lists every shortcut by itself. The keys are unchanged; the help now has one row per shortcut (Ctrl+Shift+S, Ctrl+O and Esc were in shared rows before).
- **Shared menus and styles.** The CAD and the Board window use one implementation of the toolbar menus (the Board's menu buttons now also tell screen readers whether they are open); the rules every window repeated (buttons, drop-downs, page reset) are in one stylesheet, `ui.css`. Nothing looks different.

## [3.71.1] - 2026-10-18

### Changed
- **BOM Sim. max, worked out when each simulation finishes**, whether the BOM is open or not, and kept until the next one: an edit no longer shows the new part value with the old run's voltages (a resistor changed from 330 to 470 Ω showed 2.59 W, neither run's figure). The BOM's line says when a new simulation is on its way.
- **Sim. max for every kind of part:** loudspeakers (power), chokes (DC current), output transformers (primary DC current, against the rating of a catalog part), power transformers (HT DC current against the rating), pots (power in both halves), diodes (PIV, average and peak current, against the 1N4007 / UF4007 / 1N4148 ratings), tubes (the most-used of their ratings: Pa, Pg2, Ik, Vhk, the rectifier's currents and PIV).

## [3.70.0] - 2026-10-18

### Added
- **∿ Animate** (toolbar): one cycle of the signal, slowed to 3 s, on the schematic. Dots run along each wire with its AC current, reversing each half cycle (brighter: more current); each node's wires turn orange as it swings above its DC level and blue below, so a stage's inversion, the signal current returning through the supply and through bypass capacitors can be seen. Every wire and node is scaled to its own peak. A time line shows the moment in the cycle; the legend explains the marks.
- The simulator records every part's terminal currents at 120 instants over one signal period for it (a capacitor's as C·dV/dt).

## [3.69.0] - 2026-10-18

### Removed
- **The bias finder.** No more violet marking of the parts that set each tube's bias, no *Bias target* / *Measured on the amp* fields on tubes, no "→ 680Ω" values by the parts or *Use …* buttons, and no *View ▾ → Bias markers*: it was more confusing than useful. Circuits saved with bias targets open as before; the targets are ignored. What stays is the check that needs it: whether a tube is cathode or fixed biased, for the largest grid resistor its datasheet allows.

## [3.68.2] - 2026-10-18

### Changed
- **Gubin example takes a phone's line output.** An iPhone's USB-C to 3.5 mm adapter at full volume gives −5.6 dBV (0.525 Vrms); with the 6.2 kΩ feedback resistors that drove the 6P14P's grid past its bias (grid current, then cut-off): 14 % THD, the output no longer a sine. R11 and R12 are now 1.5 kΩ: about 9 dB of feedback instead of 4, gain 3.2 instead of 5.9, 0.07 % THD at −5.6 dBV, clipping (3 % THD) only from −3 dBV, response 6.7 Hz – 150 kHz (1 dB rise at 12 Hz). The generators are set to −5.6 dBV. The board is unchanged.

## [3.68.1] - 2026-10-17

### Fixed
- **Gubin example: the 5Ц4С within its peak anode current.** With 100 Ω anode resistors (R1, R2) each anode pulled 405 mA while the 6.8 µF reservoir charged, over the tube's 375 mA (datasheet: 125 mA average, 375 mA peak per anode). 180 Ω brings it to 359 mA; B+ 357 V instead of 372 V, output about 2 % lower. The board is unchanged (the same 5 W resistors).

## [3.68.0] - 2026-10-17

### Added
- **Plated mounting holes.** A mounting hole is not plated (as before) or plated: a copper ring on both sides (Ø 6 mm round an M3 hole unless set), bare of solder mask, in the plated drill file. It may take a net, GND for a grounded chassis screw, which a pour of that net joins; the check reports one its net does not reach, and a ring too thin for its hole. Set in the hole's inspector (Plating, Ring Ø, Net).

### Changed
- **Gerber export, checked by reading the files back with an independent Gerber library (gerbonara):**
  - X2 aperture functions on copper (ComponentPad, ViaPad, Conductor, WasherPad, NonConductor) and the profile, `TF.Part` and `TF.SameCoordinates`; a pad and a via of one size get their own apertures.
  - Excellon tools marked ComponentDrill, ViaDrill or MechanicalDrill.
  - The silkscreen is cut to the board outline and kept 0.1 mm off every pad, hole and bare via, as the board maker would otherwise clip it; a reference that would run off the board's top edge goes under its part instead (on the screen too).
  - Comments and attribute values are plain ASCII (Cyrillic transliterated, × as x).
  - The README gives the board's real track widths, not just the design minimum.

## [3.67.0] - 2026-10-17

### Added
- **Example: Gubin stereo amplifier with a 5Ц4С supply** (GUB-245-01, three sheets: supply and two 6N23P-EV + 6P14P channels), **with its board**: 230 × 130 mm, two layers, the supply on the left, the 6P14P output stages in the middle and the shared 6N23P with the inputs on the right, the channels mirrored; 41 parts, every connection routed, a ground pour on the bottom, eight mounting holes (one by each socket), and no rule violations at IPC-2221B B2 clearances (up to 3.26 mm on the 6P14P anodes, which swing to 651 V at full drive). The transformers and the choke are wired to pads.
- **Rectifier peak anode current** is checked against the tube's rating (5Ц4С 375 mA, 5Ц3С 750 mA, 6Ц4П 300 mA …), from the settled cycles: the current a capacitor-input filter pulls while the reservoir capacitor charges.

- **Board DRC: a mounting hole under a part.** A hole needs the board clear of parts round it for the screw head, washer and standoff (Ø 7 mm for an M3 hole); a part over that area is reported (Courtyard).

### Fixed
- **5Ц4С rectified current rating: 125 mA, not 62 mA.** The book's 62 mA is per anode (its own test passes 122 mA at 500 V into 4.7 kΩ). The checks compared the tube's total with it and reported a 5Ц4С at 115 mA as 186 % overloaded.

## [3.66.0] - 2026-10-17

### Added
- **Legend on the schematic.** A key in the bottom-left corner of the sheet says what the marks mean: the cyan glow (a wire carrying signal, AC at least 1 % of its DC), the yellow DC voltage, the cyan ~Vrms AC, the violet DC current. It lists only the marks that are showing; *View ▾ → Legend* hides it, and the browser remembers.

## [3.65.0] - 2026-10-17

### Added
- **Germanium leakage.** Every germanium transistor carries its typical collector-base leakage ICBO at 25 °C (a third of the datasheet maximum: AC128 4 µA, MP39B 5 µA, AD149 100 µA, P213B 300 µA). It flows from collector to base and the transistor amplifies it to about (hFE + 1)·ICBO, as in the real part, so fixed-bias stages sit where germanium ones do. The inspector shows the leakage and warns when it is half of IC or more.
- **Transistor temperature.** A *Temperature* field (°C, 25 by default) on every bipolar transistor. IS scales as SPICE does with the band gap (0.67 eV germanium, 1.11 eV silicon): VBE falls about 2 mV/°C; hFE rises as (T/T0)^1.5; germanium leakage doubles every 10 °C. An AC128 on fixed bias (1.5 MΩ, 4.7 kΩ, −9 V) sits at VCE 5.2 V at 0 °C, 2.9 V at 25 °C and is saturated by 45 °C. At 25 °C every model is exactly as before.
- **SPICE export** writes EG, XTI, XTB and TNOM in the transistor models, `temp=` on a part away from 25 °C, and the germanium leakage as a B source.

### Changed
- **The tools show the aerocat.tech icon** in the browser tab, bundled with the tool (they declared none, so the browser showed a stray one).

## [3.64.0] - 2026-10-17

### Added
- **20 germanium transistors.** USSR: MP39B, MP40A, MP41A, MP42B, MP25B, MP26B, MP38A (NPN), GT402G/GT404G, P213B. Western: AC127/AC128, AC187/AC188, OC71, NKT275, 2N404, AD149, AD161/AD162. Each has a Gummel-Poon model: VBE about 0.2 V at 1 mA, hFE inside the datasheet's range (tested at its test current), the slow transit frequency as base-emitter capacitance. USSR types are written in Latin letters with the Cyrillic name in the description, so a search for "МП39" finds them.
- **Board footprints for germanium cans:** TO-1, TO-5 and the USSR MP flanged can, with 3D bodies. P213B and AD149 (TO-3) and AD161/AD162 go on wires, for a chassis heatsink.

## [3.63.0] - 2026-10-17

### Added
- **AC marked apart from DC on the schematic.** With *View ▾ → Voltages* on, a net's sticker shows its DC in yellow and its AC in cyan as `~20.1Vrms` (`162V ~20.1Vrms` on a plate; `~353mVrms` alone on an input or after a coupling capacitor). The wires that carry the signal (AC at least 1 % of the DC) glow cyan, so the signal path stands out from supply and bias nets; a rail's ripple is shown in its sticker without the glow. The status bar's wire readout gives the AC in Vrms as well as Vpp.

## [3.62.2] - 2026-10-17

### Fixed
- **Spectrum analyzer: Auto span now marks all 10 harmonics.** Harmonics weaker than the bottom of the screen (often H6–H10 of a triode stage at 10 dB/div) used to vanish from the plot. They now get a short dim stub at the floor labelled "H7↓", so every harmonic's place is shown; the levels are in the harmonic table.

## [3.62.1] - 2026-10-17

### Fixed
- **A flaky browser test.** "Marker B reads H2 as the harmonic table" failed once in CI (−28.69 against −27.7 dBc).
  - **Cause:** the test before it switches the generator to a 100 kΩ source and back, and waited only for the CAD to finish. The analyzer, a background tab, drew the last run a moment later, so the marker read the 100 kΩ run's spectrum: H2 −28.7 dBc, with less swing because of the Miller roll-off. The table read the 50 Ω run's.
  - **Fix:** each result now carries its run number (`seq`). The test waits until the scope and the analyzer show the CAD's latest run, then reads the marker and the table from one drawing.
  - The app itself was right throughout: the analyzer always ends up showing the latest run.

## [3.62.0] - 2026-10-17

### Added
- **Board editor comfort:**
  - **Pointer card:** rest the pointer on a pad, part, track or via to see its net, class, voltage and current. While routing, the card follows the pointer with the net, width, layer, length so far and any clearance problem.
  - **W while routing** steps the track width: the class's, signal, power, the minimum, or what the net's current asks. Corners already placed keep their width.
  - **Right-click menu** for what is under the pointer:
    - a part: turn, flip side, lock, zoom to it, route from the pad or highlight its net;
    - a track: select all of it, width presets, other layer, lock, delete;
    - a pour: add a corner here, round the parts, over the whole board;
    - empty board: a via, hole or text right there, Fit.

    Right-drag still pans.
  - **Zoom:** a zoom bar (− % + ⌖), <kbd>+</kbd> / <kbd>−</kbd>, and <kbd>Z</kbd> to zoom to the selection or the highlighted net.
  - **Find** (<kbd>Ctrl</kbd>+<kbd>F</kbd>) filters the parts and nets. An exact reference comes first, and Enter selects and shows the first match.
  - **Side panels** hide with <kbd>\\</kbd> or *View ▾ → Side panels*.
  - The checks and the layers are sections that fold away and stay folded. Long check lists are grouped by kind.
  - The part under the pointer is outlined, and the cursor shows it can be moved. Tool buttons show their keys on wide screens.

### Changed
- Part values sit inside the part when they fit and are left out wherever they would cover a reference or another value. Before, they printed over neighbouring references.
- The parts list shows each part's value, with the footprint in its tooltip. The footprint list in the inspector is full width, so the names are readable.

## [3.61.0] - 2026-10-17

### Added
- **Star grounding** (*Design rules… → Ground scheme: Star point*).
  - A star terminal **XG1** (a plated M3 or M4 hole for a solder lug) joins every ground return.
  - Each part with a ground pad belongs to a return, worked out from the circuit:
    - *Supply*: sources, rectifiers, reservoir and filter capacitors;
    - *Output*: power valves, the output transformer's secondary, the speaker;
    - *Input*: the input jack;
    - otherwise the small-signal stage it serves (*VL1*: its cathode resistor, bypass and grid leak).

    A part's inspector shows its return and can move it to another.
  - The ratsnest runs each return to XG1 on its own.
  - The check reports ground copper that joins two returns anywhere else.
- **Teardrops** where tracks meet round pads and vias: on by default, and in the Gerbers, PDFs and SVG. One is left out where it would break a clearance, and pours keep clear of them.

### Changed
- **Place all on the board** puts each part where it sits in the schematic. Big parts go first, and each takes the free spot nearest its place. Electrolytics keep 10 mm from hot parts. The input ends up on the left and the output on the right, as on the sheet; before, parts were packed in rows in alphabetical order.
- **Output and power transformers and filter chokes** get wire pads by default, since they sit on the chassis. The board-mount EI footprint stays an option.
- **Net names say what a net is**: `B+` (`B+1`, `B+2` … by voltage), `+12V`, `VL1.1-A`, `VL2-G1`, `VL1.2-K`, `OUT`, `IN`, otherwise the parts it joins (`R8_C3`) instead of `Net-(R8-2)`. A board saved with the old names (its net classes, pours, stitching vias) moves over by itself.

## [3.60.0] - 2026-10-17

### Added
- **Heaters on the board.** Every indirectly heated valve's heater pins get copper:
  - one pair of heater nets per heater voltage (`HTR6.3_A`, `HTR6.3_B`), fed from a heater-supply connector **XH1** that carries the sum of the heater currents, so the current check sizes the heater tracks;
  - 12AX7-type valves at 6.3 V (pins 4 + 5 against 9) or, if chosen, 12.6 V (4 to 5);
  - a raised heater gets its own supply at its DC potential, and a heater joined to its cathode (GZ34) gets a winding of its own;
  - directly heated valves are left alone, since their filament is the cathode;
  - internal shield pins (6N23P pin 9) go to GND.

  Before, heater pins had no net at all, so a board could pass every check with no heater wiring. *Design rules…* can turn this off.
- **Clearance by voltage (IPC-2221B).** Two nets keep the gap table 6-1 asks for the largest voltage between them: B2 bare board by default, or B4, A6, or off.
  - The voltage comes from the simulated DC levels and the signal swing.
  - An output transformer's anode end counts at twice its DC level, its full-drive swing.
  - Routing, pours and the check all use it, and mounting holes count as chassis.
  - The net table shows each net's clearance to GND. A 375 V B+ next to ground now needs 2.5 mm instead of 2 mm.
- **Valve layout checks** (warnings, distances in the rules):
  - a grid stopper more than 10 mm from its grid pin;
  - a grid track running alongside an anode track (oscillation) or a heater track (hum);
  - an electrolytic near a power valve, a rectifier or a resistor dissipating 1 W or more;
  - a valve socket with no mounting hole within 40 mm.
- **Pours are shapes you edit.**
  - Drag the **+** in the middle of an edge to add a corner, and double-click a corner (or drop it onto its neighbour) to remove it.
  - Drag inside a selected pour to move it, and the copper refills as you drag.
  - *Round the parts* outlines every part on the board, and *+ GND pour round these parts* does the same for a selection.
  - The *GND plane* button now makes a rectangle with four corners to drag.
  - Pours are cut to the board outline, round corners included, instead of being squashed into a rectangle.

### Changed
- **Board toolbar on one row** down to 1280 px:
  - the tools are a joined group;
  - grid style, axes, the drawing sheet, Lock sheet and 3D moved into **View ▾**;
  - Board setup and Design rules moved into **Board ▾**.
- The status bar turns green only when the board is finished. Warnings show in amber, and an unrouted board is grey.

### Fixed
- The "High voltage" clearance hint quoted 0.6 mm at 300 V from IPC-2221; table B2 asks 1.25 mm.

## [3.59.0] - 2026-10-17

### Added
- **Hints on hover.** Every inspector field, every readout, and every instrument setting has a short explanation, with its formula where one helps. This covers the Koren coefficients and the board rules, in all windows. Labels with a hint are underlined with dots; the hint shows after a quarter second. Palette parts say what they model.
- **The manual** (`help.html`; *Windows ▾ → Manual*, the help dialog, or **?** in each instrument). It has 18 chapters, a contents list that follows your scrolling, and search. It covers:
  - a ten-minute first amplifier;
  - every toolbar control;
  - drawing and the drawing standards;
  - a reference for every part and field;
  - a sortable table of all 99 tubes, with their ratings and capacitances;
  - simulation, the readouts glossary, checks and ratings, and the bias finder;
  - every instrument, and the board layout;
  - files, and the keyboard shortcuts;
  - a design cookbook: preamp, single-ended, push-pull, power supply, feedback;
  - the engine's equations, accuracy and limits, and troubleshooting.

  The parts reference and the glossary are built from the same texts as the hints, so the two always agree.

### Changed
- **Toolbar on one row.** Down to 1000 px wide, the editor's toolbar fits on one row; before, it wrapped onto two rows below about 1500 px.
  - *Voltages*, *Currents*, *Bias markers* and the *Bill of materials* moved into a **View ▾** menu with ticks. The menu stays open while you tick.
  - The five window buttons moved into a **Windows ▾** menu.
  - *Select | Wire*, the zoom controls and *Live | ▶ Simulate* are joined button groups.
  - *Live* has an on/off lamp, so it no longer looks like the selected tool.
  - *Simulate* is the primary button.
- In a scope's inspector, the three "Open … ↗" buttons became one row: *Oscilloscope ↗ · Spectrum ↗ · Bode ↗*.
- The inspector's Rotate / Mirror / Delete buttons use the toolbar's icons.
- A value's share of its rating ("64% of 2.2W") now goes on a second, quieter line, so long rows no longer wrap mid-number.

### Fixed
- The toolbar's HTML had a doubled File-menu container.

## [3.58.0] - 2026-10-17

### Added
- **Bode plotter.** A new instrument window (*Bode ↗*, or *Open Bode plotter* in a scope's inspector) shows gain and phase from 1 Hz to 1 MHz at a scope's channels, or between them. It lists:
  - gain and phase at 1 kHz;
  - the −3 dB points;
  - the level at 20 Hz and 20 kHz;
  - any resonant peak.

  It has markers and frequency zoom.
- **AC analysis in the engine** (`acSweep`): the small-signal response, linearized at the idle operating point. For a mains-fed amplifier that is its averaged steady state.
- **Tube interelectrode capacitances** from the datasheets, or a Soviet tube's Western analog, else typical values. The Miller effect now sets a stage's high-frequency corner in every simulation.

## [3.57.0] - 2026-10-17

### Added
- **More tube ratings checked.** Besides Pa and Va, the checks and each tube's inspector now cover:
  - screen dissipation (Pg2, averaged over the signal cycle) and screen voltage;
  - cathode current;
  - heater-to-cathode voltage, against the rating for each direction, with the heater grounded or at the tube's new *Heater DC potential*;
  - the grid circuit resistance against the largest allowed with cathode or with fixed bias;
  - a rectifier's rectified current and peak inverse voltage.

  Soviet tubes take their ratings from Katsnelson & Larionov; Western tubes from their datasheets. The curve tracer lists Pg2, Vhk and Rg max with the other ratings.

## [3.56.1] - 2026-10-16

### Changed
- **Bias finder: an anode current target starts from the simulated current.** Choosing "Anode current" as a tube's bias target fills in the current the stage draws now (two digits), so it suits a 12AX7 or an EL34 alike; edit it from there. With the field empty, the hint shows the present current.

## [3.56.0] - 2026-10-16

### Changed
- **Bias finder: a measured tube is fitted by a grid shift.** The model's plate and screen currents are moved along the grid axis until it reads what you measured (grid conduction still starts at 0 V), instead of all its currents being scaled. The tube's inspector shows the shift in volts. The pot check against weaker and stronger tubes still uses 30 % less or more current.
- **Pentode model: the currents fade in below 2 V on the screen**, smoothly to zero at 0 V. With the grid above the cathode, Koren's terms jumped from zero to a finite current as the screen passed 0 V; a cold start of a mains-fed circuit with a positive grid shift stalled on that jump ("Transient did not converge"). Above 2 V nothing changes; the exported SPICE models carry the same fade (a test compares them with the engine).


## [3.55.0] - 2026-10-16

### Added
- **Bias finder: a target as a share of Pa max.** *Bias target* in the tube's inspector is an anode current or a share of Pa max (70 % to start), solved on the idle anode dissipation Va·Ia. A target above Pa max, or a bias that leaves the anode above it at idle, is flagged in the inspector and on the status line, as is a target the part cannot reach.
- **Bias finder: measure what the amp lets you measure.** *Measured on the amp* takes the anode current, the cathode current, or the voltage across any resistor on the cathode (a 1 Ω sense resistor, or Rk). The tube's inspector now also gives the cathode current and the anode dissipation at the bias found.
- **Bias pots: range, spread and mid-travel.** The pot's inspector gives the anode current over its whole travel, whether the travel still covers a tube with 30 % less or more emission, and the divider resistor that puts the target at mid-travel, with a button that puts both in.

### Changed
- **The bias finder solves all parts together** (Newton's method with Broyden updates, the first Jacobian by one simulation per part). Bias parts that pull on each other converge now: two bias pots on one bias winding, as in a stereo fixed-bias amp, went round in circles before.
- Circuits saved with 3.54 keep their target and measured anode current.


## [3.54.0] - 2026-10-16

### Added
- **Bias finder: the resistor that sets each tube's bias, and the value that gives the anode current you want.** After every simulation the part that sets a tube's bias is drawn in violet. That is the cathode resistor for cathode bias (also a split cathode resistor's upper part, a cathodyne's bias resistor, or one resistor shared by a pair), or the pot or divider resistor that feeds a fixed-bias line. Give the tube a *Target anode current* in its inspector and a worker of its own simulates again with the signal off until the tube draws it. The value appears by the part ("→ 680Ω", a pot's "→ 65%"), rounded to E24 and checked by one more simulation, with the power it will dissipate. *Use 680 Ω* in the part's inspector puts it in. The *Bias* button in the toolbar hides the marking, and exports never show it.
- **Measured anode current.** Enter what your real tube draws in the circuit as drawn, and the model's emission is fitted to it first: the value found is for that tube. The engine's tube elements take an `iScale` factor for this.


## [3.53.0] - 2026-10-13

### Added
- **Power transistors for amplifier output stages, with their models**, as complementary pairs:
  - bipolar drivers 2SD669A/2SB649A, 2SC4793/2SA1837, MJE15032/MJE15033, TIP41C/TIP42C;
  - bipolar outputs 2SC5200/2SA1943, MJL3281A/MJL1302A, MJL21194/MJL21193, and in TO-3 MJ15003/MJ15004, MJ15024/MJ15025, 2N3055/MJ2955;
  - MOSFETs IRFP240/IRFP9240, IRFP250, IRFP460, and the laterals 2SK1058/2SJ162 and ECX10N20/ECX10P20.
  The models are fitted to the datasheets: hFE and its fall at high current (a test checks each part's hFE inside its datasheet range at the datasheet's own test point), VBE(on), output capacitance; for MOSFETs threshold and gfs (laterals: about 3 A at 4–5 V). The bipolar model has no emitter or base resistance, so VBE at several amperes reads somewhat low.
- **Board footprints TO-3P and TO-264** (5.45 mm pitch, larger pads), with 3D bodies; each new part gets its package and pinout (B-C-E for the TO-264 and TO-220 pairs, G-S-D for the Hitachi laterals). TO-3 parts default to three wire pads: the can is the collector and sits on the chassis heatsink.

## [3.52.1] - 2026-10-13

### Fixed
- **The status line and its progress bar no longer flicker when two simulations run at once.** A steady-state run and the oscilloscope's power-on transient each wrote their own progress to the CAD's status line in turn, so the text and the bar jumped between the two (and the oscilloscope's status, which mirrors it, with them). Both now share one line ("Simulating until settled: 40 % · Power-on transient, first 1 s: 25 %") with one bar for the lower readiness; when one finishes, the other carries on alone.

## [3.52.0] - 2026-10-13

### Changed
- **Simulation is several times faster: the steady state is found by shooting, and the matrix solves are sparse.** The 10-tube stereo EL84 amplifier settles in 1.6 s in the browser (13 s in 3.51.0, 36 s before it); two of them in one circuit in 4.7 s in Node (29 s).
  - **Shooting.** The steady state is the state that one period maps onto itself; Newton's method (Newton–GMRES on the one-period map, each direction one simulated period; Levenberg–Marquardt damping) finds it in a few dozen periods where repeating periods took hundreds (10-tube amplifier: 42 periods, was 128). Each part of the state is weighed by its size over a period. The old settling (vector extrapolation) remains as the fallback. That extrapolation's result swung with rounding (the same circuit took 128 or 230 periods); shooting does not.
  - **Sparse solver.** The engine stamps into a sparse matrix and solves with a sparse LU (Gilbert–Peierls left-looking, minimum-degree column order on the pattern seen, partial pivoting). Its numeric part is the WebAssembly kernel now (`wasm/solver.ts` → `sim-solver.wasm`), bit for bit the same as its JavaScript fallback. Work grows about linearly with the circuit, not with its cube.
  - **Live mode** (while editing) now settles the 10-tube amplifier within its 2.5 s, which it never did.
- Results agree with 3.51.0 to within 0.1 % (the largest difference: 0.03 V on a 340 V node); all 76 reference comparisons pass.
- When the settling hands over to the full-resolution steps, Gear-2's previous step is interpolated along the last coarse step instead of restarting with a backward-Euler step.

## [3.51.0] - 2026-10-13

### Changed
- **The simulator's linear solver runs as WebAssembly: about 2.7 times faster on a big circuit.** The dense LU solve on every Newton iteration took about three quarters of a run's time. It is now `wasm/solver.ts` (AssemblyScript), built into `sim-solver.wasm` by `npm run build:wasm`, which the simulation worker loads. Same steps in the same order, row updates two elements at a time with SIMD, so results are bit for bit the same as before. The 10-tube stereo EL84 amplifier settles in 13 s instead of 36 s. Where WebAssembly SIMD is missing, or the file does not load, the JavaScript solver does the work as before. CI checks that the committed `.wasm` is the one its source builds.

## [3.50.0] - 2026-10-13

### Added
- **The open file's name in the toolbar**, next to the logo, and in the browser tab's title. A yellow • marks changes not saved yet (the board's too, since it is saved with the circuit); it goes when the file is saved, or when the circuit is back as it was. A new circuit or an example reads "Untitled". The name and the mark come back after a reload.

## [3.49.0] - 2026-10-13

### Changed
- **Sheet connectors: shorter zone references.** The zones where a connector's partners lie are written one row letter per group with its columns after it: "B2, A3, A5, B5, D2, E2, D3, D5, E5, B8" becomes "A3,5 B2,5,8 D2,3,5 E2,5" (on several sheets: "1/A3,5 2/C1,4").
- **Supply rails show no zone list.** A connector name used five times or more (B+, a filtered rail, a bias line) reads as a rail; listing every other place it is used on every one of its connectors only cluttered the drawing. Hovering a connector shows all its partners' zones in the status bar.

## [3.48.3] - 2026-10-13

### Fixed
- **Board Design: a route can go on from its own via.** After V (via, other layer), the next segment was refused as "too close to a via on no net": the new via is not joined to its net until the route ends, so the check took it for foreign copper. The route now ignores its own vias.
- **Board Design: Esc right after V removes the unused via**, unless it already joins copper or a pour on the new layer (a via down to the ground plane stays). Before, it stayed on the board, and when nothing had been routed yet it was not even in the undo history.
- **Board Design: a via that joins nothing, or copper on one layer only, is reported** by the design-rule check (as loose track ends already were).
- **Board Design: the first corner of a route no longer ends it on the route's own copper.** Clicking a corner over a track already joined to the start ended the route there, joining nothing. Later in the route such a click still ends it (a deliberate loop back onto the net).
- **Board Design: small electrolytics (Ø5 mm / 2 mm and Ø6.3 mm / 2.5 mm pitch) take 1.6 mm pads with a 0.8 mm drill**, as KiCad's CP_Radial do; the 1.8 mm pads left only 0.2 mm between them. The footprint test now asks every footprint for more than 0.2 mm between pads.

## [3.48.2] - 2026-10-13

### Fixed
- **Capacitors below 1 nF showed as "0F"**, on the schematic and on the board (a 100 pF compensation capacitor read 0F). The formatter's zero cut-off for solver round-off now applies only to other units, so picofarads (and small inductances) show their value.
- **Board Design: tracks into neighbouring pins of a small transistor.** Two 1 mm tracks ending in adjacent TO-92 pins are 0.27 mm apart where they enter the pads, so the router refused the second one and the check reported a clearance error, even though the pads themselves are only 0.22 mm apart. Now only the parts of the tracks outside their pads must keep the clearance; inside, the limit is the pads' own spacing. Tracks that leave adjacent pins side by side are still reported.

## [3.48.1] - 2026-10-13

### Fixed
- **Board Design: TO-92 transistors no longer short their own pins.** The footprint's round 1.4 mm pads sat on the 1.27 mm pin pitch, so neighbouring pads overlapped; a track to the base also joined the emitter and the check reported a short. The pads are now 1.05 × 1.5 mm ovals (as in KiCad's TO-92_Inline), 0.22 mm apart. The pitch leaves a 0.15 mm ring across the oval, so the annular-ring rule skips these pads. A unit test now checks that no footprint has touching pads.
- **Board Design: dragged parts land exactly on the grid** (no more positions like 41.910000000000004 mm in the inspector).

## [3.48.0] - 2026-10-13

### Fixed
- **Board Design: routed tracks join up where they should.**
  - **Pads off the grid.** Tracks used to get a small 45° jog next to pads
    off the 1.27 mm grid (tube sockets, 15 mm and 7.5 mm lead spacings).
    Corners now line up with the net's pads and vias when within half a grid
    step, so tracks run straight in.
  - **Starting on a track or via.** A route started on a track began at the
    nearest grid point, which could miss the track. It now starts on the
    track's centre line (or at its corner) or at the via's centre.
  - **Ending on a track or via.** A route ended only on a pad. A click on the
    net's own track or via now ends it there, on the track's centre line,
    where a straight or 45° line from the last corner meets it.
  - **Ctrl+Z while routing** takes back the last corner. It used to undo an
    earlier, finished track while the route stayed open.

### Added
- **Board Design: track ends follow a moved part** (drag, arrows, several at
  once), so its connections hold.
- **Board Design: the route bends the other way by itself** (diagonal first)
  when straight-first would come too close to something. <kbd>/</kbd>
  switches between the two by hand.

## [3.47.1] - 2026-10-13

### Fixed
- **Board Design: the board would not move on the sheet once it had a
  whole-board copper pour** (such as the GND plane). The pour's outline, 0.5 mm
  inside the edge, took the click. The board's edge now wins on the line and
  just outside it; the pour is picked a little further in.

## [3.47.0] - 2026-10-13

### Added
- **Board Design: move the board on the drawing sheet.** Drag the board's
  edge: the board slides over the sheet, which stays still and is locked.
  The board inspector shows the origin's position from the sheet's bottom-left
  corner, takes new X / Y values, and has *Centre on the sheet* to put the
  board back above the title block.

## [3.46.0] - 2026-10-13

### Added
- **Board Design: the drawing sheet's format on the toolbar:** auto, A4–A0
  landscape or portrait, or no sheet.
- **Board Design: Lock sheet.** A locked sheet keeps its format and its place
  when the board grows or shrinks; unlocked, it follows the board as before.
  A new format re-centres a locked sheet round the board, and it stays locked.

### Changed
- **Board Design: the origin is now the board's bottom-left corner, X to the
  right and Y up**, as in the Gerbers and the drill file. This applies to:
  - the status bar, the inspector's X / Y fields and Measure's Δy;
  - the axes, and the grid, which runs from the origin.

  The resize handle is now the top-right corner, so the origin and everything
  on the board stay put when the board is resized (in Setup… too). Saved
  boards open unchanged.

## [3.45.0] - 2026-10-12

### Added
- **Board Design: Measure sticks to the board.** Its ends snap to:
  - the centres of pads, vias and holes;
  - track corners and ends;
  - the board's corners, edge middles and centre;
  - pour and keep-out corners, texts and part origins;
  - failing those, the nearest point of a track, a hole's rim or the board
    edge.

  A marker shows the snap point and its name. The readout adds the angle and
  says what each end stuck to. <kbd>Shift</kbd>+click measures on the grid
  only.
- **Board Design: X / Y axes** through the board's origin, with a millimetre
  scale that stays at the screen edge when the origin is off screen
  (<kbd>A</kbd> or the Axes button).
- **Board Design: a screen grid** of lines, with every tenth line stronger.
  Dots or off are the other choices (<kbd>G</kbd> or the toolbar). The choice
  is kept in the browser.
- **Board Design: a drawing sheet** round the board, with the Circuit CAD's
  ISO 5457 frame, reference grid and ISO 7200 title block:
  - the title block's fields come from the schematic's first frame, with
    document type "PCB layout";
  - *Setup…* sets the size (Auto picks the smallest sheet that fits; A4–A0;
    None) and the orientation;
  - the status bar shows the pointer's grid zone (e.g. B3);
  - <kbd>Shift</kbd>+<kbd>F</kbd> fits the whole sheet.

## [3.44.0] - 2026-10-12

### Added
- **Mirror for the oscilloscope** (M, the toolbar button or the inspector's
  Mirror field). Its CH1, CH2 and COM inputs and their names move to the
  right-hand side, so the scope can sit left of what it measures. The screen
  stays upright and readable, and the scope still does not rotate.

## [3.43.0] - 2026-10-12

### Added
- **Example: Gubin's three-tube amplifier** (File → Examples), drawn from
  Igor Gubin's article on radionic.ru:
  - stereo single-ended, 6N23P-EV (one triode per channel) direct-coupled to
    6P14P;
  - the two-section pentode / triode switch;
  - feedback from the output transformer's secondary to the first cathode;
  - the +350 V and +275 V supply rails.

  Simulated into 4 Ω: 3.4 W at 1.9 % THD, 5 W at 10 %. Notes on the sheet
  give the supply, the output transformer's data, and how the simulation
  compares with the article's operating points.

## [3.42.0] - 2026-10-12

### Added
- **File → Examples**: the five circuits drawn from published sources and
  checked against them:
  - 12AX7 with a plate resistor vs a current source (Broskie);
  - 12AX7 stage with an IRF820 follower (GE data sheet);
  - the 10 W MOSFET amplifier;
  - the 2N3904 stages with RE unbypassed and bypassed (University of
    Washington).

  An example opens untitled, so *Save* asks for a new name, and Ctrl+Z
  brings back the previous circuit.

## [3.41.0] - 2026-10-12

### Added
- **Import SPICE model…** (a tube's inspector) adds any tube model as a tube
  of your own: Koren, Ayumi, Duncan, Reefman or a maker's library.
  - Paste the subcircuit or open the file; it runs as written, behavioural
    sources and all, with `.PARAM`, `.FUNC`, internal nodes (grid-current
    networks) and the usual functions.
  - Pin roles come from the model's comment, or from how it behaves; the
    dialog draws its curves with µ, gm and rp as you set them.
  - Each imported tube is "like" an existing one (socket, pinout, heater)
    with its own Pa and Va maximums.
  - It is kept in the browser and inside every circuit file that uses it;
    the curve tracer, the Board window and the SPICE netlist export know it.
  - Koren's published 12AX7 model reproduces the built-in Koren equations;
    imported models simulate about half as fast as the built-in ones.
- **Loudspeaker model:** the speaker can be a Thiele–Small driver (Re, Le,
  fs, Qms, Qes) instead of an ideal resistor, with typical guitar and hi-fi
  drivers to start from and its impedance and phase curve in the inspector.
  A speaker placed now starts as a typical 8 Ω 12″ guitar speaker; circuits
  saved before keep their resistor.

### Changed
- **Transient simulation uses Gear's second-order method (BDF2)** instead of
  backward Euler (which stays for a first step and for rescue sub-steps).
  - Backward Euler damped resonances: a loudspeaker's impedance peak came
    out 9 % low.
  - BDF2 keeps them at their true Q and still does not ring at a rectifier's
    switching.
  - The 76 comparisons with published circuits all still pass; an RC
    filter's gain now comes out at exactly 0.707.
- Output power into a speaker is now the average of voltage times current
  (true power into a reactive load).
- The tube dissipation warning uses the plate's average dissipation over the
  signal cycle when a signal runs, the figure that matters with a reactive
  load. Before, it used the DC operating point only.

## [3.40.0] - 2026-10-12

### Added
- **3D view of the board** (*3D* button, or <kbd>3</kbd>):
  - every part has a body: resistors and diodes with their leads, film,
    disc and electrolytic capacitors, transistors, LEDs, pots, valves in
    glass on their sockets, EI transformers and chokes, terminal blocks,
    jacks, switches;
  - the board's top and bottom faces carry the real copper, tinned pads,
    silkscreen and holes;
  - drag to turn, right-drag to move, wheel to zoom; Iso, Top, Bottom, Front
    and Side views; parts and valves can be hidden; *Save PNG*.
- **3D view of each part:** the inspector shows the selected part in 3D on a
  piece of board with its pads, turning slowly (drag to turn it), and
  follows a footprint change.
- **Export → 3D model (STEP)** (and *Export STEP* in the 3D view): STEP AP214
  of the board with its holes and every part, in colour, for a chassis in
  FreeCAD, KiCad or any mechanical CAD. Each body is a closed B-rep;
  OpenCascade reads every solid as valid, with its colour.

### Changed
- The Board window's title is shortened to "Board", and the status text
  shrinks, so the toolbar with its new 3D button stays on one row.

## [3.39.0] - 2026-10-09

### Added
- **Board Design — several things at once:**
  - box selection (left to right: what lies inside; right to left: what it
    touches), and Shift+click to add or remove;
  - drag any selected item to move them all;
  - R turns the group 90° about its middle (bottom-side parts turn the right
    way);
  - the arrow keys nudge (Shift: ten grid steps);
  - Align left / centre / right / top / middle / bottom, and Spread across /
    down, for the selected parts.
- **Locking** (L): locked parts, tracks, vias, texts, holes, pours and
  keep-outs cannot be dragged, nudged, turned or deleted, and show a
  padlock. The mounting holes from Board setup come locked.
- **Keep-out areas** (K): per layer, forbidding tracks, vias, copper pour and
  optionally parts. Routing refuses to enter them, pours leave them empty,
  and the check reports anything inside.
- **Track width for the current:**
  - the CAD sends each pin's DC current from the simulation, and the check
    reports tracks narrower than IPC-2221 asks (outer layer, the board's
    copper weight, an allowed warming set in the rules, 10 °C by default);
  - routing starts wide enough on its own;
  - the Nets tab and the track inspector show the current.
- More checks: overlapping parts (courtyards), silkscreen over pads and
  unconnected track ends (warnings).

### Changed
- Pours and keep-outs are picked by their outline, so a click inside a
  ground plane can start a selection box.
- The Board window's link back to the schematic is now "CAD ↗", so the
  toolbar fits on one row at 1600 px.

### Fixed
- Seven footprints had silkscreen over their own pads: TRIM-3296W, LED-3MM,
  TO-220 and TO-247 (the body is now drawn behind the pins, as on the real
  part), and JACK-3.5. A test now checks all 117 footprints.

## [3.38.0] - 2026-10-09

### Added
- **Gerber + drill files** for a board maker, as one ZIP:
  - copper, solder mask and silkscreen of both sides, and the outline
    (RS-274X with X2 attributes);
  - plated and non-plated Excellon drill files;
  - a README with the board's specification.

  Checked with an independent Gerber reader (pygerber).
- **Print set (PDF)**: assembly drawing, top and bottom copper at 1:1, and a
  drill map with its table. A 50 mm bar on each page checks the printer's
  scale.
- **Toner transfer (PDF)**: the top copper mirrored, the bottom copper
  unmirrored.
- **Copper pours** (*Pour* tool, *+ GND plane* for the whole bottom layer):
  - clearance by net class to everything else, the edge and mounting holes;
  - thermal reliefs on the pour's own pads;
  - islands removed;
  - real connectivity (the ratsnest counts what the pour reaches);
  - stitching vias take the pour's net;
  - corners can be dragged.
- **Nets** tab: class, connections left to route and track length per net.
  Click a net to highlight it (or press <kbd>`</kbd>).
- **Cross-probing** between the board and the schematic: selecting a part in
  one selects it in the other.
- **Live clearance while routing:** a halo shows the needed clearance. A
  segment that would come too close is refused (Shift+click places it
  anyway).
- **Track editing:**
  - drag a segment sideways and its neighbours keep their 45° directions;
  - <kbd>U</kbd> selects the whole connected track;
  - Shift+click adds tracks to the selection;
  - set the width of all selected tracks at once.
- Solder-mask rules: the opening around pads, and covered vias.
- Silkscreen and copper text use a stroke font, so the screen shows what the
  Gerbers contain (Ω and µ included).

### Changed
- A track entering a tube pin may pass that socket's other pins as closely as
  the pin itself does. The high-voltage clearance is otherwise impossible to
  meet between noval pins, which are 1.3 mm apart.

### Fixed
- The old "bottom copper, mirrored, for transfer" SVG had toner transfer the
  wrong way round. For toner transfer the top copper must be mirrored and the
  bottom copper not. The Toner transfer PDF does it right; the separate
  top/bottom copper SVGs are replaced by the PDFs.

## [3.37.0] - 2026-10-09

### Added
- **Through-hole footprints for every part** in Board Design. Before, the
  transformers, chokes, switches, speaker, mains, supplies and the signal
  generator only got wire pads. Now each part has a real footprint by
  default:
  - board-mount EI transformers and chokes, EI30–EI96, pins named as in the
    schematic;
  - toggle switches SPDT / DPDT;
  - screw terminals 5.08 mm and 7.5 mm (mains);
  - RCA, 3.5 mm and 6.35 mm jacks.
- More choices for the other parts: pots 9 and 24 mm, a 3296W trimmer,
  ceramic disc / silver mica and axial film capacitors, snap-in and axial
  electrolytics, DO-201 diodes, 3 mm LEDs, TO-247.
- Wire pads and screw terminals stay available for parts mounted on the
  chassis.

## [3.36.0] - 2026-10-09

### Added
- **Board Design** (PCB) window, opened with *Board ↗* in the CAD. It takes
  its parts and nets from the schematic and is saved inside the circuit file.
  - Through-hole footprints: axial resistors by power rating, film boxes,
    radial electrolytics, TO-92/18/126/220 with each part's pinout, LEDs,
    pots, tube sockets (B9A, B7G, Magnoval, octal, UX4) with dual-tube
    sections sharing one socket, and wire pads for chassis parts.
  - Placement with rotate and bottom side, *Place all on the board*, and an
    update banner when the schematic changes.
  - 45° routing on two copper layers with vias, ratsnest, net highlight.
  - Tools: Select, Route, Via, Text, Mounting hole, Measure; corner handle
    resizes the board.
  - **Design rules** window: clearances (separate high-voltage clearance),
    edge clearance, track widths, via and drill sizes, annular ring, which
    checks run, and **net classes** (Signal / Power / HV, automatic from the
    simulated DC voltage or set per net).
  - Live design-rule check: clearance (also to mounting holes), shorts,
    board edge, annular ring, drill, minimum and class track width,
    unplaced parts, pinouts to verify.
  - **Board setup** window: size, corner radius, mounting holes in the
    corners, board thickness and copper weight.
  - **Layers** panel: show, hide or solo each layer, pick the active copper
    layer, dim the inactive copper.
  - Export: board SVG at 1:1, top copper, mirrored bottom copper, board JSON.

## [3.35.1] - 2026-10-09

3.35.0 was tagged but never published: a timing-dependent test failed on the
release machine. 3.35.1 makes that test independent of timing and contains
the same changes:

### Added
- **Logarithmic frequency axis** in the spectrum analyzer (*Frequency axis*
  setting). Decade lines at 1…9 × 10ⁿ, with labels placed where they fit.
  Wheel zoom and dragging work in decades, and the frequency under the
  pointer stays put. Mains hum (50/100 Hz) and the harmonics are now
  readable in one view.
- **Progress on ▶ Simulate:** the button shows how far a run has got
  ("■ Stop · 48 %" for a full run, "▶ Simulate · 8 %" for a live one), with
  a bar along its bottom edge.

### Changed
- **A circuit with several sheets opens on sheet 1** instead of showing all
  sheets small. The Sheet list, or pressing F a second time, still shows
  them all.
- **Curve tracer:** the simulated load line is the last whole cycle of the
  signal, drawn thin with three direction arrows. Before, it showed every
  cycle of the capture, and with a rectified supply the ripple moved each
  one slightly, so they smeared into a thick band.
- **Oscilloscope:** an unconnected channel's settings are greyed out and
  its title says "not connected".

### Fixed
- Oscilloscope: the empty strip under the screen in steady state is gone.
  The hidden power-on overview had still taken its 50 px.

## [3.34.0] - 2026-10-09

### Added
- **One search box for every part** at the top of the palette. It finds
  part names, part numbers (2N3904, IRF540, 1N4742A, 125ESE, 373BX …),
  tubes (EL84, 6N2P, 300B …) and values: "47k" offers a 47 kΩ resistor or
  potentiometer, "100n" a 100 nF capacitor, "47u" a capacitor or
  electrolytic, "5H" a choke, "300V" a supply. Enter picks the first match,
  Esc clears the search.
- **Collapsible palette groups:** click a group title to fold it, and the
  browser remembers the state. Transformers, Semiconductors, Instruments,
  Document and Tubes start folded, so the palette fits a Full HD screen.
  The Tubes group lists the popular tubes, with *Show all 99 tubes*.
- **Help window** (F1, ? or the ? button): how-to and every keyboard
  shortcut. It replaces the long how-to text in the inspector.
- **Power summary** in the inspector when nothing is selected: output into
  the speakers, tube, transistor and resistor dissipation, and the power the
  DC supplies deliver.
- **Mirror button in the toolbar**, and drawn icons for undo, redo, rotate,
  mirror and delete in place of characters and emoji that looked different
  on every OS.

### Fixed
- **Safari:** every dropdown (tube type, model, sheet list, all scope and
  analyzer settings) showed white boxes with near-invisible text. The pages
  now draw their own dark dropdowns, the same in every browser.
- The Mirror field was blank for parts saved before Mirror existed. It now
  shows "No", and a dropdown whose saved value isn't in its list shows the
  default.
- The inspector's Rotate / Mirror / Delete buttons no longer overflow its
  default width.

## [3.33.0] - 2026-10-09

### Added
- **Resizable side panels in every window:** the CAD's parts palette and
  inspector, the curve tracer's tube list and readout, and the oscilloscope's
  and spectrum analyzer's control panels. Drag a panel's edge to resize it,
  or double-click the edge to reset it. Each window remembers its widths. A
  panel stops before the schematic or screen gets too narrow (360 px). On
  narrow screens, where the panels stack, the layout stays as before.
- **D** duplicates the selection, like Ctrl+D.

### Fixed
- **Keyboard shortcuts work in any keyboard layout.** With a Russian (or
  other non-Latin) layout active, R, M, W, V, F, B and the Ctrl shortcuts
  (Z, Y, S, O, C, V, D, A) did nothing, because they were matched on the
  typed character ("к" instead of "r"). They now go by the key's position,
  as printed on a US keyboard.

## [3.32.0] - 2026-10-09

### Added
- **Mirror (M) for every part that can be rotated:** resistors,
  capacitors, chokes, switches, transformers, tubes, sources, diodes,
  transistors and any part added later. Only the oscilloscope, the drawing
  frame and text notes can't be mirrored. Use the *M* key (also while
  placing), the *⇋ Mirror* button or the *Mirror* field in the inspector.
  Text inside a symbol (the switch's A/B, the generator's G) stays readable,
  and tube pin numbers and polarity marks move with their pins. A mirrored
  tube's designation moves above the control grid, which is now on the
  right.

## [3.31.0] - 2026-10-09

### Changed
- **Voltage and current stickers no longer cover anything.** Each sticker
  goes where it covers no text, no part symbol and no other sticker. The
  drawing records every text it prints (designations, values, pin numbers,
  connector names, notes, the title block), and the placement tries every
  wire of the net, or every segment of the current's run, at several points
  and on both sides. A sticker crosses a wire only when nothing else is
  free. When there is no free spot at all, it is left out: hovering the wire
  still shows its voltage and current. Placement is recomputed only when the
  circuit or the result changes, so panning and zooming stay fast.

### Added
- **Mirror (M)** for transistors and MOSFETs: flips the symbol left to
  right, so a part can take its base or gate from either side with the
  collector or drain up or down. It's also a field in the inspector. A
  complementary output pair can then be drawn without crossing wires.
- Parts: BC107 (NPN) and BC177 (PNP), and the IRF540 / IRF9540 power
  MOSFETs. MOSFET thresholds are the middle of each datasheet range, and Kp
  comes from its gfs (IRF540 2.2, IRF9540 1.75 A/V²).

## [3.30.0] - 2026-10-09

### Added
- **Scale labels on the oscilloscope screen.** The time axis runs below the
  graticule: time from the trigger point in steady state, time after
  power-on in the power-on view. CH1's volts are on the left and CH2's on
  the right, each with its own volts/div and offset. In AC coupling they
  show volts around the mean. In X-Y mode CH1 is along the bottom and CH2 up
  the side. The labels follow zoom and position:
  - wheel, Ctrl+wheel, dragging, the Time/div and Volts/div lists and
    Autoset all move them;
  - they always sit on round values, whole multiples of the time/div or
    volts/div, so after zooming at the pointer they shift with the trace
    rather than showing odd numbers;
  - all labels on one axis share one unit prefix.
- The power-on overview strip lines up with the screen's grid.

### Fixed
- The channel level markers (1▸, 2▸) on the left of the scope screen are
  visible again in steady state. The screen's clipping had hidden them.

## [3.29.1] - 2026-10-09

### Changed
- **MOSFET models follow their datasheets more closely.** The threshold is
  now the middle of the datasheet's min–max range (IRF510/820/840 3.0 V,
  IRF9610/9640 −3.0 V, BS250 −2.25 V). Kp comes from the forward
  transconductance at the datasheet's test current, Kp = gfs² / 2·Id
  (IRF510 0.25, IRF820 0.75, IRF9640 1.27, 2N7000 0.26, BS170 0.1,
  BS250 0.056 A/V²). Saved circuits with these parts simulate differently.
  Checked against a published IRF820 follower: 3.5 mA and 0.47 W, as in the
  source.

### Fixed
- Transistor and MOSFET designations sit beside the symbol, on the side away
  from the base or gate lead. Above the symbol, the collector or drain lead
  ran through the text.

## [3.29.0] - 2026-10-09

### Added
- **Locked sheet frames.** A drawing frame can no longer be dragged or
  deleted by accident. You can still click it to edit the title block. The
  status bar says why it stays put, and a padlock in the filing margin shows
  the lock. To move or delete a frame, set *Position* to *Unlocked* in its
  inspector. Frames are locked by default, including those in older files.
- **File → Export sheet… (PDF / PNG).** Export *this sheet* (the selected,
  last clicked or most visible one), *each sheet as its own file*
  (`name-sheet1.pdf`, `name-sheet2.pdf` …), or all sheets in one PDF as
  before.
- **PNG export** at 150, 300 or 600 dpi, black on white like the PDF or in
  the editor's colours, one image per sheet. Very large sheets are reduced
  to fit the browser's canvas limit, and the status bar says so.

## [3.28.0] - 2026-10-09

### Added
- **Transistors and more semiconductors** in the Semiconductors palette, all
  simulated with the rest of the circuit (DC, transient, steady state):
  - NPN: 2N2222A, 2N3904, BC547B, BD139, MPSA42, MJE340. PNP: 2N2907A,
    2N3906, BC557B, BD140, MPSA92, MJE350. Gummel-Poon model (gain, Early
    voltage, high-current knee) with junction capacitances. The models for
    2N2222A, 2N3904, 2N3906 and 2N2907A use the published SPICE parameters;
    the others are set to their datasheet's typical gain.
  - N-channel MOSFETs: 2N7000, BS170, IRF510, IRF820, IRF840, and the
    depletion DN2540 and LND150 for current sources. P-channel: BS250,
    IRF9610, IRF9640. Square-law model with body diode and gate
    capacitances.
  - Zener diodes 1N4733A … 1N5388B (5.1–200 V, 1 W and 5 W), and LEDs
    (red, yellow, green, blue) for cathode bias.
  - IEC 60617 symbols. The letter codes are VT for transistors, VD for
    zeners and HL for LEDs.
  - The inspector shows each transistor's operating point (Vce/Vds, Vbe/Vgs,
    Ic/Id, Ib, hFE) and its dissipation against the rating. The checks flag
    over-dissipation and voltage beyond Vceo / Vds. SPICE export writes Q
    and M elements with their `.model` lines. The BOM lists the ratings and
    the simulated dissipation.
- **Current stickers on the wires.** Each run of wire shows its DC current
  and direction (for example "↓1.38mA") next to the voltage tag. The
  *Currents* button turns them on and off, and hovering a wire shows its
  current in the status bar. Currents come from every part's terminal
  currents, averaged over the window for rectified supplies, and are passed
  along the wiring, so a junction shows how the current splits.

### Fixed
- The solver could accept an iteration in which a diode's junction voltage
  had just been limited as converged. A diode could then stay off when it
  should conduct (seen with LEDs).

## [3.27.1] - 2026-10-09

### Changed
- **The BOM follows the selection.** Selecting a part on the schematic
  scrolls the bill of materials to its line, which is highlighted and flashes
  briefly. Opening the panel with a part selected shows its line too.

## [3.27.0] - 2026-10-09

### Added
- **Bill of materials.** The *BOM* button in the toolbar (also File → Bill of
  materials, or the `B` key) opens a parts list in a panel under the
  schematic; drag its top edge to resize it. Equal parts share a line with
  their designators as ranges (R1-R4, R7), the sections of a dual tube or a
  ganged switch (VL1.1, VL1.2) count as one part, and a line per tube base
  lists the sockets. Columns: item, quantity, designators, description, value,
  rating / data (resistor wattage, choke DCR, transformer rating, tube base),
  the simulated worst case (resistor dissipation, flagged beyond its rating;
  capacitor peak voltage; a reversed electrolytic is flagged) and a part
  number. Type the part number in the list or in the inspector; it is saved
  with the circuit, and parts with different numbers get separate lines.
  Clicking a line selects its parts. Sources and instruments are left out
  unless *Sources & instruments* is ticked.
- **BOM export** as TXT (aligned table), CSV (UTF-8, opens in Excel), XLSX
  (Excel workbook with frozen header and filter) or PDF (A4 landscape), named
  after the title block's identification number.

## [3.26.0] - 2026-10-08

### Changed
- **Fit (button or F) fits the sheet you are working on**, without choosing
  it in the Sheet list first. It picks the sheet with the selected part or
  wire, else the sheet you clicked last (while it is on screen), else the sheet
  that fills most of the view. Pressing Fit again when that sheet already
  fills the view shows all sheets, and so does Fit with no sheet on screen.

## [3.25.0] - 2026-10-08

### Added
- While a simulation is running, the inspector's **Operating point** and
  **Checks** headings show its readiness (for example "◌ 48 %"). Values and
  warnings shown there during a run, such as a resistor beyond its rating,
  come from an unfinished, preliminary result and can still change. The
  marker goes away when the run finishes.

## [3.24.0] - 2026-10-08

### Added
- **Simulation readiness in percent.** While the circuit simulates in the
  background, the CAD status bar shows how far it has got (for example
  "Preliminary result shown · settling fully: 48 %"), with a thin progress bar
  under the text. The curve tracer, oscilloscope and spectrum analyzer show the
  same status and bar in their status pill until the result arrives. The
  percentage covers the DC operating point (5 %), settling to steady state
  (how far the cycle-to-cycle change has fallen towards the settling target,
  up to 88 %) and the capture of the display window (to 100 %). It only rises.
  A quick live run that runs out of time stops at its settling percentage
  instead of jumping ahead, and the full run that follows counts again from
  the start.

## [3.23.0] - 2026-10-08

### Added
- **dBV readouts:** the oscilloscope gives each channel's AC level in dBV next
  to Vrms. The spectrum analyzer shows the fundamental in dBV in the footer and
  the harmonic table, other components in dBV next to dBc, and markers read
  dBV as well when the screen is in dBc. In dBV mode the harmonic table lists
  the harmonics in dBV.
- **File → Save as…** (Ctrl+Shift+S) saves the circuit as JSON under a new
  name.
- **Save writes back to the opened file.** In browsers with the File System
  Access API (Chrome, Edge), Save (Ctrl+S) on a circuit opened from a file, or
  saved once with Save as, first asks "Overwrite name.json?" and then writes
  that file. You can choose Overwrite, Save as… or Cancel. The window title
  shows the current file name. In other browsers, Save asks for a file name
  and downloads the file.

## [3.22.0] - 2026-10-08

### Added
- The signal generator's amplitude can be typed in **Vrms** and **dBV**
  (0 dBV = 1 Vrms) as well as Vpk. The three fields stay in step, and the
  RMS value uses the waveform's crest factor (√2 for sine, 1 for square,
  √3 for triangle).

## [3.21.1] - 2026-10-08

### Added
- A **Zoom** chip in the top-right corner of the curve tracer, oscilloscope and
  spectrum analyzer graphs. Hovering it (or focusing it with Tab) lists the
  mouse controls for that graph: wheel, Ctrl+wheel, Shift+wheel, right-drag,
  how to reset the view, and click for markers.

## [3.21.0] - 2026-10-08

### Added
- Mouse zoom on the curve tracer: the wheel zooms the plate curves in and out
  at the pointer, Ctrl+wheel zooms the current axis only, and right-drag or
  Shift+drag pans. Grid, curves, Pa max lines and picked points follow the
  zoom; **Reset zoom** shows the whole plot again.
- Mouse zoom on the oscilloscope in steady state: the wheel steps Time/div and
  keeps the point under the pointer in place (the trigger point moves, shown as
  "Pos" in the readout). Ctrl+wheel steps Volts/div of the displayed channels,
  and Shift+wheel or right-drag moves along the time axis. Autoset resets the
  view. The power-on view also gets Ctrl+wheel and right-drag.
- Mouse zoom on the spectrum analyzer: the wheel zooms the frequency axis at
  the pointer, Ctrl+wheel the level axis, and Shift+wheel or right-drag moves.
  The grid follows round values of the zoomed window; **Reset zoom** (or a new
  span, unit or scale) shows the whole span.

## [3.20.1] - 2026-10-08

### Fixed
- Transformer secondaries (on the right of the symbol) no longer have a stray
  vertical line down the inside of the winding. Each turn was drawn bottom to
  top, so the path joined the top of one turn to the bottom of the next with a
  straight stroke. The schematic and the PDF are both fixed.

## [3.20.0] - 2026-10-08

### Changed
- The Transformers palette is split into two sections: **Generic** (single-ended
  output, push-pull / UL output, power transformer with mains: you set the
  impedances, inductance and resistances) and **Manufactured** (the Hammond
  125SE output and 300-series power transformers: you pick a model and tap).
  The parts are named the same way in the inspector.
- Model and tap lists in the inspector take the full panel width and use short
  labels, so they are no longer cut off (the details stay in the text below).
- Transformer symbols draw the magnetic core as one line between the windings
  (IEC 60617, as on the choke), not two. The push-pull UL taps are solid leads
  like the other terminals, not dashed.
- The DC supply (B+ and bias) is drawn as a cell (IEC 60617): long thin plate
  for the positive pole, short thick plate for the negative. Before, it was a
  circle with the conductor drawn straight through it, which reads like a short
  circuit. A negative supply (bias) shows its positive plate at the bottom pin.

## [3.19.1] - 2026-10-08

### Fixed
- A circuit restored from browser storage at start-up now goes through the same
  loading as File → Open (part defaults filled in, wires split where another
  wire or a pin ends on them). Before, a stored circuit with a wire ending on
  the middle of another wire (a T joint) came back with that joint open, and
  the simulation could fail ("Transient did not converge").

## [3.19.0] - 2026-10-08

### Added
- Tube symbols in the schematic show their pin numbers beside each terminal
  line: anode, grids and cathode, and the heater pins under the heater leads
  (IEC 61082-1 terminal designations). A dual tube's section follows its
  designation (VL1.1, VL1.2), triode-pentodes use the triode or pentode
  section, a top-cap anode reads "cap", and directly heated tubes show the
  filament pins at the cathode. The numbers are printed in the PDF too.

## [3.18.2] - 2026-10-08

### Added
- Pin connections for all 73 handbook tubes, read from the electrode drawing on
  each tube's page in Katsnelson & Larionov 1981 (the 56 tubes added in 3.18.0
  had none). Heater notes give the book's heater pins; directly heated
  rectifiers say which pin carries B+.

### Fixed
- Base types and pin counts come from the handbook's outline drawings instead
  of being guessed from the text: 5Ц8С and 5Ц9С (5 pins, numbered to 8), 6С41С
  (7), 6П36С (9 + anode top cap), 6П41С (9), 6Ж32П, 6С66П (noval), 6Ж4 and 6П9
  (octal, metal); subminiature and nuvistor tubes show their wire leads.
- Pinouts that disagreed with the handbook drawing: 6П1П, 6Ц4П (7-pin base,
  anodes 1 and 7), 6С3П, 6С19П, 6С45П-Е, 6С33С (heater in two halves, 1–2 and
  6–7), 6Н7С (heater 2–7, common cathode 8), 6Ф3П (pentode cathode 2, control
  grid 3) and 6П27С (no separate suppressor pin).
- Three book drawings are faulty and are noted in the tube's heater note: 6Ж5П
  (heater printed as 4–5; taken as 3–4), 6С7Б (grid lead unnumbered; lead 4)
  and 6Ж32П (control grid printed as 7, a shield pin; control and suppressor
  grid pins left out).

## [3.18.1] - 2026-10-08

### Fixed
- Curve tracer: a click right after the layout shifted (switching tubes changes
  the source line under the socket) is mapped through the plot as now shown;
  3.18.0 was not published because this failed in CI.

## [3.18.0] - 2026-10-08

### Added
- **Tube database from Katsnelson & Larionov, «Отечественные приёмно-
  усилительные лампы и их зарубежные аналоги» (Energoizdat, 1981)**: 56 more
  Soviet receiving tubes (99 in all), with the handbook's heater data, limits
  and Western analogs, the page in each entry, and Koren models fitted to the
  handbook's rated operating points (Ia, S, µ or Ri; cathode-biased points with
  Ug1 = −Ik·Rk). Triode-pentodes (6Ф1П, 6Ф3П, 6Ф4П, 6Ф5П) are two entries.
- The curve tracer shows each tube's source: handbook page, analogs and limits.
- New kenotrons 5Ц8С, 5Ц9С, 6Ц5С, 6Ц13П.

### Changed
- The 21 Soviet tubes already in the library (6Н1П, 6Н2П, 6Н23П, 6Н6П, 6Н7С,
  6Н8С, 6Н9С, 6С3П, 6С19П, 6С33С, 6С45П, 6П1П, 6П3С-Е, 6П6С, 6П14П, 6П27С,
  6Ф3П, 5Ц3С, 5Ц4С, 6Ц4П …) now take their ratings and reference points from
  the handbook instead of Western equivalents' datasheets, and were refitted.
  Notably 6Ф3П pentode: Pa 8 W (ECL82: 7 W); 6П14П: Pa 14 W.
- Kenotron perveance from the handbook's guaranteed minimum anode current
  (a worst-case tube): each reproduces the handbook's minimum rectified current
  in its test circuit. 5Ц4С drops a little more than before.
- Tube fitter: finer grid steps for the triode-strapped fit of high-µ pentodes.

## [3.17.0] - 2026-10-08

### Added
- **6Ф3П / ECL82 / 6BM8** triode-pentode as two library entries, 6F3P-T
  (triode section) and 6F3P-P (pentode section), so one bulb is drawn as
  VL1.1 and VL1.2. Models fitted to the Philips ECL82 data (both sections,
  and class A at full drive: 3.3 W into 4.5 kΩ); limits from the same sheet
  (pentode 7 W, screen 2 W, 50 mA; triode 1 W).
- **Output transformer (SE catalog)**: the seven Hammond 125SE universal
  single-ended transformers (125ASE … 125GSE) with the primary resistance,
  inductance, secondary tap resistances and DC rating from Hammond's drawings.
  The secondary tap (ORG / GRN / YEL / WHT) sets the turns ratio. The
  inspector shows the primary DC current against the rating, and the checks
  flag it when it is exceeded.
- Tube fitter: an unbypassed screen resistor (`rg2`) in the published
  full-drive test circuit.

### Changed
- Tube fitter: the screen share `ks` is limited to 1.5. Larger values let the
  screen draw more than the whole space current near Va = 0, which the
  solver cannot follow at power-on.

## [3.16.4] - 2026-10-08

### Fixed
- Curve tracer legend: every line on the plot is explained, with a swatch in
  the same style (solid, dashed, ring, shaded) and a tooltip. Added: the
  70 % Pa line, the shaded area over Pa max, picked points A, B, the line
  through them, measured points of a model fit.
- Curve tracer: the plot is redrawn when it changes size without the window
  resizing (e.g. when the legend wraps to a second line), so clicks land on
  the point under the pointer.

## [3.16.3] - 2026-10-07

### Fixed
- 6П14П limits taken from the Soviet handbook table (Предельные
  эксплуатационные данные): anode dissipation **14 W** (3.16.1 wrongly used
  the Philips EL84's 12 W), screen 2.2 W, cathode–heater 100 V. The 6П14П-ЕВ
  entry notes its own limits (14 W, cathode–heater 200 V).

## [3.16.2] - 2026-10-07

### Fixed
- **Fit** (button or F) fits the sheet chosen in the Sheet list; with "All
  sheets" chosen it fits every sheet. It used to always fit everything.

## [3.16.1] - 2026-10-07

### Fixed
- The 6П14П had one database entry shared with the military 6П14П-ЕВ, with
  the -ЕВ's 14 W anode dissipation limit. The ordinary **6П14П** now has its
  own entry with the handbook limits (Pa 12 W, Va 300 V, as the EL84), so the
  dissipation readout and the checks judge it against 12 W.

## [3.16.0] - 2026-10-07

### Added
- **Power rating for resistors** (0.125 … 20 W, or not specified). The symbol
  shows it inside the body as in ГОСТ 2.728 (// 0.125 W, / 0.25 W, — 0.5 W,
  | 1 W, || 2 W, Roman numerals from 3 W), and the value text repeats it from
  1 W up. The inspector gives the simulated average power as a share of the
  rating (amber above 60 %, red above 100 %), and the circuit checks list every
  resistor run beyond its rating.

## [3.15.0] - 2026-10-07

### Added
- **Several sheets in one circuit.** File → Add sheet… places a further
  drawing frame (any format) to the right of the last one, with the same title
  block data. Sheets are numbered automatically (1/3, 2/3 …), a Sheet list in
  the toolbar zooms to one, and Save as PDF writes one page per sheet, each
  with only its own parts.
- **Sheet connector** (Sources): joins every connector of the same signal name,
  on any sheet, into one net, so supply rails and signals can continue on
  another sheet and the simulation still sees one circuit. Each connector shows
  the sheet and grid zone of its partners (IEC 61082-1 cross-reference); one
  without a partner is flagged.

## [3.14.0] - 2026-10-07

### Changed
- Reference designations use the classic letter codes instead of the
  IEC 81346-2 class codes: R resistors and potentiometers, C capacitors,
  L chokes, T transformers, VL tubes (rectifiers too), VD diodes, SA
  switches, BA speakers, G sources, P oscilloscopes. New parts get them, and
  "Renumber designations" converts an existing circuit.

## [3.13.1] - 2026-10-07

### Changed
- Designations on the diagram and in the PDF no longer get the IEC 81346
  "-" prefix: parts show as RA1, CA1, KF1.2. A prefix typed into a label
  (-, = or +) is still shown as typed.

## [3.13.0] - 2026-10-07

### Added
- **File menu** in the toolbar: New…, Open… (Ctrl+O), Save (Ctrl+S), Save as
  PDF and Export SPICE netlist.
- **Save as PDF**: the sheet as a vector PDF, black on white like a printed
  IEC 61082 document: one page the size of the drawing frame (A4 to A1,
  landscape or portrait, at 1:1), or the drawing's bounds without a frame.
  Lines, symbols and the title block stay vector; text is real text (Courier),
  Ω and → are drawn as glyphs. (`pdf-export.js`)
- **New…** asks for the sheet: format A4, A3, A2 or A1 and landscape or
  portrait, plus a title; every new circuit starts with that drawing frame.
  A first visit opens an A3 landscape sheet. The drawing frame part has a
  portrait option; on A4 portrait its title block spans the 180 mm width.
- Saved files take their name from the title block (identification number,
  or title).

### Changed
- A sheet with only a frame and notes counts as empty: no "No ground symbol"
  warning before the first part is placed.

## [3.12.0] - 2026-10-07

### Added
- Power-on view in the oscilloscope is zoomable: it opens a few periods wide
  (the circuit's own timebase) at power-on, keeping every simulation step, so
  waveforms show as waveforms instead of a solid envelope. Zoom with the mouse
  wheel or Time/div (up to the whole record), scroll with the overview strip
  under the screen (the whole record with the visible window marked; click or
  drag), Shift+wheel, ← → by a division, Home/End. Markers keep their absolute
  time while scrolling.

### Changed
- One window per tool: the Oscilloscope, Spectrum, Curve tracer and Circuit
  CAD buttons bring an already open window to the front instead of opening
  another; asking for a different scope part switches the open oscilloscope
  or analyzer to it. (`windows.js`)

## [3.11.1] - 2026-10-07

### Fixed
- The oscilloscope's ▶ Simulate and Power-on did nothing, without saying why,
  when the Circuit CAD tab had been opened before the update: the older CAD
  ignores requests it does not know. The CAD now acknowledges every request
  and reports its version; the oscilloscope says when no CAD answers within
  2 s or when the CAD tab runs another version, and asks to reload it.
- ▶ Simulate in steady state showed no feedback: the scope now shows what the
  CAD is doing ("CAD: Simulating until settled…") and the result ("Simulated
  in 3.1 s").

## [3.11.0] - 2026-10-07

### Added
- **▶ Simulate** button in the oscilloscope window. In steady state it asks the
  CAD for a full run until the circuit has settled.
- **Power-on** analysis in the oscilloscope: the circuit starts cold (every
  node at 0 V, capacitors empty) and every source switches on at t = 0; the
  scope shows the first 0.1, 0.2, 0.5, 1 or 2 s. Traces are drawn as the
  envelope of each signal (min and max per time bucket), so an audio signal
  stays readable while the supply charges. Readouts give the final level and
  swing, the peak and when the signal settles within ±2 %; markers read time,
  voltage and the envelope range. The run happens in its own worker with a
  progress bar and can be stopped; editing the circuit marks the record as
  changed. Engine: `TubeSimEngine.startup(netlist, { tStop, probes, maxPoints })`
  with differential probes.

## [3.10.0] - 2026-10-07

### Changed
- Reference designations use the two-letter subclass codes of IEC 81346-2:2009
  (Table 2): RA resistor, potentiometer, diode and inductor ("limiting a flow
  of electrical energy"), CA capacitor, TA transformer, TB rectifier tube, KF
  amplifying tube ("electronic tube"), GF signal generator, PJ loudspeaker,
  PH oscilloscope, SF selector switch; ideal supplies and mains keep the main
  class G. The "-" prefix is the product aspect sign of IEC 81346-1 rule 7.
- Labels are placed as IEC 61082-1 7.1.6.1 and 7.1.2.5 require: designation
  and technical data to the left of symbols with mainly vertical terminal
  lines, above those with mainly horizontal ones, data below the designation.
- Electron tubes drawn as IEC 60617 S00746: envelope S00063 as a capsule,
  indirectly heated cathode S00696 (hook with its lead down) and heater S00698,
  suppressor grid tied to the cathode inside the envelope.
- The oscilloscope carries the IEC 60617 S00922 symbol next to its name.

## [3.9.0] - 2026-10-07

### Added
- Drawings to IEC standards:
  - **IEC 61082-1 sheet:** a *Drawing frame* part (A4 to A0 landscape, 4 drawing
    units per mm) with an ISO 5457 frame, a reference grid of 50 mm zones
    (columns 1…n, rows A…, without I and O) and an ISO 7200 title block whose
    fields are edited in the inspector. Only its frame lines and title block
    are clickable, so parts drawn inside stay selectable.
  - *Text note* part for notes and supply-line markings.
  - **IEC 81346 reference designations:** parts are named with the entry class
    codes of IEC 81346-2:2019 (R, CA capacitor, CB inductor, T transformer and
    rectifier tube, K amplifying tube, G sources, P loudspeaker and
    oscilloscope, S switch) and shown with the product-aspect prefix, e.g.
    -R1, -K1.2. *Renumber designations* numbers every part in reading order,
    keeping the sections of one object together (-K1.1/-K1.2, -S1.1/-S1.2).

### Changed
- Symbols redrawn to IEC 60617: polarized capacitor with two straight plates
  and "+", inductor core as one line, change-over contact without contact
  circles, ideal voltage source with the conductor through the circle,
  signal generator as a static generator (square with G and a sine), AC mains
  as a voltage source with "~".
- New parts get IEC 81346 class codes instead of R/C/L/V/SA/TP/GEN/XSC
  prefixes; saved circuits keep their labels until renumbered.
- The AC mains source's neutral is earthed solidly (TN) instead of through
  100 MΩ.

### Fixed
- A transient could fail with "did not converge" depending only on how the
  parts were numbered: Newton's last updates stalled at a few microvolts of
  round-off and never met the 1 µV test, or bounced across a rectifier's
  turn-on. A stalled update below 100 µV now counts as converged, a bouncing
  iteration takes half a step, and a failing step is retried in 1/8 and then
  1/64 sub-steps. A floating mains primary made this worse and is now earthed.

## [3.8.0] - 2026-10-07

### Added
- **AC mains** source part (voltage, 50/60 Hz, source resistance) to feed a
  power transformer's primary. Its neutral is tied to ground through 100 MΩ,
  so the primary circuit needs no ground symbol.
- The catalog power transformer now offers 25 Hammond 300-series models,
  369AX to 374BX (125-0-125 V to 375-0-375 V, 58 to 460 mA), each with the
  no-load voltages, winding resistances and excitation current from its
  drawing.

### Changed
- The catalog power transformer is a real transformer with primary pins
  instead of containing its own mains supply: wire an AC mains source to P1
  and P2. The primary tap (100-120 V with the primaries in parallel, 200-240 V
  in series) sets the turns ratio; primary and HV winding resistances and the
  magnetizing inductance are simulated. Circuits saved with 3.7.0 need an AC
  mains source wired to the primary.

## [3.7.0] - 2026-10-07

### Added
- Catalog power transformer part, starting with the Hammond 373BX
  (350-0-350 V 201 mA, 50 V bias tap). Pick the mains voltage and the primary
  tap (100-240 V); the part derives each HV half's no-load voltage and source
  resistance (winding plus the reflected primary) from Hammond's drawing:
  740.6 V CT no-load at 120 V, 89.10 Ω HV, 3.687 / 4.007 Ω primaries. The
  50 V bias tap can be shown as a pin. Leakage inductance is not modelled.

## [3.6.0] - 2026-10-07

### Added
- **Simulate** button and a **Live** switch in the toolbar. Live (the
  default) re-simulates after every edit; with Live off, edits wait for
  ▶ Simulate (Ctrl+Enter). ▶ Simulate always runs until the circuit has
  settled, with a two-minute limit; click it again to stop.

### Fixed
- Circuits with a rectified supply now show real DC values. A rectifier has no
  true DC solution, and the node voltages and tube operating points used to
  come from a rough estimate (each transformer half held at 0.95 of its peak):
  a supply that settles at 351 V could read 431 V. They are now the averages
  over the settled waveform, the values a meter reads.
- Slow supplies (a choke and large capacitors ringing at a few hertz) now
  settle fully. When a live run runs out of time, the preliminary result is
  shown and the simulation continues in the background until it has settled;
  the next edit cancels it. An unsettled supply made distortion readings too
  high and inconsistent from run to run.

## [3.5.0] - 2026-10-07

### Added
- Changeover switch part (SPDT): a common contact and two throws, A and B.
  Double-click it on the sheet, or pick the position in the inspector, to
  flip it. Sections named like SA1.1 and SA1.2 are one ganged switch and
  always flip together, so a single circuit can hold both configurations of
  an amplifier, e.g. triode and pentode connection of the output tubes.

## [3.4.0] - 2026-10-07

### Added
- Markers on every graph: click to place marker A, then B; drag to move,
  double-click to remove, Esc to clear. A hover cursor shows the values under
  the pointer.
  - Oscilloscope: markers sit on a trace and read time and voltage, with ΔT,
    1/ΔT and ΔV between them (X and Y in X-Y mode).
  - Spectrum analyzer: markers snap to a spectral line and read its
    frequency, harmonic number and level, with the difference between them.
  - Curve tracer: a picked point reads Va, Ia, the grid voltage that puts the
    tube there (the model solved for Vg), plate dissipation, and gm, rp and µ
    at that point. Points snap to the operating point and the simulated load
    line. Two points draw the load line through them and give its resistance.

### Changed
- The hover readouts of the curve tracer now sit on the plot, so the plot no
  longer changes size while the pointer moves.

## [3.3.0] - 2026-10-07

### Fixed
- Pentodes and beam tetrodes now deliver their datasheet output power. In
  single-ended class A at full drive: EL84 5.9 W (Philips 5.7 W), 6V6GT
  4.5 W and 5.3 W (RCA 4.5 W and 5.5 W), 6L6GC 6.4 W (RCA 6.5 W), with THD
  and full-drive currents close to the published values. Previously power
  was 15-21 % low and screen current did not rise at full drive.
- Pentode plate resistance now matches the datasheets at every published
  operating point (within 4 %, previously up to ±35 %).

### Changed
- New pentode model: Koren's space-charge term with a separate knee (`vk`)
  and slope (`lam`) for the plate, and current conservation in the knee (a
  share `ks` of what the plate cannot take goes to the screen). Pentode
  parameters therefore differ from Koren's; triodes are unchanged. Both
  SPICE exports use the new equations (`TubeSimEngine.Spice`), and the curve
  tracer's fitter fits the slope `lam` for pentodes. Saved circuits with
  pentodes will show different, more accurate, results.
- `tests/datasheets.mjs` gains published full-drive results, which the fitter
  simulates; pentode rp tolerance in the tests tightened to ±15 %.

## [3.2.0] - 2026-10-07

### Added
- Scope probe setting: 10× (10 MΩ load, the new default) or 1× (1 MΩ). The
  fixed 1 MΩ input used to pull a 12AX7 plate down by 14 V and cost 3 % gain.
- Reference-circuit tests (`npm run test:reference`): a 12AX7 stage, a 12AU7
  cathode follower, EL84 / 6V6GT / 2A3 single-ended stages, an RC filter, a
  full-wave rectifier and generator waveforms, measured through the scope and
  spectrum analyzer and compared with datasheet and textbook results.

### Fixed
- Spectrum analyzer: the fundamental is measured on the analysed input, not
  taken from the signal generator (power-supply ripple was analysed as if the
  fundamental were 50 Hz instead of 100 Hz).
- Square-wave generator: edges now have a 1 % rise time; an ideal step let
  floating-point rounding put the two captured periods' edges at different
  samples, producing spurious half-harmonic lines at −43 dBc.
- Analyzer shows absent harmonics as "< −120 dBc" instead of −240.0.

## [3.1.1] - 2026-10-07

### Fixed
- Oscilloscope auto mode: a signal riding on a DC level (a plate, a supply
  rail) no longer collapses to a flat line. Auto volts/div now fits the swing
  and shifts the trace with a position offset (shown as "offset 150V" in the
  window, "+" on the schematic screens); manual volts/div repositions the
  same way when the trace would leave the screen.
- Auto time/div follows the frequency measured on the probed signal instead
  of always the signal generator's (e.g. 100 Hz supply ripple next to a 1 kHz
  generator).
- Frequency readout and trigger use a Schmitt trigger, so harmonics, ripple
  or noise near the level no longer cause extra edges or a jumping trace.
- DC levels are shown as a line at their real height instead of magnifying
  solver noise to full screen; the schematic scope screens trigger correctly
  across the whole capture.

### Changed
- The scope window and the scope screens on the schematic share one
  auto-ranging module (`scope-math.js`); time/div now ranges 1 µs - 200 ms.

## [3.1.0] - 2026-10-07

### Fixed
- Tube currents and dissipation now match the datasheets. Every amplifier
  tube was refitted to its published operating points; previously many were
  far off, e.g. 845 15× too high, 6S19P 8×, 6V6GT/6L6GC 3×, 300B 2.4×, while
  12AX7, 12AT7, 6N2P and ECC88 ran at about half current and the GM-70 had
  µ 11.5 instead of 6.
- Triode-connected pentodes are fitted to the same tube's pentode model, so
  switching a pentode to triode mode no longer changes the tube.
- Ratings: 12AU7 Va max 330 V; 6P45S Va max 400 V, Ik max 500 mA.

### Changed
- The engine and both SPICE exports use Koren's published equations exactly
  (the `(1 + sgn(E1))` factor was missing, and the pentode plate term was
  normalised by 2/π). Koren parameters are now interchangeable with other
  Koren-style SPICE models. Saved circuits will show different, correct,
  operating points.

### Added
- `tests/datasheets.mjs`: reference operating points with sources for all
  35 amplifier tubes; `scripts/fit-tubes.mjs` fits the models to them.
- Tests: every tube against its datasheet; triode/pentode mode consistency;
  EL84 and 6V6GT datasheet cathode-bias circuits simulated end to end.

## [3.0.0] - 2026-10-07

First release as a standalone project (previously developed inside
[aerocat.tech](https://aerocat.tech/tools/)).

### Added
- Schematic editor (`circuit_sandbox.html`): zoomable sheet, grid snapping,
  drag-to-move parts and wire segments, box select, undo/redo, autosave,
  JSON save/open and SPICE netlist export.
- Parts: resistor, potentiometer, capacitors, choke, SE and push-pull/UL output
  transformers, power transformer, B+ and bias supplies, signal generator,
  silicon diode, speaker, ground, oscilloscope probe, and 40 tubes
  (triodes, pentodes/beam tetrodes, rectifiers).
- Circuit simulator (`sim-engine.js`, in a Web Worker): modified nodal
  analysis with Newton-Raphson, Koren triode/pentode models with grid and
  screen current, vacuum-diode rectifiers, coupled transformer windings, and
  periodic steady state with extrapolation so supplies settle in milliseconds.
- Curve tracer (`index.html`) follows the tube selected in the editor: plate
  curves, simulated load line, operating point, gain and THD.
- Oscilloscope and spectrum analyzer pages fed live from the editor's probes.
- Design-rule checks: missing ground, unconnected pins, shorted windings.
- Engine accuracy tests against closed-form results, an independent Koren
  solve and an RK4 reference; browser end-to-end tests of every page.

### Known issues
- Several tube models deviate from datasheet operating points by more than
  20 % (fixed in 3.1.0).

[Unreleased]: https://github.com/kothf/tube-amp-cad/compare/v3.4.0...HEAD
[3.4.0]: https://github.com/kothf/tube-amp-cad/compare/v3.3.0...v3.4.0
[3.3.0]: https://github.com/kothf/tube-amp-cad/compare/v3.2.0...v3.3.0
[3.2.0]: https://github.com/kothf/tube-amp-cad/compare/v3.1.1...v3.2.0
[3.1.1]: https://github.com/kothf/tube-amp-cad/compare/v3.1.0...v3.1.1
[3.1.0]: https://github.com/kothf/tube-amp-cad/compare/v3.0.0...v3.1.0
[3.0.0]: https://github.com/kothf/tube-amp-cad/releases/tag/v3.0.0
