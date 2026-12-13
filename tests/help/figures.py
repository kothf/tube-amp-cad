"""Puts the manual's pictures (<figure class="hf">) into help.html and help-ru.html at the same places,
with an English and a Russian caption. Run once after adding a row; a figure already in a page is left as it is.
  python3 tests/help/figures.py
Where: (id, "top")       right under the heading or element with that id
       (id, "end")       at the end of that section (before the next h2 / h3)
       (id, "li", n)     inside the section's n-th list item, after its text
       (id, "after")     after the line that carries that id
"""
import re, sys, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")

FIGS = [
    # 1-2: what it is, first amplifier
    (("overview", "top"), "cad-screen", "The Circuit CAD window: (1) the toolbar and menus, (2) the parts palette, (3) the sheet, live with voltages and currents, (4) the inspector, (5) the status bar.", "Окно Circuit CAD: (1) панель инструментов и меню, (2) палитра деталей, (3) лист с напряжениями и токами, (4) инспектор, (5) строка состояния."),
    (("overview", "end"), "start-gallery", "The start screen: New circuit, Open file, Add part by number and every example with a picture of its sheet.", "Начальный экран: новая схема, открыть файл, добавить деталь по номеру и все примеры с картинкой листа."),
    (("quickstart", "li", 2), "qs-place", "Placing: type the part's name in the search box, click it in the list, then click on the sheet.", "Размещение: введите название детали в поиск, щёлкните её в списке, затем щёлкните по листу."),
    (("quickstart", "li", 7), "wire-draw", "Wiring: the wire tool (W), a click on one pin, a click on the other; Esc ends.", "Проводка: инструмент «провод» (W), щелчок по одному выводу, щелчок по другому; Esc завершает."),
    (("quickstart", "li", 8), "inspector-tube", "Click the tube: the inspector shows its operating point and, with the signal on, the swing and gain. Point at a label for its hint.", "Щёлкните лампу: инспектор показывает её рабочую точку, а с сигналом размах и усиление. Наведите указатель на надпись, чтобы увидеть подсказку."),
    # 3: the window
    (("toolbar", "top"), "toolbar", "The toolbar: (1) Schematic | Board, (2) File, View, Edit and AI menus, (3) Undo and Redo, (4) the tools, (5) zoom, (6) Live, Simulate and Animate, (7) Analyze, (8) language and Help.", "Панель инструментов: (1) Схема | Плата, (2) меню Файл, Вид, Правка и ИИ, (3) отмена и повтор, (4) инструменты, (5) масштаб, (6) Live, моделирование и анимация, (7) Анализ, (8) язык и справка."),
    (("toolbar", "end"), "menu-file", "File ▾: new, open, KiCad and LTspice import, save, share, revisions and vaults, recent files, print and every export.", "Файл ▾: создать, открыть, импорт KiCad и LTspice, сохранить, поделиться, ревизии и хранилища, недавние файлы, печать и весь экспорт."),
    (("toolbar", "end"), "menu-view", "View ▾: what the sheet shows, the bill of materials and design checks, windows as tabs, the language and Settings.", "Вид ▾: что показывает лист, спецификация и проверки, окна вкладками, язык и настройки."),
    (("toolbar", "end"), "menu-edit", "Edit ▾: undo, rotate, mirror, copy and paste, blocks, sheets made from the selection and Add part by number.", "Правка ▾: отмена, поворот, отражение, копирование и вставка, блоки, листы из выделенного и добавление детали по номеру."),
    (("toolbar", "end"), "menu-analyze", "Analyze ▾: the instruments (each in a tab or window of its own) and the analyses in the panel under the sheet.", "Анализ ▾: приборы (каждый во вкладке или своём окне) и анализы в панели под листом."),
    (("toolbar", "end"), "menu-help", "The ? button: quick help with every shortcut, this manual, About.", "Кнопка ?: краткая справка со всеми сочетаниями клавиш, это руководство, «О программе»."),
    (("palette", "top"), "palette-preview", "The palette searched for EL84: the preview card under it shows the symbol, the ratings and how to place it.", "Палитра, поиск EL84: карточка под ней показывает символ, предельные значения и как разместить деталь."),
    (("inspector", "top"), "inspector-tube", "The inspector of a selected tube: its fields, the operating point, the signal readings; every underlined label has a hint.", "Инспектор выбранной лампы: её поля, рабочая точка, показания с сигналом; у каждой подчёркнутой надписи есть подсказка."),
    (("panels", "top"), "dock-panel", "The panel under the sheet: B opens the bill of materials, the tabs switch analyses, and the buttons shrink it, grow it over the sheet or move it to the side.", "Панель под листом: B открывает спецификацию, вкладки переключают анализы, кнопки сворачивают её, разворачивают на весь лист или переносят вбок."),
    (("panels", "end"), "window-tabs", "Windows as tabs: the schematic, the board and the instruments in tabs at the bottom of one window.", "Окна вкладками: схема, плата и приборы во вкладках внизу одного окна."),
    (("panels", "end"), "language", "RU / EN switches the whole interface, the hints and this manual at once.", "RU / EN переключает весь интерфейс, подсказки и это руководство сразу."),
    (("settings", "after"), "dlg-settings", "View ▾ → Settings…", "Вид ▾ → Настройки…"),
    # 4: drawing
    (("placing", "top"), "place-edit", "Place a part, turn it with Space, drag it where it goes: the wires follow.", "Поставьте деталь, поверните её пробелом, перетащите на место: провода следуют за ней."),
    (("wiring", "top"), "wire-draw", "A wire from a resistor's pin to the grid: one click on each pin, the corner comes by itself.", "Провод от вывода резистора к сетке: по щелчку на каждом выводе, угол появляется сам."),
    (("sheets", "top"), "sheets", "A design on three sheets (the 5Ц4С supply and two channels), each in its own IEC 61082 frame, joined by sheet connectors.", "Схема на трёх листах (выпрямитель на 5Ц4С и два канала), каждый в своей рамке IEC 61082, листы связаны соединителями."),
    (("sheets", "end"), "dlg-new", "File ▾ → New…: the sheet size, orientation and title.", "Файл ▾ → Создать…: формат листа, ориентация и название."),
    (("blocks", "top"), "blocks", "Edit ▾ → Blocks…: the circuit's blocks and your library of them.", "Правка ▾ → Блоки…: блоки схемы и ваша библиотека блоков."),
    # 5: parts
    (("parts-library", "top"), "add-part", "Add part…: type the maker's number and press Enter; the candidates come with their source, and a part built into the app is offered first.", "Добавить деталь…: введите номер производителя и нажмите Enter; кандидаты показаны с источником, встроенная деталь предлагается первой."),
    (("parts-library", "end"), "parts-library", "Parts library…: your own parts from KiCad files, folders or drawn by you.", "Библиотека деталей…: ваши детали из файлов KiCad, папок или нарисованные вами."),
    # 6: simulation
    (("sim-live", "top"), "animate", "∿ Animate: one signal cycle slowed down, the current running along the wires.", "∿ Анимация: один период сигнала замедленно, ток бежит по проводам."),
    (("sim-tolerance", "top"), "an-tolerance", "Tolerance runs on the EL84 push-pull amplifier: every reading's nominal, spread and how many runs went over a rating.", "Разброс параметров для двухтактного усилителя на EL84: номинал каждого показания, разброс и сколько прогонов превысили предел."),
    (("sim-power", "top"), "an-power", "Power sweep: THD and harmonics against output power, with the power at 1 %, 5 % and 10 % THD.", "Развёртка мощности: КНИ и гармоники от выходной мощности, мощность при 1 %, 5 % и 10 % КНИ."),
    (("sim-listen", "top"), "an-listen", "Listen: the guitar riff at the generator (A) and at the speaker (B), ready to play.", "Прослушивание: гитарный рифф на генераторе (A) и на динамике (B), готовый к воспроизведению."),
    (("sim-sweep", "top"), "an-sweep", "Parameter sweep: the plate resistor stepped from 500 kΩ to 2 MΩ, every reading's trend and one waveform per step.", "Развёртка параметра: анодный резистор от 500 кОм до 2 МОм, тренд каждого показания и форма сигнала на каждом шаге."),
    (("sim-noise", "top"), "an-noise", "Noise and hum: S/N in dB(A), the noise density at the output and at the input, and who adds what.", "Шум и фон: отношение сигнал/шум в дБ(A), спектральная плотность шума на выходе и входе, вклад каждой детали."),
    (("sim-transient", "top"), "an-transient", "Transient of the NE555 astable: the timing capacitor and the output, with each trace's min, max, average and RMS.", "Переходный процесс мультивибратора на NE555: времязадающий конденсатор и выход, у каждой кривой минимум, максимум, среднее и RMS."),
    (("sim-mcu", "top"), "an-code", "The Code tab with the Blink example: the sketch, ▶ Run sketch, Run live and the serial monitor.", "Вкладка «Код» с примером Blink: скетч, ▶ запуск, запуск в реальном времени и монитор порта."),
    # 7, 9: measuring, checks
    (("measuring", "top"), "probe", "The voltmeter probe (P): point at a pin or a wire for its DC, AC and a small trace of the waveform.", "Щуп вольтметра (P): наведите на вывод или провод, чтобы увидеть постоянное, переменное напряжение и маленькую осциллограмму."),
    (("checks", "top"), "checks", "A plate resistor far too small: Checks lists the output transformer's current, the tube's dissipation and its red-plating, in the inspector and in the panel.", "Слишком маленький анодный резистор: проверки показывают ток выходного трансформатора, рассеяние лампы и покраснение анода, в инспекторе и в панели."),
    # 10: instruments
    (("scope", "top"), "inst-scope", "The oscilloscope on the EL84 amplifier's output: steady state, one channel, autoset.", "Осциллограф на выходе усилителя на EL84: установившийся режим, один канал, автоустановка."),
    (("scope", "end"), "scope-poweron", "Power-on: the run from switch-on, with the cathodes warming up.", "Включение: процесс от момента включения, с прогревом катодов."),
    (("spectrum", "top"), "inst-spectrum", "The spectrum analyzer: the harmonics H2…H10 in dBc and the THD.", "Анализатор спектра: гармоники H2…H10 в дБн и КНИ."),
    (("bode", "top"), "inst-bode", "The Bode plotter: gain and phase from 10 Hz to 100 kHz, the −3 dB points and the peak.", "АЧХ и ФЧХ: усиление и фаза от 10 Гц до 100 кГц, точки −3 дБ и пик."),
    (("tracer", "top"), "inst-tracer", "The curve tracer: the 12AX7's plate curves with the circuit's load line and operating point, its ratings and Koren coefficients.", "Характериограф: анодные характеристики 12AX7 с нагрузочной прямой и рабочей точкой схемы, предельные значения и коэффициенты Корена."),
    (("markers", "top"), "scope-markers", "Markers: a click puts A, a second click puts B; the time, frequency and voltage between them are read off.", "Маркеры: первый щелчок ставит A, второй B; между ними читаются время, частота и напряжение."),
    # 11: board
    (("board", "top"), "board-screen", "The Board window: (1) the tools, (2) the parts and nets, (3) the board, (4) the inspector with the rules in force, (5) the layers.", "Окно платы: (1) инструменты, (2) детали и цепи, (3) плата, (4) инспектор с действующими правилами, (5) слои."),
    (("board-place", "top"), "board-drag", "Drag a part: its tracks stretch and follow; Ctrl+Z puts it back.", "Перетащите деталь: дорожки тянутся за ней; Ctrl+Z возвращает её."),
    (("board-place", "end"), "board-autoroute", "Auto-route: the open connections (thin lines) routed by the board's own grid router.", "Автотрассировка: неразведённые связи (тонкие линии) разводит собственный трассировщик платы."),
    (("board-place", "end"), "board-design", "Route ▾ → Design from scratch: layouts made and scored, the best one routed.", "Трассировка ▾ → Разработать заново: варианты расстановки создаются и оцениваются, лучший разводится."),
    (("board-place", "end"), "board-construct", "Construction ▾: the outline sketch, construction lines, offsets, circles, arrays, dimensions and snapping.", "Построения ▾: эскиз контура, вспомогательные линии, смещения, окружности, массивы, размеры и привязки."),
    (("board-place", "end"), "board-sketch", "Board outline sketch: lines, arcs, circles and cut-outs over the board.", "Эскиз контура платы: линии, дуги, окружности и вырезы поверх платы."),
    (("board-rules", "top"), "board-rules", "Board ▾ → Design rules…: clearances by voltage, track widths, vias, mask and every check.", "Плата ▾ → Правила…: зазоры по напряжению, ширина дорожек, переходные отверстия, маска и все проверки."),
    (("board-export", "top"), "board-3d", "The 3D view (3): the board with its parts and tubes.", "Вид 3D (3): плата с деталями и лампами."),
    (("board-export", "top"), "board-3d-orbit", "Drag to turn the 3D view, right-drag to move, the wheel to zoom.", "Перетаскивание поворачивает вид 3D, правой кнопкой сдвигает, колесо меняет масштаб."),
    (("board-export", "end"), "board-3d-thermal", "Thermal in 3D: each part at its estimated temperature, the board's hottest point and the power on it.", "Тепловой режим в 3D: каждая деталь при оценочной температуре, самая горячая точка и мощность на плате."),
    (("board-export", "end"), "board-thermal", "View ▾ → Thermal overlay: the board's temperature over the layout, following each move.", "Вид ▾ → Тепловая карта: температура платы поверх разводки, обновляется после каждого перемещения."),
    (("board-export", "end"), "board-export", "Export ▾ in the Board window: files for the board maker, print and toner transfer, KiCad, STEP, MöbiusCAD and more.", "Экспорт ▾ в окне платы: файлы для изготовителя, печать и ЛУТ, KiCad, STEP, MöbiusCAD и другое."),
    # 12-13: files, keys
    (("files", "top"), "dlg-export", "File ▾ → Export sheet…: PDF (vector) or PNG, this sheet, each sheet or all in one PDF.", "Файл ▾ → Экспорт листа…: PDF (вектор) или PNG, этот лист, каждый лист отдельно или все в одном PDF."),
    (("files", "end"), "dlg-print", "File ▾ → Print…: this sheet, all sheets or the bill of materials.", "Файл ▾ → Печать…: этот лист, все листы или спецификация."),
    (("files", "end"), "dlg-share", "File ▾ → Share link…: the whole design packed into a link.", "Файл ▾ → Ссылка…: вся схема упакована в ссылку."),
    (("files", "end"), "dlg-vaults", "File ▾ → Vaults…: where projects and revisions are kept, on the server, in a folder or in this browser.", "Файл ▾ → Хранилища…: где хранятся проекты и ревизии, на сервере, в папке или в этом браузере."),
    (("keys", "top"), "dlg-keys", "F1: quick help with the tools, the mouse and every shortcut.", "F1: краткая справка об инструментах, мыши и всех сочетаниях клавиш."),
    # 18: AI
    (("ai", "top"), "menu-ai", "AI ▾: the assistant and every AI tool; Auto-tune works without a key.", "ИИ ▾: ассистент и все инструменты ИИ; автоподбор работает без ключа."),
    (("ai", "end"), "ai-pane", "The AI tab under the sheet: suggested questions, the conversation and the request box.", "Вкладка ИИ под листом: подсказанные вопросы, разговор и поле запроса."),
    (("ai-settings", "top"), "dlg-ai-settings", "AI ▾ → AI settings…: the provider, your key and the model.", "ИИ ▾ → Настройки ИИ…: провайдер, ваш ключ и модель."),
    (("ai-design", "top"), "dlg-ai-design", "AI ▾ → Design from a description…", "ИИ ▾ → Разработать по описанию…"),
]

def fig_html(name, cap):
    return f'<figure class="hf" data-fig="{name}"><figcaption>{cap}</figcaption></figure>'

def section_bounds(lines, sid):
    start = next(i for i, l in enumerate(lines) if f'id="{sid}"' in l)
    end = next((j for j in range(start + 1, len(lines)) if re.match(r'\s*<h[23][\s>]', lines[j]) or lines[j].startswith('<!-- ====')), len(lines))
    return start, end

def put(path, lang):
    lines = open(path, encoding="utf-8").read().split("\n")
    added = 0
    for where, name, en, ru in FIGS:
        if f'data-fig="{name}"' in "\n".join(lines) and name not in ("wire-draw", "inspector-tube", "cad-screen"):
            continue
        cap = ru if lang == "ru" else en
        sid, how = where[0], where[1]
        s, e = section_bounds(lines, sid)
        if any(f'data-fig="{name}"' in l for l in lines[s:e]):
            continue
        html = fig_html(name, cap)
        if how in ("top", "after"):
            lines.insert(s + 1, html)
        elif how == "end":
            k = e
            while k > s + 1 and lines[k - 1].strip() == "":
                k -= 1
            lines.insert(k, html)
        elif how == "li":
            n = where[2]
            lis = [i for i in range(s, e) if lines[i].lstrip().startswith("<li")]
            i = lis[n - 1]
            if not lines[i].rstrip().endswith("</li>"):
                raise SystemExit(f"{path}: list item {n} of {sid} is not on one line")
            lines[i] = lines[i].rstrip()[:-5] + html + "</li>"
        added += 1
    open(path, "w", encoding="utf-8").write("\n".join(lines))
    print(f"{path}: {added} figures added")

put(os.path.join(ROOT, "help.html"), "en")
put(os.path.join(ROOT, "help-ru.html"), "ru")
