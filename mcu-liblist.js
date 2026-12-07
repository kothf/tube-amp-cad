/* Arduino libraries from the Arduino library index (the list the Arduino IDE's Library Manager shows), for the
   Code tab's Build. No DOM in here: the build worker and the tests use the same code.

     McuLibList.INDEX                     where the index is
     McuLibList.gunzip(bytes)             → bytes (the index comes gzipped)
     McuLibList.compact(indexJson)        the index as the app keeps it: the newest version of every library an AVR
                                       board can use, [{ n, v, s, a, c, u, k, z, h, d, t }]
     McuLibList.search(list, words)       the libraries that match, best first
     McuLibList.forHeader(list, "DHT.h")  the libraries that bring that header, best first
     McuLibList.unzip(bytes)              → { path: Uint8Array } of a .zip (stored and deflated entries)
     McuLibList.sha256(bytes)             → hex
     McuLibList.layout(files)             a library's folder as the build wants it: { name, version, include: [dirs],
                                       sources: [paths], headers: [names], files: { path: bytes }, depends: [names] }
     McuLibList.buildWith(o), .finder()   a build that fetches the libraries the compiler misses
     McuLibList.cmp(a, b)                 version order ("1.10.0" after "1.9.2") */
(function (root) {
  "use strict";
  const INDEX = "https://downloads.arduino.cc/libraries/library_index.json.gz";

  const cmp = (a, b) => {
    const pa = String(a).split(/[.+-]/), pb = String(b).split(/[.+-]/);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const x = pa[i] === undefined ? "0" : pa[i], y = pb[i] === undefined ? "0" : pb[i], nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
      if (nx && ny) { if (+x !== +y) return +x - +y; } else if (x !== y) return nx ? 1 : ny ? -1 : x < y ? -1 : 1;   // 1.0.0 is after 1.0.0-beta
    }
    return 0;
  };

  async function pump(bytes, format) {
    const rd = new Blob([bytes]).stream().pipeThrough(new DecompressionStream(format)).getReader(), parts = []; let n = 0;
    for (;;) { const { value, done } = await rd.read(); if (done) break; parts.push(value); n += value.length; }
    const out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }
  const gunzip = bytes => pump(bytes, "gzip");

  async function sha256(bytes) {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)); let s = "";
    for (const b of d) s += (b < 16 ? "0" : "") + b.toString(16);
    return s;
  }

  // the newest version of every library that names AVR boards (or every board) as its own
  function compact(index) {
    const best = new Map();
    for (const l of index.libraries || []) {
      const ar = l.architectures || ["*"]; if (!ar.includes("*") && !ar.includes("avr")) continue;
      const was = best.get(l.name); if (!was || cmp(l.version, was.version) > 0) best.set(l.name, l);
    }
    const out = [];
    for (const l of best.values()) {
      const e = { n: l.name, v: l.version, s: l.sentence || "", a: String(l.author || "").replace(/\s*<[^>]*>/g, "").trim(), c: l.category || "", u: l.url, k: String(l.checksum || "").replace(/^SHA-256:/, ""), z: l.size || 0 };
      if (l.providesIncludes && l.providesIncludes.length) e.h = l.providesIncludes;
      if (l.dependencies && l.dependencies.length) e.d = l.dependencies.map(d => d.name);
      const ty = l.types || []; e.t = ty.includes("Arduino") ? 3 : ty.includes("Recommended") || ty.includes("Partner") ? 2 : 1;
      out.push(e);
    }
    out.sort((a, b) => a.n < b.n ? -1 : a.n > b.n ? 1 : 0);
    return out;
  }

  /* The well-known headers and the library the Arduino world means by them. The index does not say how much a
     library is used, and a header's name is often not its library's ("DHT.h" is in "DHT sensor library", next to
     forty others with DHT in their names), so the common ones are written down. Anything else is looked for by name. */
  const KNOWN = {
    "DHT.h": "DHT sensor library", "DHT_U.h": "DHT sensor library", "Adafruit_Sensor.h": "Adafruit Unified Sensor", "Adafruit_NeoPixel.h": "Adafruit NeoPixel", "FastLED.h": "FastLED",
    "OneWire.h": "OneWire", "DallasTemperature.h": "DallasTemperature", "Adafruit_GFX.h": "Adafruit GFX Library", "Adafruit_SSD1306.h": "Adafruit SSD1306", "Adafruit_SH110X.h": "Adafruit SH110X",
    "U8g2lib.h": "U8g2", "U8x8lib.h": "U8g2", "LiquidCrystal_I2C.h": "LiquidCrystal I2C", "IRremote.h": "IRremote", "IRremote.hpp": "IRremote", "AccelStepper.h": "AccelStepper", "MultiStepper.h": "AccelStepper",
    "Keypad.h": "Keypad", "RTClib.h": "RTClib", "TM1637Display.h": "TM1637", "MFRC522.h": "MFRC522", "PubSubClient.h": "PubSubClient", "ArduinoJson.h": "ArduinoJson", "Bounce2.h": "Bounce2",
    "Encoder.h": "Encoder", "TimerOne.h": "TimerOne", "Adafruit_BMP280.h": "Adafruit BMP280 Library", "Adafruit_BME280.h": "Adafruit BME280 Library", "Adafruit_BMP085.h": "Adafruit BMP085 Library",
    "NewPing.h": "NewPing", "max6675.h": "MAX6675 library", "TinyGPS++.h": "TinyGPSPlus", "TinyGPSPlus.h": "TinyGPSPlus", "Adafruit_MPU6050.h": "Adafruit MPU6050", "Adafruit_LSM6DSOX.h": "Adafruit LSM6DS", "Adafruit_BNO055.h": "Adafruit BNO055",
    "MD_MAX72xx.h": "MD_MAX72XX", "MD_Parola.h": "MD_Parola", "LedControl.h": "LedControl", "RF24.h": "RF24", "nRF24L01.h": "RF24", "SD.h": "SD", "Ethernet.h": "Ethernet",
    "Adafruit_PWMServoDriver.h": "Adafruit PWM Servo Driver Library", "Adafruit_INA219.h": "Adafruit INA219", "Adafruit_ADS1X15.h": "Adafruit ADS1X15", "Adafruit_MCP23X17.h": "Adafruit MCP23017 Arduino Library",
    "Adafruit_MCP23X08.h": "Adafruit MCP23017 Arduino Library", "PID_v1.h": "PID", "TimeLib.h": "Time", "CapacitiveSensor.h": "CapacitiveSensor", "Adafruit_ST7735.h": "Adafruit ST7735 and ST7789 Library",
    "Adafruit_ST7789.h": "Adafruit ST7735 and ST7789 Library", "Adafruit_ILI9341.h": "Adafruit ILI9341", "TFT.h": "TFT", "MsTimer2.h": "MsTimer2", "Keyboard.h": "Keyboard", "Mouse.h": "Mouse", "SimpleDHT.h": "SimpleDHT",
    "RH_ASK.h": "RadioHead", "RH_RF95.h": "RadioHead", "AFMotor.h": "Adafruit Motor Shield library", "Adafruit_MotorShield.h": "Adafruit Motor Shield V2 Library", "Adafruit_I2CDevice.h": "Adafruit BusIO",
    "Adafruit_SPIDevice.h": "Adafruit BusIO", "Adafruit_BusIO_Register.h": "Adafruit BusIO", "DS3231.h": "DS3231", "DS1307RTC.h": "DS1307RTC", "BH1750.h": "BH1750", "SevSeg.h": "SevSeg",
    "Adafruit_LEDBackpack.h": "Adafruit LED Backpack Library", "LowPower.h": "Low-Power", "SdFat.h": "SdFat", "Adafruit_AHTX0.h": "Adafruit AHTX0", "Adafruit_SHT31.h": "Adafruit SHT31 Library",
    "OneButton.h": "OneButton", "Button2.h": "Button2", "RotaryEncoder.h": "RotaryEncoder", "TaskScheduler.h": "TaskScheduler", "arduinoFFT.h": "arduinoFFT", "VL53L0X.h": "VL53L0X",
    "Adafruit_VL53L0X.h": "Adafruit_VL53L0X", "VL53L1X.h": "VL53L1X", "Adafruit_VL53L1X.h": "Adafruit_VL53L1X", "SharpIR.h": "SharpIR", "HX711.h": "HX711 Arduino Library", "ams_as5048b.h": "AMS_AS5048B", "Adafruit_MPR121.h": "Adafruit MPR121", "Adafruit_INA3221.h": "Adafruit INA3221 Library", "Adafruit_MAX1704X.h": "Adafruit MAX1704X", "QTRSensors.h": "QTRSensors", "LiquidCrystal_PCF8574.h": "LiquidCrystal_PCF8574", "hd44780.h": "hd44780", "Adafruit_MAX31855.h": "Adafruit MAX31855 library", "Adafruit_MAX31865.h": "Adafruit MAX31865 library",
    "Adafruit_TCS34725.h": "Adafruit TCS34725", "Adafruit_ADXL345_U.h": "Adafruit ADXL345", "Adafruit_HMC5883_U.h": "Adafruit HMC5883 Unified", "MPU6050.h": "MPU6050",
    "QMC5883LCompass.h": "QMC5883LCompass", "Ultrasonic.h": "Ultrasonic", "Adafruit_MLX90614.h": "Adafruit MLX90614 Library", "SoftPWM.h": "SoftPWM", "TimerThree.h": "TimerThree",
    "Adafruit_TFTLCD.h": "Adafruit TFTLCD Library", "MCUFRIEND_kbv.h": "MCUFRIEND_kbv", "TouchScreen.h": "Adafruit TouchScreen", "Adafruit_Fingerprint.h": "Adafruit Fingerprint Sensor Library",
    "DFRobotDFPlayerMini.h": "DFRobotDFPlayerMini", "TMRpcm.h": "TMRpcm", "Firmata.h": "Firmata", "ezButton.h": "ezButton", "EasyButton.h": "EasyButton", "AltSoftSerial.h": "AltSoftSerial",
    "NeoSWSerial.h": "NeoSWSerial", "PinChangeInterrupt.h": "PinChangeInterrupt", "EnableInterrupt.h": "EnableInterrupt", "ArduinoSTL.h": "ArduinoSTL", "avdweb_Switch.h": "Switch", "LCD_I2C.h": "LCD_I2C",
    "SparkFun_APDS9960.h": "SparkFun APDS9960 RGB and Gesture Sensor", "MAX30105.h": "SparkFun MAX3010x Pulse and Proximity Sensor Library", "INA226.h": "INA226", "ACS712.h": "ACS712", "GyverOLED.h": "GyverOLED",
    "microDS18B20.h": "microDS18B20", "EncButton.h": "EncButton", "GyverTM1637.h": "GyverTM1637", "Adafruit_TinyUSB.h": "Adafruit TinyUSB Library"
  };
  const POPULAR = new Set(Object.values(KNOWN));

  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function search(list, words, limit) {
    const q = norm(words).split(" ").filter(Boolean); if (!q.length) return [];
    const whole = q.join(" "), hits = [];
    for (const l of list) {
      const name = norm(l.name || l.n), rest = norm(l.s + " " + l.a + " " + (l.h || []).join(" ")); let score = 0, ok = true;
      for (const w of q) { if (name.split(" ").includes(w)) score += 8; else if (name.includes(w)) score += 5; else if (rest.includes(w)) score += 1; else { ok = false; break; } }
      if (!ok) continue;
      if (name === whole) score += 40; else if (name.startsWith(whole)) score += 10;
      hits.push({ l, score: score + l.t * 2 + (POPULAR.has(l.n) ? 12 : 0) - name.length / 200 });
    }
    hits.sort((a, b) => b.score - a.score || (a.l.n < b.l.n ? -1 : 1));
    return hits.slice(0, limit || 50).map(h => h.l);
  }

  /* Who brings a header. The index's own lists of headers are thin (most libraries give none) and some name
     another library's header, so a library named as the header ("DHT.h" → no; "OneWire.h" → OneWire;
     "Adafruit_GFX.h" → Adafruit GFX Library) comes before one that only lists it. */
  function forHeader(list, header) {
    const base = String(header).replace(/^.*\//, ""), stem = norm(base.replace(/\.h(pp)?$/i, "")), flat = stem.replace(/ /g, ""), hits = [];
    for (const l of list) {
      const name = norm(l.n).replace(/ (arduino )?library$/, ""), lists = !!(l.h && l.h.includes(base)), named = name === stem || name.replace(/ /g, "") === flat;
      const starts = !named && flat.length >= 3 && (name.startsWith(stem + " ") || name.replace(/ /g, "").startsWith(flat)), known = KNOWN[base] === l.n;
      if (!lists && !named && !starts && !known) continue;
      hits.push({ l, score: (known ? 100 : 0) + (named ? 20 : 0) + (lists ? 6 : 0) + (lists && l.h.length === 1 ? 2 : 0) + (starts ? 3 : 0) + (POPULAR.has(l.n) ? 4 : 0) + l.t * 3 - name.length / 100 });
    }
    hits.sort((a, b) => b.score - a.score || (a.l.n < b.l.n ? -1 : 1));
    return hits.map(h => h.l);
  }

  async function unzip(bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), v = new DataView(u.buffer, u.byteOffset, u.byteLength), files = {};
    let e = u.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("not a .zip file");
    const count = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true); const td = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (v.getUint32(p, true) !== 0x02014b50) throw new Error("the .zip file's list is damaged");
      const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), usize = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
      const name = td.decode(u.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
      if (name.endsWith("/")) continue;
      const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = u.subarray(start, start + csize);
      if (method === 0) files[name] = raw; else if (method === 8) { files[name] = await pump(raw, "deflate-raw"); if (files[name].length !== usize) throw new Error(name + ": the .zip file is damaged"); }
      else throw new Error(name + ": packed in a way this reader does not know");
    }
    return files;
  }

  /* A library's files as the Arduino build takes them. With a src/ folder: every source below it, src/ on the
     include path. Without: the sources of the folder itself and of utility/, both on the path. */
  function layout(all) {
    let paths = Object.keys(all).filter(p => !/(^|\/)(__MACOSX|\.git|\.github)\//.test(p)); if (!paths.length) throw new Error("the library's file is empty");
    const top = paths[0].split("/")[0], strip = paths.every(p => p.startsWith(top + "/")) ? top.length + 1 : 0;
    const files = {}; for (const p of paths) files[p.slice(strip)] = all[p];
    paths = Object.keys(files);
    const props = {}; if (files["library.properties"]) for (const l of new TextDecoder().decode(files["library.properties"]).split(/\r?\n/)) { const m = /^\s*([\w.]+)\s*=\s*(.*?)\s*$/.exec(l); if (m) props[m[1]] = m[2]; }
    const hasSrc = paths.some(p => p.startsWith("src/")), isSrc = p => /\.(cpp|c|S)$/.test(p), isHdr = p => /\.(h|hpp)$/.test(p);
    // what is built: all of src/, or the folder itself and utility/. What the compiler can read: all of src/, or
    // every folder but the examples (an old library includes "util/x.h" from beside itself)
    const mine = hasSrc ? paths.filter(p => p.startsWith("src/")) : paths.filter(p => !p.includes("/") || /^utility\/[^/]+$/.test(p));
    const seen = hasSrc ? mine : paths.filter(p => !/^(examples?|extras?|docs?|tests?|keywords\.txt)(\/|$)/i.test(p));
    const keep = {}; for (const p of seen) if (isSrc(p) || isHdr(p) || /\.(inc|ipp|tpp|def|inl)$/.test(p)) keep[p] = files[p];
    const include = hasSrc ? ["src"] : [""], headers = seen.filter(isHdr).map(p => hasSrc ? p.slice(4) : p);
    return {
      name: props.name || top.replace(/-[\d.]+$/, "").replace(/_/g, " "), version: props.version || "", sentence: props.sentence || "", include, own: hasSrc ? [] : paths.some(p => p.startsWith("utility/")) ? ["utility"] : [],
      sources: mine.filter(isSrc).sort(), headers, files: keep, depends: String(props.depends || "").split(",").map(s => s.replace(/\(.*$/, "").trim()).filter(Boolean),
      architectures: String(props.architectures || "*").split(",").map(s => s.trim()), precompiled: /^(true|full)$/.test(props.precompiled || "")
    };
  }

  /* A build that adds what is missing: when the compiler asks for a header no library of the sketch has, the
     library that brings it is found and fetched (o.find(header, libs) → a layout with .entry, or null) and the
     build is run again. Only what the code really includes is added.
       o: { code, target, manifest, env, onStep, libs: [layouts], find, build (McuBuild.build) }
       → the build's result, with added: [{ name, version, header, entry }] */
  async function buildWith(o) {
    const libs = (o.libs || []).slice(), added = [];
    for (let round = 0; ; round++) {
      const r = await o.build({ code: o.code, target: o.target, manifest: o.manifest, env: o.env, onStep: o.onStep, libs });
      const miss = r.ok ? null : r.errors.find(e => e.missing);
      r.added = added; r.all = libs;
      if (!miss || round >= 12 || !o.find) return r;
      let lay = null;
      try {
        if (o.onStep) o.onStep({ step: "find", header: miss.missing });
        lay = await o.find(miss.missing, libs, o.onStep);
      } catch (e) { miss.text += `. The library that brings it could not be fetched: ${e && e.message || e}`; return r; }
      if (!lay) { miss.text += ", and no library of the Arduino list is known to bring it"; return r; }
      libs.push(lay); added.push({ name: lay.name, version: lay.version, header: miss.missing, entry: lay.entry });
    }
  }
  /* The usual o.find, over the index (list() → the compact list) and fetch(entry) → layout. First the libraries
     that the sketch's own libraries name as needed (library.properties' depends): each is fetched and asked for
     the header. Then the library the index gives for the header. */
  const finder = (list, fetch) => async (header, libs, say) => {
    const all = await list(), has = n => libs.some(l => l.name === n), base = String(header).replace(/^.*\//, "");
    const got = async e => { if (say) say({ step: "add", name: e.n, header }); const lay = await fetch(e); lay.entry = e; return lay; };
    const seen = new Set(), queue = libs.flatMap(l => l.depends || []);
    while (queue.length) {
      const n = queue.shift(); if (seen.has(n) || has(n)) continue; seen.add(n);
      const e = all.find(l => l.n === n); if (!e) continue;
      let lay = null; try { lay = await got(e); } catch (x) { continue; }
      if (lay.headers.includes(header) || lay.headers.includes(base)) return lay;
      queue.push(...(lay.depends || []));
    }
    // the index's candidates, best first; one that turns out not to have the file is passed over (four are tried)
    let tries = 0;
    for (const e of forHeader(all, header)) { if (has(e.n)) continue; if (++tries > 4) break; let lay = null; try { lay = await got(e); } catch (x) { continue; } if (lay.headers.includes(header) || lay.headers.includes(base)) return lay; }
    return null;
  };

  root.McuLibList = { INDEX, KNOWN, cmp, gunzip, sha256, compact, search, forHeader, unzip, layout, buildWith, finder };
})(typeof window !== "undefined" ? window : globalThis);
