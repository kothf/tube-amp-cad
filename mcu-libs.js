/* =============================================================================
   Display libraries for the sketch interpreter (mcu-sketch.js): Wire, LiquidCrystal,
   LiquidCrystal_I2C, Adafruit_GFX with Adafruit_SSD1306 / Adafruit_SH1106G / Adafruit_PCD8544,
   LedControl (MAX7219 modules), TM1637Display (TM1637 modules), Adafruit NeoPixel (WS2812B), Adafruit LED Backpack (HT16K33: Adafruit_8x8matrix, Adafruit_7segment),
   and the common part of U8g2.

   Each one drives the board's pins as the real library does, from its own source: the same
   start-up sequence, the same commands, the same bytes and the same timing (Wire bit by bit at
   its clock, the 4-bit nibbles with their enable pulses, software SPI). The display modules
   (sim-lcd.js) read those pins, so a wrong wire, address or pin number shows as it would.

   The interpreter asks this file what the libraries declare (HEADERS: classes, objects,
   constants; methodOf) and, when a sketch runs, for its objects (runtime).
   ============================================================================= */
/* eslint-disable require-yield -- every library method is a generator, so the sketch calls each with yield* */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------------------
  // What each header declares. A method is "return/min args/max args".
  // ---------------------------------------------------------------------------
  const PRINT = { print: "size_t/1/2", println: "size_t/0/2", write: "size_t/1/2", printf: "size_t/1/20" };
  const GFX = Object.assign({}, PRINT, {
    begin: "bool/0/4", display: "void/0", clearDisplay: "void/0", invertDisplay: "void/1", dim: "void/1",
    drawPixel: "void/3", drawLine: "void/5", drawFastHLine: "void/4", drawFastVLine: "void/4", drawRect: "void/5", fillRect: "void/5",
    fillScreen: "void/1", drawCircle: "void/4", fillCircle: "void/4", drawRoundRect: "void/6", fillRoundRect: "void/6",
    drawTriangle: "void/7", fillTriangle: "void/7", drawBitmap: "void/6/7", drawXBitmap: "void/6", drawChar: "void/6/7",
    setCursor: "void/2", getCursorX: "int16_t/0", getCursorY: "int16_t/0", setTextSize: "void/1/2", setTextColor: "void/1/2",
    setTextWrap: "void/1", cp437: "void/0/1", setRotation: "void/1", getRotation: "uint8_t/0", width: "int16_t/0", height: "int16_t/0",
    getPixel: "bool/2", ssd1306_command: "void/1", oled_command: "void/1", startscrollright: "void/2", startscrollleft: "void/2",
    startscrolldiagright: "void/2", startscrolldiagleft: "void/2", stopscroll: "void/0", setContrast: "void/1", setBias: "void/1",
    getContrast: "uint8_t/0", setFont: "void/0/1"
  });
  const LCD = Object.assign({}, PRINT, {
    begin: "void/0/3", clear: "void/0", home: "void/0", setCursor: "void/2", noDisplay: "void/0", display: "void/0",
    noCursor: "void/0", cursor: "void/0", noBlink: "void/0", blink: "void/0", scrollDisplayLeft: "void/0", scrollDisplayRight: "void/0",
    leftToRight: "void/0", rightToLeft: "void/0", autoscroll: "void/0", noAutoscroll: "void/0", createChar: "void/2", command: "void/1",
    setRowOffsets: "void/4"
  });
  // LedControl (1.0.6, Eberhard Fahle's): MAX7219/MAX7221 chips bit-banged on three pins
  const LEDCTL = { getDeviceCount: "int/0", shutdown: "void/2", setScanLimit: "void/2", setIntensity: "void/2", clearDisplay: "void/1", setLed: "void/4", setRow: "void/3", setColumn: "void/3", setDigit: "void/4", setChar: "void/4" };
  // Adafruit NeoPixel (1.12): WS2812B pixels bit by bit on one pin
  const NEOPIXEL = { begin: "void/0", show: "void/0", setPin: "void/1", setPixelColor: "void/2/5", fill: "void/0/3", setBrightness: "void/1", clear: "void/0", updateLength: "void/1", updateType: "void/1",
    canShow: "bool/0", getBrightness: "uint8_t/0", getPin: "int16_t/0", numPixels: "uint16_t/0", getPixelColor: "uint32_t/1", Color: "uint32_t/3/4", ColorHSV: "uint32_t/1/3", gamma32: "uint32_t/1", gamma8: "uint8_t/1" };
  // TM1637Display (1.2.1, Avishay Orpaz's): the TM1637 modules on CLK and DIO
  const TM1637 = { setBrightness: "void/1/2", setSegments: "void/1/3", clear: "void/0", showNumberDec: "void/1/4", showNumberDecEx: "void/1/5", showNumberHexEx: "void/1/5", encodeDigit: "uint8_t/1" };
  // Adafruit LED Backpack (1.5): the HT16K33 backpacks over Wire
  const BACKPACK = { begin: "bool/0/2", setDisplayState: "void/1", setBrightness: "void/1", blinkRate: "void/1", writeDisplay: "void/0", clear: "void/0" };
  const MATRIX8 = Object.assign({}, BACKPACK, Object.fromEntries(Object.entries(GFX).filter(([k]) => !/^(begin|display|clearDisplay|invertDisplay|dim|ssd1306_command|oled_command|startscroll\w+|stopscroll|setContrast|setBias|getContrast)$/.test(k))));
  const SEG7 = Object.assign({}, BACKPACK, { print: "void/0/2", println: "void/0/2", write: "size_t/1/2", writeDigitRaw: "void/2", writeDigitNum: "void/2/3", writeDigitAscii: "void/2/3", drawColon: "void/1", writeColon: "void/0", printNumber: "void/1/2", printFloat: "void/1/3", printError: "void/0" });
  const LCD_I2C = Object.assign({}, LCD, { init: "void/0", backlight: "void/0", noBacklight: "void/0", setBacklight: "void/1", printstr: "void/1", load_custom_character: "void/2", on: "void/0", off: "void/0" });
  const U8G2 = Object.assign({}, PRINT, {
    begin: "bool/0", initDisplay: "void/0", clearBuffer: "void/0", sendBuffer: "void/0", clearDisplay: "void/0", clear: "void/0",
    firstPage: "void/0", nextPage: "uint8_t/0", setFont: "void/1", setFontMode: "void/1", setDrawColor: "void/1", setBitmapMode: "void/1",
    setFontPosBaseline: "void/0", setFontPosTop: "void/0", setFontPosCenter: "void/0", setFontPosBottom: "void/0", setFontDirection: "void/1",
    drawStr: "uint16_t/3", drawUTF8: "uint16_t/3", drawGlyph: "uint16_t/3", getStrWidth: "uint16_t/1", getUTF8Width: "uint16_t/1",
    drawPixel: "void/2", drawLine: "void/4", drawHLine: "void/3", drawVLine: "void/3", drawFrame: "void/4", drawBox: "void/4",
    drawRFrame: "void/5", drawRBox: "void/5", drawCircle: "void/3/4", drawDisc: "void/3/4", drawTriangle: "void/6",
    drawXBM: "void/5", drawXBMP: "void/5", drawBitmap: "void/5", setCursor: "void/2", getDisplayWidth: "uint16_t/0", getDisplayHeight: "uint16_t/0",
    getWidth: "uint16_t/0", getHeight: "uint16_t/0", getAscent: "int8_t/0", getDescent: "int8_t/0", getMaxCharHeight: "int8_t/0", getMaxCharWidth: "int8_t/0",
    setContrast: "void/1", setPowerSave: "void/1", setFlipMode: "void/1", enableUTF8Print: "void/0", setBusClock: "void/1", setI2CAddress: "void/1",
    home: "void/0", updateDisplay: "void/0", getBufferTileHeight: "uint8_t/0", getBufferTileWidth: "uint8_t/0", getCursorX: "int16_t/0", getCursorY: "int16_t/0"
  });
  const WIRE = { begin: "void/0/3", end: "void/0", setClock: "void/1", beginTransmission: "void/1", write: "size_t/1/2", endTransmission: "uint8_t/0/1", requestFrom: "uint8_t/2/3", available: "int/0", read: "int/0", peek: "int/0", setTimeOut: "void/1", setWireTimeout: "void/0/2" };
  const COLORS_OLED = { SSD1306_WHITE: 1, SSD1306_BLACK: 0, SSD1306_INVERSE: 2, WHITE: 1, BLACK: 0, INVERSE: 2, SSD1306_SWITCHCAPVCC: 2, SSD1306_EXTERNALVCC: 1 };
  const SPI_M = { begin: "void/0/4", end: "void/0", beginTransaction: "void/1", endTransaction: "void/0", transfer: "uint8_t/1/2", transfer16: "uint16_t/1", setBitOrder: "void/1", setDataMode: "void/1", setClockDivider: "void/1", setFrequency: "void/1" };
  const ONEWIRE = { reset: "uint8_t/0", write: "void/1/2", read: "uint8_t/0", write_bit: "void/1", read_bit: "uint8_t/0", select: "void/1", skip: "void/0", search: "bool/1/2", reset_search: "void/0", depower: "void/0", write_bytes: "void/2/3", read_bytes: "void/2" };
  const DALLAS = { begin: "void/0", getDeviceCount: "uint8_t/0", getDS18Count: "uint8_t/0", requestTemperatures: "void/0", requestTemperaturesByIndex: "bool/1", requestTemperaturesByAddress: "bool/1", getTempCByIndex: "float/1", getTempFByIndex: "float/1",
    getTempC: "float/1", getTempF: "float/1", getAddress: "bool/2", validAddress: "bool/1", isConnected: "bool/1", setResolution: "void/1/2", getResolution: "uint8_t/0/1", setWaitForConversion: "void/1", getWaitForConversion: "bool/0",
    isConversionComplete: "bool/0", toFahrenheit: "float/1", toCelsius: "float/1", isParasitePowerMode: "bool/0", millisToWaitForConversion: "int16_t/0/1" };
  // IRremote (4.x; the 2.x names too): the receiver. Sending (IrSender) is not in the simulation
  const IRRECV = { begin: "void/1/3", enableIRIn: "void/0", disableIRIn: "void/0", start: "void/0", stop: "void/0", end: "void/0", decode: "bool/0/1", resume: "void/0", isIdle: "bool/0", available: "bool/0", blink13: "void/1",
    printIRResultShort: "void/1/2", printIRSendUsage: "void/1", printIRResultRawFormatted: "void/1/2", printIRResultMinimal: "void/1", getProtocolString: "String/0", setReceivePin: "void/1" };
  const IR_PROTO = { UNKNOWN: 0, PULSE_WIDTH: 1, PULSE_DISTANCE: 2, APPLE: 3, DENON: 4, JVC: 5, LG: 6, LG2: 7, NEC: 8, NEC2: 9, ONKYO: 10, PANASONIC: 11, KASEIKYO: 12, RC5: 17, RC6: 18, SAMSUNG: 19, SAMSUNGLG: 20, SAMSUNG48: 21, SHARP: 22, SONY: 23 };
  const IRREMOTE = { lib: "IRremote", classes: { IRrecv: IRRECV, IRsend: {} }, objects: { IrReceiver: "IRrecv", IrSender: "IRsend" }, fields: { IRrecv: { decodedIRData: "IRData" } },
    consts: Object.assign({ IRDATA_FLAGS_EMPTY: 0, IRDATA_FLAGS_IS_REPEAT: 1, IRDATA_FLAGS_IS_AUTO_REPEAT: 2, IRDATA_FLAGS_PARITY_FAILED: 4, IRDATA_FLAGS_TOGGLE_BIT: 8, IRDATA_FLAGS_WAS_OVERFLOW: 0x40, IRDATA_FLAGS_IS_MSB_FIRST: 0x80, ENABLE_LED_FEEDBACK: 1, DISABLE_LED_FEEDBACK: 0, REPEAT: 0xFFFFFFFF, RAW_BUFFER_LENGTH: 200, VERSION_IRREMOTE: "4.4.1" }, IR_PROTO),
    pre: "struct IRData { int protocol; uint16_t address; uint16_t command; uint16_t extra; uint32_t decodedRawData; uint16_t numberOfBits; uint8_t flags; }; struct decode_results { int decode_type; uint16_t address; uint32_t value; uint16_t bits; uint16_t command; bool isRepeat; uint16_t rawlen; bool overflow; };" };
  // two libraries share the name ACS712.h: Rob Tillaart's (ACS712 ACS(A0, 5.0, 1023, 185)) and rkoptev's
  // (ACS712 sensor(ACS712_05B, A0)); the constructor's first argument tells which one a sketch means
  const ACS_M = { mA_DC: "float/0/1", mA_AC: "float/0/2", mA_AC_sampling: "float/0/2", mA_peak2peak: "float/0/2", autoMidPoint: "int/0/2", autoMidPointDC: "int/0/1", setMidPoint: "int/1", getMidPoint: "int/0", incMidPoint: "int/0", decMidPoint: "int/0", resetMidPoint: "int/0",
    setFormFactor: "void/0/1", getFormFactor: "float/0", setNoisemV: "void/0/1", getNoisemV: "int/0", mVNoiseLevel: "float/0/2", suppressNoise: "void/1", setmVperAmp: "void/1", getmVperAmp: "float/0", getmAPerStep: "float/0", getAmperePerStep: "float/0",
    detectFrequency: "float/0/1", setMicrosAdjust: "void/0/1", getMicrosAdjust: "float/0", getMinimum: "int/0/1", getMaximum: "int/0/1",
    calibrate: "int/0", setZeroPoint: "void/1", setSensitivity: "void/1", getCurrentDC: "float/0", getCurrentAC: "float/0/1" };
  const ACS_LIB = { lib: "ACS712", classes: { ACS712: ACS_M }, consts: { ACS712_05B: 0x7105, ACS712_20A: 0x7120, ACS712_30A: 0x7130, ACS712_FF_SINUS: Math.SQRT1_2, ACS712_FF_SQUARE: 1, ACS712_FF_TRIANGLE: 1 / Math.sqrt(3), ACS712_FF_SAWTOOTH: 1 / Math.sqrt(3), ACS712_DEFAULT_FREQ: 50, ACS712_DEFAULT_NOISE: 21, ACS712_LIB_VERSION: "0.3.10" } };
  // Stepper (Arduino's own) and AccelStepper; "AccelStepper::DRIVER" and its like are constants here
  const ACCEL_M = { moveTo: "void/1", move: "void/1", run: "bool/0", runSpeed: "bool/0", setMaxSpeed: "void/1", maxSpeed: "float/0", setAcceleration: "void/1", acceleration: "float/0", setSpeed: "void/1", speed: "float/0",
    distanceToGo: "long/0", targetPosition: "long/0", currentPosition: "long/0", setCurrentPosition: "void/1", runToPosition: "void/0", runSpeedToPosition: "bool/0", runToNewPosition: "void/1", stop: "void/0", isRunning: "bool/0",
    disableOutputs: "void/0", enableOutputs: "void/0", setMinPulseWidth: "void/1", setEnablePin: "void/0/1", setPinsInverted: "void/0/5" };
  // WiFi and the web server of the ESP boards (the ESP32 core's WiFi.h and WebServer.h, the ESP8266's ESP8266WiFi.h and
  // ESP8266WebServer.h): the board joins a made-up network, and what a browser would ask comes from the Code tab
  const WIFI_M = { begin: "int/0/5", status: "int/0", localIP: "IPAddress/0", softAP: "bool/1/5", softAPIP: "IPAddress/0", softAPConfig: "bool/3", config: "bool/1/5", mode: "bool/1", getMode: "int/0", disconnect: "bool/0/2", reconnect: "bool/0",
    isConnected: "bool/0", SSID: "String/0/1", RSSI: "int/0/1", macAddress: "String/0", softAPmacAddress: "String/0", BSSIDstr: "String/0/1", gatewayIP: "IPAddress/0", subnetMask: "IPAddress/0", dnsIP: "IPAddress/0/1", setHostname: "bool/1", hostname: "bool/1", getHostname: "String/0",
    setSleep: "bool/1", setAutoReconnect: "bool/1", setAutoConnect: "bool/1", persistent: "void/1", softAPgetStationNum: "int/0", softAPdisconnect: "bool/0/1", waitForConnectResult: "int/0/1", scanNetworks: "int/0/4", scanComplete: "int/0", scanDelete: "void/0", channel: "int/0/1", setTxPower: "bool/1", psk: "String/0", encryptionType: "int/1" };
  const WEB_M = { pathArg: "String/1", chunkedResponseModeStart: "void/1/2", chunkedResponseFinalize: "void/0", on: "void/2/4", onNotFound: "void/1", begin: "void/0/1", handleClient: "void/0", send: "void/1/3", send_P: "void/3/4", sendHeader: "void/2/3", sendContent: "void/1/2", sendContent_P: "void/1/2", setContentLength: "void/1", arg: "String/1", args: "int/0", argName: "String/1", hasArg: "bool/1",
    uri: "String/0", method: "int/0", header: "String/1", hasHeader: "bool/1", headers: "int/0", hostHeader: "String/0", enableCORS: "void/0/1", collectHeaders: "void/0/2", close: "void/0", stop: "void/0", authenticate: "bool/2", requestAuthentication: "void/0/4", client: "WiFiClient/0" };
  const TCP_M = { begin: "void/0/1", available: "WiFiClient/0", accept: "WiFiClient/0", hasClient: "bool/0", setNoDelay: "void/1", close: "void/0", stop: "void/0", end: "void/0" };
  const CLIENT_M = Object.assign({}, PRINT, { connected: "bool/0", available: "int/0", read: "int/0", peek: "int/0", readStringUntil: "String/1", readString: "String/0", flush: "void/0", clear: "void/0", stop: "void/0", connect: "int/2/3", remoteIP: "IPAddress/0", setTimeout: "void/1", setNoDelay: "void/1" });
  const NET_CONSTS = { WL_NO_SHIELD: 255, WL_IDLE_STATUS: 0, WL_NO_SSID_AVAIL: 1, WL_SCAN_COMPLETED: 2, WL_CONNECTED: 3, WL_CONNECT_FAILED: 4, WL_CONNECTION_LOST: 5, WL_DISCONNECTED: 6, WIFI_OFF: 0, WIFI_STA: 1, WIFI_AP: 2, WIFI_AP_STA: 3, WIFI_MODE_NULL: 0, WIFI_MODE_STA: 1, WIFI_MODE_AP: 2, WIFI_MODE_APSTA: 3,
    HTTP_ANY: 0, HTTP_GET: 1, HTTP_HEAD: 2, HTTP_POST: 3, HTTP_PUT: 4, HTTP_PATCH: 5, HTTP_DELETE: 6, HTTP_OPTIONS: 7, CONTENT_LENGTH_UNKNOWN: -1, CONTENT_LENGTH_NOT_SET: -2, WIFI_PS_NONE: 0, WIFI_AUTH_OPEN: 0, WIFI_POWER_19_5dBm: 78 };
  const NET_ARCH = ["esp32", "esp8266"];
  const WIFI_H = { lib: "WiFi", arch: NET_ARCH, classes: { WiFiClass: WIFI_M, WiFiServer: TCP_M, WiFiClient: CLIENT_M, NetworkServer: TCP_M, NetworkClient: CLIENT_M, IPAddress: { toString: "String/0" } }, alias: { NetworkServer: "WiFiServer", NetworkClient: "WiFiClient" }, objects: { WiFi: "WiFiClass" }, consts: NET_CONSTS };
  const WEB_H = { lib: "WebServer", arch: NET_ARCH, classes: { WebServer: WEB_M, ESP8266WebServer: WEB_M }, consts: {}, uses: ["WiFi.h"] };
  const MDNS_H = { lib: "mDNS", arch: NET_ARCH, classes: { MDNSResponder: { begin: "bool/1/2", addService: "void/3", update: "void/0", end: "void/0" } }, objects: { MDNS: "MDNSResponder" }, consts: {}, uses: ["WiFi.h"] };
  // Adafruit Unified Sensor (1.1): the event the motion sensor libraries fill (its union written as separate vectors)
  const SENSOR_PRE = "struct sensors_vec_t { float x; float y; float z; float roll; float pitch; float heading; int8_t status; }; struct sensors_event_t { int32_t version; int32_t sensor_id; int32_t type; int32_t timestamp; sensors_vec_t acceleration; sensors_vec_t gyro; sensors_vec_t magnetic; sensors_vec_t orientation; float temperature; float distance; float light; float pressure; float relative_humidity; float current; float voltage; };";
  const SENSOR_C = { SENSORS_GRAVITY_STANDARD: 9.80665, SENSORS_GRAVITY_EARTH: 9.80665, SENSORS_DPS_TO_RADS: 0.017453293, SENSORS_RADS_TO_DPS: 57.29577793, SENSORS_GAUSS_TO_MICROTESLA: 100, SENSOR_TYPE_ACCELEROMETER: 1, SENSOR_TYPE_MAGNETIC_FIELD: 2, SENSOR_TYPE_ORIENTATION: 3, SENSOR_TYPE_GYROSCOPE: 4, SENSOR_TYPE_AMBIENT_TEMPERATURE: 13, SENSOR_TYPE_GRAVITY: 9, SENSOR_TYPE_LINEAR_ACCELERATION: 10 };
  const SENSOR_H = { lib: "Adafruit Unified Sensor", classes: {}, consts: SENSOR_C, pre: SENSOR_PRE };
  const IMU_HEADERS = {
    "Adafruit_Sensor.h": SENSOR_H,
    "Adafruit_MPU6050.h": { lib: "Adafruit MPU6050", pre: SENSOR_PRE, uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_MPU6050: { begin: "bool/0/3", reset: "void/0", getEvent: "bool/3", setAccelerometerRange: "void/1", getAccelerometerRange: "int/0", setGyroRange: "void/1", getGyroRange: "int/0", setFilterBandwidth: "void/1", getFilterBandwidth: "int/0",
      setSampleRateDivisor: "void/1", getSampleRateDivisor: "uint8_t/0", enableSleep: "void/1", enableCycle: "void/1", setTemperatureStandby: "void/1", setClock: "void/1", getClock: "int/0", setHighPassFilter: "void/1", setInterruptPinPolarity: "void/1", setInterruptPinLatch: "void/1", setFsyncSampleOutput: "void/1", setI2CBypass: "void/1",
      setMotionInterrupt: "void/1", setMotionDetectionThreshold: "void/1", setMotionDetectionDuration: "void/1", getMotionInterruptStatus: "bool/0" } },
      consts: Object.assign({ MPU6050_I2CADDR_DEFAULT: 0x68, MPU6050_RANGE_2_G: 0, MPU6050_RANGE_4_G: 1, MPU6050_RANGE_8_G: 2, MPU6050_RANGE_16_G: 3, MPU6050_RANGE_250_DEG: 0, MPU6050_RANGE_500_DEG: 1, MPU6050_RANGE_1000_DEG: 2, MPU6050_RANGE_2000_DEG: 3,
        MPU6050_BAND_260_HZ: 0, MPU6050_BAND_184_HZ: 1, MPU6050_BAND_94_HZ: 2, MPU6050_BAND_44_HZ: 3, MPU6050_BAND_21_HZ: 4, MPU6050_BAND_10_HZ: 5, MPU6050_BAND_5_HZ: 6, MPU6050_HIGHPASS_DISABLE: 0, MPU6050_HIGHPASS_5_HZ: 1, MPU6050_HIGHPASS_2_5_HZ: 2, MPU6050_HIGHPASS_1_25_HZ: 3, MPU6050_HIGHPASS_0_63_HZ: 4, MPU6050_HIGHPASS_HOLD: 7,
        MPU6050_INTR_8MHz: 0, MPU6050_PLL_GYROX: 1, MPU6050_PLL_GYROY: 2, MPU6050_PLL_GYROZ: 3, MPU6050_STOP: 7 }, SENSOR_C) },
    "Adafruit_ADXL345_U.h": { lib: "Adafruit ADXL345", pre: SENSOR_PRE, uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_ADXL345_Unified: { begin: "bool/0/1", setRange: "void/1", getRange: "int/0", setDataRate: "void/1", getDataRate: "int/0", getEvent: "bool/1", getX: "int16_t/0", getY: "int16_t/0", getZ: "int16_t/0", writeRegister: "void/2", readRegister: "uint8_t/1", getDeviceID: "uint8_t/0" } },
      consts: Object.assign({ ADXL345_DEFAULT_ADDRESS: 0x53, ADXL345_RANGE_2_G: 0, ADXL345_RANGE_4_G: 1, ADXL345_RANGE_8_G: 2, ADXL345_RANGE_16_G: 3, ADXL345_MG2G_MULTIPLIER: 0.004, ADXL345_DATARATE_3200_HZ: 15, ADXL345_DATARATE_1600_HZ: 14, ADXL345_DATARATE_800_HZ: 13, ADXL345_DATARATE_400_HZ: 12, ADXL345_DATARATE_200_HZ: 11, ADXL345_DATARATE_100_HZ: 10, ADXL345_DATARATE_50_HZ: 9, ADXL345_DATARATE_25_HZ: 8, ADXL345_DATARATE_12_5_HZ: 7, ADXL345_DATARATE_6_25HZ: 6 }, SENSOR_C) },
    "Adafruit_HMC5883_U.h": { lib: "Adafruit HMC5883 Unified", pre: SENSOR_PRE, uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_HMC5883_Unified: { begin: "bool/0", setMagGain: "void/1", getEvent: "bool/1" } },
      consts: Object.assign({ HMC5883_ADDRESS_MAG: 0x1e, HMC5883_MAGGAIN_1_3: 0x20, HMC5883_MAGGAIN_1_9: 0x40, HMC5883_MAGGAIN_2_5: 0x60, HMC5883_MAGGAIN_4_0: 0x80, HMC5883_MAGGAIN_4_7: 0xa0, HMC5883_MAGGAIN_5_6: 0xc0, HMC5883_MAGGAIN_8_1: 0xe0 }, SENSOR_C) },
    "QMC5883LCompass.h": { lib: "QMC5883LCompass", uses: ["Wire.h"], classes: { QMC5883LCompass: { init: "void/0", setADDR: "void/1", setMode: "void/4", setReset: "void/0", setMagneticDeclination: "void/2", setSmoothing: "void/2", setCalibration: "void/6", setCalibrationOffsets: "void/3", setCalibrationScales: "void/3", clearCalibration: "void/0",
      read: "void/0", getX: "int/0", getY: "int/0", getZ: "int/0", getAzimuth: "int/0", getBearing: "uint8_t/1", getDirection: "void/2" } }, consts: {} },
    "Adafruit_LSM6DSOX.h": { lib: "Adafruit LSM6DS", pre: SENSOR_PRE, uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_LSM6DSOX: { begin_I2C: "bool/0/3", getEvent: "bool/3", setAccelRange: "void/1", getAccelRange: "int/0", setGyroRange: "void/1", getGyroRange: "int/0", setAccelDataRate: "void/1", getAccelDataRate: "int/0", setGyroDataRate: "void/1", getGyroDataRate: "int/0" } },
      consts: Object.assign({ LSM6DS_I2CADDR_DEFAULT: 0x6a, LSM6DS_ACCEL_RANGE_2_G: 0, LSM6DS_ACCEL_RANGE_16_G: 1, LSM6DS_ACCEL_RANGE_4_G: 2, LSM6DS_ACCEL_RANGE_8_G: 3, LSM6DS_GYRO_RANGE_125_DPS: 2, LSM6DS_GYRO_RANGE_250_DPS: 0, LSM6DS_GYRO_RANGE_500_DPS: 4, LSM6DS_GYRO_RANGE_1000_DPS: 8, LSM6DS_GYRO_RANGE_2000_DPS: 12,
        LSM6DS_RATE_SHUTDOWN: 0, LSM6DS_RATE_12_5_HZ: 1, LSM6DS_RATE_26_HZ: 2, LSM6DS_RATE_52_HZ: 3, LSM6DS_RATE_104_HZ: 4, LSM6DS_RATE_208_HZ: 5, LSM6DS_RATE_416_HZ: 6, LSM6DS_RATE_833_HZ: 7, LSM6DS_RATE_1_66K_HZ: 8, LSM6DS_RATE_3_33K_HZ: 9, LSM6DS_RATE_6_66K_HZ: 10 }, SENSOR_C) },
    "Adafruit_BNO055.h": { lib: "Adafruit BNO055", pre: SENSOR_PRE, uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_BNO055: { begin: "bool/0/1", setMode: "void/1", getMode: "int/0", setExtCrystalUse: "void/1", getTemp: "int/0", getEvent: "bool/1/2", isFullyCalibrated: "bool/0", enterSuspendMode: "void/0", enterNormalMode: "void/0" } },
      consts: Object.assign({ BNO055_ADDRESS_A: 0x28, BNO055_ADDRESS_B: 0x29, BNO055_ID: 0xa0, OPERATION_MODE_CONFIG: 0, OPERATION_MODE_ACCONLY: 1, OPERATION_MODE_MAGONLY: 2, OPERATION_MODE_GYRONLY: 3, OPERATION_MODE_ACCMAG: 4, OPERATION_MODE_ACCGYRO: 5, OPERATION_MODE_MAGGYRO: 6, OPERATION_MODE_AMG: 7, OPERATION_MODE_IMUPLUS: 8, OPERATION_MODE_COMPASS: 9, OPERATION_MODE_M4G: 10, OPERATION_MODE_NDOF_FMC_OFF: 11, OPERATION_MODE_NDOF: 12,
        "Adafruit_BNO055::VECTOR_ACCELEROMETER": 0x08, "Adafruit_BNO055::VECTOR_MAGNETOMETER": 0x0e, "Adafruit_BNO055::VECTOR_GYROSCOPE": 0x14, "Adafruit_BNO055::VECTOR_EULER": 0x1a, "Adafruit_BNO055::VECTOR_LINEARACCEL": 0x28, "Adafruit_BNO055::VECTOR_GRAVITY": 0x2e,
        "Adafruit_BNO055::OPERATION_MODE_NDOF": 12, "Adafruit_BNO055::OPERATION_MODE_IMUPLUS": 8, "Adafruit_BNO055::OPERATION_MODE_CONFIG": 0 }, SENSOR_C) }
  };
  // distance and line sensors (third parts list, batch 2): Tim Eckel's NewPing, Erick Simões' Ultrasonic,
  // Giuseppe Masino's SharpIR, Pololu's QTRSensors (4.x)
  const RANGE_HEADERS = {
    "HX711.h": { lib: "HX711 Arduino Library", classes: { HX711: { begin: "void/2/3", is_ready: "bool/0", set_gain: "void/0/1", read: "long/0", wait_ready: "void/0/1", wait_ready_retry: "bool/0/2", wait_ready_timeout: "bool/0/2", read_average: "long/0/1",
      get_value: "float/0/1", get_units: "float/0/1", tare: "void/0/1", set_scale: "void/0/1", get_scale: "float/0", set_offset: "void/0/1", get_offset: "long/0", power_down: "void/0", power_up: "void/0" } } },
    "SoftwareSerial.h": { lib: "SoftwareSerial", classes: { SoftwareSerial: { begin: "void/1", end: "void/0", listen: "bool/0", isListening: "bool/0", stopListening: "bool/0", overflow: "bool/0", available: "int/0", read: "int/0", peek: "int/0",
      write: "size_t/1/2", print: "size_t/0/2", println: "size_t/0/2", flush: "void/0", setTimeout: "void/1", readString: "String/0", readStringUntil: "String/1", parseInt: "long/0", parseFloat: "float/0" } } },
    "TinyGPS++.h": { lib: "TinyGPSPlus", classes: { TinyGPSPlus: { encode: "bool/1", charsProcessed: "uint32_t/0", sentencesWithFix: "uint32_t/0", failedChecksum: "uint32_t/0", passedChecksum: "uint32_t/0" },
      TinyGPSLocation: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", lat: "double/0", lng: "double/0" }, TinyGPSDate: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", value: "uint32_t/0", year: "uint16_t/0", month: "uint8_t/0", day: "uint8_t/0" },
      TinyGPSTime: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", value: "uint32_t/0", hour: "uint8_t/0", minute: "uint8_t/0", second: "uint8_t/0", centisecond: "uint8_t/0" },
      TinyGPSSpeed: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", value: "int32_t/0", knots: "double/0", mph: "double/0", mps: "double/0", kmph: "double/0" }, TinyGPSCourse: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", value: "int32_t/0", deg: "double/0" },
      TinyGPSAltitude: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", value: "int32_t/0", meters: "double/0", miles: "double/0", kilometers: "double/0", feet: "double/0" }, TinyGPSInteger: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", value: "uint32_t/0" }, TinyGPSHDOP: { isValid: "bool/0", isUpdated: "bool/0", age: "uint32_t/0", value: "int32_t/0", hdop: "double/0" } },
      fields: { TinyGPSPlus: { location: "TinyGPSLocation", date: "TinyGPSDate", time: "TinyGPSTime", speed: "TinyGPSSpeed", course: "TinyGPSCourse", altitude: "TinyGPSAltitude", satellites: "TinyGPSInteger", hdop: "TinyGPSHDOP" } } },
    "NewPing.h": { lib: "NewPing", classes: { NewPing: { ping: "unsigned int/0/1", ping_cm: "unsigned long/0/1", ping_in: "unsigned long/0/1", ping_median: "unsigned long/0/2", convert_cm: "unsigned int/1", convert_in: "unsigned int/1", ping_timer: "void/1/2", check_timer: "bool/0", ping_result: "unsigned long/0" } },
      consts: { NO_ECHO: 0, MAX_SENSOR_DISTANCE: 500, US_ROUNDTRIP_CM: 57, US_ROUNDTRIP_IN: 146, PING_MEDIAN_DELAY: 29000 } },
    "Ultrasonic.h": { lib: "Ultrasonic", classes: { Ultrasonic: { read: "unsigned int/0/1", distanceRead: "unsigned int/0/1", setTimeout: "void/1", setMaxDistance: "void/1" } }, consts: { CM: 28, INC: 71 } },
    "SharpIR.h": { lib: "SharpIR", classes: { SharpIR: { getDistance: "uint8_t/0/1" } }, consts: { "SharpIR::GP2Y0A41SK0F": 0, "SharpIR::GP2Y0A21YK0F": 1, "SharpIR::GP2Y0A02YK0F": 3, "SharpIR::GP2Y0A710K0F": 4 } },
    "VL53L0X.h": { lib: "VL53L0X", uses: ["Wire.h"], classes: { VL53L0X: { setAddress: "void/1", getAddress: "uint8_t/0", init: "bool/0/1", setTimeout: "void/1", getTimeout: "uint16_t/0", setSignalRateLimit: "bool/1", getSignalRateLimit: "float/0", setMeasurementTimingBudget: "bool/1", getMeasurementTimingBudget: "unsigned long/0",
      setVcselPulsePeriod: "bool/2", getVcselPulsePeriod: "uint8_t/1", startContinuous: "void/0/1", stopContinuous: "void/0", readRangeContinuousMillimeters: "uint16_t/0", readRangeSingleMillimeters: "uint16_t/0", timeoutOccurred: "bool/0", setBus: "void/1" } },
      fields: { VL53L0X: { last_status: "uint8_t" } }, consts: { "VL53L0X::VcselPeriodPreRange": 0, "VL53L0X::VcselPeriodFinalRange": 1 } },
    "Adafruit_VL53L0X.h": { lib: "Adafruit_VL53L0X", uses: ["Wire.h"], pre: "struct VL53L0X_RangingMeasurementData_t { uint32_t TimeStamp; uint32_t MeasurementTimeUsec; uint16_t RangeMilliMeter; uint16_t RangeDMaxMilliMeter; uint32_t SignalRateRtnMegaCps; uint32_t AmbientRateRtnMegaCps; uint16_t EffectiveSpadRtnCount; uint8_t ZoneId; uint8_t RangeFractionalPart; uint8_t RangeStatus; };",
      classes: { Adafruit_VL53L0X: { begin: "bool/0/4", setAddress: "bool/1", getProductId: "int/0", rangingTest: "int/1/2", getSingleRangingMeasurement: "int/1/2", readRange: "uint16_t/0", readRangeStatus: "uint8_t/0", timeoutOccurred: "bool/0", startRange: "bool/0", isRangeComplete: "bool/0", waitRangeComplete: "bool/0", readRangeResult: "uint16_t/0",
        startRangeContinuous: "bool/0/1", stopRangeContinuous: "void/0", configSensor: "bool/1", setMeasurementTimingBudgetMicroSeconds: "bool/1", getMeasurementTimingBudgetMicroSeconds: "uint32_t/0" } },
      consts: { VL53L0X_I2C_ADDR: 0x29, "Adafruit_VL53L0X::VL53L0X_SENSE_DEFAULT": 0, "Adafruit_VL53L0X::VL53L0X_SENSE_LONG_RANGE": 1, "Adafruit_VL53L0X::VL53L0X_SENSE_HIGH_SPEED": 2, "Adafruit_VL53L0X::VL53L0X_SENSE_HIGH_ACCURACY": 3, VL53L0X_ERROR_NONE: 0 } },
    "VL53L1X.h": { lib: "VL53L1X", uses: ["Wire.h"], pre: "struct VL53L1X_RangingData { uint16_t range_mm; uint8_t range_status; float peak_signal_count_rate_MCPS; float ambient_count_rate_MCPS; };",
      classes: { VL53L1X: { setAddress: "void/1", getAddress: "uint8_t/0", init: "bool/0/1", setTimeout: "void/1", getTimeout: "uint16_t/0", setDistanceMode: "bool/1", getDistanceMode: "int/0", setMeasurementTimingBudget: "bool/1", getMeasurementTimingBudget: "unsigned long/0",
        startContinuous: "void/1", stopContinuous: "void/0", read: "uint16_t/0/1", readRangeContinuousMillimeters: "uint16_t/0/1", readSingle: "uint16_t/0/1", readRangeSingleMillimeters: "uint16_t/0/1", dataReady: "bool/0", timeoutOccurred: "bool/0", setBus: "void/1" } },
      fields: { VL53L1X: { ranging_data: "VL53L1X_RangingData", last_status: "uint8_t" } },
      consts: { "VL53L1X::Short": 0, "VL53L1X::Medium": 1, "VL53L1X::Long": 2, "VL53L1X::Unknown": 3, "VL53L1X::RangeValid": 0, "VL53L1X::SigmaFail": 1, "VL53L1X::SignalFail": 2, "VL53L1X::RangeValidMinRangeClipped": 3, "VL53L1X::OutOfBoundsFail": 4, "VL53L1X::HardwareFail": 5, "VL53L1X::None": 255 } },
    "Adafruit_VL53L1X.h": { lib: "Adafruit_VL53L1X", uses: ["Wire.h"], classes: { Adafruit_VL53L1X: { begin: "bool/0/3", sensorID: "uint16_t/0", startRanging: "bool/0", stopRanging: "bool/0", setTimingBudget: "bool/1", getTimingBudget: "uint16_t/0", dataReady: "bool/0", distance: "int16_t/0", clearInterrupt: "bool/0", setIntPolarity: "bool/1", getIntPolarity: "bool/0", setDistanceMode: "bool/1" } },
      fields: { Adafruit_VL53L1X: { vl_status: "int" } }, consts: { VL53L1X_I2C_ADDR: 0x29 } },
    "ams_as5048b.h": { lib: "AMS_AS5048B", uses: ["Wire.h"], classes: { AMS_AS5048B: { begin: "void/0", toggleDebug: "void/0", setClockWise: "void/0/1", progRegister: "void/1", doProg: "void/0", doProgZero: "void/0", addressRegW: "void/1", addressRegR: "uint8_t/0",
      setZeroReg: "void/0", zeroRegW: "void/1", zeroRegR: "uint16_t/0", angleRegR: "uint16_t/0", diagR: "uint8_t/0", magnitudeR: "uint16_t/0", angleR: "double/0/2", getAutoGain: "uint8_t/0", getDiagReg: "uint8_t/0", updateMovingAvgExp: "void/0", getMovingAvgExp: "double/0/1", resetMovingAvgExp: "void/0" } },
      consts: { AS5048_ADDRESS: 0x40, AS5048B_PROG_REG: 0x03, AS5048B_ADDR_REG: 0x15, AS5048B_ZEROMSB_REG: 0x16, AS5048B_ZEROLSB_REG: 0x17, AS5048B_GAIN_REG: 0xfa, AS5048B_DIAG_REG: 0xfb, AS5048B_MAGNMSB_REG: 0xfc, AS5048B_MAGNLSB_REG: 0xfd, AS5048B_ANGLMSB_REG: 0xfe, AS5048B_ANGLLSB_REG: 0xff,
        AS5048B_RESOLUTION: 16384.0, U_RAW: 1, U_TRN: 2, U_DEG: 3, U_RAD: 4, U_GRAD: 5, U_MOA: 6, U_SOA: 7, U_MILNATO: 8, U_MILSE: 9, U_MILRU: 10 } },
    "Adafruit_PWMServoDriver.h": { lib: "Adafruit PWM Servo Driver Library", uses: ["Wire.h"], classes: { Adafruit_PWMServoDriver: { begin: "bool/0/1", reset: "void/0", sleep: "void/0", wakeup: "void/0", setExtClk: "void/1", setPWMFreq: "void/1", setOutputMode: "void/1",
      getPWM: "uint16_t/1/2", setPWM: "uint8_t/3", setPin: "void/2/3", readPrescale: "uint8_t/0", writeMicroseconds: "void/2", setOscillatorFrequency: "void/1", getOscillatorFrequency: "uint32_t/0" } },
      consts: { PCA9685_MODE1: 0x00, PCA9685_MODE2: 0x01, PCA9685_LED0_ON_L: 0x06, PCA9685_ALLLED_ON_L: 0xfa, PCA9685_PRESCALE: 0xfe, MODE1_SLEEP: 0x10, MODE1_AI: 0x20, MODE1_RESTART: 0x80, MODE2_OUTDRV: 0x04, MODE2_INVRT: 0x10,
        PCA9685_I2C_ADDRESS: 0x40, FREQUENCY_OSCILLATOR: 25000000, PCA9685_PRESCALE_MIN: 3, PCA9685_PRESCALE_MAX: 255 } },
    "Adafruit_BME280.h": { lib: "Adafruit BME280 Library", uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_BME280: { begin: "bool/0/2", readTemperature: "float/0", readPressure: "float/0", readAltitude: "float/0/1", seaLevelForAltitude: "float/2", sensorID: "uint32_t/0", takeForcedMeasurement: "bool/0", readHumidity: "float/0", setSampling: "void/0/6", getTemperatureCompensation: "float/0", setTemperatureCompensation: "void/1" } },
      consts: { BME280_ADDRESS: 0x77, BME280_ADDRESS_ALTERNATE: 0x76, "Adafruit_BME280::MODE_SLEEP": 0, "Adafruit_BME280::MODE_FORCED": 1, "Adafruit_BME280::MODE_NORMAL": 3, "Adafruit_BME280::SAMPLING_NONE": 0, "Adafruit_BME280::SAMPLING_X1": 1, "Adafruit_BME280::SAMPLING_X2": 2, "Adafruit_BME280::SAMPLING_X4": 3, "Adafruit_BME280::SAMPLING_X8": 4, "Adafruit_BME280::SAMPLING_X16": 5, "Adafruit_BME280::FILTER_OFF": 0, "Adafruit_BME280::FILTER_X2": 1, "Adafruit_BME280::FILTER_X4": 2, "Adafruit_BME280::FILTER_X8": 3, "Adafruit_BME280::FILTER_X16": 4, "Adafruit_BME280::STANDBY_MS_0_5": 0, "Adafruit_BME280::STANDBY_MS_62_5": 1, "Adafruit_BME280::STANDBY_MS_125": 2, "Adafruit_BME280::STANDBY_MS_250": 3, "Adafruit_BME280::STANDBY_MS_500": 4, "Adafruit_BME280::STANDBY_MS_1000": 5, "Adafruit_BME280::STANDBY_MS_10": 6, "Adafruit_BME280::STANDBY_MS_20": 7 } },
    "Adafruit_BMP280.h": { lib: "Adafruit BMP280 Library", uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_BMP280: { begin: "bool/0/2", readTemperature: "float/0", readPressure: "float/0", readAltitude: "float/0/1", seaLevelForAltitude: "float/2", sensorID: "uint32_t/0", takeForcedMeasurement: "bool/0", setSampling: "void/0/5", getStatus: "uint8_t/0" } },
      consts: { BMP280_ADDRESS: 0x77, BMP280_ADDRESS_ALT: 0x76, BMP280_CHIPID: 0x58, "Adafruit_BMP280::MODE_SLEEP": 0, "Adafruit_BMP280::MODE_FORCED": 1, "Adafruit_BMP280::MODE_NORMAL": 3, "Adafruit_BMP280::SAMPLING_NONE": 0, "Adafruit_BMP280::SAMPLING_X1": 1, "Adafruit_BMP280::SAMPLING_X2": 2, "Adafruit_BMP280::SAMPLING_X4": 3, "Adafruit_BMP280::SAMPLING_X8": 4, "Adafruit_BMP280::SAMPLING_X16": 5, "Adafruit_BMP280::FILTER_OFF": 0, "Adafruit_BMP280::FILTER_X2": 1, "Adafruit_BMP280::FILTER_X4": 2, "Adafruit_BMP280::FILTER_X8": 3, "Adafruit_BMP280::FILTER_X16": 4, "Adafruit_BMP280::STANDBY_MS_1": 0, "Adafruit_BMP280::STANDBY_MS_63": 1, "Adafruit_BMP280::STANDBY_MS_125": 2, "Adafruit_BMP280::STANDBY_MS_250": 3, "Adafruit_BMP280::STANDBY_MS_500": 4, "Adafruit_BMP280::STANDBY_MS_1000": 5, "Adafruit_BMP280::STANDBY_MS_2000": 6, "Adafruit_BMP280::STANDBY_MS_4000": 7 } },
    "DHT.h": { lib: "DHT sensor library", classes: { DHT: { begin: "void/0/1", read: "bool/0/1", readTemperature: "float/0/2", readHumidity: "float/0/1", computeHeatIndex: "float/0/3", convertCtoF: "float/1", convertFtoC: "float/1" } },
      consts: { DHT11: 11, DHT12: 12, DHT21: 21, DHT22: 22, AM2301: 21 } },
    "BH1750.h": { lib: "BH1750", uses: ["Wire.h"], classes: { BH1750: { begin: "bool/0/3", configure: "bool/1", setMTreg: "bool/1", measurementReady: "bool/0/1", readLightLevel: "float/0" } },
      consts: { "BH1750::UNCONFIGURED": 0, "BH1750::CONTINUOUS_HIGH_RES_MODE": 0x10, "BH1750::CONTINUOUS_HIGH_RES_MODE_2": 0x11, "BH1750::CONTINUOUS_LOW_RES_MODE": 0x13, "BH1750::ONE_TIME_HIGH_RES_MODE": 0x20, "BH1750::ONE_TIME_HIGH_RES_MODE_2": 0x21, "BH1750::ONE_TIME_LOW_RES_MODE": 0x23,
        BH1750_DEFAULT_MTREG: 69, BH1750_MTREG_MIN: 31, BH1750_MTREG_MAX: 254 } },
    "Adafruit_AHTX0.h": { lib: "Adafruit AHTX0", pre: SENSOR_PRE, uses: ["Wire.h", "Adafruit_Sensor.h"], classes: { Adafruit_AHTX0: { begin: "bool/0/3", getEvent: "bool/2", getStatus: "uint8_t/0" } },
      consts: { AHTX0_I2CADDR_DEFAULT: 0x38, AHTX0_I2CADDR_ALTERNATE: 0x39, AHTX0_CMD_CALIBRATE: 0xe1, AHTX0_CMD_TRIGGER: 0xac, AHTX0_CMD_SOFTRESET: 0xba, AHTX0_STATUS_BUSY: 0x80, AHTX0_STATUS_CALIBRATED: 0x08 } },
    "Adafruit_SHT31.h": { lib: "Adafruit SHT31 Library", uses: ["Wire.h"], classes: { Adafruit_SHT31: { begin: "bool/0/1", readTemperature: "float/0", readHumidity: "float/0", readBoth: "bool/2/2/&0,1", readStatus: "uint16_t/0", reset: "void/0", heater: "void/1", isHeaterEnabled: "bool/0" } },
      consts: { SHT31_DEFAULT_ADDR: 0x44, SHT31_MEAS_HIGHREP: 0x2400, SHT31_MEAS_MEDREP: 0x240b, SHT31_MEAS_LOWREP: 0x2416, SHT31_READSTATUS: 0xf32d, SHT31_CLEARSTATUS: 0x3041, SHT31_SOFTRESET: 0x30a2, SHT31_HEATEREN: 0x306d, SHT31_HEATERDIS: 0x3066, SHT31_REG_HEATER_BIT: 0x0d } },
    "Adafruit_MCP3008.h": { lib: "Adafruit MCP3008", uses: ["SPI.h"], classes: { Adafruit_MCP3008: { begin: "bool/0/4", readADC: "int/1", readADCDifference: "int/1" } } },
    "RTClib.h": { lib: "RTClib", uses: ["Wire.h"], classes: {
      RTC_DS3231: { begin: "bool/0/1", adjust: "void/1", now: "DateTime/0", lostPower: "bool/0", getTemperature: "float/0", setAlarm1: "bool/2", setAlarm2: "bool/2", getAlarm1: "DateTime/0", getAlarm2: "DateTime/0", getAlarm1Mode: "uint8_t/0", getAlarm2Mode: "uint8_t/0",
        alarmFired: "bool/1", clearAlarm: "void/1", disableAlarm: "void/1", writeSqwPinMode: "void/1", readSqwPinMode: "uint8_t/0", enable32K: "void/0", disable32K: "void/0", isEnabled32K: "bool/0" },
      RTC_DS1307: { begin: "bool/0/1", adjust: "void/1", now: "DateTime/0", isrunning: "uint8_t/0", writeSqwPinMode: "void/1", readSqwPinMode: "uint8_t/0", readnvram: "uint8_t/1", writenvram: "void/2" },
      RTC_Millis: { begin: "void/1", adjust: "void/1", now: "DateTime/0" },
      DateTime: { year: "uint16_t/0", month: "uint8_t/0", day: "uint8_t/0", hour: "uint8_t/0", minute: "uint8_t/0", second: "uint8_t/0", dayOfTheWeek: "uint8_t/0", twelveHour: "uint8_t/0", isPM: "uint8_t/0",
        unixtime: "uint32_t/0", secondstime: "uint32_t/0", timestamp: "String/0/1", isValid: "bool/0" },
      TimeSpan: { days: "int16_t/0", hours: "int8_t/0", minutes: "int8_t/0", seconds: "int8_t/0", totalseconds: "int32_t/0" } },
      consts: { DS3231_A1_PerSecond: 0x0f, DS3231_A1_Second: 0x0e, DS3231_A1_Minute: 0x0c, DS3231_A1_Hour: 0x08, DS3231_A1_Date: 0x00, DS3231_A1_Day: 0x10,
        DS3231_A2_PerMinute: 0x07, DS3231_A2_Minute: 0x06, DS3231_A2_Hour: 0x04, DS3231_A2_Date: 0x00, DS3231_A2_Day: 0x08,
        DS3231_OFF: 0x1c, DS3231_SquareWave1Hz: 0x00, DS3231_SquareWave1kHz: 0x08, DS3231_SquareWave4kHz: 0x10, DS3231_SquareWave8kHz: 0x18,
        DS1307_OFF: 0x00, DS1307_ON: 0x80, DS1307_SquareWave1HZ: 0x10, DS1307_SquareWave4kHz: 0x11, DS1307_SquareWave8kHz: 0x12, DS1307_SquareWave32kHz: 0x13,
        SECONDS_PER_DAY: 86400, SECONDS_FROM_1970_TO_2000: 946684800, TIMESTAMP_FULL: 0, TIMESTAMP_TIME: 1, TIMESTAMP_DATE: 2 } },
    "Adafruit_MCP23X17.h": { lib: "Adafruit MCP23017 Arduino Library", uses: ["Wire.h"], classes: { Adafruit_MCP23X17: { begin_I2C: "bool/0/2", pinMode: "void/2", digitalRead: "uint8_t/1", digitalWrite: "void/2",
      readGPIOA: "uint8_t/0", readGPIOB: "uint8_t/0", readGPIOAB: "uint16_t/0", readGPIO: "uint8_t/0/1", writeGPIOA: "void/1", writeGPIOB: "void/1", writeGPIOAB: "void/1", writeGPIO: "void/1/2",
      setupInterrupts: "void/3", setupInterruptPin: "void/1/2", disableInterruptPin: "void/1", clearInterrupts: "void/0", getLastInterruptPin: "uint8_t/0", getCapturedInterrupt: "uint16_t/0" } },
      consts: { MCP23XXX_ADDR: 0x20, MCP23XXX_INT_ERR: 255 } },
    "PCF8574.h": { lib: "PCF8574", uses: ["Wire.h"], classes: { PCF8574: { begin: "bool/0/1", isConnected: "bool/0", setAddress: "bool/1", getAddress: "uint8_t/0", read8: "uint8_t/0", read: "uint8_t/1", value: "uint8_t/0",
      write8: "void/1", write: "void/2", valueOut: "uint8_t/0", readButton8: "uint8_t/0/1", readButton: "uint8_t/1", setButtonMask: "void/1", getButtonMask: "uint8_t/0", toggle: "void/1", toggleMask: "void/0/1",
      shiftRight: "void/0/1", shiftLeft: "void/0/1", rotateRight: "void/0/1", rotateLeft: "void/0/1", reverse: "void/0", select: "void/1", selectN: "void/1", selectNone: "void/0", selectAll: "void/0", lastError: "int/0" } },
      consts: { PCF8574_OK: 0x00, PCF8574_PIN_ERROR: 0x81, PCF8574_I2C_ERROR: 0x82, PCF8574_INITIAL_VALUE: 0xff } },
    "INA226.h": { lib: "INA226", uses: ["Wire.h"], classes: { INA226: { begin: "bool/0", isConnected: "bool/0", getAddress: "uint8_t/0", getBusVoltage: "float/0", getShuntVoltage: "float/0", getCurrent: "float/0", getPower: "float/0",
      getBusVoltage_mV: "float/0", getShuntVoltage_mV: "float/0", getCurrent_mA: "float/0", getPower_mW: "float/0", getBusVoltage_uV: "float/0", getShuntVoltage_uV: "float/0", getCurrent_uA: "float/0", getPower_uW: "float/0",
      isConversionReady: "bool/0", waitConversionReady: "bool/0/1", reset: "bool/0", setAverage: "bool/0/1", getAverage: "uint8_t/0", setBusVoltageConversionTime: "bool/0/1", getBusVoltageConversionTime: "uint8_t/0", setShuntVoltageConversionTime: "bool/0/1", getShuntVoltageConversionTime: "uint8_t/0",
      setMaxCurrentShunt: "int/0/3", configure: "int/0/4", isCalibrated: "bool/0", getCurrentLSB: "float/0", getCurrentLSB_mA: "float/0", getCurrentLSB_uA: "float/0", getShunt: "float/0", getMaxCurrent: "float/0",
      setMode: "bool/0/1", getMode: "uint8_t/0", shutDown: "bool/0", setModeShuntTrigger: "bool/0", setModeBusTrigger: "bool/0", setModeShuntBusTrigger: "bool/0", setModeShuntContinuous: "bool/0", setModeBusContinuous: "bool/0", setModeShuntBusContinuous: "bool/0",
      setAlertRegister: "bool/1", getAlertRegister: "uint16_t/0", setAlertLatchEnable: "bool/0/1", getAlertLatchEnable: "bool/0", setAlertPolarity: "bool/0/1", getAlertPolarity: "bool/0", setAlertLimit: "bool/1", getAlertLimit: "uint16_t/0", getAlertFlag: "uint16_t/0",
      getManufacturerID: "uint16_t/0", getDieID: "uint16_t/0", getRegister: "uint16_t/1", getLastError: "int/0" } },
      consts: { INA226_SHUNT_OVER_VOLTAGE: 0x8000, INA226_SHUNT_UNDER_VOLTAGE: 0x4000, INA226_BUS_OVER_VOLTAGE: 0x2000, INA226_BUS_UNDER_VOLTAGE: 0x1000, INA226_POWER_OVER_LIMIT: 0x0800, INA226_CONVERSION_READY: 0x0400,
        INA226_ALERT_FUNCTION_FLAG: 0x0010, INA226_CONVERSION_READY_FLAG: 0x0008, INA226_MATH_OVERFLOW_FLAG: 0x0004, INA226_ALERT_POLARITY_FLAG: 0x0002, INA226_ALERT_LATCH_ENABLE_FLAG: 0x0001,
        INA226_ERR_NONE: 0, INA226_ERR_SHUNTVOLTAGE_HIGH: 0x8000, INA226_ERR_MAXCURRENT_LOW: 0x8001, INA226_ERR_SHUNT_LOW: 0x8002, INA226_ERR_NORMALIZE_FAILED: 0x8003, INA226_MINIMAL_SHUNT_OHM: 0.001, INA226_MAX_WAIT_MS: 600, INA226_MAX_SHUNT_VOLTAGE: 0.08192,
        INA226_1_SAMPLE: 0, INA226_4_SAMPLES: 1, INA226_16_SAMPLES: 2, INA226_64_SAMPLES: 3, INA226_128_SAMPLES: 4, INA226_256_SAMPLES: 5, INA226_512_SAMPLES: 6, INA226_1024_SAMPLES: 7,
        INA226_140_us: 0, INA226_204_us: 1, INA226_332_us: 2, INA226_588_us: 3, INA226_1100_us: 4, INA226_2100_us: 5, INA226_4200_us: 6, INA226_8300_us: 7, INA226_ACTIVE_LOW: 0, INA226_ACTIVE_HIGH: 1, INA226_LATCH_TRANSPARENT: 0, INA226_LATCH_ENABLED: 1 } },
    "Adafruit_INA3221.h": { lib: "Adafruit INA3221 Library", uses: ["Wire.h"], classes: { Adafruit_INA3221: { begin: "bool/0/2", getShuntVoltage: "float/1", getBusVoltage: "float/1", setShuntResistance: "void/2", getShuntResistance: "float/1", getCurrentAmps: "float/1",
      getDieID: "uint16_t/0", getManufacturerID: "uint16_t/0", reset: "bool/0", enableChannel: "bool/1", isChannelEnabled: "bool/1", setAveragingMode: "bool/1", getAveragingMode: "int/0", setShuntVoltageConvTime: "bool/1", getShuntVoltageConvTime: "int/0", setBusVoltageConvTime: "bool/1", getBusVoltageConvTime: "int/0",
      setMode: "bool/1", getMode: "int/0", setCriticalAlertThreshold: "bool/2", getCriticalAlertThreshold: "float/1", setWarningAlertThreshold: "bool/2", getWarningAlertThreshold: "float/1", getFlags: "uint16_t/0", setSummationChannels: "bool/3", setPowerValidLimits: "bool/2" } },
      consts: { INA3221_DEFAULT_ADDRESS: 0x40, INA3221_MANUFACTURER_ID: 0x5449, INA3221_DIE_ID: 0x3220, INA3221_CONV_READY: 1, INA3221_TIMECONT_ALERT: 2, INA3221_POWER_VALID: 4, INA3221_WARN_CH3: 8, INA3221_WARN_CH2: 16, INA3221_WARN_CH1: 32, INA3221_SUMMATION: 64, INA3221_CRITICAL_CH3: 128, INA3221_CRITICAL_CH2: 256, INA3221_CRITICAL_CH1: 512,
        INA3221_AVG_1_SAMPLE: 0, INA3221_AVG_4_SAMPLES: 1, INA3221_AVG_16_SAMPLES: 2, INA3221_AVG_64_SAMPLES: 3, INA3221_AVG_128_SAMPLES: 4, INA3221_AVG_256_SAMPLES: 5, INA3221_AVG_512_SAMPLES: 6, INA3221_AVG_1024_SAMPLES: 7,
        INA3221_CONVTIME_140US: 0, INA3221_CONVTIME_204US: 1, INA3221_CONVTIME_332US: 2, INA3221_CONVTIME_588US: 3, INA3221_CONVTIME_1MS: 4, INA3221_CONVTIME_2MS: 5, INA3221_CONVTIME_4MS: 6, INA3221_CONVTIME_8MS: 7,
        INA3221_MODE_POWER_DOWN: 0, INA3221_MODE_SHUNT_TRIG: 1, INA3221_MODE_BUS_TRIG: 2, INA3221_MODE_SHUNT_BUS_TRIG: 3, INA3221_MODE_POWER_DOWN2: 4, INA3221_MODE_SHUNT_CONT: 5, INA3221_MODE_BUS_CONT: 6, INA3221_MODE_SHUNT_BUS_CONT: 7 } },
    "Adafruit_MAX1704X.h": { lib: "Adafruit MAX1704X", uses: ["Wire.h"], classes: { Adafruit_MAX17048: { begin: "bool/0/1", getICversion: "uint16_t/0", getChipID: "uint8_t/0", reset: "bool/0", clearAlertFlag: "bool/1", cellVoltage: "float/0", cellPercent: "float/0", chargeRate: "float/0",
      setResetVoltage: "void/1", getResetVoltage: "float/0", setAlertVoltages: "void/2", isActiveAlert: "bool/0", getAlertStatus: "uint8_t/0", getActivityThreshold: "float/0", setActivityThreshold: "void/1", getHibernationThreshold: "float/0", setHibernationThreshold: "void/1",
      isHibernating: "bool/0", hibernate: "void/0", wake: "void/0", sleep: "void/1", enableSleep: "void/1", quickStart: "void/0", isDeviceReady: "bool/0" } },
      consts: { MAX17048_I2CADDR_DEFAULT: 0x36, MAX1704X_ALERTFLAG_SOC_CHANGE: 0x20, MAX1704X_ALERTFLAG_SOC_LOW: 0x10, MAX1704X_ALERTFLAG_VOLTAGE_RESET: 0x08, MAX1704X_ALERTFLAG_VOLTAGE_LOW: 0x04, MAX1704X_ALERTFLAG_VOLTAGE_HIGH: 0x02, MAX1704X_ALERTFLAG_RESET_INDICATOR: 0x01 } },
    "Adafruit_MPR121.h": { lib: "Adafruit MPR121", uses: ["Wire.h"], classes: { Adafruit_MPR121: { begin: "bool/0/5", filteredData: "uint16_t/1", baselineData: "uint16_t/1", setAutoconfig: "void/1", readRegister8: "uint8_t/1", readRegister16: "uint16_t/1", writeRegister: "void/2", touched: "uint16_t/0", setThreshholds: "void/2", setThresholds: "void/2" } },
      consts: { MPR121_I2CADDR_DEFAULT: 0x5a, MPR121_TOUCH_THRESHOLD_DEFAULT: 12, MPR121_RELEASE_THRESHOLD_DEFAULT: 6, MPR121_TOUCHSTATUS_L: 0x00, MPR121_TOUCHSTATUS_H: 0x01, MPR121_FILTDATA_0L: 0x04, MPR121_FILTDATA_0H: 0x05, MPR121_BASELINE_0: 0x1e, MPR121_MHDR: 0x2b, MPR121_NHDR: 0x2c, MPR121_NCLR: 0x2d, MPR121_FDLR: 0x2e, MPR121_MHDF: 0x2f, MPR121_NHDF: 0x30, MPR121_NCLF: 0x31, MPR121_FDLF: 0x32, MPR121_NHDT: 0x33, MPR121_NCLT: 0x34, MPR121_FDLT: 0x35,
        MPR121_TOUCHTH_0: 0x41, MPR121_RELEASETH_0: 0x42, MPR121_DEBOUNCE: 0x5b, MPR121_CONFIG1: 0x5c, MPR121_CONFIG2: 0x5d, MPR121_CHARGECURR_0: 0x5f, MPR121_CHARGETIME_1: 0x6c, MPR121_ECR: 0x5e, MPR121_AUTOCONFIG0: 0x7b, MPR121_AUTOCONFIG1: 0x7c, MPR121_UPLIMIT: 0x7d, MPR121_LOWLIMIT: 0x7e, MPR121_TARGETLIMIT: 0x7f, MPR121_GPIODIR: 0x76, MPR121_GPIOEN: 0x77, MPR121_GPIOSET: 0x78, MPR121_GPIOCLR: 0x79, MPR121_GPIOTOGGLE: 0x7a, MPR121_SOFTRESET: 0x80 } },
    "QTRSensors.h": { lib: "QTRSensors", classes: { QTRSensors: { setTypeRC: "void/0", setTypeAnalog: "void/0", getType: "int/0", setSensorPins: "void/2", setTimeout: "void/1", getTimeout: "uint16_t/0", setSamplesPerSensor: "void/1", getSamplesPerSensor: "uint8_t/0",
      setEmitterPin: "void/1", setEmitterPins: "void/2", releaseEmitterPins: "void/0", getEmitterPinCount: "uint8_t/0", getEmitterPin: "uint8_t/0", emittersOn: "void/0", emittersOff: "void/0", calibrate: "void/0/1", resetCalibration: "void/0",
      read: "void/1/2", readCalibrated: "void/1/2", readLineBlack: "uint16_t/1/2", readLineWhite: "uint16_t/1/2", getSensorCount: "uint8_t/0" } },
      fields: { QTRSensors: { calibrationOn: "CalibrationData", calibrationOff: "CalibrationData" } },
      pre: "struct CalibrationData { bool initialized; uint16_t minimum[16]; uint16_t maximum[16]; };",
      consts: { "QTRReadMode::Off": 0, "QTRReadMode::On": 1, "QTRReadMode::OnAndOff": 2, "QTRReadMode::OddEven": 3, "QTRReadMode::OddEvenAndOff": 4, "QTRReadMode::Manual": 5, "QTRType::Undefined": 0, "QTRType::RC": 1, "QTRType::Analog": 2, QTRNoEmitterPin: 255, QTRMaxSensors: 31 } }
  };
  const HEADERS = {
    "WiFi.h": WIFI_H, "ESP8266WiFi.h": WIFI_H, "WiFiClient.h": WIFI_H, "WiFiServer.h": WIFI_H, "NetworkClient.h": WIFI_H, "NetworkServer.h": WIFI_H, "WiFiAP.h": WIFI_H, "NetworkAP.h": WIFI_H, "WiFiSTA.h": WIFI_H, "WebServer.h": WEB_H, "ESP8266WebServer.h": WEB_H, "ESPmDNS.h": MDNS_H, "ESP8266mDNS.h": MDNS_H,
    "Stepper.h": { lib: "Stepper", classes: { Stepper: { setSpeed: "void/1", step: "void/1", version: "int/0" } }, consts: {} },
    // Andrea Lombardo's L298N: one bridge of the module, an enable pin (PWM) and two direction pins
    "L298N.h": { lib: "L298N", classes: { L298N: { setSpeed: "void/1", getSpeed: "int/0", forward: "void/0", backward: "void/0", run: "void/1", stop: "void/0", reset: "void/0", forwardFor: "void/1", backwardFor: "void/1", runFor: "void/2", isMoving: "bool/0", getDirection: "int/0" } },
      consts: { "L298N::FORWARD": 0, "L298N::BACKWARD": 1, "L298N::STOP": -1 } },
    "AccelStepper.h": { lib: "AccelStepper", classes: { AccelStepper: ACCEL_M }, consts: { "AccelStepper::FUNCTION": 0, "AccelStepper::DRIVER": 1, "AccelStepper::FULL2WIRE": 2, "AccelStepper::FULL3WIRE": 3, "AccelStepper::FULL4WIRE": 4, "AccelStepper::HALF3WIRE": 6, "AccelStepper::HALF4WIRE": 8 } },
    "IRremote.h": IRREMOTE, "IRremote.hpp": IRREMOTE, "ACS712.h": ACS_LIB,
    "SPI.h": { lib: "SPI", classes: { SPIClass: SPI_M, SPISettings: {} }, objects: { SPI: "SPIClass" }, consts: { SPI_MODE0: 0, SPI_MODE1: 1, SPI_MODE2: 2, SPI_MODE3: 3, SPI_CLOCK_DIV2: 2, SPI_CLOCK_DIV4: 4, SPI_CLOCK_DIV8: 8, SPI_CLOCK_DIV16: 16, SPI_CLOCK_DIV32: 32, SPI_CLOCK_DIV64: 64, SPI_CLOCK_DIV128: 128 } },
    "OneWire.h": { lib: "OneWire", classes: { OneWire: ONEWIRE }, consts: {} },
    "DallasTemperature.h": { lib: "DallasTemperature", classes: { DallasTemperature: DALLAS }, consts: { DEVICE_DISCONNECTED_C: -127, DEVICE_DISCONNECTED_F: -196.6, DEVICE_DISCONNECTED_RAW: -7040 }, uses: ["OneWire.h"], pre: "typedef uint8_t DeviceAddress[8];" },
    "Adafruit_MCP4725.h": { lib: "Adafruit MCP4725", classes: { Adafruit_MCP4725: { begin: "bool/0/2", setVoltage: "bool/2/3" } }, consts: { MCP4725_I2CADDR_DEFAULT: 0x62 }, uses: ["Wire.h"] },
    "Adafruit_ADS1X15.h": { lib: "Adafruit ADS1X15", classes: { Adafruit_ADS1115: { begin: "bool/0/2", setGain: "void/1", getGain: "int/0", setDataRate: "void/1", getDataRate: "int/0", readADC_SingleEnded: "int16_t/1", readADC_Differential_0_1: "int16_t/0", readADC_Differential_0_3: "int16_t/0",
      readADC_Differential_1_3: "int16_t/0", readADC_Differential_2_3: "int16_t/0", computeVolts: "float/1", getLastConversionResults: "int16_t/0", conversionComplete: "bool/0" } },
      consts: { GAIN_TWOTHIRDS: 0x0000, GAIN_ONE: 0x0200, GAIN_TWO: 0x0400, GAIN_FOUR: 0x0600, GAIN_EIGHT: 0x0800, GAIN_SIXTEEN: 0x0a00, RATE_ADS1115_8SPS: 0x00, RATE_ADS1115_16SPS: 0x20, RATE_ADS1115_32SPS: 0x40, RATE_ADS1115_64SPS: 0x60, RATE_ADS1115_128SPS: 0x80, RATE_ADS1115_250SPS: 0xa0, RATE_ADS1115_475SPS: 0xc0, RATE_ADS1115_860SPS: 0xe0, ADS1X15_ADDRESS: 0x48 }, uses: ["Wire.h"] },
    "Adafruit_INA219.h": { lib: "Adafruit INA219", classes: { Adafruit_INA219: { begin: "bool/0/1", setCalibration_32V_2A: "void/0", setCalibration_32V_1A: "void/0", setCalibration_16V_400mA: "void/0", getBusVoltage_V: "float/0", getShuntVoltage_mV: "float/0", getCurrent_mA: "float/0", getPower_mW: "float/0", powerSave: "void/1", success: "bool/0" } }, consts: { INA219_ADDRESS: 0x40 }, uses: ["Wire.h"] },
    // Etherkit's Si5351 (2.x): Si5351A clock generator; frequencies in hundredths of a hertz (SI5351_FREQ_MULT)
    "si5351.h": { lib: "Etherkit Si5351", uses: ["Wire.h"], classes: { Si5351: { init: "bool/3", reset: "void/0", set_freq: "uint8_t/2", set_freq_manual: "uint8_t/3", set_pll: "void/2", output_enable: "void/2", drive_strength: "void/2", update_status: "void/0",
      set_correction: "void/2", get_correction: "int32_t/1", set_phase: "void/2", pll_reset: "void/1", set_ms_source: "void/2", set_int: "void/2", set_clock_pwr: "void/2", set_clock_invert: "void/2", set_clock_source: "void/2", set_clock_disable: "void/2", reset_freq: "void/1",
      si5351_write: "uint8_t/2", si5351_read: "uint8_t/1", get_i2c_error: "uint8_t/0" } },
      consts: { SI5351_CLK0: 0, SI5351_CLK1: 1, SI5351_CLK2: 2, SI5351_CLK3: 3, SI5351_CLK4: 4, SI5351_CLK5: 5, SI5351_CLK6: 6, SI5351_CLK7: 7, SI5351_PLLA: 0, SI5351_PLLB: 1, SI5351_DRIVE_2MA: 0, SI5351_DRIVE_4MA: 1, SI5351_DRIVE_6MA: 2, SI5351_DRIVE_8MA: 3,
        SI5351_CRYSTAL_LOAD_0PF: 0, SI5351_CRYSTAL_LOAD_6PF: 0x40, SI5351_CRYSTAL_LOAD_8PF: 0x80, SI5351_CRYSTAL_LOAD_10PF: 0xc0, SI5351_FREQ_MULT: 100, SI5351_PLL_INPUT_XO: 0, SI5351_PLL_INPUT_CLKIN: 1, SI5351_CLK_SRC_XTAL: 0, SI5351_CLK_SRC_CLKIN: 1, SI5351_CLK_SRC_MS0: 2, SI5351_CLK_SRC_MS: 3,
        SI5351_CLK_DISABLE_LOW: 0, SI5351_CLK_DISABLE_HIGH: 1, SI5351_CLK_DISABLE_HI_Z: 2, SI5351_CLK_DISABLE_NEVER: 3, SI5351_BUS_BASE_ADDR: 0x60, SI5351_XTAL_FREQ: 25000000, SI5351_PLL_FIXED: 80000000000 } },
    // F4GOJ's AD9850 (1.x): its one object DDS, the module bit-banged on four pins
    "AD9850.h": { lib: "AD9850", classes: { AD9850: { begin: "void/4", setfreq: "void/2", down: "void/0", up: "void/0", calibrate: "void/1" } }, objects: { DDS: "AD9850" }, consts: {} },
    // Simon Monk's TEA5767Radio: one call, setFrequency(MHz), five bytes to 0x60 (32.768 kHz crystal, high side, search level low)
    "TEA5767Radio.h": { lib: "TEA5767Radio", uses: ["Wire.h"], classes: { TEA5767Radio: { setFrequency: "void/1" } }, consts: {} },
    // PU2CLR's RDA5807 (1.x): frequencies in tens of kilohertz (10390 = 103.9 MHz), registers through 0x11
    "RDA5807.h": { lib: "PU2CLR RDA5807", uses: ["Wire.h"], classes: { RDA5807: { setup: "void/0/3", powerUp: "void/0", powerDown: "void/0", softReset: "void/0", getDeviceId: "uint16_t/0",
      setFrequency: "void/1", setChannel: "void/1", getFrequency: "uint16_t/0", getRealFrequency: "uint16_t/0", getRealChannel: "uint16_t/0", setFrequencyUp: "void/0", setFrequencyDown: "void/0",
      setFrequencyToBeginBand: "void/0", setFrequencyToEndBand: "void/0", getMinimumFrequencyOfTheBand: "uint16_t/0", getMaximunFrequencyOfTheBand: "uint16_t/0",
      seek: "void/2/3", setSeekThreshold: "void/1", setBand: "void/1", setSpace: "void/1", setStep: "void/1", setVolume: "void/1", getVolume: "uint8_t/0", setVolumeUp: "void/0", setVolumeDown: "void/0",
      setMute: "void/1", setMono: "void/1", setBass: "void/1", setSoftmute: "void/1", setFmDeemphasis: "void/1", setAudioOutputHighImpedance: "void/1", isStereo: "bool/0", getRssi: "int/0" } },
      consts: { RDA_FM_BAND_USA_EU: 0, RDA_FM_BAND_JAPAN_WIDE: 1, RDA_FM_BAND_WORLD: 2, RDA_FM_BAND_SPECIAL: 3, RDA_SEEK_WRAP: 0, RDA_SEEK_STOP: 1, RDA_SEEK_DOWN: 0, RDA_SEEK_UP: 1,
        CLOCK_32K: 0, CLOCK_12M: 1, CLOCK_13M: 2, CLOCK_19_2M: 3, CLOCK_24M: 5, CLOCK_26M: 6, CLOCK_38_4M: 7, OSCILLATOR_TYPE_CRYSTAL: 0, OSCILLATOR_TYPE_PASSIVE: 0, OSCILLATOR_TYPE_REFCLK: 1, OSCILLATOR_TYPE_ACTIVE: 1,
        RLCK_NO_CALIBRATE_MODE_ON: 1, RLCK_NO_CALIBRATE_MODE_OFF: 0, RDA_FM_DEEMPHASIS_75US: 0, RDA_FM_DEEMPHASIS_50US: 1 } },
    // PU2CLR's SI4735 (2.x): commands over I²C as its source sends them, CTS polled every 300 µs; frequencies in 10 kHz (FM) or kHz (AM)
    "SI4735.h": { lib: "PU2CLR SI4735", uses: ["Wire.h"], classes: { SI4735: { setup: "void/2/6", getDeviceI2CAddress: "int16_t/1", setDeviceI2CAddress: "void/1", reset: "void/0", powerDown: "void/0", radioPowerUp: "void/0", getFirmware: "void/0", getFirmwarePN: "uint8_t/0",
      setFM: "void/0/4", setAM: "void/0/4", setFrequency: "void/1", getFrequency: "uint16_t/0", getCurrentFrequency: "uint16_t/0", frequencyUp: "void/0", frequencyDown: "void/0", setFrequencyStep: "void/1", isCurrentTuneFM: "bool/0", isCurrentTuneAM: "bool/0",
      setVolume: "void/1", getVolume: "uint8_t/0", getCurrentVolume: "uint8_t/0", volumeUp: "void/0", volumeDown: "void/0", setVolumeUp: "void/0", setVolumeDown: "void/0", setAudioMute: "void/1", sendProperty: "void/2",
      seekStationUp: "void/0", seekStationDown: "void/0", seekNextStation: "void/0", seekPreviousStation: "void/0", seekStation: "void/2", setSeekFmLimits: "void/2", setSeekAmLimits: "void/2", setSeekFmSpacing: "void/1", setSeekAmSpacing: "void/1",
      setSeekFmRssiThreshold: "void/1", setSeekAmRssiThreshold: "void/1", setSeekFmSNRThreshold: "void/1", setSeekAmSNRThreshold: "void/1", setMaxSeekTime: "void/1", setMaxDelaySetFrequency: "void/1",
      getStatus: "void/0/2", getTuneCompleteTriggered: "bool/0", getStatusError: "bool/0", getBandLimit: "bool/0", getStatusValid: "bool/0", getReceivedSignalStrengthIndicator: "uint8_t/0", getStatusSNR: "uint8_t/0",
      getCurrentReceivedSignalQuality: "void/0/1", getCurrentRSSI: "uint8_t/0", getCurrentSNR: "uint8_t/0", getCurrentValidChannel: "bool/0", getCurrentPilot: "bool/0", getCurrentStereoBlend: "uint8_t/0" } },
      consts: { SI473X_ADDR_SEN_LOW: 0x11, SI473X_ADDR_SEN_HIGH: 0x63, POWER_UP_FM: 0, POWER_UP_AM: 1, SI473X_ANALOG_AUDIO: 5, XOSCEN_CRYSTAL: 1, XOSCEN_RCLK: 0, SEEK_UP: 1, SEEK_DOWN: 0, FM_CURRENT_MODE: 0, AM_CURRENT_MODE: 1, RX_VOLUME: 0x4000, RX_HARD_MUTE: 0x4001 } },
    "Wire.h": { lib: "Wire", classes: { TwoWire: WIRE }, objects: { Wire: "TwoWire", Wire1: "TwoWire" }, consts: {} },
    "LiquidCrystal.h": { lib: "LiquidCrystal", classes: { LiquidCrystal: LCD }, consts: { LCD_5x8DOTS: 0, LCD_5x10DOTS: 4 } },
    "LiquidCrystal_I2C.h": { lib: "LiquidCrystal_I2C", classes: { LiquidCrystal_I2C: LCD_I2C }, consts: { LCD_5x8DOTS: 0, LCD_5x10DOTS: 4, POSITIVE: 1, NEGATIVE: 0 }, uses: ["Wire.h"] },
    "Adafruit_GFX.h": { lib: "Adafruit GFX", classes: {}, consts: {} },
    "Adafruit_SSD1306.h": { lib: "Adafruit SSD1306", classes: { Adafruit_SSD1306: GFX }, consts: COLORS_OLED, uses: ["Wire.h"] },
    "Adafruit_SH110X.h": { lib: "Adafruit SH110X", classes: { Adafruit_SH1106G: GFX }, consts: { SH110X_WHITE: 1, SH110X_BLACK: 0, SH110X_INVERSE: 2, WHITE: 1, BLACK: 0, INVERSE: 2 }, uses: ["Wire.h"] },
    "Adafruit_PCD8544.h": { lib: "Adafruit PCD8544", classes: { Adafruit_PCD8544: GFX }, consts: { BLACK: 1, WHITE: 0, PCD8544_BLACK: 1, PCD8544_WHITE: 0 } },
    "LedControl.h": { lib: "LedControl", classes: { LedControl: LEDCTL }, consts: {} },
    "Adafruit_NeoPixel.h": { lib: "Adafruit NeoPixel", classes: { Adafruit_NeoPixel: NEOPIXEL }, consts: { NEO_RGB: 0x06, NEO_RBG: 0x09, NEO_GRB: 0x52, NEO_GBR: 0xa1, NEO_BRG: 0x58, NEO_BGR: 0xa4,
      NEO_RGBW: 0xc6, NEO_GRBW: 0xd2, NEO_KHZ800: 0x0000, NEO_KHZ400: 0x0100 } },
    "TM1637Display.h": { lib: "TM1637", classes: { TM1637Display: TM1637 }, consts: { SEG_A: 0x01, SEG_B: 0x02, SEG_C: 0x04, SEG_D: 0x08, SEG_E: 0x10, SEG_F: 0x20, SEG_G: 0x40, SEG_DP: 0x80, DEFAULT_BIT_DELAY: 100 } },
    // Adafruit_7segment's print() takes the value itself (a number right-aligned, text from the left): rawPrint
    "Adafruit_LEDBackpack.h": { lib: "Adafruit LED Backpack", classes: { Adafruit_8x8matrix: MATRIX8, Adafruit_7segment: SEG7 }, rawPrint: ["Adafruit_7segment"], uses: ["Wire.h"],
      consts: { LED_ON: 1, LED_OFF: 0, LED_RED: 1, LED_YELLOW: 2, LED_GREEN: 3, HT16K33_BLINK_CMD: 0x80, HT16K33_BLINK_DISPLAYON: 1, HT16K33_BLINK_OFF: 0, HT16K33_BLINK_2HZ: 1, HT16K33_BLINK_1HZ: 2, HT16K33_BLINK_HALFHZ: 3, HT16K33_CMD_BRIGHTNESS: 0xe0, SEVENSEG_DIGITS: 5, RAW_BITS: 0 } },
    ...RANGE_HEADERS, ...IMU_HEADERS,
    "U8g2lib.h": { lib: "U8g2", classes: {}, u8g2: true, consts: { U8G2_R0: 0, U8G2_R1: 1, U8G2_R2: 2, U8G2_R3: 3, U8G2_MIRROR: 4, U8X8_PIN_NONE: 255, U8G2_DRAW_ALL: 15, U8G2_DRAW_UPPER_RIGHT: 1, U8G2_DRAW_UPPER_LEFT: 2, U8G2_DRAW_LOWER_LEFT: 4, U8G2_DRAW_LOWER_RIGHT: 8, U8G2_BTN_BW1: 1 }, uses: ["Wire.h"] }
  };
  HEADERS["TinyGPSPlus.h"] = HEADERS["TinyGPS++.h"];
  HEADERS["TFMPlus.h"] = { lib: "TFMPlus", classes: { TFMPlus: { begin: "bool/1", getData: "bool/1/3/&0,1,2", sendCommand: "bool/2", printFrame: "void/0", printReply: "void/0", printStatus: "void/0" } },
    consts: { TFMP_FRAME_SIZE: 9, TFMP_REPLY_SIZE: 8, TFMP_COMMAND_MAX: 8, TFMP_READY: 0, TFMP_SERIAL: 1, TFMP_HEADER: 2, TFMP_CHECKSUM: 3, TFMP_TIMEOUT: 4, TFMP_PASS: 5, TFMP_FAIL: 6, TFMP_WEAK: 10, TFMP_STRONG: 11, TFMP_FLOOD: 12, TFMP_MEASURE: 13,
      GET_FIRMWARE_VERSION: 0x00010407, TRIGGER_DETECTION: 0x00040400, SOFT_RESET: 0x00020405, HARD_RESET: 0x00100405, SAVE_SETTINGS: 0x00110405, SET_FRAME_RATE: 0x00030606, SET_BAUD_RATE: 0x00060808,
      STANDARD_FORMAT_CM: 0x01050505, PIXHAWK_FORMAT: 0x02050505, STANDARD_FORMAT_MM: 0x06050505, ENABLE_OUTPUT: 0x01070505, DISABLE_OUTPUT: 0x00070505,
      BAUD_9600: 0x002580, BAUD_14400: 0x003840, BAUD_19200: 0x004B00, BAUD_56000: 0x00DAC0, BAUD_115200: 0x01C200, BAUD_460800: 0x070800, BAUD_921600: 0x0E1000,
      FRAME_0: 0, FRAME_1: 1, FRAME_2: 2, FRAME_5: 5, FRAME_10: 10, FRAME_20: 20, FRAME_25: 25, FRAME_50: 50, FRAME_100: 100, FRAME_125: 125, FRAME_200: 200, FRAME_250: 250, FRAME_500: 500, FRAME_1000: 1000 } };
  HEADERS["DFRobotDFPlayerMini.h"] = { lib: "DFRobotDFPlayerMini", classes: { DFRobotDFPlayerMini: { begin: "bool/1/3", setTimeOut: "void/1", available: "bool/0", waitAvailable: "bool/0/1", readType: "uint8_t/0", read: "uint16_t/0", readCommand: "uint8_t/0",
    next: "void/0", previous: "void/0", play: "void/0/1", volumeUp: "void/0", volumeDown: "void/0", volume: "void/1", EQ: "void/1", loop: "void/1", outputDevice: "void/1", sleep: "void/0", reset: "void/0", start: "void/0", pause: "void/0",
    playFolder: "void/2", outputSetting: "void/2", enableLoopAll: "void/0", disableLoopAll: "void/0", playMp3Folder: "void/1", advertise: "void/1", playLargeFolder: "void/2", stopAdvertise: "void/0", stop: "void/0", loopFolder: "void/1",
    randomAll: "void/0", enableLoop: "void/0", disableLoop: "void/0", enableDAC: "void/0", disableDAC: "void/0", enableACK: "void/0", disableACK: "void/0", readState: "int/0", readVolume: "int/0", readEQ: "int/0",
    readFileCounts: "int/0/1", readCurrentFileNumber: "int/0/1", readFileCountsInFolder: "int/1", readFolderCounts: "int/0" } },
    consts: { DFPLAYER_EQ_NORMAL: 0, DFPLAYER_EQ_POP: 1, DFPLAYER_EQ_ROCK: 2, DFPLAYER_EQ_JAZZ: 3, DFPLAYER_EQ_CLASSIC: 4, DFPLAYER_EQ_BASS: 5, DFPLAYER_DEVICE_U_DISK: 1, DFPLAYER_DEVICE_SD: 2, DFPLAYER_DEVICE_AUX: 3, DFPLAYER_DEVICE_SLEEP: 4, DFPLAYER_DEVICE_FLASH: 5,
      DFPLAYER_RECEIVED_LENGTH: 10, DFPLAYER_SEND_LENGTH: 10, TimeOut: 0, WrongStack: 1, DFPlayerCardInserted: 2, DFPlayerCardRemoved: 3, DFPlayerCardOnline: 4, DFPlayerPlayFinished: 5, DFPlayerError: 6, DFPlayerUSBInserted: 7, DFPlayerUSBRemoved: 8,
      DFPlayerUSBOnline: 9, DFPlayerCardUSBOnline: 10, DFPlayerFeedBack: 11, Busy: 1, Sleeping: 2, SerialWrongStack: 3, CheckSumNotMatch: 4, FileIndexOut: 5, FileMismatch: 6, Advertise: 7 } };
  // the U8g2 constructors this simulation runs: controller, size, buffer, bus
  const U8RE = /^U8G2_(SSD1306|SH1106|ST7920|KS0108|PCD8544|[A-Z0-9]+)_(\d+)X(\d+)(?:_([A-Z0-9]+))?_([F12])(?:_(HW_I2C|SW_I2C|SW_SPI|HW_SPI|4W_SW_SPI|4W_HW_SPI|3W_SW_SPI|8080|6800))?$/;
  const U8OK = { "SSD1306 128x64": ["HW_I2C", "SW_I2C"], "SSD1306 128x32": ["HW_I2C", "SW_I2C"], "SH1106 128x64": ["HW_I2C", "SW_I2C"], "ST7920 128x64": ["SW_SPI", "HW_SPI", "8080"], "KS0108 128x64": [""], "PCD8544 84x48": ["4W_SW_SPI", "4W_HW_SPI"] };
  function u8Info(name) {
    const m = U8RE.exec(name); if (!m) return null;
    const ctl = m[1], w = +m[2], h = +m[3], bus = m[6] || "", key = `${ctl} ${w}x${h}`;
    const ok = U8OK[key] && U8OK[key].includes(bus);
    return { ctl, w, h, variant: m[4] || "", buf: m[5], bus, why: ok ? null : U8OK[key] ? `${name}: the ${ctl} ${w}×${h} runs in the simulation over ${U8OK[key].map(b => b || "its parallel bus").join(", ")} only` : `${name}: only the SSD1306, SH1106, ST7920, KS0108 and PCD8544 U8g2 displays are in the simulation` };
  }
  // the classes, objects and constants of the headers a sketch includes; names it uses for U8g2
  function declare(headers, ids) {
    const out = { classes: new Map(), objects: new Map(), consts: {}, libs: [], u8g2: false };
    const add = h => {
      const H = HEADERS[h]; if (!H || out.libs.includes(H.lib)) return;
      out.libs.push(H.lib);
      (H.uses || []).forEach(add);
      Object.keys(H.classes).forEach(c => out.classes.set(c, { methods: H.classes[c], fields: (H.fields || {})[c], as: (H.alias || {})[c], rawPrint: (H.rawPrint || []).includes(c) }));
      Object.entries(H.objects || {}).forEach(([o, c]) => out.objects.set(o, c));
      Object.assign(out.consts, H.consts);
      if (H.u8g2) out.u8g2 = true;
    };
    headers.forEach(add);
    if (out.u8g2) (ids || []).forEach(id => { const u = /^U8G2_/.test(id) && u8Info(id); if (u) out.classes.set(id, { methods: U8G2, u8: u, why: u.why }); });
    return out;
  }
  // "ret/least/most/&0,1": the arguments listed after & are references (int16_t &dist): the method gets { v } to set
  const methodOf = (cls, name) => { const s = cls.methods[name]; if (!s) return null; const [ret, lo, hi, rf] = s.split("/"); return { ret, lo: +lo, hi: hi === undefined || hi === "" ? +lo : +hi, refs: rf ? rf.slice(1).split(",").map(Number) : [] }; };
  const isFont = id => /^u8g2_font_\w+$/.test(id) || /^u8x8_font_\w+$/.test(id);

  // ---------------------------------------------------------------------------
  // A 1-bit picture in pages of 8 rows (byte x + (y >> 3) · w, bit y & 7), as the libraries keep it
  // ---------------------------------------------------------------------------
  function Canvas(w, h, setter) {
    const c = { W: w, H: h, buf: new Uint8Array(w * Math.ceil(h / 8)), rot: 0 };
    // set: (buf, index, bit, color) → the device's own colour rules
    c.raw = (x, y, color) => { if (x < 0 || y < 0 || x >= w || y >= h) return; setter(c.buf, x + (y >> 3) * w, 1 << (y & 7), color); };
    c.width = () => (c.rot & 1 ? h : w); c.height = () => (c.rot & 1 ? w : h);
    c.px = (x, y, color) => {
      x = Math.trunc(x); y = Math.trunc(y);
      switch (c.rot & 3) {
        case 1: { const t = x; x = w - 1 - y; y = t; break; }
        case 2: x = w - 1 - x; y = h - 1 - y; break;
        case 3: { const t = x; x = y; y = h - 1 - t; break; }
      }
      c.raw(x, y, color);
    };
    c.get = (x, y) => { if (x < 0 || y < 0 || x >= w || y >= h) return 0; return (c.buf[x + (y >> 3) * w] >> (y & 7)) & 1; };
    c.hline = (x, y, n, col) => { for (let i = 0; i < n; i++) c.px(x + i, y, col); };
    c.vline = (x, y, n, col) => { for (let i = 0; i < n; i++) c.px(x, y + i, col); };
    c.rect = (x, y, rw, rh, col) => { if (rw <= 0 || rh <= 0) return; c.hline(x, y, rw, col); c.hline(x, y + rh - 1, rw, col); c.vline(x, y, rh, col); c.vline(x + rw - 1, y, rh, col); };
    c.fill = (x, y, rw, rh, col) => { for (let i = 0; i < rw; i++) c.vline(x + i, y, rh, col); };
    // Bresenham, as Adafruit GFX writeLine
    c.line = (x0, y0, x1, y1, col) => {
      x0 = Math.trunc(x0); y0 = Math.trunc(y0); x1 = Math.trunc(x1); y1 = Math.trunc(y1);
      const steep = Math.abs(y1 - y0) > Math.abs(x1 - x0);
      if (steep) { [x0, y0] = [y0, x0]; [x1, y1] = [y1, x1]; }
      if (x0 > x1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
      const dx = x1 - x0, dy = Math.abs(y1 - y0), ys = y0 < y1 ? 1 : -1;
      let err = Math.trunc(dx / 2);
      for (; x0 <= x1; x0++) { if (steep) c.px(y0, x0, col); else c.px(x0, y0, col); err -= dy; if (err < 0) { y0 += ys; err += dx; } }
    };
    c.circle = (x0, y0, r, col, corners) => {
      let f = 1 - r, ddx = 1, ddy = -2 * r, x = 0, y = r;
      const all = corners === undefined;
      if (all) { c.px(x0, y0 + r, col); c.px(x0, y0 - r, col); c.px(x0 + r, y0, col); c.px(x0 - r, y0, col); }
      while (x < y) {
        if (f >= 0) { y--; ddy += 2; f += ddy; }
        x++; ddx += 2; f += ddx;
        if (all) { c.px(x0 + x, y0 + y, col); c.px(x0 - x, y0 + y, col); c.px(x0 + x, y0 - y, col); c.px(x0 - x, y0 - y, col); c.px(x0 + y, y0 + x, col); c.px(x0 - y, y0 + x, col); c.px(x0 + y, y0 - x, col); c.px(x0 - y, y0 - x, col); continue; }
        if (corners & 4) { c.px(x0 + x, y0 + y, col); c.px(x0 + y, y0 + x, col); }
        if (corners & 2) { c.px(x0 + x, y0 - y, col); c.px(x0 + y, y0 - x, col); }
        if (corners & 8) { c.px(x0 - y, y0 + x, col); c.px(x0 - x, y0 + y, col); }
        if (corners & 1) { c.px(x0 - y, y0 - x, col); c.px(x0 - x, y0 - y, col); }
      }
    };
    c.fillHelper = (x0, y0, r, corners, delta, col) => {
      let f = 1 - r, ddx = 1, ddy = -2 * r, x = 0, y = r, px = x, py = y;
      delta++;
      while (x < y) {
        if (f >= 0) { y--; ddy += 2; f += ddy; }
        x++; ddx += 2; f += ddx;
        if (x < y + 1) { if (corners & 1) c.vline(x0 + x, y0 - y, 2 * y + delta, col); if (corners & 2) c.vline(x0 - x, y0 - y, 2 * y + delta, col); }
        if (y !== py) { if (corners & 1) c.vline(x0 + py, y0 - px, 2 * px + delta, col); if (corners & 2) c.vline(x0 - py, y0 - px, 2 * px + delta, col); py = y; }
        px = x;
      }
    };
    c.disc = (x0, y0, r, col) => { c.vline(x0, y0 - r, 2 * r + 1, col); c.fillHelper(x0, y0, r, 3, 0, col); };
    c.rrect = (x, y, rw, rh, r, col) => {
      r = Math.min(r, Math.trunc(Math.min(rw, rh) / 2));
      c.hline(x + r, y, rw - 2 * r, col); c.hline(x + r, y + rh - 1, rw - 2 * r, col); c.vline(x, y + r, rh - 2 * r, col); c.vline(x + rw - 1, y + r, rh - 2 * r, col);
      c.circle(x + r, y + r, r, col, 1); c.circle(x + rw - r - 1, y + r, r, col, 2); c.circle(x + rw - r - 1, y + rh - r - 1, r, col, 4); c.circle(x + r, y + rh - r - 1, r, col, 8);
    };
    c.rfill = (x, y, rw, rh, r, col) => {
      r = Math.min(r, Math.trunc(Math.min(rw, rh) / 2));
      c.fill(x + r, y, rw - 2 * r, rh, col);
      c.fillHelper(x + rw - r - 1, y + r, r, 1, rh - 2 * r - 1, col); c.fillHelper(x + r, y + r, r, 2, rh - 2 * r - 1, col);
    };
    c.tri = (x0, y0, x1, y1, x2, y2, col) => { c.line(x0, y0, x1, y1, col); c.line(x1, y1, x2, y2, col); c.line(x2, y2, x0, y0, col); };
    // filled: each row between the edges, as Adafruit GFX fillTriangle
    c.ftri = (x0, y0, x1, y1, x2, y2, col) => {
      if (y0 > y1) { [y0, y1] = [y1, y0]; [x0, x1] = [x1, x0]; }
      if (y1 > y2) { [y2, y1] = [y1, y2]; [x2, x1] = [x1, x2]; }
      if (y0 > y1) { [y0, y1] = [y1, y0]; [x0, x1] = [x1, x0]; }
      if (y0 === y2) { const a = Math.min(x0, x1, x2), b = Math.max(x0, x1, x2); c.hline(a, y0, b - a + 1, col); return; }
      const dx01 = x1 - x0, dy01 = y1 - y0, dx02 = x2 - x0, dy02 = y2 - y0, dx12 = x2 - x1, dy12 = y2 - y1;
      let sa = 0, sb = 0, y;
      const last = y1 === y2 ? y1 : y1 - 1;
      for (y = y0; y <= last; y++) { let a = x0 + Math.trunc(sa / dy01), b = x0 + Math.trunc(sb / dy02); sa += dx01; sb += dx02; if (a > b) [a, b] = [b, a]; c.hline(a, y, b - a + 1, col); }
      sa = dx12 * (y - y1); sb = dx02 * (y - y0);
      for (; y <= y2; y++) { let a = x1 + Math.trunc(sa / dy12), b = x0 + Math.trunc(sb / dy02); sa += dx12; sb += dx02; if (a > b) [a, b] = [b, a]; c.hline(a, y, b - a + 1, col); }
    };
    // bitmaps: rows of bytes, the leftmost dot the top bit (msb) or bit 0 (XBM)
    c.bitmap = (x, y, bm, bw, bh, col, bg, lsb) => {
      const bytes = Math.trunc((bw + 7) / 8);
      for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
        const b = bm[j * bytes + (i >> 3)] & 255, on = lsb ? (b >> (i & 7)) & 1 : (b << (i & 7)) & 0x80;
        if (on) c.px(x + i, y + j, col); else if (bg !== undefined) c.px(x + i, y + j, bg);
      }
    };
    c.clear = () => c.buf.fill(0);
    return c;
  }
  // the 5×7 font (Adafruit GFX's classic one, from sim-lcd.js): 5 columns a character, bit 0 the top dot
  const FONT = () => (root.TubeLcd ? root.TubeLcd.FONT_GFX : new Uint8Array(256 * 5));
  // a glyph scaled sx × sy at x, y (its top left)
  function glyph(cv, x, y, ch, col, bg, sx, sy) {
    const F = FONT();
    for (let i = 0; i < 5; i++) {
      let line = F[ch * 5 + i];
      for (let j = 0; j < 8; j++, line >>= 1) {
        if (line & 1) { if (sx === 1 && sy === 1) cv.px(x + i, y + j, col); else cv.fill(x + i * sx, y + j * sy, sx, sy, col); }
        else if (bg !== undefined && bg !== col) { if (sx === 1 && sy === 1) cv.px(x + i, y + j, bg); else cv.fill(x + i * sx, y + j * sy, sx, sy, bg); }
      }
    }
    if (bg !== undefined && bg !== col) cv.fill(x + 5 * sx, y, sx, 8 * sy, bg);
  }
  // a U8g2 font by its name: the height and the width of its letters (drawn with the 5×7 font, scaled near them)
  function fontOf(name) {
    const n = String(name || ""), wh = /_(\d+)x(\d+)/.exec(n), num = /(?:B|R|_)(\d{2})_/.exec(n) || /(\d{2})_/.exec(n) || /(\d+)_[a-z]+$/.exec(n);
    let h = 8, w = 6;
    if (wh) { w = +wh[1]; h = +wh[2]; }
    else if (num) { h = +num[1]; w = Math.round(h * 0.6) + 1; }
    const sy = Math.max(1, Math.round(h / 10)), sx = Math.max(1, Math.round(w / 6));
    return { name: n, h, w: Math.max(w, 6 * sx), sx, sy, ascent: 7 * sy, descent: -sy };
  }

  // ---------------------------------------------------------------------------
  // The objects of a running sketch
  // ---------------------------------------------------------------------------
  // ctx: { $, host, board, K, pin, warn, err }
  function runtime(ctx) {
    const { $, host, board, K, warn } = ctx;
    const avr = board.arch === "avr";
    const steady = () => !!host.steady;
    // the circuit has to be at the sketch's time before a pin changes or is read; inside a transfer
    // (a burst: an I²C transmission, a byte to a display) the displays read the pins straight away and
    // the circuit catches up at its end, unless McuLibs.exact asks for an analogue step at every edge
    let burst = 0;
    const sync = function* () { if ($.t > $.simT && !steady() && !burst) yield; };
    function* X(g) {
      if (root.McuLibs.exact) return yield* g;
      if (!burst++ && host.burst) host.burst(true);
      let r;
      try { r = yield* g; } finally { if (!--burst && host.burst) host.burst(false); }
      yield* sync();
      return r;
    }
    const lv = new Map();
    // a push-pull output
    function* out(k, v) {
      v = v ? 1 : 0;
      if (lv.get(k) === v) return;
      yield* sync(); lv.set(k, v); host.write(k, v); $.act = true;
    }
    // an open-drain line (Wire): low, or let go to the pull-ups (the chip's own and the module's)
    function* od(k, low) {
      const v = low ? 0 : 2;
      if (lv.get(k) === v) return;
      yield* sync(); lv.set(k, v);
      if (low) host.write(k, 0); else host.mode(k, 2);
      $.act = true;
    }
    function* inp(k) { yield* sync(); return host.read(k); }
    const wait = dt => { $.t += dt; };
    const pinOrNone = p => (p === undefined || p === null || p < 0 || p === 255 ? null : ctx.pin(p));
    const dw = K.digitalWrite || 4e-6;

    // ---- Wire: an I²C master bit by bit at its clock ----
    function TwoWire(which) {
      const W = { sda: -1, scl: -1, hz: 100000, began: false, tx: null, rx: [], max: avr ? 32 : 128 };
      const q = () => 0.25 / W.hz;
      W.begin = function* (a, b) {
        if (avr && a !== undefined && b === undefined) { warn("Wire.begin(address) makes the board an I²C slave: that is not in the simulation"); return; }
        const sda = a !== undefined && b !== undefined && !avr ? a : which ? board.consts.SDA1 : board.consts.SDA;
        const scl = a !== undefined && b !== undefined && !avr ? b : which ? board.consts.SCL1 : board.consts.SCL;
        if (sda === undefined || scl === undefined) throw ctx.err("this board has no second I²C bus in the simulation");
        W.sda = ctx.pin(sda); W.scl = ctx.pin(scl); W.began = true;
        if (host.use) { host.use(W.sda, "sda", $.l); host.use(W.scl, "scl", $.l); }
        wait(K.call);
        yield* od(W.sda, false); yield* od(W.scl, false);
      };
      W.end = function* () { W.began = false; };
      W.setClock = function* (hz) { if (hz > 0) W.hz = Math.min(hz, avr ? 1e6 : 1e6); };
      W.setTimeOut = W.setWireTimeout = function* () {};
      W.beginTransmission = function* (a) { W.tx = { addr: a & 127, buf: [] }; wait(K.call); };
      W.write = function* (x, n) {
        if (!W.tx) { warn("Wire.write() outside beginTransmission() … endTransmission(): the byte is not sent"); return 0; }
        const add = b => { if (W.tx.buf.length >= W.max) { W.tx.over = true; return 0; } W.tx.buf.push(b & 255); return 1; };
        wait(K.call);
        if (typeof x === "string" || x instanceof Int8Array) { x = $.cs(x); let s = 0; for (let i = 0; i < x.length && (n === undefined || i < n); i++) s += add(x.charCodeAt(i)); return s; }
        if (x && typeof x === "object" && x.length !== undefined) { let s = 0; for (let i = 0; i < Math.min(x.length, n === undefined ? x.length : n); i++) s += add(x[i]); return s; }
        return add(+x || 0);
      };
      function* start() {
        yield* od(W.sda, false); yield* od(W.scl, false); wait(q());
        yield* od(W.sda, true); wait(2 * q());
        yield* od(W.scl, true); wait(q());
      }
      function* bit(b) { yield* od(W.sda, !b); wait(q()); yield* od(W.scl, false); wait(2 * q()); yield* od(W.scl, true); wait(q()); }
      function* rbit() { yield* od(W.sda, false); wait(q()); yield* od(W.scl, false); wait(q()); const v = yield* inp(W.sda); wait(q()); yield* od(W.scl, true); wait(q()); return v; }
      function* stop() { yield* od(W.sda, true); wait(q()); yield* od(W.scl, false); wait(q()); yield* od(W.sda, false); wait(2 * q()); }
      function* byte(b) { for (let i = 7; i >= 0; i--) yield* bit((b >> i) & 1); return (yield* rbit()) === 0; }
      W.endTransmission = function* (sendStop) { return yield* X(endTx(sendStop)); };
      W.requestFrom = function* (a, n) { return yield* X(reqFrom(a, n)); };
      function* endTx(sendStop) {
        const tx = W.tx; W.tx = null;
        if (!tx) return 4;
        if (!W.began) { warn("Wire.endTransmission() before Wire.begin(): nothing is sent"); return 4; }
        if (tx.over) warn(`Wire sends at most ${W.max} bytes at a time on this board: the rest were dropped`);
        wait(K.call * 4);
        yield* start();
        if (!(yield* byte(tx.addr << 1))) { yield* stop(); return 2; }
        for (const b of tx.buf) if (!(yield* byte(b))) { yield* stop(); return 3; }
        if (sendStop !== 0 && sendStop !== false) yield* stop();
        return 0;
      }
      function* reqFrom(a, n) {
        W.rx = [];
        if (!W.began) { warn("Wire.requestFrom() before Wire.begin()"); return 0; }
        yield* start();
        if (!(yield* byte(((a & 127) << 1) | 1))) { yield* stop(); return 0; }
        for (let i = 0; i < n; i++) {
          let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | (yield* rbit());
          yield* bit(i === n - 1 ? 1 : 0);
          W.rx.push(b);
        }
        yield* stop();
        return n;
      }
      W.available = function* () { return W.rx.length; };
      W.read = function* () { return W.rx.length ? W.rx.shift() : -1; };
      W.peek = function* () { return W.rx.length ? W.rx[0] : -1; };
      return W;
    }
    const wires = { Wire: TwoWire(0), Wire1: TwoWire(1) };
    const wire0 = wires.Wire;

    // the Print class's print(): text out a character at a time through write()
    const printer = o => {
      o.print = function* (s) { let n = 0; for (let i = 0; i < s.length; i++) n += yield* o.write(s.charCodeAt(i) & 255); return n; };
      o.println = function* (s) { return yield* o.print((s || "") + "\r\n"); };
      o.printf = function* (s) { return yield* o.print(s); };
    };

    // ---- the HD44780's command set, shared by LiquidCrystal and LiquidCrystal_I2C ----
    function hd44780(o, send, cols0, rows0) {
      o.cols = cols0 || 16; o.rows = rows0 || 1; o.fn = 0; o.ctl = 0x04; o.mode = 0x02; o.off = [0, 0x40, o.cols, 0x40 + o.cols];
      const cmd = function* (v) { yield* send(v & 255, 0); };
      o.command = cmd;
      o.clear = function* () { yield* cmd(0x01); wait(2000e-6); };
      o.home = function* () { yield* cmd(0x02); wait(2000e-6); };
      o.setRowOffsets = function* (a, b, c, d) { o.off = [a, b, c, d]; };
      o.setCursor = function* (c, r) { const max = 4; if (r >= max) r = max - 1; if (r >= o.lines) r = o.lines - 1; yield* cmd(0x80 | ((c + o.off[Math.max(0, r)]) & 255)); };
      o.noDisplay = function* () { o.ctl &= ~0x04; yield* cmd(0x08 | o.ctl); };
      o.display = function* () { o.ctl |= 0x04; yield* cmd(0x08 | o.ctl); };
      o.noCursor = function* () { o.ctl &= ~0x02; yield* cmd(0x08 | o.ctl); };
      o.cursor = function* () { o.ctl |= 0x02; yield* cmd(0x08 | o.ctl); };
      o.noBlink = function* () { o.ctl &= ~0x01; yield* cmd(0x08 | o.ctl); };
      o.blink = function* () { o.ctl |= 0x01; yield* cmd(0x08 | o.ctl); };
      o.scrollDisplayLeft = function* () { yield* cmd(0x18); };
      o.scrollDisplayRight = function* () { yield* cmd(0x1c); };
      o.leftToRight = function* () { o.mode |= 0x02; yield* cmd(0x04 | o.mode); };
      o.rightToLeft = function* () { o.mode &= ~0x02; yield* cmd(0x04 | o.mode); };
      o.autoscroll = function* () { o.mode |= 0x01; yield* cmd(0x04 | o.mode); };
      o.noAutoscroll = function* () { o.mode &= ~0x01; yield* cmd(0x04 | o.mode); };
      o.createChar = function* (loc, map) { loc &= 7; yield* cmd(0x40 | (loc << 3)); for (let i = 0; i < 8; i++) yield* send(map && i < map.length ? map[i] & 255 : 0, 1); };
      o.write = function* (v) { yield* send(v & 255, 1); return 1; };
      printer(o);
    }

    // ---- LiquidCrystal (Arduino's, 1.0.7): parallel, 4 or 8 bits ----
    function LiquidCrystal(a) {
      const n = a.length, o = {};
      let rs, rw = -1, en, d;
      if (n === 6) { [rs, en] = a; d = a.slice(2); }
      else if (n === 7) { [rs, rw, en] = a; d = a.slice(3); }
      else if (n === 10) { [rs, en] = a; d = a.slice(2); }
      else if (n === 11) { [rs, rw, en] = a; d = a.slice(3); }
      else throw ctx.err(`LiquidCrystal(…) takes 6, 7, 10 or 11 pin numbers, not ${n}`);
      const P = { rs: ctx.pin(rs), rw: pinOrNone(rw), en: ctx.pin(en), d: d.map(p => ctx.pin(p)) }, eight = P.d.length === 8;
      const wr = function* (k, v) { wait(dw); yield* out(k, v); };
      const pulse = function* () { yield* wr(P.en, 0); wait(1e-6); yield* wr(P.en, 1); wait(1e-6); yield* wr(P.en, 0); wait(100e-6); };
      const bits = function* (v, nb) { yield* X((function* () { for (let i = 0; i < nb; i++) yield* wr(P.d[i], (v >> i) & 1); yield* pulse(); })()); };
      const send = function* (v, mode) {
        if (!o.began) { o.began = true; warn("LiquidCrystal: a write before lcd.begin(): the display has not been set up"); }
        yield* X((function* () {
          yield* wr(P.rs, mode); if (P.rw !== null) yield* wr(P.rw, 0);
          if (eight) yield* bits(v, 8); else { yield* bits(v >> 4, 4); yield* bits(v, 4); }
        })());
      };
      hd44780(o, send, 16, 1);
      o.lines = 1;
      o.begin = function* (cols, lines, dots) {
        o.began = true;
        cols = cols === undefined ? 16 : cols; lines = lines === undefined ? 1 : lines;
        o.cols = cols; o.lines = lines; o.off = [0, 0x40, cols, 0x40 + cols];
        o.fn = (eight ? 0x10 : 0) | (lines > 1 ? 0x08 : 0) | (dots && lines === 1 ? 0x04 : 0);
        wait(K.pinMode * (3 + P.d.length));
        wait(50000e-6);
        yield* wr(P.rs, 0); yield* wr(P.en, 0); if (P.rw !== null) yield* wr(P.rw, 0);
        if (!eight) { yield* bits(0x03, 4); wait(4500e-6); yield* bits(0x03, 4); wait(4500e-6); yield* bits(0x03, 4); wait(150e-6); yield* bits(0x02, 4); }
        else { yield* send(0x20 | o.fn, 0); wait(4500e-6); yield* send(0x20 | o.fn, 0); wait(150e-6); yield* send(0x20 | o.fn, 0); }
        yield* send(0x20 | o.fn, 0);
        o.ctl = 0x04; yield* send(0x08 | o.ctl, 0);
        yield* o.clear();
        o.mode = 0x02; yield* send(0x04 | o.mode, 0);
      };
      return o;
    }

    // ---- LiquidCrystal_I2C (1.1.2, Frank de Brabander's): a PCF8574 backpack, 4-bit nibbles over Wire ----
    function LiquidCrystal_I2C(a) {
      if (a.length !== 3) throw ctx.err(`LiquidCrystal_I2C(address, columns, rows) takes 3 values, not ${a.length}`);
      const o = {}, addr = a[0] & 127, W = wire0;
      let bl = 0x00, warnedNack = false;
      const exp = function* (data) {
        yield* W.beginTransmission(addr); yield* W.write((data | bl) & 255);
        const r = yield* W.endTransmission();
        if (r && !warnedNack) { warnedNack = true; warn(`LiquidCrystal_I2C: nothing answers at 0x${addr.toString(16).toUpperCase()} (check the address and the SDA/SCL wires)`); }
      };
      const nib = function* (v) { yield* exp(v); yield* exp(v | 0x04); wait(1e-6); yield* exp(v & ~0x04); wait(50e-6); };
      const send = function* (v, mode) { yield* nib((v & 0xf0) | mode); yield* nib(((v << 4) & 0xf0) | mode); };
      hd44780(o, send, a[1], a[2]);
      o.lines = a[2];
      o.begin = function* (cols, lines) {
        if (cols !== undefined) o.cols = cols; if (lines !== undefined) o.lines = lines;
        o.off = [0, 0x40, o.cols, 0x40 + o.cols];
        o.fn = (o.lines > 1 ? 0x08 : 0);
        wait(50e-3);
        yield* exp(bl); wait(1000e-3);
        yield* nib(0x03 << 4); wait(4500e-6); yield* nib(0x03 << 4); wait(4500e-6); yield* nib(0x03 << 4); wait(150e-6);
        yield* nib(0x02 << 4);
        yield* send(0x20 | o.fn, 0);
        o.ctl = 0x04; yield* send(0x08 | o.ctl, 0);
        yield* o.clear();
        o.mode = 0x02; yield* send(0x04 | o.mode, 0);
        yield* o.home();
      };
      o.init = function* () { if (!W.began) yield* W.begin(); yield* o.begin(); };
      const begin0 = o.begin;
      o.begin = function* (c, r) { if (!W.began) yield* W.begin(); yield* begin0(c, r); };
      o.backlight = function* () { bl = 0x08; yield* exp(0); };
      o.noBacklight = function* () { bl = 0x00; yield* exp(0); };
      o.setBacklight = function* (v) { if (v) yield* o.backlight(); else yield* o.noBacklight(); };
      o.on = function* () { yield* o.display(); yield* o.backlight(); };
      o.off = function* () { yield* o.noBacklight(); yield* o.noDisplay(); };
      o.printstr = function* (s) { return yield* o.print(s); };
      o.load_custom_character = o.createChar;
      return o;
    }

    // ---- Adafruit GFX: the drawing calls over a canvas; the device sends it ----
    function gfx(o, cv) {
      o.cv = cv; o.cx = 0; o.cy = 0; o.sx = 1; o.sy = 1; o.fg = 0xffff; o.bg = 0xffff; o.wrap = true; o.cp437 = false;
      const C = v => (v === undefined ? 0xffff : v);
      o.drawPixel = function* (x, y, c) { cv.px(x, y, c); };
      o.drawLine = function* (x0, y0, x1, y1, c) { cv.line(x0, y0, x1, y1, c); };
      o.drawFastHLine = function* (x, y, w, c) { cv.hline(x, y, w, c); };
      o.drawFastVLine = function* (x, y, h, c) { cv.vline(x, y, h, c); };
      o.drawRect = function* (x, y, w, h, c) { cv.rect(x, y, w, h, c); };
      o.fillRect = function* (x, y, w, h, c) { cv.fill(x, y, w, h, c); };
      o.fillScreen = function* (c) { cv.fill(0, 0, cv.width(), cv.height(), c); };
      o.drawCircle = function* (x, y, r, c) { cv.circle(x, y, r, c); };
      o.fillCircle = function* (x, y, r, c) { cv.disc(x, y, r, c); };
      o.drawRoundRect = function* (x, y, w, h, r, c) { cv.rrect(x, y, w, h, r, c); };
      o.fillRoundRect = function* (x, y, w, h, r, c) { cv.rfill(x, y, w, h, r, c); };
      o.drawTriangle = function* (x0, y0, x1, y1, x2, y2, c) { cv.tri(x0, y0, x1, y1, x2, y2, c); };
      o.fillTriangle = function* (x0, y0, x1, y1, x2, y2, c) { cv.ftri(x0, y0, x1, y1, x2, y2, c); };
      o.drawBitmap = function* (x, y, bm, w, h, c, bg) { cv.bitmap(x, y, bm, w, h, c, bg, false); };
      o.drawXBitmap = function* (x, y, bm, w, h, c) { cv.bitmap(x, y, bm, w, h, c, undefined, true); };
      o.drawChar = function* (x, y, ch, c, bg, sx, sy) { glyph(cv, x, y, ch & 255, c, bg, sx || 1, sy || sx || 1); };
      o.setCursor = function* (x, y) { o.cx = x; o.cy = y; };
      o.getCursorX = function* () { return o.cx; };
      o.getCursorY = function* () { return o.cy; };
      o.setTextSize = function* (x, y) { o.sx = Math.max(1, x | 0); o.sy = Math.max(1, (y === undefined ? x : y) | 0); };
      o.setTextColor = function* (c, bg) { o.fg = c; o.bg = bg === undefined ? c : bg; };
      o.setTextWrap = function* (w) { o.wrap = !!w; };
      o.cp437 = function* (x) { o.cp437on = x === undefined ? true : !!x; };
      o.setRotation = function* (r) { cv.rot = r & 3; };
      o.getRotation = function* () { return cv.rot; };
      o.width = function* () { return cv.width(); };
      o.height = function* () { return cv.height(); };
      o.getPixel = function* (x, y) { return cv.get(x, y); };
      o.setFont = function* () { warn("setFont(): other fonts are drawn with the built-in 5×7 font in the simulation"); };
      o.write = function* (ch) {
        ch &= 255;
        if (ch === 10) { o.cx = 0; o.cy += o.sy * 8; return 1; }
        if (ch === 13) return 1;
        if (o.wrap && o.cx + o.sx * 6 > cv.width()) { o.cx = 0; o.cy += o.sy * 8; }
        if (o.fg === 0xffff && !o.noColorWarned && o.colorRule === "oled") { o.noColorWarned = true; warn("text with no setTextColor(): this display's library draws nothing in that colour, on the real one too (add display.setTextColor(SSD1306_WHITE))"); }
        glyph(cv, o.cx, o.cy, !o.cp437on && ch >= 176 ? ch + 1 : ch, C(o.fg), o.bg === o.fg ? undefined : o.bg, o.sx, o.sy);
        o.cx += o.sx * 6;
        return 1;
      };
      printer(o);
    }
    // the OLEDs' colour rule (SSD1306_WHITE sets, BLACK clears, INVERSE flips; anything else draws nothing)
    const oledSet = (b, i, m, c) => { if (c === 1) b[i] |= m; else if (c === 0) b[i] &= ~m; else if (c === 2) b[i] ^= m; };
    // the PCD8544's (BLACK = 1 sets a dot, any other colour clears it)
    const pcdSet = (b, i, m, c) => { if (c) b[i] |= m; else b[i] &= ~m; };

    // ---- Adafruit_SSD1306 (2.5): over Wire, 32 bytes a transmission on an AVR ----
    function Adafruit_SSD1306(a) {
      let w = 128, h = 64, W = wire0, rst = -1, clkDuring = 400000, clkAfter = 100000;
      if (a.length >= 3 && a[2] && a[2].beginTransmission) { w = a[0]; h = a[1]; W = a[2]; rst = a.length > 3 ? a[3] : -1; if (a.length > 4) clkDuring = a[4]; if (a.length > 5) clkAfter = a[5]; }
      else if (a.length >= 5) throw ctx.err("Adafruit_SSD1306 over SPI: the OLED parts here are I²C modules (use Adafruit_SSD1306(128, 64, &Wire, -1))");
      else if (a.length === 2) { w = a[0]; h = a[1]; }
      else if (a.length === 1) { rst = a[0]; }
      const o = { colorRule: "oled" }, cv = Canvas(w, h, oledSet);
      gfx(o, cv);
      let addr = 0, vcc = 2, contrast = 0x8f;
      const wireMax = avr ? 32 : 128;
      const cmds = function* (list) {
        yield* W.beginTransmission(addr); yield* W.write(0x00); let n = 1;
        for (const c of list) { if (n >= wireMax) { yield* W.endTransmission(); yield* W.beginTransmission(addr); yield* W.write(0x00); n = 1; } yield* W.write(c); n++; }
        return yield* W.endTransmission();
      };
      o.begin = function* (vcs, ad, reset, periph) {
        vcc = vcs === undefined ? 2 : vcs; addr = ad ? ad & 127 : h === 32 ? 0x3c : 0x3d;
        if (periph !== false && periph !== 0 && !W.began) yield* W.begin();   // a bus already begun keeps its pins (Wire.begin(SDA, SCL) on an ESP32)
        if (reset !== false && reset !== 0 && rst >= 0) { const k = ctx.pin(rst); wait(K.pinMode); yield* out(k, 1); wait(1e-3); yield* out(k, 0); wait(10e-3); yield* out(k, 1); }
        cv.clear();
        const hz = W.hz; yield* W.setClock(clkDuring);
        let comPins = 0x02; contrast = 0x8f;
        if (w === 128 && h === 64) { comPins = 0x12; contrast = vcc === 1 ? 0x9f : 0xcf; }
        else if (w === 96 && h === 16) { comPins = 0x2; contrast = vcc === 1 ? 0x10 : 0xaf; }
        const r = yield* cmds([0xae, 0xd5, 0x80, 0xa8, h - 1, 0xd3, 0x00, 0x40, 0x8d, vcc === 1 ? 0x10 : 0x14, 0x20, 0x00, 0xa1, 0xc8,
          0xda, comPins, 0x81, contrast, 0xd9, vcc === 1 ? 0x22 : 0xf1, 0xdb, 0x40, 0xa4, 0xa6, 0x2e, 0xaf]);
        yield* W.setClock(clkAfter || hz);
        if (r) warn(`Adafruit_SSD1306: nothing answers at 0x${addr.toString(16).toUpperCase()}${ad ? "" : " (begin() with no address takes 0x3D for a 64-row display; most modules answer at 0x3C: display.begin(SSD1306_SWITCHCAPVCC, 0x3C))"}`);
        return 1;
      };
      o.display = function* () {
        const hz = W.hz; yield* W.setClock(clkDuring);
        yield* cmds([0x22, 0x00, 0xff, 0x21, 0x00, w - 1]);
        yield* W.beginTransmission(addr); yield* W.write(0x40); let n = 1;
        for (let i = 0; i < cv.buf.length; i++) { if (n >= wireMax) { yield* W.endTransmission(); yield* W.beginTransmission(addr); yield* W.write(0x40); n = 1; } yield* W.write(cv.buf[i]); n++; }
        yield* W.endTransmission();
        yield* W.setClock(clkAfter || hz);
      };
      o.clearDisplay = function* () { cv.clear(); };
      o.invertDisplay = function* (i) { yield* cmds([i ? 0xa7 : 0xa6]); };
      o.dim = function* (d) { yield* cmds([0x81, d ? 0 : contrast]); };
      o.ssd1306_command = o.oled_command = function* (c) { yield* cmds([c & 255]); };
      o.setContrast = function* (c) { yield* cmds([0x81, c & 255]); };
      o.startscrollright = o.startscrollleft = o.startscrolldiagright = o.startscrolldiagleft = function* () { warn("the SSD1306's own scrolling is not in the simulation: the picture stays still"); };
      o.stopscroll = function* () { yield* cmds([0x2e]); };
      return o;
    }
    // ---- Adafruit_SH1106G (Adafruit_SH110X 2.1): the SH1106, a page at a time, columns from 2 ----
    function Adafruit_SH1106G(a) {
      const w = a[0] || 128, h = a[1] || 64, W = a[2] && a[2].beginTransmission ? a[2] : wire0, rst = a.length > 3 ? a[3] : -1;
      const o = { colorRule: "oled" }, cv = Canvas(w, h, oledSet);
      gfx(o, cv);
      let addr = 0x3c;
      const wireMax = avr ? 32 : 128;
      const cmds = function* (list) { yield* W.beginTransmission(addr); yield* W.write(0x00); for (const c of list) yield* W.write(c); return yield* W.endTransmission(); };
      o.begin = function* (ad, reset) {
        addr = ad === undefined ? 0x3c : ad & 127;
        if (!W.began) yield* W.begin();
        if (reset !== false && reset !== 0 && rst >= 0) { const k = ctx.pin(rst); yield* out(k, 1); wait(1e-3); yield* out(k, 0); wait(10e-3); yield* out(k, 1); }
        cv.clear();
        const r = yield* cmds([0xae, 0xd5, 0x80, 0xa8, 0x3f, 0xd3, 0x00, 0x40, 0xad, 0x8b, 0xa1, 0xc8, 0xda, 0x12, 0x81, 0xff, 0xd9, 0x1f, 0xdb, 0x40, 0x33, 0xa6, 0xa4]);
        wait(100e-3);
        yield* cmds([0xaf]);
        if (r) warn(`Adafruit_SH1106G: nothing answers at 0x${addr.toString(16).toUpperCase()}`);
        return 1;
      };
      o.display = function* () {
        for (let p = 0; p < h / 8; p++) {
          yield* cmds([0xb0 + p, 0x10 | (2 >> 4), 2 & 0x0f]);
          let i = 0;
          while (i < w) { yield* W.beginTransmission(addr); yield* W.write(0x40); for (let n = 1; n < wireMax && i < w; n++, i++) yield* W.write(cv.buf[p * w + i]); yield* W.endTransmission(); }
        }
      };
      o.clearDisplay = function* () { cv.clear(); };
      o.invertDisplay = function* (i) { yield* cmds([i ? 0xa7 : 0xa6]); };
      o.dim = function* (d) { yield* cmds([0x81, d ? 0 : 0xff]); };
      o.oled_command = o.ssd1306_command = function* (c) { yield* cmds([c & 255]); };
      o.setContrast = function* (c) { yield* cmds([0x81, c & 255]); };
      o.startscrollright = o.startscrollleft = o.startscrolldiagright = o.startscrolldiagleft = o.stopscroll = function* () {};
      return o;
    }
    // ---- Adafruit_PCD8544 (2.0): software SPI on 5 pins, or the board's SPI at 4 MHz ----
    function Adafruit_PCD8544(a) {
      let sclk, din, dc, cs, rst, hw = false;
      if (a.length === 5) [sclk, din, dc, cs, rst] = a;
      else if (a.length === 4) { [sclk, din, dc, rst] = a; cs = -1; }
      else if (a.length === 3) { [dc, cs, rst] = a; hw = true; sclk = board.consts.SCK; din = board.consts.MOSI; }
      else throw ctx.err(`Adafruit_PCD8544(…) takes 5 pins (SCLK, DIN, DC, CS, RST), or 3 (DC, CS, RST) on the board's SPI, not ${a.length}`);
      const P = { sclk: ctx.pin(sclk), din: ctx.pin(din), dc: ctx.pin(dc), cs: pinOrNone(cs), rst: pinOrNone(rst) };
      const o = {}, cv = Canvas(84, 48, pcdSet);
      gfx(o, cv);
      o.fg = 1; o.bg = 1;
      let vop = 40, bias = 4;
      const half = hw ? 0.125e-6 : avr ? 1e-6 : 0.5e-6;
      const spi = function* (b) { for (let i = 7; i >= 0; i--) { yield* out(P.din, (b >> i) & 1); wait(half); yield* out(P.sclk, 1); wait(half); yield* out(P.sclk, 0); } };
      const tx = function* (dcv, bytes) { yield* X((function* () { yield* out(P.dc, dcv); if (P.cs !== null) yield* out(P.cs, 0); for (const b of bytes) yield* spi(b); if (P.cs !== null) yield* out(P.cs, 1); })()); wait(K.call); };
      o.command = function* (c) { yield* tx(0, [c & 255]); };
      o.begin = function* (contrast, b) {
        vop = contrast === undefined ? 40 : contrast & 127; bias = b === undefined ? 4 : b & 7;
        wait(K.pinMode * 5);
        yield* out(P.sclk, 0);
        if (P.rst !== null) { yield* out(P.rst, 0); wait(1e-3); yield* out(P.rst, 1); }
        yield* tx(0, [0x21, 0x10 | bias, 0x20]);
        yield* tx(0, [0x21, 0x80 | vop, 0x20]);
        yield* tx(0, [0x20, 0x0c]);
        cv.clear();
        return 1;
      };
      o.setContrast = function* (v) { vop = Math.min(127, v & 127); yield* tx(0, [0x21, 0x80 | vop, 0x20]); };
      o.getContrast = function* () { return vop; };
      o.setBias = function* (v) { bias = v & 7; yield* tx(0, [0x21, 0x10 | bias, 0x20]); };
      o.invertDisplay = function* (i) { yield* tx(0, [0x20, i ? 0x0d : 0x0c]); };
      o.display = function* () {
        for (let p = 0; p < 6; p++) { yield* tx(0, [0x40 | p, 0x80]); yield* tx(1, cv.buf.subarray(p * 84, p * 84 + 84)); }
        yield* tx(0, [0x40]);
      };
      o.clearDisplay = function* () { cv.clear(); };
      o.dim = o.startscrollright = o.startscrollleft = o.startscrolldiagright = o.startscrolldiagleft = o.stopscroll = function* () {};
      o.ssd1306_command = o.oled_command = o.command;
      return o;
    }

    // ---- LedControl (1.0.6): MAX7219s chained on DIN, CLK, CS (LOAD), shiftOut MSB first, a word per chip ----
    // its charTable: the no-decode segment bytes (DP A B C D E F G) of characters 0–127 (digits and hex at 0–15 too)
    const LC_CHARS = (() => { const t = new Uint8Array(128), set = (i, v) => v.forEach((b, k) => { t[i + k] = b; });
      set(0, [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b, 0x77, 0x1f, 0x0d, 0x3d, 0x4f, 0x47]); set(44, [0x80, 0x01, 0x80]); set(48, [0x7e, 0x30, 0x6d, 0x79, 0x33, 0x5b, 0x5f, 0x70, 0x7f, 0x7b]);
      set(65, [0x77, 0x1f, 0x0d, 0x3d, 0x4f, 0x47, 0x00, 0x37]); t[76] = 0x0e; t[80] = 0x67; t[95] = 0x08;
      set(97, [0x77, 0x1f, 0x0d, 0x3d, 0x4f, 0x47, 0x00, 0x37]); t[108] = 0x0e; t[110] = 0x15; t[111] = 0x1d; t[112] = 0x67; return t; })();
    function LedControl(a) {
      if (a.length !== 3 && a.length !== 4) throw ctx.err(`LedControl(dataPin, clkPin, csPin, numDevices) takes 3 or 4 values, not ${a.length}`);
      const P = { din: ctx.pin(a[0]), clk: ctx.pin(a[1]), cs: ctx.pin(a[2]) }, req = a.length > 3 ? a[3] | 0 : 1, n = req <= 0 || req > 8 ? 8 : req;
      const o = {}, status = new Uint8Array(64);
      let ready = false;
      // shiftOut(): each bit three digitalWrite()s
      const spi = function* (addr, op, data) {
        const sd = new Uint8Array(2 * n); sd[addr * 2 + 1] = op & 255; sd[addr * 2] = data & 255;
        yield* X((function* () {
          yield* out(P.cs, 0); wait(dw);
          for (let i = 2 * n; i > 0; i--) for (let j = 7; j >= 0; j--) { yield* out(P.din, (sd[i - 1] >> j) & 1); wait(dw); yield* out(P.clk, 1); wait(dw); yield* out(P.clk, 0); wait(dw); }
          yield* out(P.cs, 1); wait(dw);
        })());
      };
      // what the constructor does (here at the first call): CS high, then each chip out of test, all 8 digits
      // scanned, no decode, cleared and shut down
      const init = function* () {
        if (ready) return; ready = true;
        wait(K.pinMode * 3); yield* out(P.clk, 0); yield* out(P.cs, 1);
        for (let i = 0; i < n; i++) { yield* spi(i, 15, 0); yield* spi(i, 11, 7); yield* spi(i, 9, 0); for (let r = 0; r < 8; r++) { status[i * 8 + r] = 0; yield* spi(i, r + 1, 0); } yield* spi(i, 12, 0); }
      };
      const ok = addr => addr >= 0 && addr < n;
      o.getDeviceCount = function* () { yield* init(); return n; };
      o.shutdown = function* (addr, b) { yield* init(); if (ok(addr)) yield* spi(addr, 12, b ? 0 : 1); };
      o.setScanLimit = function* (addr, l) { yield* init(); if (ok(addr) && l >= 0 && l < 8) yield* spi(addr, 11, l); };
      o.setIntensity = function* (addr, v) { yield* init(); if (ok(addr) && v >= 0 && v < 16) yield* spi(addr, 10, v); };
      o.clearDisplay = function* (addr) { yield* init(); if (!ok(addr)) return; for (let r = 0; r < 8; r++) { status[addr * 8 + r] = 0; yield* spi(addr, r + 1, 0); } };
      o.setLed = function* (addr, row, col, st) {
        yield* init(); if (!ok(addr) || row < 0 || row > 7 || col < 0 || col > 7) return;
        const k = addr * 8 + row, v = 0x80 >> col; status[k] = st ? status[k] | v : status[k] & ~v; yield* spi(addr, row + 1, status[k]);
      };
      o.setRow = function* (addr, row, v) { yield* init(); if (!ok(addr) || row < 0 || row > 7) return; status[addr * 8 + row] = v & 255; yield* spi(addr, row + 1, v); };
      o.setColumn = function* (addr, col, v) { yield* init(); if (!ok(addr) || col < 0 || col > 7) return; for (let row = 0; row < 8; row++) yield* o.setLed(addr, row, col, (v >> (7 - row)) & 1); };
      o.setDigit = function* (addr, dig, v, dp) { yield* init(); v &= 255; if (!ok(addr) || dig < 0 || dig > 7 || v > 15) return; const b = LC_CHARS[v] | (dp ? 0x80 : 0); status[addr * 8 + dig] = b; yield* spi(addr, dig + 1, b); };
      o.setChar = function* (addr, dig, ch, dp) { yield* init(); if (!ok(addr) || dig < 0 || dig > 7) return; let i = ch & 255; if (i > 127) i = 32; const b = LC_CHARS[i] | (dp ? 0x80 : 0); status[addr * 8 + dig] = b; yield* spi(addr, dig + 1, b); };
      return o;
    }

    // ---- Adafruit NeoPixel (1.12): the pixels' bytes in the strip's colour order, scaled by the brightness as they are
    // set; show() sends each byte MSB first as high pulses (0.4 µs a 0, 0.8 µs a 1, 1.25 µs a bit; 0.375 and 0.8125 µs on
    // a 16 MHz AVR), at least 300 µs after the last one ended (canShow) ----
    const NEO_GAMMA = Uint8Array.from({ length: 256 }, (_, i) => Math.floor(Math.pow(i / 255, 2.6) * 255 + 0.5));
    function Adafruit_NeoPixel(a) {
      const o = {};
      let n = 0, pin = -1, type = 0x52, rO = 1, gO = 0, bO = 2, wO = 1, px = new Uint8Array(0), bright = 0, begun = false, endT = -1, said = false;
      const setType = t => { type = t & 0xffff; wO = (t >> 6) & 3; rO = (t >> 4) & 3; gO = (t >> 2) & 3; bO = t & 3; o._len(n); };
      o._len = l => { n = l & 0xffff; px = new Uint8Array(n * (wO === rO ? 3 : 4)); };
      if (a.length) { o._len(a[0]); pin = a.length > 1 ? a[1] | 0 : 6; setType(a.length > 2 ? a[2] : 0x52); }
      const T = () => (type & 0x100 ? [0.5e-6, 1.2e-6, 2.5e-6] : avr ? [0.375e-6, 0.8125e-6, 1.25e-6] : [0.4e-6, 0.8e-6, 1.25e-6]);
      o.begin = function* () { if (pin >= 0) { const k = ctx.pin(pin); wait(K.pinMode); yield* out(k, 0); } begun = true; };
      o.setPin = function* (p) { pin = p | 0; if (begun && pin >= 0) yield* out(ctx.pin(pin), 0); };
      o.updateLength = function* (l) { o._len(l); };
      o.updateType = function* (t) { setType(t); };
      o.numPixels = function* () { return n; };
      o.getPin = function* () { return pin; };
      o.canShow = function* () { return endT < 0 || $.t - endT >= 300e-6 ? 1 : 0; };
      o.show = function* () {
        if (!begun || pin < 0) { if (!said) { said = true; warn("strip.show() before strip.begin(): the pin is not an output, so the pixels get nothing"); } return; }
        if (endT >= 0 && $.t - endT < 300e-6) $.t = endT + 300e-6;
        const k = ctx.pin(pin), [t0, t1, tb] = T();
        yield* X((function* () {
          for (let i = 0; i < px.length; i++) for (let j = 7; j >= 0; j--) { const h = (px[i] >> j) & 1 ? t1 : t0; yield* out(k, 1); wait(h); yield* out(k, 0); wait(tb - h); }
        })());
        endT = $.t;
      };
      const set = (i, r, g, b, w) => {
        if (i < 0 || i >= n) return;
        if (bright) { r = (r * bright) >> 8; g = (g * bright) >> 8; b = (b * bright) >> 8; w = (w * bright) >> 8; }
        const q = wO === rO ? i * 3 : i * 4;
        if (wO !== rO) px[q + wO] = w;
        px[q + rO] = r; px[q + gO] = g; px[q + bO] = b;
      };
      o.setPixelColor = function* (i, r, g, b, w) {
        if (g === undefined) { const c = r >>> 0; set(i, (c >> 16) & 255, (c >> 8) & 255, c & 255, (c >>> 24) & 255); }
        else set(i, r & 255, g & 255, (b || 0) & 255, (w || 0) & 255);
      };
      o.fill = function* (c, first, count) {
        c = c === undefined ? 0 : c >>> 0; first = first === undefined ? 0 : first & 0xffff; count = count === undefined ? 0 : count & 0xffff;
        if (first >= n) return;
        const end = count === 0 ? n : Math.min(n, first + count);
        for (let i = first; i < end; i++) set(i, (c >> 16) & 255, (c >> 8) & 255, c & 255, (c >>> 24) & 255);
      };
      o.clear = function* () { px.fill(0); };
      o.setBrightness = function* (b) {
        const nb = ((b & 255) + 1) & 255;
        if (nb === bright) return;
        const old = (bright - 1) & 255, scale = old === 0 ? 0 : (b & 255) === 255 ? Math.floor(65535 / old) : Math.floor((((nb << 8) - 1) & 0xffff) / old);
        for (let i = 0; i < px.length; i++) px[i] = ((px[i] * scale) >> 8) & 255;
        bright = nb;
      };
      o.getBrightness = function* () { return (bright - 1) & 255; };
      o.getPixelColor = function* (i) {
        if (i < 0 || i >= n) return 0;
        const q = wO === rO ? i * 3 : i * 4, un = v => (bright ? Math.floor((v << 8) / bright) & 255 : v);
        const c = (un(px[q + rO]) << 16) | (un(px[q + gO]) << 8) | un(px[q + bO]);
        return (wO === rO ? c : c | (un(px[q + wO]) << 24)) >>> 0;
      };
      o.Color = function* (r, g, b, w) { return (((w || 0) & 255) << 24 | (r & 255) << 16 | (g & 255) << 8 | (b & 255)) >>> 0; };
      o.ColorHSV = function* (hue, sat, val) {
        hue = hue === undefined ? 0 : hue & 0xffff; sat = sat === undefined ? 255 : sat & 255; val = val === undefined ? 255 : val & 255;
        let r, g, b; const h = Math.floor((hue * 1530 + 32768) / 65536);
        if (h < 510) { b = 0; if (h < 255) { r = 255; g = h; } else { r = 510 - h; g = 255; } }
        else if (h < 1020) { r = 0; if (h < 765) { g = 255; b = h - 510; } else { g = 1020 - h; b = 255; } }
        else if (h < 1530) { g = 0; if (h < 1275) { r = h - 1020; b = 255; } else { r = 255; b = 1530 - h; } }
        else { r = 255; g = b = 0; }
        const v1 = 1 + val, s1 = 1 + sat, s2 = 255 - sat;
        return ((((((r * s1) >> 8) + s2) * v1) & 0xff00) << 8 | ((((g * s1) >> 8) + s2) * v1) & 0xff00 | (((((b * s1) >> 8) + s2) * v1) >> 8)) >>> 0;
      };
      o.gamma8 = function* (x) { return NEO_GAMMA[x & 255]; };
      o.gamma32 = function* (c) { c >>>= 0; return ((NEO_GAMMA[(c >>> 24) & 255] << 24) | (NEO_GAMMA[(c >> 16) & 255] << 16) | (NEO_GAMMA[(c >> 8) & 255] << 8) | NEO_GAMMA[c & 255]) >>> 0; };
      return o;
    }

    // ---- TM1637Display (1.2.1): CLK and DIO as open-drain lines by pinMode (OUTPUT with the latch low pulls, INPUT lets
    // go to the module's pull-ups; here as INPUT_PULLUP, so that a transfer's levels are known between the circuit's steps), each bit three steps of bitDelay µs, the ACK read at the 9th clock ----
    const TM_DIGITS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71];
    function TM1637Display(a) {
      if (a.length < 2 || a.length > 3) throw ctx.err(`TM1637Display(pinClk, pinDIO, bitDelay) takes 2 or 3 values, not ${a.length}`);
      const clk = ctx.pin(a[0]), dio = ctx.pin(a[1]), bd = (a.length > 2 ? a[2] : 100) * 1e-6, o = {};
      // m_brightness is not set by the constructor: 0 (the display off) until setBrightness()
      let bright = 0, ready = false, said = false;
      const init = function* () { if (ready) return; ready = true; wait(K.pinMode * 2); yield* od(clk, false); yield* od(dio, false); };
      const delay = () => wait(bd + K.pinMode);
      const start = function* () { yield* od(dio, true); delay(); };
      const stop = function* () { yield* od(dio, true); delay(); yield* od(clk, false); delay(); yield* od(dio, false); delay(); };
      const writeByte = function* (b) {
        for (let i = 0; i < 8; i++) { yield* od(clk, true); delay(); yield* od(dio, !((b >> i) & 1)); delay(); yield* od(clk, false); delay(); }
        yield* od(clk, true); yield* od(dio, false); delay();
        yield* od(clk, false); delay();
        const ack = yield* inp(dio);
        if (ack === 0) yield* od(dio, true);
        delay();
        yield* od(clk, true); delay();
        if (ack && !said) { said = true; warn(`no TM1637 acknowledged on CLK ${a[0]}, DIO ${a[1]}: check its wiring and supply`); }
        return ack;
      };
      o.setBrightness = function* (b, on) { bright = (b & 7) | (on === undefined || on ? 0x08 : 0); };
      o.setSegments = function* (segs, length, pos) {
        yield* init();
        const n = length === undefined ? 4 : length & 255, p = pos === undefined ? 0 : pos & 3;
        yield* X((function* () {
          yield* start(); yield* writeByte(0x40); yield* stop();
          yield* start(); yield* writeByte(0xc0 + p);
          for (let k = 0; k < n; k++) yield* writeByte(segs && k < segs.length ? segs[k] & 255 : 0);
          yield* stop();
          yield* start(); yield* writeByte(0x80 + (bright & 0x0f)); yield* stop();
        })());
      };
      o.clear = function* () { yield* o.setSegments([0, 0, 0, 0]); };
      o.encodeDigit = function* (d) { return TM_DIGITS[d & 15]; };
      // showNumberBaseEx: the digits right to left, blank leading zeros, a minus in the first blank place
      const base = function* (b, num, dots, lz, length, pos) {
        let neg = false; if (b < 0) { b = -b; neg = true; }
        dots = dots === undefined ? 0 : dots & 255; lz = !!lz; length = length === undefined ? 4 : length & 255; pos = pos === undefined ? 0 : pos & 255;
        num &= 0xffff;
        const dg = [0, 0, 0, 0];
        if (num === 0 && !lz) { for (let i = 0; i < length - 1; i++) dg[i] = 0; dg[length - 1] = TM_DIGITS[0]; }
        else for (let i = length - 1; i >= 0; --i) {
          const d = num % b;
          dg[i] = d === 0 && num === 0 && !lz ? 0 : TM_DIGITS[d];
          if (d === 0 && num === 0 && neg) { dg[i] = 0x40; neg = false; }
          num = Math.floor(num / b);
        }
        if (dots) for (let i = 0; i < 4; i++) { dg[i] |= dots & 0x80; dots = (dots << 1) & 255; }
        yield* o.setSegments(dg.slice(0, Math.max(0, Math.min(4, length))), length, pos);
      };
      o.showNumberDec = function* (num, lz, length, pos) { yield* o.showNumberDecEx(num, 0, lz, length, pos); };
      o.showNumberDecEx = function* (num, dots, lz, length, pos) { num |= 0; yield* base(num < 0 ? -10 : 10, num < 0 ? -num : num, dots, lz, length, pos); };
      o.showNumberHexEx = function* (num, dots, lz, length, pos) { yield* base(16, num, dots, lz, length, pos); };
      return o;
    }

    // ---- Adafruit LED Backpack (1.5): the HT16K33 over Wire through Adafruit_I2CDevice ----
    // its 7-segment font, characters 32–127 (a = bit 0 … g = bit 6, the point bit 7)
    const SEVSEG = [0x00, 0x86, 0x22, 0x7e, 0x6d, 0xd2, 0x46, 0x20, 0x29, 0x0b, 0x21, 0x70, 0x10, 0x40, 0x80, 0x52, 0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f, 0x09, 0x0d, 0x61, 0x48, 0x43, 0xd3,
      0x5f, 0x77, 0x7c, 0x39, 0x5e, 0x79, 0x71, 0x3d, 0x76, 0x30, 0x1e, 0x75, 0x38, 0x15, 0x37, 0x3f, 0x73, 0x6b, 0x33, 0x6d, 0x78, 0x3e, 0x3e, 0x2a, 0x76, 0x6e, 0x5b, 0x39, 0x64, 0x0f, 0x23, 0x08,
      0x02, 0x5f, 0x7c, 0x58, 0x5e, 0x7b, 0x71, 0x6f, 0x74, 0x10, 0x0c, 0x75, 0x30, 0x14, 0x54, 0x5c, 0x73, 0x67, 0x50, 0x6d, 0x78, 0x1c, 0x1c, 0x14, 0x76, 0x6e, 0x5b, 0x46, 0x30, 0x70, 0x01, 0x00];
    function backpack(o, name, sync) {
      let addr = 0x70, W = wire0, warned = false;
      o.buf = new Uint16Array(8);
      const tx = function* (bytes) { yield* W.beginTransmission(addr); for (const b of bytes) yield* W.write(b); const r = yield* W.endTransmission(); if (r && !warned) { warned = true; warn(`${name}: nothing answers at 0x${addr.toString(16).toUpperCase()} (check the address jumpers and the SDA/SCL wires)`); } return r; };
      o.begin = function* (ad, wire) {
        addr = ad === undefined ? 0x70 : ad & 127; if (wire && wire.beginTransmission) W = wire;
        if (!W.began) yield* W.begin();
        // Adafruit_I2CDevice::begin() looks for it first (the address alone); none there: false, and nothing more is sent
        if (yield* tx([])) return 0;
        yield* tx([0x21]); yield* o.clear(); yield* o.writeDisplay(); yield* o.blinkRate(0); yield* o.setBrightness(15);
        return 1;
      };
      o.setDisplayState = function* (st) { yield* tx([st ? 0x81 : 0x80]); };
      o.setBrightness = function* (b) { b &= 255; yield* tx([0xe0 | Math.min(b, 15)]); };
      o.blinkRate = function* (b) { b &= 255; if (b > 3) b = 0; yield* tx([0x81 | (b << 1)]); };
      o.writeDisplay = function* () { if (sync) sync(); const b = [0]; for (let i = 0; i < 8; i++) b.push(o.buf[i] & 255, o.buf[i] >> 8); yield* tx(b); };
      o.clearBuf = () => o.buf.fill(0);
      o.clear = function* () { o.clearBuf(); };
      o.tx = tx;
    }
    // Adafruit_8x8matrix: GFX on 8×8; the column x on bit (x + 7) mod 8 of row y's word
    function Adafruit_8x8matrix() {
      const o = {}, cv = Canvas(8, 8, (b, i, m, c) => { if (c) b[i] |= m; else b[i] &= ~m; });
      gfx(o, cv);
      backpack(o, "Adafruit_8x8matrix", () => { o.buf.fill(0); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (cv.get(x, y)) o.buf[y] |= 1 << ((x + 7) % 8); });
      o.clear = function* () { cv.clear(); o.clearBuf(); };
      return o;
    }
    // Adafruit_7segment: digits at 0, 1, 3, 4 of its buffer, the colon at 2
    function Adafruit_7segment() {
      const o = {};
      backpack(o, "Adafruit_7segment");
      let pos = 0;
      const raw = (d, m) => { if (d <= 4) o.buf[d] = m & 255; };
      const ascii = (d, c, dot) => { if (d > 4) return; const i = (c & 255) - 32; raw(d, (i >= 0 && i < 96 ? SEVSEG[i] : 0) | (dot ? 0x80 : 0)); };
      const num = (d, v, dot) => { if (d > 4 || v > 15 || v < 0) return; ascii(d, v >= 10 ? "aBCdEF".charCodeAt(v - 10) : v + 48, dot); };
      const put = c => { c &= 255; let r = 0; if (c === 10 || c === 13) pos = 0; if (c >= 32 && c <= 127) { ascii(pos, c); r = 1; } pos++; if (pos === 2) pos++; return r; };
      const printFloat = (n, frac, base) => {
        let digits = 4, neg = false;
        if (n < 0) { neg = true; digits--; n = -n; }
        let f = 1; for (let i = 0; i < frac; i++) f *= base;
        let v = Math.trunc(n * f + 0.5) >>> 0, big = 1;
        for (let i = 0; i < digits; i++) big *= base;
        while (v >= big) { frac = (frac - 1) & 255; f /= base; v = Math.trunc(n * f + 0.5) >>> 0; }
        if (f < 1) { for (let i = 0; i < 5; i++) raw(i, i === 2 ? 0 : 0x40); return; }
        let p = 4;
        for (let i = 0; v || i <= frac; i++) { num(p--, v % base, frac !== 0 && i === frac); if (p === 2) raw(p--, 0); v = Math.trunc(v / base); }
        if (neg) raw(p--, 0x40);
        while (p >= 0) raw(p--, 0);
      };
      const text = s => { let n = 0; for (let i = 0; i < s.length; i++) { put(s.charCodeAt(i)); n++; } for (let i = pos; i < 5; i++) raw(i, 0); return n; };
      // print(value, kind, base or digits): kind "s" text, "c" a char, "u8" an unsigned char (raw bits by default), "f" a float, "i" a whole number
      o.print = function* (v, kind, arg) {
        if (kind === "c") { put(v); return; }
        if (kind === "f") { printFloat(v, arg === undefined ? 2 : arg & 255, 10); return; }
        if (kind === "i" || kind === "u8") { const base = arg === undefined ? (kind === "u8" ? 0 : 10) : arg; if (base === 0) put(v); else printFloat(v, 0, base & 255); return; }
        text(String(v === undefined ? "" : v));
      };
      o.println = function* (v, kind, arg) { if (v !== undefined) yield* o.print(v, kind, arg); pos = 0; };
      o.write = function* (c, size) { if (typeof c === "string") { const s = size === undefined ? c : c.slice(0, size); return text(s); } return put(c); };
      o.writeDigitRaw = function* (d, m) { raw(d, m); };
      o.writeDigitNum = function* (d, v, dot) { num(d, v, dot); };
      o.writeDigitAscii = function* (d, c, dot) { ascii(d, c, dot); };
      o.drawColon = function* (st) { o.buf[2] = st ? 2 : 0; };
      o.writeColon = function* () { yield* o.tx([0x04, o.buf[2] & 255, o.buf[2] >> 8]); };
      o.printNumber = function* (n, base) { printFloat(n, 0, base === undefined ? 2 : base & 255); };
      o.printFloat = function* (n, frac, base) { printFloat(n, frac === undefined ? 2 : frac & 255, base === undefined ? 10 : base & 255); };
      o.printError = function* () { for (let i = 0; i < 5; i++) raw(i, i === 2 ? 0 : 0x40); };
      return o;
    }

    // ---- U8g2 (2.35): one full-frame buffer whatever the constructor's F / 1 / 2 ----
    function U8g2(info, a) {
      const { ctl, w, h, bus } = info, o = {}, cv = Canvas(w, h, oledSet);
      cv.rot = (a[0] | 0) & 3;
      let color = 1, font = fontOf("u8g2_font_6x10_tf"), fontPos = "baseline", addr = ctl === "SSD1306" || ctl === "SH1106" ? 0x3c : 0;
      o.cx = 0; o.cy = 0;
      const pins = a.slice(1);
      // the bus the constructor names, as a "send" of commands and data
      let busOut;
      if (bus === "HW_I2C" || bus === "SW_I2C") {
        // SW_I2C(rotation, clock, data, reset): its own pins, bit-banged, as slow as U8g2's own (about 100 kHz)
        let W = wire0;
        if (bus === "SW_I2C") { W = TwoWire(0); W.swPins = [pins[1], pins[0]]; }
        const begin = function* () { if (bus === "SW_I2C") { if (!W.began) { W.sda = ctx.pin(W.swPins[0]); W.scl = ctx.pin(W.swPins[1]); W.began = true; yield* od(W.sda, false); yield* od(W.scl, false); } } else if (!W.began) yield* W.begin(); };
        const max = avr ? 32 : 128;
        busOut = {
          begin, clock: bus === "HW_I2C" ? 400000 : 100000,
          cmds: function* (list) { yield* W.setClock(busOut.clock); yield* W.beginTransmission(addr); yield* W.write(0x00); for (const c of list) yield* W.write(c); const r = yield* W.endTransmission(); if (r && !o.nackWarned) { o.nackWarned = true; warn(`U8g2: nothing answers at 0x${addr.toString(16).toUpperCase()} (check the address and the SDA/SCL wires)`); } },
          data: function* (bytes) { let i = 0; while (i < bytes.length) { yield* W.beginTransmission(addr); yield* W.write(0x40); for (let n = 1; n < max && i < bytes.length; n++, i++) yield* W.write(bytes[i]); yield* W.endTransmission(); } }
        };
      } else if (bus === "4W_SW_SPI" || bus === "4W_HW_SPI") {
        const P = bus === "4W_SW_SPI" ? { sclk: ctx.pin(pins[0]), din: ctx.pin(pins[1]), cs: pinOrNone(pins[2]), dc: ctx.pin(pins[3]), rst: pinOrNone(pins[4]) }
          : { sclk: ctx.pin(board.consts.SCK), din: ctx.pin(board.consts.MOSI), cs: pinOrNone(pins[0]), dc: ctx.pin(pins[1]), rst: pinOrNone(pins[2]) };
        const half = bus === "4W_HW_SPI" ? 0.125e-6 : avr ? 2e-6 : 0.5e-6;
        const spi = function* (b) { for (let i = 7; i >= 0; i--) { yield* out(P.din, (b >> i) & 1); wait(half); yield* out(P.sclk, 1); wait(half); yield* out(P.sclk, 0); } };
        const tx = function* (dcv, bytes) { yield* out(P.dc, dcv); if (P.cs !== null) yield* out(P.cs, 0); for (const b of bytes) yield* spi(b); if (P.cs !== null) yield* out(P.cs, 1); };
        busOut = {
          begin: function* () { yield* out(P.sclk, 0); if (P.cs !== null) yield* out(P.cs, 1); if (P.rst !== null) { yield* out(P.rst, 1); wait(1e-3); yield* out(P.rst, 0); wait(1e-3); yield* out(P.rst, 1); wait(1e-3); } },
          cmds: function* (list) { yield* tx(0, list); }, data: function* (bytes) { yield* tx(1, bytes); }
        };
      } else if (ctl === "ST7920" && (bus === "SW_SPI" || bus === "HW_SPI")) {
        // ST7920 serial: CS high while sending; each byte as sync (F8 | RS << 1), high nibble, low nibble
        const P = bus === "SW_SPI" ? { sclk: ctx.pin(pins[0]), sid: ctx.pin(pins[1]), cs: ctx.pin(pins[2]), rst: pinOrNone(pins[3]) }
          : { sclk: ctx.pin(board.consts.SCK), sid: ctx.pin(board.consts.MOSI), cs: ctx.pin(pins[0]), rst: pinOrNone(pins[1]) };
        const half = bus === "HW_SPI" ? 0.5e-6 : avr ? 2e-6 : 0.5e-6;
        const spi = function* (b) { for (let i = 7; i >= 0; i--) { yield* out(P.sid, (b >> i) & 1); wait(half); yield* out(P.sclk, 1); wait(half); yield* out(P.sclk, 0); } };
        const one = function* (rs, b) { yield* spi(0xf8 | (rs << 1)); yield* spi(b & 0xf0); yield* spi((b << 4) & 0xf0); wait(80e-6); };
        busOut = {
          begin: function* () { yield* out(P.sclk, 0); yield* out(P.cs, 0); if (P.rst !== null) { yield* out(P.rst, 1); wait(1e-3); yield* out(P.rst, 0); wait(1e-3); yield* out(P.rst, 1); wait(50e-3); } },
          cmds: function* (list) { yield* out(P.cs, 1); for (const c of list) { yield* one(0, c); if (c === 0x01) wait(1.7e-3); } yield* out(P.cs, 0); },
          data: function* (bytes) { yield* out(P.cs, 1); for (const b of bytes) yield* one(1, b); yield* out(P.cs, 0); }
        };
      } else {
        // the parallel buses: ST7920 8080 (rotation, d0…d7, enable, cs, dc, reset); KS0108 (rotation, d0…d7, enable, dc, cs0, cs1, cs2, reset)
        const ks = ctl === "KS0108";
        const P = { d: pins.slice(0, 8).map(p => ctx.pin(p)), en: ctx.pin(pins[8]), dc: ctx.pin(ks ? pins[9] : pins[10]), cs: ks ? [pinOrNone(pins[10]), pinOrNone(pins[11]), pinOrNone(pins[12])] : [pinOrNone(pins[9])], rst: pinOrNone(ks ? pins[13] : pins[11]) };
        const wr = function* (k, v) { wait(dw); yield* out(k, v); };
        const byte = function* (dcv, b) {
          yield* wr(P.dc, dcv);
          for (let i = 0; i < 8; i++) yield* wr(P.d[i], (b >> i) & 1);
          yield* wr(P.en, 1); wait(1e-6); yield* wr(P.en, 0); wait(ks ? 1e-6 : 80e-6);
        };
        o.chip = 0;
        const sel = function* (chip) { if (!ks) { if (P.cs[0] !== null) yield* wr(P.cs[0], 1); return; } for (let i = 0; i < 3; i++) if (P.cs[i] !== null) yield* wr(P.cs[i], chip === i ? 1 : 0); };
        busOut = {
          begin: function* () { yield* wr(P.en, 0); if (P.rst !== null) { yield* wr(P.rst, 1); wait(1e-3); yield* wr(P.rst, 0); wait(1e-3); yield* wr(P.rst, 1); wait(50e-3); } },
          cmds: function* (list) { yield* sel(o.chip); for (const c of list) { yield* byte(0, c); if (!ks && c === 0x01) wait(1.7e-3); } },
          data: function* (bytes) { yield* sel(o.chip); for (const b of bytes) yield* byte(1, b); },
          sel
        };
      }
      const cmds0 = busOut.cmds, data0 = busOut.data;
      busOut.cmds = function* (list) { yield* X(cmds0(list)); };
      busOut.data = function* (bytes) { yield* X(data0(bytes)); };
      // the controller's start-up and how a frame goes out
      const ctlOps = {
        SSD1306: {
          init: [0xae, 0xd5, 0x80, 0xa8, h - 1, 0xd3, 0x00, 0x40, 0x8d, 0x14, 0x20, 0x00, 0xa1, 0xc8, 0xda, h === 32 ? 0x02 : 0x12, 0x81, 0xcf, 0xd9, 0xf1, 0xdb, 0x40, 0x2e, 0xa4, 0xa6],
          frame: function* () { for (let p = 0; p < h / 8; p++) { yield* busOut.cmds([0x10, 0x00, 0xb0 | p]); yield* busOut.data(cv.buf.subarray(p * w, p * w + w)); } }
        },
        SH1106: {
          init: [0xae, 0xd5, 0x80, 0xa8, 0x3f, 0xd3, 0x00, 0x40, 0xad, 0x8b, 0xa1, 0xc8, 0xda, 0x12, 0x81, 0xcf, 0xd9, 0x22, 0xdb, 0x40, 0xa4, 0xa6],
          frame: function* () { for (let p = 0; p < 8; p++) { yield* busOut.cmds([0x10, 0x02, 0xb0 | p]); yield* busOut.data(cv.buf.subarray(p * w, p * w + w)); } }
        },
        PCD8544: {
          init: [0x21, 0x06, 0x13, 0xc0, 0x20, 0x08],
          frame: function* () { for (let p = 0; p < 6; p++) { yield* busOut.cmds([0x20, 0x80, 0x40 | p]); yield* busOut.data(cv.buf.subarray(p * 84, p * 84 + 84)); } }
        },
        ST7920: {
          init: [bus === "8080" ? 0x38 : 0x30, 0x08, 0x06, 0x02, 0x01, 0x0c, 0x34, 0x36],
          frame: function* () {
            for (let y = 0; y < 64; y++) {
              yield* busOut.cmds([0x80 | (y & 31), 0x80 | (y < 32 ? 0 : 8)]);
              const row = new Uint8Array(16);
              for (let x = 0; x < 128; x++) if (cv.get(x, y)) row[x >> 3] |= 0x80 >> (x & 7);
              yield* busOut.data(row);
            }
          }
        },
        KS0108: {
          init: [0xc0, 0x3f],
          frame: function* () {
            for (let p = 0; p < 8; p++) for (let chip = 0; chip < 2; chip++) { o.chip = chip; yield* busOut.cmds([0xb8 | p, 0x40]); yield* busOut.data(cv.buf.subarray(p * 128 + chip * 64, p * 128 + chip * 64 + 64)); }
          }
        }
      }[ctl];
      o.begin = function* () {
        yield* busOut.begin();
        if (ctl === "KS0108") { for (let chip = 0; chip < 2; chip++) { o.chip = chip; yield* busOut.cmds(ctlOps.init); } }
        else yield* busOut.cmds(ctlOps.init);
        cv.clear(); yield* ctlOps.frame();
        yield* o.setPowerSave(0);
        return 1;
      };
      o.initDisplay = function* () { yield* busOut.begin(); yield* busOut.cmds(ctlOps.init); };
      o.setPowerSave = function* (v) {
        const c = { SSD1306: v ? 0xae : 0xaf, SH1106: v ? 0xae : 0xaf, PCD8544: null, ST7920: null, KS0108: v ? 0x3e : 0x3f }[ctl];
        if (ctl === "PCD8544") yield* busOut.cmds(v ? [0x24] : [0x20, 0x0c]);
        else if (ctl === "ST7920") yield* busOut.cmds([0x30, v ? 0x08 : 0x0c, 0x34, 0x36]);
        else if (ctl === "KS0108") { for (let chip = 0; chip < 2; chip++) { o.chip = chip; yield* busOut.cmds([c]); } }
        else yield* busOut.cmds([c]);
      };
      o.setContrast = function* (v) {
        if (ctl === "SSD1306" || ctl === "SH1106") yield* busOut.cmds([0x81, v & 255]);
        else if (ctl === "PCD8544") yield* busOut.cmds([0x21, 0x80 | (v >> 1), 0x20]);
      };
      o.setFlipMode = function* (v) { cv.rot = v ? 2 : 0; };
      o.clearBuffer = function* () { cv.clear(); };
      o.sendBuffer = function* () { yield* ctlOps.frame(); };
      o.updateDisplay = o.sendBuffer;
      o.clearDisplay = o.clear = function* () { cv.clear(); yield* ctlOps.frame(); o.cx = 0; o.cy = 0; };
      o.home = function* () { o.cx = 0; o.cy = 0; };
      // the picture loop: the whole frame in one pass (the real one draws it a page at a time; the picture is the same)
      o.firstPage = function* () { cv.clear(); };
      o.nextPage = function* () { yield* ctlOps.frame(); return 0; };
      o.setFont = function* (f) { font = typeof f === "string" ? fontOf(f) : fontOf(""); };
      o.setFontMode = function* () {};
      o.setBitmapMode = function* () {};
      o.setDrawColor = function* (c) { color = c & 3; };
      o.setFontPosBaseline = function* () { fontPos = "baseline"; };
      o.setFontPosTop = function* () { fontPos = "top"; };
      o.setFontPosCenter = function* () { fontPos = "center"; };
      o.setFontPosBottom = function* () { fontPos = "bottom"; };
      o.setFontDirection = function* () {};
      o.enableUTF8Print = o.setBusClock = function* () {};
      o.setI2CAddress = function* (a8) { addr = (a8 >> 1) & 127; };
      const top = y => (fontPos === "top" ? y : fontPos === "center" ? y - Math.round(font.ascent / 2) : fontPos === "bottom" ? y - font.ascent - 1 : y - font.ascent + 1);
      const str = (x, y, s) => {
        const y0 = top(y);
        for (let i = 0; i < s.length; i++) glyph(cv, x + i * font.w, y0, s.charCodeAt(i) & 255, color, undefined, font.sx, font.sy);
        return s.length * font.w;
      };
      o.drawStr = o.drawUTF8 = function* (x, y, s) { return str(x, y, $.cs(s)); };
      o.drawGlyph = function* (x, y, c) { return str(x, y, String.fromCharCode(c & 255)); };
      o.getStrWidth = o.getUTF8Width = function* (s) { return $.cs(s).length * font.w; };
      o.getAscent = function* () { return font.ascent; };
      o.getDescent = function* () { return font.descent; };
      o.getMaxCharHeight = function* () { return font.h; };
      o.getMaxCharWidth = function* () { return font.w; };
      o.setCursor = function* (x, y) { o.cx = x; o.cy = y; };
      o.getCursorX = function* () { return o.cx; };
      o.getCursorY = function* () { return o.cy; };
      o.write = function* (ch) { if (ch === 10 || ch === 13) return 1; o.cx += str(o.cx, o.cy, String.fromCharCode(ch & 255)); return 1; };
      printer(o);
      o.drawPixel = function* (x, y) { cv.px(x, y, color); };
      o.drawLine = function* (x0, y0, x1, y1) { cv.line(x0, y0, x1, y1, color); };
      o.drawHLine = function* (x, y, n) { cv.hline(x, y, n, color); };
      o.drawVLine = function* (x, y, n) { cv.vline(x, y, n, color); };
      o.drawFrame = function* (x, y, fw, fh) { cv.rect(x, y, fw, fh, color); };
      o.drawBox = function* (x, y, fw, fh) { cv.fill(x, y, fw, fh, color); };
      o.drawRFrame = function* (x, y, fw, fh, r) { cv.rrect(x, y, fw, fh, r, color); };
      o.drawRBox = function* (x, y, fw, fh, r) { cv.rfill(x, y, fw, fh, r, color); };
      o.drawCircle = function* (x, y, r, opt) { cv.circle(x, y, r, color, opt === undefined || opt === 15 ? undefined : (opt & 1 ? 2 : 0) | (opt & 2 ? 1 : 0) | (opt & 4 ? 8 : 0) | (opt & 8 ? 4 : 0)); };
      o.drawDisc = function* (x, y, r) { cv.disc(x, y, r, color); };
      o.drawTriangle = function* (x0, y0, x1, y1, x2, y2) { cv.ftri(x0, y0, x1, y1, x2, y2, color); };
      o.drawXBM = o.drawXBMP = function* (x, y, bw, bh, bm) { cv.bitmap(x, y, bm, bw, bh, color, undefined, true); };
      o.drawBitmap = function* (x, y, cnt, bh, bm) { cv.bitmap(x, y, bm, cnt * 8, bh, color, undefined, false); };
      o.getDisplayWidth = o.getWidth = function* () { return cv.width(); };
      o.getDisplayHeight = o.getHeight = function* () { return cv.height(); };
      o.getBufferTileHeight = function* () { return h / 8; };
      o.getBufferTileWidth = function* () { return w / 8; };
      return o;
    }

    // ---- SPI: the board's own, mode 0 at the speed asked for (4 MHz unless set) ----
    const SPI = (() => {
      const o = { hz: 4e6, lsb: false, began: false };
      const P = () => ({ sck: ctx.pin(o.pins ? o.pins[0] : board.consts.SCK), miso: ctx.pin(o.pins ? o.pins[1] : board.consts.MISO), mosi: ctx.pin(o.pins ? o.pins[2] : board.consts.MOSI) });
      o.begin = function* (sck, miso, mosi) { if (sck !== undefined && mosi !== undefined && !avr) o.pins = [sck, miso, mosi]; const p = P(); o.began = true; if (host.use) ["sck", "miso", "mosi"].forEach(q => host.use(p[q], q, $.l)); wait(K.pinMode * 3); yield* out(p.sck, 0); yield* out(p.mosi, 0); host.mode(p.miso, 0); };
      o.end = function* () { o.began = false; };
      o.beginTransaction = function* (st) { if (st && st.hz) { o.hz = st.hz; o.lsb = !!st.lsb; if (st.mode === 1 || st.mode === 2) warn(`SPI mode ${st.mode}: the chips here read the data as the clock rises (mode 0 or 3)`); } };
      o.endTransaction = function* () {};
      o.setBitOrder = function* (b) { o.lsb = b === 0; };
      o.setDataMode = function* (md) { if (md === 1 || md === 2) warn(`SPI mode ${md}: the chips here read the data as the clock rises (mode 0 or 3)`); };
      o.setClockDivider = function* (dv) { if (dv > 0) o.hz = (board.consts.F_CPU || 16e6) / dv; };
      o.setFrequency = function* (hz) { if (hz > 0) o.hz = hz; };
      function* bits(v, n) {
        const p = P(), half = 0.5 / Math.min(o.hz, avr ? 8e6 : 40e6); let r = 0;
        for (let i = 0; i < n; i++) {
          const k = o.lsb ? i : n - 1 - i;
          yield* out(p.mosi, (v >> k) & 1); wait(half); yield* out(p.sck, 1);
          if (host.read(p.miso, true)) r |= 1 << k;
          wait(half); yield* out(p.sck, 0);
        }
        return r >>> 0;
      }
      const need = () => { if (!o.began) { warn("SPI.transfer() before SPI.begin(): the clock and data pins are not outputs yet, nothing is sent"); return false; } return true; };
      o.transfer = function* (x, n) {
        if (!need()) return 0;
        if (x && typeof x === "object" && x.length !== undefined) { yield* X((function* () { for (let i = 0; i < Math.min(x.length, n === undefined ? x.length : n); i++) x[i] = yield* bits(x[i] & 255, 8); })()); return 0; }
        const r = yield* X(bits((+x || 0) & 255, 8)); wait(K.call); return r;
      };
      o.transfer16 = function* (x) { if (!need()) return 0; const r = yield* X(bits((+x || 0) & 65535, 16)); wait(K.call); return r; };
      return o;
    })();
    const SPISettings = a => ({ hz: a[0] > 0 ? a[0] : 4e6, lsb: a[1] === 0, mode: a[2] | 0 });

    // ---- OneWire (2.3): the bus bit by bit, at the library's own slot times ----
    function* owLow(k) { yield* sync(); lv.set(k, 0); host.write(k, 0); $.act = true; }
    function* owFree(k) { yield* sync(); lv.set(k, 3); host.mode(k, 0); $.act = true; }
    function OneWire(a) {
      if (a.length !== 1) throw ctx.err("OneWire(pin) takes the pin of the bus");
      const k = ctx.pin(a[0]), o = { k };
      if (host.role) host.role(k, "onewire");
      let last = 0, lastDev = false; const rom = new Uint8Array(8);
      const rst = function* () {
        yield* owFree(k); wait(5e-6);
        // the line has to be high first: a bus with no pull-up never is
        if (!(yield* inp(k))) { wait(250e-6); if (!(yield* inp(k))) { o.stuck = true; return 0; } }
        o.stuck = false;
        yield* owLow(k); wait(480e-6); yield* owFree(k); wait(70e-6);
        const r = (yield* inp(k)) ? 0 : 1; wait(410e-6); return r;
      };
      const wbit = function* (b) { yield* owLow(k); wait(b ? 10e-6 : 65e-6); yield* owFree(k); wait(b ? 55e-6 : 5e-6); };
      const rbit = function* () { yield* owLow(k); wait(3e-6); yield* owFree(k); wait(10e-6); const r = yield* inp(k); wait(53e-6); return r ? 1 : 0; };
      const wbyte = function* (b) { for (let i = 0; i < 8; i++) yield* wbit((b >> i) & 1); };
      const rbyte = function* () { let b = 0; for (let i = 0; i < 8; i++) b |= (yield* rbit()) << i; return b; };
      o.reset = function* () { return yield* X(rst()); };
      o.write_bit = function* (b) { yield* X(wbit(b & 1)); };
      o.read_bit = function* () { return yield* X(rbit()); };
      o.write = function* (b) { yield* X(wbyte(b & 255)); };
      o.read = function* () { return yield* X(rbyte()); };
      o.write_bytes = function* (buf, n) { yield* X((function* () { for (let i = 0; i < n; i++) yield* wbyte(buf[i] & 255); })()); };
      o.read_bytes = function* (buf, n) { yield* X((function* () { for (let i = 0; i < n; i++) buf[i] = yield* rbyte(); })()); };
      o.skip = function* () { yield* X(wbyte(0xcc)); };
      o.select = function* (ad) { yield* X((function* () { yield* wbyte(0x55); for (let i = 0; i < 8; i++) yield* wbyte(ad[i] & 255); })()); };
      o.depower = function* () {};
      o.reset_search = function* () { last = 0; lastDev = false; rom.fill(0); };
      // the search of the 1-Wire application note: one more ROM code each call, false when there are no more
      o.search = function* (ad) {
        return yield* X((function* () {
          if (lastDev || !(yield* rst())) { last = 0; lastDev = false; return 0; }
          yield* wbyte(0xf0);
          let zero = 0;
          for (let n = 1; n <= 64; n++) {
            const a1 = yield* rbit(), a2 = yield* rbit(), by = (n - 1) >> 3, mask = 1 << ((n - 1) & 7);
            if (a1 && a2) { last = 0; lastDev = false; return 0; }
            let dir;
            if (a1 !== a2) dir = a1;
            else { dir = n < last ? (rom[by] & mask ? 1 : 0) : n === last ? 1 : 0; if (!dir) zero = n; }
            if (dir) rom[by] |= mask; else rom[by] &= ~mask;
            yield* wbit(dir);
          }
          last = zero; if (!last) lastDev = true;
          for (let i = 0; i < 8; i++) ad[i] = rom[i];
          return 1;
        })());
      };
      // (for the libraries above it)
      o._ = { rst, wbyte, rbyte, rbit };
      return o;
    }
    // ---- DallasTemperature (3.9): DS18B20s on a OneWire bus ----
    function DallasTemperature(a) {
      const ow = a[0];
      if (!ow || !ow._) throw ctx.err("DallasTemperature(&oneWire) takes the OneWire bus it is on");
      const o = {}, crc = root.TubeChips ? root.TubeChips.crc8 : () => 0;
      let devs = null, wait4 = true, bits = 12, warned = false;
      const scan = function* () {
        devs = []; yield* ow.reset_search();
        const ad = new Uint8Array(8);
        for (let n = 0; n < 16 && (yield* ow.search(ad)); n++) if (crc(ad.subarray(0, 7)) === ad[7]) devs.push(Uint8Array.from(ad));
        if (!devs.length && !warned) { warned = true; warn(ow.stuck ? "the 1-Wire bus stays low: it needs a pull-up of 4.7 kΩ from the data line to the supply" : "no DS18B20 answers on the 1-Wire bus: check the data pin, the 4.7 kΩ pull-up and the sensor's supply"); }
      };
      const pad = function* (ad) {
        return yield* X((function* () {
          if (!(yield* ow._.rst())) return null;
          yield* ow._.wbyte(0x55); for (let i = 0; i < 8; i++) yield* ow._.wbyte(ad[i] & 255);
          yield* ow._.wbyte(0xbe);
          const p = []; for (let i = 0; i < 9; i++) p.push(yield* ow._.rbyte());
          return crc(p.slice(0, 8)) === p[8] && p.some(b => b !== 0) ? p : null;
        })());
      };
      const tC = function* (ad) { const p = yield* pad(ad); if (!p) return -127; return Math.fround((((p[1] << 8) | p[0]) << 16 >> 16) / 16); };
      const F = c => Math.fround(c * 1.8 + 32);
      const tconv = () => 0.75 / (1 << (12 - bits));
      o.begin = function* () { yield* scan(); wait(K.call); };
      o.getDeviceCount = o.getDS18Count = function* () { if (!devs) yield* scan(); return devs.length; };
      o.requestTemperatures = function* () {
        yield* X((function* () { if (!(yield* ow._.rst())) return; yield* ow._.wbyte(0xcc); yield* ow._.wbyte(0x44); })());
        if (wait4) { wait(tconv()); yield* sync(); }
      };
      o.requestTemperaturesByIndex = function* () { yield* o.requestTemperatures(); return 1; };
      o.requestTemperaturesByAddress = function* () { yield* o.requestTemperatures(); return 1; };
      const byIndex = function* (i) { if (!devs || !devs.length) yield* scan(); return devs[i] || null; };
      o.getTempCByIndex = function* (i) { const ad = yield* byIndex(i); return ad ? yield* tC(ad) : -127; };
      o.getTempFByIndex = function* (i) { const ad = yield* byIndex(i); return ad ? F(yield* tC(ad)) : Math.fround(-196.6); };
      o.getTempC = function* (ad) { return yield* tC(ad); };
      o.getTempF = function* (ad) { const c = yield* tC(ad); return c === -127 ? Math.fround(-196.6) : F(c); };
      o.getAddress = function* (ad, i) { const d = yield* byIndex(i); if (!d) return 0; for (let k = 0; k < 8; k++) ad[k] = d[k]; return 1; };
      o.validAddress = function* (ad) { return crc(Array.from(ad).slice(0, 7)) === ad[7] ? 1 : 0; };
      o.isConnected = function* (ad) { return (yield* pad(ad)) ? 1 : 0; };
      o.setResolution = function* (x, y) {
        const n = Math.max(9, Math.min(12, y === undefined ? x : y)), only = y === undefined ? null : x;
        if (!devs) yield* scan();
        bits = n;
        for (const ad of only ? [only] : devs) {
          const p = yield* pad(ad); if (!p) continue;
          yield* X((function* () { if (!(yield* ow._.rst())) return; yield* ow._.wbyte(0x55); for (let i = 0; i < 8; i++) yield* ow._.wbyte(ad[i] & 255); yield* ow._.wbyte(0x4e); yield* ow._.wbyte(p[2]); yield* ow._.wbyte(p[3]); yield* ow._.wbyte(((n - 9) << 5) | 0x1f); })());
        }
      };
      o.getResolution = function* () { return bits; };
      o.setWaitForConversion = function* (b) { wait4 = !!b; };
      o.getWaitForConversion = function* () { return wait4 ? 1 : 0; };
      o.isConversionComplete = function* () { return yield* ow.read_bit(); };
      o.millisToWaitForConversion = function* (n) { return Math.round(750 / (1 << (12 - (n === undefined ? bits : n)))); };
      o.toFahrenheit = function* (c) { return F(c); };
      o.toCelsius = function* (f) { return Math.fround((f - 32) / 1.8); };
      o.isParasitePowerMode = function* () { return 0; };
      return o;
    }
    // registers over Wire, for the chips' libraries
    const wireOf = w => (w && w.beginTransmission ? w : wire0);
    function* i2cWrite(W, addr, bytes) { if (!W.began) yield* W.begin(); yield* W.beginTransmission(addr); for (const b of bytes) yield* W.write(b & 255); return yield* W.endTransmission(); }
    function* i2cRead(W, addr, n) { yield* W.requestFrom(addr, n); const o = []; for (let i = 0; i < n; i++) { const b = yield* W.read(); o.push(b < 0 ? 0xff : b); } return o; }
    // ---- Si5351 (Etherkit 2.x, as its source does it, for CLK0–CLK7 of an Si5351A: both PLLs at 800 MHz, each output's
    // multisynth a fraction of PLL A, an R divider below 500 kHz; above 100 MHz the output gets PLL A to itself at an
    // even integer multiple, above 150 MHz divide-by-4) ----
    function Si5351(a) {
      const o = {}; let W = wireOf(a && a[0]), ad = a && a.length > 1 ? a[1] & 127 : 0x60, err = 0;
      const ref = [25e6, 25e6], corr = [0, 0], clkF = new Array(8).fill(0), first = new Array(8).fill(false), pllOf = [0, 0, 0, 0, 0, 0, 1, 1], pllF = [8e8, 8e8];
      const wr = function* (r, v) { const e = yield* i2cWrite(W, ad, [r & 255, v & 255]); if (e) err = e; return e; };
      const wrBulk = function* (r, bytes) { const e = yield* i2cWrite(W, ad, [r & 255, ...bytes]); if (e) err = e; return e; };
      const rd = function* (r) { yield* i2cWrite(W, ad, [r & 255]); return (yield* i2cRead(W, ad, 1))[0]; };
      const refOf = k => ref[k] * (1 + corr[k] / 1e9);
      // a ratio as a + b/c (c = 1048575) and its P1, P2, P3 in the register order
      const regs = (d, extra) => {
        let A = Math.floor(d), c = 1048575, b = Math.round((d - A) * c); if (b >= c) { A++; b = 0; }
        const f = Math.floor(128 * b / c), p1 = 128 * A + f - 512, p2 = 128 * b - c * f, p3 = c;
        return [(p3 >> 8) & 255, p3 & 255, ((p1 >> 16) & 3) | (extra || 0), (p1 >> 8) & 255, p1 & 255, ((p3 >> 12) & 0xf0) | ((p2 >> 16) & 15), (p2 >> 8) & 255, p2 & 255];
      };
      o.set_pll = function* (f, p) { p = p & 1; pllF[p] = f / 100; yield* wrBulk(26 + 8 * p, regs(pllF[p] / refOf(0))); };
      o.pll_reset = function* (p) { yield* wr(177, p ? 0x80 : 0x20); };
      o.set_ms_source = function* (clk, p) { clk &= 7; pllOf[clk] = p & 1; const c = yield* rd(16 + clk); yield* wr(16 + clk, p ? c | 0x20 : c & ~0x20); };
      o.output_enable = function* (clk, en) { clk &= 7; const r3 = yield* rd(3); yield* wr(3, en ? r3 & ~(1 << clk) : r3 | (1 << clk)); };
      o.drive_strength = function* (clk, dr) { clk &= 7; const c = yield* rd(16 + clk); yield* wr(16 + clk, (c & ~3) | (dr & 3)); };
      o.set_clock_pwr = function* (clk, pw) { clk &= 7; const c = yield* rd(16 + clk); yield* wr(16 + clk, pw ? c & 0x7f : c | 0x80); };
      o.set_clock_invert = function* (clk, inv) { clk &= 7; const c = yield* rd(16 + clk); yield* wr(16 + clk, inv ? c | 0x10 : c & ~0x10); };
      o.set_clock_source = function* (clk, src) { clk &= 7; const c = yield* rd(16 + clk); yield* wr(16 + clk, (c & ~0x0c) | ((src & 3) << 2)); };
      o.set_int = function* (clk, en) { clk &= 7; const c = yield* rd(16 + clk); yield* wr(16 + clk, en ? c | 0x40 : c & ~0x40); };
      o.set_clock_disable = function* (clk, st) { clk &= 7; const r = 24 + (clk >> 2), sh = (clk & 3) * 2, v = yield* rd(r); yield* wr(r, (v & ~(3 << sh)) | ((st & 3) << sh)); };
      o.set_phase = function* (clk, ph) { yield* wr(165 + (clk & 7), ph & 0x7f); };
      o.reset_freq = function* (clk) { clk &= 7; clkF[clk] = 0; yield* o.output_enable(clk, 0); first[clk] = false; };
      o.set_correction = function* (c, r) { corr[r & 1] = c; };
      o.get_correction = function* (r) { return corr[r & 1]; };
      o.update_status = function* () { yield* rd(0); };
      o.get_i2c_error = function* () { return err; };
      o.si5351_write = function* (r, v) { return yield* wr(r, v); };
      o.si5351_read = function* (r) { return yield* rd(r); };
      o.reset = function* () {
        for (let i = 0; i < 8; i++) { clkF[i] = 0; yield* wr(16 + i, 0x80); }
        for (let i = 0; i < 8; i++) yield* wr(16 + i, 0x0c);
        for (let p = 0; p < 2; p++) yield* o.set_pll(80000000000, p);
        for (let i = 0; i < 8; i++) yield* o.set_ms_source(i, i < 6 ? 0 : 1);
        const ssc = yield* rd(149); yield* wr(149, ssc & 0x7f);
        for (let i = 0; i < 3; i++) yield* wr(162 + i, 0);
        for (let p = 0; p < 2; p++) yield* o.pll_reset(p);
        for (let i = 0; i < 8; i++) yield* o.reset_freq(i);
      };
      o.init = function* (load, xo, c) {
        if (!W.began) yield* W.begin();
        const e = yield* i2cWrite(W, ad, []);
        if (e) { err = e; warn(`no Si5351 answers at 0x${ad.toString(16).toUpperCase()}: check SDA, SCL and its supply`); return 0; }
        for (let n = 0; n < 100 && ((yield* rd(0)) >> 7); n++) { wait(1e-3); yield* sync(); }
        let l = load & 0xc0; if (!l) l = 0xc0; yield* wr(183, l | 0x12);
        ref[0] = ref[1] = xo ? xo : 25e6; corr[0] = corr[1] = c | 0;
        yield* o.reset();
        return 1;
      };
      const msWrite = function* (clk, d, rdiv, by4) { yield* wrBulk(42 + 8 * clk, by4 ? [0, 1, (rdiv << 4) | 0x0c, 0, 0, 0, 0, 0] : regs(d, rdiv << 4)); };
      o.set_freq = function* (f, clk) {
        clk &= 7; let hz = Math.max(4000, Math.min(200e6, f / 100));
        if (clk > 2) warn(`set_freq(…, SI5351_CLK${clk}): the Si5351A on this module has CLK0–CLK2 only`);
        if (hz > 100e6) {
          // its own PLL A at an even integer multiple (4 above 150 MHz, with divide-by-4)
          let div = hz >= 150e6 ? 4 : 2 * Math.ceil(600e6 / hz / 2); if (hz * div > 900e6) div -= 2;
          yield* o.set_pll(hz * div * 100, 0);
          yield* msWrite(clk, div, 0, div === 4);
          yield* o.set_int(clk, 1);
          for (let k = 0; k < 6; k++) if (k !== clk && clkF[k]) warn(`CLK${clk} above 100 MHz takes PLL A for itself: CLK${k} on it moves (Etherkit's library moves it to PLL B for you; set CLK${k} again)`);
        } else {
          let r = 0; while (hz * (1 << r) < 500e3 && r < 7) r++;
          const d = pllF[pllOf[clk]] / (hz * (1 << r));
          yield* msWrite(clk, d, r, false);
          yield* o.set_int(clk, Number.isInteger(d) && d % 2 === 0 ? 1 : 0);
        }
        clkF[clk] = hz;
        if (!first[clk]) { first[clk] = true; yield* o.output_enable(clk, 1); }
        return 0;
      };
      o.set_freq_manual = function* (f, pf, clk) {
        clk &= 7; const hz = f / 100; yield* o.set_pll(pf, pllOf[clk]);
        let r = 0; while (hz * (1 << r) < 500e3 && r < 7) r++;
        yield* msWrite(clk, pf / 100 / (hz * (1 << r)), r, false);
        clkF[clk] = hz; if (!first[clk]) { first[clk] = true; yield* o.output_enable(clk, 1); }
        return 0;
      };
      return o;
    }
    // ---- AD9850 (F4GOJ 1.x): DDS.begin() resets the chip and switches it to serial loading; setfreq() shifts out the 32-bit word and
    // the phase byte LSB first (shiftOut LSBFIRST, three digitalWrite()s a bit) and pulses FQ_UD ----
    function AD9850() {
      const o = {}; let P = null, word = 0, phase = 0, cal = 125e6;
      const pulse = function* (k) { yield* out(k, 1); wait(dw); yield* out(k, 0); wait(dw); };
      const shift = function* (b) { for (let i = 0; i < 8; i++) { yield* out(P.data, (b >> i) & 1); wait(dw); yield* out(P.clk, 1); wait(dw); yield* out(P.clk, 0); wait(dw); } };
      const need = () => { if (!P) throw ctx.err("DDS.begin(W_CLK, FQ_UD, DATA, RESET) first: it sets the AD9850's pins"); };
      const update = function* () { need(); let w = word; yield* X((function* () { for (let i = 0; i < 4; i++, w = Math.floor(w / 256)) yield* shift(w & 255); yield* shift(phase & 255); yield* pulse(P.fq); })()); };
      o.begin = function* (c, f, d, r) { P = { clk: ctx.pin(c), fq: ctx.pin(f), data: ctx.pin(d), rst: ctx.pin(r) }; word = 0; phase = 0; cal = 125e6; wait(K.pinMode * 4); yield* out(P.clk, 0); yield* out(P.fq, 0); yield* out(P.data, 0); yield* out(P.rst, 0); yield* X((function* () { yield* pulse(P.rst); yield* pulse(P.clk); yield* pulse(P.fq); })()); };
      o.setfreq = function* (f, p) { word = Math.max(0, Math.min(4294967295, Math.trunc(f * 4294967296 / cal))) >>> 0; phase = (p << 3) & 255; yield* update(); };
      o.down = function* () { need(); yield* X((function* () { yield* pulse(P.fq); yield* shift(0x04); yield* pulse(P.fq); })()); };
      o.up = function* () { yield* update(); };
      o.calibrate = function* (f) { cal = f; };
      return o;
    }
    // ---- TEA5767Radio (Simon Monk): PLL = 4 × (f + 225 kHz) / 32768 truncated; bytes PLL high, PLL low, 0xB0 (search up, level low,
    // high side), 0x10 (32.768 kHz crystal), 0; then delay(100) ----
    function TEA5767Radio(a) {
      const o = {}, ad = a && a.length ? a[0] & 127 : 0x60;
      o.setFrequency = function* (f) {
        const p = Math.trunc(4 * (f * 1e6 + 225000) / 32768) & 0xffff;
        const e = yield* i2cWrite(wire0, ad, [p >> 8, p & 255, 0xb0, 0x10, 0x00]);
        if (e) warn(`no TEA5767 answers at 0x${ad.toString(16).toUpperCase()}: check SDA, SCL and its supply`);
        yield* pause(0.1);
      };
      return o;
    }
    // ---- RDA5807 (PU2CLR 1.x, as its source does it): each register written through 0x11 (its number, high byte, low byte) and kept in
    // a shadow, 3 ms after each; status read through 0x11 too; setFrequency() tunes and waits for STC ----
    function RDA5807() {
      const o = {}, W = wire0, sh = new Array(9).fill(0), start = [8700, 7600, 7600, 6500], end = [10800, 9100, 10800, 7600], space = [10, 20, 5, 1];
      let band = 0, sp = 0, cur = 0, vol = 0, clock = 0, osc = 0, rlck = 0, gone = false;
      const set = function* (r, v) { v &= 0xffff; const e = yield* i2cWrite(W, 0x11, [r, v >> 8, v & 255]); if (e && !gone) { gone = true; warn("no RDA5807M answers at 0x11 (nor 0x10): check SDA, SCL and its 3.3 V supply"); } sh[r] = v; yield* pause(3e-3); };
      const status = function* (r) { yield* i2cWrite(W, 0x11, [r]); const b = yield* i2cRead(W, 0x11, 2); wait(250e-6); return (b[0] << 8) | b[1]; };
      const bit = (r, k, v) => { sh[r] = v ? sh[r] | (1 << k) : sh[r] & ~(1 << k); };
      const waitTune = function* () { for (let n = 0; ; n++) { if ((yield* status(0x0a)) & 0x4000) return; if (n === 2000) { warn("the RDA5807M never sets STC (seek/tune complete): the library waits for ever"); return; } } };
      o.powerUp = function* () {
        sh[2] = (clock & 7) << 4 | (osc ? 1 << 10 : 0) | (rlck ? 1 << 11 : 0) | 1 << 13 | 1 << 14 | 1 << 15 | 1 | 1 << 12;
        yield* set(2, sh[2]);
        sh[5] = 0x0880; yield* set(5, sh[5]);
      };
      o.setup = function* (c, k, r) { clock = c | 0; osc = k | 0; rlck = r | 0; if (!W.began) yield* W.begin(); yield* pause(10e-3); yield* o.powerUp(); yield* pause(100e-3); };
      o.powerDown = function* () { bit(2, 8, 0); bit(2, 0, 0); yield* set(2, sh[2]); };
      o.softReset = function* () { bit(2, 1, 1); yield* set(2, sh[2]); };
      o.getDeviceId = function* () { return yield* status(0); };
      o.setChannel = function* (ch) { sh[3] = ((ch & 0x3ff) << 6) | 0x10 | (band << 2) | sp; yield* set(3, sh[3]); yield* waitTune(); };
      o.setFrequency = function* (f) { const ch = Math.trunc((((f - start[band]) & 0xffff)) / space[sp]); yield* o.setChannel(ch); cur = f & 0xffff; };
      o.getFrequency = function* () { return cur; };
      o.getRealChannel = function* () { return (yield* status(0x0a)) & 0x3ff; };
      o.getRealFrequency = function* () { return ((yield* o.getRealChannel()) * space[sp] + start[band]) & 0xffff; };
      o.setFrequencyUp = function* () { cur = cur < end[band] ? cur + space[sp] : start[band]; yield* o.setFrequency(cur); };
      o.setFrequencyDown = function* () { cur = cur > start[band] ? cur - space[sp] : end[band]; yield* o.setFrequency(cur); };
      o.setFrequencyToBeginBand = function* () { yield* o.setFrequency(start[band]); };
      o.setFrequencyToEndBand = function* () { yield* o.setFrequency(end[band]); };
      o.getMinimumFrequencyOfTheBand = function* () { return start[band]; };
      o.getMaximunFrequencyOfTheBand = function* () { return end[band]; };
      const seekOnce = (m, d) => { bit(2, 8, 1); bit(2, 7, m & 1); bit(2, 9, d & 1); };
      // seek(mode, up): starts it and tunes to where it is at once; seek(mode, up, showFunc): waits for STC (10 ms a look), then tunes there
      o.seek = function* (m, d, fn) {
        if (fn === undefined) { seekOnce(m, d); yield* set(2, sh[2]); yield* o.setFrequency(yield* o.getRealFrequency()); return; }
        yield* status(0x0a);
        for (let n = 0; ; n++) {
          seekOnce(m, d); yield* set(2, sh[2]); cur = yield* o.getRealFrequency();
          yield* pause(10e-3);
          if ((yield* status(0x0a)) & 0x4000) break;
          if (n === 500) { warn("the RDA5807M's seek never completes: the library waits for ever"); return; }
        }
        yield* waitTune(); yield* o.setFrequency(yield* o.getRealFrequency());
      };
      o.setSeekThreshold = function* (v) { sh[5] = (sh[5] & ~0x0f00) | ((v & 15) << 8); yield* set(5, sh[5]); };
      o.setBand = function* (b) { band = b & 3; sh[3] = (sh[3] & ~0x0c) | (band << 2); yield* set(3, sh[3]); };
      o.setSpace = function* (s) { sp = s & 3; sh[3] = (sh[3] & ~3) | sp; yield* set(3, sh[3]); };
      o.setStep = function* (st) { const s = { 100: 0, 200: 1, 50: 2, 25: 3 }[st]; yield* o.setSpace(s === undefined ? 0 : s); };
      o.setVolume = function* (v) { v = Math.min(15, v & 255); vol = v; sh[5] = (sh[5] & ~15) | v; yield* set(5, sh[5]); };
      o.getVolume = function* () { return vol; };
      o.setVolumeUp = function* () { if (vol < 15) yield* o.setVolume(vol + 1); };
      o.setVolumeDown = function* () { if (vol > 0) yield* o.setVolume(vol - 1); };
      const two = (k, v) => function* () { bit(2, 8, 0); bit(2, k, v); yield* set(2, sh[2]); };
      o.setMute = function* (v) { yield* two(14, !v)(); };
      o.setAudioOutputHighImpedance = function* (v) { yield* two(15, !v)(); };
      o.setMono = function* (v) { yield* two(13, v)(); };
      o.setBass = function* (v) { yield* two(12, v)(); };
      o.setSoftmute = function* (v) { bit(4, 9, v); yield* set(4, sh[4]); };
      o.setFmDeemphasis = function* (v) { bit(4, 11, v); yield* set(4, sh[4]); };
      o.isStereo = function* () { return ((yield* status(0x0a)) >> 10) & 1; };
      o.getRssi = function* () { return (yield* status(0x0b)) >> 9; };
      return o;
    }
    // ---- SI4735 (PU2CLR 2.x, as its source does it): waitToSend() reads the status byte until CTS, every 300 µs; setup() resets the chip
    // on its RST pin and powers it up, volume 30; setFM()/setAM() power it down and up again in that mode and tune; setFrequency()
    // waits 30 ms after; seekStationUp() repeats SEEK_START (120 ms), reads the tune status, until VALID or the band's end ----
    function SI4735() {
      const o = {}, W = wire0;
      let ad = 0x11, rp = null, fm = true, vol = 32, cur = 0, lo = 6400, hi = 10800, step = 10, delayF = 30e-3, seekMax = 8, lastMode = -1, ctsIen = 0, audio = 5, clk = 1, func = 0, gone = false, pn = 0;
      const ts = new Array(8).fill(0), rq = new Array(8).fill(0);
      const send = function* (bytes) { const e = yield* i2cWrite(W, ad, bytes); if (e && !gone) { gone = true; warn(`no Si4735 answers at 0x${ad.toString(16).toUpperCase()}: check RST (the library must drive it), SEN, SDA, SCL and its 3.3 V supply`); } return e; };
      const waitToSend = function* () { for (let n = 0; ; n++) { wait(300e-6); const b = yield* i2cRead(W, ad, 1); if (b[0] & 0x80) return; if (n === 3000) { warn("the Si4735 never sets CTS: the library waits for ever"); return; } yield* sync(); } };
      o.reset = function* () { if (rp === null) return; wait(K.pinMode); yield* pause(10e-3); yield* out(rp, 0); yield* pause(10e-3); yield* out(rp, 1); yield* pause(10e-3); };
      o.radioPowerUp = function* () { yield* waitToSend(); yield* send([0x01, (ctsIen ? 0x80 : 0) | (clk ? 0x10 : 0) | (func & 15), audio]); yield* waitToSend(); yield* pause(10e-3); };
      o.powerDown = function* () { yield* waitToSend(); yield* send([0x11]); yield* pause(2.5e-3); };
      o.sendProperty = function* (p, v) { yield* waitToSend(); yield* send([0x12, 0, (p >> 8) & 255, p & 255, (v >> 8) & 255, v & 255]); yield* waitToSend(); };
      o.getFirmware = function* () { yield* waitToSend(); yield* send([0x10]); yield* waitToSend(); const b = yield* i2cRead(W, ad, 9); pn = b[1]; };
      o.getFirmwarePN = function* () { return pn; };
      o.setVolume = function* (v) { v &= 255; yield* o.sendProperty(0x4000, v); vol = v; };
      o.getVolume = o.getCurrentVolume = function* () { return vol; };
      o.volumeUp = o.setVolumeUp = function* () { if (vol < 63) vol++; yield* o.setVolume(vol); };
      o.volumeDown = o.setVolumeDown = function* () { if (vol > 0) vol--; yield* o.setVolume(vol); };
      o.setAudioMute = function* (m) { yield* o.sendProperty(0x4001, m ? 3 : 0); };
      o.setup = function* (pin, a, b, c, d2, e) {
        const full = b !== undefined; if (!W.began) yield* W.begin(); rp = ctx.pin(pin);
        ctsIen = full ? (a ? 1 : 0) : 0; func = full ? b & 15 : a & 15; audio = full && c !== undefined ? c : 5; clk = full && d2 !== undefined ? d2 : 1; void e;
        fm = func === 0; lastMode = func;
        yield* o.reset(); yield* o.radioPowerUp(); yield* o.setVolume(30); yield* o.getFirmware();
        if (!full) yield* pause(0.25);
      };
      o.getDeviceI2CAddress = function* (pin) {
        rp = ctx.pin(pin); yield* o.reset(); if (!W.began) yield* W.begin();
        if ((yield* i2cWrite(W, 0x11, [])) === 0) { ad = 0x11; return 0x11; }
        if ((yield* i2cWrite(W, 0x63, [])) === 0) { ad = 0x63; return 0x63; }
        return 0;
      };
      o.setDeviceI2CAddress = function* (sen) { ad = sen ? 0x63 : 0x11; };
      o.setFrequency = function* (f) {
        f &= 0xffff; yield* waitToSend();
        yield* send(fm ? [0x20, 0x03, f >> 8, f & 255, 0] : [0x40, 0x01, f >> 8, f & 255, 0, f > 1800 ? 1 : 0]);
        yield* waitToSend(); cur = f; yield* pause(delayF);
      };
      const mode = function* (want, a) {
        if (a.length >= 4) { lo = a[0]; hi = a[1]; step = a[3]; }
        if (!(want === 1 && lastMode === 1)) { yield* o.powerDown(); func = want; yield* o.radioPowerUp(); yield* o.setVolume(vol); if (want === 0) yield* o.sendProperty(0xff00, 0); }
        fm = want === 0; lastMode = want;
        if (a.length >= 4) { let f0 = a[2]; if (f0 < lo || f0 > hi) f0 = lo; cur = f0; yield* o.setFrequency(f0); }
      };
      o.setFM = function* (...a) { yield* mode(0, a); };
      o.setAM = function* (...a) { yield* mode(1, a); };
      o.frequencyUp = function* () { cur = cur >= hi ? lo : cur + step; yield* o.setFrequency(cur); };
      o.frequencyDown = function* () { cur = cur <= lo ? hi : cur - step; yield* o.setFrequency(cur); };
      o.setFrequencyStep = function* (s) { step = s; };
      o.isCurrentTuneFM = function* () { return fm ? 1 : 0; };
      o.isCurrentTuneAM = function* () { return fm ? 0 : 1; };
      o.getStatus = function* (intack, cancel) {
        yield* waitToSend(); yield* send([fm ? 0x22 : 0x42, (intack ? 1 : 0) | (cancel ? 2 : 0)]);
        for (let n = 0; n < 50; n++) { yield* waitToSend(); const b = yield* i2cRead(W, ad, 8); b.forEach((x, i) => { ts[i] = x; }); if (!(ts[0] & 0x40)) break; }
        yield* waitToSend();
      };
      o.getFrequency = function* () { yield* o.getStatus(0, 1); cur = (ts[2] << 8) | ts[3]; return cur; };
      o.getCurrentFrequency = function* () { return cur; };
      o.getTuneCompleteTriggered = function* () { return ts[0] & 1; };
      o.getStatusError = function* () { return (ts[0] >> 6) & 1; };
      o.getBandLimit = function* () { return (ts[1] >> 7) & 1; };
      o.getStatusValid = function* () { return ts[1] & 1; };
      o.getReceivedSignalStrengthIndicator = function* () { return ts[4]; };
      o.getStatusSNR = function* () { return ts[5]; };
      o.getCurrentReceivedSignalQuality = function* (intack) { yield* waitToSend(); yield* send([fm ? 0x23 : 0x43, intack ? 1 : 0]); yield* waitToSend(); const b = yield* i2cRead(W, ad, fm ? 8 : 6); b.forEach((x, i) => { rq[i] = x; }); };
      o.getCurrentRSSI = function* () { return rq[4]; };
      o.getCurrentSNR = function* () { return rq[5]; };
      o.getCurrentValidChannel = function* () { return rq[2] & 1; };
      o.getCurrentPilot = function* () { return (rq[3] >> 7) & 1; };
      o.getCurrentStereoBlend = function* () { return rq[3] & 127; };
      o.seekStation = function* (up, wrap) { yield* waitToSend(); yield* send(fm ? [0x21, (up ? 8 : 0) | (wrap ? 4 : 0)] : [0x41, (up ? 8 : 0) | (wrap ? 4 : 0), 0, 0, 0, cur > 1800 ? 1 : 0]); yield* pause(0.12); };
      const progress = function* (up) { const t0 = $.t; do { yield* o.seekStation(up, 0); yield* pause(delayF); yield* o.getStatus(0, 0); yield* pause(delayF); cur = (ts[2] << 8) | ts[3]; } while (!(ts[1] & 1) && !(ts[1] & 0x80) && $.t - t0 < seekMax); };
      o.seekStationUp = function* () { yield* progress(1); };
      o.seekStationDown = function* () { yield* progress(0); };
      o.seekNextStation = function* () { yield* o.seekStation(1, 1); yield* pause(delayF); yield* o.getFrequency(); };
      o.seekPreviousStation = function* () { yield* o.seekStation(0, 1); yield* pause(delayF); yield* o.getFrequency(); };
      o.setSeekFmLimits = function* (b, t) { yield* o.sendProperty(0x1400, b); yield* o.sendProperty(0x1401, t); };
      o.setSeekAmLimits = function* (b, t) { yield* o.sendProperty(0x3400, b); yield* o.sendProperty(0x3401, t); };
      o.setSeekFmSpacing = function* (s) { yield* o.sendProperty(0x1402, s); };
      o.setSeekAmSpacing = function* (s) { yield* o.sendProperty(0x3402, s); };
      o.setSeekFmRssiThreshold = function* (v) { yield* o.sendProperty(0x1404, v); };
      o.setSeekAmRssiThreshold = function* (v) { yield* o.sendProperty(0x3404, v); };
      o.setSeekFmSNRThreshold = function* (v) { yield* o.sendProperty(0x1403, v); };
      o.setSeekAmSNRThreshold = function* (v) { yield* o.sendProperty(0x3403, v); };
      o.setMaxSeekTime = function* (ms) { seekMax = ms / 1000; };
      o.setMaxDelaySetFrequency = function* (ms) { delayF = ms / 1000; };
      return o;
    }
    // ---- Adafruit_MCP4725 (2.0) ----
    function Adafruit_MCP4725() {
      const o = {}; let ad = 0x62, W = wire0;
      o.begin = function* (a, w) { ad = a === undefined ? 0x62 : a & 127; W = wireOf(w); const ok = (yield* i2cWrite(W, ad, [])) === 0; if (!ok) warn(`no MCP4725 answers at 0x${ad.toString(16).toUpperCase()} (Adafruit's board is 0x62, most others 0x60; A0 high adds one)`); return ok ? 1 : 0; };
      o.setVoltage = function* (v, ee) { return (yield* i2cWrite(W, ad, [ee ? 0x60 : 0x40, (v >> 4) & 255, (v & 15) << 4])) === 0 ? 1 : 0; };
      return o;
    }
    // ---- Adafruit_ADS1115 (Adafruit ADS1X15 2.4) ----
    function Adafruit_ADS1115() {
      const o = {}; let ad = 0x48, W = wire0, gain = 0, rate = 0x80;
      const FS = { 0x0000: 6.144, 0x0200: 4.096, 0x0400: 2.048, 0x0600: 1.024, 0x0800: 0.512, 0x0a00: 0.256 };
      const SPS = { 0x00: 8, 0x20: 16, 0x40: 32, 0x60: 64, 0x80: 128, 0xa0: 250, 0xc0: 475, 0xe0: 860 };
      const reg = function* (r) { yield* i2cWrite(W, ad, [r]); const b = yield* i2cRead(W, ad, 2); return (b[0] << 8) | b[1]; };
      o.begin = function* (a, w) { ad = a === undefined ? 0x48 : a & 127; W = wireOf(w); const ok = (yield* i2cWrite(W, ad, [])) === 0; if (!ok) warn(`no ADS1115 answers at 0x${ad.toString(16).toUpperCase()} (ADDR to ground 0x48, to VDD 0x49, to SDA 0x4A, to SCL 0x4B)`); return ok ? 1 : 0; };
      o.setGain = function* (g) { gain = g & 0x0e00; };
      o.getGain = function* () { return gain; };
      o.setDataRate = function* (r) { rate = r & 0xe0; };
      o.getDataRate = function* () { return rate; };
      o.conversionComplete = function* () { return ((yield* reg(1)) & 0x8000) ? 1 : 0; };
      o.getLastConversionResults = function* () { return ((yield* reg(0)) << 16) >> 16; };
      const convert = function* (mux) {
        const cfg = 0x8000 | mux | gain | 0x0100 | rate | 0x0003;
        yield* i2cWrite(W, ad, [1, cfg >> 8, cfg & 255]);
        wait(1 / (SPS[rate] || 128)); yield* sync();
        for (let n = 0; n < 50 && !(yield* o.conversionComplete()); n++) { wait(1e-3); yield* sync(); }
        return yield* o.getLastConversionResults();
      };
      o.readADC_SingleEnded = function* (ch) { if (ch < 0 || ch > 3) return 0; return yield* convert(0x4000 | (ch << 12)); };
      o.readADC_Differential_0_1 = function* () { return yield* convert(0x0000); };
      o.readADC_Differential_0_3 = function* () { return yield* convert(0x1000); };
      o.readADC_Differential_1_3 = function* () { return yield* convert(0x2000); };
      o.readADC_Differential_2_3 = function* () { return yield* convert(0x3000); };
      o.computeVolts = function* (n) { return Math.fround(n * (FS[gain] || 6.144) / 32768); };
      return o;
    }
    // ---- Adafruit_INA219 (1.2) ----
    function Adafruit_INA219(a) {
      const o = {}, ad = a.length ? a[0] & 127 : 0x40; let W = wire0, cal = 4096, div = 10, mul = 2, ok = false;
      const reg = function* (r) { yield* i2cWrite(W, ad, [r]); const b = yield* i2cRead(W, ad, 2); return (b[0] << 8) | b[1]; };
      const s16 = v => (v << 16) >> 16;
      const setCal = function* (c, dv, ml, cfg) { cal = c; div = dv; mul = ml; ok = (yield* i2cWrite(W, ad, [5, c >> 8, c & 255])) === 0; yield* i2cWrite(W, ad, [0, cfg >> 8, cfg & 255]); };
      o.begin = function* (w) { W = wireOf(w); yield* setCal(4096, 10, 2, 0x399f); if (!ok) warn(`no INA219 answers at 0x${ad.toString(16).toUpperCase()} (A0 and A1 open: 0x40)`); return ok ? 1 : 0; };
      o.setCalibration_32V_2A = function* () { yield* setCal(4096, 10, 2, 0x399f); };
      o.setCalibration_32V_1A = function* () { yield* setCal(10240, 25, 0.8, 0x399f); };
      o.setCalibration_16V_400mA = function* () { yield* setCal(8192, 20, 1, 0x019f); };
      o.getBusVoltage_V = function* () { return Math.fround(((yield* reg(2)) >> 3) * 4 * 0.001); };
      o.getShuntVoltage_mV = function* () { return Math.fround(s16(yield* reg(1)) * 0.01); };
      o.getCurrent_mA = function* () { yield* i2cWrite(W, ad, [5, cal >> 8, cal & 255]); return Math.fround(s16(yield* reg(4)) / div); };
      o.getPower_mW = function* () { yield* i2cWrite(W, ad, [5, cal >> 8, cal & 255]); return Math.fround(s16(yield* reg(3)) * mul); };
      o.powerSave = function* () {};
      o.success = function* () { return ok ? 1 : 0; };
      return o;
    }

    // ---- Adafruit_PWMServoDriver 3.0: begin() restarts it and sets 1 kHz (or an external clock's prescale);
    // setPWMFreq sleeps it, writes PRE_SCALE = round(osc / (4096 f)) − 1, wakes it and turns auto-increment on;
    // writeMicroseconds turns µs into counts with the oscillator frequency it was told (25 MHz)
    function Adafruit_PWMServoDriver(a) {
      const o = {}, ad = (a.length && typeof a[0] === "number" ? a[0] : 0x40) & 127; let W = wireOf(a[1]), osc = 25e6;
      const r8 = function* (r) { return yield* reg8(W, ad, r); };
      const w8 = function* (r, v) { return yield* i2cWrite(W, ad, [r, v & 255]); };
      o.begin = function* (pre) {
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no PCA9685 answers at 0x${ad.toString(16).toUpperCase()} (A0–A5 open: 0x40)`); return 0; }
        yield* o.reset(); osc = 25e6;
        if (pre) yield* o.setExtClk(pre); else yield* o.setPWMFreq(1000);
        return 1;
      };
      o.reset = function* () { yield* w8(0, 0x80); yield* $.delay(10); };
      o.sleep = function* () { yield* w8(0, (yield* r8(0)) | 0x10); yield* $.delay(5); };
      o.wakeup = function* () { yield* w8(0, (yield* r8(0)) & ~0x10); };
      o.setExtClk = function* (pre) { const m = ((yield* r8(0)) & ~0x80) | 0x10; yield* w8(0, m); yield* w8(0, m | 0x40); yield* w8(0xfe, pre); yield* $.delay(5); yield* w8(0, (m & ~0x10) | 0xa0); };
      o.setPWMFreq = function* (f) {
        f = Math.fround(f); if (f < 1) f = 1; if (f > 3500) f = 3500;
        let pv = Math.fround(Math.fround(osc / (f * 4096)) + 0.5 - 1); if (pv < 3) pv = 3; if (pv > 255) pv = 255;
        const pre = Math.trunc(pv) & 255, old = yield* r8(0), nm = (old & ~0x80) | 0x10;
        yield* w8(0, nm); yield* w8(0xfe, pre); yield* w8(0, old); yield* $.delay(5); yield* w8(0, old | 0xa0);
      };
      o.setOutputMode = function* (tp) { const m = yield* r8(1); yield* w8(1, tp ? m | 4 : m & ~4); };
      o.readPrescale = function* () { return yield* r8(0xfe); };
      o.getPWM = function* (n, off) { const b = yield* regN(W, ad, 6 + 4 * n + (off ? 2 : 0), 2); return b[0] | (b[1] << 8); };
      o.setPWM = function* (n, on, off) { return (yield* i2cWrite(W, ad, [6 + 4 * n, on & 255, (on >> 8) & 255, off & 255, (off >> 8) & 255])) === 0 ? 0 : 1; };
      o.setPin = function* (n, v, inv) {
        v = Math.min(v & 0xffff, 4095);
        if (inv) { if (v === 0) yield* o.setPWM(n, 4096, 0); else if (v === 4095) yield* o.setPWM(n, 0, 4096); else yield* o.setPWM(n, 0, 4095 - v); }
        else if (v === 4095) yield* o.setPWM(n, 4096, 0); else if (v === 0) yield* o.setPWM(n, 0, 4096); else yield* o.setPWM(n, 0, v);
      };
      o.writeMicroseconds = function* (n, us) { const pre = (yield* o.readPrescale()) + 1, len = 1e6 * pre / osc; yield* o.setPWM(n, 0, Math.trunc((us & 0xffff) / len) & 0xffff); };
      o.setOscillatorFrequency = function* (f) { osc = f >>> 0; };
      o.getOscillatorFrequency = function* () { return osc; };
      return o;
    }
    // ---- Adafruit MCP3008 1.3: three bytes in one transfer, CS low around them: 1 SGL D2 D1 D0 then zeros; the reading
    // is bit 0 of the first byte, the second byte and bit 7 of the third. begin(cs) uses the hardware SPI at 1 MHz;
    // begin(sck, mosi, miso, cs) clocks the pins itself
    function Adafruit_MCP3008() {
      const o = {}; let P = null;
      o.begin = function* (a, b, c, d) {
        if (d !== undefined) P = { soft: true, sck: ctx.pin(a), mosi: ctx.pin(b), miso: ctx.pin(c), cs: ctx.pin(d) };
        else { P = { cs: ctx.pin(a === undefined ? board.consts.SS : a) }; if (!SPI.began) yield* SPI.begin(); }
        if (P.soft) { yield* out(P.sck, 0); yield* out(P.mosi, 0); host.mode(P.miso, 0); }
        yield* out(P.cs, 1); return 1;
      };
      const xfer = function* (bytes) {
        if (!P) throw ctx.err("Adafruit_MCP3008: call adc.begin() first");
        const r = [];
        yield* out(P.cs, 0);
        if (!P.soft) { const hz = SPI.hz; SPI.hz = 1e6; for (const b of bytes) r.push(yield* SPI.transfer(b)); SPI.hz = hz; }
        else yield* X((function* () {
          for (const b of bytes) { let v = 0; for (let k = 7; k >= 0; k--) { yield* out(P.mosi, (b >> k) & 1); wait(2e-6); yield* out(P.sck, 1); if (host.read(P.miso, true)) v |= 1 << k; wait(2e-6); yield* out(P.sck, 0); } r.push(v); }
        })());
        yield* out(P.cs, 1);
        return r;
      };
      const rd = function* (ch, diff) { const b = yield* xfer([0x80 | (diff ? 0 : 0x40) | ((ch & 7) << 3), 0, 0]); return (((b[0] & 1) << 9) | (b[1] << 1) | (b[2] >> 7)) & 0x3ff; };
      o.readADC = function* (ch) { if (ch < 0 || ch > 7) return -1; return yield* rd(ch, false); };
      o.readADCDifference = function* (ch) { if (ch < 0 || ch > 7) return -1; return yield* rd(ch, true); };
      return o;
    }
    // ---- RTClib 2.1 (Adafruit): DateTime keeps year (2000–2099) to second; dayOfTheWeek() 0 = Sunday; DateTime(F(__DATE__),
    // F(__TIME__)) reads "Dec  7 2026" "12:00:00"; DateTime ± TimeSpan, DateTime − DateTime and comparisons (the sketch's
    // operators call .op()). RTC_DS3231 reads hours as 24-hour (as the library does), adjust() clears OSF; setAlarm1/2
    // refuse while INTCN is clear (writeSqwPinMode left a square wave on); RTC_DS1307 nvram is 0x08 + address
    const E2K = 946684800, MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    function TimeSpan(a) {
      const secs = a.length >= 4 ? ((a[0] * 24 + a[1]) * 60 + a[2]) * 60 + a[3] : a.length && typeof a[0] === "object" && a[0] && a[0].ts !== undefined ? a[0].ts : (+a[0] || 0);
      const o = { ts: secs | 0 };
      o.days = function* () { return Math.trunc(o.ts / 86400); };
      o.hours = function* () { return Math.trunc(o.ts / 3600) % 24; };
      o.minutes = function* () { return Math.trunc(o.ts / 60) % 60; };
      o.seconds = function* () { return o.ts % 60; };
      o.totalseconds = function* () { return o.ts; };
      o.op = (op, b) => { const v = b && b.ts !== undefined ? b.ts : +b; if (op === "+") return TimeSpan([o.ts + v]); if (op === "-") return TimeSpan([o.ts - v]); return cmp(op, o.ts, v); };
      return o;
    }
    const cmp = (op, a, b) => +({ "==": a === b, "!=": a !== b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b }[op] || false);
    function DateTime(a) {
      let u;   // seconds since 1970, as an unsigned 32-bit number
      const fromFields = (y, mo, d, h, mi, s) => { if (y < 2000) y += 2000; return Date.UTC(y, mo - 1, d, h || 0, mi || 0, s || 0) / 1000; };
      let ok = true;
      if (!a.length) u = E2K;
      else if (a[0] && typeof a[0] === "object" && a[0].ut !== undefined) u = a[0].ut;
      else if (typeof a[0] === "string" && typeof a[1] === "string") {
        const q = /^([A-Za-z]{3})\s+(\d+)\s+(\d{4})/.exec(a[0].trim()), t = /(\d+):(\d+):(\d+)/.exec(a[1]);
        u = q && t ? fromFields(+q[3], MON.indexOf(q[1]) + 1, +q[2], +t[1], +t[2], +t[3]) : E2K;
      } else if (typeof a[0] === "string") {
        const q = /^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d):(\d\d))?/.exec(a[0].trim());
        if (q) u = fromFields(+q[1], +q[2], +q[3], +(q[4] || 0), +(q[5] || 0), +(q[6] || 0)); else { u = E2K; ok = false; }
      } else if (a.length === 1) u = (a[0] >>> 0);
      else {
        const [y, mo, d, h, mi, s] = [a[0], a[1], a[2], a[3] || 0, a[4] || 0, a[5] || 0];
        ok = mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(Date.UTC(y < 2000 ? y + 2000 : y, mo, 0)).getUTCDate() && h < 24 && mi < 60 && s < 60;
        u = fromFields(y, mo, d, h, mi, s);
      }
      const D = new Date(u * 1000), o = { ut: u >>> 0 };
      o.year = function* () { return D.getUTCFullYear(); };
      o.month = function* () { return D.getUTCMonth() + 1; };
      o.day = function* () { return D.getUTCDate(); };
      o.hour = function* () { return D.getUTCHours(); };
      o.minute = function* () { return D.getUTCMinutes(); };
      o.second = function* () { return D.getUTCSeconds(); };
      o.dayOfTheWeek = function* () { return D.getUTCDay(); };
      o.twelveHour = function* () { const h = D.getUTCHours(); return h === 0 || h === 12 ? 12 : h % 12; };
      o.isPM = function* () { return D.getUTCHours() >= 12 ? 1 : 0; };
      o.unixtime = function* () { return o.ut; };
      o.secondstime = function* () { return (o.ut - E2K) >>> 0; };
      o.isValid = function* () { return ok && D.getUTCFullYear() >= 2000 && D.getUTCFullYear() <= 2099 ? 1 : 0; };
      o.timestamp = function* (k) { const p2 = x => String(x).padStart(2, "0"), dt = `${D.getUTCFullYear()}-${p2(D.getUTCMonth() + 1)}-${p2(D.getUTCDate())}`, tm = `${p2(D.getUTCHours())}:${p2(D.getUTCMinutes())}:${p2(D.getUTCSeconds())}`; return k === 1 ? tm : k === 2 ? dt : dt + "T" + tm; };
      o.fields = () => ({ y: D.getUTCFullYear(), mo: D.getUTCMonth() + 1, d: D.getUTCDate(), h: D.getUTCHours(), mi: D.getUTCMinutes(), s: D.getUTCSeconds(), dow: D.getUTCDay() });
      o.op = (op, b) => {
        if (b && b.ut !== undefined) return op === "-" ? TimeSpan([o.ut - b.ut]) : cmp(op, o.ut, b.ut);
        const v = b && b.ts !== undefined ? b.ts : +b;
        if (op === "+") return DateTime([(o.ut + v) >>> 0]); if (op === "-") return DateTime([(o.ut - v) >>> 0]);
        throw ctx.err(`DateTime ${op} TimeSpan does not work: only + and −`);
      };
      return o;
    }
    const bcd = v => ((v / 10) | 0) * 16 + (v % 10), unbcd = b => (b >> 4) * 10 + (b & 15);
    function rtcBase(name) {
      const o = {}; let W = null; const ad = 0x68;
      const need = () => { if (!W) throw ctx.err(`${name}: call rtc.begin() first`); };
      o.r8 = function* (r) { need(); return yield* reg8(W, ad, r); };
      o.rN = function* (r, n) { need(); return yield* regN(W, ad, r, n); };
      o.w8 = function* (r, v) { need(); return yield* i2cWrite(W, ad, [r, v & 255]); };
      o.begin = function* (w) { W = wireOf(w); if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no ${name.replace("RTC_", "")} answers at 0x68`); return 0; } return 1; };
      o.read7 = function* () { need(); return yield* regN(W, ad, 0, 7); };
      o.write = function* (bytes) { need(); return yield* i2cWrite(W, ad, bytes); };
      return o;
    }
    function RTC_DS3231() {
      const o = rtcBase("RTC_DS3231");
      o.adjust = function* (dt) {
        const f = dt.fields();
        yield* o.write([0, bcd(f.s), bcd(f.mi), bcd(f.h), f.dow === 0 ? 7 : f.dow, bcd(f.d), bcd(f.mo), bcd(f.y - 2000)]);
        yield* o.w8(0x0f, (yield* o.r8(0x0f)) & ~0x80);
      };
      o.now = function* () { const b = yield* o.read7(); return DateTime([unbcd(b[6]) + 2000, unbcd(b[5] & 0x7f), unbcd(b[4]), unbcd(b[2]), unbcd(b[1]), unbcd(b[0] & 0x7f)]); };
      o.lostPower = function* () { return (yield* o.r8(0x0f)) >> 7; };
      o.getTemperature = function* () { const [hi, lo] = yield* o.rN(0x11, 2); return Math.fround((hi << 24 >> 24) + (lo >> 6) * 0.25); };
      const dayByte = (dt, dy) => { const f = dt.fields(); return dy ? (f.dow === 0 ? 7 : f.dow) : bcd(f.d); };
      o.setAlarm1 = function* (dt, mode) {
        const ctrl = yield* o.r8(0x0e); if (!(ctrl & 0x04)) return 0;
        const f = dt.fields(), A1 = (mode & 1) << 7, A2 = (mode & 2) << 6, A3 = (mode & 4) << 5, A4 = (mode & 8) << 4, DY = (mode & 0x10) << 2;
        yield* o.write([0x07, bcd(f.s) | A1, bcd(f.mi) | A2, bcd(f.h) | A3, dayByte(dt, DY) | A4 | DY]);
        yield* o.w8(0x0e, ctrl | 0x01); return 1;
      };
      o.setAlarm2 = function* (dt, mode) {
        const ctrl = yield* o.r8(0x0e); if (!(ctrl & 0x04)) return 0;
        const f = dt.fields(), A2 = (mode & 1) << 7, A3 = (mode & 2) << 6, A4 = (mode & 4) << 5, DY = (mode & 8) << 3;
        yield* o.write([0x0b, bcd(f.mi) | A2, bcd(f.h) | A3, dayByte(dt, DY) | A4 | DY]);
        yield* o.w8(0x0e, ctrl | 0x02); return 1;
      };
      const getAlarm = function* (n) {
        const b = [], base = n === 1 ? 7 : 0x0b; for (let i = 0; i < (n === 1 ? 4 : 3); i++) b.push(yield* o.r8(base + i));
        const k = n === 1 ? 1 : 0, s = n === 1 ? unbcd(b[0] & 0x7f) : 0, mi = unbcd(b[k] & 0x7f), h = unbcd(b[k + 1] & 0x3f), dd = b[k + 2];
        const day = dd & 0x40 ? 1 + ((dd & 7) % 7) : unbcd(dd & 0x3f) || 1;
        return DateTime([2000, 1, dd & 0x40 ? day : day, h, mi, s]);
      };
      o.getAlarm1 = function* () { return yield* getAlarm(1); };
      o.getAlarm2 = function* () { return yield* getAlarm(2); };
      o.getAlarm1Mode = function* () { const b = []; for (let i = 0; i < 4; i++) b.push(yield* o.r8(7 + i)); return (b[0] >> 7) | ((b[1] >> 7) << 1) | ((b[2] >> 7) << 2) | ((b[3] >> 7) << 3) | (b[3] & 0x40 ? 0x10 : 0); };
      o.getAlarm2Mode = function* () { const b = []; for (let i = 0; i < 3; i++) b.push(yield* o.r8(0x0b + i)); return (b[0] >> 7) | ((b[1] >> 7) << 1) | ((b[2] >> 7) << 2) | (b[2] & 0x40 ? 0x08 : 0); };
      o.alarmFired = function* (n) { return ((yield* o.r8(0x0f)) >> (n - 1)) & 1; };
      o.clearAlarm = function* (n) { yield* o.w8(0x0f, (yield* o.r8(0x0f)) & ~(1 << (n - 1))); };
      o.disableAlarm = function* (n) { yield* o.w8(0x0e, (yield* o.r8(0x0e)) & ~(1 << (n - 1))); };
      o.writeSqwPinMode = function* (mode) { let c = (yield* o.r8(0x0e)) & ~0x1c; c |= mode === 0x1c ? 0x04 : mode; yield* o.w8(0x0e, c); };
      o.readSqwPinMode = function* () { const m = (yield* o.r8(0x0e)) & 0x1c; return m & 0x04 ? 0x1c : m; };
      o.enable32K = function* () { yield* o.w8(0x0f, (yield* o.r8(0x0f)) | 0x08); };
      o.disable32K = function* () { yield* o.w8(0x0f, (yield* o.r8(0x0f)) & ~0x08); };
      o.isEnabled32K = function* () { return ((yield* o.r8(0x0f)) >> 3) & 1; };
      return o;
    }
    function RTC_DS1307() {
      const o = rtcBase("RTC_DS1307");
      o.isrunning = function* () { return (yield* o.r8(0)) >> 7 ? 0 : 1; };
      o.adjust = function* (dt) { const f = dt.fields(); yield* o.write([0, bcd(f.s), bcd(f.mi), bcd(f.h), 0, bcd(f.d), bcd(f.mo), bcd(f.y - 2000)]); };
      o.now = function* () { const b = yield* o.read7(); return DateTime([unbcd(b[6]) + 2000, unbcd(b[5]), unbcd(b[4]), unbcd(b[2]), unbcd(b[1]), unbcd(b[0] & 0x7f)]); };
      o.readSqwPinMode = function* () { return (yield* o.r8(7)) & 0x93; };
      o.writeSqwPinMode = function* (m) { yield* o.w8(7, m); };
      o.readnvram = function* (a) { return yield* o.r8((a & 63) + 8); };
      o.writenvram = function* (a, v) { yield* o.w8((a & 63) + 8, v); };
      return o;
    }
    // RTC_Millis: a clock kept by millis() alone, no chip
    function RTC_Millis() {
      const o = {}; let base = E2K, t0 = 0;
      o.begin = function* (dt) { base = dt.ut; t0 = $.millis(); };
      o.adjust = function* (dt) { base = dt.ut; t0 = $.millis(); };
      o.now = function* () { return DateTime([(base + Math.floor(($.millis() - t0) / 1000)) >>> 0]); };
      return o;
    }
    // ---- Adafruit MCP23017 Arduino Library 2.3 (Adafruit_MCP23XXX): begin_I2C() only checks the address answers; registers
    // are BANK = 0 pairs (IODIR 0x00/0x01 … OLAT 0x14/0x15); pins 0–7 are GPA0–7, 8–15 GPB0–7; digitalWrite() reads GPIO,
    // changes the bit and writes it back (as Adafruit_BusIO's RegisterBits do); setupInterruptPin(LOW/HIGH) compares with DEFVAL
    function Adafruit_MCP23X17() {
      const o = {}; let W = null, ad = 0x20;
      const R = (b, port) => (b << 1) | port;
      const r8 = function* (r) { return yield* reg8(W, ad, r); };
      const w8 = function* (r, v) { return yield* i2cWrite(W, ad, [r, v & 255]); };
      const bit = function* (base, pin, v) { const r = R(base, pin > 7 ? 1 : 0), m = 1 << (pin & 7), x = yield* r8(r); yield* w8(r, v ? x | m : x & ~m); };
      o.begin_I2C = function* (a, w) {
        ad = (a === undefined ? 0x20 : a) & 127; W = wireOf(w);
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no MCP23017 answers at 0x${ad.toString(16).toUpperCase()} (A0–A2 to VSS: 0x20)`); return 0; }
        return 1;
      };
      const need = () => { if (!W) throw ctx.err("Adafruit_MCP23X17: call mcp.begin_I2C() first"); };
      o.pinMode = function* (pin, mode) { need(); pin &= 15; yield* bit(0x00, pin, mode !== 1); yield* bit(0x06, pin, mode === 2); };
      o.digitalRead = function* (pin) { need(); pin &= 15; return ((yield* r8(R(0x09, pin > 7 ? 1 : 0))) >> (pin & 7)) & 1; };
      o.digitalWrite = function* (pin, v) { need(); pin &= 15; yield* bit(0x09, pin, v); };
      o.readGPIO = function* (port) { need(); return yield* r8(R(0x09, port ? 1 : 0)); };
      o.readGPIOA = function* () { return yield* o.readGPIO(0); };
      o.readGPIOB = function* () { return yield* o.readGPIO(1); };
      o.readGPIOAB = function* () { need(); const b = yield* regN(W, ad, 0x12, 2); return b[0] | (b[1] << 8); };
      o.writeGPIO = function* (v, port) { need(); yield* w8(R(0x09, port ? 1 : 0), v); };
      o.writeGPIOA = function* (v) { yield* o.writeGPIO(v, 0); };
      o.writeGPIOB = function* (v) { yield* o.writeGPIO(v, 1); };
      o.writeGPIOAB = function* (v) { need(); yield* i2cWrite(W, ad, [0x12, v & 255, (v >> 8) & 255]); };
      o.setupInterrupts = function* (mir, odr, pol) { need(); let c = yield* r8(0x0a); c = mir ? c | 0x40 : c & ~0x40; c = odr ? c | 0x04 : c & ~0x04; c = pol ? c | 0x02 : c & ~0x02; yield* w8(0x0a, c); };
      o.setupInterruptPin = function* (pin, mode) {
        need(); pin &= 15; const ch = board.consts.CHANGE; if (mode === undefined) mode = ch;
        yield* bit(0x04, pin, mode !== ch); yield* bit(0x03, pin, mode === 0); yield* bit(0x02, pin, 1);
      };
      o.disableInterruptPin = function* (pin) { need(); yield* bit(0x02, pin & 15, 0); };
      o.clearInterrupts = function* () { need(); yield* regN(W, ad, 0x10, 2); };
      o.getCapturedInterrupt = function* () { need(); const b = yield* regN(W, ad, 0x10, 2); return b[0] | (b[1] << 8); };
      o.getLastInterruptPin = function* () {
        need(); const b = yield* regN(W, ad, 0x0e, 2), f = b[0] | (b[1] << 8);
        for (let i = 0; i < 16; i++) if ((f >> i) & 1) return i;
        return 255;
      };
      return o;
    }
    // ---- PCF8574 0.4 (Rob Tillaart): it keeps what it last wrote (_dataOut, 0xFF at start) and what it last read; write(pin)
    // changes one bit of _dataOut and writes the whole byte; readButton8() writes 1s under the mask, reads, then puts back
    function PCF8574(a) {
      const o = {}; let ad = (a.length ? a[0] : 0x20) & 127, W = wireOf(a[1]), dOut = 0xff, dIn = 0, err = 0, mask = 0xff;
      o.begin = function* (v) { if (!(yield* o.isConnected())) { warn(`no PCF8574 answers at 0x${ad.toString(16).toUpperCase()} (A0–A2 to VSS: 0x20, PCF8574A 0x38)`); return 0; } yield* o.write8(v === undefined ? 0xff : v); return 1; };
      o.isConnected = function* () { return (yield* i2cWrite(W, ad, [])) === 0 ? 1 : 0; };
      o.setAddress = function* (x) { ad = x & 127; return yield* o.isConnected(); };
      o.getAddress = function* () { return ad; };
      o.read8 = function* () {
        if (!W.began) yield* W.begin();
        const n = yield* W.requestFrom(ad, 1); if (n !== 1) { err = 0x82; return dIn; }
        err = 0; dIn = (yield* W.read()) & 255; return dIn;
      };
      o.read = function* (pin) { if (pin > 7) { err = 0x81; return 0; } yield* o.read8(); return (dIn >> pin) & 1; };
      o.value = function* () { return dIn; };
      o.write8 = function* (v) { dOut = v & 255; err = (yield* i2cWrite(W, ad, [dOut])) ? 0x82 : 0; };
      o.write = function* (pin, v) { if (pin > 7) { err = 0x81; return; } dOut = v ? dOut | (1 << pin) : dOut & ~(1 << pin); yield* o.write8(dOut); };
      o.valueOut = function* () { return dOut; };
      o.setButtonMask = function* (m) { mask = m & 255; };
      o.getButtonMask = function* () { return mask; };
      o.readButton8 = function* (m) { if (m === undefined) m = mask; const keep = dOut; yield* o.write8(m | dOut); const v = yield* o.read8(); yield* o.write8(keep); return v; };
      o.readButton = function* (pin) { if (pin > 7) { err = 0x81; return 0; } const keep = dOut; yield* o.write(pin, 1); const v = yield* o.read(pin); yield* o.write8(keep); return v; };
      o.toggleMask = function* (m) { dOut ^= m === undefined ? 0xff : m & 255; yield* o.write8(dOut); };
      o.toggle = function* (pin) { if (pin > 7) { err = 0x81; return; } yield* o.toggleMask(1 << pin); };
      o.shiftRight = function* (n) { n = n === undefined ? 1 : n; if (n === 0 || dOut === 0) return; dOut = n > 7 ? 0 : dOut >> n; yield* o.write8(dOut); };
      o.shiftLeft = function* (n) { n = n === undefined ? 1 : n; if (n === 0 || dOut === 0) return; dOut = n > 7 ? 0 : (dOut << n) & 255; yield* o.write8(dOut); };
      o.rotateRight = function* (n) { const r = (n === undefined ? 1 : n) & 7; if (!r) return; dOut = ((dOut >> r) | (dOut << (8 - r))) & 255; yield* o.write8(dOut); };
      o.rotateLeft = function* (n) { yield* o.rotateRight(8 - ((n === undefined ? 1 : n) & 7)); };
      o.reverse = function* () { let x = dOut, y = 0; for (let i = 0; i < 8; i++) { y = (y << 1) | (x & 1); x >>= 1; } yield* o.write8(y); };
      o.select = function* (pin) { yield* o.write8(pin > 7 ? 0 : 1 << pin); };
      o.selectN = function* (pin) { yield* o.write8(pin > 7 ? 0xff : ((2 << pin) - 1) & 255); };
      o.selectNone = function* () { yield* o.write8(0); };
      o.selectAll = function* () { yield* o.write8(0xff); };
      o.lastError = function* () { const e = err; err = 0; return e; };
      return o;
    }
    // ---- INA226 0.6.6 (Rob Tillaart): begin() only checks the address answers; setMaxCurrentShunt() picks the current
    // step (normalised up to 1, 2 or 5 × 10ⁿ µA) and writes the calibration; nothing is reset, so the chip keeps its
    // reset configuration (continuous, 1.1 ms + 1.1 ms, no averaging) unless the sketch changes it
    function INA226(a) {
      const o = {}, ad = (a.length ? a[0] : 0x40) & 127; let W = wireOf(a[1]), lsb = 0, maxI = 0, shunt = 0, zero = 0, scale = 10000, err = 0;
      const rd = function* (r) { err = 0; if ((yield* i2cWrite(W, ad, [r])) !== 0) { err = -1; return 0; } const b = yield* i2cRead(W, ad, 2); return (b[0] << 8) | b[1]; };
      const wr = function* (r, v) { err = 0; const n = yield* i2cWrite(W, ad, [r, (v >> 8) & 255, v & 255]); if (n) err = -1; return n; };
      const f = x => Math.fround(x);
      o.begin = function* () { const ok = (yield* i2cWrite(W, ad, [])) === 0; if (!ok) warn(`no INA226 answers at 0x${ad.toString(16).toUpperCase()} (A0 and A1 to GND: 0x40)`); return ok ? 1 : 0; };
      o.isConnected = function* () { return (yield* i2cWrite(W, ad, [])) === 0 ? 1 : 0; };
      o.getAddress = function* () { return ad; };
      o.getBusVoltage = function* () { const v = (yield* rd(2)) * 1.25e-3; return f(scale !== 10000 ? v * scale * 1e-4 : v); };
      o.getShuntVoltage = function* () { return f(s16(yield* rd(1)) * 2.5e-6); };
      o.getCurrent = function* () { return f(s16(yield* rd(4)) * lsb - zero); };
      o.getPower = function* () { return f((yield* rd(3)) * lsb * 25); };
      [["BusVoltage", "mV", 1e3], ["ShuntVoltage", "mV", 1e3], ["Current", "mA", 1e3], ["Power", "mW", 1e3], ["BusVoltage", "uV", 1e6], ["ShuntVoltage", "uV", 1e6], ["Current", "uA", 1e6], ["Power", "uW", 1e6]]
        .forEach(([q, u, k]) => { o[`get${q}_${u}`] = function* () { return f((yield* o["get" + q]()) * k); }; });
      o.isConversionReady = function* () { return ((yield* rd(6)) & 8) ? 1 : 0; };
      o.waitConversionReady = function* (tmo) { const t0 = $.millis(), lim = tmo === undefined ? 600 : tmo; while ($.millis() - t0 <= lim) { if (yield* o.isConversionReady()) return 1; yield* $.delay(1); } return 0; };
      o.reset = function* () { const m = (yield* rd(0)) | 0x8000; if ((yield* wr(0, m)) !== 0) return 0; lsb = 0; maxI = 0; shunt = 0; return 1; };
      const field = (mask, sh) => [function* (v) { if (v === undefined) v = 0; if (v > 7) return 0; const m = ((yield* rd(0)) & ~mask) | (v << sh); yield* wr(0, m); return 1; }, function* () { return ((yield* rd(0)) & mask) >> sh; }];
      [o.setAverage, o.getAverage] = field(0x0e00, 9); [o.setBusVoltageConversionTime, o.getBusVoltageConversionTime] = field(0x01c0, 6); [o.setShuntVoltageConversionTime, o.getShuntVoltageConversionTime] = field(0x0038, 3);
      { const sa = o.setAverage, sb = o.setBusVoltageConversionTime, ss = o.setShuntVoltageConversionTime; o.setAverage = function* (v) { return yield* sa(v === undefined ? 0 : v); }; o.setBusVoltageConversionTime = function* (v) { return yield* sb(v === undefined ? 4 : v); }; o.setShuntVoltageConversionTime = function* (v) { return yield* ss(v === undefined ? 4 : v); }; }
      o.setMaxCurrentShunt = function* (mx, sh, norm) {
        if (mx === undefined) mx = 20; if (sh === undefined) sh = 0.002; if (norm === undefined) norm = 1;
        mx = Math.fround(mx); sh = Math.fround(sh);
        if (Math.fround(mx * sh) > Math.fround(0.0819)) return 0x8000; if (mx < 0.001) return 0x8001; if (sh < 0.001) return 0x8002;
        lsb = Math.fround(mx * 3.0517578125e-5);
        if (norm) {
          if (Math.fround(1.5625e-7 / sh) > lsb) lsb = Math.fround(1.5625e-7 / sh);
          const uA = (Math.trunc(Math.fround(lsb * 1e6)) & 0xffff) + 1;
          let factor = 1, ok = false;
          for (let i = 0; i < 4 && !ok; ) { if (factor >= uA) { lsb = Math.fround(factor * 1e-6); ok = true; } else if (2 * factor >= uA) { lsb = Math.fround(2 * factor * 1e-6); ok = true; } else if (5 * factor >= uA) { lsb = Math.fround(5 * factor * 1e-6); ok = true; } else { factor *= 10; i++; } }
          if (!ok) { lsb = 0; return 0x8003; }
        }
        let cal = Math.round(0.00512 / (lsb * sh));
        while (cal > 32767) { lsb = Math.fround(lsb * 2); cal >>= 1; }
        yield* wr(5, cal); maxI = Math.fround(lsb * 32768); shunt = sh;
        return 0;
      };
      o.configure = function* (sh, lsbmA, zmA, sc) {
        if (sh === undefined) sh = 0.1; if (lsbmA === undefined) lsbmA = 0.1; if (zmA === undefined) zmA = 0; if (sc === undefined) sc = 10000;
        if (sh < 0.001) return 0x8002; const mx = Math.min(0.08192 / sh, 32768 * lsbmA * 1e-3); if (mx < 0.001) return 0x8001;
        shunt = sh; lsb = Math.fround(lsbmA * 1e-3); zero = zmA * 1e-3; scale = sc; maxI = mx;
        yield* wr(5, Math.round(0.00512 / (lsb * shunt)) & 0xffff); return 0;
      };
      o.isCalibrated = function* () { return lsb !== 0 ? 1 : 0; };
      o.getCurrentLSB = function* () { return lsb; }; o.getCurrentLSB_mA = function* () { return f(lsb * 1e3); }; o.getCurrentLSB_uA = function* () { return f(lsb * 1e6); };
      o.getShunt = function* () { return f(shunt); }; o.getMaxCurrent = function* () { return f(maxI); };
      o.setMode = function* (m) { if (m === undefined) m = 7; if (m > 7) return 0; yield* wr(0, ((yield* rd(0)) & ~7) | m); return 1; };
      o.getMode = function* () { return (yield* rd(0)) & 7; };
      [["shutDown", 0], ["setModeShuntTrigger", 1], ["setModeBusTrigger", 2], ["setModeShuntBusTrigger", 3], ["setModeShuntContinuous", 5], ["setModeBusContinuous", 6], ["setModeShuntBusContinuous", 7]].forEach(([k, m]) => { o[k] = function* () { return yield* o.setMode(m); }; });
      o.setAlertRegister = function* (m) { return (yield* wr(6, m)) === 0 ? 1 : 0; };
      o.getAlertRegister = function* () { return yield* rd(6); };
      o.getAlertFlag = function* () { return (yield* rd(6)) & 0x1f; };
      const bit = (b) => [function* (on) { let m = yield* rd(6); if (on) m |= b; else m &= ~b; return (yield* wr(6, m)) === 0 ? 1 : 0; }, function* () { return (yield* rd(6)) & b ? 1 : 0; }];
      [o.setAlertLatchEnable, o.getAlertLatchEnable] = bit(1); [o.setAlertPolarity, o.getAlertPolarity] = bit(2);
      o.setAlertLimit = function* (v) { return (yield* wr(7, v)) === 0 ? 1 : 0; };
      o.getAlertLimit = function* () { return yield* rd(7); };
      o.getManufacturerID = function* () { return yield* rd(0xfe); };
      o.getDieID = function* () { return yield* rd(0xff); };
      o.getRegister = function* (r) { return yield* rd(r); };
      o.getLastError = function* () { const e = err; err = 0; return e; };
      return o;
    }
    // ---- Adafruit_INA3221 1.0: begin() checks the IDs, resets it, turns all three channels on, 1.1 ms conversions,
    // no averaging, continuous; currents are the shunt voltage over the shunt it was told (0.05 Ω unless set)
    function Adafruit_INA3221() {
      const o = {}; let W = wire0, ad = 0x40; const rs = [0.05, 0.05, 0.05];
      const rd = function* (r) { const b = yield* regN(W, ad, r, 2); return (b[0] << 8) | b[1]; };
      const wr = function* (r, v) { return (yield* i2cWrite(W, ad, [r, (v >> 8) & 255, v & 255])) === 0 ? 1 : 0; };
      const bits = function* (r, n, sh, v) { const m = ((1 << n) - 1) << sh, old = yield* rd(r); return yield* wr(r, (old & ~m) | ((v << sh) & m)); };
      const get = function* (r, n, sh) { return ((yield* rd(r)) >> sh) & ((1 << n) - 1); };
      o.begin = function* (a, w) {
        ad = a === undefined ? 0x40 : a & 127; W = wireOf(w);
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no INA3221 answers at 0x${ad.toString(16).toUpperCase()} (A0 to GND 0x40, VS 0x41, SDA 0x42, SCL 0x43)`); return 0; }
        if ((yield* rd(0xfe)) !== 0x5449 || (yield* rd(0xff)) !== 0x3220) return 0;
        yield* bits(0, 1, 15, 1);
        for (let c = 0; c < 3; c++) yield* bits(0, 1, 14 - c, 1);
        yield* bits(0, 3, 6, 4); yield* bits(0, 3, 3, 4); yield* bits(0, 3, 9, 0); yield* bits(0, 3, 0, 7);
        return 1;
      };
      o.getShuntVoltage = function* (c) { if (c > 2) return NaN; return Math.fround((s16(yield* rd(1 + 2 * c)) >> 3) * 40e-6); };
      o.getBusVoltage = function* (c) { if (c > 2) return NaN; return Math.fround((s16(yield* rd(2 + 2 * c)) >> 3) * 8e-3); };
      o.setShuntResistance = function* (c, r) { if (c < 3) rs[c] = Math.fround(r); };
      o.getShuntResistance = function* (c) { return c < 3 ? rs[c] : NaN; };
      o.getCurrentAmps = function* (c) { if (c >= 3) return NaN; return Math.fround((yield* o.getShuntVoltage(c)) / rs[c]); };
      o.getDieID = function* () { return yield* rd(0xff); };
      o.getManufacturerID = function* () { return yield* rd(0xfe); };
      o.reset = function* () { return yield* bits(0, 1, 15, 1); };
      o.enableChannel = function* (c) { return c > 2 ? 0 : yield* bits(0, 1, 14 - c, 1); };
      o.isChannelEnabled = function* (c) { return c > 2 ? 0 : yield* get(0, 1, 14 - c); };
      o.setAveragingMode = function* (m) { return yield* bits(0, 3, 9, m); }; o.getAveragingMode = function* () { return yield* get(0, 3, 9); };
      o.setShuntVoltageConvTime = function* (m) { return yield* bits(0, 3, 3, m); }; o.getShuntVoltageConvTime = function* () { return yield* get(0, 3, 3); };
      o.setBusVoltageConvTime = function* (m) { return yield* bits(0, 3, 6, m); }; o.getBusVoltageConvTime = function* () { return yield* get(0, 3, 6); };
      o.setMode = function* (m) { return yield* bits(0, 3, 0, m); }; o.getMode = function* () { return yield* get(0, 3, 0); };
      const lim = base => [function* (c, a) { if (c > 2) return 0; return yield* wr(base + 2 * c, Math.trunc(a * rs[c] / 40e-6 * 8) & 0xffff); }, function* (c) { if (c > 2) return NaN; return Math.fround((s16(yield* rd(base + 2 * c)) >> 3) * 40e-6 / rs[c]); }];
      [o.setCriticalAlertThreshold, o.getCriticalAlertThreshold] = lim(7); [o.setWarningAlertThreshold, o.getWarningAlertThreshold] = lim(8);
      o.getFlags = function* () { return (yield* rd(0x0f)) & 0x3ff; };
      o.setSummationChannels = function* (a1, a2, a3) { return yield* bits(0x0f, 3, 12, (a3 ? 1 : 0) | (a2 ? 2 : 0) | (a1 ? 4 : 0)); };
      o.setPowerValidLimits = function* (lo, hi) { const a = yield* wr(0x11, Math.trunc(lo * 1000) & 0xffff), b = yield* wr(0x10, Math.trunc(hi * 1000) & 0xffff); return a && b ? 1 : 0; };
      return o;
    }
    // ---- Adafruit_MAX1704X 1.0 (Adafruit_MAX17048): begin() checks the version, resets the chip (its command is
    // not ACKed: a write that fails means it took it), clears the reset flag and wakes it; its registers are read
    // a byte (the high one at the even address) or two at a time, as Adafruit_BusIO_Register does
    function Adafruit_MAX17048() {
      const o = {}; let W = wire0; const ad = 0x36;
      const rd16 = function* (r) { const b = yield* regN(W, ad, r, 2); return (b[0] << 8) | b[1]; };
      const rd8 = function* (r) { return yield* reg8(W, ad, r); };
      const wr8 = function* (r, v) { return (yield* i2cWrite(W, ad, [r, v & 255])) === 0 ? 1 : 0; };
      const wr16 = function* (r, v) { return (yield* i2cWrite(W, ad, [r, (v >> 8) & 255, v & 255])) === 0 ? 1 : 0; };
      const bits8 = function* (r, n, sh, v) { const m = ((1 << n) - 1) << sh; return yield* wr8(r, ((yield* rd8(r)) & ~m) | ((v << sh) & m)); };
      o.getICversion = function* () { return yield* rd16(0x08); };
      o.getChipID = function* () { return yield* rd8(0x19); };
      o.isDeviceReady = function* () { return ((yield* o.getICversion()) & 0xfff0) === 0x0010 ? 1 : 0; };
      o.clearAlertFlag = function* (f) { return yield* wr8(0x1a, (yield* rd8(0x1a)) & ~f); };
      o.reset = function* () { if (yield* wr16(0xfe, 0x5400)) return 0; for (let i = 0; i < 3; i++) if (yield* o.clearAlertFlag(1)) return 1; return 0; };
      o.begin = function* (w) {
        W = wireOf(w);
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn("no MAX17048 answers at 0x36: it is fed by the cell (CELL), so a gauge without a cell is silent"); return 0; }
        if (!(yield* o.isDeviceReady())) return 0;
        if (!(yield* o.reset())) return 0;
        yield* o.enableSleep(0); yield* o.sleep(0);
        return 1;
      };
      o.cellVoltage = function* () { if (!(yield* o.isDeviceReady())) return NaN; return Math.fround((yield* rd16(0x02)) * 78.125 / 1e6); };
      o.cellPercent = function* () { if (!(yield* o.isDeviceReady())) return NaN; return Math.fround((yield* rd16(0x04)) / 256); };
      o.chargeRate = function* () { if (!(yield* o.isDeviceReady())) return NaN; return Math.fround(s16(yield* rd16(0x16)) * 0.208); };
      o.setResetVoltage = function* (v) { yield* bits8(0x18, 7, 0, Math.max(0, Math.min(127, Math.trunc(v / 0.04)))); };
      o.getResetVoltage = function* () { return Math.fround(((yield* rd8(0x18)) & 127) * 0.04); };
      o.setAlertVoltages = function* (lo, hi) { yield* wr8(0x14, Math.min(255, Math.max(0, Math.trunc(lo / 0.02)))); yield* wr8(0x15, Math.min(255, Math.max(0, Math.trunc(hi / 0.02)))); };
      o.isActiveAlert = function* () { return ((yield* rd16(0x0c)) >> 5) & 1; };
      o.getAlertStatus = function* () { return (yield* rd8(0x1a)) & 0x7f; };
      o.getActivityThreshold = function* () { return Math.fround((yield* rd8(0x0b)) * 0.00125); };
      o.setActivityThreshold = function* (v) { yield* wr8(0x0b, Math.min(255, Math.max(0, Math.trunc(v / 0.00125)))); };
      o.getHibernationThreshold = function* () { return Math.fround((yield* rd8(0x0a)) * 0.208); };
      o.setHibernationThreshold = function* (v) { yield* wr8(0x0a, Math.min(255, Math.max(0, Math.trunc(v / 0.208)))); };
      o.isHibernating = function* () { return ((yield* rd8(0x06)) >> 4) & 1; };
      o.hibernate = function* () { yield* wr8(0x0b, 0xff); yield* wr8(0x0a, 0xff); };
      o.wake = function* () { yield* wr8(0x0b, 0); yield* wr8(0x0a, 0); };
      o.sleep = function* (on) { const v = yield* rd16(0x0c); yield* wr16(0x0c, on ? v | 0x80 : v & ~0x80); };
      o.enableSleep = function* (on) { yield* bits8(0x06, 1, 5, on ? 1 : 0); };
      o.quickStart = function* () { yield* bits8(0x06, 1, 6, 1); };
      return o;
    }

    // ---- Adafruit Unified Sensor events, shared by the motion sensor libraries (3.360.0) ----
    // sensors_event_t's vectors are one union in the real header: every view of it gets the same three numbers
    const G0 = 9.80665, DPS2RAD = 0.017453293;
    function fillEvent(ev, type, x, y, z) {
      if (!ev) return;
      const v = { m_x: Math.fround(x), m_y: Math.fround(y), m_z: Math.fround(z), m_roll: Math.fround(x), m_pitch: Math.fround(y), m_heading: Math.fround(z), m_status: 0 };
      ["m_acceleration", "m_gyro", "m_magnetic", "m_orientation"].forEach(k => { if (ev[k]) Object.assign(ev[k], v); else ev[k] = Object.assign({}, v); });
      Object.assign(ev, { m_version: 36, m_sensor_id: 0, m_type: type, m_timestamp: Math.floor($.t * 1000), m_temperature: Math.fround(x), m_distance: Math.fround(x), m_light: Math.fround(x), m_pressure: Math.fround(x), m_relative_humidity: Math.fround(x), m_current: Math.fround(x), m_voltage: Math.fround(x) });
    }
    const reg8 = function* (W, ad, r) { yield* i2cWrite(W, ad, [r]); return (yield* i2cRead(W, ad, 1))[0]; };
    const regN = function* (W, ad, r, n) { yield* i2cWrite(W, ad, [r]); return yield* i2cRead(W, ad, n); };
    const pause = function* (s) { wait(s); yield* sync(); };
    const s16 = v => (v << 16) >> 16;
    // ---- Adafruit_MPU6050 (2.2): its begin() resets the chip, then ±2 g, ±500 °/s, 260 Hz, clock from the gyroscope ----
    function Adafruit_MPU6050() {
      const o = {}; let W = wire0, ad = 0x68, ar = 0, gr = 1;
      const wr = function* (r, v) { return yield* i2cWrite(W, ad, [r, v]); };
      const rmw = function* (r, mask, sh, v) { const b = yield* reg8(W, ad, r); yield* wr(r, (b & ~(mask << sh)) | ((v & mask) << sh)); };
      o.begin = function* (a, w) {
        ad = a === undefined ? 0x68 : a & 127; W = wireOf(w);
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no MPU-6050 answers at 0x${ad.toString(16).toUpperCase()} (AD0 low or open 0x68, high 0x69)`); return 0; }
        const id = yield* reg8(W, ad, 0x75);
        if (id !== 0x68) { warn(`the chip at 0x${ad.toString(16).toUpperCase()} says WHO_AM_I = 0x${id.toString(16).toUpperCase()}, not 0x68: Adafruit_MPU6050's begin() gives up (an MPU-9250 reads 0x71, an MPU-6500 0x70; read those with Wire)`); return 0; }
        yield* wr(0x6b, 0x80); yield* pause(0.1); yield* wr(0x68, 0x07); yield* pause(0.1);
        yield* wr(0x19, 0); yield* wr(0x1a, 0); yield* rmw(0x1b, 3, 3, 1); gr = 1; yield* rmw(0x1c, 3, 3, 0); ar = 0;
        yield* wr(0x6b, 0x01); yield* pause(0.1);
        return 1;
      };
      o.reset = function* () { yield* wr(0x6b, 0x80); yield* pause(0.1); yield* wr(0x68, 0x07); yield* pause(0.1); };
      o.setAccelerometerRange = function* (r) { ar = r & 3; yield* rmw(0x1c, 3, 3, ar); };
      o.getAccelerometerRange = function* () { return ((yield* reg8(W, ad, 0x1c)) >> 3) & 3; };
      o.setGyroRange = function* (r) { gr = r & 3; yield* rmw(0x1b, 3, 3, gr); };
      o.getGyroRange = function* () { return ((yield* reg8(W, ad, 0x1b)) >> 3) & 3; };
      o.setFilterBandwidth = function* (b) { yield* rmw(0x1a, 7, 0, b); };
      o.getFilterBandwidth = function* () { return (yield* reg8(W, ad, 0x1a)) & 7; };
      o.setSampleRateDivisor = function* (v) { yield* wr(0x19, v & 255); };
      o.getSampleRateDivisor = function* () { return yield* reg8(W, ad, 0x19); };
      o.enableSleep = function* (on) { yield* rmw(0x6b, 1, 6, on ? 1 : 0); };
      o.enableCycle = function* (on) { yield* rmw(0x6b, 1, 5, on ? 1 : 0); };
      o.setTemperatureStandby = function* (on) { yield* rmw(0x6b, 1, 3, on ? 1 : 0); };
      o.setClock = function* (c) { yield* rmw(0x6b, 7, 0, c); };
      o.getClock = function* () { return (yield* reg8(W, ad, 0x6b)) & 7; };
      o.setHighPassFilter = function* (b) { yield* rmw(0x1c, 7, 0, b); };
      o.setInterruptPinPolarity = o.setInterruptPinLatch = o.setFsyncSampleOutput = o.setI2CBypass = function* () {};
      o.setMotionInterrupt = o.setMotionDetectionThreshold = o.setMotionDetectionDuration = function* () {};
      o.getMotionInterruptStatus = function* () { warn("getMotionInterruptStatus(): motion interrupts are not simulated (it reads false)"); return 0; };
      o.getEvent = function* (a, g, t) {
        const b = yield* regN(W, ad, 0x3b, 14), w = k => s16((b[2 * k] << 8) | b[2 * k + 1]), as = 16384 >> ar, gs = [131, 65.5, 32.8, 16.4][gr];
        fillEvent(a, 1, w(0) / as * G0, w(1) / as * G0, w(2) / as * G0);
        fillEvent(g, 4, w(4) / gs * DPS2RAD, w(5) / gs * DPS2RAD, w(6) / gs * DPS2RAD);
        fillEvent(t, 13, w(3) / 340 + 36.53, 0, 0);
        return 1;
      };
      return o;
    }
    // ---- Adafruit_ADXL345_U (1.3): begin() checks DEVID and sets Measure; getEvent() counts 4 mg a count ----
    function Adafruit_ADXL345_Unified() {
      const o = {}; let W = wire0, ad = 0x53;
      o.begin = function* (a) {
        ad = a === undefined ? 0x53 : a & 127; W = wire0;
        const id = (yield* i2cWrite(W, ad, [])) === 0 ? yield* reg8(W, ad, 0x00) : -1;
        if (id !== 0xe5) { warn(id < 0 ? `no ADXL345 answers at 0x${ad.toString(16).toUpperCase()} (SDO low or open 0x53, high 0x1D)` : `the chip at 0x${ad.toString(16).toUpperCase()} says DEVID 0x${id.toString(16).toUpperCase()}, not 0xE5`); return 0; }
        yield* i2cWrite(W, ad, [0x2d, 0x08]);
        return 1;
      };
      o.setRange = function* (r) { let f = yield* reg8(W, ad, 0x31); f = (f & ~0x0f) | (r & 3) | 0x08; yield* i2cWrite(W, ad, [0x31, f]); };
      o.getRange = function* () { return (yield* reg8(W, ad, 0x31)) & 3; };
      o.setDataRate = function* (r) { yield* i2cWrite(W, ad, [0x2c, r & 15]); };
      o.getDataRate = function* () { return (yield* reg8(W, ad, 0x2c)) & 15; };
      const ax = function* (k) { const b = yield* regN(W, ad, 0x32 + 2 * k, 2); return s16(b[0] | (b[1] << 8)); };
      o.getX = function* () { return yield* ax(0); }; o.getY = function* () { return yield* ax(1); }; o.getZ = function* () { return yield* ax(2); };
      o.getEvent = function* (e) { const x = yield* ax(0), y = yield* ax(1), z = yield* ax(2); fillEvent(e, 1, x * 0.004 * G0, y * 0.004 * G0, z * 0.004 * G0); return 1; };
      o.writeRegister = function* (r, v) { yield* i2cWrite(W, ad, [r, v]); };
      o.readRegister = function* (r) { return yield* reg8(W, ad, r); };
      o.getDeviceID = function* () { return yield* reg8(W, ad, 0); };
      return o;
    }
    // ---- Adafruit_HMC5883_U (1.2): continuous mode, gain ±1.3 G; µT from its own counts a gauss (1100 xy, 980 z) ----
    function Adafruit_HMC5883_Unified() {
      const o = {}, W = wire0, ad = 0x1e, LSB = { 0x20: [1100, 980], 0x40: [855, 760], 0x60: [670, 600], 0x80: [450, 400], 0xa0: [400, 255], 0xc0: [330, 295], 0xe0: [230, 205] };
      let gain = 0x20;
      o.begin = function* () { if ((yield* i2cWrite(W, ad, [0x02, 0x00])) !== 0) warn("no HMC5883L answers at 0x1E (a GY-271 module that answers at 0x0D carries a QMC5883L: use QMC5883LCompass)"); yield* i2cWrite(W, ad, [0x01, gain]); return 1; };
      o.setMagGain = function* (g) { gain = LSB[g] ? g : 0x20; yield* i2cWrite(W, ad, [0x01, gain]); };
      o.getEvent = function* (e) {
        const b = yield* regN(W, ad, 0x03, 6), x = s16((b[0] << 8) | b[1]), z = s16((b[2] << 8) | b[3]), y = s16((b[4] << 8) | b[5]), L = LSB[gain];
        fillEvent(e, 2, x / L[0] * 100, y / L[0] * 100, z / L[1] * 100);
        return 1;
      };
      return o;
    }
    // ---- QMC5883LCompass (MPrograms, 1.2): init() sets continuous, 200 Hz, ±8 G, 512 samples; azimuth from atan2(Y, X) ----
    function QMC5883LCompass() {
      const o = {}, W = wire0; let ad = 0x0d, raw = [0, 0, 0], decl = 0, ofs = [0, 0, 0], sc = [1, 1, 1];
      const cal = () => raw.map((v, k) => (v - ofs[k]) * sc[k]);
      o.setADDR = function* (a) { ad = a & 127; };
      o.init = function* () { if ((yield* i2cWrite(W, ad, [0x0b, 0x01])) !== 0) warn(`no QMC5883L answers at 0x${ad.toString(16).toUpperCase()} (an old GY-271 with an HMC5883L answers at 0x1E: use Adafruit_HMC5883_U)`); yield* i2cWrite(W, ad, [0x09, 0x1d]); };
      o.setMode = function* (m, odr, rng, osr) { yield* i2cWrite(W, ad, [0x09, (m | odr | rng | osr) & 255]); };
      o.setReset = function* () { yield* i2cWrite(W, ad, [0x0a, 0x80]); };
      o.setMagneticDeclination = function* (deg, min) { decl = deg + (min || 0) / 60; };
      o.setCalibrationOffsets = function* (x, y, z) { ofs = [x, y, z]; };
      o.setCalibrationScales = function* (x, y, z) { sc = [x, y, z]; };
      o.setCalibration = function* (x0, x1, y0, y1, z0, z1) { ofs = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]; const d = [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], avg = (d[0] + d[1] + d[2]) / 3; sc = d.map(v => (v ? avg / v : 1)); };
      o.clearCalibration = function* () { ofs = [0, 0, 0]; sc = [1, 1, 1]; };
      o.setSmoothing = function* () {};
      o.read = function* () { const b = yield* regN(W, ad, 0x00, 6); raw = [0, 1, 2].map(k => s16(b[2 * k] | (b[2 * k + 1] << 8))); };
      o.getX = function* () { return Math.trunc(cal()[0]); }; o.getY = function* () { return Math.trunc(cal()[1]); }; o.getZ = function* () { return Math.trunc(cal()[2]); };
      o.getAzimuth = function* () { const c = cal(); let a = Math.atan2(c[1], c[0]) * 180 / Math.PI + decl; a = Math.trunc(a); return a < 0 ? 360 + a : a; };
      o.getBearing = function* (az) { return Math.trunc(((az + 11.25) / 22.5)) % 16; };
      o.getDirection = function* (arr, az) { const b = Math.trunc(((az + 11.25) / 22.5)) % 16, N = ["  N", "NNE", " NE", "ENE", "  E", "ESE", " SE", "SSE", "  S", "SSW", " SW", "WSW", "  W", "WNW", " NW", "NNW"][b]; for (let i = 0; i < 3; i++) arr[i] = N.charCodeAt(i); };
      return o;
    }
    // ---- Adafruit_LSM6DSOX (Adafruit_LSM6DS 4.7): begin_I2C() checks WHO_AM_I, resets, then 104 Hz, ±4 g, ±2000 °/s ----
    function Adafruit_LSM6DSOX() {
      const o = {}; let W = wire0, ad = 0x6a;
      const XS = [0.061, 0.488, 0.122, 0.244];
      const rmw = function* (r, mask, sh, v) { const b = yield* reg8(W, ad, r); yield* i2cWrite(W, ad, [r, (b & ~(mask << sh)) | ((v & mask) << sh)]); };
      o.begin_I2C = function* (a, w) {
        ad = a === undefined ? 0x6a : a & 127; W = wireOf(w);
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no LSM6DSO answers at 0x${ad.toString(16).toUpperCase()} (Pololu's carrier is 0x6B: begin_I2C(0x6B); 0x6A with SA0 low)`); return 0; }
        const id = yield* reg8(W, ad, 0x0f);
        if (id !== 0x6c) { warn(`the chip at 0x${ad.toString(16).toUpperCase()} says WHO_AM_I = 0x${id.toString(16).toUpperCase()}, not 0x6C`); return 0; }
        yield* i2cWrite(W, ad, [0x12, 0x01]); yield* pause(0.01);
        yield* i2cWrite(W, ad, [0x12, 0x44]);
        yield* i2cWrite(W, ad, [0x10, 0x48]); yield* i2cWrite(W, ad, [0x11, 0x4c]);
        yield* pause(0.01);
        return 1;
      };
      o.setAccelRange = function* (r) { yield* rmw(0x10, 3, 2, r); };
      o.getAccelRange = function* () { return ((yield* reg8(W, ad, 0x10)) >> 2) & 3; };
      o.setGyroRange = function* (r) { yield* rmw(0x11, 15, 0, r); };
      o.getGyroRange = function* () { return (yield* reg8(W, ad, 0x11)) & 0x0e; };
      o.setAccelDataRate = function* (r) { yield* rmw(0x10, 15, 4, r); };
      o.getAccelDataRate = function* () { return (yield* reg8(W, ad, 0x10)) >> 4; };
      o.setGyroDataRate = function* (r) { yield* rmw(0x11, 15, 4, r); };
      o.getGyroDataRate = function* () { return (yield* reg8(W, ad, 0x11)) >> 4; };
      o.getEvent = function* (a, g, t) {
        const c1 = yield* reg8(W, ad, 0x10), c2 = yield* reg8(W, ad, 0x11), b = yield* regN(W, ad, 0x20, 14), w = k => s16(b[2 * k] | (b[2 * k + 1] << 8));
        const xs = XS[(c1 >> 2) & 3] / 1000 * G0, gs = (c2 & 2 ? 4.375 : [8.75, 17.5, 35, 70][(c2 >> 2) & 3]) / 1000 * DPS2RAD;
        fillEvent(a, 1, w(4) * xs, w(5) * xs, w(6) * xs);
        fillEvent(g, 4, w(1) * gs, w(2) * gs, w(3) * gs);
        fillEvent(t, 13, w(0) / 256 + 25, 0, 0);
        return 1;
      };
      return o;
    }
    // ---- Adafruit_BNO055 (1.6): begin() waits for the chip (a second if it is not up yet), resets it and sets the mode ----
    function Adafruit_BNO055(a) {
      const o = {}; let W = wireOf(a && a[2]), ad = a && a.length > 1 ? a[1] & 127 : 0x28, md = 0x0c;
      const wr = function* (r, v) { return yield* i2cWrite(W, ad, [r, v]); };
      const id = function* () { return (yield* i2cWrite(W, ad, [0x00])) === 0 ? (yield* i2cRead(W, ad, 1))[0] : -1; };
      o.begin = function* (mode) {
        md = mode === undefined ? 0x0c : mode & 15;
        if ((yield* id()) !== 0xa0) { yield* pause(1); if ((yield* id()) !== 0xa0) { warn(`no BNO055 answers at 0x${ad.toString(16).toUpperCase()} (ADR low or open 0x28, high 0x29; PS0 and PS1 low)`); return 0; } }
        yield* wr(0x3d, 0); yield* pause(0.03);
        yield* wr(0x3f, 0x20); yield* pause(0.03);
        for (let n = 0; n < 200 && (yield* id()) !== 0xa0; n++) yield* pause(0.01);
        yield* pause(0.05);
        yield* wr(0x3e, 0); yield* pause(0.01); yield* wr(0x07, 0); yield* wr(0x3f, 0); yield* pause(0.01);
        yield* wr(0x3d, md); yield* pause(0.02);
        return 1;
      };
      o.setMode = function* (m) { md = m & 15; yield* wr(0x3d, md); yield* pause(0.03); };
      o.getMode = function* () { return (yield* reg8(W, ad, 0x3d)) & 15; };
      o.setExtCrystalUse = function* (on) { const was = md; yield* wr(0x3d, 0); yield* pause(0.025); yield* wr(0x07, 0); yield* wr(0x3f, on ? 0x80 : 0); yield* pause(0.01); yield* wr(0x3d, was); yield* pause(0.02); };
      o.getTemp = function* () { return (yield* reg8(W, ad, 0x34)) << 24 >> 24; };
      o.isFullyCalibrated = function* () { const c = yield* reg8(W, ad, 0x35); return md === 0x08 ? ((c & 0x3c) === 0x3c ? 1 : 0) : c === 0xff ? 1 : 0; };
      o.enterSuspendMode = function* () { const was = md; yield* wr(0x3d, 0); yield* pause(0.025); yield* wr(0x3e, 2); yield* wr(0x3d, was); };
      o.enterNormalMode = function* () { const was = md; yield* wr(0x3d, 0); yield* pause(0.025); yield* wr(0x3e, 0); yield* wr(0x3d, was); };
      const vec = function* (r) { const b = yield* regN(W, ad, r, 6); return [0, 1, 2].map(k => s16(b[2 * k] | (b[2 * k + 1] << 8))); };
      // getEvent(&e): the Euler angles; getEvent(&e, Adafruit_BNO055::VECTOR_…): that vector (gyroscope in rad/s)
      o.getEvent = function* (e, type) {
        if (type === undefined || type === 0x1a) { const v = yield* vec(0x1a); fillEvent(e, 3, v[0] / 16, v[1] / 16, v[2] / 16); return 1; }
        const v = yield* vec(type);
        if (type === 0x08 || type === 0x28 || type === 0x2e) fillEvent(e, type === 0x08 ? 1 : type === 0x28 ? 10 : 9, v[0] / 100, v[1] / 100, v[2] / 100);
        else if (type === 0x0e) fillEvent(e, 2, v[0] / 16, v[1] / 16, v[2] / 16);
        else if (type === 0x14) fillEvent(e, 4, v[0] / 16 * DPS2RAD, v[1] / 16 * DPS2RAD, v[2] / 16 * DPS2RAD);
        else fillEvent(e, 3, v[0] / 16, v[1] / 16, v[2] / 16);
        return 1;
      };
      return o;
    }

    // ---- IRremote (4.4): the receiver, on a pin an infrared receiver's output is wired to ----
    // The real library samples the pin every 50 µs from a timer and decodes when a gap of 8 ms ends a frame;
    // here the pin's edges are timed as they come. A frame stays until resume(), as the real one's does
    function IRrecv(a) {
      const o = {}, GAP = 8e-3, D = o.decodedIRData = { m_protocol: 0, m_address: 0, m_command: 0, m_extra: 0, m_decodedRawData: 0, m_numberOfBits: 0, m_flags: 0 };
      let k = null, on = false, buf = [], stopped = false, lastEdge = -1, prev = null, prevEnd = -1, done = false, legacy = a && a.length ? a[0] : null, said = false;
      const NAMES = { 0: "UNKNOWN", 8: "NEC", 19: "Samsung", 23: "Sony" };
      const tap = (lv, t) => {
        if (!stopped) {
          if (!buf.length) { if (!lv && (lastEdge < 0 || t - lastEdge >= GAP)) buf.push(t); }
          else if (!lv && t - lastEdge >= GAP) stopped = true;   // the next frame came before this one was read
          else if (buf.length < 200) buf.push(t);
        }
        lastEdge = t;
      };
      const listen = function* (p) {
        if (p !== undefined && p !== null) { if (k) ctx.listen(k, null); k = ctx.pin(p); }
        if (!k) throw ctx.err("IrReceiver.begin(pin) needs the pin the receiver's output is on");
        yield* sync(); ctx.listen(k, tap); on = true; buf = []; stopped = false; done = false; lastEdge = -1; wait(K.call);
      };
      o.begin = function* (p) { yield* listen(p); };
      o.setReceivePin = function* (p) { if (k && on) ctx.listen(k, null); k = ctx.pin(p); if (on) ctx.listen(k, tap); };
      o.enableIRIn = o.start = function* () { yield* listen(legacy); };
      o.disableIRIn = o.stop = o.end = function* () { if (k) ctx.listen(k, null); on = false; };
      o.resume = function* () { buf = []; stopped = false; done = false; wait(K.call); };
      o.blink13 = function* () {};
      const near = (v, us) => v > us * 0.72e-6 && v < us * 1.28e-6;
      const rev = (v, n) => { let r = 0; for (let i = 0; i < n; i++) if ((v >>> i) & 1) r |= 1 << (n - 1 - i); return r >>> 0; };
      // the marks and the spaces between the edges (seconds), from the first mark
      function parse() {
        const d = []; for (let i = 0; i + 1 < buf.length; i++) d.push(buf[i + 1] - buf[i]);
        const set = (proto, addr, cmd, raw, bits, flags) => {
          const rep = !(flags & 1) && prev && prev.proto === proto && prev.addr === addr && prev.cmd === cmd && buf[0] - prevEnd < 0.1 ? 2 | 1 : 0;
          Object.assign(D, { m_protocol: proto, m_address: addr, m_command: cmd, m_extra: 0, m_decodedRawData: raw >>> 0, m_numberOfBits: bits, m_flags: flags | (rep ? 1 : 0) });
          if (proto) prev = { proto, addr, cmd };
          prevEnd = buf[buf.length - 1];
        };
        // pulse distance bits (NEC, Samsung): 560 µs marks, the space says 0 or 1; low bit first
        const dist = n => { if (d.length < 2 + 2 * n + 1) return null; let v = 0; for (let i = 0; i < n; i++) { const m = d[2 + 2 * i], s = d[3 + 2 * i]; if (!(m > 300e-6 && m < 900e-6)) return null; if (near(s, 1690)) v += 2 ** i; else if (!near(s, 560) && !(s > 300e-6 && s < 800e-6)) return null; } return v; };
        if (d.length >= 3 && near(d[0], 9000) && near(d[1], 2250) && d.length === 3) { if (prev && prev.proto === 8) return set(8, prev.addr, prev.cmd, 0, 0, 1); return set(8, 0, 0, 0, 0, 1); }
        if (d.length >= 67 && near(d[0], 9000) && near(d[1], 4500)) {
          const v = dist(32);
          if (v !== null) { const b = [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; return set(8, b[1] === (~b[0] & 255) ? b[0] : b[0] | (b[1] << 8), b[2], v, 32, b[3] === (~b[2] & 255) ? 0 : 4); }
        }
        if (d.length >= 67 && near(d[0], 4500) && near(d[1], 4500)) {
          const v = dist(32);
          if (v !== null) { const b2 = (v >>> 16) & 255, b3 = (v >>> 24) & 255; return set(19, v & 0xffff, b3 === (~b2 & 255) ? b2 : (v >>> 16) & 0xffff, v, 32, 0); }
        }
        if (d.length >= 25 && near(d[0], 2400) && near(d[1], 600)) {
          const n = (d.length - 1) >> 1; let v = 0, ok = n === 12 || n === 15 || n === 20;
          for (let i = 0; ok && i < n; i++) { const m = d[2 + 2 * i]; if (near(m, 1200)) v += 2 ** i; else if (!near(m, 600)) ok = false; }
          if (ok) return set(23, Math.floor(v / 128), v & 127, v, n, 0);
        }
        // not a protocol the simulation decodes: a hash of the timings, as the real library gives
        let h = 2166136261; for (let i = 2; i + 2 < d.length; i++) { const c = d[i] * 0.8 > d[i + 2] ? 0 : d[i] < d[i + 2] * 0.8 ? 2 : 1; h = (Math.imul(h, 16777619) ^ c) >>> 0; }
        set(0, 0, 0, h, d.length + 2, 0);
      }
      o.decode = function* (res) {
        yield* sync(); wait(K.call);
        if (!on) { if (!said) { said = true; warn(legacy !== null ? "IRrecv.decode() before enableIRIn(): nothing is received" : "IrReceiver.decode() before IrReceiver.begin(pin): nothing is received"); } return 0; }
        if (!stopped && buf.length > 1 && !(buf.length & 1) && $.t - buf[buf.length - 1] >= GAP) stopped = true;
        if (!stopped) return 0;
        if (!done) { parse(); done = true; }
        if (res) {
          const rep = D.m_protocol === 8 && !D.m_numberOfBits;
          Object.assign(res, { m_decode_type: D.m_protocol, m_address: D.m_address, m_command: D.m_command, m_bits: D.m_numberOfBits, m_isRepeat: D.m_flags & 1 ? 1 : 0, m_rawlen: buf.length, m_overflow: 0,
            m_value: rep ? 0xFFFFFFFF : D.m_protocol ? rev(D.m_decodedRawData, D.m_numberOfBits) : D.m_decodedRawData });
        }
        return 1;
      };
      o.isIdle = function* () { yield* sync(); return !buf.length || stopped ? 1 : 0; };
      o.available = function* () { yield* sync(); return stopped || (buf.length > 1 && !(buf.length & 1) && $.t - buf[buf.length - 1] >= GAP) ? 1 : 0; };
      o.getProtocolString = function* () { return NAMES[D.m_protocol] || "UNKNOWN"; };
      const hex = v => "0x" + (v >>> 0).toString(16).toUpperCase();
      const line = () => (!D.m_protocol ? `Protocol=UNKNOWN Hash=${hex(D.m_decodedRawData)} ${D.m_numberOfBits >> 1} bits (incl. gap and start) received`
        : `Protocol=${NAMES[D.m_protocol]} Address=${hex(D.m_address)}, Command=${hex(D.m_command)}` + (D.m_flags & 1 ? ", Repeat" : "") + (D.m_flags & 4 ? ", Parity fail" : "") + (D.m_numberOfBits ? `, Raw-Data=${hex(D.m_decodedRawData)}, ${D.m_numberOfBits} bits, LSB first` : ""));
      const say = s => { $.ser.p(s + "\r\n"); wait(s.length * 2e-6); };
      o.printIRResultShort = function* () { say(line()); };
      o.printIRResultMinimal = function* () { $.ser.p(`${{ 8: "N", 19: "S", 23: "Y" }[D.m_protocol] || "?"} A=${hex(D.m_address)} C=${hex(D.m_command)}${D.m_flags & 1 ? " R" : ""}`); };
      o.printIRSendUsage = function* () { if (D.m_protocol && !(D.m_flags & 1)) say(`Send with: IrSender.send${NAMES[D.m_protocol]}(${hex(D.m_address)}, ${hex(D.m_command)}, <numberOfRepeats>);`); };
      o.printIRResultRawFormatted = function* () { say(`rawData[${buf.length}]:`); const d = []; for (let i = 0; i + 1 < buf.length; i++) d.push((i & 1 ? " -" : " +") + Math.round((buf[i + 1] - buf[i]) * 1e6 / 50) * 50); for (let i = 0; i < d.length; i += 16) say(d.slice(i, i + 16).join(",")); };
      return o;
    }
    const irReceiver = IRrecv([]);

    // ---- ACS712: Rob Tillaart's library (0.3) and rkoptev's, both plain analogRead() with arithmetic ----
    // The loops are the libraries' own: they sample for a mains period by micros(), so how many samples a
    // period holds follows the board's converter (about 170 on an UNO at 50 Hz)
    function ACS712(a) {
      const o = {}, us = () => $.t * 1e6, rd = function* () { return yield* $.analogRead(pin); }, f32 = Math.fround;
      const old = a.length >= 1 && a[0] >= 0x7100 && a[0] <= 0x7130;
      if (!a.length) throw ctx.err("ACS712 needs its pin: ACS712 ACS(A0, 5.0, 1023, 185); (or ACS712 sensor(ACS712_05B, A0); with the other library of this name)");
      const pin = old ? a[1] : a[0];
      if (old && a.length < 2) throw ctx.err("ACS712 sensor(ACS712_05B, A0): the pin is missing");
      // rkoptev's
      let zero = 512, sens = old ? (a[0] === 0x7120 ? 0.100 : a[0] === 0x7130 ? 0.066 : 0.185) : 0.185;
      o.calibrate = function* () { let acc = 0; for (let i = 0; i < 10; i++) acc = (acc + (yield* rd())) & 0xffff; zero = Math.trunc(acc / 10); return zero; };
      o.setZeroPoint = function* (z) { zero = z | 0; };
      o.setSensitivity = function* (s) { sens = +s; };
      o.getCurrentDC = function* () { let acc = 0; for (let i = 0; i < 10; i++) acc += (yield* rd()) - zero; acc = (acc << 16) >> 16; return f32(acc / 10.0 / 1023.0 * 5.0 / sens); };
      o.getCurrentAC = function* (fr) { const period = Math.trunc(1e6 / (fr || 50)), t0 = us(); let sum = 0, n = 0; while (us() - t0 < period) { const i = (yield* rd()) - zero; sum += i * i; n++; } return f32(Math.sqrt(Math.trunc(sum / n)) / 1023.0 * 5.0 / sens); };
      // Rob Tillaart's
      const volts = a.length > 1 && !old ? +a[1] : 5.0, maxADC = a.length > 2 && !old ? a[2] | 0 : 1023;
      let mVperA = a.length > 3 && !old ? +a[3] : 100, mVstep = 1000.0 * volts / maxADC, mAstep = 1000.0 * mVstep / mVperA, mid = maxADC >> 1, ff = Math.SQRT1_2, noise = 21, quiet = false, adj = 1.0;
      const read = function* () { let v = yield* rd(); if (quiet) { v += yield* rd(); v += yield* rd(); v = Math.trunc((v + 1) / 3); } return v; };
      const per = fr => Math.round(1e6 / (fr || 50)), cyc = c => (c === undefined || c < 1 ? 1 : c | 0);
      o.mA_peak2peak = function* (fr, cycles) {
        const period = per(fr), n = cyc(cycles); let sum = 0;
        for (let i = 0; i < n; i++) { let mn = yield* rd(), mx = mn; const t0 = us(); while (us() - t0 < period) { const v = yield* read(); if (v < mn) mn = v; else if (v > mx) mx = v; } sum += mx - mn; }
        return f32(sum * mAstep / n);
      };
      o.mA_AC = function* (fr, cycles) {
        const period = per(fr), n = cyc(cycles), zl = Math.round(noise / mVstep); let sum = 0;
        for (let i = 0; i < n; i++) {
          let samples = 0, zeros = 0, mn = yield* rd(), mx = mn; const t0 = us();
          while (us() - t0 < period) { samples++; const v = yield* read(); if (v < mn) mn = v; else if (v > mx) mx = v; if (Math.abs(v - mid) <= zl) zeros++; }
          // the library's own form factor correction: the part of the period the current is not zero
          sum += (mx - mn) * (zeros > samples * 0.025 ? Math.sqrt(1.0 - zeros / samples) * ff : ff);
        }
        return f32(0.5 * sum * mAstep / n);
      };
      o.mA_AC_sampling = function* (fr, cycles) {
        const period = per(fr), n = cyc(cycles); let sum = 0;
        for (let i = 0; i < n; i++) { let samples = 0, sq = 0; const t0 = us(); while (us() - t0 < period) { samples++; const c = (yield* read()) - mid; sq += c * c; } sum += Math.sqrt(sq / samples); }
        return f32(sum * mAstep / n);
      };
      o.mA_DC = function* (samples) { const n = cyc(samples); let sum = 0; for (let i = 0; i < n; i++) sum += yield* read(); return f32((sum / n - mid) * mAstep); };
      o.autoMidPoint = function* (fr, cycles) {
        const two = Math.round(2e6 / (fr || 50)), n = cyc(cycles); let total = 0;
        for (let i = 0; i < n; i++) { let sub = 0, samples = 0; const t0 = us(); while (us() - t0 < two) { sub += yield* rd(); samples++; } total += Math.trunc(sub / samples); }
        mid = Math.trunc((total + (n >> 1)) / n); return mid;
      };
      o.autoMidPointDC = function* (cycles) { const n = cyc(cycles); let total = 0; for (let i = 0; i < n; i++) total += yield* rd(); mid = Math.trunc(total / n); return mid; };
      o.setMidPoint = function* (m) { if (m <= maxADC) mid = m | 0; return mid; };
      o.getMidPoint = function* () { return mid; };
      o.incMidPoint = function* () { if (mid + 1 <= maxADC) mid++; return mid; };
      o.decMidPoint = function* () { if (mid > 0) mid--; return mid; };
      o.resetMidPoint = function* () { mid = maxADC >> 1; return mid; };
      o.setFormFactor = function* (v) { ff = v === undefined ? Math.SQRT1_2 : +v; };
      o.getFormFactor = function* () { return f32(ff); };
      o.setNoisemV = function* (v) { noise = v === undefined ? 21 : v & 255; };
      o.getNoisemV = function* () { return noise; };
      o.mVNoiseLevel = function* (fr, cycles) { return f32(0.5 * (yield* o.mA_peak2peak(fr, cycles)) * mVperA * 0.001); };
      o.suppressNoise = function* (f) { quiet = !!f; };
      o.setmVperAmp = function* (v) { mVperA = +v; mAstep = 1000.0 * mVstep / mVperA; };
      o.getmVperAmp = function* () { return f32(mVperA); };
      o.getmAPerStep = function* () { return f32(mAstep); };
      o.getAmperePerStep = function* () { return f32(mAstep * 0.001); };
      o.getMinimum = function* (ms) { let mn = yield* rd(); const t0 = us(), d = (ms === undefined ? 20 : ms) * 1000; while (us() - t0 < d) { const v = yield* rd(); if (v < mn) mn = v; } return mn; };
      o.getMaximum = function* (ms) { let mx = yield* rd(); const t0 = us(), d = (ms === undefined ? 20 : ms) * 1000; while (us() - t0 < d) { const v = yield* rd(); if (v > mx) mx = v; } return mx; };
      // the library's way: the lowest and highest over one slow period, then ten rises through the upper quarter
      o.detectFrequency = function* (minimal) {
        let mn = yield* rd(), mx = mn; const span = Math.round(1e6 / (minimal || 40)), t0 = us();
        while (us() - t0 < span) { const v = yield* rd(); if (v < mn) mn = v; if (v > mx) mx = v; }
        if (mx - mn < 4) return 0;
        const q1 = (3 * mn + mx) / 4, q3 = (mn + 3 * mx) / 4, limit = us() + 12 * span; let t1 = 0, n = -1;
        while (n < 10 && us() < limit) {
          while ((yield* rd()) > q1) if (us() > limit) return 0;
          while ((yield* rd()) <= q3) if (us() > limit) return 0;
          if (n < 0) t1 = us(); n++;
        }
        return n > 0 ? f32(adj * 1e6 * n / (us() - t1)) : 0;
      };
      o.setMicrosAdjust = function* (v) { adj = v === undefined ? 1.0 : +v; };
      o.getMicrosAdjust = function* () { return f32(adj); };
      return o;
    }

    // ---- Stepper (Arduino's own) and AccelStepper (Mike McCauley's, 1.64): the libraries' own step
    // tables and arithmetic, the pins written one by one as they do ----
    function Stepper(a) {
      const o = {}, n = a.length - 1;
      if (n !== 2 && n !== 4 && n !== 5) throw ctx.err("Stepper needs the steps of one turn and its pins: Stepper motor(2048, 8, 10, 9, 11); (two pins, four or five)");
      if (n === 5) throw ctx.err("Stepper with five pins (a five-phase motor) is not in the simulation: four pins drive a 28BYJ-48 or a two-coil motor");
      const steps = a[0] | 0, pins = a.slice(1);
      if (steps <= 0) throw ctx.err("Stepper: the steps of one turn must be more than 0 (2048 for a 28BYJ-48, 200 for most others)");
      let delay = 0, num = 0, dir = 0, last = 0, ready = false;
      const T4 = [[1, 0, 1, 0], [0, 1, 1, 0], [0, 1, 0, 1], [1, 0, 0, 1]], T2 = [[0, 1], [1, 1], [1, 0], [0, 0]];
      const init = function* () { if (ready) return; ready = true; for (const p of pins) yield* $.pinMode(p, 1); };
      o.setSpeed = function* (rpm) {
        yield* init();
        if (!(rpm > 0)) throw ctx.err("Stepper.setSpeed(): the speed in turns a minute must be more than 0");
        delay = Math.trunc(60e6 / steps / Math.trunc(rpm));
        if (!isFinite(delay)) throw ctx.err("Stepper.setSpeed() takes whole turns a minute: setSpeed(0.5) is 0 on the real board, which divides by zero");
      };
      o.step = function* (count) {
        yield* init();
        let left = Math.abs(count | 0);
        if (count > 0) dir = 1; if (count < 0) dir = 0;
        while (left > 0) {
          const wait = last + delay - $.t * 1e6;
          if (wait > 0) yield* $.delayMicroseconds(wait);
          last = $.t * 1e6;
          if (dir) { num++; if (num === steps) num = 0; } else { if (num === 0) num = steps; num--; }
          left--;
          const row = (n === 4 ? T4 : T2)[num % 4];
          for (let i = 0; i < n; i++) yield* $.digitalWrite(pins[i], row[i]);
        }
      };
      o.version = function* () { return 5; };
      return o;
    }
    function AccelStepper(a) {
      const o = {}, itf = a.length ? a[0] | 0 : 4, dflt = [2, 3, 4, 5];
      if (![1, 2, 3, 4, 6, 8].includes(itf)) throw ctx.err("AccelStepper: the first argument is the kind of driver: AccelStepper::DRIVER (1: STEP and DIR pins), AccelStepper::FULL4WIRE (4) or AccelStepper::HALF4WIRE (8)");
      if (itf === 3 || itf === 6) throw ctx.err("AccelStepper with three wires (FULL3WIRE, HALF3WIRE: a disk-drive spindle motor) is not in the simulation");
      const np = itf === 4 || itf === 8 ? 4 : 2, pin = [0, 1, 2, 3].map(i => (a[i + 1] !== undefined ? a[i + 1] : dflt[i])), inv = [0, 0, 0, 0], auto = a[5] === undefined ? true : !!a[5];
      let cur = 0, target = 0, speed = 0, maxSpeed = 0, accel = 0, interval = 0, last = 0, minPulse = 1, enPin = 0xff, enInv = 0, nn = 0, c0 = 0, cn = 0, cmin = 1, dir = 0, ready = false;
      // what the call costs the board: its float arithmetic (an AVR has no FPU: a step with a ramp takes about 150 µs)
      const cost = (poll, step) => { $.t += avr ? (step ? 150e-6 : poll ? 12e-6 : 2e-6) : step ? 6e-6 : 1e-6; };
      const setPins = function* (mask) { for (let i = 0; i < np; i++) yield* $.digitalWrite(pin[i], ((mask >> i) & 1) ^ inv[i]); };
      const enable = function* () { for (let i = 0; i < np; i++) yield* $.pinMode(pin[i], 1); if (enPin !== 0xff) { yield* $.pinMode(enPin, 1); yield* $.digitalWrite(enPin, 1 ^ enInv); } };
      const init = function* () { if (ready) return; ready = true; if (auto) yield* enable(); };
      const S4 = [0b0101, 0b0110, 0b1010, 0b1001], S8 = [0b0001, 0b0101, 0b0100, 0b0110, 0b0010, 0b1010, 0b1000, 0b1001], S2 = [0b10, 0b11, 0b01, 0b00];
      const step = function* (s) {
        if (itf === 1) { yield* setPins(dir ? 0b10 : 0b00); yield* setPins(dir ? 0b11 : 0b01); yield* $.delayMicroseconds(minPulse); yield* setPins(dir ? 0b10 : 0b00); }
        else if (itf === 4) yield* setPins(S4[s & 3]); else if (itf === 8) yield* setPins(S8[s & 7]); else yield* setPins(S2[s & 3]);
      };
      const toGo = () => target - cur;
      const compute = () => {
        const d = toGo(), stop = Math.trunc(speed * speed / (2 * accel));
        if (d === 0 && stop <= 1) { interval = 0; speed = 0; nn = 0; return; }
        if (d > 0) { if (nn > 0) { if (stop >= d || !dir) nn = -stop; } else if (nn < 0) { if (stop < d && dir) nn = -nn; } }
        else if (d < 0) { if (nn > 0) { if (stop >= -d || dir) nn = -stop; } else if (nn < 0) { if (stop < -d && !dir) nn = -nn; } }
        if (nn === 0) { cn = c0; dir = d > 0 ? 1 : 0; } else { cn = cn - 2 * cn / (4 * nn + 1); cn = Math.max(cn, cmin); }
        nn++; interval = cn; speed = 1e6 / cn; if (!dir) speed = -speed;
      };
      const runSpeed = function* () {
        yield* init(); cost(true);
        if (!interval) return false;
        const now = $.t * 1e6;
        if (now - last < interval) return false;
        cur += dir ? 1 : -1; yield* step(cur); last = now;
        return true;
      };
      const moveTo = p => { p = Math.trunc(p); if (target !== p) { target = p; compute(); } };
      const setAccel = v => { if (v === 0) return; if (v < 0) v = -v; if (accel !== v) { nn = nn * (accel / v); c0 = 0.676 * Math.sqrt(2 / v) * 1e6; accel = v; compute(); } };
      const setMax = v => { if (v < 0) v = -v; if (maxSpeed !== v) { maxSpeed = v; cmin = 1e6 / v; if (nn > 0) { nn = Math.trunc(speed * speed / (2 * accel)); compute(); } } };
      setAccel(1); setMax(1);
      o.moveTo = function* (p) { cost(); moveTo(p); };
      o.move = function* (r) { cost(); moveTo(cur + Math.trunc(r)); };
      o.run = function* () { if (yield* runSpeed()) { cost(false, true); compute(); } return speed !== 0 || toGo() !== 0; };
      o.runSpeed = function* () { return yield* runSpeed(); };
      o.setMaxSpeed = function* (v) { cost(); setMax(+v); };
      o.maxSpeed = function* () { return Math.fround(maxSpeed); };
      o.setAcceleration = function* (v) { cost(); setAccel(+v); };
      o.acceleration = function* () { return Math.fround(accel); };
      o.setSpeed = function* (v) { cost(); v = +v; if (v === speed) return; v = Math.max(-maxSpeed, Math.min(maxSpeed, v)); if (v === 0) interval = 0; else { interval = Math.abs(1e6 / v); dir = v > 0 ? 1 : 0; } speed = v; };
      o.speed = function* () { return Math.fround(speed); };
      o.distanceToGo = function* () { return toGo(); };
      o.targetPosition = function* () { return target; };
      o.currentPosition = function* () { return cur; };
      o.setCurrentPosition = function* (p) { target = cur = Math.trunc(p); nn = 0; interval = 0; speed = 0; };
      o.runToPosition = function* () { while (yield* o.run()) { /* until it is there */ } };
      o.runSpeedToPosition = function* () { if (target === cur) return false; dir = target > cur ? 1 : 0; return yield* runSpeed(); };
      o.runToNewPosition = function* (p) { moveTo(p); yield* o.runToPosition(); };
      o.stop = function* () { if (speed !== 0) { const s = Math.trunc(speed * speed / (2 * accel)) + 1; moveTo(cur + (speed > 0 ? s : -s)); } };
      o.isRunning = function* () { return !(speed === 0 && target === cur); };
      o.disableOutputs = function* () { ready = true; yield* setPins(0); if (enPin !== 0xff) { yield* $.pinMode(enPin, 1); yield* $.digitalWrite(enPin, 0 ^ enInv); } };
      o.enableOutputs = function* () { ready = true; yield* enable(); };
      o.setMinPulseWidth = function* (w) { minPulse = Math.max(0, w | 0); };
      o.setEnablePin = function* (p) { yield* init(); enPin = p === undefined ? 0xff : p; if (enPin !== 0xff) { yield* $.pinMode(enPin, 1); yield* $.digitalWrite(enPin, 1 ^ enInv); } };
      o.setPinsInverted = function* (p1, p2, p3, p4, en) {
        // three arguments: direction, step, enable; five: the four pins, enable
        if (p4 === undefined && en === undefined) { inv[0] = p2 ? 1 : 0; inv[1] = p1 ? 1 : 0; enInv = p3 ? 1 : 0; }
        else { inv[0] = p1 ? 1 : 0; inv[1] = p2 ? 1 : 0; inv[2] = p3 ? 1 : 0; inv[3] = p4 ? 1 : 0; enInv = en ? 1 : 0; }
      };
      return o;
    }

    // Andrea Lombardo's L298N library (2.x), as it is written: forward() and backward() set the two
    // direction pins and write the speed to the enable pin; stop() takes both direction pins low
    function L298N(a) {
      if (a.length !== 2 && a.length !== 3) throw ctx.err("L298N needs its pins: L298N motor(EN, IN1, IN2); or, with the enable jumper left on the module, L298N motor(IN1, IN2);");
      const en = a.length === 3 ? a[0] : -1, in1 = a[a.length - 2], in2 = a[a.length - 1], o = {};
      let pwm = 100, moving = false, can = true, last = 0, dir = -1, ready = false;
      const init = function* () { if (ready) return; ready = true; if (en >= 0) yield* $.pinMode(en, 1); yield* $.pinMode(in1, 1); yield* $.pinMode(in2, 1); };
      const go = function* (x, y, d, v) { yield* init(); yield* $.digitalWrite(in1, x); yield* $.digitalWrite(in2, y); if (en >= 0) yield* $.analogWrite(en, v); dir = d; moving = d !== -1; };
      o.setSpeed = function* (v) { yield* init(); pwm = Math.max(0, Math.min(255, v | 0)); };
      o.getSpeed = function* () { return pwm; };
      o.forward = function* () { yield* go(1, 0, 0, pwm); };
      o.backward = function* () { yield* go(0, 1, 1, pwm); };
      o.stop = function* () { yield* go(0, 0, -1, 255); };
      o.run = function* (d) { if (d === 0) yield* o.forward(); else if (d === 1) yield* o.backward(); else if (d === -1) yield* o.stop(); };
      o.reset = function* () { can = true; };
      const timed = function* (ms, d) {
        const now = Math.floor($.t * 1000);
        if (last === 0 && can) { last = now || 1; yield* o.run(d); }
        if (now - last > ms && can) { yield* o.stop(); last = 0; can = false; }
      };
      o.forwardFor = function* (ms) { yield* timed(ms, 0); };
      o.backwardFor = function* (ms) { yield* timed(ms, 1); };
      o.runFor = function* (ms, d) { yield* timed(ms, d); };
      o.isMoving = function* () { return moving ? 1 : 0; };
      o.getDirection = function* () { return dir; };
      return o;
    }
    // ---- distance and line sensors ----
    // ---- SoftwareSerial (the AVR core's): a serial port on any two pins, 8N1, at the rate begin() sets. Here a port of its own
    // (8 and up) that the circuit plays and reads on those pins as it does a hardware port (sim-digital.js uartSync)
    let swPorts = 0;
    function SoftwareSerial(a) {
      if (a.length < 2) throw ctx.err("SoftwareSerial needs its pins: SoftwareSerial mySerial(RX_PIN, TX_PIN);");
      const n = 8 + swPorts++; if (n > 15) throw ctx.err("more than eight SoftwareSerial ports");
      const sp = $.port(n), o = {};
      sp.name = `SoftwareSerial(${a[0]}, ${a[1]})`; sp.sw = true; sp.rxPin = a[0]; sp.txPin = a[1];
      o.begin = function* (baud) { sp.begin(baud, a[0], a[1]); sp.sw = true; if (avr && baud > 57600) warn(`SoftwareSerial at ${baud} baud: on a 16 MHz AVR it is unreliable over 57600`); };
      o.end = function* () { sp.baud = 0; };
      o.listen = function* () { return true; }; o.isListening = function* () { return true; }; o.stopListening = function* () { return true; }; o.overflow = function* () { return false; };
      o.available = function* () { return sp.available(); }; o.read = function* () { return sp.read(); }; o.peek = function* () { return sp.peek(); };
      o.write = function* (b, len) { return sp.p(typeof b === "string" ? (len !== undefined ? b.slice(0, len) : b) : String.fromCharCode(b & 255)); };
      o.print = function* (x) { return sp.p(x === undefined ? "" : String(x)); }; o.println = function* (x) { return sp.p((x === undefined ? "" : String(x)) + "\r\n"); };
      o.flush = function* () { }; o.setTimeout = function* (ms) { sp.setTimeout(ms); };
      o.readString = function* () { return yield* sp.readString(); }; o.readStringUntil = function* (c) { return yield* sp.readString(c); };
      o.parseInt = function* () { return yield* sp.parseInt(); }; o.parseFloat = function* () { return Math.fround(yield* sp.parseFloat()); };
      o.port = sp;
      return o;
    }
    // ---- TinyGPSPlus 1.0.3 (Mikal Hart): NMEA in a character at a time (encode), $GPRMC/$GNRMC and $GPGGA/$GNGGA taken
    // when their checksum is right; each value valid once a sentence with a fix brought it, updated until read
    function TinyGPSPlus() {
      const o = {}, ms = () => $.t * 1000;
      const item = (extra) => { const v = { valid: false, updated: false, at: 0 }; const it = Object.assign({ isValid: function* () { return v.valid; }, isUpdated: function* () { return v.updated; }, age: function* () { return v.valid ? Math.floor(ms() - v.at) : 0xffffffff; } }, extra(v)); it._v = v; return it; };
      const take = (v, val) => { Object.assign(v, val, { valid: true, updated: true, at: ms() }); };
      const read = (v, f) => { v.updated = false; return f(); };
      o.location = item(v => ({ lat: function* () { return read(v, () => v.lat || 0); }, lng: function* () { return read(v, () => v.lng || 0); } }));
      o.date = item(v => ({ value: function* () { return read(v, () => v.d || 0); }, year: function* () { return read(v, () => (v.d % 100) + 2000); }, month: function* () { return read(v, () => Math.floor(v.d / 100) % 100); }, day: function* () { return read(v, () => Math.floor(v.d / 10000)); } }));
      o.time = item(v => ({ value: function* () { return read(v, () => v.tm || 0); }, hour: function* () { return read(v, () => Math.floor(v.tm / 1000000)); }, minute: function* () { return read(v, () => Math.floor(v.tm / 10000) % 100); }, second: function* () { return read(v, () => Math.floor(v.tm / 100) % 100); }, centisecond: function* () { return read(v, () => v.tm % 100); } }));
      o.speed = item(v => ({ value: function* () { return read(v, () => Math.round((v.kn || 0) * 100)); }, knots: function* () { return read(v, () => v.kn || 0); }, mph: function* () { return read(v, () => (v.kn || 0) * 1.15077945); }, mps: function* () { return read(v, () => (v.kn || 0) * 0.51444444); }, kmph: function* () { return read(v, () => (v.kn || 0) * 1.852); } }));
      o.course = item(v => ({ value: function* () { return read(v, () => Math.round((v.deg || 0) * 100)); }, deg: function* () { return read(v, () => v.deg || 0); } }));
      o.altitude = item(v => ({ value: function* () { return read(v, () => Math.round((v.m || 0) * 100)); }, meters: function* () { return read(v, () => v.m || 0); }, miles: function* () { return read(v, () => (v.m || 0) / 1609.344); }, kilometers: function* () { return read(v, () => (v.m || 0) / 1000); }, feet: function* () { return read(v, () => (v.m || 0) * 3.2808399); } }));
      o.satellites = item(v => ({ value: function* () { return read(v, () => v.n || 0); } }));
      o.hdop = item(v => ({ value: function* () { return read(v, () => Math.round((v.h || 0) * 100)); }, hdop: function* () { return read(v, () => v.h || 0); } }));
      let line = "", chars = 0, fixes = 0, good = 0, bad = 0;
      const deg = (s, h) => { if (!s) return null; const x = parseFloat(s), dg = Math.floor(x / 100), r = dg + (x - dg * 100) / 60; return h === "S" || h === "W" ? -r : r; };
      const sentence = body => {
        const f = body.split(","), id = f[0].slice(2);
        if (id === "RMC") {
          const ok = f[2] === "A";
          if (f[1]) take(o.time._v, { tm: Math.round(parseFloat(f[1]) * 100) });
          if (f[9]) take(o.date._v, { d: +f[9] });
          if (ok) { take(o.location._v, { lat: deg(f[3], f[4]), lng: deg(f[5], f[6]) }); if (f[7]) take(o.speed._v, { kn: parseFloat(f[7]) }); if (f[8]) take(o.course._v, { deg: parseFloat(f[8]) }); fixes++; }
        } else if (id === "GGA") {
          const q = +f[6] || 0;
          if (f[1]) take(o.time._v, { tm: Math.round(parseFloat(f[1]) * 100) });
          take(o.satellites._v, { n: +f[7] || 0 }); if (f[8]) take(o.hdop._v, { h: parseFloat(f[8]) });
          if (q > 0) { take(o.location._v, { lat: deg(f[2], f[3]), lng: deg(f[4], f[5]) }); if (f[9]) take(o.altitude._v, { m: parseFloat(f[9]) }); fixes++; }
        } else return false;
        return true;
      };
      o.encode = function* (c) {
        chars++; const ch = String.fromCharCode(c & 255);
        if (ch === "$") { line = ""; return false; }
        if (ch === "\r" || ch === "\n") {
          const l = line; line = ""; const star = l.lastIndexOf("*"); if (star < 0) return false;
          const body = l.slice(0, star); let x = 0; for (const q of body) x ^= q.charCodeAt(0);
          if (parseInt(l.slice(star + 1, star + 3), 16) !== x) { bad++; return false; }
          good++; return sentence(body);
        }
        if (line.length < 120) line += ch;
        return false;
      };
      o.charsProcessed = function* () { return chars; }; o.sentencesWithFix = function* () { return fixes; }; o.failedChecksum = function* () { return bad; }; o.passedChecksum = function* () { return good; };
      return o;
    }
    // ---- TFMPlus 1.5.0 (Bud Ryerson), for the Benewake TFMini-Plus / TFMini-S / TF-Luna serial frames: getData() drops all
    // but the last frame waiting, then looks for 59 59 up to a second; sendCommand() builds 5A Len ID … sum and waits up to a
    // second for the reply of the length its code names. (The frame shifts in a byte at a time: the header reaches the
    // front when the whole frame is in)
    function TFMPlus() {
      const o = {}; let S = null, status = 0; const frame = new Array(10).fill(0), reply = new Array(9).fill(0), version = [0, 0, 0];
      const need = () => { if (!S) throw ctx.err("TFMPlus: call begin(&yourSerial) first"); };
      o.begin = function* (stream) {
        S = stream && stream.port && stream.port.p ? stream.port : stream;
        if (!S || !S.p) throw ctx.err("TFMPlus.begin() takes the serial port the sensor is on: tfmP.begin(&Serial1)");
        $.t += 0.01; yield* sync();
        if (S.available()) { status = 0; return 1; } status = 1; return 0;
      };
      o.getData = function* (dist, flux, temp) {
        need();
        const t0 = $.t;
        while (S.available() > 9) S.read();
        frame.fill(0);
        while (frame[0] !== 0x59 || frame[1] !== 0x59) {
          if (S.available()) { frame[9] = S.read(); for (let i = 0; i < 9; i++) frame[i] = frame[i + 1]; }
          else { if ($.t - t0 > 1) { status = 2; return 0; } $.t += 5e-5; yield* sync(); }
        }
        let sum = 0; for (let i = 0; i < 8; i++) sum += frame[i];
        if ((sum & 255) !== frame[8]) { status = 3; return 0; }
        const s16 = v => (v << 16) >> 16;
        const d = s16(frame[2] + (frame[3] << 8)), f = s16(frame[4] + (frame[5] << 8)); let tp = s16(frame[6] + (frame[7] << 8)); tp = (tp >> 3) - 256;
        if (dist) dist.v = d; if (flux) flux.v = f; if (temp) temp.v = tp;
        status = d === -1 ? 10 : f === -1 ? 11 : d === -4 ? 12 : 0;
        return status === 0 ? 1 : 0;
      };
      o.sendCommand = function* (cmnd, param) {
        need();
        cmnd >>>= 0; param >>>= 0;
        const c = [0x5a, (cmnd >> 8) & 255, (cmnd >> 16) & 255, (cmnd >> 24) & 255, 0, 0, 0, 0], replyLen = cmnd & 255, cmndLen = (cmnd >> 8) & 255;
        if (cmnd === 0x00030606) { c[3] = param & 255; c[4] = (param >> 8) & 255; }
        else if (cmnd === 0x00060808) { c[3] = param & 255; c[4] = (param >> 8) & 255; c[5] = (param >> 16) & 255; c[6] = (param >> 24) & 255; }
        let sum = 0; for (let i = 0; i < cmndLen - 1; i++) sum += c[i]; c[cmndLen - 1] = sum & 255;
        while (S.available()) S.read();
        yield* sync();
        S.p(String.fromCharCode(...c.slice(0, cmndLen)));
        if (replyLen === 0) return 1;
        const t0 = $.t; reply.fill(0);
        while (reply[0] !== 0x5a || reply[1] !== replyLen) {
          if (S.available()) { reply[replyLen] = S.read(); for (let i = 0; i < 8; i++) reply[i] = reply[i + 1]; }
          else { if ($.t - t0 > 1) { status = 4; return 0; } $.t += 5e-5; yield* sync(); }
        }
        sum = 0; for (let i = 0; i < replyLen - 1; i++) sum += reply[i];
        if (reply[replyLen - 1] !== (sum & 255)) { status = 3; return 0; }
        if (cmnd === 0x00010407) { version[0] = reply[5]; version[1] = reply[4]; version[2] = reply[3]; }
        else if ((cmnd === 0x00020405 || cmnd === 0x00100405 || cmnd === 0x00110405) && reply[3] === 1) { status = 6; return 0; }
        status = 0; return 1;
      };
      const NAMES = { 0: "READY", 1: "SERIAL", 2: "HEADER", 3: "CHECKSUM", 4: "TIMEOUT", 5: "PASS", 6: "FAIL", 10: "Signal weak", 11: "Signal saturation", 12: "Ambient light saturation" };
      const hex = b => (b < 16 ? "0" : "") + b.toString(16).toUpperCase();
      o.printStatus = function* () { $.ser.p("Status: " + (NAMES[status] || "OTHER") + "\r\n"); };
      o.printFrame = function* () { yield* o.printStatus(); $.ser.p("Data:" + frame.slice(0, 9).map(b => " " + hex(b)).join("") + "\r\n"); };
      o.printReply = function* () { yield* o.printStatus(); $.ser.p(reply.slice(0, 8).map(b => " " + hex(b)).join("") + "\r\n"); };
      return o;
    }
    // ---- DFRobotDFPlayerMini 1.0.6 (DFRobot): its frames, ACK handshake and waits as in its source. begin(stream) resets the
    // module and waits up to 2 s for "card online"; with ACK on (the default) each command first waits for the last one's ACK
    // (0x41), up to the 500 ms time-out; queries wait for their answer the same way
    function DFRobotDFPlayerMini() {
      const o = {}, snd = [0x7e, 0xff, 6, 0, 1, 0, 0, 0, 0, 0xef], rcv = new Array(10).fill(0);
      let S = null, tmo = 0.5, isSending = false, isAvail = false, hType = 0, hCmd = 0, hPar = 0, ri = 0;
      const sum = b => (-(b.slice(1, 7).reduce((x, y) => x + y, 0))) & 0xffff;
      const msg = (ty, par) => { ri = 0; hType = ty; hPar = par; isAvail = true; return true; };
      const err = (ty, par = 0) => { msg(ty, par); isSending = false; return false; };
      const need = () => { if (!S) throw ctx.err("DFRobotDFPlayerMini: call begin(yourSerial) first"); };
      const parse = () => {
        const c = rcv[3];
        if (c === 0x41) { isSending = false; return; }
        hCmd = c; hPar = (rcv[5] << 8) | rcv[6];
        if (c === 0x3c || c === 0x3d) msg(5, hPar);
        else if (c === 0x3f) { if (hPar & 1) msg(9, hPar); else if (hPar & 2) msg(4, hPar); else if (hPar & 3) msg(10, hPar); }
        else if (c === 0x3a) { if (hPar & 1) msg(7, hPar); else if (hPar & 2) msg(2, hPar); }
        else if (c === 0x3b) { if (hPar & 1) msg(8, hPar); else if (hPar & 2) msg(3, hPar); }
        else if (c === 0x40) msg(6, hPar);
        else if ([0x3e, 0x42, 0x43, 0x44, 0x45, 0x46, 0x47, 0x48, 0x49, 0x4b, 0x4c, 0x4d, 0x4e, 0x4f].includes(c)) msg(11, hPar);
        else err(1);
      };
      function avail() {
        while (S.available()) {
          const b = S.read();
          if (ri === 0) { rcv[0] = b; if (b === 0x7e) ri++; continue; }
          rcv[ri] = b;
          if (ri === 1 && b !== 0xff) return err(1);
          if (ri === 2 && b !== 6) return err(1);
          if (ri === 9) { if (b !== 0xef) return err(1); if (sum(rcv) !== ((rcv[7] << 8) | rcv[8])) return err(1); ri = 0; parse(); return isAvail; }
          ri++;
        }
        return isAvail;
      }
      // (millis() goes on while it waits: the circuit runs, the bytes come in)
      function* waitAvail(dur) {
        const t0 = $.t; dur = dur ? dur / 1000 : tmo;
        while (!avail()) { if ($.t - t0 > dur) return err(0); $.t += 1e-3; yield* sync(); }
        return true;
      }
      function* send(cmd, par = 0) {
        need();
        snd[3] = cmd; snd[5] = (par >> 8) & 255; snd[6] = par & 255; const s = sum(snd); snd[7] = s >> 8; snd[8] = s & 255;
        // (its loop spins on a message already waiting until the ACK comes: here each turn costs 20 µs)
        if (snd[4]) while (isSending) { yield* waitAvail(); $.t += 2e-5; yield* sync(); }
        yield* sync();
        S.p(String.fromCharCode(...snd));
        isSending = !!snd[4];
        if (!snd[4]) { $.t += 0.01; yield* sync(); }
      }
      function* ask(cmd, par = 0, any) { yield* send(cmd, par); if (yield* waitAvail()) { if (any || hType === 11) { isAvail = false; return hPar; } isAvail = false; return -1; } return -1; }
      o.begin = function* (stream, isACK = 1, doReset = 1) {
        S = stream && stream.port && stream.port.p ? stream.port : stream;
        if (!S || !S.p) throw ctx.err("DFRobotDFPlayerMini.begin() takes the serial port the module is on: player.begin(mySerial)");
        snd[4] = isACK ? 1 : 0;
        if (doReset) { yield* send(0x0c); yield* waitAvail(2000); $.t += 0.2; yield* sync(); } else hType = 4;
        isAvail = false;
        return hType === 4 || hType === 9 || !isACK ? 1 : 0;
      };
      o.setTimeOut = function* (ms) { tmo = ms / 1000; };
      o.available = function* () { need(); const r = avail(); yield* sync(); return r ? 1 : 0; };
      o.waitAvailable = function* (ms) { need(); return (yield* waitAvail(ms || 0)) ? 1 : 0; };
      o.readType = function* () { isAvail = false; return hType; };
      o.read = function* () { isAvail = false; return hPar; };
      o.readCommand = function* () { isAvail = false; return hCmd; };
      o.enableACK = function* () { snd[4] = 1; }; o.disableACK = function* () { snd[4] = 0; };
      const cmds = { next: 0x01, previous: 0x02, volumeUp: 0x04, volumeDown: 0x05, sleep: 0x0a, reset: 0x0c, start: 0x0d, pause: 0x0e, stopAdvertise: 0x15, stop: 0x16, randomAll: 0x18 };
      Object.entries(cmds).forEach(([k, c]) => { o[k] = function* () { yield* send(c); }; });
      const one = { play: 0x03, volume: 0x06, EQ: 0x07, loop: 0x08, playMp3Folder: 0x12, advertise: 0x13, loopFolder: 0x17 };
      Object.entries(one).forEach(([k, c]) => { o[k] = function* (x) { yield* send(c, k === "play" && x === undefined ? 1 : x | 0); }; });
      o.outputDevice = function* (dev) { yield* send(0x09, dev); $.t += 0.2; yield* sync(); };
      o.playFolder = function* (f, n) { yield* send(0x0f, ((f & 255) << 8) | (n & 255)); };
      o.outputSetting = function* (en, gain) { yield* send(0x10, ((en ? 1 : 0) << 8) | (gain & 255)); };
      o.playLargeFolder = function* (f, n) { yield* send(0x14, ((f & 15) << 12) | (n & 0xfff)); };
      o.enableLoopAll = function* () { yield* send(0x11, 1); }; o.disableLoopAll = function* () { yield* send(0x11, 0); };
      o.enableLoop = function* () { yield* send(0x19, 0); }; o.disableLoop = function* () { yield* send(0x19, 1); };
      o.enableDAC = function* () { yield* send(0x1a, 0); }; o.disableDAC = function* () { yield* send(0x1a, 1); };
      o.readState = function* () { return yield* ask(0x42); };
      o.readVolume = function* () { return yield* ask(0x43, 0, true); };
      o.readEQ = function* () { return yield* ask(0x44); };
      o.readFileCounts = function* (dev = 2) { return yield* ask({ 1: 0x47, 2: 0x48, 5: 0x49 }[dev] || 0x48); };
      o.readCurrentFileNumber = function* (dev = 2) { return yield* ask({ 1: 0x4b, 2: 0x4c, 5: 0x4d }[dev] || 0x4c); };
      o.readFileCountsInFolder = function* (f) { return yield* ask(0x4e, f); };
      o.readFolderCounts = function* () { return yield* ask(0x4f); };
      return o;
    }
    // NewPing 1.9: a trigger of 10 µs, then the echo's time (µs); 0 when nothing came back within max_cm, or the
    // last echo had not ended (ping too soon). The timer-driven pings (ping_timer) are not in the simulation
    function NewPing(a) {
      if (a.length < 2) throw ctx.err("NewPing needs its pins: NewPing sonar(TRIGGER_PIN, ECHO_PIN, MAX_DISTANCE);");
      const trig = a[0], echo = a[1], RT = 57, o = {};
      let maxCm = Math.min(a.length > 2 ? a[2] | 0 : 500, 500), ready = false;
      const maxEcho = cm => (Math.min(cm > 0 ? cm : maxCm, 500) + 1) * RT;
      const conv = (us, f) => (us ? Math.max(Math.trunc((us + (f >> 1)) / f), 1) : 0);
      o.ping = function* (cm) {
        if (!ready) { ready = true; yield* $.pinMode(trig, 1); if (echo !== trig) yield* $.pinMode(echo, 0); }
        if (echo === trig) yield* $.pinMode(trig, 1);
        yield* $.digitalWrite(trig, 0); yield* $.delayMicroseconds(4); yield* $.digitalWrite(trig, 1); yield* $.delayMicroseconds(10); yield* $.digitalWrite(trig, 0);
        if (echo === trig) yield* $.pinMode(echo, 0);
        if ($.digitalRead(echo)) return 0;
        const lim = maxEcho(cm), us = yield* $.pulseIn(echo, 1, lim + 5800 + lim);
        return us && us <= lim ? us : 0;
      };
      o.ping_cm = function* (cm) { return conv(yield* o.ping(cm), RT); };
      o.ping_in = function* (cm) { return conv(yield* o.ping(cm), 146); };
      o.ping_median = function* (it, cm) {
        let n = it === undefined ? 5 : Math.max(1, it | 0); const us = [];
        for (let i = n; i > 0; i--) { const t0 = $.micros(), last = yield* o.ping(cm); if (last) us.push(last); else n--; if (i > 1) { const dt = $.micros() - t0; if (dt < 29000) yield* $.delay(Math.ceil((29000 - dt) / 1000)); } }
        us.sort((x, y) => x - y);
        return n ? us[n >> 1] : 0;
      };
      o.convert_cm = function* (us) { return conv(us, RT); };
      o.convert_in = function* (us) { return conv(us, 146); };
      o.ping_timer = o.check_timer = o.ping_result = function* () { throw ctx.err("NewPing's timer pings (ping_timer, check_timer) are not in the simulation: use sonar.ping_cm() in loop()"); };
      return o;
    }
    // AMS_AS5048B 1.0.2 (sosandroid): 14-bit registers as (MSB << 6) + (LSB & 0x3F); the sensor counts one way,
    // setClockWise(true) flips it (16383 less the reading); angleR(unit, newVal). Its debug prints on Serial are left out
    function AMS_AS5048B(a) {
      const o = {}, W = wire0; let ad = a && a.length ? a[0] & 127 : 0x40, cw = false, last = 0, avgS = 0, avgC = 0, avgA = 0, loops = 0;
      const alpha = 2 / (5 + 1), RES = 16384;
      const r8 = function* (r) { return yield* reg8(W, ad, r); };
      const r16 = function* (r) { const b = yield* regN(W, ad, r, 2); return ((b[0] << 6) + (b[1] & 0x3f)) & 0xffff; };
      const wr = function* (r, v) { yield* i2cWrite(W, ad, [r, v & 255]); };
      const conv = (u, x) => { const f = x / RES; switch (u) { case 2: return f; case 3: return f * 360; case 4: return f * 2 * Math.PI; case 5: return f * 400; case 6: return f * 60 * 360; case 7: return f * 60 * 60 * 360; case 8: return f * 6400; case 9: return f * 6300; case 10: return f * 6000; default: return x; } };
      o.begin = function* () { if (!W.began) yield* W.begin(); if ((yield* i2cWrite(W, ad, [])) !== 0) warn(`no AS5048B answers at 0x${ad.toString(16).toUpperCase()} (A1 and A2 low: 0x40)`); cw = false; last = 0; yield* r16(0x16); yield* r8(0x15); o.resetMovingAvgExp(); };
      o.toggleDebug = function* () {};
      o.setClockWise = function* (c) { cw = c === undefined ? true : !!c; last = 0; avgA = 0; loops = 0; };
      o.progRegister = function* (v) { yield* wr(0x03, v); };
      o.doProg = function* () { yield* wr(0x03, 0xfd); yield* $.delay(10); yield* wr(0x03, 0x08); yield* $.delay(10); yield* wr(0x03, 0x00); yield* $.delay(10); };
      o.doProgZero = function* () { yield* wr(0x03, 0x01); yield* $.delay(10); yield* wr(0x03, 0x08); yield* $.delay(10); yield* r16(0xfe); yield* $.delay(10); yield* wr(0x03, 0x40); yield* $.delay(10); yield* r16(0xfe); yield* $.delay(10); };
      o.addressRegW = function* (v) { yield* wr(0x15, v); ad = (((v << 2) | (ad & 3)) ^ 0x40) & 127; };
      o.addressRegR = function* () { return yield* r8(0x15); };
      o.zeroRegW = function* (v) { yield* wr(0x16, (v >> 6) & 255); yield* wr(0x17, v & 0x3f); };
      o.setZeroReg = function* () { yield* o.zeroRegW(0); const z = yield* r16(0xfe); yield* o.zeroRegW(z); };
      o.zeroRegR = function* () { return yield* r16(0x16); };
      o.magnitudeR = function* () { return yield* r16(0xfc); };
      o.angleRegR = function* () { return yield* r16(0xfe); };
      o.getAutoGain = function* () { return yield* r8(0xfa); };
      o.getDiagReg = function* () { return yield* r8(0xfb); };
      o.diagR = o.getDiagReg;
      o.angleR = function* (u, nv) { if (nv === undefined || nv) { const r = yield* r16(0xfe); last = cw ? 16383 - r : r; } return conv(u === undefined ? 1 : u, last); };
      o.updateMovingAvgExp = function* () {
        const an = yield* o.angleR(4, true);
        if (loops < 1) { avgS += Math.sin(an); avgC += Math.cos(an); loops++; }
        else { avgS += alpha * (Math.sin(an) - avgS); avgC += alpha * (Math.cos(an) - avgC); let x = Math.atan2(avgS, avgC); if (x < 0) x += 2 * Math.PI; avgA = x / (2 * Math.PI) * RES; }
      };
      o.getMovingAvgExp = function* (u) { return conv(u === undefined ? 1 : u, avgA); };
      o.resetMovingAvgExp = function* () { avgA = 0; loops = 0; avgS = 0; avgC = 0; };
      return o;
    }
    // Adafruit_MPR121 1.1: begin() resets the chip (0x80 = 0x63), checks CONFIG2 reads 0x24, sets thresholds and
    // filters, 16 µA, 0.5 µs, 1 ms, and starts 12 electrodes (ECR 0x8C); writeRegister() stops it around a write
    function Adafruit_MPR121() {
      const o = {}; let W = wire0, ad = 0x5a;
      const raw8 = function* (r) { return yield* reg8(W, ad, r); };
      const raw16 = function* (r) { const b = yield* regN(W, ad, r, 2); return b[0] | (b[1] << 8); };
      const put = function* (r, v) { yield* i2cWrite(W, ad, [r, v & 255]); };
      o.writeRegister = function* (r, v) {
        const stop = !(r === 0x5e || (r >= 0x73 && r <= 0x7a)), ecr = yield* raw8(0x5e);
        if (stop) yield* put(0x5e, 0); yield* put(r, v); if (stop) yield* put(0x5e, ecr);
      };
      o.readRegister8 = function* (r) { return yield* raw8(r); };
      o.readRegister16 = function* (r) { return yield* raw16(r); };
      o.setThresholds = function* (t, rl) { for (let i = 0; i < 12; i++) { yield* o.writeRegister(0x41 + 2 * i, t); yield* o.writeRegister(0x42 + 2 * i, rl); } };
      o.setThreshholds = o.setThresholds;
      o.setAutoconfig = function* (on) { if (on) { yield* o.writeRegister(0x7b, 0x0b); yield* o.writeRegister(0x7d, 200); yield* o.writeRegister(0x7f, 180); yield* o.writeRegister(0x7e, 130); } else yield* o.writeRegister(0x7b, 0x0a); };
      o.begin = function* (a, w, tt, rt, auto) {
        ad = a === undefined ? 0x5a : a & 127; W = wireOf(w);
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no MPR121 answers at 0x${ad.toString(16).toUpperCase()} (ADDR to ground 0x5A, 3.3 V 0x5B, SDA 0x5C, SCL 0x5D)`); return 0; }
        yield* o.writeRegister(0x80, 0x63); yield* $.delay(1);
        yield* o.writeRegister(0x5e, 0);
        if ((yield* raw8(0x5d)) !== 0x24) return 0;
        yield* o.setThresholds(tt === undefined ? 12 : tt, rt === undefined ? 6 : rt);
        for (const [r, v] of [[0x2b, 1], [0x2c, 1], [0x2d, 0x0e], [0x2e, 0], [0x2f, 1], [0x30, 5], [0x31, 1], [0x32, 0], [0x33, 0], [0x34, 0], [0x35, 0], [0x5b, 0], [0x5c, 0x10], [0x5d, 0x20]]) yield* o.writeRegister(r, v);
        yield* o.setAutoconfig(!!auto);
        yield* o.writeRegister(0x5e, 0x80 + 12);
        return 1;
      };
      o.filteredData = function* (t) { return t > 12 ? 0 : yield* raw16(0x04 + t * 2); };
      o.baselineData = function* (t) { return t > 12 ? 0 : (yield* raw8(0x1e + t)) << 2; };
      o.touched = function* () { return (yield* raw16(0x00)) & 0x0fff; };
      return o;
    }
    // HX711 0.7.5 (Bogdan Necula): read() waits for DOUT low, then shifts three bytes in (SCK high, 1 µs, the bit, SCK low,
    // 1 µs, MSB first) and gives GAIN more pulses (1: A 128, 3: A 64, 2: B 32) for the next reading; the 24 bits are
    // sign-extended. get_value() is the average less OFFSET, get_units() that over SCALE
    function HX711() {
      const o = {};
      let dout = -1, sck = -1, GAIN = 1, OFFSET = 0, SCALE = 1;
      const need = () => { if (dout < 0) throw ctx.err("HX711: call scale.begin(DOUT_PIN, SCK_PIN) first"); };
      o.begin = function* (d, k, g) { dout = d; sck = k; yield* $.pinMode(sck, 1); yield* $.pinMode(dout, 2); yield* o.set_gain(g === undefined ? 128 : g); };
      o.is_ready = function* () { need(); return $.digitalRead(dout) ? 0 : 1; };
      o.set_gain = function* (g) { const v = g === undefined ? 128 : g | 0; GAIN = v === 64 ? 3 : v === 32 ? 2 : 1; };
      o.wait_ready = function* (ms) { need(); while ($.digitalRead(dout)) { yield* $.delay(Math.max(1, ms | 0)); if ($.t > $.simT) yield; } };
      o.wait_ready_retry = function* (retries, ms) { need(); let n = retries === undefined ? 3 : retries | 0; do { if (!$.digitalRead(dout)) return 1; yield* $.delay(Math.max(1, ms | 0)); n--; } while (n > 0); return $.digitalRead(dout) ? 0 : 1; };
      o.wait_ready_timeout = function* (tmo, ms) { need(); const end = $.micros() + 1000 * (tmo === undefined ? 1000 : +tmo); while ($.micros() < end) { if (!$.digitalRead(dout)) return 1; yield* $.delay(Math.max(1, ms | 0)); } return 0; };
      const bits = function* () {
        let v = 0;
        for (let i = 0; i < 24; i++) { yield* $.digitalWrite(sck, 1); yield* $.delayMicroseconds(1); v = (v << 1) | ($.digitalRead(dout) ? 1 : 0); yield* $.digitalWrite(sck, 0); yield* $.delayMicroseconds(1); }
        for (let i = 0; i < GAIN; i++) { yield* $.digitalWrite(sck, 1); yield* $.delayMicroseconds(1); yield* $.digitalWrite(sck, 0); yield* $.delayMicroseconds(1); }
        return (v << 8) >> 8;
      };
      o.read = function* () { yield* o.wait_ready(0); return yield* X(bits()); };
      o.read_average = function* (times) { const n = times === undefined ? 10 : Math.max(1, times | 0); let sum = 0; for (let i = 0; i < n; i++) sum += yield* o.read(); return Math.trunc(sum / n); };
      o.get_value = function* (times) { return (yield* o.read_average(times === undefined ? 1 : times)) - OFFSET; };
      o.get_units = function* (times) { return (yield* o.get_value(times === undefined ? 1 : times)) / SCALE; };
      o.tare = function* (times) { OFFSET = yield* o.read_average(times === undefined ? 10 : times); };
      o.set_scale = function* (f) { SCALE = f === undefined ? 1 : +f; };
      o.get_scale = function* () { return SCALE; };
      o.set_offset = function* (f) { OFFSET = f === undefined ? 0 : f | 0; };
      o.get_offset = function* () { return OFFSET; };
      o.power_down = function* () { need(); yield* $.digitalWrite(sck, 0); yield* $.digitalWrite(sck, 1); };
      o.power_up = function* () { need(); yield* $.digitalWrite(sck, 0); };
      return o;
    }
    // Ultrasonic 3.0 (Erick Simões): pulseIn on ECHO after a 10 µs trigger, the time ÷ 2 ÷ 28 µs (centimetres)
    function Ultrasonic(a) {
      if (a.length < 2) throw ctx.err("Ultrasonic needs its pins: Ultrasonic ultrasonic(TRIG_PIN, ECHO_PIN);");
      const trig = a[0], echo = a[1], o = {};
      let tmo = a.length > 2 ? +a[2] : 20000, ready = false;
      const timing = function* () {
        if (!ready) { ready = true; yield* $.pinMode(trig, 1); yield* $.pinMode(echo, 0); }
        yield* $.digitalWrite(trig, 0); yield* $.delayMicroseconds(2); yield* $.digitalWrite(trig, 1); yield* $.delayMicroseconds(10); yield* $.digitalWrite(trig, 0);
        return yield* $.pulseIn(echo, 1, tmo);
      };
      o.read = o.distanceRead = function* (und) { return Math.trunc((yield* timing()) / (und || 28) / 2); };
      o.setTimeout = function* (t) { tmo = +t; };
      o.setMaxDistance = function* (cm) { tmo = Math.ceil((+cm + 1) * 28 * 2); };
      return o;
    }
    // SharpIR (Giuseppe Masino): one reading through each model's fit; outside its range one below or above it
    function SharpIR(a) {
      if (a.length < 2) throw ctx.err("SharpIR needs the model and the pin: SharpIR sensor(SharpIR::GP2Y0A21YK0F, A0);");
      const model = a[0], pin = a[1], o = {}; let last = -1;
      o.getDistance = function* (avoidBurst) {
        if (avoidBurst === 0 || avoidBurst === false) while ($.millis() <= last + 20) yield* $.delay(1);
        last = $.millis();
        const raw = yield* $.analogRead(pin), d = (k, off) => (raw - off === 0 ? 255 : Math.trunc(k / (raw - off)));
        if (model === 0) { const x = d(2076, 11); return x > 30 || x < 0 ? 31 : x < 4 ? 3 : x; }
        if (model === 3) { const x = d(9462, 16.92); return x > 150 || x < 0 ? 151 : x < 20 ? 19 : x; }
        if (model === 4) { const x = d(137500, 1125); return (x > 500 ? 501 : x < 100 ? 99 : x) & 255; }
        const x = d(4800, 20); return x > 80 || x < 0 ? 81 : x < 10 ? 9 : x;
      };
      return o;
    }
    // QTRSensors 4.x (Pololu): RC sensors timed after a 10 µs charge, analog ones averaged; calibrate() keeps
    // each sensor's darkest and brightest over 10 reads; readLineBlack() weighs the calibrated values (0 to 1000)
    // into a place, 0 under the first sensor to (n − 1) · 1000 under the last
    function QTRSensors() {
      const o = {}, cal = () => ({ m_initialized: false, m_minimum: new Uint16Array(16), m_maximum: new Uint16Array(16) });
      let type = 0, pins = [], timeout = 2500, samples = 4, emit = [], last = 0;
      o.calibrationOn = cal(); o.calibrationOff = cal();
      const maxV = () => (type === 1 ? timeout : 1023);
      o.setTypeRC = function* () { type = 1; }; o.setTypeAnalog = function* () { type = 2; }; o.getType = function* () { return type; };
      o.setSensorPins = function* (arr, n) { pins = Array.from(arr).slice(0, Math.min(n, 31)); o.calibrationOn = cal(); o.calibrationOff = cal(); };
      o.getSensorCount = function* () { return pins.length; };
      o.setTimeout = function* (t) { timeout = Math.min(t, 32767); }; o.getTimeout = function* () { return timeout; };
      o.setSamplesPerSensor = function* (n) { samples = Math.max(1, Math.min(64, n | 0)); }; o.getSamplesPerSensor = function* () { return samples; };
      o.setEmitterPin = function* (p) { emit = [p]; yield* $.pinMode(p, 1); }; o.setEmitterPins = function* (p1, p2) { emit = [p1, p2]; yield* $.pinMode(p1, 1); yield* $.pinMode(p2, 1); };
      o.releaseEmitterPins = function* () { for (const p of emit) yield* $.pinMode(p, 0); emit = []; };
      o.getEmitterPinCount = function* () { return emit.length; }; o.getEmitterPin = function* () { return emit.length ? emit[0] : 255; };
      o.emittersOn = function* () { for (const p of emit) yield* $.digitalWrite(p, 1); if (emit.length) yield* $.delayMicroseconds(type === 1 ? 300 : 200); };
      o.emittersOff = function* () { for (const p of emit) yield* $.digitalWrite(p, 0); if (emit.length) yield* $.delayMicroseconds(type === 1 ? 1200 : 200); };
      const need = () => { if (!type) throw ctx.err("QTRSensors: call qtr.setTypeRC() or qtr.setTypeAnalog() first"); if (!pins.length) throw ctx.err("QTRSensors: call qtr.setSensorPins(pins, count) first"); };
      const readPrivate = function* (v) {
        need();
        if (type === 1) {
          for (let i = 0; i < pins.length; i++) { v[i] = timeout; yield* $.pinMode(pins[i], 1); yield* $.digitalWrite(pins[i], 1); }
          yield* $.delayMicroseconds(10);
          const t0 = $.micros(); let t = 0;
          for (let i = 0; i < pins.length; i++) yield* $.pinMode(pins[i], 0);
          while (t < timeout) {
            t = $.micros() - t0;
            for (let i = 0; i < pins.length; i++) if ($.digitalRead(pins[i]) === 0 && t < v[i]) v[i] = t;
            if ($.t > $.simT) yield;
          }
        } else {
          for (let i = 0; i < pins.length; i++) v[i] = 0;
          for (let j = 0; j < samples; j++) for (let i = 0; i < pins.length; i++) v[i] += yield* $.analogRead(pins[i]);
          for (let i = 0; i < pins.length; i++) v[i] = Math.trunc((v[i] + (samples >> 1)) / samples);
        }
      };
      o.read = function* (v, mode) { const m = mode === undefined ? 1 : mode; if (m === 1) yield* o.emittersOn(); else if (m === 0) yield* o.emittersOff(); yield* readPrivate(v); if (m === 1) yield* o.emittersOff(); };
      o.resetCalibration = function* () { o.calibrationOn = cal(); o.calibrationOff = cal(); };
      o.calibrate = function* (mode) {
        need();
        const c = mode === 0 ? o.calibrationOff : o.calibrationOn, n = pins.length, v = new Uint16Array(n), mx = new Uint16Array(n), mn = new Uint16Array(n);
        if (!c.m_initialized) { c.m_maximum.fill(0); c.m_minimum.fill(maxV()); c.m_initialized = true; }
        for (let j = 0; j < 10; j++) { yield* o.read(v, mode === undefined ? 1 : mode); for (let i = 0; i < n; i++) { if (j === 0 || v[i] > mx[i]) mx[i] = v[i]; if (j === 0 || v[i] < mn[i]) mn[i] = v[i]; } }
        for (let i = 0; i < n; i++) { if (mn[i] > c.m_maximum[i]) c.m_maximum[i] = mn[i]; if (mx[i] < c.m_minimum[i]) c.m_minimum[i] = mx[i]; }
      };
      o.readCalibrated = function* (v, mode) {
        const c = mode === 0 ? o.calibrationOff : o.calibrationOn;
        if (!c.m_initialized) return;
        yield* o.read(v, mode);
        for (let i = 0; i < pins.length; i++) { const lo = c.m_minimum[i], den = c.m_maximum[i] - lo; let x = den !== 0 ? Math.trunc((v[i] - lo) * 1000 / den) : 0; v[i] = Math.max(0, Math.min(1000, x)); }
      };
      const line = function* (v, mode, invert) {
        yield* o.readCalibrated(v, mode);
        let on = false, avg = 0, sum = 0;
        for (let i = 0; i < pins.length; i++) { let x = v[i]; if (invert) x = 1000 - x; if (x > 200) on = true; if (x > 50) { avg += x * i * 1000; sum += x; } }
        if (!on) return last < (pins.length - 1) * 1000 / 2 ? 0 : (pins.length - 1) * 1000;
        last = Math.trunc(avg / sum); return last;
      };
      o.readLineBlack = function* (v, mode) { return yield* line(v, mode, false); };
      o.readLineWhite = function* (v, mode) { return yield* line(v, mode, true); };
      return o;
    }
    // ---- time-of-flight distance sensors: Pololu's VL53L0X and VL53L1X, Adafruit's VL53L0X (ST API) and VL53L1X ----
    // They talk to the chips' result registers as those libraries do (sim-chips.js vl53): a measurement started,
    // its interrupt status polled, the range read and the interrupt cleared. Their long register set-up tables
    // (tuning, SPAD selection, calibration) are not replayed: the simulated chip does not need them
    function* vlWait(W, ad, l1, ms, o) {
      const t0 = $.millis();
      for (;;) {
        const s = l1 ? yield* vlR16(W, ad, 0x0031, 1) : yield* reg8(W, ad, 0x13);
        if (l1 ? !(s & 1) : s & 7) return true;
        if (ms && $.millis() - t0 > ms) { o.did_timeout = true; return false; }
        yield* $.delayMicroseconds(500);
      }
    }
    function* vlR16(W, ad, r, n) { yield* i2cWrite(W, ad, [r >> 8, r & 255]); const b = yield* i2cRead(W, ad, n); return n === 1 ? b[0] : (b[0] << 8) | b[1]; }
    function* vlW16(W, ad, r, bytes) { return yield* i2cWrite(W, ad, [r >> 8, r & 255, ...bytes]); }
    function VL53L0X() {
      const o = { did_timeout: false, last_status: 0 }; let ad = 0x29, W = wire0, tmo = 0, budget = 33000, limit = 0.25, cont = false;
      o.setBus = function* (w) { W = wireOf(w); };
      o.setAddress = function* (a) { yield* i2cWrite(W, ad, [0x8a, a & 0x7f]); ad = a & 0x7f; };
      o.getAddress = function* () { return ad; };
      o.init = function* () { const id = yield* reg8(W, ad, 0xc0); if (id !== 0xee) { warn(`no VL53L0X answers at 0x${ad.toString(16).toUpperCase()} (it reads 0x${id.toString(16).toUpperCase()} for the model ID)`); return 0; } yield* o.setSignalRateLimit(0.25); return 1; };
      o.setTimeout = function* (ms) { tmo = ms; }; o.getTimeout = function* () { return tmo; };
      o.setSignalRateLimit = function* (x) { if (x < 0 || x > 511.99) return 0; limit = x; const v = Math.round(x * 128); yield* i2cWrite(W, ad, [0x44, v >> 8, v & 255]); return 1; };
      o.getSignalRateLimit = function* () { return Math.fround(limit); };
      o.setMeasurementTimingBudget = function* (us) { if (us < 20000) return 0; budget = us >>> 0; return 1; };
      o.getMeasurementTimingBudget = function* () { return budget; };
      o.setVcselPulsePeriod = function* () { return 1; }; o.getVcselPulsePeriod = function* (t) { return t === 0 ? 14 : 10; };
      o.startContinuous = function* (ms) { cont = true; yield* i2cWrite(W, ad, [0x00, ms ? 0x04 : 0x02]); };
      o.stopContinuous = function* () { cont = false; yield* i2cWrite(W, ad, [0x00, 0x01]); };
      o.readRangeContinuousMillimeters = function* () {
        if (!(yield* vlWait(W, ad, false, tmo, o))) return 65535;
        o.last_status = 0; yield* i2cWrite(W, ad, [0x14 + 10]); const b = yield* i2cRead(W, ad, 2); yield* i2cWrite(W, ad, [0x0b, 0x01]);
        return (b[0] << 8) | b[1];
      };
      o.readRangeSingleMillimeters = function* () { yield* i2cWrite(W, ad, [0x00, 0x01]); return yield* o.readRangeContinuousMillimeters(); };
      o.timeoutOccurred = function* () { const t = o.did_timeout; o.did_timeout = false; return t ? 1 : 0; };
      void cont;
      return o;
    }
    function Adafruit_VL53L0X() {
      const o = {}; let ad = 0x29, W = wire0, budget = 33000, contOn = false, status = 0;
      o.begin = function* (a, dbg, w) { ad = a === undefined ? 0x29 : a & 127; W = wireOf(w); const id = yield* reg8(W, ad, 0xc0); if (id !== 0xee) { warn(`no VL53L0X answers at 0x${ad.toString(16).toUpperCase()}`); return 0; } if (ad !== 0x29) { /* the ST API moves it from 0x29 */ } return 1; };
      o.setAddress = function* (a) { yield* i2cWrite(W, ad, [0x8a, a & 0x7f]); ad = a & 0x7f; return 1; };
      o.getProductId = function* () { return yield* reg8(W, ad, 0xc0); };
      o.configSensor = function* (mode) { if (mode === 1) { const v = Math.round(0.1 * 128); yield* i2cWrite(W, ad, [0x44, v >> 8, v & 255]); budget = 33000; } else if (mode === 2) budget = 20000; else if (mode === 3) budget = 200000; else { yield* i2cWrite(W, ad, [0x44, 0, 32]); budget = 33000; } return 1; };
      o.setMeasurementTimingBudgetMicroSeconds = function* (us) { budget = us >>> 0; return 1; }; o.getMeasurementTimingBudgetMicroSeconds = function* () { return budget; };
      const result = function* () { const st = yield* reg8(W, ad, 0x14); yield* i2cWrite(W, ad, [0x1e]); const b = yield* i2cRead(W, ad, 2); yield* i2cWrite(W, ad, [0x0b, 0x01]); status = ((st >> 3) & 15) === 11 ? 0 : 4; return (b[0] << 8) | b[1]; };
      o.rangingTest = o.getSingleRangingMeasurement = function* (m) {
        yield* i2cWrite(W, ad, [0x00, 0x01]); yield* vlWait(W, ad, false, 0, o);
        const r = yield* result(); if (m) { m.m_RangeMilliMeter = r; m.m_RangeStatus = status; m.m_TimeStamp = Math.trunc($.millis()); m.m_MeasurementTimeUsec = budget; }
        return 0;
      };
      o.readRange = function* () { const m = {}; yield* o.rangingTest(m); return status === 0 ? m.m_RangeMilliMeter : 0xffff; };
      o.readRangeStatus = function* () { return status; };
      o.timeoutOccurred = function* () { return 0; };
      o.startRange = function* () { yield* i2cWrite(W, ad, [0x00, 0x01]); return 1; };
      o.isRangeComplete = function* () { return ((yield* reg8(W, ad, 0x13)) & 7) ? 1 : 0; };
      o.waitRangeComplete = function* () { yield* vlWait(W, ad, false, 0, o); return 1; };
      o.readRangeResult = function* () { const r = yield* result(); return status === 0 ? r : 0xffff; };
      o.startRangeContinuous = function* () { contOn = true; yield* i2cWrite(W, ad, [0x00, 0x02]); return 1; };
      o.stopRangeContinuous = function* () { contOn = false; yield* i2cWrite(W, ad, [0x00, 0x01]); };
      void contOn;
      return o;
    }
    function VL53L1X() {
      const o = { did_timeout: false, last_status: 0, ranging_data: { m_range_mm: 0, m_range_status: 255, m_peak_signal_count_rate_MCPS: 0, m_ambient_count_rate_MCPS: 0 } };
      let ad = 0x29, W = wire0, tmo = 0, mode = 2, budget = 50000, osc = 1;
      o.setBus = function* (w) { W = wireOf(w); };
      o.setAddress = function* (a) { yield* vlW16(W, ad, 0x0001, [a & 0x7f]); ad = a & 0x7f; };
      o.getAddress = function* () { return ad; };
      o.init = function* () {
        if ((yield* vlR16(W, ad, 0x010f, 2)) !== 0xeacc) { warn(`no VL53L1X answers at 0x${ad.toString(16).toUpperCase()}`); return 0; }
        yield* vlW16(W, ad, 0x0000, [0x00]); yield* $.delayMicroseconds(100); yield* vlW16(W, ad, 0x0000, [0x01]); yield* $.delay(1);
        const t0 = $.millis(); while (!((yield* vlR16(W, ad, 0x00e5, 1)) & 1)) { if (tmo && $.millis() - t0 > tmo) { o.did_timeout = true; return 0; } yield* $.delayMicroseconds(500); }
        osc = (yield* vlR16(W, ad, 0x00de, 2)) || 1;
        yield* o.setDistanceMode(2); yield* o.setMeasurementTimingBudget(50000);
        return 1;
      };
      o.setTimeout = function* (ms) { tmo = ms; }; o.getTimeout = function* () { return tmo; };
      o.setDistanceMode = function* (m) { if (m < 0 || m > 2) return 0; mode = m; yield* vlW16(W, ad, 0x0060, [[0x07, 0x0b, 0x0f][m]]); return 1; };
      o.getDistanceMode = function* () { return mode; };
      o.setMeasurementTimingBudget = function* (us) { if (us <= 4528 || us > 1100000) return 0; budget = us >>> 0; return 1; };
      o.getMeasurementTimingBudget = function* () { return budget; };
      o.startContinuous = function* (ms) { const v = Math.max(ms, budget / 1000) * osc >>> 0; yield* vlW16(W, ad, 0x006c, [(v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255]); yield* vlW16(W, ad, 0x0086, [0x01]); yield* vlW16(W, ad, 0x0087, [0x40]); };
      o.stopContinuous = function* () { yield* vlW16(W, ad, 0x0087, [0x80]); };
      o.dataReady = function* () { return ((yield* vlR16(W, ad, 0x0031, 1)) & 1) === 0 ? 1 : 0; };
      const fetch = function* () {
        const s = yield* vlR16(W, ad, 0x0089, 1), r = yield* vlR16(W, ad, 0x0096, 2); yield* vlW16(W, ad, 0x0086, [0x01]);
        const D = o.ranging_data; D.m_range_mm = r; D.m_range_status = s === 9 ? 0 : s === 4 ? 2 : 5; D.m_peak_signal_count_rate_MCPS = s === 9 ? Math.fround(10) : 0; D.m_ambient_count_rate_MCPS = Math.fround(0.3);
        return r;
      };
      o.read = o.readRangeContinuousMillimeters = function* (blocking) {
        if (blocking === undefined || blocking) { if (!(yield* vlWait(W, ad, true, tmo, o))) { o.ranging_data.m_range_status = 255; return 0; } }
        else if (!(yield* o.dataReady())) return o.ranging_data.m_range_mm;
        return yield* fetch();
      };
      o.readSingle = o.readRangeSingleMillimeters = function* (blocking) { const v = Math.max(1, budget / 1000) * osc >>> 0; yield* vlW16(W, ad, 0x006c, [(v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255]); yield* vlW16(W, ad, 0x0086, [0x01]); yield* vlW16(W, ad, 0x0087, [0x10]); return blocking === undefined || blocking ? yield* o.read(true) : 0; };
      o.timeoutOccurred = function* () { const t = o.did_timeout; o.did_timeout = false; return t ? 1 : 0; };
      return o;
    }
    function Adafruit_VL53L1X() {
      const o = { vl_status: 0 }; let ad = 0x29, W = wire0, budget = 50, osc = 1;
      o.begin = function* (a, w) {
        ad = a === undefined ? 0x29 : a & 127; W = wireOf(w);
        if ((yield* vlR16(W, ad, 0x010f, 2)) !== 0xeacc) { warn(`no VL53L1X answers at 0x${ad.toString(16).toUpperCase()}`); o.vl_status = -1; return 0; }
        while (!((yield* vlR16(W, ad, 0x00e5, 1)) & 1)) yield* $.delay(2);
        osc = (yield* vlR16(W, ad, 0x00de, 2)) || 1; o.vl_status = 0; return 1;
      };
      o.sensorID = function* () { return yield* vlR16(W, ad, 0x010f, 2); };
      o.setTimingBudget = function* (ms) { if (![15, 20, 33, 50, 100, 200, 500].includes(ms)) { o.vl_status = -1; return 0; } budget = ms; return 1; };
      o.getTimingBudget = function* () { return budget; };
      o.setDistanceMode = function* (m) { yield* vlW16(W, ad, 0x0060, [m === 1 ? 0x07 : 0x0f]); return 1; };
      o.startRanging = function* () { const v = budget * osc >>> 0; yield* vlW16(W, ad, 0x006c, [(v >>> 24) & 255, (v >> 16) & 255, (v >> 8) & 255, v & 255]); yield* vlW16(W, ad, 0x0086, [0x01]); yield* vlW16(W, ad, 0x0087, [0x40]); return 1; };
      o.stopRanging = function* () { yield* vlW16(W, ad, 0x0087, [0x80]); return 1; };
      o.dataReady = function* () { return ((yield* vlR16(W, ad, 0x0031, 1)) & 1) === 0 ? 1 : 0; };
      o.distance = function* () { const r = yield* vlR16(W, ad, 0x0096, 2); return r > 32767 ? r - 65536 : r; };
      o.clearInterrupt = function* () { yield* vlW16(W, ad, 0x0086, [0x01]); return 1; };
      o.setIntPolarity = function* () { return 1; }; o.getIntPolarity = function* () { return 0; };
      return o;
    }
    // ---- WiFi and the web server ----
    // The network is made up: any name and password join it, the board gets 192.168.1.50 (its own access point
    // 192.168.4.1), and there is no Internet behind it. What a browser asks comes through net.request(); the
    // answers are kept in net.log for the Code tab's Web page.
    const net = (() => {
      const e82 = board.arch === "esp8266";
      const W = { mode: 0, begun: false, tUp: Infinity, ssid: "", ap: null, ip: [192, 168, 1, 50], gw: [192, 168, 1, 1], mask: [255, 255, 255, 0], apIp: [192, 168, 4, 1], host: e82 ? "ESP-AB12CD" : "esp32-AB12CD", mdns: "", used: false };
      const servers = [], log = [];
      let noNet = false;
      const S = v => {
        if (v === null || v === undefined) return "";
        if (Array.isArray(v) || ArrayBuffer.isView(v)) {   // a char array holding the text (const char PAGE[] PROGMEM = …)
          let t = ""; for (let i = 0; i < v.length && v[i]; i++) t += String.fromCharCode(v[i] & 255);
          try { return decodeURIComponent(escape(t)); } catch (e) { return t; }
        }
        return String(v);
      };
      const IP = a => ({ a: a.slice(), ok: () => a.some(Boolean), toString: function* () { return a.join("."); }, text: () => a.join(".") });
      const ipOf = v => (v && v.a ? v.a.slice() : null);
      const staUp = t => W.begun && t >= W.tUp, up = t => staUp(t) || !!W.ap;
      const radio = () => { W.used = true; if (host.power) host.power(); };
      const wifi = {
        begin: function* (ssid, pass) {
          radio(); $.t += 2e-3;
          if (ssid !== undefined) W.ssid = S(ssid);
          if (!W.ssid) { warn("WiFi.begin() without a network's name: the board has none saved, so it does not connect"); return 6; }
          if (pass !== undefined && S(pass).length > 0 && S(pass).length < 8) warn(`WiFi.begin(): the password "${S(pass)}" is shorter than 8 characters: a WPA2 network does not take it (the simulated one does)`);
          W.begun = true; W.mode |= 1; W.tUp = $.t + 0.35; yield* sync(); return 6;
        },
        status: function* () { $.t += 4e-6; yield* sync(); return staUp($.t) ? 3 : W.begun ? 6 : e82 ? 7 : 0; },
        isConnected: function* () { return staUp($.t) ? 1 : 0; },
        waitForConnectResult: function* () { if (!W.begun) return 6; if ($.t < W.tUp) { $.t = W.tUp + 1e-3; $.slept = true; yield; } return 3; },
        localIP: function* () { return IP(staUp($.t) ? W.ip : [0, 0, 0, 0]); },
        gatewayIP: function* () { return IP(staUp($.t) ? W.gw : [0, 0, 0, 0]); },
        subnetMask: function* () { return IP(staUp($.t) ? W.mask : [0, 0, 0, 0]); },
        dnsIP: function* () { return IP(staUp($.t) ? W.gw : [0, 0, 0, 0]); },
        config: function* (ip, gw, mask) { if (ipOf(ip)) W.ip = ipOf(ip); if (ipOf(gw)) W.gw = ipOf(gw); if (ipOf(mask)) W.mask = ipOf(mask); return 1; },
        softAP: function* (ssid, pass) {
          radio(); $.t += 0.1; $.slept = true;
          if (pass !== undefined && S(pass).length > 0 && S(pass).length < 8) { warn(`WiFi.softAP(): the password "${S(pass)}" is shorter than 8 characters, so the access point does not start (give 8 or more, or none for an open one)`); yield; return 0; }
          W.ap = { ssid: S(ssid) || "ESP" }; W.mode |= 2; yield; return 1;
        },
        softAPConfig: function* (ip) { if (ipOf(ip)) W.apIp = ipOf(ip); return 1; },
        softAPIP: function* () { return IP(W.ap ? W.apIp : [0, 0, 0, 0]); },
        softAPgetStationNum: function* () { return W.ap ? 1 : 0; },
        softAPdisconnect: function* () { W.ap = null; W.mode &= ~2; return 1; },
        mode: function* (m) { W.mode = m | 0; if (!(W.mode & 1)) { W.begun = false; W.tUp = Infinity; } if (!(W.mode & 2)) W.ap = null; if (W.mode) radio(); else { W.used = false; if (host.power) host.power(); } return 1; },
        getMode: function* () { return W.mode; },
        disconnect: function* (off) { W.begun = false; W.tUp = Infinity; if (off) { W.mode &= ~1; if (!W.mode) { W.used = false; if (host.power) host.power(); } } return 1; },
        reconnect: function* () { if (W.ssid) { W.begun = true; W.tUp = $.t + 0.35; } return W.ssid ? 1 : 0; },
        SSID: function* (i) { return i === undefined ? (staUp($.t) ? W.ssid : "") : (["Workshop", "Neighbours"][i | 0] || ""); },
        RSSI: function* (i) { return i === undefined ? (staUp($.t) ? -52 : 0) : [-52, -81][i | 0] || 0; },
        BSSIDstr: function* () { return "5C:A6:E6:10:20:30"; }, psk: function* () { return ""; }, encryptionType: function* () { return 3; },
        macAddress: function* () { return "24:6F:28:AB:12:CD"; }, softAPmacAddress: function* () { return "24:6F:28:AB:12:CE"; },
        setHostname: function* (n) { W.host = S(n); return 1; }, hostname: function* (n) { W.host = S(n); return 1; }, getHostname: function* () { return W.host; },
        setSleep: function* () { return 1; }, setAutoReconnect: function* () { return 1; }, setAutoConnect: function* () { return 1; }, persistent: function* () {}, setTxPower: function* () { return 1; },
        scanNetworks: function* () { radio(); $.t += 2; $.slept = true; yield; return 2; }, scanComplete: function* () { return 2; }, scanDelete: function* () {}, channel: function* () { return 6; }
      };
      const mdns = { begin: function* (n) { W.mdns = S(n); return up($.t) ? 1 : 0; }, addService: function* () {}, update: function* () {}, end: function* () { W.mdns = ""; } };
      const METHODS = { GET: 1, HEAD: 2, POST: 3, PUT: 4, PATCH: 5, DELETE: 6, OPTIONS: 7 };
      const dec = v => { try { return decodeURIComponent(v.replace(/\+/g, " ")); } catch (e) { return v; } };
      const pairs = q => (q ? q.split("&").filter(Boolean).map(kv => { const i = kv.indexOf("="); return i < 0 ? [dec(kv), ""] : [dec(kv.slice(0, i)), dec(kv.slice(i + 1))]; }) : []);
      // a request as the server's handlers see it
      const parse = q => {
        const i = q.url.indexOf("?"), path = i < 0 ? q.url : q.url.slice(0, i), form = /x-www-form-urlencoded/i.test(q.type || "application/x-www-form-urlencoded");
        const args = pairs(i < 0 ? "" : q.url.slice(i + 1)).concat(q.body && form ? pairs(q.body) : []);
        if (q.body && !form) args.push(["plain", q.body]);
        return { q, path: path || "/", code: METHODS[q.method] || 1, args };
      };
      const done = (q, r) => { log.push(Object.assign({ id: q.id, t: q.t, tr: $.t === Infinity ? q.t : $.t, method: q.method, url: q.url }, r)); };
      const MAXB = 400000;
      const cut = b => (b.length > MAXB ? b.slice(0, MAXB) : b);
      const expire = t => servers.forEach(s => { while (s.queue.length && t - s.queue[0].t > 5) { const q = s.queue.shift(); log.push({ id: q.id, t: q.t, tr: q.t + 5, method: q.method, url: q.url, status: 0, error: s.kind === "web" ? "no answer in 5 s: the sketch has to call server.handleClient() in loop(), and a long delay() there holds it up" : "no answer in 5 s: the sketch has to take the client in loop() (server.available()), and a long delay() there holds it up" }); } });
      function WebServer(args) {
        const s = { kind: "web", port: args.length ? args[0] | 0 : 80, listening: false, queue: [] }, routes = [];
        let nf = null, cur = null, res = null, hdr = [];
        servers.push(s);
        const o = { ok: () => true };
        const fnOf = (f, what) => { if (typeof f !== "function") throw ctx.err(`${what} needs a function of the sketch to call: server.on("/", handleRoot);`); return f; };
        o.on = function* (path, a, b) { const fn = fnOf(b === undefined ? a : b, "server.on()"); let p = S(path), re = null; const u = p.charCodeAt(0) === 1 ? /^.(Braces|Glob|Regex):([\s\S]*)$/.exec(p) : null;
          if (u) {   // UriBraces("/users/{}"), UriGlob("/files/*"), UriRegex("^\\/n\\/([0-9]+)$")
            p = u[2]; const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
            try { re = u[1] === "Regex" ? new RegExp(p) : new RegExp("^" + p.split(u[1] === "Braces" ? "{}" : "*").map(esc).join(u[1] === "Braces" ? "([^/]+)" : "(.*)") + "$"); } catch (e) { throw ctx.err(`UriRegex("${p}") is not a pattern that can be read`); }
          }
          if (p[0] !== "/" && !(u && u[1] === "Regex")) { warn(`server.on("${p}", …): a path starts with "/", so this one is never asked for`); } routes.push({ path: p, re, method: b === undefined ? 0 : a | 0, fn }); };
        o.pathArg = function* (i) { return cur && cur.pathArgs && cur.pathArgs[i | 0] !== undefined ? cur.pathArgs[i | 0] : ""; };
        o.onNotFound = function* (f) { nf = fnOf(f, "server.onNotFound()"); };
        o.begin = function* (port) { if (port !== undefined) s.port = port | 0; s.listening = true; $.t += 1e-3; };
        o.close = function* () { s.listening = false; }; o.stop = o.close;
        o.handleClient = function* () {
          $.t += 15e-6;
          if (!s.listening || !s.queue.length || s.queue[0].t > $.t || !up($.t)) { yield* sync(); return; }
          const q = s.queue.shift();
          cur = parse(q); res = null; hdr = []; $.t += 1.5e-3;
          const r = routes.find(x => { if (x.method && x.method !== cur.code) return false; if (!x.re) return x.path === cur.path; const m = x.re.exec(cur.path); if (m) cur.pathArgs = m.slice(1).map(v => { try { return decodeURIComponent(v || ""); } catch (e) { return v || ""; } }); return !!m; });
          if (r) yield* r.fn(); else if (nf) yield* nf(); else res = { status: 404, type: "text/plain", body: `Not found: ${cur.path}` };
          if (res) { const loc = hdr.find(h => /^location$/i.test(h[0])); done(q, { status: res.status, type: res.type, body: cut(res.body), location: loc ? loc[1] : "", headers: hdr.slice() }); }
          else done(q, { status: 0, error: `the sketch's function for ${cur.path} sent no reply: it has to call server.send(200, "text/html", page)` });
          cur = null; yield* sync();
        };
        const need = what => { if (!cur) throw ctx.err(`server.${what}() outside a request: it belongs in a function that server.on() names`); };
        o.send = function* (code, type, body) { need("send"); res = { status: code | 0, type: type === undefined ? "text/html" : S(type), body: S(body) }; $.t += 1e-3 + res.body.length * 2e-7; };
        o.send_P = o.send;
        o.sendContent = function* (b) { need("sendContent"); if (!res) res = { status: 200, type: "text/html", body: "" }; res.body += S(b); $.t += 5e-4 + S(b).length * 2e-7; };
        o.sendContent_P = o.sendContent;
        o.chunkedResponseModeStart = function* (code, type) { need("chunkedResponseModeStart"); res = { status: code | 0, type: type === undefined ? "text/html" : S(type), body: "" }; $.t += 1e-3; };
        o.chunkedResponseFinalize = function* () { need("chunkedResponseFinalize"); $.t += 5e-4; };
        o.sendHeader = function* (n, v) { need("sendHeader"); hdr.push([S(n), S(v)]); };
        o.setContentLength = function* () {}; o.enableCORS = function* () {}; o.collectHeaders = function* () {}; o.requestAuthentication = function* () {};
        o.authenticate = function* () { return 1; };
        o.arg = function* (k) { if (!cur) return ""; if (typeof k === "number") return (cur.args[k | 0] || ["", ""])[1]; const a = cur.args.find(x => x[0] === S(k)); return a ? a[1] : ""; };
        o.argName = function* (i) { return cur ? (cur.args[i | 0] || [""])[0] : ""; };
        o.args = function* () { return cur ? cur.args.length : 0; };
        o.hasArg = function* (k) { return cur && cur.args.some(x => x[0] === S(k)) ? 1 : 0; };
        o.uri = function* () { return cur ? cur.path : ""; };
        o.method = function* () { return cur ? cur.code : 0; };
        o.hostHeader = function* () { return address($.t); };
        o.header = function* (n) { return cur && /^host$/i.test(S(n)) ? address($.t) : ""; };
        o.hasHeader = function* (n) { return cur && /^host$/i.test(S(n)) ? 1 : 0; }; o.headers = function* () { return cur ? 1 : 0; };
        o.client = function* () { return Client(null); };
        return o;
      }
      const raw = q => `${q.method} ${q.url} HTTP/1.1\r\nHost: ${address($.t)}\r\nUser-Agent: Mozilla/5.0\r\nAccept: text/html,*/*\r\nConnection: close\r\n${q.body ? `Content-Type: ${q.type || "application/x-www-form-urlencoded"}\r\nContent-Length: ${q.body.length}\r\n` : ""}\r\n${q.body || ""}`;
      // a browser's connection as a WiFiServer hands it out: the request's text to read, the reply's to print
      function Client(q) {
        let inb = q ? raw(q) : "", out = "", open = !!q, last = $.t;
        const o = { ok: () => open };
        const close = () => {
          if (!open) return; open = false;
          const m = /^HTTP\/1\.[01] (\d{3})[^\r\n]*\r?\n/.exec(out);
          if (!m) { done(q, out ? { status: 0, body: cut(out), error: 'the reply does not start with a status line, so a browser shows nothing: print "HTTP/1.1 200 OK", the headers and an empty line first' } : { status: 0, error: "the sketch closed the connection without a reply" }); return; }
          const e = /\r?\n\r?\n/.exec(out), head = e ? out.slice(m[0].length, e.index) : out.slice(m[0].length), body = e ? out.slice(e.index + e[0].length) : "";
          const hs = head.split(/\r?\n/).map(l => { const i = l.indexOf(":"); return i < 0 ? null : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }).filter(Boolean);
          const h = n => { const x = hs.find(y => y[0].toLowerCase() === n); return x ? x[1] : ""; };
          done(q, { status: +m[1], type: h("content-type") || "text/html", body: cut(body), location: h("location"), headers: hs });
        };
        o.close = close;
        const idle = () => { if (open && $.t - last > 2) close(); };
        o.connected = function* () { $.t += 3e-6; idle(); yield* sync(); return open ? 1 : 0; };
        o.available = function* () { $.t += 3e-6; idle(); yield* sync(); return open ? inb.length : 0; };
        o.read = function* () { if (!inb.length) return -1; const c = inb.charCodeAt(0) & 255; inb = inb.slice(1); last = $.t; $.t += 2e-6; return c; };
        o.peek = function* () { return inb.length ? inb.charCodeAt(0) & 255 : -1; };
        o.readStringUntil = function* (c) { const ch = typeof c === "number" ? String.fromCharCode(c & 255) : S(c), i = inb.indexOf(ch); const r = i < 0 ? inb : inb.slice(0, i); inb = i < 0 ? "" : inb.slice(i + 1); last = $.t; $.t += 20e-6; return r; };
        o.readString = function* () { const r = inb; inb = ""; last = $.t; return r; };
        o.print = function* (t) { if (open) { out += S(t); last = $.t; $.t += 20e-6 + S(t).length * 2e-7; } return S(t).length; };
        o.println = function* (t) { return yield* o.print(S(t) + "\r\n"); };
        o.write = function* (v) { return yield* o.print(typeof v === "number" ? String.fromCharCode(v & 255) : S(v)); };
        o.flush = function* () {}; o.clear = function* () { inb = ""; }; o.setTimeout = function* () {}; o.setNoDelay = function* () {};
        o.stop = function* () { close(); $.t += 1e-3; yield* sync(); };
        o.connect = function* () { if (!noNet) { noNet = true; warn("client.connect(): the simulated network has no Internet behind it, so the connection fails (it works on the real board)"); } $.t += 0.05; $.slept = true; yield; return 0; };
        o.remoteIP = function* () { return IP(q ? [192, 168, 1, 20] : [0, 0, 0, 0]); };
        return o;
      }
      function WiFiServer(args) {
        const s = { kind: "tcp", port: args.length ? args[0] | 0 : 80, listening: false, queue: [] };
        let last = null;
        servers.push(s);
        const o = { ok: () => s.listening };
        o.begin = function* (port) { if (port !== undefined) s.port = port | 0; s.listening = true; $.t += 1e-3; };
        o.close = function* () { s.listening = false; }; o.stop = o.close; o.end = o.close; o.setNoDelay = function* () {};
        o.hasClient = function* () { return s.listening && s.queue.length && s.queue[0].t <= $.t && up($.t) ? 1 : 0; };
        o.available = function* () {
          $.t += 15e-6;
          // the client of the pass before went out of scope: its connection closes, as its destructor does
          if (last && last.ok()) last.close();
          if (!s.listening || !s.queue.length || s.queue[0].t > $.t || !up($.t)) { yield* sync(); return Client(null); }
          last = Client(s.queue.shift()); $.t += 1e-3; yield* sync(); return last;
        };
        o.accept = o.available;
        return o;
      }
      const address = t => (staUp(t) ? W.ip : W.ap ? W.apIp : W.ip).join(".");
      return {
        wifi, mdns, WebServer, WiFiServer, Client, IP,
        // what a browser asks at the sketch's time t: { id, method, url, body, type, port }; false when it cannot be asked
        request(q, t) {
          q = Object.assign({ method: "GET", url: "/", body: "", type: "", port: 0 }, q); q.t = t; q.method = String(q.method).toUpperCase();
          if (q.url[0] !== "/") q.url = "/" + q.url;
          expire(t);
          const no = error => { log.push({ id: q.id, t, tr: t, method: q.method, url: q.url, status: 0, error }); return false; };
          if (!up(t)) return no(W.begun ? "the board is still joining the network: ask again in a moment" : "the board is on no network: the sketch has to call WiFi.begin(name, password), or WiFi.softAP(name) for its own");
          const l = servers.filter(s => s.listening), s = l.find(x => !q.port || x.port === q.port);
          if (!s) return no(l.length ? `nothing listens on port ${q.port}: the sketch's server is on port ${l[0].port}` : servers.length ? "the server has not begun: call server.begin() in setup()" : "the sketch has no server: WebServer server(80); and server.begin();");
          s.queue.push(q); return true;
        },
        tick: t => expire(t),
        // for the Code tab: is there a network side at all, where the board is, what was asked and answered
        state: t => ({ wifi: W.begun || !!W.ap || W.used, up: up(t), sta: staUp(t), ssid: W.ssid, ap: W.ap ? W.ap.ssid : "", ip: address(t), mdns: W.mdns, server: servers.length > 0, listening: servers.some(s => s.listening), port: (servers.find(s => s.listening) || servers[0] || { port: 80 }).port, waiting: servers.reduce((n, s) => n + s.queue.length, 0), log }),
        forget: () => { log.length = 0; },
        get radio() { return W.used; }
      };
    })();
    const NETC = { WebServer: net.WebServer, ESP8266WebServer: net.WebServer, WiFiServer: net.WiFiServer, WiFiClient: () => net.Client(null), NetworkServer: net.WiFiServer, NetworkClient: () => net.Client(null), IPAddress: a => net.IP(a.length === 4 ? a.map(v => v & 255) : [0, 0, 0, 0]) };
    // ---- DHT sensor library (Adafruit 1.4): read() at most every 2 s (in between: the last result), the start
    // pulse (1.1 ms for a DHT22/21, 20 ms for a DHT11), then the pulses counted in a busy loop (here 2 µs a turn,
    // 1 ms with no edge is a timeout): a bit is 1 when its high is longer than its low; the sum is checked ----
    function DHT(a) {
      if (a.length < 2) throw ctx.err("DHT needs its pin and type: DHT dht(2, DHT22);");
      const k = ctx.pin(a[0]), type = a[1] | 0, o = {}, data = [0, 0, 0, 0, 0], STEP = 2e-6, MAX = 500;
      if (![11, 12, 21, 22].includes(type)) warn(`DHT type ${type} is not one the library knows (DHT11, DHT12, DHT21, DHT22): it is read as a DHT11`);
      const d22 = type === 22 || type === 21;
      let last = 0, lastRes = 0, pullUs = 55, said = false;
      const ms = () => Math.floor($.t * 1000);
      o.begin = function* (us) { if (us !== undefined) pullUs = us & 255; yield* od(k, false); last = ms() - 2000; };
      o.read = function* (force) {
        const now = ms();
        if (!force && ((now - last) >>> 0) < 2000) return lastRes;
        last = now; data.fill(0);
        yield* od(k, false); yield* pause(1e-3);
        yield* od(k, true); yield* pause(d22 ? 1.1e-3 : 20e-3);
        const cyc = yield* X((function* () {
          yield* od(k, false); wait(pullUs * 1e-6);
          const pulse = function* (lvl) { let n = 0; while ((yield* inp(k)) === lvl) { wait(STEP); if (++n >= MAX) return -1; } return n; };
          if ((yield* pulse(0)) < 0 || (yield* pulse(1)) < 0) return null;
          const c = []; for (let i = 0; i < 40; i++) { c.push(yield* pulse(0)); c.push(yield* pulse(1)); }
          return c;
        })());
        if (!cyc) { if (!said) { said = true; warn(`no DHT answered on pin ${a[0]}: it needs its supply, a pull-up on DATA, and 1 s after power-up before the first reading`); } return (lastRes = 0); }
        for (let i = 0; i < 40; i++) { const lo = cyc[2 * i], hi = cyc[2 * i + 1]; if (lo < 0 || hi < 0) return (lastRes = 0); data[i >> 3] = ((data[i >> 3] << 1) | (hi > lo ? 1 : 0)) & 255; }
        lastRes = data[4] === ((data[0] + data[1] + data[2] + data[3]) & 255) ? 1 : 0;
        if (!lastRes) warn("a DHT reading failed its checksum");
        return lastRes;
      };
      o.convertCtoF = function* (c) { return Math.fround(c * 1.8 + 32); };
      o.convertFtoC = function* (f) { return Math.fround((f - 32) * 0.55555); };
      o.readTemperature = function* (S, force) {
        if (!(yield* o.read(force))) return NaN;
        let f;
        if (type === 22 || type === 21) { f = (((data[2] & 0x7f) << 8) | data[3]) * 0.1; if (data[2] & 0x80) f = -f; }
        else if (type === 12) { f = data[2] + (data[3] & 15) * 0.1; if (data[2] & 0x80) f = -f; }
        else { f = data[2]; if (data[3] & 0x80) f = -1 - f; f += (data[3] & 15) * 0.1; }
        f = Math.fround(f);
        return S ? Math.fround(f * 1.8 + 32) : f;
      };
      o.readHumidity = function* (force) {
        if (!(yield* o.read(force))) return NaN;
        return Math.fround(type === 22 || type === 21 ? ((data[0] << 8) | data[1]) * 0.1 : data[0] + data[1] * 0.1);
      };
      // computeHeatIndex(isFahrenheit = true) reads the sensor; computeHeatIndex(t, h, isFahrenheit = true) does not
      o.computeHeatIndex = function* (x, y, z) {
        let T, H, F;
        if (y === undefined) { F = x === undefined ? 1 : x; T = yield* o.readTemperature(F); H = yield* o.readHumidity(); }
        else { T = x; H = y; F = z === undefined ? 1 : z; }
        if (!F) T = T * 1.8 + 32;
        let hi = 0.5 * (T + 61.0 + (T - 68.0) * 1.2 + H * 0.094);
        if (hi > 79) {
          hi = -42.379 + 2.04901523 * T + 10.14333127 * H - 0.22475541 * T * H - 0.00683783 * T * T - 0.05481717 * H * H + 0.00122874 * T * T * H + 0.00085282 * T * H * H - 0.00000199 * T * T * H * H;
          if (H < 13 && T >= 80 && T <= 112) hi -= (13 - H) * 0.25 * Math.sqrt((17 - Math.abs(T - 95)) * 0.05882);
          else if (H > 85 && T >= 80 && T <= 87) hi += (H - 85) * 0.1 * ((87 - T) * 0.2);
        }
        return Math.fround(F ? hi : (hi - 32) * 0.55555);
      };
      return o;
    }
    // ---- BH1750 (Christopher Laws, 1.3): begin(mode, addr = 0x23) sets the mode and MTreg 69 (its address
    // argument wins over the constructor's, as in the library); readLightLevel() reads two bytes, scales by
    // 69/MTreg, halves in H-resolution mode 2 and divides by 1.2; −2 when not configured, −1 when it did not answer ----
    function BH1750(a) {
      const o = {}, MODES = [0x10, 0x11, 0x13, 0x20, 0x21, 0x23];
      let ad = a && a.length ? a[0] & 127 : 0x23, W = wire0, mode = 0, mt = 69, lastTs = 0;
      const ms = () => Math.floor($.t * 1000);
      o.configure = function* (md) {
        let ack = 5;
        if (MODES.includes(md)) { ack = yield* i2cWrite(W, ad, [md]); yield* pause(10e-3); }
        if (ack === 0) { mode = md; lastTs = ms(); return 1; }
        if (ack === 2) warn(`no BH1750 answers at 0x${ad.toString(16).toUpperCase()} (ADDR low or open: 0x23, high: 0x5C)`);
        return 0;
      };
      o.setMTreg = function* (v) {
        if (v < 31 || v > 254) return 0;
        let ack = yield* i2cWrite(W, ad, [0x40 | (v >> 5)]);
        ack |= yield* i2cWrite(W, ad, [0x60 | (v & 31)]);
        ack |= yield* i2cWrite(W, ad, [mode]);
        yield* pause(10e-3);
        if (ack === 0) { mt = v; return 1; }
        return 0;
      };
      o.begin = function* (md, addr, w) {
        if (w) W = wireOf(w);
        if (addr === undefined) addr = 0x23;
        if (addr) ad = addr & 127;
        if (!(yield* o.configure(md === undefined ? 0x10 : md))) return 0;
        return yield* o.setMTreg(69);
      };
      o.measurementReady = function* (maxWait) {
        const hi = mode === 0x10 || mode === 0x11 || mode === 0x20 || mode === 0x21, lo = mode === 0x13 || mode === 0x23;
        const dt = hi ? Math.trunc((maxWait ? 180 : 120) * mt / 69) : lo ? Math.trunc((maxWait ? 24 : 16) * mt / 69) : 0;
        return ((ms() - lastTs) >>> 0) >= dt ? 1 : 0;
      };
      o.readLightLevel = function* () {
        if (mode === 0) return -2;
        let level = -1;
        if ((yield* W.requestFrom(ad, 2)) === 2) { const h = yield* W.read(), l = yield* W.read(); level = (h << 8) | l; }
        lastTs = ms();
        if (level !== -1) {
          if (mt !== 69) level *= Math.fround(69 / mt);
          if (mode === 0x11 || mode === 0x21) level /= 2;
          level /= 1.2;
        }
        return Math.fround(level);
      };
      return o;
    }
    // ---- Adafruit_AHTX0 (2.0): begin() waits 20 ms, resets (0xBA), sends the calibrate command 0xE1 0x08 0x00 and
    // wants the calibrated bit; getEvent() starts a measurement, polls the busy bit every 10 ms and reads 6 bytes ----
    function Adafruit_AHTX0() {
      const o = {}; let W = wire0, ad = 0x38, T = NaN, H = NaN;
      const status = function* () { if ((yield* W.requestFrom(ad, 1)) !== 1) return 0xff; return (yield* W.read()) & 255; };
      const waitIdle = function* () { for (let n = 0; (yield* status()) & 0x80; n++) { if (n === 200) { warn(`the AHT20 at 0x${ad.toString(16).toUpperCase()} stays busy (or does not answer): the library waits for ever`); } yield* pause(10e-3); } };
      o.getStatus = status;
      o.begin = function* (w, id, addr) {
        yield* pause(20e-3);
        W = wireOf(w); if (addr !== undefined) ad = addr & 127;
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no AHT20 answers at 0x${ad.toString(16).toUpperCase()}`); return 0; }
        if ((yield* i2cWrite(W, ad, [0xba])) !== 0) return 0;
        yield* pause(20e-3);
        yield* waitIdle();
        yield* i2cWrite(W, ad, [0xe1, 0x08, 0x00]);
        yield* waitIdle();
        return (yield* status()) & 0x08 ? 1 : 0;
      };
      o.getEvent = function* (hum, temp) {
        if ((yield* i2cWrite(W, ad, [0xac, 0x33, 0x00])) !== 0) return 0;
        yield* waitIdle();
        if ((yield* W.requestFrom(ad, 6)) !== 6) return 0;
        const b = []; for (let i = 0; i < 6; i++) b.push((yield* W.read()) & 255);
        const h = (b[1] << 12) | (b[2] << 4) | (b[3] >> 4), t = ((b[3] & 15) << 16) | (b[4] << 8) | b[5];
        H = Math.fround(h * 100 / 0x100000); T = Math.fround(t * 200 / 0x100000 - 50);
        if (temp) fillEvent(temp, 13, T, 0, 0);
        if (hum) fillEvent(hum, 13, H, 0, 0);
        return 1;
      };
      return o;
    }
    // ---- Adafruit_SHT31 (2.2): single shots of high repeatability (0x2400) read 20 ms later, both CRCs checked;
    // begin() soft-resets and reads the status; heater(on/off) ----
    function Adafruit_SHT31(a) {
      const o = { temp: NaN, humidity: NaN }; let W = a && a.length ? wireOf(a[0]) : wire0, ad = 0x44;
      const crc = bs => { let c = 0xff; bs.forEach(x => { c ^= x; for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x31) & 255 : (c << 1) & 255; }); return c; };
      const cmd = function* (c) { return (yield* i2cWrite(W, ad, [(c >> 8) & 255, c & 255])) === 0 ? 1 : 0; };
      const rd = function* (n) { const got = yield* W.requestFrom(ad, n), b = []; for (let i = 0; i < n; i++) { const v = yield* W.read(); b.push(v < 0 ? 0xff : v); } return got === n ? b : null; };
      o.readStatus = function* () { yield* cmd(0xf32d); const b = (yield* rd(3)) || [0xff, 0xff]; return (b[0] << 8) | b[1]; };
      o.reset = function* () { yield* cmd(0x30a2); yield* pause(10e-3); };
      o.heater = function* (h) { yield* cmd(h ? 0x306d : 0x3066); yield* pause(1e-3); };
      o.isHeaterEnabled = function* () { return ((yield* o.readStatus()) >> 13) & 1; };
      o.begin = function* (addr) {
        ad = addr === undefined ? 0x44 : addr & 127;
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no SHT31 answers at 0x${ad.toString(16).toUpperCase()} (ADDR low or open: 0x44, high: 0x45)`); return 0; }
        yield* o.reset();
        return (yield* o.readStatus()) !== 0xffff ? 1 : 0;
      };
      const readTempHum = function* () {
        if (!(yield* cmd(0x2400))) return 0;
        yield* pause(20e-3);
        const b = yield* rd(6);
        if (!b || b[2] !== crc([b[0], b[1]]) || b[5] !== crc([b[3], b[4]])) return 0;
        const st = (((4375 * ((b[0] << 8) | b[1])) >> 14) - 4500) | 0;
        o.temp = Math.fround(st / 100);
        o.humidity = Math.fround(((625 * ((b[3] << 8) | b[4])) >>> 12) / 100);
        return 1;
      };
      o.readTemperature = function* () { return (yield* readTempHum()) ? o.temp : NaN; };
      o.readHumidity = function* () { return (yield* readTempHum()) ? o.humidity : NaN; };
      o.readBoth = function* (t, h) { if (!(yield* readTempHum())) { if (t) t.v = NaN; if (h) h.v = NaN; return 0; } if (t) t.v = o.temp; if (h) h.v = o.humidity; return 1; };
      return o;
    }
    // ---- Adafruit_BME280 (2.2) and Adafruit_BMP280 (2.6): begin(addr = 0x77) checks the chip id, (BME280) resets
    // and waits for the trimming copy, reads the trimming, sets normal mode ×16 and waits 100 ms; the readings use
    // the library's own integer compensation (64-bit for the pressure) ----
    function bmpBase(name, bme) {
      const o = {}; let W = wire0, ad = 0x77, id = 0, tf = 0, tfAdj = 0;
      const c = {}; let meas = 0, hreg = 0;
      const rd = function* (r, n) { return yield* regN(W, ad, r, n); };
      const r8 = function* (r) { return (yield* rd(r, 1))[0]; };
      const wr = function* (r, v) { return yield* i2cWrite(W, ad, [r, v & 255]); };
      const u16le = b => b[0] | (b[1] << 8), s16le = b => (u16le(b) << 16) >> 16;
      const coeffs = function* () {
        c.T1 = u16le(yield* rd(0x88, 2)); c.T2 = s16le(yield* rd(0x8a, 2)); c.T3 = s16le(yield* rd(0x8c, 2));
        c.P1 = u16le(yield* rd(0x8e, 2)); for (let i = 2; i <= 9; i++) c["P" + i] = s16le(yield* rd(0x8e + 2 * (i - 1), 2));
        if (bme) {
          c.H1 = yield* r8(0xa1); c.H2 = s16le(yield* rd(0xe1, 2)); c.H3 = yield* r8(0xe3);
          const e4 = yield* r8(0xe4), e5 = yield* r8(0xe5), e6 = yield* r8(0xe6);
          c.H4 = (((e4 << 24) >> 24) << 4) | (e5 & 15); c.H5 = (((e6 << 24) >> 24) << 4) | (e5 >> 4); c.H6 = ((yield* r8(0xe7)) << 24) >> 24;
        }
      };
      const tdiv = (a, b) => Math.trunc(a / b);
      o.setSampling = function* (mode, ot, op, a4, a5, a6) {
        if (!bme && !id) return;
        const md = mode === undefined ? 3 : mode, t = ot === undefined ? 5 : ot, p = op === undefined ? 5 : op;
        if (bme) {
          const h = a4 === undefined ? 5 : a4, f = a5 === undefined ? 0 : a5, sb = a6 === undefined ? 0 : a6;
          meas = (t << 5) | (p << 2) | md; hreg = h;
          yield* wr(0xf4, 0); yield* wr(0xf2, h); yield* wr(0xf5, (sb << 5) | (f << 2)); yield* wr(0xf4, meas);
        } else {
          const f = a4 === undefined ? 0 : a4, sb = a5 === undefined ? 0 : a5;
          meas = (t << 5) | (p << 2) | md;
          yield* wr(0xf5, (sb << 5) | (f << 2)); yield* wr(0xf4, meas);
        }
      };
      o.begin = function* (addr, x) {
        if (addr !== undefined) ad = addr & 127;
        if (bme && x) W = wireOf(x);
        if ((yield* i2cWrite(W, ad, [])) !== 0) { warn(`no ${bme ? "BME280" : "BMP280"} answers at 0x${ad.toString(16).toUpperCase()}: the library's default is 0x77, most modules are 0x76 (SDO low): begin(0x76)`); return 0; }
        id = yield* r8(0xd0);
        if (bme) {
          if (id !== 0x60) { warn(`the chip at 0x${ad.toString(16).toUpperCase()} says its id is 0x${id.toString(16).toUpperCase()}, not a BME280's 0x60${id === 0x58 ? ": it is a BMP280 (no humidity), use Adafruit_BMP280" : ""}`); return 0; }
          yield* wr(0xe0, 0xb6); yield* pause(10e-3);
          while ((yield* r8(0xf3)) & 1) yield* pause(10e-3);
        } else {
          const want = x === undefined ? 0x58 : x;
          if (id !== want) { warn(`the chip at 0x${ad.toString(16).toUpperCase()} says its id is 0x${id.toString(16).toUpperCase()}, not 0x${want.toString(16).toUpperCase()}${id === 0x60 ? ": it is a BME280, use Adafruit_BME280 (or begin(addr, 0x60))" : ""}`); id = 0; return 0; }
        }
        yield* coeffs(); yield* o.setSampling(); yield* pause(100e-3);
        return 1;
      };
      const r24 = function* (r) { const b = yield* rd(r, 3); return (b[0] << 16) | (b[1] << 8) | b[2]; };
      o.readTemperature = function* () {
        if (bme ? ((meas >> 5) & 7) === 0 : !id) return NaN;
        const a = (yield* r24(0xfa)) >> 4;
        if (bme) {
          let v1 = tdiv(tdiv(a, 8) - c.T1 * 2, 1) * c.T2; v1 = tdiv(v1, 2048);
          let v2 = tdiv(a, 16) - c.T1; v2 = tdiv(tdiv(v2 * v2, 4096) * c.T3, 16384);
          tf = v1 + v2 + tfAdj; return Math.fround(tdiv(tf * 5 + 128, 256) / 100);
        }
        const v1 = ((((a >> 3) - (c.T1 << 1))) * c.T2) >> 11, q = (a >> 4) - c.T1, v2 = (((q * q) >> 12) * c.T3) >> 14;
        tf = v1 + v2; return Math.fround(((tf * 5 + 128) >> 8) / 100);
      };
      o.readPressure = function* () {
        if (bme ? ((meas >> 2) & 7) === 0 : !id) return NaN;
        yield* o.readTemperature();
        const a = (yield* r24(0xf7)) >> 4, B = BigInt, q = (x, y) => x / y;
        let v1 = B(tf) - 128000n, v2 = v1 * v1 * B(c.P6);
        v2 = v2 + v1 * B(c.P5) * 131072n; v2 = v2 + B(c.P4) * 34359738368n;
        v1 = q(v1 * v1 * B(c.P3), 256n) + v1 * B(c.P2) * 4096n;
        v1 = q((140737488355328n + v1) * B(c.P1), 8589934592n);
        if (v1 === 0n) return 0;
        let p = 1048576n - B(a); p = q((p * 2147483648n - v2) * 3125n, v1);
        const a1 = q(B(c.P9) * q(p, 8192n) * q(p, 8192n), 33554432n), a2 = q(B(c.P8) * p, 524288n);
        p = q(p + a1 + a2, 256n) + B(c.P7) * 16n;
        return Math.fround(Number(p) / 256);
      };
      o.readAltitude = function* (sea) { const P = (yield* o.readPressure()) / 100; return Math.fround(44330 * (1 - Math.pow(P / (sea === undefined ? 1013.25 : sea), 0.1903))); };
      o.seaLevelForAltitude = function* (alt, atm) { return Math.fround(atm / Math.pow(1 - alt / 44330, 5.255)); };
      o.sensorID = function* () { return id; };
      o.takeForcedMeasurement = function* () {
        if ((meas & 3) !== 1) return 0;
        yield* wr(0xf4, meas);
        const t0 = $.t;
        while ((yield* r8(0xf3)) & 8) { if (bme && $.t - t0 > 2) return 0; yield* pause(1e-3); }
        return 1;
      };
      o.getStatus = function* () { return yield* r8(0xf3); };
      if (bme) {
        o.readHumidity = function* () {
          if ((hreg & 7) === 0) return NaN;
          yield* o.readTemperature();
          const b = yield* rd(0xfd, 2), aH = (b[0] << 8) | b[1];
          let v1 = tf - 76800, v2 = aH * 16384, v3 = c.H4 * 1048576, v4 = c.H5 * v1;
          let v5 = tdiv(((v2 - v3) - v4) + 16384, 32768);
          v2 = tdiv(v1 * c.H6, 1024); v3 = tdiv(v1 * c.H3, 2048);
          v4 = tdiv(v2 * (v3 + 32768), 1024) + 2097152;
          v2 = tdiv(v4 * c.H2 + 8192, 16384);
          v3 = v5 * v2;
          v4 = tdiv(tdiv(v3, 32768) * tdiv(v3, 32768), 128);
          v5 = v3 - tdiv(v4 * c.H1, 16);
          v5 = Math.max(0, Math.min(419430400, v5));
          return Math.fround(Math.trunc(v5 / 4096) / 1024);
        };
        o.getTemperatureCompensation = function* () { return Math.fround(((tfAdj * 5) >> 8) / 100); };
        o.setTemperatureCompensation = function* (x) { tfAdj = Math.trunc((Math.trunc(x * 100) << 8) / 5); };
      }
      o.wire = w => { W = wireOf(w); };
      void name;
      return o;
    }
    function Adafruit_BME280(a) { const o = bmpBase("Adafruit_BME280", true); if (a && a.length) o.wire(a[0]); return o; }
    function Adafruit_BMP280(a) { const o = bmpBase("Adafruit_BMP280", false); if (a && a.length) o.wire(a[0]); return o; }
    const CTORS = { Si5351, AD9850, TEA5767Radio, RDA5807, SI4735, Adafruit_BME280, Adafruit_BMP280, DHT, BH1750, Adafruit_AHTX0, Adafruit_SHT31, Adafruit_MCP3008, RTC_DS3231, RTC_DS1307, RTC_Millis, DateTime, TimeSpan, Adafruit_MCP23X17, PCF8574, SoftwareSerial, TinyGPSPlus, DFRobotDFPlayerMini, TFMPlus, Adafruit_PWMServoDriver, INA226, Adafruit_INA3221, Adafruit_MAX17048, AMS_AS5048B, Adafruit_MPR121, HX711, VL53L0X, Adafruit_VL53L0X, VL53L1X, Adafruit_VL53L1X, NewPing, Ultrasonic, SharpIR, QTRSensors, Adafruit_MPU6050, Adafruit_ADXL345_Unified, Adafruit_HMC5883_Unified, QMC5883LCompass, Adafruit_LSM6DSOX, Adafruit_BNO055, L298N, Stepper, AccelStepper, ACS712, IRrecv, LiquidCrystal, LiquidCrystal_I2C, Adafruit_SSD1306, Adafruit_SH1106G, Adafruit_PCD8544, LedControl, TM1637Display, Adafruit_NeoPixel, Adafruit_8x8matrix, Adafruit_7segment, SPISettings, OneWire, DallasTemperature, Adafruit_MCP4725, Adafruit_ADS1115, Adafruit_INA219 };
    return {
      Wire: wires.Wire, Wire1: wires.Wire1, SPI, IrReceiver: irReceiver, IrSender: {}, get DDS() { return this._dds || (this._dds = AD9850()); },
      WiFi: net.wifi, MDNS: net.mdns, net,
      // a library type's operators (RTClib's DateTime and TimeSpan)
      op(a, op, b) { if (!a || !a.op) throw ctx.err(`"${op}" does not work on this value`); return a.op(op, b); },
      make(name, args) {
        if (CTORS[name]) return CTORS[name](args);
        if (NETC[name]) return NETC[name](args);
        const u = u8Info(name);
        if (u && !u.why) return U8g2(u, args);
        throw ctx.err(u && u.why ? u.why : `${name} is not in the simulation`);
      }
    };
  }

  root.McuLibs = { HEADERS, declare, methodOf, isFont, fontOf, u8Info, runtime, Canvas };
})(typeof window !== "undefined" ? window : globalThis);
