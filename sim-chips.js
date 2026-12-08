/* Tube Amp CAD: the chips a sketch talks to over a bus (sim-digital.js runs them beside the display
   modules of sim-lcd.js, as "DISP" elements with e.chip set).

   Each reads its pins' levels as the real chip does: I²C bit by bit (with the bytes it sends back),
   SPI frames between the falls and rises of chip select, the 1-Wire bus by the length of each low
   pulse. What the chip then does to the circuit is a list of linear stamps the engine takes at every
   step (sim-engine.js "DISP"): a conductance between two pins, or a current into a pin in proportion
   to a voltage elsewhere (a gain). So a volume control passes the signal in the transient and in the
   AC analysis alike, with the gain the sketch has set.

     DS18B20   1-Wire thermometer            MCP4725   12-bit DAC, I²C
     ADS1115   16-bit ADC, 4 inputs, I²C     PT2258    6-channel volume control, I²C
     PGA2311 / PGA2320 volume controls, SPI  MCP4131   digital potentiometer (129 steps), SPI
     MUSES72320 stereo volume control (resistor ladders, external op-amps), 3-wire serial
     INA219    current and power monitor, I²C   INA226/INA3221 power monitors, I²C
     MAX17048  Li-ion fuel gauge, I²C          BMS       Li-ion protection board (passive)
     DHT11/22  temperature + humidity, one line   BH1750 light, AHT20 + SHT31 temperature + humidity, I²C
     BME280/BMP280 temperature, pressure (+ humidity), I²C

   Exposes TubeChips = { MODELS, make, crc8 }. */
(function (root) {
  "use strict";

  // vil, vih: shares of the supply, or volts when vabsLogic is set
  const MODELS = {
    DS18B20: { title: "DS18B20", use: "1-Wire thermometer, −55…+125 °C, ±0.5 °C", pins: ["GND", "DQ", "VDD"], gnd: "GND", vdd: "VDD", digital: ["DQ"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 1e-6, vil: 0.8, vih: 2.2, volts: true },
    MCP4725: { title: "MCP4725", use: "12-bit DAC with I²C, output 0…VDD", pins: ["VDD", "GND", "SCL", "SDA", "A0", "OUT"], gnd: "GND", vdd: "VDD", digital: ["SCL", "SDA", "A0"], vmin: 2.7, vmax: 5.5, vabs: 6.5, idd: 210e-6, vil: 0.3, vih: 0.7 },
    ADS1115: { title: "ADS1115", use: "16-bit ADC with I²C, 4 inputs, gain amplifier", pins: ["VDD", "GND", "SCL", "SDA", "ADDR", "ALRT", "A0", "A1", "A2", "A3"], gnd: "GND", vdd: "VDD", digital: ["SCL", "SDA"], vmin: 2.0, vmax: 5.5, vabs: 7, idd: 150e-6, vil: 0.3, vih: 0.7 },
    INA219: { title: "INA219", use: "current, voltage and power monitor with I²C, 0…26 V bus", pins: ["VCC", "GND", "SCL", "SDA", "VIN+", "VIN-"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 0.7e-3, vil: 0.3, vih: 0.7 },
    // power monitors and a fuel gauge (3.369.0): the INA226 and INA3221 modules, the MAX17048 on its breakout
    INA226: { title: "INA226", use: "current, voltage and power monitor with I²C, 0…36 V bus, 16 bits", pins: ["VCC", "GND", "SCL", "SDA", "ALE", "VBS", "IN+", "IN-"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "ALE"], vmin: 2.7, vmax: 5.5, vabs: 6, idd: 0.33e-3, vil: 0.3, vih: 0.7 },
    INA3221: { title: "INA3221", use: "three-channel current and voltage monitor with I²C, 0…26 V", pins: ["VCC", "GND", "SCL", "SDA", "PV", "CRI", "WAR", "TC", "IN1+", "IN1-", "IN2+", "IN2-", "IN3+", "IN3-"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "PV", "CRI", "WAR", "TC"], vmin: 2.7, vmax: 5.5, vabs: 6, idd: 0.35e-3, vil: 0.3, vih: 0.7 },
    MAX17048: { title: "MAX17048", use: "Li-ion fuel gauge (ModelGauge), I²C, fed by the cell", pins: ["CELL", "GND", "SCL", "SDA", "ALRT", "QSTRT"], gnd: "GND", vdd: "CELL", digital: ["SCL", "SDA", "ALRT", "QSTRT"], vmin: 2.5, vmax: 4.5, vabs: 6, idd: 23e-6, vil: 0.5, vih: 1.4, volts: true },
    // environment sensors (3.379.0)
    DHT11: { title: "DHT11", use: "temperature and humidity sensor, one data line (0–50 °C, 20–90 %)", pins: ["VCC", "GND", "DATA"], gnd: "GND", vdd: "VCC", digital: ["DATA"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 150e-6, vil: 0.3, vih: 0.7 },
    DHT22: { title: "DHT22", use: "temperature and humidity sensor (AM2302), one data line (−40–80 °C, 0–100 %)", pins: ["VCC", "GND", "DATA"], gnd: "GND", vdd: "VCC", digital: ["DATA"], vmin: 3.3, vmax: 6, vabs: 6.5, idd: 50e-6, vil: 0.3, vih: 0.7 },
    BH1750: { title: "BH1750", use: "ambient light sensor, 1–65535 lx, I²C at 0x23 or 0x5C", pins: ["VCC", "GND", "SCL", "SDA", "ADDR"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "ADDR"], vmin: 2.4, vmax: 5.5, vabs: 6, idd: 120e-6, vil: 0.3, vih: 0.7 },
    AHT20: { title: "AHT20", use: "temperature and humidity sensor, I²C at 0x38", pins: ["VCC", "GND", "SCL", "SDA"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA"], vmin: 2.0, vmax: 5.5, vabs: 6, idd: 25e-6, vil: 0.3, vih: 0.7 },
    BME280: { title: "BME280", use: "temperature, pressure and humidity sensor, I²C at 0x76 or 0x77", pins: ["VCC", "GND", "SCL", "SDA", "CSB", "SDO"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "CSB", "SDO"], vmin: 2.7, vmax: 5.5, vabs: 6, idd: 3.6e-6, vil: 0.2, vih: 0.8 },
    BMP280: { title: "BMP280", use: "temperature and pressure sensor, I²C at 0x76 or 0x77", pins: ["VCC", "GND", "SCL", "SDA", "CSB", "SDO"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "CSB", "SDO"], vmin: 2.7, vmax: 5.5, vabs: 6, idd: 2.8e-6, vil: 0.2, vih: 0.8 },
    SHT31: { title: "SHT31", use: "temperature and humidity sensor, ±0.3 °C, I²C at 0x44 or 0x45", pins: ["VCC", "GND", "SCL", "SDA", "ADDR", "ALERT"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "ADDR", "ALERT"], vmin: 2.15, vmax: 5.5, vabs: 6, idd: 50e-6, vil: 0.3, vih: 0.7 },
    // an analogue multiplexer and an SPI ADC (3.377.0)
    CD74HC4067: { title: "CD74HC4067", use: "16-channel analogue multiplexer: SIG to one of C0–C15", pins: ["VCC", "GND", "SIG", "S0", "S1", "S2", "S3", "EN", ...Array.from({ length: 16 }, (_, k) => "C" + k)], gnd: "GND", vdd: "VCC", digital: ["S0", "S1", "S2", "S3", "EN"], vmin: 2, vmax: 6, vabs: 7, idd: 8e-6, vil: 0.3, vih: 0.7 },
    MCP3008: { title: "MCP3008", use: "8-channel 10-bit ADC, SPI", pins: ["VDD", "VREF", "AGND", "DGND", "CLK", "DOUT", "DIN", "CS", ...Array.from({ length: 8 }, (_, k) => "CH" + k)], gnd: "DGND", vdd: "VDD", digital: ["CLK", "DOUT", "DIN", "CS"], vmin: 2.7, vmax: 5.5, vabs: 6.5, idd: 500e-6, vil: 0.3, vih: 0.7 },
    // real-time clocks (3.377.0)
    DS3231: { title: "DS3231", use: "real-time clock with a temperature-compensated crystal, I²C at 0x68", pins: ["VCC", "GND", "SCL", "SDA", "SQW", "32K"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "SQW", "32K"], vmin: 2.3, vmax: 5.5, vabs: 6, idd: 200e-6, vil: 0.3, vih: 0.7 },
    DS1307: { title: "DS1307", use: "real-time clock, I²C at 0x68, 56 bytes of RAM", pins: ["VCC", "GND", "SCL", "SDA", "SQ", "DS", "BAT"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "SQ"], vmin: 4.5, vmax: 5.5, vabs: 7, idd: 1.5e-3, vil: 0.16, vih: 0.44 },
    // I/O expanders (3.377.0)
    MCP23017: { title: "MCP23017", use: "16-bit I/O expander, I²C at 0x20–0x27", pins: ["VDD", "VSS", "SCL", "SDA", "A0", "A1", "A2", "RESET", "INTA", "INTB", ...Array.from({ length: 8 }, (_, k) => "GPA" + k), ...Array.from({ length: 8 }, (_, k) => "GPB" + k)], gnd: "VSS", vdd: "VDD", digital: ["SCL", "SDA", "A0", "A1", "A2", "RESET", "INTA", "INTB", ...Array.from({ length: 8 }, (_, k) => "GPA" + k), ...Array.from({ length: 8 }, (_, k) => "GPB" + k)], vmin: 1.8, vmax: 5.5, vabs: 6.5, idd: 1e-3, vil: 0.2, vih: 0.8 },
    PCF8574: { title: "PCF8574", use: "8-bit quasi-bidirectional I/O expander, I²C at 0x20–0x27 (PCF8574A: 0x38–0x3F)", pins: ["VDD", "VSS", "SCL", "SDA", "A0", "A1", "A2", "INT", ...Array.from({ length: 8 }, (_, k) => "P" + k)], gnd: "VSS", vdd: "VDD", digital: ["SCL", "SDA", "A0", "A1", "A2", "INT", ...Array.from({ length: 8 }, (_, k) => "P" + k)], vmin: 2.5, vmax: 6, vabs: 7, idd: 100e-6, vil: 0.3, vih: 0.7 },
    // a 16-channel PWM and servo driver (3.371.0)
    PCA9685: { title: "PCA9685", use: "16-channel 12-bit PWM / servo driver, I²C", pins: ["VCC", "GND", "SCL", "SDA", "OE", "V+", ...Array.from({ length: 16 }, (_, k) => "PWM" + k)], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "OE", ...Array.from({ length: 16 }, (_, k) => "PWM" + k)], vmin: 2.3, vmax: 5.5, vabs: 6, idd: 6e-3, vil: 0.3, vih: 0.7 },
    // a battery protection board (passive: its switches follow the cells, no bus)
    BMS: { title: "BMS", use: "Li-ion battery protection board", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    PT2258: { title: "PT2258", use: "6-channel electronic volume control, 0…−79 dB in 1 dB steps, I²C", pins: ["VCC", "GND", "DGND", "REF", "CODE1", "CODE2", "SCL", "SDA", "IN1", "IN2", "IN3", "IN4", "IN5", "IN6", "OUT1", "OUT2", "OUT3", "OUT4", "OUT5", "OUT6"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "CODE1", "CODE2"], vmin: 5, vmax: 10, vabs: 12, idd: 10e-3, vil: 2.4, vih: 3.0, volts: true },
    MUSES72320: { title: "MUSES72320", use: "stereo volume control, 0…−111.5 dB and +31.5 dB gain, 3-wire serial", pins: ["DVDD", "DREF", "LATCH", "CLOCK", "DATA", "ADR0", "ADR1", "ADR2", "ZC", "V+", "V-", "INL", "INR", "LP", "LM", "OUTL", "RP", "RM", "OUTR", "LREF", "RREF", "DCCAPL", "DCCAPR", "DCAP", "ZCREFL", "ZCREFR"], gnd: "DREF", vdd: "DVDD", digital: ["LATCH", "CLOCK", "DATA", "ADR0", "ADR1", "ADR2", "ZC"], vmin: 3.0, vmax: 6.0, vabs: 6.5, idd: 5e-6, vil: 0.3, vih: 0.7 },
    PGA2311: { title: "PGA2311", use: "stereo audio volume control, +31.5…−95.5 dB in 0.5 dB steps, SPI", pins: ["VD+", "DGND", "CS", "SCLK", "SDI", "SDO", "MUTE", "ZCEN", "VA+", "VA-", "AGNDL", "AGNDR", "VINL", "VINR", "VOUTL", "VOUTR"], gnd: "DGND", vdd: "VD+", digital: ["CS", "SCLK", "SDI", "MUTE", "ZCEN"], vmin: 4.5, vmax: 5.5, vabs: 6.5, idd: 0.8e-3, vil: 0.8, vih: 2.0, volts: true },
    PGA2320: { title: "PGA2320", use: "stereo audio volume control for ±15 V, +31.5…−95.5 dB in 0.5 dB steps, SPI", pins: ["VD+", "DGND", "CS", "SCLK", "SDI", "SDO", "MUTE", "ZCEN", "VA+", "VA-", "AGNDL", "AGNDR", "VINL", "VINR", "VOUTL", "VOUTR"], gnd: "DGND", vdd: "VD+", digital: ["CS", "SCLK", "SDI", "MUTE", "ZCEN"], vmin: 4.5, vmax: 5.5, vabs: 6.5, idd: 0.6e-3, vil: 0.8, vih: 2.0, volts: true },
    AS5600: { title: "AS5600", use: "12-bit magnetic angle sensor, I²C", pins: ["VCC", "GND", "SCL", "SDA", "DIR", "OUT", "GPO"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "DIR"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 6.5e-3, vil: 0.3, vih: 0.7 },
    // RF synthesisers (3.392.0): an Si5351A clock generator on its module (25 MHz crystal, 3.3 V regulator), an AD9850 DDS
    // module (125 MHz clock, 70 MHz low-pass), an ADF4351 PLL synthesiser module (25 MHz reference, SMA outputs)
    SI5351: { title: "Si5351", use: "3-output clock generator, 8 kHz–160 MHz, I²C at 0x60", pins: ["VIN", "GND", "SCL", "SDA", "CLK0", "CLK1", "CLK2"], gnd: "GND", vdd: "VIN", digital: ["SCL", "SDA"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 22e-3, vil: 0.3, vih: 0.7 },
    AD9850: { title: "AD9850", use: "DDS sine generator to 40 MHz, 125 MHz clock, serial load", pins: ["VCC", "GND", "W_CLK", "FQ_UD", "DATA", "RESET", "ZOUT1", "ZOUT2", "QOUT1", "QOUT2"], gnd: "GND", vdd: "VCC", digital: ["W_CLK", "FQ_UD", "DATA", "RESET"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 76e-3, vil: 0.3, vih: 0.7 },
    ADF4351: { title: "ADF4351", use: "PLL synthesiser 35 MHz–4.4 GHz, 3-wire serial", pins: ["VCC", "GND", "CE", "CLK", "DATA", "LE", "LD", "MUXOUT", "PDRF", "RFOUTA+", "RFOUTA-"], gnd: "GND", vdd: "VCC", digital: ["CE", "CLK", "DATA", "LE", "PDRF"], vmin: 3.3, vmax: 5.5, vabs: 6, idd: 120e-3, vil: 0.3, vih: 0.7 },
    // FM receivers (R3c part 2b): a TEA5767 module (32.768 kHz crystal) and an RDA5807M module; the stations are the part's own list
    TEA5767: { title: "TEA5767", use: "FM stereo radio 76–108 MHz, I²C at 0x60", pins: ["VCC", "GND", "SDA", "SCL", "LOUT", "ROUT"], gnd: "GND", vdd: "VCC", digital: ["SDA", "SCL"], vmin: 2.5, vmax: 5.0, vabs: 6, idd: 13e-3, vil: 0.3, vih: 0.7 },
    RDA5807M: { title: "RDA5807M", use: "FM stereo radio 50–108 MHz, I²C at 0x10/0x11", pins: ["VCC", "GND", "SDA", "SCL", "LOUT", "ROUT"], gnd: "GND", vdd: "VCC", digital: ["SDA", "SCL"], vmin: 1.8, vmax: 3.6, vabs: 4.2, idd: 21e-3, vil: 0.3, vih: 0.7 },
    SI4735: { title: "SI4735", use: "AM/FM/SW/LW radio, I²C at 0x11 (SEN high: 0x63)", pins: ["VCC", "GND", "SDA", "SCL", "RST", "SEN", "LOUT", "ROUT"], gnd: "GND", vdd: "VCC", digital: ["SDA", "SCL", "RST", "SEN"], vmin: 2.72, vmax: 3.6, vabs: 3.9, idd: 19e-3, vil: 0.3, vih: 0.7 },
    MCP4131: { title: "MCP4131", use: "digital potentiometer, 129 steps, SPI", pins: ["VDD", "VSS", "CS", "SCK", "SDI", "P0A", "P0W", "P0B"], gnd: "VSS", vdd: "VDD", digital: ["CS", "SCK", "SDI"], vmin: 1.8, vmax: 5.5, vabs: 7, idd: 2.5e-6, vil: 0.3, vih: 0.45 },
    // motion sensors on their usual modules (3.360.0): the module's own regulator lets VCC be 3–5 V where it has one
    MPU6050: { title: "MPU-6050", use: "6-axis accelerometer and gyroscope, I²C (GY-521)", pins: ["VCC", "GND", "SCL", "SDA", "XDA", "XCL", "AD0", "INT"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "AD0"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 3.9e-3, vil: 0.3, vih: 0.7 },
    MPU9250: { title: "MPU-9250", use: "9-axis accelerometer, gyroscope and compass (AK8963), I²C", pins: ["VCC", "GND", "SCL", "SDA", "EDA", "ECL", "AD0", "INT", "NCS", "FSYNC"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "AD0", "NCS"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 3.7e-3, vil: 0.3, vih: 0.7 },
    ICM20948: { title: "ICM-20948", use: "9-axis accelerometer, gyroscope and compass (AK09916), I²C", pins: ["VIN", "GND", "SDA", "SCL", "INT", "FSYNC", "AD0"], gnd: "GND", vdd: "VIN", digital: ["SCL", "SDA", "AD0"], vmin: 1.95, vmax: 3.6, vabs: 4.0, idd: 3.1e-3, vil: 0.3, vih: 0.7 },
    LSM6DSO: { title: "LSM6DSO", use: "6-axis accelerometer and gyroscope, I²C", pins: ["VDD", "VIN", "GND", "SDA", "SCL", "SA0", "CS", "INT2", "INT1"], gnd: "GND", vdd: "VIN", digital: ["SCL", "SDA", "SA0", "CS"], vmin: 1.8, vmax: 5.5, vabs: 6, idd: 0.55e-3, vil: 0.3, vih: 0.7 },
    ADXL345: { title: "ADXL345", use: "3-axis accelerometer, ±2…±16 g, I²C (GY-291)", pins: ["GND", "VCC", "CS", "INT1", "INT2", "SDO", "SDA", "SCL"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "SDO", "CS"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 0.14e-3, vil: 0.3, vih: 0.7 },
    QMC5883L: { title: "QMC5883L", use: "3-axis compass, I²C (GY-271)", pins: ["VCC", "GND", "SCL", "SDA", "DRDY"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 2.6e-3, vil: 0.3, vih: 0.7 },
    HMC5883L: { title: "HMC5883L", use: "3-axis compass, I²C (GY-271)", pins: ["VCC", "GND", "SCL", "SDA", "DRDY"], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 0.1e-3, vil: 0.3, vih: 0.7 },
    BNO055: { title: "BNO055", use: "9-axis orientation sensor with its own fusion, I²C", pins: ["VIN", "3VO", "GND", "SDA", "SCL", "RST", "INT", "ADR", "PS0", "PS1"], gnd: "GND", vdd: "VIN", digital: ["SCL", "SDA", "ADR", "RST", "PS0", "PS1"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 12.3e-3, vil: 0.3, vih: 0.7 },
    VL53L0X: { title: "VL53L0X", use: "time-of-flight distance sensor to 2 m, I²C", pins: ["VIN", "GND", "SCL", "SDA", "GPIO1", "XSHUT"], gnd: "GND", vdd: "VIN", digital: ["SCL", "SDA", "XSHUT"], vmin: 2.6, vmax: 5.5, vabs: 6, idd: 19e-3, vil: 0.3, vih: 0.7 },
    VL53L1X: { title: "VL53L1X", use: "time-of-flight distance sensor to 4 m, I²C", pins: ["VIN", "GND", "SCL", "SDA", "GPIO1", "XSHUT"], gnd: "GND", vdd: "VIN", digital: ["SCL", "SDA", "XSHUT"], vmin: 2.6, vmax: 5.5, vabs: 6, idd: 18e-3, vil: 0.3, vih: 0.7 },
    // the HX711 bridge ADC on its module (third parts list batch 3): SCK in, DT out (push-pull), its excitation on E+
    HX711: { title: "HX711", use: "24-bit ADC for load cells, gain 128/64/32", pins: ["VCC", "GND", "DT", "SCK", "E+", "E-", "A-", "A+", "B-", "B+"], gnd: "GND", vdd: "VCC", digital: ["SCK", "DT"], vmin: 2.6, vmax: 5.5, vabs: 6, idd: 1.5e-3, vil: 0.3, vih: 0.7 },
    // AS5048B 14-bit magnetic angle sensor (ams adapter board) and the MPR121 12-electrode touch controller (Adafruit
    // breakout), third parts list batch 3b: PWM pushed both ways, IRQ open drain
    AS5048B: { title: "AS5048B", use: "14-bit magnetic angle sensor, I²C", pins: ["VDD5V", "VDD3V", "GND", "SDA", "SCL", "A1", "A2", "PWM"], gnd: "GND", vdd: "VDD5V", digital: ["SCL", "SDA", "A1", "A2", "PWM"], vmin: 3.0, vmax: 5.5, vabs: 7, idd: 15e-3, vil: 0.3, vih: 0.7 },
    MPR121: { title: "MPR121", use: "12-electrode capacitive touch controller, I²C", pins: ["VIN", "3VO", "GND", "SCL", "SDA", "IRQ", "ADDR", "ELE0", "ELE1", "ELE2", "ELE3", "ELE4", "ELE5", "ELE6", "ELE7", "ELE8", "ELE9", "ELE10", "ELE11"], gnd: "GND", vdd: "VIN", digital: ["SCL", "SDA", "IRQ"], vmin: 3.0, vmax: 5.5, vabs: 6, idd: 0.4e-3, vil: 0.3, vih: 0.7 },
    // a stepper motor (no supply of its own: it reads its coils) and the STEP/DIR driver modules
    STEPPER: { title: "STEPPER", use: "stepper motor", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    A4988: { title: "A4988", use: "stepper driver, STEP and DIR, to sixteenth steps, 8–35 V, 1 A (2 A cooled)", pins: [], gnd: "GND", vdd: "VDD", digital: ["EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR"], vmin: 3.0, vmax: 5.5, vabs: 7, idd: 8e-3, vil: 0.3, vih: 0.7, vm: [8, 35], imax: 2, tStep: 1e-6, rs: 0.64 },
    // a brushed DC motor, also the one inside a motorised potentiometer (it reads the voltage its turning makes),
    // and the L298N bridge module (it reads its pins' voltages itself: its logic supply is one of them)
    MOTOR: { title: "MOTOR", use: "DC motor", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    MDRV: { title: "MDRV", use: "motor driver IC", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    // a brushless motor: its back-EMF and torque as stamps, its rotor's angle, its Hall sensors
    BLDC: { title: "BLDC", use: "brushless motor", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    // a small AC motor: its rotor as a conductance beside each winding's magnetising inductance
    ACMOTOR: { title: "ACMOTOR", use: "AC motor", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    // a solenoid: its plunger pulled in by the coil's current
    SOLENOID: { title: "SOLENOID", use: "solenoid", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    // a PC fan with its own driver inside (a brushless motor): it reads its supply and PWM pins, and drives its tach
    FAN: { title: "FAN", use: "fan", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    L298N: { title: "L298N", use: "dual H-bridge, 5–35 V, 2 A a bridge", pins: [], gnd: "", vdd: "", digital: [], passive: true, vmin: 1, vmax: 1e9, vabs: 1e9, idd: 0, vil: 0.3, vih: 0.7 },
    DRV8825: { title: "DRV8825", use: "stepper driver, STEP and DIR, to 1/32 steps, 8.2–45 V, 1.5 A (2.2 A cooled)", pins: [], gnd: "GND", vdd: "VMOT", digital: ["EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR"], vmin: 8.2, vmax: 45, vabs: 47, idd: 5e-3, vil: 0.7, vih: 2.2, volts: true, vm: [8.2, 45], imax: 2.5, tStep: 1.9e-6, rs: 0.4 },
    // a sensorless BLDC driver (TI SLVSCP6H): logic thresholds in volts (2.2 V / 0.6 V), its supply VCC 8–28 V
    // a hobby ESC (sim on the DRV10983 model, opt.esc): the servo pulse on SPEED is the throttle, VREG its 5 V BEC
    ESC: { title: "ESC", use: "brushless motor speed controller (ESC), servo-pulse throttle, 5 V BEC", pins: [], gnd: "GND", vdd: "VCC", digital: ["SPEED"], vmin: 5, vmax: 26, vabs: 30, idd: 0, vil: 0.8, vih: 2.0, volts: true },
    // serial modules (3.374.0): the HC-05 Bluetooth bridge and the NEO-6M GPS, each a UART at its baud rate
    HC05: { title: "HC-05", use: "Bluetooth serial module (SPP), 9600 baud, AT mode at 38400 with EN high", pins: ["VCC", "GND", "RXD", "TXD", "EN", "STATE"], gnd: "GND", vdd: "VCC", digital: ["RXD", "TXD", "EN", "STATE"], vmin: 3.6, vmax: 6, vabs: 7, idd: 30e-3, vil: 0.8, vih: 2.0, volts: true },
    DFPLAYER: { title: "DFPlayer Mini", use: "MP3 player module (YX5200) on a serial line, 9600 baud, a 3 W speaker amplifier", pins: ["VCC", "GND", "RX", "TX", "DAC_R", "DAC_L", "SPK1", "SPK2", "IO1", "IO2", "ADKEY1", "ADKEY2", "USB+", "USB-", "BUSY"], gnd: "GND", vdd: "VCC", digital: ["RX", "TX", "BUSY", "IO1", "IO2"], vmin: 3.2, vmax: 5.0, vabs: 5.5, idd: 20e-3, vil: 0.8, vih: 2.0, volts: true },
    TFLUNA: { title: "TF-Luna", use: "lidar distance sensor 0.2–8 m, serial at 115200 baud (100 frames a second) or I²C", pins: ["VCC", "GND", "RXD", "TXD", "CFG", "MUX"], gnd: "GND", vdd: "VCC", digital: ["RXD", "TXD", "CFG", "MUX"], vmin: 3.7, vmax: 5.2, vabs: 5.5, idd: 70e-3, vil: 0.8, vih: 2.0, volts: true },
    NEO6M: { title: "NEO-6M", use: "GPS module (u-blox NEO-6M), NMEA at 9600 baud, 1 Hz", pins: ["VCC", "GND", "RX", "TX"], gnd: "GND", vdd: "VCC", digital: ["RX", "TX"], vmin: 2.7, vmax: 5.5, vabs: 6, idd: 45e-3, vil: 0.8, vih: 2.0, volts: true },
    DRV10983: { title: "DRV10983", use: "sensorless three-phase BLDC motor driver, 8–28 V, 2 A, I²C", pins: [], gnd: "GND", vdd: "VCC", digital: ["SCL", "SDA", "SPEED", "DIR"], vmin: 8, vmax: 28, vabs: 30, idd: 0, vil: 0.6, vih: 2.2, volts: true },
    // the TMC22xx modules (SilentStepStick, BIGTREETECH): Trinamic/ADI TMC220X Rev 1.14, TMC2209 Rev 1.09; RDSon high + low
    TMC2208: { title: "TMC2208", use: "silent stepper driver, STEP and DIR, to 1/16 step (1/256 inside), 5.5–36 V, 1.2 A RMS", pins: [], gnd: "GND", vdd: "VDD", digital: ["EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR"], vmin: 3.0, vmax: 5.25, vabs: 5.5, idd: 1e-3, vil: 0.3, vih: 0.7, vm: [5.5, 36], imax: 2.0, tStep: 100e-9, rs: 0.57 },
    TMC2209: { title: "TMC2209", use: "silent stepper driver, STEP and DIR, to 1/64 step (1/256 inside), 5.5–29 V, 2 A RMS", pins: [], gnd: "GND", vdd: "VDD", digital: ["EN", "MS1", "MS2", "MS3", "RST", "SLP", "STEP", "DIR"], vmin: 3.0, vmax: 5.25, vabs: 5.5, idd: 1e-3, vil: 0.3, vih: 0.7, vm: [5.5, 29], imax: 2.8, tStep: 100e-9, rs: 0.34 }
  };

  // Dallas/Maxim CRC-8 (x⁸ + x⁵ + x⁴ + 1), as the 1-Wire ROM and scratchpad carry it
  function crc8(bytes) {
    let c = 0;
    for (const b0 of bytes) { let b = b0; for (let i = 0; i < 8; i++) { const mix = (c ^ b) & 1; c >>= 1; if (mix) c ^= 0x8c; b >>= 1; } }
    return c;
  }
  // a 1-Wire ROM code from the part's name: family, six bytes of serial number, the CRC
  function romOf(id, family) {
    let h = 2166136261; for (const ch of String(id)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    const r = [family];
    for (let i = 0; i < 4; i++) r.push((h >>> (8 * i)) & 255);
    r.push(0, 0); r.push(crc8(r));
    return r;
  }

  // ---------------------------------------------------------------------------
  // The buses: pin levels in, bytes in and out
  // ---------------------------------------------------------------------------
  // I²C slave with read-back. h: { addr(): 7-bit address, write(byte, index, t), read(index, t): byte, start(read, t), stop(t),
  // restart(t): a new start while it was spoken to (only who asks for it is told) }
  // pull(on): SDA held low or let go
  function i2c(h, pull) {
    const q = { h, scl: 1, sda: 1, on: false, n: 0, sh: 0, first: true, sel: false, rd: false, phase: "", idx: 0, out: 0, nacks: 0, seen: new Set(), acked: 0 };
    q.reset = () => { q.on = false; q.sel = false; q.rd = false; q.phase = ""; q.n = 0; pull(false); };
    q.sample = (scl, sda, t) => {
      if (scl === undefined || sda === undefined) { if (scl !== undefined) q.scl = scl; if (sda !== undefined) q.sda = sda; return; }
      if (scl && q.scl && sda !== q.sda && q.phase !== "send") {
        if (!sda) { if (q.sel && h.restart) h.restart(t); q.on = true; q.n = 0; q.sh = 0; q.first = true; q.sel = false; q.rd = false; q.phase = "recv"; pull(false); }
        else { if (q.sel && h.stop) h.stop(t); q.on = false; q.sel = false; q.rd = false; q.phase = ""; pull(false); }
      } else if (q.on && scl && !q.scl) {
        if (q.phase === "recv" && q.n < 8) { q.sh = (q.sh << 1) | (sda ? 1 : 0); q.n++; }
        else if (q.phase === "mack") { q.mack = !sda; }
      } else if (q.on && !scl && q.scl) {
        if (q.phase === "recv" && q.n === 8) {
          const b = q.sh & 255; let ack = false;
          if (q.first) {
            q.first = false; const a = b >> 1; q.seen.add(a);
            q.gc = false;
            // (a chip that is busy may refuse its address: busy(rd, t) true, as the SHT31 mid-measurement)
            if (a === h.addr() && !(h.busy && h.busy(!!(b & 1), t))) { q.sel = true; q.rd = !!(b & 1); q.idx = 0; ack = true; q.acked++; if (h.start) h.start(q.rd, t); }
            // the general call (address 0, a write): a chip that knows it takes the bytes
            else if (a === 0 && !(b & 1) && h.general) { q.seen.delete(0); q.sel = true; q.gc = true; q.rd = false; q.idx = 0; ack = true; }
            else q.nacks++;
          } else if (q.sel && !q.rd) { ack = (q.gc ? h.general(b, q.idx++, t) : h.write(b, q.idx++, t)) !== false; }
          pull(ack); q.phase = ack ? "ack" : "idle";
        } else if (q.phase === "ack") {
          // the ninth fall: the ACK ends; a read sends its first bit
          if (q.rd) { q.out = h.read(q.idx++, t) & 255; q.n = 0; q.phase = "send"; pull(!((q.out >> 7) & 1)); }
          else { pull(false); q.n = 0; q.sh = 0; q.phase = "recv"; }
        } else if (q.phase === "send") {
          q.n++;
          if (q.n < 8) pull(!((q.out >> (7 - q.n)) & 1)); else { pull(false); q.phase = "mack"; q.mack = false; }
        } else if (q.phase === "mack") {
          if (q.mack) { q.out = h.read(q.idx++, t) & 255; q.n = 0; q.phase = "send"; pull(!((q.out >> 7) & 1)); } else q.phase = "idle";
        }
      }
      q.scl = scl; q.sda = sda;
    };
    return q;
  }
  // SPI slave, mode 0 (and 3): bits read as the clock rises while CS is low, the frame given at CS's rise
  function spi(onFrame) {
    const q = { cs: 1, clk: 0, n: 0, v: 0 };
    q.reset = () => { q.n = 0; q.v = 0; };
    q.sample = (cs, clk, di, t) => {
      if (cs === undefined) cs = q.cs; if (clk === undefined) clk = q.clk;
      // (CS may fall in the same look as the first clock edge: both count)
      if (q.cs && !cs) { q.n = 0; q.v = 0; }
      if (!cs && clk && !q.clk) { q.v = q.v * 2 + (di ? 1 : 0); q.n++; }
      else if (!q.cs && cs) { if (q.n) onFrame(q.n, q.v, t); q.n = 0; }
      q.cs = cs; q.clk = clk;
    };
    return q;
  }
  // 1-Wire slave: a low of 480 µs is a reset (answered by a presence pulse), a short low a 1 and a long low a 0
  // from the master; in a read slot the slave holds the line low for 30 µs to send a 0.
  // h: { rom: [8 bytes], command(byte, t): what follows, done() }; a command answers { out: bits[] or fn(t) → bit, in: n bytes, then(bytes, t) }
  function oneWire(h, pull) {
    const q = { lvl: 1, tFall: 0, pullEnd: -1, presAt: -1, presEnd: -1, state: "idle", n: 0, sh: 0, out: null, oi: 0, k: 0, slotOut: false, resets: 0 };
    q.reset = () => { q.state = "idle"; q.pullEnd = q.presAt = q.presEnd = -1; q.out = null; pull(false); q.lvl = 1; };
    const outBit = t => { if (!q.out) return 1; if (typeof q.out === "function") return q.out(t) ? 1 : 0; const b = q.oi < q.out.length ? q.out[q.oi] : 1; return b; };
    const bytesBits = bytes => { const o = []; bytes.forEach(b => { for (let i = 0; i < 8; i++) o.push((b >> i) & 1); }); return o; };
    const after = (r, t) => {
      // what a command asked for: bits to send, bytes to take, or nothing more
      q.out = null; q.oi = 0; q.n = 0; q.sh = 0; q.inBytes = []; q.want = 0; q.then = null;
      if (!r) { q.state = "idle"; return; }
      if (r.out) { q.out = typeof r.out === "function" ? r.out : bytesBits(r.out); q.state = "out"; }
      else if (r.in) { q.want = r.in; q.then = r.then; q.state = "data"; }
      else q.state = r.state || "idle";
      void t;
    };
    // the pulls that depend on time alone: called before the line is read
    q.tick = t => {
      if (q.pullEnd >= 0 && t >= q.pullEnd) { q.pullEnd = -1; pull(false); }
      if (q.presAt >= 0) { if (t >= q.presEnd) { q.presAt = -1; q.presOn = false; pull(false); } else if (t >= q.presAt) { q.presOn = true; pull(true); } }
    };
    // when its own pull next changes by time alone
    q.nextEvent = () => { let m = Infinity; if (q.pullEnd >= 0) m = q.pullEnd; if (q.presAt >= 0) m = Math.min(m, q.presOn ? q.presEnd : q.presAt); return m; };
    q.busy = () => q.pullEnd >= 0 || (q.presAt >= 0);
    function bitIn(b, t) {
      if (q.state === "rom" || q.state === "fn") {
        q.sh |= b << q.n; q.n++;
        if (q.n < 8) return;
        const c = q.sh; q.n = 0; q.sh = 0;
        if (q.state === "rom") {
          if (c === 0xcc) q.state = "fn";
          else if (c === 0x33) { q.out = bytesBits(h.rom); q.oi = 0; q.state = "out"; q.next = "fn"; }
          else if (c === 0x55) { q.state = "match"; q.k = 0; }
          else if (c === 0xf0) { q.state = "search"; q.k = 0; q.sub = 0; }
          // the alarm search: only a device whose alarm flag is set takes part
          else if (c === 0xec) { if (h.alarm && h.alarm(t)) { q.state = "search"; q.k = 0; q.sub = 0; } else q.state = "idle"; }
          else q.state = "idle";
        } else after(h.command(c, t), t);
      } else if (q.state === "match") {
        const want = (h.rom[q.k >> 3] >> (q.k & 7)) & 1;
        if (b !== want) { q.state = "idle"; return; }
        if (++q.k === 64) { q.state = "fn"; q.n = 0; q.sh = 0; }
      } else if (q.state === "search") {
        // (the two bits sent before this one are read slots: see slot())
        const want = (h.rom[q.k >> 3] >> (q.k & 7)) & 1;
        if (b !== want) { q.state = "idle"; return; }
        q.sub = 0; if (++q.k === 64) q.state = "idle";
      } else if (q.state === "data") {
        q.sh |= b << q.n; q.n++;
        if (q.n === 8) { q.inBytes.push(q.sh); q.n = 0; q.sh = 0; if (q.inBytes.length === q.want) { const th = q.then, by = q.inBytes; q.state = "idle"; if (th) th(by, t); } }
      }
    }
    // the bit this slot sends, or null when the slot is the master's to write
    function slot(t) {
      if (q.state === "out") { const b = outBit(t); if (typeof q.out !== "function") { q.oi++; if (q.oi >= q.out.length) { q.state = q.next || "idle"; q.next = null; q.n = 0; q.sh = 0; if (q.state === "idle") q.outDone = true; } } return b; }
      if (q.state === "search" && q.sub < 2) { const bit = (h.rom[q.k >> 3] >> (q.k & 7)) & 1; return q.sub++ === 0 ? bit : 1 - bit; }
      return null;
    }
    // own: the level read includes our own low (a transient's analogue sample), so the master's edges under it are not seen
    // while it holds the line itself (its presence pulse, a 0 it sends) it does not follow the edges
    // (analogue: the first levels after its own pull ends still show that pull, the circuit not yet solved without it:
    // it waits for the line to rise. A program that makes the slots itself, pin by pin, is read this way.)
    q.sample = (dq, t, analogue) => {
      if (q.busy()) { q.hid = true; return; }
      if (dq === undefined) return;
      // (the master may have held the line low right through our 0, for a reset: then the rise is that reset's end)
      if (q.hid) { if (analogue && !dq) return; q.hid = false; if (dq && !(t - q.tFall >= 400e-6)) q.lvl = 1; }
      if (q.lvl && !dq) {
        q.tFall = t; q.slotOut = false;
        const b = slot(t);
        if (b !== null) { q.slotOut = true; if (!b) { q.pullEnd = t + 30e-6; pull(true); } }
      } else if (!q.lvl && dq) {
        const dur = t - q.tFall;
        if (dur >= 400e-6) { q.resets++; q.tFall = Infinity; q.presAt = t + 20e-6; q.presEnd = t + 140e-6; q.presOn = false; q.state = "rom"; q.n = 0; q.sh = 0; q.out = null; q.next = null; if (h.reset) h.reset(t); }
        else if (!q.slotOut) bitIn(dur < 30e-6 ? 1 : 0, t);
      }
      q.lvl = dq ? 1 : 0;
    };
    return q;
  }


  // ---------------------------------------------------------------------------
  // Where a motion sensor's board points at t (3.360.0). The board's axes: X forward (its arrow), Y to its left,
  // Z up out of its face. The world's: X north, Y west, Z up. roll: right side down (°), pitch: nose up (°),
  // heading: clockwise from north (°), turning at rate (° a second, clockwise seen from above) and by hand in
  // Run live (hand). An accelerometer at rest reads 1 g up; the Earth's field here is 25 µT north and 43 µT
  // down (a dip of 60°, as in central Europe)
  // ---------------------------------------------------------------------------
  const D2R = Math.PI / 180, EARTH = [25, 0, -43];
  function pose(opt, hand, t) {
    const h = (+opt.heading || 0) + (hand || 0) + (+opt.rate || 0) * Math.max(0, t || 0);
    return { h: ((h % 360) + 360) % 360, r: +opt.roll || 0, p: +opt.pitch || 0, rate: +opt.rate || 0, temp: isFinite(+opt.temp) ? +opt.temp : 25 };
  }
  // a vector given in the world's axes, in the board's: Rᵀ·w with R = Rz(ψ)·Ry(θ)·Rx(φ), ψ = −heading,
  // θ = −pitch (a turn about +Y, to the left, tips the nose down), φ = roll
  function toBoard(P, w) {
    const ps = -P.h * D2R, th = -P.p * D2R, ph = P.r * D2R;
    const x = Math.cos(ps) * w[0] + Math.sin(ps) * w[1], y = -Math.sin(ps) * w[0] + Math.cos(ps) * w[1], z = w[2];
    const x2 = Math.cos(th) * x - Math.sin(th) * z, z2 = Math.sin(th) * x + Math.cos(th) * z;
    return [x2, Math.cos(ph) * y + Math.sin(ph) * z2, -Math.sin(ph) * y + Math.cos(ph) * z2];
  }
  // what the three sensors read: acc in g, gyro in ° a second, mag in µT; the board's turning is about the world's Z
  function motionAt(P) { return { acc: toBoard(P, [0, 0, 1]), gyro: toBoard(P, [0, 0, -P.rate]), mag: toBoard(P, EARTH), temp: P.temp }; }
  // the board's orientation as a unit quaternion (w, x, y, z), body to world
  function quatOf(P) {
    const c = a => Math.cos(a / 2), s = a => Math.sin(a / 2), ps = -P.h * D2R, th = -P.p * D2R, ph = P.r * D2R;
    return [c(ph) * c(th) * c(ps) + s(ph) * s(th) * s(ps), s(ph) * c(th) * c(ps) - c(ph) * s(th) * s(ps), c(ph) * s(th) * c(ps) + s(ph) * c(th) * s(ps), c(ph) * c(th) * s(ps) - s(ph) * s(th) * c(ps)];
  }
  const c16 = v => (Math.max(-32768, Math.min(32767, Math.round(v))) & 0xffff);
  // two I²C slaves in one chip (an IMU and the compass behind it): one bus to the circuit, either may pull SDA
  function i2cPair(a, b) {
    const q = { h: a.h, get nacks() { return a.nacks; }, get acked() { return a.acked + b.acked; }, get seen() { return a.seen; } };
    q.sample = (scl, sda, t) => { a.sample(scl, sda, t); b.sample(scl, sda, t); };
    q.reset = () => { a.reset(); b.reset(); };
    return q;
  }

  // ---------------------------------------------------------------------------
  // A chip
  // ---------------------------------------------------------------------------
  const dB = x => Math.pow(10, x / 20);
  function make(e) {
    const m = MODELS[e.chip] || MODELS.DS18B20, opt = e.opt || {}, keys = e.keys || [];
    const d = { id: e.id, e, m, opt, keys, chip: m.title, digital: m.digital, pulls: new Set(), lastPulls: "", warnings: [], frames: [], power: false, gSupply: 0, rev: 0, writes: 0, prev: {} };
    const warn = w => { if (!d.warnings.includes(w)) d.warnings.push(w); };
    const has = k => keys.includes(k);
    // a pin the circuit wires to something (not one left open)
    const wiredK = k => { const i = keys.indexOf(k); return i >= 0 && (!e.wired || !!e.wired[i]); };
    const pullOf = k => on => { if (on) d.pulls.add(k); else d.pulls.delete(k); };
    const changed = () => { d.rev++; };
    let bus = null, st = {}, ow = null, sp = null;
    let V = () => undefined;   // the voltage on a pin against the chip's ground, as the circuit has it now
    // A serial (UART) port on two pins, 8N1: its TX pin driven a bit at a time (push-pull, idle high) at the port's rate, its RX pin
    // read as a UART does, from the start bit's fall, each bit in its middle (from the level before an edge at that time). A board's
    // port on the other end reads and plays the same frames (sim-digital.js uartHear, uartPlay). baud: a number or a function
    function serial(rxK, txK, baud, onByte) {
      const rate = () => (typeof baud === "function" ? baud() : baud);
      const u = { q: [], tx: null, rx: null, lvl: null, sent: 0, got: 0, bad: 0 };   // (lvl: null until the line is first seen: a line that comes up from low is no start bit)
      d.drives = d.drives || new Set();
      const level = b => { if (!txK) return; const hi = d.drives.has(txK); if (!!b === hi && (b || d.pulls.has(txK))) return; d.drives.delete(txK); d.pulls.delete(txK); (b ? d.drives : d.pulls).add(txK); changed(); };
      level(1);
      // bytes to send from time t (after what is still going out)
      u.send = (bytes, t) => {
        for (const b of bytes) u.q.push(typeof b === "string" ? b.charCodeAt(0) & 255 : b & 255);
        if (!u.tx && u.q.length) u.tx = { next: t, k: 0, c: u.q.shift() };
      };
      u.say = (text, t) => u.send([...text].map(ch => ch.charCodeAt(0) & 255), t);
      // the line up to time t: the TX bits due, the RX bits sampled; rx the RX pin's level now (after an edge at t)
      u.step = (t, rx) => {
        const bit = 1 / rate();
        while (u.tx && t >= u.tx.next - 1e-12) {
          const x = u.tx; level(x.k === 0 ? 0 : x.k <= 8 ? (x.c >> (x.k - 1)) & 1 : 1);
          x.k++; x.next += bit;
          if (x.k > 9) { u.sent++; u.tx = u.q.length ? { next: x.next, k: 0, c: u.q.shift() } : null; }
        }
        if (rxK && rx !== undefined) {
          while (u.rx && u.rx.next <= t - 1e-12) {
            const h = u.rx;
            if (h.k < 8) { if (u.lvl) h.c |= 1 << h.k; h.k++; h.next += bit; }
            else { u.rx = null; if (u.lvl) { u.got++; onByte(h.c, h.next); } else u.bad++; }
          }
          if (!u.rx && u.lvl === 1 && rx === 0) u.rx = { next: t + 1.5 * bit, k: 0, c: 0 };
          u.lvl = rx;
        }
      };
      u.next = () => Math.min(u.tx ? u.tx.next : Infinity, u.rx ? u.rx.next + 1e-9 : Infinity);
      u.reset = () => { u.q = []; u.tx = null; u.rx = null; u.lvl = null; level(1); };
      return u;
    }

    // ---- DS18B20 ----
    function ds18b20() {
      const rom = romOf(opt.serial || e.id, 0x28);
      const raw = () => { const T = Math.max(-55, Math.min(125, +opt.temp === +opt.temp ? +opt.temp : 25)); const bits = 9 + ((st.cfg >> 5) & 3); const q = 1 << (12 - bits); return Math.round(T * 16 / q) * q; };
      const pad = () => { const p = [st.t & 255, (st.t >> 8) & 255, st.th, st.tl, st.cfg, 0xff, 0x0c, 0x10]; p.push(crc8(p)); return p; };
      // (the alarm flag: set by a conversion whose whole degrees are at or over TH, or at or under TL)
      const s8 = v => (v << 24) >> 24;
      const settle = t => { if (st.convEnd !== undefined && t >= st.convEnd) { st.t = st.convT; st.convEnd = undefined; const deg = (st.t << 16 >> 16) >> 4; st.alarm = deg >= s8(st.th) || deg <= s8(st.tl); } };
      st = { t: 0x0550, th: 75, tl: 70, cfg: 0x7f, convEnd: undefined, convs: 0, alarm: false };
      d.rom = rom;
      ow = oneWire({
        rom,
        alarm(t) { settle(t); return st.alarm; },
        command(c, t) {
          settle(t); d.writes++;
          if (c === 0x44) { const bits = 9 + ((st.cfg >> 5) & 3); st.convT = raw() & 0xffff; st.convEnd = t + 0.75 / (1 << (12 - bits)); st.convs++; return { out: tt => tt >= st.convEnd }; }
          if (c === 0xbe) return { out: pad() };
          if (c === 0x4e) return { in: 3, then: by => { st.th = by[0]; st.tl = by[1]; st.cfg = (by[2] & 0x60) | 0x1f; } };
          if (c === 0xb4) return { out: () => 1 };
          if (c === 0x48 || c === 0xb8) return null;
          warn(`it got the command 0x${c.toString(16).toUpperCase()}, which a DS18B20 does not know`);
          return null;
        }
      }, pullOf("DQ"));
      d.tick = t => ow.tick(t); d.nextEvent = () => ow.nextEvent();
      d.state = t => { settle(t === undefined ? Infinity : t); return { alarm: st.alarm, temp: (st.t << 16 >> 16) / 16, bits: 9 + ((st.cfg >> 5) & 3), set: +opt.temp === +opt.temp ? +opt.temp : 25, converted: st.convs, resets: ow.resets }; };
      d.busyNow = t => st.convEnd !== undefined && t < st.convEnd;
    }

    // ---- DHT11 and DHT22 (AM2302) (Aosong/ASAIR data sheets) ----
    // One data line, pulled up on the module. The host holds it low (DHT22 at least 0.8 ms, DHT11 at least 18 ms)
    // and lets it go: 30 µs later the sensor answers 80 µs low, 80 µs high, then 40 bits, each 50 µs low and a high
    // of 26 µs (0) or 70 µs (1), the last one followed by 50 µs low. The bytes: humidity, temperature (DHT22 in tenths,
    // sign in bit 15; DHT11 whole numbers with the tenths of the temperature in the 4th byte) and their sum.
    // Silent in the first second after power-up. The values are the part's Temperature and Humidity, clamped to
    // the sensor's range (DHT11: 0–50 °C, 20–90 %; DHT22: −40–80 °C, 0–99.9 %).
    function dht() {
      const d22 = m.title === "DHT22";
      st = { lvl: 1, tFall: -1, seq: null, i: 0, reads: 0, short: 0, early: 0, last: null };
      const num = (v, dflt) => (isFinite(+v) && v !== "" && v !== undefined && v !== null ? +v : dflt);
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const values = () => {
        const T = num(opt.temp, 25), H = num(opt.hum, 50);
        const t = d22 ? clamp(T, -40, 80) : clamp(T, 0, 50), h = d22 ? clamp(H, 0, 99.9) : clamp(H, 20, 90);
        if (t !== T || h !== H) warn(`${m.title} reads ${d22 ? "−40…80 °C and 0…99.9 %" : "0…50 °C and 20…90 %"}: the reading stops at ${t} °C, ${h} %`);
        return { t, h };
      };
      const frame = () => {
        const { t, h } = values(); let b;
        if (d22) { const H = Math.round(h * 10), T = Math.round(Math.abs(t) * 10); b = [H >> 8, H & 255, ((T >> 8) & 0x7f) | (t < 0 ? 0x80 : 0), T & 255]; }
        else { const T10 = Math.round(t * 10); b = [Math.round(h), 0, Math.floor(T10 / 10), T10 % 10]; }
        b.push((b[0] + b[1] + b[2] + b[3]) & 255);
        st.last = { t, h, bytes: b.slice() };
        return b;
      };
      const pull = pullOf("DATA");
      const answer = t => {
        const b = frame(), seq = []; let tt = t + 30e-6;
        const lo = dur => { seq.push([tt, true]); tt += dur; }, hi = dur => { seq.push([tt, false]); tt += dur; };
        lo(80e-6); hi(80e-6);
        b.forEach(by => { for (let i = 7; i >= 0; i--) { lo(50e-6); hi((by >> i) & 1 ? 70e-6 : 26e-6); } });
        lo(50e-6); seq.push([tt, false]);
        st.seq = seq; st.i = 0; st.reads++; changed();
      };
      d.tick = t => {
        while (st.seq && st.i < st.seq.length && st.seq[st.i][0] <= t + 1e-12) { pull(st.seq[st.i][1]); st.i++; }
        if (st.seq && st.i >= st.seq.length) { st.seq = null; st.lvl = 1; st.tFall = -1; }
      };
      d.nextEvent = () => (st.seq ? st.seq[st.i][0] : Infinity);
      d.wake = () => (st.seq ? st.seq[st.i][0] : Infinity);
      d.onSample = (t, now) => {
        if (st.seq) return;
        const v = now.DATA;
        if (v === 0 && st.lvl === 1) st.tFall = t;
        else if (v === 1 && st.lvl === 0 && st.tFall >= 0) {
          const low = t - st.tFall, need = d22 ? 0.8e-3 : 18e-3;
          if (t < (d.onAt || 0) + 1) { st.early++; warn(`the host asked for a reading ${Math.round((t - (d.onAt || 0)) * 1000)} ms after power-up: a ${m.title} answers only after 1 s`); }
          else if (low >= need * 0.9) answer(t);
          else if (low > 20e-6) { st.short++; warn(`the start signal was ${(low * 1000).toFixed(2)} ms low: a ${m.title} needs ${d22 ? "at least 1 ms" : "at least 18 ms"}`); }
        }
        if (v !== undefined) st.lvl = v;
      };
      d.state = () => ({ temp: st.last ? st.last.t : values().t, hum: st.last ? st.last.h : values().h, reads: st.reads, bytes: st.last ? st.last.bytes : null, busy: !!st.seq, early: st.early, short: st.short });
    }

    // the Sensirion CRC-8 (polynomial 0x31, start 0xFF), also the AHT20's
    const crc31 = bytes => { let c = 0xff; bytes.forEach(b => { c ^= b; for (let i = 0; i < 8; i++) c = c & 0x80 ? ((c << 1) ^ 0x31) & 255 : (c << 1) & 255; }); return c; };

    // ---- BH1750 (ROHM BH1750FVI) ----
    // Light in lux to a 16-bit count: lux × 1.2 × MTreg/69 (H-resolution mode 2: twice that, in half counts).
    // Commands: power down 0x00, on 0x01, reset 0x07 (clears the count, only when on), continuous H 0x10 (120 ms),
    // H2 0x11, L 0x13 (16 ms, 4-lx steps), one-time 0x20/0x21/0x23 (then it powers down), MTreg 0x40|hi3, 0x60|lo5.
    // Times scale with MTreg. ADDR low: 0x23, high: 0x5C. The count read is the last finished measurement.
    function bh1750() {
      st = { on: false, mode: 0, mt: 69, count: 0, end: Infinity, reads: 0, meas: 0, mtHi: null };
      const lux = () => Math.max(0, isFinite(+opt.lux) && opt.lux !== "" ? +opt.lux : 100);
      const dur = md => ((md & 3) === 3 ? 16e-3 : 120e-3) * st.mt / 69;
      const counts = md => {
        let c = lux() * 1.2 * st.mt / 69 * ((md & 3) === 1 ? 2 : 1);
        if ((md & 3) === 3) c = Math.floor(c / 4) * 4;
        return Math.min(65535, Math.max(0, Math.round(c)));
      };
      const settle = t => {
        while (st.end <= t + 1e-12) {
          st.count = counts(st.mode); st.meas++;
          if (st.mode & 0x20) { st.end = Infinity; st.on = false; st.mode = 0; }
          else st.end += dur(st.mode);
        }
      };
      const start = (md, t) => { st.mode = md; st.on = true; st.end = t + dur(md); };
      bus = i2c({
        addr: () => (d.prev.ADDR ? 0x5c : 0x23),
        start(rd, t) { settle(t); },
        write(b, i, t) {
          settle(t); d.writes++;
          if (b === 0x00) { st.on = false; st.end = Infinity; st.mode = 0; }
          else if (b === 0x01) st.on = true;
          else if (b === 0x07) { if (st.on) st.count = 0; }
          else if ([0x10, 0x11, 0x13, 0x20, 0x21, 0x23].includes(b)) start(b, t);
          else if ((b & 0xf8) === 0x40) { st.mt = ((b & 7) << 5) | (st.mt & 31); if (st.mode) st.end = Math.max(st.end, t + dur(st.mode)); }
          else if ((b & 0xe0) === 0x60) { st.mt = (st.mt & 0xe0) | (b & 31); if (st.mt < 31) warn(`MTreg ${st.mt} is under the BH1750's 31`); }
          else warn(`it got 0x${b.toString(16).toUpperCase().padStart(2, "0")}, which a BH1750 does not know`);
          changed();
        },
        read(i, t) { settle(t); if (i === 0) st.reads++; return i === 0 ? st.count >> 8 : i === 1 ? st.count & 255 : 0xff; }
      }, pullOf("SDA"));
      d.state = t => { if (t !== undefined) settle(t); const md = { 0x10: "continuous H", 0x11: "continuous H2", 0x13: "continuous L", 0x20: "one-time H", 0x21: "one-time H2", 0x23: "one-time L" }[st.mode] || (st.on ? "on, idle" : "powered down"); return { lux: lux(), count: st.count, mode: md, mt: st.mt, measured: st.meas, reads: st.reads }; };
    }

    // ---- AHT20 (ASAIR) ----
    // I²C at 0x38. Status byte: bit 7 busy, bit 3 calibrated (set from the factory). 0xAC 0x33 0x00 starts a
    // measurement (80 ms); then 7 bytes: status, 20 bits of humidity (RH = S/2²⁰ × 100 %), 20 bits of temperature
    // (T = S/2²⁰ × 200 − 50 °C), CRC-8. 0xBA resets (20 ms), 0xBE/0xE1 0x08 0x00 initialise (both taken).
    // A status read in the first 40 ms after power-up reads busy.
    function aht20() {
      st = { end: -1, data: null, cmd: [], meas: 0, reads: 0 };
      const num = (v, dflt) => (isFinite(+v) && v !== "" && v !== undefined && v !== null ? +v : dflt);
      const status = t => ((t < (d.onAt || 0) + 40e-3 || t < st.end) ? 0x80 : 0) | 0x18;
      const measure = () => {
        const h = Math.max(0, Math.min(100, num(opt.hum, 50))), T = Math.max(-40, Math.min(85, num(opt.temp, 25)));
        const H = Math.min(0xfffff, Math.round(h / 100 * 0x100000)), TT = Math.min(0xfffff, Math.round((T + 50) / 200 * 0x100000));
        st.data = [H >> 12 & 255, H >> 4 & 255, ((H & 15) << 4) | (TT >> 16 & 15), TT >> 8 & 255, TT & 255]; st.meas++;
      };
      bus = i2c({
        addr: () => 0x38,
        start(rd) { if (!rd) st.cmd = []; },
        write(b, i, t) {
          st.cmd.push(b); d.writes++;
          if (st.cmd.length === 1 && b === 0xba) { st.end = t + 20e-3; st.data = null; }
          if (st.cmd.length === 3 && st.cmd[0] === 0xac) { if (st.cmd[1] !== 0x33) warn("its measure command is 0xAC 0x33 0x00"); st.end = t + 80e-3; measure(); }
        },
        read(i, t) {
          const s = status(t);
          if (i === 0) { st.reads++; return s; }
          const b = (s & 0x80) || !st.data ? null : st.data;
          if (!b) return i < 6 ? 0 : 0xff;
          if (i <= 5) return b[i - 1];
          if (i === 6) return crc31([s, ...b]);
          return 0xff;
        }
      }, pullOf("SDA"));
      d.state = t => ({ temp: num(opt.temp, 25), hum: num(opt.hum, 50), busy: t !== undefined && status(t) >= 0x80, measured: st.meas, reads: st.reads });
    }

    // ---- SHT31 (Sensirion SHT3x-DIS) ----
    // I²C at 0x44 (ADDR high: 0x45). 16-bit commands: single shot 0x2400/0x240B/0x2416 (high/medium/low
    // repeatability, 15/6/4 ms; while it measures it NACKs a read) and with clock stretching 0x2C06/0x2C0D/0x2C10
    // (here the data are ready at once), status 0xF32D, clear 0x3041, soft reset 0x30A2, heater 0x306D/0x3066.
    // Data: T = −45 + 175·S/65535 °C, RH = 100·S/65535 %, each word with its CRC-8. The heater warms it by about
    // 3 °C here (its few milliwatts; the real rise depends on the board), and the humidity read drops to match.
    function sht31() {
      st = { cmd: [], end: -1, data: null, heater: false, status: 0x0010, meas: 0, reads: 0, last: null };
      const num = (v, dflt) => (isFinite(+v) && v !== "" && v !== undefined && v !== null ? +v : dflt);
      const psat = T => 6.112 * Math.exp(17.62 * T / (243.12 + T));
      const now = () => {
        const T0 = num(opt.temp, 25), H0 = Math.max(0, Math.min(100, num(opt.hum, 50)));
        if (!st.heater) return { t: T0, h: H0 };
        const T = T0 + 3; return { t: T, h: Math.min(100, H0 * psat(T0) / psat(T)) };
      };
      const word = v => { const w = [v >> 8 & 255, v & 255]; w.push(crc31(w)); return w; };
      const measure = (t, dur) => {
        const { t: T, h } = now(), sT = Math.max(0, Math.min(65535, Math.round((T + 45) / 175 * 65535))), sH = Math.max(0, Math.min(65535, Math.round(h / 100 * 65535)));
        st.data = [...word(sT), ...word(sH)]; st.end = t + dur; st.meas++; st.last = { t: T, h };
      };
      const command = (c, t) => {
        d.writes++;
        const single = { 0x2400: 15e-3, 0x240b: 6e-3, 0x2416: 4e-3 }, stretch = { 0x2c06: 0, 0x2c0d: 0, 0x2c10: 0 };
        if (c in single) measure(t, single[c]);
        else if (c in stretch) measure(t, 0);
        else if (c === 0xf32d) st.data = word(st.status | (st.heater ? 0x2000 : 0));
        else if (c === 0x3041) st.status &= ~0x8013;
        else if (c === 0x30a2) { st.heater = false; st.status = 0x0010; st.data = null; st.end = t + 1.5e-3; }
        else if (c === 0x306d) st.heater = true;
        else if (c === 0x3066) st.heater = false;
        else { st.status |= 0x0002; warn(`it got the command 0x${c.toString(16).toUpperCase().padStart(4, "0")}, which this simulation of the SHT31 does not take (periodic modes are not simulated)`); }
        changed();
      };
      bus = i2c({
        addr: () => (d.prev.ADDR ? 0x45 : 0x44),
        busy: (rd, t) => t < st.end,
        start(rd) { if (!rd) st.cmd = []; },
        write(b, i, t) { st.cmd.push(b); if (st.cmd.length === 2) command((st.cmd[0] << 8) | st.cmd[1], t); },
        read(i) { if (i === 0) st.reads++; const v = st.data && i < st.data.length ? st.data[i] : 0xff; if (st.data && i === st.data.length - 1) st.data = null; return v; }
      }, pullOf("SDA"));
      d.state = () => { const v = st.last || now(); return { temp: v.t, hum: v.h, heater: st.heater, measured: st.meas, reads: st.reads }; };
    }

    // ---- BME280 and BMP280 (Bosch BST-BME280-DS002, BST-BMP280-DS001) ----
    // I²C at 0x76 (SDO low) or 0x77 (high); chip id 0x60 (BME280) or 0x58 (BMP280). Trimming values as a typical part
    // (the data sheet's example for temperature and pressure); the raw readings are those that the data sheet's own
    // compensation turns back into the part's Temperature, Pressure (and Humidity): found by bisection on the 20-bit
    // (16-bit humidity) codes. A measurement takes 1 + 2·osrs_t + 2·osrs_p + 0.5 (+ 2·osrs_h + 0.5) ms; in normal mode
    // one starts every measurement + standby; forced mode measures once and sleeps. Until the first one ends the data
    // registers hold their reset values (0x80000, 0x8000). Soft reset 0xB6 at 0xE0; status bit 3 measuring, bit 0
    // copying the trimming (2 ms after a reset). The IIR filter only smooths changes: with steady values it is not needed.
    function bme280() {
      const hum = m.title === "BME280";
      const cal = { T1: 27504, T2: 26435, T3: -1000, P1: 36477, P2: -10685, P3: 3024, P4: 2855, P5: 140, P6: -7, P7: 15500, P8: -14600, P9: 6000, H1: 75, H2: 362, H3: 0, H4: 313, H5: 50, H6: 30 };
      const r = new Uint8Array(256);
      const le = (a, v) => { r[a] = v & 255; r[a + 1] = (v >> 8) & 255; };
      le(0x88, cal.T1); le(0x8a, cal.T2); le(0x8c, cal.T3); ["P1", "P2", "P3", "P4", "P5", "P6", "P7", "P8", "P9"].forEach((k, i) => le(0x8e + 2 * i, cal[k]));
      if (hum) { r[0xa1] = cal.H1; le(0xe1, cal.H2); r[0xe3] = cal.H3; r[0xe4] = (cal.H4 >> 4) & 255; r[0xe5] = (cal.H4 & 15) | ((cal.H5 & 15) << 4); r[0xe6] = (cal.H5 >> 4) & 255; r[0xe7] = cal.H6 & 255; }
      const num = (v, dflt) => (isFinite(+v) && v !== "" && v !== undefined && v !== null ? +v : dflt);
      // the data sheet's integer compensation (section 4.2.3 / 8.2)
      const tFine = aT => { const v1 = (((aT >> 3) - (cal.T1 << 1)) * cal.T2) >> 11, q = (aT >> 4) - cal.T1, v2 = (((q * q) >> 12) * cal.T3) >> 14; return v1 + v2; };
      const tOf = aT => ((tFine(aT) * 5 + 128) >> 8) / 100;
      const pOf = (aP, tf) => {
        const B = BigInt; let v1 = B(tf) - 128000n, v2 = v1 * v1 * B(cal.P6);
        v2 += (v1 * B(cal.P5)) << 17n; v2 += B(cal.P4) << 35n;
        v1 = ((v1 * v1 * B(cal.P3)) >> 8n) + ((v1 * B(cal.P2)) << 12n);
        v1 = (((1n << 47n) + v1) * B(cal.P1)) >> 33n;
        if (v1 === 0n) return 0;
        let p = 1048576n - B(aP); p = (((p << 31n) - v2) * 3125n) / v1;
        const a1 = (B(cal.P9) * (p >> 13n) * (p >> 13n)) >> 25n, a2 = (B(cal.P8) * p) >> 19n;
        p = ((p + a1 + a2) >> 8n) + (B(cal.P7) << 4n);
        return Number(p) / 256;
      };
      const hOf = (aH, tf) => {
        let x = tf - 76800;
        x = (((((aH << 14) - (cal.H4 << 20) - cal.H5 * x) + 16384) >> 15) * (((((((x * cal.H6) >> 10) * (((x * cal.H3) >> 11) + 32768)) >> 10) + 2097152) * cal.H2 + 8192) >> 14));
        x = x - (((((x >> 15) * (x >> 15)) >> 7) * cal.H1) >> 4);
        x = Math.max(0, Math.min(419430400, x));
        return (x >> 12) / 1024;
      };
      // the smallest code whose value is at least the target (rising), or the largest whose value is at least it (falling)
      const bisect = (f, lo, hi, want, rising) => { while (hi - lo > 1) { const mid = (lo + hi) >> 1; if ((f(mid) >= want) === rising) hi = mid; else lo = mid; } return rising ? hi : lo; };
      const codes = () => {
        const T = Math.max(-40, Math.min(85, num(opt.temp, 25))), P = Math.max(300, Math.min(1100, num(opt.press, 1013.25))) * 100, H = Math.max(0, Math.min(100, num(opt.hum, 50)));
        const aT = bisect(tOf, 0, 1 << 20, T - 0.005, true), tf = tFine(aT);
        const aP = bisect(a => pOf(a, tf), 0, 1 << 20, P, false), aH = hum ? bisect(a => hOf(a, tf), 0, 65535, H - 0.0005, true) : 0x8000;
        return { aT, aP, aH, T: tOf(aT), P: pOf(aP, tf), H: hum ? hOf(aH, tf) : null };
      };
      const os = v => [0, 1, 2, 4, 8, 16][Math.min(5, v)] || 0;
      const sb = v => (hum ? [0.5, 62.5, 125, 250, 500, 1000, 10, 20] : [0.5, 62.5, 125, 250, 500, 1000, 2000, 4000])[v & 7] * 1e-3;
      st = { ptr: 0, first: true, t0: null, mode: 0, end: -1, valid: false, reset: -1, meas: 0, reads: 0, last: null };
      const tMeas = () => { const ot = os(r[0xf4] >> 5), op = os((r[0xf4] >> 2) & 7), oh = hum ? os(r[0xf2] & 7) : 0; return (1 + 2 * ot + (op ? 2 * op + 0.5 : 0) + (oh ? 2 * oh + 0.5 : 0)) * 1e-3; };
      const latch = () => {
        const c = codes(), ot = r[0xf4] >> 5, op = (r[0xf4] >> 2) & 7, oh = hum ? r[0xf2] & 7 : 0;
        if (op) { r[0xf7] = c.aP >> 12; r[0xf8] = (c.aP >> 4) & 255; r[0xf9] = (c.aP & 15) << 4; } else { r[0xf7] = 0x80; r[0xf8] = 0; r[0xf9] = 0; }
        if (ot) { r[0xfa] = c.aT >> 12; r[0xfb] = (c.aT >> 4) & 255; r[0xfc] = (c.aT & 15) << 4; } else { r[0xfa] = 0x80; r[0xfb] = 0; r[0xfc] = 0; }
        if (hum) { if (oh) { r[0xfd] = c.aH >> 8; r[0xfe] = c.aH & 255; } else { r[0xfd] = 0x80; r[0xfe] = 0; } }
        st.meas++; st.last = c;
      };
      const reset = t => { r[0xf2] = 0; r[0xf4] = 0; r[0xf5] = 0; r[0xf7] = 0x80; r[0xf8] = 0; r[0xf9] = 0; r[0xfa] = 0x80; r[0xfb] = 0; r[0xfc] = 0; r[0xfd] = 0x80; r[0xfe] = 0; st.mode = 0; st.t0 = null; st.end = -1; st.reset = t + 2e-3; };
      reset(-1);
      // measurements up to t: normal mode, one per period from t0; forced, the one that ends at st.end
      const settle = t => {
        if (st.mode === 3 && st.t0 !== null) { if (t >= st.t0 + tMeas()) latch(); }
        else if (st.mode === 1 && st.end >= 0 && t >= st.end) { latch(); st.end = -1; st.mode = 0; r[0xf4] &= 0xfc; }
      };
      const measuring = t => {
        if (st.mode === 3 && st.t0 !== null) { const per = tMeas() + sb(r[0xf5] >> 5), ph = (t - st.t0) % per; return ph < tMeas(); }
        return st.mode === 1 && st.end >= 0 && t < st.end;
      };
      const status = t => (measuring(t) ? 0x08 : 0) | (t < st.reset ? 0x01 : 0);
      bus = i2c({
        addr: () => (d.prev.SDO ? 0x77 : 0x76),
        start(rd) { if (!rd) st.first = true; },
        write(b, i, t) {
          settle(t);
          if (st.first) { st.ptr = b; st.first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 255; d.writes++;
          if (a === 0xe0) { if (b === 0xb6) reset(t); return; }
          if (a === 0xf2 && hum) { r[0xf2] = b & 7; return; }
          if (a === 0xf5) { r[0xf5] = b & 0xfd; return; }
          if (a === 0xf4) {
            r[0xf4] = b; const md = b & 3;
            if (md === 3) { if (st.mode !== 3) st.t0 = t; st.mode = 3; }
            else if (md === 1 || md === 2) { st.mode = 1; st.end = t + tMeas(); }
            else { st.mode = 0; st.t0 = null; }
            changed(); return;
          }
        },
        read(i, t) {
          settle(t);
          const a = st.ptr; st.ptr = (st.ptr + 1) & 255; if (a === 0xf7 || a === 0xfa) st.reads++;
          if (a === 0xd0) return hum ? 0x60 : 0x58;
          if (a === 0xf3) return status(t);
          if (a === 0xe0) return 0;
          if (!hum && (a === 0xf2 || a === 0xfd || a === 0xfe || a >= 0xe1 && a <= 0xe7 || a === 0xa1)) return 0;
          return r[a];
        }
      }, pullOf("SDA"));
      d.onSample = (t, now) => { st.tNow = t; if (wiredK("CSB") && now.CSB === 0 && !st.saidSpi) { st.saidSpi = true; warn("CSB is low: that selects its SPI interface, which is not simulated here (leave CSB high or open for I²C)"); } };
      d.state = t => { if (t !== undefined) settle(t); const c = st.last || codes(); return { temp: +c.T.toFixed(2), press: +(c.P / 100).toFixed(2), hum: c.H === null ? null : +c.H.toFixed(2), mode: ["sleep", "forced", "forced", "normal"][r[0xf4] & 3], measured: st.meas, reads: st.reads }; };
    }

    // ---- MCP4725 ----
    function mcp4725() {
      st = { code: 0, pd: 0 };
      const base = opt.addr === "62" ? 0x62 : 0x60;
      let buf = [];
      bus = i2c({
        addr: () => base | (d.prev.A0 ? 1 : 0),
        start() { buf = []; },
        write(b) {
          buf.push(b);
          if ((buf[0] & 0xc0) === 0) { if (buf.length === 2) { st.pd = (buf[0] >> 4) & 3; st.code = ((buf[0] & 15) << 8) | buf[1]; buf = []; d.writes++; changed(); } }
          else if (buf.length === 3) { st.pd = (buf[0] >> 1) & 3; st.code = (buf[1] << 4) | (buf[2] >> 4); if ((buf[0] & 0xe0) === 0x60) { st.eeprom = st.code; st.eepd = st.pd; } buf = []; d.writes++; changed(); }
        },
        // the general call: 0x06 resets the chip (the DAC register takes the EEPROM's value again), 0x09 wakes it up
        general(b) {
          if (b === 0x06) { st.code = st.eeprom || 0; st.pd = st.eepd || 0; d.writes++; changed(); return true; }
          if (b === 0x09) { st.pd = 0; d.writes++; changed(); return true; }
          return false;
        },
        read(i) { const r = [0xc0 | (st.pd << 1), st.code >> 4, (st.code & 15) << 4, 0, 0]; return r[i % 5]; }
      }, pullOf("SDA"));
      // the output: a share of VDD behind 1 Ω (powered down: 1 kΩ, 100 kΩ or 500 kΩ to ground)
      d.stamps = () => {
        if (!d.power || !has("OUT")) return [];
        if (st.pd) return [["g", "OUT", "_gnd", 1 / [1, 1e3, 100e3, 500e3][st.pd]]];
        return [["g", "OUT", "_gnd", 1], ["gm", "OUT", "_gnd", "_vdd", "_gnd", st.code / 4096]];
      };
      d.state = () => ({ code: st.code, out: st.pd ? 0 : (d.vddNow || 0) * st.code / 4096, pd: st.pd });
    }

    // ---- AS5600 ----
    // The magnet's angle at t: where it was set, turned on at its speed, and by hand (d.turn, Run live). Its
    // registers by the datasheet; the address pointer moves on after each byte read. ANGLE is RAW ANGLE scaled
    // between ZPOS and MPOS (or over MANG from ZPOS); OUT is ANGLE's share of VCC behind 50 Ω
    function as5600() {
      const K = d.keep || (d.keep = { hand: 0 });
      st = { ptr: 0, reg: new Uint8Array(256), reads: 0, q: -1 };
      const mag = opt.magnet || "ok";
      const deg = t => { const a = (+opt.angle || 0) + K.hand + 360 * (+opt.spin || 0) * Math.max(0, t || 0); return a; };
      const raw = t => { let a = deg(t) % 360; if (a < 0) a += 360; let r = Math.floor(a / 360 * 4096) % 4096; if (d.prev.DIR) r = (4096 - r) % 4096; return mag === "none" ? 0 : r; };
      const u12 = i => ((st.reg[i] & 15) << 8) | st.reg[i + 1];
      const scaled = r => {
        const z = u12(0x01), mp = u12(0x03), ma = u12(0x05);
        const span = mp ? ((mp - z) % 4096 + 4096) % 4096 : ma ? ma : 4096;
        if (!span || span === 4096) return ((r - z) % 4096 + 4096) % 4096;
        const x = ((r - z) % 4096 + 4096) % 4096;
        return Math.min(4095, Math.round(x * 4096 / span));
      };
      const regAt = (i, t) => {
        const r = raw(t), a = scaled(r), agc = mag === "weak" ? 255 : mag === "strong" ? 0 : 128, mg = mag === "none" ? 0 : mag === "weak" ? 400 : mag === "strong" ? 3800 : 2000;
        switch (i) {
          case 0x0b: return mag === "none" ? 0 : mag === "weak" ? 0x30 : mag === "strong" ? 0x28 : 0x20;
          case 0x0c: return r >> 8; case 0x0d: return r & 255;
          case 0x0e: return a >> 8; case 0x0f: return a & 255;
          case 0x1a: return agc; case 0x1b: return mg >> 8; case 0x1c: return mg & 255;
          default: return st.reg[i];
        }
      };
      let first = true;
      bus = i2c({
        addr: () => 0x36,
        start(rd) { first = !rd; },
        write(b) { if (first) { st.ptr = b; first = false; return; } if (st.ptr <= 0x08) { st.reg[st.ptr] = b; changed(); } else if (st.ptr === 0xff) warn("it got a BURN command: a real AS5600 writes its settings for good (only three times in its life); not done here"); st.ptr = (st.ptr + 1) & 255; d.writes++; },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & 255; st.reads++; return v; }
      }, pullOf("SDA"));
      d.turn = (n) => { K.hand += n; changed(); };
      // OUT follows the angle, in 1024 steps a turn (the next step wakes the circuit)
      d.onSample = t => { const q = Math.floor(scaled(raw(t)) / 4); if (q !== st.q) { st.q = q; st.t = t; changed(); } st.tNow = t; };
      d.wake = () => {
        const w = 360 * (+opt.spin || 0); if (!w || st.tNow === undefined || mag === "none") return Infinity;
        const per = 360 / 1024, a = deg(st.tNow), nx = w > 0 ? (Math.floor(a / per + 1e-9) + 1) * per : (Math.ceil(a / per - 1e-9) - 1) * per;
        return st.tNow + Math.abs(nx - a) / Math.abs(w) + 1e-9;
      };
      d.stamps = () => {
        if (!d.power || !has("OUT")) return [];
        return [["g", "OUT", "_gnd", 1 / 50], ["gm", "OUT", "_gnd", "_vdd", "_gnd", Math.max(0, st.q) * 4 / 4096 / 50]];
      };
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, r = raw(tt), a = scaled(r); return { deg: ((deg(tt) % 360) + 360) % 360, raw: r, angle: a, md: mag !== "none", ml: mag === "weak", mh: mag === "strong", out: (d.vddNow || 0) * Math.max(0, st.q) * 4 / 4096, reads: st.reads, hand: K.hand }; };
    }

    // ---- AS5048B ----
    // ams AS5048B (datasheet v1-04): 14-bit angle at 0xFE (bits 13..6) and 0xFF (bits 5..0), less the zero position
    // at 0x16/0x17; DIAG 0xFB (OCF bit 0, COF 1, COMP low 2: field too strong, COMP high 3: too weak), AGC 0xFA (0 a
    // strong field, 255 a weak one), MAGNITUDE 0xFC/0xFD. Address 0x40 + A2·2 + A1, its OTP bits at 0x15 (the top
    // one inverted). PWM: 1 kHz, 4119 clocks a period, high for 16 + the 12-bit angle
    function as5048b() {
      const K = d.keep || (d.keep = { hand: 0 });
      st = { ptr: 0, reg: new Uint8Array(256), reads: 0, pwm: 0 };
      const mag = opt.magnet || "ok", per = 1e-3, t0 = d.onAt || 0;
      const deg = t => (+opt.angle || 0) + K.hand + 360 * (+opt.spin || 0) * Math.max(0, t || 0);
      const raw = t => { let a = deg(t) % 360; if (a < 0) a += 360; return mag === "none" ? 0 : Math.floor(a / 360 * 16384) % 16384; };
      const zero = () => ((st.reg[0x16] << 6) | (st.reg[0x17] & 63)) & 16383;
      const angle = t => ((raw(t) - zero()) % 16384 + 16384) % 16384;
      const regAt = (i, t) => {
        const a = angle(t), mg = mag === "none" ? 0 : mag === "weak" ? 600 : mag === "strong" ? 12000 : 3500;
        switch (i) {
          case 0xfa: return mag === "ok" ? 128 : mag === "strong" ? 0 : 255;
          case 0xfb: return 1 | (mag === "strong" ? 4 : mag === "ok" ? 0 : 8);
          case 0xfc: return mg >> 6; case 0xfd: return mg & 63;
          case 0xfe: return a >> 6; case 0xff: return a & 63;
          default: return st.reg[i];
        }
      };
      const addr = () => (((st.reg[0x15] & 31) << 2) | (d.prev.A2 ? 2 : 0) | (d.prev.A1 ? 1 : 0)) ^ 0x40;
      let first = true;
      bus = i2c({
        addr,
        start(rd) { first = !rd; },
        write(b) {
          if (first) { st.ptr = b; first = false; return; }
          if (st.ptr === 0x03 || st.ptr === 0x15 || st.ptr === 0x16 || st.ptr === 0x17) { st.reg[st.ptr] = st.ptr === 0x16 ? b : st.ptr === 0x17 ? b & 63 : b; changed(); }
          if (st.ptr === 0x03 && (b & 8)) warn("it got a BURN command: a real AS5048B writes its zero position or address for good (once); here it keeps them for the run only");
          st.ptr = (st.ptr + 1) & 255; d.writes++;
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & 255; st.reads++; return v; }
      }, pullOf("SDA"));
      d.turn = n => { K.hand += n; changed(); };
      // PWM, when wired: high from each period's start for (16 + angle12) of its 4119 clocks
      const pwmOn = wiredK("PWM");
      d.drives = new Set();
      const setPwm = b => { if (b !== st.pwm) { st.pwm = b; if (b) { d.pulls.delete("PWM"); d.drives.add("PWM"); } else { d.drives.delete("PWM"); d.pulls.add("PWM"); } changed(); } };
      const highFor = t => (16 + (mag === "none" ? 0 : angle(t) >> 2)) / 4119 * per;
      if (pwmOn) d.pulls.add("PWM");
      d.onSample = t => {
        st.tNow = t;
        if (!pwmOn || t < t0) return;
        const k = Math.floor((t - t0) / per + 1e-9), ph = t - t0 - k * per;
        setPwm(ph < highFor(t0 + k * per) - 1e-12 ? 1 : 0);
      };
      d.wake = () => {
        if (!pwmOn || st.tNow === undefined) return Infinity;
        const t = Math.max(st.tNow, t0), k = Math.floor((t - t0) / per + 1e-9), s = t0 + k * per, fall = s + highFor(s);
        return t < fall - 1e-12 ? fall : s + per;
      };
      d.check = () => {
        const v = d.vddNow || 0, v3 = V("VDD3V");
        if (v > 0.5 && v < 4.5 && !(wiredK("VDD3V") && v3 !== undefined && Math.abs(v3 - v) < 0.1)) warn(`its VDD5V is at ${v.toFixed(2)} V: below 4.5 V its regulator drops out. For 3.3 V tie VDD3V to VDD5V`);
      };
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, a = angle(tt); return { deg: ((deg(tt) % 360) + 360) % 360, raw: raw(tt), angle: a, zero: zero(), weak: mag === "weak" || mag === "none", strong: mag === "strong", none: mag === "none", reads: st.reads, addr: addr(), duty: pwmOn ? highFor(tt) / per : null, hand: K.hand }; };
    }

    // ---- MPR121 ----
    // NXP MPR121 (datasheet rev 4): each electrode is charged with CDC µA for CDT µs and its voltage read, 10 bits of
    // its supply (the breakout's 3.3 V): the pad's own 12 pF reads about 207 with the Adafruit library's 16 µA and
    // 0.5 µs, a finger's 6 pF more takes it to about 138. An electrode is touched when its baseline less its filtered
    // data is over its touch threshold (0x41 + 2n), let go under its release threshold (0x42 + 2n). Running (ECR, 0x5E,
    // electrodes enabled) it takes writes only to ECR and the GPIO registers. Starting to run loads the baseline (CL:
    // 10 its 5 top bits, 11 all of it); then it tracks the data while not touched (here after 50 ms). IRQ goes low
    // when the touch status changes, high again when 0x00 or 0x01 is read. 0x80 = 0x63 resets it
    function mpr121() {
      const K = d.keep || (d.keep = { hand: 0 });
      st = { ptr: 0, reg: new Uint8Array(256), reads: 0, base: new Array(13).fill(0), touched: 0, irq: false, runAt: -1, cnt: 0 };
      const reset = () => { st.reg.fill(0); st.reg[0x5c] = 0x10; st.reg[0x5d] = 0x24; st.touched = 0; st.base.fill(0); st.runAt = -1; st.cnt = 0; setIrq(false); };
      const setIrq = on => { if (on !== st.irq) { st.irq = on; pullOf("IRQ")(on); changed(); } };
      // the finger set in the inspector lands at opt.at (s) into the run, so a sketch has its baselines first; the
      // wheel in Run live moves it on from there (K.hand electrodes)
      const landAt = isFinite(+opt.at) ? Math.max(0, +opt.at) : 0.1;
      const finger = () => { const f0 = Math.round(+(opt.finger === undefined || opt.finger === "" ? -1 : opt.finger)), on = (st.tNow || 0) >= landAt - 1e-12 ? f0 : -1, f = on + K.hand; return f >= 0 && f <= 11 ? f : -1; };
      const vref = () => Math.min(3.3, d.vddNow || 0);
      const data = k => {
        if (k >= st.cnt) return 0;
        const g1 = st.reg[0x5c] & 63, g2 = (st.reg[0x5d] >> 5) & 7, c1 = st.reg[0x5f + k] & 63, c2 = (st.reg[0x6c + (k >> 1)] >> (k & 1 ? 4 : 0)) & 7;
        const I = (c1 || g1) * 1e-6, n = c2 || g2, T = n ? 0.5e-6 * (1 << (n - 1)) : 0, C = 12e-12 + (finger() === k ? 6e-12 : 0), vr = vref();
        if (!vr) return 0;
        return Math.max(0, Math.min(1023, Math.round(I * T / C / vr * 1024)));
      };
      // the touch status and baselines as of t
      const settle = t => {
        if (t !== undefined && t > (st.tNow || 0)) st.tNow = t;
        if (st.cnt === 0) return;
        let s = st.touched;
        for (let k = 0; k < st.cnt; k++) {
          const v = data(k), dl = st.base[k] - v, on = (s >> k) & 1;
          if (on && dl < st.reg[0x42 + 2 * k]) s &= ~(1 << k);
          else if (!on && dl > st.reg[0x41 + 2 * k]) s |= 1 << k;
          if (!((s >> k) & 1) && t - st.runAt >= 0.05 && ((st.reg[0x5e] >> 6) & 3) !== 1) st.base[k] = v & ~3;
        }
        if (s !== st.touched) { st.touched = s; setIrq(true); changed(); }
      };
      const regAt = (i, t) => {
        settle(t);
        if (i === 0x00) { setIrq(false); return st.touched & 255; }
        if (i === 0x01) { setIrq(false); return (st.touched >> 8) & 15; }
        if (i === 0x02 || i === 0x03) return 0;
        if (i >= 0x04 && i <= 0x1d) { const v = data((i - 4) >> 1); return i & 1 ? (v >> 8) & 3 : v & 255; }
        if (i >= 0x1e && i <= 0x2a) return (st.base[i - 0x1e] >> 2) & 255;
        return st.reg[i];
      };
      const write = (r, b, t) => {
        settle(t);
        if (r === 0x80) { if (b === 0x63) reset(); return; }
        const running = (st.reg[0x5e] & 0x3f) !== 0;
        if (running && r !== 0x5e && !(r >= 0x73 && r <= 0x7a)) { warn(`a write to 0x${r.toString(16).toUpperCase()} while it runs: the MPR121 takes it only in stop mode (ECR, 0x5E = 0)`); return; }
        st.reg[r] = b; changed();
        if (r === 0x5e) {
          const n = b & 15, cnt = n > 12 ? 12 : n, wasRun = st.cnt > 0;
          st.cnt = cnt;
          if (cnt && !wasRun) {
            st.runAt = t; const cl = (b >> 6) & 3;
            for (let k = 0; k < cnt; k++) { const v = data(k); if (cl === 2) st.base[k] = v & 0x3e0; else if (cl === 3) st.base[k] = v & ~3; }
          }
          if (!cnt) { st.touched = 0; }
        }
      };
      reset();
      const addr = () => 0x5a + ({ gnd: 0, vdd: 1, sda: 2, scl: 3 }[opt.addr] || 0);
      let first = true;
      bus = i2c({
        addr,
        start(rd) { first = !rd; },
        write(b, i, t) { if (first) { st.ptr = b; first = false; return; } write(st.ptr, b, t); st.ptr = (st.ptr + 1) & 255; d.writes++; },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & 255; st.reads++; return v; }
      }, pullOf("SDA"));
      d.turn = n => { K.hand += n; changed(); };
      d.onSample = t => { st.tNow = t; settle(t); };
      d.wake = () => {
        if (st.tNow === undefined) return Infinity;
        let w = Infinity;
        if (st.cnt && st.tNow < st.runAt + 0.05) w = st.runAt + 0.0501;
        if (+opt.finger >= 0 && st.tNow < landAt) w = Math.min(w, landAt);
        return w;
      };
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t; settle(tt); return { finger: finger(), touched: st.touched, cnt: st.cnt, data: Array.from({ length: 12 }, (_, k) => data(k)), base: st.base.slice(0, 12), irq: st.irq, reads: st.reads, addr: addr() }; };
    }

    // ---- motion sensors (3.360.0) ----
    // What they read comes from where the board points (pose, motionAt): set in the inspector, turned by
    // the mouse wheel in Run live (d.turn: degrees of heading). Each answers at its datasheet's registers; a
    // sensor asleep or powered down keeps what it read last (nothing, after power-up)
    const motionKeep = () => d.keep || (d.keep = { hand: 0 });
    const poseAt = t => pose(opt, motionKeep().hand, t);
    const motionTurn = () => { d.turn = n => { motionKeep().hand += n; changed(); }; };
    const motionNote = t => { st.tNow = t; };
    // SDA pulled by either of two slaves in one chip
    const pullPair = () => { const own = pullOf("SDA"), on = [false, false]; return [v => { on[0] = v; own(on[0] || on[1]); }, v => { on[1] = v; own(on[0] || on[1]); }]; };
    const le16 = (v, i) => (i & 1 ? (v >> 8) & 255 : v & 255), be16 = (v, i) => (i & 1 ? v & 255 : (v >> 8) & 255);
    // MPU-6050 (InvenSense RM-MPU-6000A rev 4.2) and MPU-9250 (RM-MPU-9250A-00 rev 1.6, its AK8963 compass behind
    // the bypass: INT_PIN_CFG bit 1). 0x68, 0x69 with AD0 high (a 4.7 kΩ pull-down on the modules). Starts asleep
    // (PWR_MGMT_1 = 0x40): the sketch must write 0 (or 1) to 0x6B first
    function mpu() {
      const nine = m.title === "MPU-9250";
      motionTurn();
      st = { reg: new Uint8Array(128), ptr: 0, reads: 0, frozen: null, ak: { reg: new Uint8Array(32), ptr: 0, mode: 0, data: null, drdy: 0, reads: 0 } };
      const rst = () => { st.reg.fill(0); st.reg[0x6b] = 0x40; st.reg[0x75] = nine ? 0x71 : 0x68; st.frozen = null; };
      rst();
      const asleep = () => !!(st.reg[0x6b] & 0x40);
      const words = t => {
        const tt = asleep() ? st.frozen : t; if (tt === null) return [0, 0, 0, 0, 0, 0, 0];
        const M = motionAt(poseAt(tt)), afs = 16384 >> ((st.reg[0x1c] >> 3) & 3), gfs = [131, 65.5, 32.8, 16.4][(st.reg[0x1b] >> 3) & 3];
        const T = nine ? (M.temp - 21) * 333.87 : (M.temp - 36.53) * 340;
        return [M.acc[0] * afs, M.acc[1] * afs, M.acc[2] * afs, T, M.gyro[0] * gfs, M.gyro[1] * gfs, M.gyro[2] * gfs].map(c16);
      };
      const regAt = (i, t) => {
        if (i >= 0x3b && i <= 0x48) { const k = i - 0x3b; st.reads++; return be16(words(t)[k >> 1], k); }
        if (i === 0x3a) return asleep() ? 0 : 1;
        return st.reg[i] || 0;
      };
      let first = true;
      const pp = pullPair();
      const main = i2c({
        addr: () => 0x68 | (d.prev.AD0 ? 1 : 0),
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b & 127; first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 127;
          if (a === 0x75) return;
          if (a === 0x6b) {
            if (b & 0x80) { rst(); changed(); return; }
            const was = asleep(); st.reg[a] = b;
            if (!was && asleep()) st.frozen = t; else if (was && !asleep()) st.frozen = null;
            changed(); return;
          }
          st.reg[a] = b; changed();
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & 127; return v; }
      }, pp[0]);
      bus = main;
      if (nine) {
        // AK8963 (AKM, datasheet MS1356-E-02): 0.15 µT a count at 16 bits (0.6 µT at 14), its axes X = the IMU's Y,
        // Y = the IMU's X, Z = −Z; the factory sensitivity adjustment (ASA) scales each axis by (ASA − 128)/256 + 1
        const A = st.ak, ASA = [176, 177, 165], adj = k => (ASA[k] - 128) / 256 + 1;
        A.reg[0x00] = 0x48; A.reg[0x01] = 0x9a;
        const meas = t => { const g = motionAt(poseAt(t)).mag, sens = A.reg[0x0a] & 0x10 ? 0.15 : 0.6, b = [g[1], g[0], -g[2]]; A.data = b.map((v, k) => c16(v / sens / adj(k))); A.drdy = 1; };
        const akAt = (i, t) => {
          const mode = A.reg[0x0a] & 15;
          if ((mode === 2 || mode === 6) && i >= 0x02 && i <= 0x08) meas(t);
          if (i === 0x02) return A.drdy;
          if (i >= 0x03 && i <= 0x08) { A.reads++; const k = i - 3; return le16(A.data ? A.data[k >> 1] : 0, k); }
          if (i === 0x09) { A.drdy = 0; if (mode === 1) A.reg[0x0a] &= 0xf0; return A.reg[0x0a] & 0x10; }
          if (i >= 0x10 && i <= 0x12) return mode === 15 ? ASA[i - 0x10] : 0;
          return A.reg[i];
        };
        let f2 = true;
        const mag = i2c({
          addr: () => (st.reg[0x37] & 2) && !(st.reg[0x6a] & 0x20) && !asleep() ? 0x0c : -1,
          start(rd) { f2 = !rd; },
          write(b, i, t) {
            if (f2) { A.ptr = b & 31; f2 = false; return; }
            const a = A.ptr; A.ptr = (A.ptr + 1) & 31;
            if (a === 0x0b && (b & 1)) { A.reg.fill(0); A.reg[0x00] = 0x48; A.reg[0x01] = 0x9a; A.data = null; A.drdy = 0; changed(); return; }
            if (a === 0x0a) { A.reg[a] = b; if ((b & 15) === 1) meas(t); changed(); }
            else if (a === 0x0c) A.reg[a] = b;
          },
          read(i, t) { const v = akAt(A.ptr, t); A.ptr = (A.ptr + 1) & 31; return v; }
        }, pp[1]);
        bus = i2cPair(main, mag);
      }
      d.onSample = (t) => motionNote(t);
      d.check = () => { if (nine && d.prev.NCS === 0 && wiredK("NCS")) warn("NCS is held low: the chip then talks SPI, not I²C (the simulation runs I²C only); leave NCS high or open"); };
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, P = poseAt(tt), M = motionAt(P), w = words(tt); return { pose: P, acc: M.acc, gyro: M.gyro, mag: M.mag, raw: w, asleep: asleep(), arange: 2 << ((st.reg[0x1c] >> 3) & 3), grange: 250 << ((st.reg[0x1b] >> 3) & 3), reads: st.reads, addr: 0x68 | (d.prev.AD0 ? 1 : 0), magOn: nine ? !!(st.reg[0x37] & 2) : null, magReads: st.ak.reads }; };
    }
    // ICM-20948 (TDK DS-000189 rev 1.3): four register banks (REG_BANK_SEL 0x7F), WHO_AM_I 0xEA; asleep at
    // power-up (PWR_MGMT_1 0x06 = 0x41). Its AK09916 compass (0x0C) is reached through the bypass (INT_PIN_CFG 0x0F
    // bit 1, the I²C master off): 0.15 µT a count, its axes X = X, Y = −Y, Z = −Z. 0x68, 0x69 with AD0 high (SparkFun's default)
    function icm20948() {
      motionTurn();
      st = { bank: 0, b: [new Uint8Array(128), new Uint8Array(128), new Uint8Array(128), new Uint8Array(128)], ptr: 0, reads: 0, frozen: null, ak: { reg: new Uint8Array(64), ptr: 0, data: null, drdy: 0, reads: 0 } };
      const rst = () => { st.b.forEach(r => r.fill(0)); st.bank = 0; st.b[0][0x00] = 0xea; st.b[0][0x06] = 0x41; st.b[2][0x01] = 0x01; st.b[2][0x14] = 0x01; st.frozen = null; };
      rst();
      const asleep = () => !!(st.b[0][0x06] & 0x40);
      const words = t => {
        const tt = asleep() ? st.frozen : t; if (tt === null) return [0, 0, 0, 0, 0, 0, 0];
        const M = motionAt(poseAt(tt)), afs = 16384 >> ((st.b[2][0x14] >> 1) & 3), gfs = [131, 65.5, 32.8, 16.4][(st.b[2][0x01] >> 1) & 3];
        return [M.acc[0] * afs, M.acc[1] * afs, M.acc[2] * afs, M.gyro[0] * gfs, M.gyro[1] * gfs, M.gyro[2] * gfs, (M.temp - 21) * 333.87].map(c16);
      };
      const regAt = (i, t) => {
        if (i === 0x7f) return st.bank << 4;
        if (st.bank === 0 && i >= 0x2d && i <= 0x3a) { const k = i - 0x2d; st.reads++; return be16(words(t)[k >> 1], k); }
        if (st.bank === 0 && i === 0x1a) return asleep() ? 0 : 1;
        return st.b[st.bank][i];
      };
      let first = true;
      const pp = pullPair();
      const main = i2c({
        addr: () => 0x68 | (wiredK("AD0") ? (d.prev.AD0 ? 1 : 0) : 1),
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b & 127; first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 127;
          if (a === 0x7f) { st.bank = (b >> 4) & 3; return; }
          if (st.bank === 0 && a === 0x00) return;
          if (st.bank === 0 && a === 0x06) {
            if (b & 0x80) { rst(); changed(); return; }
            const was = asleep(); st.b[0][a] = b;
            if (!was && asleep()) st.frozen = t; else if (was && !asleep()) st.frozen = null;
            changed(); return;
          }
          st.b[st.bank][a] = b; changed();
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & 127; return v; }
      }, pp[0]);
      const A = st.ak;
      const meas = t => { const g = motionAt(poseAt(t)).mag; A.data = [g[0], -g[1], -g[2]].map(v => c16(v / 0.15)); A.drdy = 1; };
      const akAt = (i, t) => {
        const mode = A.reg[0x31] & 31;
        if (mode >= 2 && i >= 0x10 && i <= 0x16) meas(t);
        if (i === 0x00) return 0x48; if (i === 0x01) return 0x09;
        if (i === 0x10) return A.drdy;
        if (i >= 0x11 && i <= 0x16) { A.reads++; const k = i - 0x11; return le16(A.data ? A.data[k >> 1] : 0, k); }
        if (i === 0x18) { A.drdy = 0; if (mode === 1) A.reg[0x31] = 0; return 0; }
        return A.reg[i];
      };
      let f2 = true;
      const mag = i2c({
        addr: () => (st.b[0][0x0f] & 2) && !(st.b[0][0x03] & 0x20) && !asleep() ? 0x0c : -1,
        start(rd) { f2 = !rd; },
        write(b, i, t) {
          if (f2) { A.ptr = b & 63; f2 = false; return; }
          const a = A.ptr; A.ptr = (A.ptr + 1) & 63;
          if (a === 0x32 && (b & 1)) { A.reg.fill(0); A.data = null; A.drdy = 0; changed(); return; }
          if (a === 0x31) { A.reg[a] = b; if ((b & 31) === 1) meas(t); changed(); }
        },
        read(i, t) { const v = akAt(A.ptr, t); A.ptr = (A.ptr + 1) & 63; return v; }
      }, pp[1]);
      bus = i2cPair(main, mag);
      d.onSample = (t) => motionNote(t);
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, P = poseAt(tt), M = motionAt(P); return { pose: P, acc: M.acc, gyro: M.gyro, mag: M.mag, raw: words(tt), asleep: asleep(), arange: 2 << ((st.b[2][0x14] >> 1) & 3), grange: 250 << ((st.b[2][0x01] >> 1) & 3), reads: st.reads, addr: 0x68 | (wiredK("AD0") ? (d.prev.AD0 ? 1 : 0) : 1), magOn: !!(st.b[0][0x0f] & 2), magReads: A.reads }; };
    }
    // LSM6DSO (ST DS12814 rev 6): WHO_AM_I 0x0F = 0x6C; powered down until an ODR is set (CTRL1_XL 0x10, CTRL2_G
    // 0x11); 0x6A, 0x6B with SA0 high (Pololu's carrier pulls it up: 0x6B). Little-endian, the pointer moves on
    // (IF_INC, CTRL3_C bit 2, set at reset)
    function lsm6dso() {
      motionTurn();
      st = { reg: new Uint8Array(128), ptr: 0, reads: 0, fx: null, fg: null };
      const rst = () => { st.reg.fill(0); st.reg[0x0f] = 0x6c; st.reg[0x12] = 0x04; st.fx = null; st.fg = null; };
      rst();
      const XL = [0.061, 0.488, 0.122, 0.244], XLR = [2, 16, 4, 8];
      const gsens = () => (st.reg[0x11] & 2 ? 4.375 : [8.75, 17.5, 35, 70][(st.reg[0x11] >> 2) & 3]);
      const grange = () => (st.reg[0x11] & 2 ? 125 : [250, 500, 1000, 2000][(st.reg[0x11] >> 2) & 3]);
      const xlOn = () => (st.reg[0x10] >> 4) > 0, gOn = () => (st.reg[0x11] >> 4) > 0;
      const words = t => {
        const tx = xlOn() ? t : st.fx, tg = gOn() ? t : st.fg;
        const Mx = tx === null ? null : motionAt(poseAt(tx)), Mg = tg === null ? null : motionAt(poseAt(tg));
        const xs = XL[(st.reg[0x10] >> 2) & 3] / 1000, gs = gsens() / 1000;
        const T = Mx || Mg ? ((Mx || Mg).temp - 25) * 256 : 0;
        return [T, ...(Mg ? Mg.gyro.map(v => v / gs) : [0, 0, 0]), ...(Mx ? Mx.acc.map(v => v / xs) : [0, 0, 0])].map(c16);
      };
      const regAt = (i, t) => {
        if (i >= 0x20 && i <= 0x2d) { const k = i - 0x20; st.reads++; return le16(words(t)[k >> 1], k); }
        if (i === 0x1e) return (xlOn() ? 1 : 0) | (gOn() ? 2 : 0) | (xlOn() || gOn() ? 4 : 0);
        return st.reg[i];
      };
      let first = true;
      bus = i2c({
        addr: () => (d.prev.CS === 0 && wiredK("CS") ? -1 : 0x6a | (wiredK("SA0") ? (d.prev.SA0 ? 1 : 0) : 1)),
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b & 127; first = false; return; }
          const a = st.ptr; if (st.reg[0x12] & 4) st.ptr = (st.ptr + 1) & 127;
          if (a === 0x0f || (a >= 0x1e && a <= 0x2d)) return;
          if (a === 0x12 && (b & 1)) { rst(); changed(); return; }
          if (a === 0x10) { const was = xlOn(); st.reg[a] = b; if (was && !xlOn()) st.fx = t; if (xlOn()) st.fx = null; }
          else if (a === 0x11) { const was = gOn(); st.reg[a] = b; if (was && !gOn()) st.fg = t; if (gOn()) st.fg = null; }
          else st.reg[a] = b;
          changed();
        },
        read(i, t) { const v = regAt(st.ptr, t); if (st.reg[0x12] & 4) st.ptr = (st.ptr + 1) & 127; return v; }
      }, pullOf("SDA"));
      d.onSample = (t) => motionNote(t);
      d.check = () => { if (wiredK("CS") && d.prev.CS === 0) warn("CS is held low: the chip then talks SPI, not I²C (the simulation runs I²C only); leave CS high or open (the carrier pulls it up)"); };
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, P = poseAt(tt), M = motionAt(P); return { pose: P, acc: M.acc, gyro: M.gyro, mag: null, raw: words(tt), asleep: !xlOn() && !gOn(), xlOn: xlOn(), gOn: gOn(), arange: XLR[(st.reg[0x10] >> 2) & 3], grange: grange(), reads: st.reads, addr: 0x6a | (wiredK("SA0") ? (d.prev.SA0 ? 1 : 0) : 1) }; };
    }
    // ADXL345 (Analog Devices, rev G): DEVID 0xE5, standby until POWER_CTL (0x2D) sets Measure (bit 3); 10 bits a
    // range (256 counts a g at ±2 g, 128 at ±4 g…) or 4 mg a count in full resolution (DATA_FORMAT 0x31 bit 3);
    // offsets OFSX–Z (0x1E–0x20) 15.6 mg a count. 0x53 with SDO low, 0x1D high; CS high (the module pulls it up) for I²C
    function adxl345() {
      motionTurn();
      st = { reg: new Uint8Array(64), ptr: 0, reads: 0, frozen: null };
      st.reg[0x00] = 0xe5; st.reg[0x2c] = 0x0a;
      const on = () => !!(st.reg[0x2d] & 8);
      const s8 = v => (v << 24) >> 24;
      const words = t => {
        const tt = on() ? t : st.frozen; if (tt === null) return [0, 0, 0];
        const a = motionAt(poseAt(tt)).acc, rg = st.reg[0x31] & 3, full = !!(st.reg[0x31] & 8), lsb = full ? 256 : 256 >> rg, lim = full ? (512 << rg) - 1 : 511;
        return a.map((v, k) => { const g = v + s8(st.reg[0x1e + k]) * 0.0156; return Math.max(-lim - 1, Math.min(lim, Math.round(g * lsb))) & 0xffff; });
      };
      const regAt = (i, t) => {
        if (i >= 0x32 && i <= 0x37) { const k = i - 0x32; st.reads++; return le16(words(t)[k >> 1], k); }
        if (i === 0x30) return on() ? 0x82 : 0x02;
        return st.reg[i];
      };
      let first = true;
      bus = i2c({
        addr: () => (wiredK("CS") && d.prev.CS === 0 ? -1 : d.prev.SDO ? 0x1d : 0x53),
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b & 63; first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 63;
          if (a < 0x1d || (a >= 0x30 && a <= 0x37) || a === 0x2b) return;
          if (a === 0x2d) { const was = on(); st.reg[a] = b; if (was && !on()) st.frozen = t; if (on()) st.frozen = null; }
          else st.reg[a] = b;
          changed();
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & 63; return v; }
      }, pullOf("SDA"));
      d.onSample = (t) => motionNote(t);
      d.check = () => { if (wiredK("CS") && d.prev.CS === 0) warn("CS is held low: the chip then talks SPI, not I²C (the simulation runs I²C only); leave CS high or open (the module pulls it up)"); };
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, P = poseAt(tt), M = motionAt(P); return { pose: P, acc: M.acc, gyro: null, mag: null, raw: words(tt), asleep: !on(), arange: 2 << (st.reg[0x31] & 3), full: !!(st.reg[0x31] & 8), reads: st.reads, addr: d.prev.SDO ? 0x1d : 0x53 }; };
    }
    // QMC5883L (QST, rev C): 0x0D; X Y Z little-endian at 0x00–0x05, STATUS 0x06, control 0x09 (mode bits 1:0, 01
    // continuous; range bits 5:4, 2 G: 12000 counts a gauss, 8 G: 3000), 0x0A bit 7 soft reset, 0x0B the SET/RESET
    // period (1 by the datasheet), chip ID 0x0D = 0xFF. 1 gauss = 100 µT
    function qmc5883l() {
      motionTurn();
      st = { reg: new Uint8Array(16), ptr: 0, reads: 0, frozen: null };
      st.reg[0x0d] = 0xff;
      const cont = () => (st.reg[0x09] & 3) === 1;
      const words = t => {
        const tt = cont() ? t : st.frozen; if (tt === null) return [0, 0, 0];
        const lsb = (st.reg[0x09] & 0x30) === 0x10 ? 3000 : 12000, g = motionAt(poseAt(tt)).mag;
        return g.map(v => c16(v / 100 * lsb));
      };
      const regAt = (i, t) => {
        if (i <= 0x05) { st.reads++; return le16(words(t)[i >> 1], i); }
        if (i === 0x06) return cont() ? 1 : 0;
        if (i === 0x07 || i === 0x08) return le16(c16(motionAt(poseAt(t)).temp * 100), i - 7);
        return st.reg[i];
      };
      let first = true;
      bus = i2c({
        addr: () => 0x0d,
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b & 15; first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 15;
          if (a === 0x0a && (b & 0x80)) { st.reg.fill(0); st.reg[0x0d] = 0xff; st.frozen = null; changed(); return; }
          if (a === 0x09) { const was = cont(); st.reg[a] = b; if (was && !cont()) st.frozen = t; if (cont()) st.frozen = null; changed(); return; }
          if (a >= 0x09 && a <= 0x0b) { st.reg[a] = b; changed(); }
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = st.ptr === 0x06 ? 0x00 : (st.ptr + 1) & 15; return v; }
      }, pullOf("SDA"));
      d.onSample = (t) => motionNote(t);
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, P = poseAt(tt), M = motionAt(P); return { pose: P, acc: null, gyro: null, mag: M.mag, raw: words(tt), asleep: !cont(), mrange: (st.reg[0x09] & 0x30) === 0x10 ? 8 : 2, setReset: st.reg[0x0b], reads: st.reads, addr: 0x0d }; };
    }
    // HMC5883L (Honeywell, rev E): 0x1E; X, Z, Y big-endian at 0x03–0x08 (that order), gain by CRB bits 7:5 (1370,
    // 1090, 820, 660, 440, 390, 330, 230 counts a gauss), −4096 on overflow (±2047 counts); mode 0x02: 00 continuous,
    // 01 a single reading then idle; ID 'H' '4' '3' at 0x0A–0x0C. The pointer rolls from 0x08 back to 0x03
    function hmc5883l() {
      motionTurn();
      st = { reg: new Uint8Array(16), ptr: 0, reads: 0, at: null };
      st.reg[0x00] = 0x10; st.reg[0x01] = 0x20; st.reg[0x02] = 0x03; st.reg[0x0a] = 0x48; st.reg[0x0b] = 0x34; st.reg[0x0c] = 0x33;
      const GAIN = [1370, 1090, 820, 660, 440, 390, 330, 230];
      const cont = () => (st.reg[0x02] & 3) === 0;
      const words = t => {
        const tt = cont() ? t : st.at; if (tt === null) return [0, 0, 0];
        const g = motionAt(poseAt(tt)).mag, lsb = GAIN[st.reg[0x01] >> 5], c = v => { const n = Math.round(v / 100 * lsb); return (n > 2047 || n < -2048 ? -4096 : n) & 0xffff; };
        return [c(g[0]), c(g[2]), c(g[1])];
      };
      const regAt = (i, t) => {
        if (i >= 0x03 && i <= 0x08) { st.reads++; const k = i - 3; return be16(words(t)[k >> 1], k); }
        if (i === 0x09) return st.at !== null || cont() ? 1 : 0;
        return st.reg[i];
      };
      let first = true;
      bus = i2c({
        addr: () => 0x1e,
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b & 15; first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 15;
          if (a > 0x02) return;
          if (a === 0x02) { const was = cont(); st.reg[a] = b; if ((b & 3) === 1) { st.at = t; st.reg[a] = (b & 0xfc) | 3; } else if (was && !cont()) st.at = t; }
          else st.reg[a] = b;
          changed();
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = st.ptr === 0x08 ? 0x03 : st.ptr === 0x0c ? 0x00 : (st.ptr + 1) & 15; return v; }
      }, pullOf("SDA"));
      d.onSample = (t) => motionNote(t);
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, P = poseAt(tt), M = motionAt(P); return { pose: P, acc: null, gyro: null, mag: M.mag, raw: words(tt), asleep: !cont() && st.at === null, gain: GAIN[st.reg[0x01] >> 5], reads: st.reads, addr: 0x1e }; };
    }
    // BNO055 (Bosch BST-BNO055-DS000 rev 1.4): its own processor fuses the three sensors. 0x28, 0x29 with ADR high;
    // 650 ms after power-up or a reset (SYS_TRIGGER bit 5, or RST low) before it answers. CONFIGMODE (OPR_MODE 0x3D = 0)
    // at start: no readings until a mode is set; fusion (Euler 0x1A, quaternion 0x20, linear 0x28, gravity 0x2E) only
    // in modes 8–12. Units by UNIT_SEL (0x3B): m/s² (100 counts) or mg, ° a second or rad a second (16 or 900), ° or rad
    // (16 or 900), °C or °F. In IMU mode (8, no compass) the heading starts at 0 where the mode was set
    function bno055() {
      motionTurn();
      const K = motionKeep();
      st = { reg: new Uint8Array(128), ptr: 0, reads: 0, frozen: null, upAt: 0.65, modeAt: 0, h0: 0, tNow: d.onAt || 0 };
      const rst = t => { st.reg.fill(0); Object.assign(st.reg, { 0: 0xa0, 1: 0xfb, 2: 0x32, 3: 0x0f, 4: 0x11, 5: 0x03, 6: 0x15, 0x36: 0x0f, 0x41: 0x24, 0x3e: 0 }); st.upAt = (t || 0) + 0.65; st.frozen = null; };
      rst(d.onAt || 0);
      const mode = () => st.reg[0x3d] & 15;
      const words = (base, t) => {
        const md = mode(); if (!md) return [0, 0, 0, 0];
        const P = poseAt(t), M = motionAt(P), u = st.reg[0x3b], acc = u & 1 ? 1000 : 100 * 9.80665, gyr = u & 2 ? 900 / D2R : 16, eul = u & 4 ? 900 * D2R : 16;
        const fusion = md >= 8, hasAcc = [1, 4, 5, 7].includes(md) || fusion, hasMag = [2, 4, 6, 7, 9, 10, 11, 12].includes(md), hasGyr = [3, 5, 6, 7, 8, 10, 11, 12].includes(md);
        switch (base) {
          case 0x08: return hasAcc ? M.acc.map(v => c16(v * acc)) : [0, 0, 0];
          case 0x0e: return hasMag ? M.mag.map(v => c16(v * 16)) : [0, 0, 0];
          case 0x14: return hasGyr ? M.gyro.map(v => c16(v * gyr)) : [0, 0, 0];
          case 0x1a: { if (!fusion) return [0, 0, 0]; const h = md === 8 ? ((P.h - st.h0) % 360 + 360) % 360 : P.h; return [h, P.r, P.p].map(v => c16(v * eul)); }
          case 0x20: return fusion ? quatOf(md === 8 ? Object.assign({}, P, { h: P.h - st.h0 }) : P).map(v => c16(v * 16384)) : [0, 0, 0, 0];
          case 0x28: return fusion ? [0, 0, 0] : [0, 0, 0];
          case 0x2e: return fusion ? M.acc.map(v => c16(v * acc)) : [0, 0, 0];
        }
        return [0, 0, 0];
      };
      const regAt = (i, t) => {
        const blocks = [[0x08, 6], [0x0e, 6], [0x14, 6], [0x1a, 6], [0x20, 8], [0x28, 6], [0x2e, 6]];
        for (const [b, n] of blocks) if (i >= b && i < b + n) { st.reads++; const k = i - b; return le16(words(b, t)[k >> 1], k); }
        const md = mode(), up = t - st.modeAt;
        if (i === 0x34) return mode() ? (st.reg[0x3b] & 0x10 ? Math.round(motionAt(poseAt(t)).temp * 1.8 + 32) * 2 : Math.round(motionAt(poseAt(t)).temp)) & 255 : 0;
        if (i === 0x35) return md >= 8 && up >= 1 ? (md === 8 ? 0xfc : 0xff) : md >= 8 ? 0x30 : 0;
        if (i === 0x39) return md >= 8 ? 5 : md ? 6 : 0;
        if (i === 0x38) return 0;
        return st.reg[i];
      };
      let first = true;
      bus = i2c({
        addr: () => (st.tNow !== undefined && st.tNow < st.upAt) || (wiredK("RST") && d.prev.RST === 0) ? -1 : 0x28 | (d.prev.ADR ? 1 : 0),
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b & 127; first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 127;
          if (a === 0x3f && (b & 0x20)) { rst(t); changed(); return; }
          if (a === 0x3d) { st.reg[a] = b & 15; st.modeAt = t; st.h0 = poseAt(t).h; changed(); return; }
          if (a < 0x07 || (a >= 0x08 && a <= 0x3a)) return;
          if (a >= 0x3b && a <= 0x42 && mode() && a !== 0x3e && a !== 0x3f) { warn(`it got a write to 0x${a.toString(16).toUpperCase()} outside CONFIGMODE: the BNO055 takes its settings only in CONFIGMODE (OPR_MODE 0)`); return; }
          st.reg[a] = b; changed();
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & 127; return v; }
      }, pullOf("SDA"));
      let rstWas = 1;
      d.onSample = (t, now) => { motionNote(t); const r = now && now.RST !== undefined ? now.RST : 1; if (wiredK("RST") && rstWas === 0 && r) rst(t); rstWas = r; };
      d.check = () => { if ((wiredK("PS0") && d.prev.PS0) || (wiredK("PS1") && d.prev.PS1)) warn("PS0 or PS1 is high: the BNO055 then talks HID-I²C or UART (the simulation runs plain I²C only); leave both low or open"); };
      d.state = t => { const tt = t === undefined ? st.tNow || 0 : t, P = poseAt(tt), M = motionAt(P), md = mode(); return { pose: P, acc: M.acc, gyro: M.gyro, mag: M.mag, mode: md, booting: tt < st.upAt, eul: md >= 8 ? [md === 8 ? ((P.h - st.h0) % 360 + 360) % 360 : P.h, P.r, P.p] : null, reads: st.reads, addr: 0x28 | (d.prev.ADR ? 1 : 0), calib: regAt(0x35, tt) }; };
      void K;
    }

    // ---- VL53L0X / VL53L1X time-of-flight distance sensors (ST) ----
    // The VL53L0X at 0x29 (I2C_SLAVE_DEVICE_ADDRESS 0x8A moves it): IDENTIFICATION_MODEL_ID 0xC0 = 0xEE; SYSRANGE_START
    // (0x00) 0x01 one measurement (the bit clears as it starts), 0x02 back to back; RESULT_INTERRUPT_STATUS (0x13)
    // bits 2:0 = 4 once a range is in, RESULT_RANGE_STATUS 0x14 (bits 6:3: 11 valid, 4 phase fail), the range in mm at
    // 0x1E high byte first, SYSTEM_INTERRUPT_CLEAR (0x0B). A measurement takes its 33 ms default budget; past
    // about 1.2 m (2 m once the signal limit is lowered for long range) it reads 8190 with phase fail.
    // The VL53L1X with 16-bit register numbers: MODEL_ID 0x010F = 0xEA 0xCC, FIRMWARE__SYSTEM_STATUS 0x00E5 bit 0
    // once booted (1.2 ms), SYSTEM__MODE_START 0x0087 (0x40 start, 0x80 stop), GPIO__TIO_HV_STATUS 0x0031 bit 0 low
    // when a range is ready (active-low interrupt), SYSTEM__INTERRUPT_CLEAR 0x0086, RESULT__RANGE_STATUS 0x0089 (9
    // valid, 4 signal fail), the range at 0x0096; distance mode by RANGE_CONFIG__VCSEL_PERIOD_A 0x0060 (7 short
    // 1.3 m, 11 medium 2.9 m, 15 long 4 m), the period by SYSTEM__INTERMEASUREMENT_PERIOD 0x006C over the oscillator
    // count at 0x00DE. XSHUT low holds either in shutdown (no answer; back at 0x29 after it)
    function vl53() {
      const l1 = m.title === "VL53L1X", K = { hand: 0 };
      st = { reg: new Uint8Array(l1 ? 0x100 : 256), ptr: 0, addr: 0x29, run: 0, at: Infinity, ready: false, range: 0, status: 0, n: 0, reads: 0, tNow: d.onAt || 0, bootAt: (d.onAt || 0) + 1.2e-3, off: false };
      const rst = t => { st.reg.fill(0); st.addr = 0x29; st.run = 0; st.at = Infinity; st.ready = false; st.bootAt = (t || 0) + 1.2e-3; if (l1) { st.reg[0x60] = 0x0f; st.reg[0xde] = 0x01; st.reg[0xdf] = 0x00; } else { st.reg[0x44] = 0x00; st.reg[0x45] = 0x20; } };
      // (from power-up the board's own start takes longer than the chip's 1.2 ms boot)
      rst(d.onAt || 0); st.bootAt = -1;
      const mm = () => Math.max(0, (+opt.dist || 0) + K.hand);
      const reach = () => (l1 ? (st.reg[0x60] <= 0x07 ? 1300 : st.reg[0x60] <= 0x0b ? 2900 : 4000) : ((st.reg[0x44] << 8) | st.reg[0x45]) <= 0x0d ? 2000 : 1200);
      const budget = () => { if (!l1) return 33e-3; const per = ((st.reg[0x6c] << 24) | (st.reg[0x6d] << 16) | (st.reg[0x6e] << 8) | st.reg[0x6f]) >>> 0, osc = ((st.reg[0xde] << 8) | st.reg[0xdf]) || 1; return Math.max(20e-3, per ? per / osc * 1e-3 : 50e-3); };
      const finish = t => {
        if (st.at > t) return;
        const d0 = mm(), r = reach(), far = d0 > r, near = d0 < (l1 ? 40 : 30);
        st.range = far ? (l1 ? 0 : 8190) : Math.round(near ? (l1 ? 40 : 30) : d0); st.status = far ? 4 : l1 ? 9 : 11; st.ready = true; st.n++;
        st.at = st.run === 2 ? st.at + budget() : Infinity; if (st.run === 1) st.run = 0;
        changed();
      };
      const regAt = (a, t) => {
        finish(t);
        if (!l1) {
          if (a === 0xc0) return 0xee; if (a === 0xc1) return 0xaa; if (a === 0xc2) return 0x10;
          if (a === 0x13) return st.ready ? 0x04 : 0x00;
          if (a === 0x14) return st.status << 3;
          if (a === 0x1e) { st.reads++; return st.range >> 8; } if (a === 0x1f) return st.range & 255;
          if (a === 0x00) return st.run === 1 && st.at > t + 1e-3 ? 0 : 0;
          if (a === 0x8a) return st.addr;
          return st.reg[a];
        }
        if (a === 0x010f) return 0xea; if (a === 0x0110) return 0xcc; if (a === 0x0111) return 0x10;
        if (a === 0x00e5) return t >= st.bootAt ? 0x01 : 0x00;
        if (a === 0x0031) return st.ready ? 0x00 : 0x01;
        if (a === 0x0089) return st.status;
        if (a === 0x0096) { st.reads++; return st.range >> 8; } if (a === 0x0097) return st.range & 255;
        if (a === 0x0001) return st.addr;
        return a < st.reg.length ? st.reg[a] : 0;
      };
      const put = (a, b, t) => {
        finish(t);
        if (!l1) {
          if (a === 0x8a) { st.addr = b & 0x7f; changed(); return; }
          if (a === 0x00) { if (b & 0x01) { st.run = 1; st.at = t + budget(); } else if (b & 0x06) { st.run = 2; st.at = t + budget(); } else { st.run = 0; st.at = Infinity; } changed(); return; }
          if (a === 0x0b) { if (b & 1) st.ready = false; changed(); return; }
          st.reg[a] = b; return;
        }
        if (a === 0x0000) { if (!(b & 1)) { rst(t); st.addr = 0x29; } changed(); return; }
        if (a === 0x0001) { st.addr = b & 0x7f; changed(); return; }
        if (a === 0x0087) { if (b & 0x40 || b & 0x10) { st.run = b & 0x10 ? 1 : 2; st.at = t + budget(); } else if (b & 0x80) { st.run = 0; st.at = Infinity; } changed(); return; }
        if (a === 0x0086) { if (b & 1) st.ready = false; changed(); return; }
        if (a < st.reg.length) st.reg[a] = b;
      };
      let first = 0, hi = 0;
      bus = i2c({
        addr: () => (st.off || (st.tNow !== undefined && st.tNow < st.bootAt && !l1) ? -1 : st.addr),
        start(rd) { if (!rd) first = l1 ? 2 : 1; },
        write(b, i, t) {
          if (first === 2) { hi = b; first = 1; return; }
          if (first === 1) { st.ptr = l1 ? (hi << 8) | b : b; first = 0; return; }
          put(st.ptr, b, t); st.ptr = (st.ptr + 1) & (l1 ? 0xffff : 255);
        },
        read(i, t) { const v = regAt(st.ptr, t); st.ptr = (st.ptr + 1) & (l1 ? 0xffff : 255); return v; }
      }, pullOf("SDA"));
      d.turn = n => { K.hand += n; changed(); };
      let xs = 1;
      d.onSample = (t, now) => { st.tNow = t; const x = now && now.XSHUT !== undefined ? now.XSHUT : 1; if (wiredK("XSHUT")) { if (xs && !x) { st.off = true; changed(); } else if (!xs && x) { st.off = false; rst(t); changed(); } } xs = x; finish(t); };
      d.state = t => ({ mm: mm(), range: st.range, status: st.status, measuring: st.run, ready: st.ready, measurements: st.n, reads: st.reads, addr: st.addr, off: st.off, reach: reach() });
    }

    // ---- ADS1115 ----
    // ---- HX711 ----
    // Avia HX711: DOUT (DT) high while a conversion runs, low when one is ready (10 or 80 a second, conversions run on
    // whether read or not); each rise of PD_SCK (SCK) shifts a bit out, MSB first, and the 25th to 27th pick the next
    // input and gain (A 128, B 32, A 64) and take DT high again. SCK high over 60 µs powers it down; when it falls, the
    // chip resets to A, 128 and its first reading takes the settling time (400 ms at 10 a second, 50 ms at 80).
    // E+ is the module's excitation, AVDD = 1.25 V × (1 + 20 k / 8.2 k) = 4.30 V, less when VCC cannot give it
    function hx711() {
      const rate = opt.rate === "80" ? 80 : 10, settle = rate === 80 ? 0.05 : 0.4, t0 = d.onAt || 0;
      st = { n: 0, sck: 0, dout: 1, base: t0 + settle, readyAt: t0 + settle, word: 0, next: 25, gain: 128, ch: "A", pd: false, highAt: 0, reads: 0, mv: 0, code: 0, over: false, reading: false };
      const avdd = () => { const v = d.vddNow || 0; return Math.max(0, Math.min(4.3, v - 0.15)); };
      const inV = k => { const v = V(k); return v === undefined ? 0 : v; };
      const conv = () => {
        const v = st.ch === "B" ? inV("B+") - inV("B-") : inV("A+") - inV("A-"), fs = 0.5 * avdd() / st.gain;
        const raw = fs > 0 ? Math.round(v / fs * 8388608) : 0, c = Math.max(-8388608, Math.min(8388607, raw));
        st.over = raw !== c; st.mv = v * 1000; st.code = c;
        return c & 0xffffff;
      };
      // DT is pushed both ways: low as a pull, high as a drive to the supply (both read at once inside a library's transfer)
      d.drives = new Set(["DT"]);
      const setDout = b => { if (b !== st.dout) { st.dout = b; if (b) { d.pulls.delete("DT"); d.drives.add("DT"); } else { d.drives.delete("DT"); d.pulls.add("DT"); } changed(); } };
      // the next conversion's end after t (they keep their own rhythm)
      const nextReady = t => { const per = 1 / rate; return st.base + Math.max(1, Math.ceil((t - st.base) / per + 1e-9)) * per; };
      d.onSample = (t, now) => {
        st.tNow = t;
        const s = now ? now.SCK : st.sck;
        if (st.sck && s && !st.pd && t - st.highAt > 60e-6) { st.pd = true; st.n = 0; st.reading = false; setDout(1); }
        if (!st.pd && !st.reading && st.dout && t >= st.readyAt - 1e-12) setDout(0);
        if (s && !st.sck) {
          st.highAt = t;
          if (!st.pd && (st.reading || !st.dout)) {
            if (!st.reading) { st.reading = true; st.n = 0; st.word = conv(); }
            st.n++;
            if (st.n <= 24) setDout((st.word >> (24 - st.n)) & 1);
            else { setDout(1); if (st.n === 25) st.reads++; }
          }
        } else if (!s && st.sck) {
          if (st.pd) { st.pd = false; st.ch = "A"; st.gain = 128; st.base = t + settle; st.readyAt = st.base; d.writes++; }
          else if (st.reading && st.n >= 25) st.lastFall = t;
        }
        // a reading ends 50 µs after its last pulse: 25 pulses pick A 128, 26 B 32, 27 A 64 for the next one
        if (st.reading && st.n >= 25 && !s && st.lastFall !== undefined && t > st.lastFall + 5e-5) {
          const at = st.lastFall, ch = st.n === 26 ? "B" : "A", gain = st.n === 26 ? 32 : st.n === 27 ? 64 : 128;
          if (st.n > 27) warn(`it got ${st.n} clock pulses for a reading: 25 to 27 are allowed`);
          if (ch !== st.ch || gain !== st.gain) { st.ch = ch; st.gain = gain; st.base = at + settle; st.readyAt = st.base; } else st.readyAt = nextReady(at);
          st.reading = false; st.lastFall = undefined;
          if (t >= st.readyAt - 1e-12) setDout(0);
        }
        st.sck = s;
      };
      d.wake = () => {
        if (st.pd) return Infinity;
        let w = Infinity;
        if (!st.reading && st.dout && st.readyAt !== undefined) w = st.readyAt;
        if (st.sck) w = Math.min(w, st.highAt + 61e-6);
        if (st.reading && st.n >= 25 && !st.sck && st.lastFall !== undefined) w = Math.min(w, st.lastFall + 5.1e-5);
        return w;
      };
      d.stamps = () => {
        if (!d.power) return [];
        const out = [];
        const k = (d.vddNow || 0) > 0 ? avdd() / d.vddNow : 0;
        if (has("E+")) out.push(["g", "E+", "_gnd", 10], ["gm", "E+", "_gnd", "_vdd", "_gnd", 10 * k]);
        if (has("E-")) out.push(["g", "E-", "_gnd", 10]);
        return out;
      };
      d.state = () => ({ code: st.code, mv: st.mv, gain: st.gain, ch: st.ch, pd: st.pd, reads: st.reads, ready: !st.dout, avdd: avdd(), over: st.over });
    }
    function ads1115() {
      const FS = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256, 0.256, 0.256], SPS = [8, 16, 32, 64, 128, 250, 475, 860];
      st = { cfg: 0x8583, conv: 0, ptr: 0, lo: 0x8000, hi: 0x7fff, doneAt: 0, reads: 0 };
      let buf = [];
      const addr = () => 0x48 | ({ gnd: 0, vdd: 1, sda: 2, scl: 3 }[opt.addr || "gnd"] || 0);
      const inV = k => { const v = V(k); return v === undefined ? 0 : v; };
      const convert = (t, own) => {
        const mux = (st.cfg >> 12) & 7, fs = FS[(st.cfg >> 9) & 7];
        const pairs = [["A0", "A1"], ["A0", "A3"], ["A1", "A3"], ["A2", "A3"], ["A0"], ["A1"], ["A2"], ["A3"]][mux];
        const v = inV(pairs[0]) - (pairs[1] ? inV(pairs[1]) : 0), vdd = d.vddNow || 0;
        pairs.forEach(k => { const u = inV(k); if (u > vdd + 0.3 || u < -0.3) warn(`${k} is at ${u.toFixed(2)} V, outside its supply (0 … ${vdd.toFixed(1)} V): the inputs have clamp diodes and no divider`); });
        st.conv = Math.max(-32768, Math.min(32767, Math.round(v / fs * 32768)));
        st.last = { v, fs, mux, t }; if (!own) st.reads++;
        if (Math.abs(v) > fs) warn(`an input of ${v.toFixed(2)} V is over the ±${fs} V range set: the reading stops at full scale (setGain)`);
        st.doneAt = t + 1 / SPS[(st.cfg >> 5) & 7] + 25e-6;
      };
      // ---- ALERT/RDY (open drain): conversion ready (Hi_thresh's top bit set, Lo_thresh's clear), or the comparator
      const period = () => 1 / SPS[(st.cfg >> 5) & 7], que = () => st.cfg & 3, s16 = v => (v << 16) >> 16;
      const rdyMode = () => (st.hi & 0x8000) && !(st.lo & 0x8000);
      const alrtPull = pullOf("ALRT");
      // asserted: low, or high when the polarity bit is set (then low is its idle level). Off (queue bits 11): let go
      const alrt = on => { st.alrt = on; alrtPull(que() !== 3 && (on ? !(st.cfg & 8) : !!(st.cfg & 8))); };
      const converted = tc => {
        if (que() === 3) return;
        if (rdyMode()) { alrt(true); if (!(st.cfg & 0x100)) st.pulseEnd = tc + 8e-6; return; }
        const c = s16(st.conv), hi = s16(st.hi), lo = s16(st.lo);
        const out = st.cfg & 0x10 ? c > hi || c < lo : c > hi ? true : c < lo ? false : st.over;
        st.over = out; st.run = out ? (st.run || 0) + 1 : 0;
        if (st.run >= [1, 2, 4][que()]) alrt(true); else if (!out && !(st.cfg & 4)) alrt(false);
      };
      const armed = () => has("ALRT") && que() !== 3;
      // (the 8 µs ready pulse of the continuous mode is held until the circuit has been solved with it: one that
      // falls inside the board's own I²C transfer, which runs ahead of the circuit, is seen when the transfer is over,
      // as the board's interrupt flag would have kept it)
      const pulse = t => {
        if (st.pulseEnd === undefined || d.virtual) return;
        if (st.shown && t >= st.pulseEnd) { st.pulseEnd = undefined; alrt(false); }
        else if (!st.shown) { st.shown = true; if (t + 8e-6 > st.pulseEnd) st.pulseEnd = t + 8e-6; }
      };
      d.tick = t => {
        pulse(t);
        for (let n = 0; n < 4 && st.next !== undefined && t >= st.next; n++) {
          const tc = st.next;
          if (st.cfg & 0x100) st.next = undefined;
          else { convert(tc, true); st.next = tc + period(); if (st.next <= t) st.next = t + period(); }
          if (st.pulseEnd === undefined) { converted(tc); if (st.pulseEnd !== undefined) { st.shown = !d.virtual; if (st.shown && t + 8e-6 > st.pulseEnd) st.pulseEnd = t + 8e-6; } }
        }
      };
      d.wake = () => Math.min(st.pulseEnd === undefined ? Infinity : st.pulseEnd, st.next === undefined ? Infinity : st.next);
      const started = t => { st.pulseEnd = undefined; st.run = 0; st.over = false; if (rdyMode() || que() === 3) alrt(false); st.next = armed() ? (st.cfg & 0x100 ? st.doneAt : t + period()) : undefined; };
      bus = i2c({
        addr,
        start() { buf = []; },
        write(b, i, t) {
          if (i === 0) { st.ptr = b & 3; return; }
          buf.push(b);
          if (buf.length === 2) {
            const v = (buf[0] << 8) | buf[1]; d.writes++;
            if (st.ptr === 1) { st.cfg = v & 0x7fff; if ((v & 0x8000) && (v & 0x100)) { convert(t); started(t); } else if (!(v & 0x100)) { convert(t); started(t); } else if (que() === 3) alrt(false); }
            else if (st.ptr === 2) st.lo = v; else if (st.ptr === 3) st.hi = v;
          }
        },
        read(i, t) {
          // continuous mode: a fresh conversion at each read
          if (i === 0 && st.ptr === 0 && !(st.cfg & 0x100)) convert(t);
          // (a latched comparator alert is cleared by reading the conversion)
          if (i === 0 && st.ptr === 0 && (st.cfg & 4) && !rdyMode() && st.alrt) { st.run = 0; alrt(false); }
          const busy = (st.cfg & 0x100) && t < st.doneAt;
          const v = st.ptr === 0 ? st.conv & 0xffff : st.ptr === 1 ? (st.cfg & 0x7fff) | (busy ? 0 : 0x8000) : st.ptr === 2 ? st.lo : st.hi;
          return i % 2 ? v & 255 : (v >> 8) & 255;
        }
      }, pullOf("SDA"));
      d.stamps = () => (d.power ? ["A0", "A1", "A2", "A3"].filter(has).map(k => ["g", k, "_gnd", 1 / 10e6]) : []);
      d.state = () => ({ counts: st.conv, volts: st.last ? st.last.v : 0, range: FS[(st.cfg >> 9) & 7], mux: (st.cfg >> 12) & 7, reads: st.reads, alert: !!st.alrt });
    }

    // ---- INA219 ----
    function ina219() {
      st = { cfg: 0x399f, cal: 0, ptr: 0, reads: 0 };
      let buf = [];
      const base = { 40: 0x40, 41: 0x41, 44: 0x44, 45: 0x45 }[opt.addr || "40"] || 0x40;
      const rsh = +opt.shunt > 0 ? +opt.shunt : 0.1;
      const meas = () => {
        const vp = V("VIN+") || 0, vn = V("VIN-") || 0, vs = vp - vn;
        const pg = (st.cfg >> 11) & 3, fs = 0.04 * (1 << pg);
        if (Math.abs(vs) > fs + 1e-4) warn(`the shunt drops ${(vs * 1000).toFixed(0)} mV, over the ±${Math.round(fs * 1000)} mV range set: the reading stops there (a smaller shunt, or a wider range)`);
        if (vn > ((st.cfg >> 13) & 1 ? 32 : 16) + 0.01) warn(`the bus is at ${vn.toFixed(1)} V, over the ${(st.cfg >> 13) & 1 ? 32 : 16} V range set`);
        if (vn > 26.05 || vp > 26.05) warn(`its inputs are at ${Math.max(vn, vp).toFixed(1)} V: the INA219 measures up to 26 V`);
        const sh = Math.max(-fs, Math.min(fs, vs));
        const shunt = Math.round(sh / 10e-6), busv = Math.max(0, Math.min(8000, Math.round(Math.max(0, vn) / 4e-3)));
        const cur = st.cal ? Math.trunc(shunt * st.cal / 4096) : 0, pw = st.cal ? Math.trunc(cur * busv / 5000) : 0;
        st.last = { vs, vbus: vn, i: vs / rsh }; st.reads++;
        return [st.cfg, shunt & 0xffff, (busv << 3) | 2, pw & 0xffff, cur & 0xffff, st.cal];
      };
      let regs = null;
      bus = i2c({
        addr: () => base,
        start(rd) { buf = []; if (rd) regs = meas(); },
        write(b, i) {
          if (i === 0) { st.ptr = b & 7; return; }
          buf.push(b);
          if (buf.length === 2) { const v = (buf[0] << 8) | buf[1]; d.writes++; if (st.ptr === 0) { st.cfg = v & 0x8000 ? 0x399f : v & 0x3fff; if (v & 0x8000) st.cal = 0; } else if (st.ptr === 5) st.cal = v & 0xfffe; }
        },
        read(i) { const v = (regs || meas())[Math.min(st.ptr, 5)] || 0; return i % 2 ? v & 255 : (v >> 8) & 255; }
      }, pullOf("SDA"));
      // the module's shunt between VIN+ and VIN−; each input takes about 20 µA
      d.stamps = () => { const o = []; if (has("VIN+") && has("VIN-")) o.push(["g", "VIN+", "VIN-", 1 / rsh]); if (d.power) ["VIN+", "VIN-"].filter(has).forEach(k => o.push(["g", k, "_gnd", 1 / 320e3])); return o; };
      d.state = () => { const vp = V("VIN+") || 0, vn = V("VIN-") || 0; return { vbus: vn, vshunt: vp - vn, amps: (vp - vn) / rsh, shunt: rsh, cal: st.cal, reads: st.reads }; };
    }

    // ---- INA226 (TI SBOS547B) ----
    // The shunt's drop in 2.5 µV steps (±81.92 mV), the bus at VBS in 1.25 mV steps (to 36 V), and, once the
    // calibration register is set, current = shunt × CAL / 2048 and power = |current| × bus / 20000. Readings come
    // in at the end of each conversion: AVG × (bus time + shunt time) after the configuration is written (2.2 ms
    // at its reset values), so a sketch reading at once after power-up gets zeros. Mask/Enable: CVRF (bit 3) is
    // set by each conversion and cleared by reading the register; ALE pulls low on the function enabled there
    // (shunt or bus over/under the alert limit, power over it, or conversion ready).
    function ina226() {
      const CT = [140e-6, 204e-6, 332e-6, 588e-6, 1.1e-3, 2.116e-3, 4.156e-3, 8.244e-3], AVG = [1, 4, 16, 64, 128, 256, 512, 1024];
      const rsh = +opt.shunt > 0 ? +opt.shunt : 0.1;
      const base = parseInt(opt.addr || "40", 16) || 0x40;
      st = { cfg: 0x4127, cal: 0, me: 0, lim: 0, ptr: 0, reads: 0, t0: d.onAt || 0, seen: 0, held: null, alert: false };
      let buf = [];
      const period = () => { const c = st.cfg, m = c & 7; return AVG[(c >> 9) & 7] * ((m & 2 ? CT[(c >> 6) & 7] : 0) + (m & 1 ? CT[(c >> 3) & 7] : 0)); };
      const convs = t => { const m = st.cfg & 7, T = period(); if (!(m & 3) || T <= 0) return 0; const k = Math.floor((t - st.t0) / T + 1e-9); return m & 4 ? k : Math.min(1, k); };
      const meas = () => {
        const vp = V("IN+") || 0, vn = V("IN-") || 0, vs = vp - vn, vb = V("VBS");
        if (Math.abs(vs) > 0.08192) warn(`the shunt drops ${(vs * 1000).toFixed(0)} mV, over the ±81.92 mV it reads: the reading stops there (a smaller shunt)`);
        if (Math.max(vp, vn, vb || 0) > 36.05) warn(`its inputs are at ${Math.max(vp, vn, vb || 0).toFixed(1)} V: the INA226 measures up to 36 V`);
        const m = st.cfg & 7, h = st.held || { sh: 0, bus: 0 };
        const sh = m & 1 ? Math.max(-32768, Math.min(32767, Math.round(vs / 2.5e-6))) : h.sh;
        const bus = m & 2 ? Math.max(0, Math.min(32767, Math.round(Math.max(0, vb || 0) / 1.25e-3))) : h.bus;
        st.last = { vs, vbus: vb || 0, i: vs / rsh };
        return { sh, bus };
      };
      const regs = t => {
        const n = convs(t), m = st.cfg & 7;
        let r;
        if (n < 1) r = st.held || { sh: 0, bus: 0 };
        else if (!(m & 4)) { if (!st.held || st.held.done !== st.t0) { st.held = Object.assign(meas(), { done: st.t0 }); } r = st.held; }
        else r = st.held = Object.assign(meas(), { done: st.t0 });
        const cur = st.cal ? Math.max(-32768, Math.min(32767, Math.trunc(((r.sh << 16) >> 16) * st.cal / 2048))) : 0;
        const pw = st.cal ? Math.min(65535, Math.trunc(Math.abs(cur) * r.bus / 20000)) : 0;
        return { 0: st.cfg, 1: r.sh & 0xffff, 2: r.bus, 3: pw, 4: cur & 0xffff, 5: st.cal, 6: st.me | (n > st.seen ? 8 : 0), 7: st.lim, 0xfe: 0x5449, 0xff: 0x2260 };
      };
      // the alert: one function at a time (the highest set bit of 15…10), polarity and latch from bits 1 and 0
      const alertNow = t => {
        const f = st.me & 0xfc00; if (!f) return false;
        const r = regs(t), s = (r[1] << 16) >> 16, L = (st.lim << 16) >> 16;
        if (f & 0x8000) return s > L; if (f & 0x4000) return s < L; if (f & 0x2000) return r[2] > st.lim; if (f & 0x1000) return r[2] < st.lim;
        if (f & 0x0800) return r[3] > st.lim; return convs(t) > st.seen;
      };
      let pend = null;
      bus = i2c({
        addr: () => base,
        start(rd, t) { buf = []; if (rd) { pend = regs(t); st.reads++; } },
        write(b, i, t) {
          if (i === 0) { st.ptr = b; return; }
          buf.push(b);
          if (buf.length === 2) {
            const v = (buf[0] << 8) | buf[1]; d.writes++;
            if (st.ptr === 0) { if (v & 0x8000) { st.cfg = 0x4127; st.cal = 0; st.me = 0; st.lim = 0; } else st.cfg = (v & 0x0fff) | 0x4000; st.t0 = t; st.seen = 0; st.held = null; }
            else if (st.ptr === 5) st.cal = v & 0x7fff;
            else if (st.ptr === 6) st.me = v & 0xfc03;
            else if (st.ptr === 7) st.lim = v;
            changed();
          }
        },
        read(i, t) { const r = pend || regs(t), v = r[st.ptr] || 0; if (st.ptr === 6 && i % 2) { st.seen = convs(t); st.alert = false; } return i % 2 ? v & 255 : (v >> 8) & 255; }
      }, pullOf("SDA"));
      // ALE: open drain, active low unless APOL; latched with LEN until Mask/Enable is read
      d.drives = new Set();
      d.onSample = t => {
        st.tNow = t;
        const a = alertNow(t); st.alert = (st.me & 1) ? st.alert || a : a;
        const low = (st.me & 2) ? !st.alert : st.alert;
        if (wiredK("ALE") && low !== d.pulls.has("ALE")) { if (low) d.pulls.add("ALE"); else d.pulls.delete("ALE"); changed(); }
      };
      d.wake = () => { if (st.tNow === undefined || !(st.me & 0x0400)) return Infinity; const T = period(); return T > 0 ? st.t0 + (convs(st.tNow) + 1) * T + 1e-9 : Infinity; };
      d.check = () => { if (!wiredK("VBS")) warn("its VBS is open: it reads the bus voltage there (tie VBS to IN− for the load's voltage)"); };
      // the module's shunt between IN+ and IN−; each input takes about 10 µA, VBS 830 kΩ
      d.stamps = () => { const o = []; if (has("IN+") && has("IN-")) o.push(["g", "IN+", "IN-", 1 / rsh]); if (d.power) { ["IN+", "IN-"].filter(has).forEach(k => o.push(["g", k, "_gnd", 1 / 1e6])); if (has("VBS")) o.push(["g", "VBS", "_gnd", 1 / 830e3]); } return o; };
      d.state = () => { const vp = V("IN+") || 0, vn = V("IN-") || 0; return { vbus: V("VBS") || 0, vshunt: vp - vn, amps: (vp - vn) / rsh, shunt: rsh, cal: st.cal, cfg: st.cfg, reads: st.reads, alert: !!st.alert }; };
    }

    // ---- INA3221 (TI SBOS576B) ----
    // Three channels, each a shunt drop in 40 µV steps (±163.8 mV) and a bus voltage at its IN− in 8 mV steps
    // (to 26 V), both left-justified by 3 bits. Channels enabled in the configuration (bits 14…12) are converted in
    // turn; a reading stays 0 until its first conversion. CRI (each shunt against its critical limit) and WAR
    // (against its warning limit) pull low while over, PV releases (goes high on its pull-up) while every enabled bus
    // voltage is between the power-valid limits (9 and 10 V at reset). The module's shunts: 0.1 Ω (Adafruit's 0.05 Ω).
    function ina3221() {
      const CT = [140e-6, 204e-6, 332e-6, 588e-6, 1.1e-3, 2.116e-3, 4.156e-3, 8.244e-3], AVG = [1, 4, 16, 64, 128, 256, 512, 1024];
      const rsh = +opt.shunt > 0 ? +opt.shunt : 0.1;
      const base = parseInt(opt.addr || "40", 16) || 0x40;
      const fresh = () => ({ cfg: 0x7127, crit: [0x7ff8, 0x7ff8, 0x7ff8], warn: [0x7ff8, 0x7ff8, 0x7ff8], sum: 0x7ffe, me: 0x0002, pvu: 0x2710, pvl: 0x2328, ptr: 0, t0: d.onAt || 0, seen: 0 });
      st = Object.assign(fresh(), { reads: 0 });
      const held = [{ sh: 0, bus: 0 }, { sh: 0, bus: 0 }, { sh: 0, bus: 0 }];
      let buf = [];
      const on = c => !!(st.cfg & (0x4000 >> c));
      const period = () => { const c = st.cfg, m = c & 7, n = [0, 1, 2].filter(on).length; return n * AVG[(c >> 9) & 7] * ((m & 2 ? CT[(c >> 6) & 7] : 0) + (m & 1 ? CT[(c >> 3) & 7] : 0)); };
      const convs = t => { const m = st.cfg & 7, T = period(); if (!(m & 3) || T <= 0) return 0; const k = Math.floor((t - st.t0) / T + 1e-9); return m & 4 ? k : Math.min(1, k); };
      const meas = c => {
        const vp = V(`IN${c + 1}+`), vn = V(`IN${c + 1}-`);
        if (vp === undefined || vn === undefined) return { sh: 0, bus: Math.max(0, Math.round((vn || 0) / 8e-3)) };
        const vs = vp - vn;
        if (Math.abs(vs) > 0.1638) warn(`channel ${c + 1}'s shunt drops ${(vs * 1000).toFixed(0)} mV, over the ±163.8 mV it reads`);
        if (Math.max(vp, vn) > 26.05) warn(`channel ${c + 1} is at ${Math.max(vp, vn).toFixed(1)} V: the INA3221 measures up to 26 V`);
        return { sh: Math.max(-4096, Math.min(4095, Math.round(vs / 40e-6))), bus: Math.max(0, Math.min(4095, Math.round(Math.max(0, vn) / 8e-3))) };
      };
      const update = t => {
        if (convs(t) < 1) return;
        const m = st.cfg & 7;
        if (!(m & 4) && st.doneAt === st.t0) return;
        [0, 1, 2].filter(on).forEach(c => { const r = meas(c); if (m & 1) held[c].sh = r.sh; if (m & 2) held[c].bus = r.bus; });
        st.doneAt = st.t0;
      };
      const flags = t => {
        let f = 0;
        [0, 1, 2].forEach(c => { if (!on(c)) return; const s = held[c].sh << 3; if (s > ((st.crit[c] << 16) >> 16)) f |= 0x200 >> c; if (s > ((st.warn[c] << 16) >> 16)) f |= 0x20 >> c; });
        const ens = [0, 1, 2].filter(on);
        if (ens.length && ens.every(c => held[c].bus * 8 >= st.pvl && held[c].bus * 8 <= st.pvu)) f |= 4;
        if (convs(t) > st.seen) f |= 1;
        return f;
      };
      const regs = t => {
        update(t);
        const r = { 0: st.cfg, 13: st.sum, 14: st.sum, 15: (st.me & 0x7c00) | flags(t), 16: st.pvu, 17: st.pvl, 0xfe: 0x5449, 0xff: 0x3220 };
        [0, 1, 2].forEach(c => { r[1 + 2 * c] = (held[c].sh << 3) & 0xfff8; r[2 + 2 * c] = (held[c].bus << 3) & 0xfff8; r[7 + 2 * c] = st.crit[c]; r[8 + 2 * c] = st.warn[c]; });
        return r;
      };
      let pend = null;
      bus = i2c({
        addr: () => base,
        start(rd, t) { buf = []; if (rd) { pend = regs(t); st.reads++; } },
        write(b, i, t) {
          if (i === 0) { st.ptr = b; return; }
          buf.push(b);
          if (buf.length === 2) {
            const v = (buf[0] << 8) | buf[1], p = st.ptr; d.writes++;
            if (p === 0) { if (v & 0x8000) Object.assign(st, fresh(), { ptr: 0, t0: t }); else { st.cfg = v & 0x7fff; st.t0 = t; st.seen = 0; } }
            else if (p >= 7 && p <= 12) { const c = (p - 7) >> 1; if ((p - 7) & 1) st.warn[c] = v & 0xfff8; else st.crit[c] = v & 0xfff8; }
            else if (p === 14) st.sum = v & 0xfffe; else if (p === 15) st.me = v & 0x7c00; else if (p === 16) st.pvu = v & 0xfff8; else if (p === 17) st.pvl = v & 0xfff8;
            changed();
          }
        },
        read(i, t) { const r = pend || regs(t), v = r[st.ptr] || 0; if (st.ptr === 15 && i % 2) st.seen = convs(t); return i % 2 ? v & 255 : (v >> 8) & 255; }
      }, pullOf("SDA"));
      d.onSample = t => {
        st.tNow = t; update(t);
        const f = flags(t), want = { CRI: !!(f & 0x380), WAR: !!(f & 0x38), PV: !(f & 4) };
        Object.entries(want).forEach(([k, low]) => { if (wiredK(k) && low !== d.pulls.has(k)) { if (low) d.pulls.add(k); else d.pulls.delete(k); changed(); } });
      };
      d.wake = () => { if (st.tNow === undefined) return Infinity; const T = period(); return T > 0 && convs(st.tNow) < 1 ? st.t0 + T + 1e-9 : Infinity; };
      d.stamps = () => {
        const o = [];
        [1, 2, 3].forEach(c => { const a = `IN${c}+`, b = `IN${c}-`; if (has(a) && has(b) && wiredK(a) && wiredK(b)) o.push(["g", a, b, 1 / rsh]); if (d.power) [a, b].filter(k => has(k) && wiredK(k)).forEach(k => o.push(["g", k, "_gnd", 1 / 670e3])); });
        return o;
      };
      d.state = () => ({ ch: [1, 2, 3].map(c => { const vp = V(`IN${c}+`), vn = V(`IN${c}-`); return { on: on(c - 1), wired: wiredK(`IN${c}+`) && wiredK(`IN${c}-`), vbus: vn || 0, vshunt: (vp || 0) - (vn || 0), amps: ((vp || 0) - (vn || 0)) / rsh }; }), shunt: rsh, cfg: st.cfg, reads: st.reads });
    }

    // ---- MAX17048 (Maxim 19-6171 rev 5) ----
    // Fed by the cell it measures (CELL, 2.5–4.5 V): VCELL in 78.125 µV steps, SOC in 1/256 % from ModelGauge, here
    // the cell's open-circuit curve (opt.ocv, the same as the app's Li-ion battery) read at VCELL and followed with a
    // 30 s time constant after a quick-start at power-up (so a load's sag moves it slowly, as the real one's model
    // does). CRATE in 0.208 %/h. Registers are 16 bits, read and written a byte at a time (a 1-byte read of an even
    // address gets the high byte). ALRT pulls low while CONFIG's ALRT bit is set: cell over or under VALERT, SOC
    // under 32 − ATHD % (4 % at reset), and with ALSC every 1 % change. CMD 0x5400 resets it (no ACK on the last
    // byte, as the real one), QSTRT's rise or MODE's quick-start bit restarts the estimate from the cell's voltage now.
    function max17048() {
      const ocv = Array.isArray(opt.ocv) && opt.ocv.length > 1 ? opt.ocv : [[0, 3.0], [0.05, 3.4], [0.2, 3.6], [0.5, 3.7], [0.9, 4.05], [1, 4.2]];
      const socOf = v => { if (v <= ocv[0][1]) return 0; for (let i = 1; i < ocv.length; i++) if (v <= ocv[i][1]) return 100 * (ocv[i - 1][0] + (v - ocv[i - 1][1]) / (ocv[i][1] - ocv[i - 1][1]) * (ocv[i][0] - ocv[i - 1][0])); return 100; };
      const r = new Uint8Array(256);
      const put = (a, v) => { r[a] = (v >> 8) & 255; r[a + 1] = v & 255; };
      put(0x06, 0); put(0x08, 0x0012); put(0x0a, 0x8030); put(0x0c, 0x971c); put(0x14, 0x00ff); put(0x18, 0x9600); put(0x1a, 0x0100);
      st = { r, ptr: 0, soc: null, tLast: null, crate: 0, reads: 0, qs: 0, lastPct: null, hist: [] };
      const vcell = () => Math.max(0, d.vddNow || 0);
      const quick = () => { st.soc = socOf(vcell()); st.qs++; };
      const refresh = () => {
        const v = vcell(), soc = Math.max(0, Math.min(255.996, st.soc === null ? socOf(v) : st.soc));
        put(0x02, Math.min(65535, Math.round(v / 78.125e-6))); put(0x04, Math.round(soc * 256));
        put(0x16, Math.max(-32768, Math.min(32767, Math.round(st.crate / 0.208))) & 0xffff);
        const hb = r[0x0a] === 0xff && r[0x0b] === 0xff; r[0x06] = (r[0x06] & 0x60) | (hb ? 0x10 : 0);
      };
      let first = true;
      bus = i2c({
        addr: () => 0x36,
        start(rd) { first = !rd; if (rd) refresh(); },
        write(b) {
          if (first) { st.ptr = b; first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 255; d.writes++;
          if (a === 0xfe) { r[0xfe] = b; return; }
          if (a === 0xff) { if (r[0xfe] === 0x54 && b === 0x00) { init(); return false; } return; }
          if (a === 0x06) { if (b & 0x40) { quick(); } r[0x06] = b & 0x20; return; }
          if (a === 0x08 || a === 0x09 || a < 0x06 || a === 0x16 || a === 0x17) return;
          if (a === 0x1a) { r[0x1a] = b & 0x7f; changed(); return; }
          if (a === 0x0d) { r[0x0d] = (r[0x0d] & 0x20 & b) | (b & 0xdf); changed(); return; }
          r[a] = b; changed();
        },
        read(i, t) { void t; const v = r[st.ptr]; st.ptr = (st.ptr + 1) & 255; st.reads++; return v; }
      }, pullOf("SDA"));
      const raise = flag => { r[0x1a] |= flag; r[0x0d] |= 0x20; changed(); };
      d.onSample = (t, now) => {
        const v = vcell(), dt = st.tLast === null ? 0 : t - st.tLast; st.tLast = t; st.tNow = t;
        if (st.soc === null && t > (d.onAt || 0) + 10e-3) quick();
        const sleeping = (r[0x06] & 0x20) && (r[0x0d] & 0x80);
        if (st.soc !== null && dt > 0 && !sleeping) {
          const was = st.soc; st.soc += (socOf(v) - st.soc) * (1 - Math.exp(-dt / 30));
          st.crate = st.crate + ((st.soc - was) / dt * 3600 - st.crate) * Math.min(1, dt / 1);
        }
        if (now && now.QSTRT && !(d.prev && d.prev.QSTRT)) quick();
        if (st.soc !== null && !sleeping) {
          const lo = r[0x14] * 0.02, hi = r[0x15] * 0.02;
          if (v > hi && hi > 0 && !(r[0x1a] & 0x02)) raise(0x02);
          if (v < lo && !(r[0x1a] & 0x04)) raise(0x04);
          const athd = 32 - (r[0x0d] & 31);
          if (st.soc < athd && !(r[0x1a] & 0x10)) raise(0x10);
          const pct = Math.floor(st.soc);
          if ((r[0x0d] & 0x40) && st.lastPct !== null && pct !== st.lastPct) raise(0x20);
          st.lastPct = pct;
        }
        const low = !!(r[0x0d] & 0x20);
        if (wiredK("ALRT") && low !== d.pulls.has("ALRT")) { if (low) d.pulls.add("ALRT"); else d.pulls.delete("ALRT"); changed(); }
      };
      d.wake = () => (st.soc === null && st.tNow !== undefined ? (d.onAt || 0) + 10.001e-3 : Infinity);
      d.check = () => { const v = vcell(); if (v > 4.5) warn(`its CELL is at ${v.toFixed(2)} V: it gauges one Li-ion cell (2.5–4.5 V); for a pack, the MAX17049 or one gauge a cell`); };
      d.state = () => ({ vcell: vcell(), soc: st.soc === null ? socOf(vcell()) : st.soc, crate: st.crate, alert: !!(r[0x0d] & 0x20), status: r[0x1a], reads: st.reads, quick: st.qs });
    }

    // ---- a Li-ion protection board (BMS): cells in series on B−, B1…, B+; its MOSFETs between B− and P− ----
    // Two switches in series through the node M (keys' last), each with its body diode: the discharge FET (B− to M)
    // opens on any cell under uv (after tuv), on over-current (ocp after tocp, 3 × ocp after 200 µs); the charge
    // FET (M to P−) opens on any cell over ov (after tov). The diodes (built by the part) still let a charge in past
    // an open discharge FET, and a load draw past an open charge FET. Released: under-voltage once every cell is over
    // uvr, over-voltage once every cell is under ovr, over-current once the load is gone (P− pulled back to B− by
    // its 300 kΩ). Balancing (opt.bal): rbal across each cell over bal volts.
    //   opt: cells, ov, ovr, uv, uvr, ocp, ron, tov, tuv, tocp, bal, rbal
    function bms() {
      const n = Math.max(1, Math.min(8, +opt.cells || 1)), ron = (+opt.ron || 0.02) / 2, ocp = +opt.ocp || 3;
      const tov = opt.tov || 0.1, tuv = opt.tuv || 0.05, tocp = opt.tocp || 0.01;
      const K = d.keep || (d.keep = { chg: true, dsg: true, bal: [] });
      const fresh = () => ({ tLast: null, ovAt: null, uvAt: null, ocAt: null, scAt: null, why: "", trips: 0, i: 0, cells: [], said: {} });
      st = K.st || (K.st = fresh());
      const taps = ["B-", ...Array.from({ length: n - 1 }, (_, k) => "B" + (k + 1)), "B+"];
      const v = k => { const u = V && has(k) ? V(k) : undefined; return u === undefined ? 0 : u; };
      const set = (k, on, why) => { if (K[k] !== on) { K[k] = on; if (!on) { st.why = why; st.trips++; } changed(); } };
      d.onSample = t => {
        if (st.tLast !== null && t < st.tLast - 1e-12) { Object.assign(st, fresh()); K.chg = K.dsg = true; K.bal = []; changed(); }
        st.tLast = t;
        const cells = taps.slice(1).map((k, i) => v(k) - v(taps[i])); st.cells = cells;
        const hi = Math.max(...cells), lo = Math.min(...cells);
        const vds = v("P-") - v("B-"); st.i = K.chg && K.dsg ? vds / (2 * ron) : 0;
        // over-charge
        if (hi > opt.ov) { if (st.ovAt === null) st.ovAt = t; if (t - st.ovAt >= tov) set("chg", false, "ov"); } else st.ovAt = null;
        if (!K.chg && hi < opt.ovr) set("chg", true);
        // over-discharge
        if (lo < opt.uv) { if (st.uvAt === null) st.uvAt = t; if (t - st.uvAt >= tuv) set("dsg", false, "uv"); } else st.uvAt = null;
        // over-current while discharging, and a short
        if (K.dsg && K.chg && st.i > ocp) { if (st.ocAt === null) st.ocAt = t; if (t - st.ocAt >= tocp) set("dsg", false, "oc"); } else st.ocAt = null;
        if (K.dsg && K.chg && st.i > 3 * ocp) { if (st.scAt === null) st.scAt = t; if (t - st.scAt >= 200e-6) set("dsg", false, "sc"); } else st.scAt = null;
        if (!K.dsg) { const back = st.why === "uv" ? lo > opt.uvr : vds < 0.1; if (back && (st.why !== "uv" || lo > opt.uvr)) set("dsg", true); }
        if (opt.bal) { const b = cells.map((c, i) => (K.bal[i] ? c > opt.bal - 0.03 : c > opt.bal)); if (b.join() !== K.bal.join()) { K.bal = b; changed(); } }
        const sayOnce = (k, w) => { if (!st.said[k]) { st.said[k] = true; warn(w); } };
        if (!K.dsg && st.why === "uv") sayOnce("uv", `a cell fell under ${opt.uv} V: it cut the load off (back on once every cell is over ${opt.uvr} V, or on the charger)`);
        if (!K.dsg && (st.why === "oc" || st.why === "sc")) sayOnce("oc", `the load took over ${st.why === "sc" ? 3 * ocp : ocp} A: it cut the load off (${st.why === "sc" ? "a short" : "over-current"}; back on once the load is gone)`);
        if (!K.chg) sayOnce("ov", `a cell rose over ${opt.ov} V: it stopped the charge (back on under ${opt.ovr} V)`);
      };
      d.wake = () => { if (st.tLast === null) return Infinity; let w = Infinity; if (st.ovAt !== null && K.chg) w = Math.min(w, st.ovAt + tov); if (st.uvAt !== null && K.dsg) w = Math.min(w, st.uvAt + tuv); if (st.ocAt !== null && K.dsg) w = Math.min(w, st.ocAt + tocp); if (st.scAt !== null && K.dsg) w = Math.min(w, st.scAt + 200e-6); return w > st.tLast ? w + 1e-9 : Infinity; };
      d.stamps = () => {
        const o = [["g", "B-", "M", K.dsg ? 1 / ron : 1e-9], ["g", "M", "P-", K.chg ? 1 / ron : 1e-9]];
        if (opt.bal) K.bal.forEach((b, i) => { if (b) o.push(["g", taps[i + 1], taps[i], 1 / (+opt.rbal || 68)]); });
        return o;
      };
      d.state = () => ({ cells: st.cells.slice(), i: st.i, chg: K.chg, dsg: K.dsg, why: st.why, trips: st.trips, bal: K.bal.slice() });
    }

    // ---- PCA9685 (NXP rev 4): 16 PWM outputs, 12 bits, on I²C ----
    // Its oscillator (25 MHz) over PRE_SCALE + 1 clocks a 4096-step counter; each output goes high at its ON count and
    // low at its OFF count (bit 4 of ON_H: always on, of OFF_H: always off, which wins). MODE1: SLEEP (set at reset:
    // the outputs stay off and PRE_SCALE can only be written while asleep), AI (auto-increment; without it every byte
    // of a write lands in the same register), RESTART read as set after a wake with outputs that were running.
    // MODE2: INVRT, OUTDRV (totem pole, else open drain). OE high turns the outputs off (the board pulls it low).
    // The breakout's 220 Ω in each output line is in the stamps' drive, not drawn.
    // ---- MCP23017 (Microchip DS20001952C), IOCON.BANK = 0 register map: IODIR A/B 0x00/0x01 (all inputs at reset), IPOL,
    // GPINTEN, DEFVAL, INTCON, IOCON (0x0A = 0x0B), GPPU (100 kΩ pull-ups), INTF, INTCAP, GPIO 0x12/0x13, OLAT 0x14/0x15.
    // The address pointer steps on after each byte (SEQOP = 0), round the 22 registers. Interrupt on change (or against
    // DEFVAL): INTF and INTCAP latch, INTA/INTB go active (low, push-pull, unless IOCON says ODR/INTPOL; MIRROR ties them)
    // until INTCAP or GPIO of that port is read. RESET low: all registers back to their reset values
    function mcp23017() {
      const r = new Uint8Array(0x16); r[0] = 0xff; r[1] = 0xff;
      st = { r, ptr: 0, last: [0, 0], int: [false, false], tNow: d.onAt || 0 };
      const pins = p => Array.from({ length: 8 }, (_, k) => (p ? "GPB" : "GPA") + k);
      const addr = () => 0x20 | (d.prev.A0 ? 1 : 0) | (d.prev.A1 ? 2 : 0) | (d.prev.A2 ? 4 : 0);
      const iocon = () => r[0x0a];
      // the pins' levels now, as the port reads them (an output reads back its latch's level)
      const port = p => pins(p).reduce((v, k, i) => ((r[p] >> i) & 1 ? ((wiredK(k) ? d.prev[k] : (r[0x0c + p] >> i) & 1) ? v | (1 << i) : v) : ((r[0x14 + p] >> i) & 1 ? v | (1 << i) : v)), 0);
      const outs = () => {
        let ch = false;
        [0, 1].forEach(p => pins(p).forEach((k, i) => {
          if (!wiredK(k)) return;
          const out = !((r[p] >> i) & 1), hi = (r[0x14 + p] >> i) & 1, want = out ? (hi ? "d" : "p") : "z";
          const now = d.drives.has(k) ? "d" : d.pulls.has(k) ? "p" : "z";
          if (want !== now) { d.drives.delete(k); d.pulls.delete(k); if (want === "d") d.drives.add(k); else if (want === "p") d.pulls.add(k); ch = true; }
        }));
        // INTA / INTB: active while a flag is up (MIRROR: either port's flag on both)
        const c = iocon(), mir = !!(c & 0x40), odr = !!(c & 0x04), pol = !!(c & 0x02);
        [0, 1].forEach(p => {
          const k = p ? "INTB" : "INTA"; if (!wiredK(k)) return;
          const act = mir ? st.int[0] || st.int[1] : st.int[p], hi = odr ? !act ? null : false : act === pol;
          const want = hi === null ? "z" : hi ? "d" : "p", now = d.drives.has(k) ? "d" : d.pulls.has(k) ? "p" : "z";
          if (want !== now) { d.drives.delete(k); d.pulls.delete(k); if (want === "d") d.drives.add(k); else if (want === "p") d.pulls.add(k); ch = true; }
        });
        if (ch) changed();
      };
      const rst = () => { r.fill(0); r[0] = 0xff; r[1] = 0xff; st.int = [false, false]; st.ptr = 0; outs(); };
      let first = true;
      bus = i2c({
        addr, start(rd) { first = !rd; },
        write(b) {
          if (first) { st.ptr = b % 0x16; first = false; return; }
          const a = st.ptr; d.writes++;
          if (a === 0x0a || a === 0x0b) r[0x0a] = r[0x0b] = b & 0xfe;
          else if (a === 0x0e || a === 0x0f || a === 0x10 || a === 0x11) { /* read-only */ }
          else if (a === 0x12 || a === 0x13) r[a + 2] = b;          // (a write to GPIO writes OLAT)
          else r[a] = b;
          if (!(iocon() & 0x20)) st.ptr = (a + 1) % 0x16;
          outs();
        },
        read() {
          const a = st.ptr; let v;
          if (a === 0x12 || a === 0x13) { const p = a - 0x12; v = port(p) ^ r[2 + p]; st.int[p] = false; r[0x0e + p] = 0; }
          else if (a === 0x10 || a === 0x11) { const p = a - 0x10; v = r[a]; st.int[p] = false; r[0x0e + p] = 0; }
          else v = r[a];
          if (!(iocon() & 0x20)) st.ptr = (a + 1) % 0x16;
          outs();
          return v;
        }
      }, pullOf("SDA"));
      d.drives = new Set();
      // the inputs' pull-ups (GPPU, 100 kΩ)
      d.stamps = () => { const o = []; if (!d.power) return o; [0, 1].forEach(p => pins(p).forEach((k, i) => { if (has(k) && ((r[p] >> i) & 1) && ((r[0x0c + p] >> i) & 1)) o.push(["g", k, "_vdd", 1 / 100e3]); })); return o; };
      d.onSample = (t, now) => {
        st.tNow = t;
        if (wiredK("RESET") && now.RESET === 0) { if (!st.inReset) { st.inReset = true; rst(); changed(); } return; }
        st.inReset = false;
        [0, 1].forEach(p => {
          const v = pins(p).reduce((x, k, i) => ((wiredK(k) ? now[k] : (r[0x0c + p] >> i) & 1) ? x | (1 << i) : x), 0), en = r[0x04 + p] & r[p];
          const ref = pins(p).reduce((x, k, i) => ((r[0x08 + p] >> i) & 1 ? x | (((r[0x06 + p] >> i) & 1) << i) : x | (((st.last[p] >> i) & 1) << i)), 0);
          const hit = (v ^ ref) & en;
          if (hit && !st.int[p]) { r[0x0e + p] = hit; r[0x10 + p] = v; st.int[p] = true; }
          st.last[p] = v;
        });
        outs();
      };
      d.reset0 = rst;
      d.state = () => ({ addr: addr(), iodir: [r[0], r[1]], olat: [r[0x14], r[0x15]], gppu: [r[0x0c], r[0x0d]], gpio: [port(0), port(1)], int: st.int.slice(), intf: [r[0x0e], r[0x0f]], intcap: [r[0x10], r[0x11]], iocon: r[0x0a] });
      outs();
    }
    // ---- CD74HC4067 (TI SCHS209): S3–S0 pick the channel joined to SIG, EN high opens them all; the switch is about
    // 70 Ω at 4.5 V (more at a lower supply); either way, analogue or digital
    function mux4067() {
      st = { ch: -1, n: 0 };
      const ron = () => { const v = d.vddNow || 5; return v >= 4.5 ? 70 : v >= 3 ? 70 + (4.5 - v) * 40 : 160 + (3 - v) * 120; };
      const pick = now => (now.EN && wiredK("EN") ? -1 : (now.S0 ? 1 : 0) | (now.S1 ? 2 : 0) | (now.S2 ? 4 : 0) | (now.S3 ? 8 : 0));
      d.onSample = (t, now) => { const c = pick(now); if (c !== st.ch) { st.ch = c; st.n++; changed(); } };
      d.stamps = () => (d.power && st.ch >= 0 && has("SIG") && has("C" + st.ch) ? [["g", "SIG", "C" + st.ch, 1 / ron()]] : []);
      d.state = () => ({ channel: st.ch, ron: Math.round(ron()), switches: st.n });
    }
    // ---- MCP3008 (Microchip DS21295): CS low, a start bit (the first 1 on DIN), SGL/DIFF, D2–D0; the input is sampled
    // from the 4th rising clock after the start; on the falling edge after the 5th a null bit, then B9…B0 MSB first on the
    // falling edges (and B1…B9 again LSB first if the clock goes on). Code = 1024 × Vin / VREF, 0–1023
    function mcp3008() {
      st = { s: "idle", n: 0, cmd: 0, code: 0, out: [], k: 0, reads: 0, last: [] };
      const vin = (pos, neg) => Math.max(0, (V(pos) || 0) - (neg ? (V(neg) || 0) : (V("AGND") || 0)));
      const conv = () => {
        const sgl = (st.cmd >> 3) & 1, c = st.cmd & 7, ref = Math.max(1e-3, (V("VREF") || 0) - (V("AGND") || 0));
        const v = sgl ? vin("CH" + c) : vin("CH" + c, "CH" + (c ^ 1));
        st.code = Math.max(0, Math.min(1023, Math.floor(1024 * v / ref)));
        st.out = [0]; for (let i = 9; i >= 0; i--) st.out.push((st.code >> i) & 1); for (let i = 1; i <= 9; i++) st.out.push((st.code >> i) & 1);
        st.k = 0; st.reads++; st.last = [sgl ? "CH" + c : `CH${c}−CH${c ^ 1}`, st.code];
      };
      const set = b => {
        const want = b === null ? "z" : b ? "d" : "p", now = d.drives.has("DOUT") ? "d" : d.pulls.has("DOUT") ? "p" : "z";
        if (want === now || !wiredK("DOUT")) return; d.drives.delete("DOUT"); d.pulls.delete("DOUT"); if (want === "d") d.drives.add("DOUT"); else if (want === "p") d.pulls.add("DOUT"); changed();
      };
      d.drives = new Set();
      let clk = 0, cs = 1;
      d.onSample = (t, now) => {
        const c = now.CLK ? 1 : 0, sel = now.CS ? 1 : 0;
        if (sel && !cs) { st.s = "idle"; set(null); }
        if (!sel && cs) { st.s = "wait"; st.n = 0; st.cmd = 0; set(null); }
        cs = sel;
        if (!sel && c && !clk) {   // a rising edge: DIN in
          if (st.s === "wait") { if (now.DIN) { st.s = "cmd"; st.n = 0; } }
          else if (st.s === "cmd") { st.cmd = (st.cmd << 1) | (now.DIN ? 1 : 0); if (++st.n === 4) conv(); else if (st.n === 5) st.s = "dc"; }
        } else if (!sel && !c && clk) {   // a falling edge: DOUT out
          if (st.s === "dc") st.s = "out";
          if (st.s === "out") set(st.k < st.out.length ? st.out[st.k++] : 0);
        }
        clk = c;
      };
      d.state = () => ({ reads: st.reads, last: st.last.length ? `${st.last[0]}: ${st.last[1]}` : "", code: st.code });
    }
    // ---- DS3231 (Maxim 19-5170) and DS1307 (Maxim 19-4497): the time runs from the part's start time with the run's
    // time; registers 0–6 are BCD seconds … year (hours in 12 or 24-hour form as last written), read as a snapshot taken
    // at the START, a write to any of them restarts the second. DS3231: two alarms (masks A1M1–4, A2M2–4, day or date),
    // INTCN picks the alarm interrupt or a square wave on SQW (1 Hz, 1.024/4.096/8.192 kHz), 32K at 32.768 kHz while
    // EN32kHz, OSF set if its battery was lost, the temperature in 0.25 °C. DS1307: CH (seconds bit 7) halts it, set at
    // first power without a battery; SQ is OUT or 1 Hz/4.096/8.192/32.768 kHz; 56 bytes of RAM at 0x08–0x3F
    function rtc() {
      const ds31 = m.title === "DS3231", n = ds31 ? 0x13 : 0x40, r = new Uint8Array(n);
      const bcd = v => ((v / 10) | 0) * 16 + (v % 10), unbcd = b => (b >> 4) * 10 + (b & 15);
      // the start time: seconds since 2000-01-01 00:00:00 (as a Date in UTC); a lost battery starts from 2000-01-01
      const parse = x => { const q = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(String(x || "").trim()); return q ? Date.UTC(+q[1], +q[2] - 1, +q[3], +q[4], +q[5], +(q[6] || 0)) / 1000 : Date.UTC(2026, 0, 1, 12, 0, 0) / 1000; };
      const lost = opt.battery === "lost", E0 = Date.UTC(2000, 0, 1) / 1000;
      st = { base: lost ? E0 : parse(opt.time), tb: d.onAt || 0, run: !(lost && !ds31), h12: false, dowOff: 0, ptr: 0, snap: null, tNow: d.onAt || 0, sec: -1, alarms: [0, 0], sqw: null, k32: null };
      if (ds31) { r[0x0e] = 0x1c; r[0x0f] = lost ? 0x88 : 0x08; } else r[7] = 0x03;
      const secs = t => st.run ? st.base + Math.floor(t - st.tb + 1e-9) : st.base;
      const fields = t => {
        const S = secs(t), D = new Date(S * 1000), days = Math.floor((S - E0) / 86400);
        return { s: D.getUTCSeconds(), mi: D.getUTCMinutes(), h: D.getUTCHours(), dow: ((days + 5 + st.dowOff) % 7 + 7) % 7 + 1, dd: D.getUTCDate(), mo: D.getUTCMonth() + 1, y: D.getUTCFullYear() };
      };
      const hourByte = h => st.h12 ? 0x40 | (h >= 12 ? 0x20 : 0) | bcd(h % 12 === 0 ? 12 : h % 12) : bcd(h);
      const timeRegs = t => { const f = fields(t); return [bcd(f.s) | (!ds31 && !st.run ? 0x80 : 0), bcd(f.mi), hourByte(f.h), f.dow, bcd(f.dd), bcd(f.mo) | (ds31 && f.y >= 2100 ? 0x80 : 0), bcd(f.y % 100)]; };
      // a write to a time register: the time is set again from all seven, the second starts over
      const setTime = (a, b, t) => {
        const R = timeRegs(t); R[a] = b;
        if (a === 2) st.h12 = !!(b & 0x40);
        let h = R[2] & 0x40 ? unbcd(R[2] & 0x1f) % 12 + (R[2] & 0x20 ? 12 : 0) : unbcd(R[2] & 0x3f);
        const y = 2000 + unbcd(R[6]), mo = Math.max(1, Math.min(12, unbcd(R[5] & 0x1f))), dd = Math.max(1, unbcd(R[4] & 0x3f));
        st.base = Date.UTC(y, mo - 1, dd, Math.min(23, h), Math.min(59, unbcd(R[1] & 0x7f)), Math.min(59, unbcd(R[0] & 0x7f))) / 1000; st.tb = t;
        if (!ds31) st.run = !(R[0] & 0x80);
        const days = Math.floor((st.base - E0) / 86400); st.dowOff = ((R[3] & 7) - 1) - ((days + 5) % 7);
        st.sec = -1; sched(t);
      };
      // the square waves: SQW (DS3231 INTCN = 0) or SQ (DS1307 SQWE), and 32K
      const sqHz = () => ds31 ? (r[0x0e] & 4 ? 0 : [1, 1024, 4096, 8192][(r[0x0e] >> 3) & 3]) : (r[7] & 0x10 ? [1, 4096, 8192, 32768][r[7] & 3] : 0);
      const sqPin = ds31 ? "SQW" : "SQ";
      const k32 = () => ds31 && (r[0x0f] & 8) && wiredK("32K");
      const sched = t => { st.sqw = sqHz() && wiredK(sqPin) ? { hz: sqHz(), t0: st.run ? st.tb : t } : null; outs(t); };
      const level = (w, t) => { const ph = ((t - w.t0) * w.hz) % 1; return ph < 0.5 - 1e-9; };
      const pin = (k, low) => { if (!wiredK(k) || low === d.pulls.has(k)) return false; if (low) d.pulls.add(k); else d.pulls.delete(k); return true; };
      const outs = t => {
        let ch = false;
        if (ds31) {
          const intLow = (r[0x0e] & 4) && (((r[0x0f] & 1) && (r[0x0e] & 1)) || ((r[0x0f] & 2) && (r[0x0e] & 2)));
          ch = pin("SQW", st.sqw ? !level(st.sqw, t) : !!intLow) || ch;
          ch = pin("32K", k32() ? !level({ hz: 32768, t0: d.onAt || 0 }, t) : false) || ch;
        } else ch = pin("SQ", st.sqw && st.run ? !level(st.sqw, t) : !(r[7] & 0x80)) || ch;
        if (ch) changed();
      };
      // the alarms, looked at as each second starts (alarm 2 has no seconds: it matches at second 0)
      const alarmsAt = t => {
        const f = fields(t), A = [r[7], r[8], r[9], r[10]], B = [0, r[11], r[12], r[13]];
        const hr = b => b & 0x40 ? unbcd(b & 0x1f) % 12 + (b & 0x20 ? 12 : 0) : unbcd(b & 0x3f);
        const dayOk = b => (b & 0x40 ? (b & 15) === f.dow : unbcd(b & 0x3f) === f.dd);
        const m1 = (A[0] >> 7) | ((A[1] >> 7) << 1) | ((A[2] >> 7) << 2) | ((A[3] >> 7) << 3);
        const s = unbcd(A[0] & 0x7f) === f.s, mi = unbcd(A[1] & 0x7f) === f.mi, h = hr(A[2]) === f.h;
        const a1 = m1 === 15 || (m1 === 14 && s) || (m1 === 12 && s && mi) || (m1 === 8 && s && mi && h) || (m1 === 0 && s && mi && h && dayOk(A[3]));
        const m2 = (B[1] >> 7) | ((B[2] >> 7) << 1) | ((B[3] >> 7) << 2);
        const mi2 = unbcd(B[1] & 0x7f) === f.mi, h2 = hr(B[2]) === f.h;
        const a2 = f.s === 0 && (m2 === 7 || (m2 === 6 && mi2) || (m2 === 4 && mi2 && h2) || (m2 === 0 && mi2 && h2 && dayOk(B[3])));
        if (a1) { r[0x0f] |= 1; st.alarms[0]++; } if (a2) { r[0x0f] |= 2; st.alarms[1]++; }
      };
      let first = true;
      bus = i2c({
        addr: () => 0x68,
        start(rd, t) { first = !rd; if (rd) st.snap = timeRegs(t === undefined ? st.tNow : t); },
        write(b, i, t) {
          if (first) { st.ptr = b % n; first = false; st.snap = timeRegs(t); return; }
          const a = st.ptr; d.writes++;
          if (a < 7) setTime(a, b, t);
          else if (ds31 && a === 0x0f) r[a] = (r[a] & ~0x8b) | (r[a] & b & 0x83) | (b & 0x08);   // (OSF, A2F, A1F: only cleared)
          else if (ds31 && (a === 0x11 || a === 0x12)) { /* read-only */ }
          else r[a] = b;
          if (ds31 && a === 0x0e) r[a] &= ~0x20;   // (CONV: the conversion is done at once)
          st.ptr = (a + 1) % n; sched(t);
        },
        read(i, t) {
          const a = st.ptr; let v;
          if (a < 7) v = (st.snap || timeRegs(t))[a];
          else if (ds31 && a === 0x11) v = Math.round((isFinite(+opt.temp) ? +opt.temp : 25) * 4) >> 2 & 255;
          else if (ds31 && a === 0x12) v = (Math.round((isFinite(+opt.temp) ? +opt.temp : 25) * 4) & 3) << 6;
          else v = r[a];
          st.ptr = (a + 1) % n;
          return v;
        }
      }, pullOf("SDA"));
      d.onSample = t => {
        st.tNow = t;
        const S = secs(t);
        if (ds31 && S !== st.sec) { if (st.sec >= 0) alarmsAt(t); st.sec = S; }
        outs(t);
      };
      d.wake = () => {
        const t = st.tNow; let w = Infinity;
        if (ds31 && st.run) w = st.tb + Math.floor(t - st.tb + 1e-9) + 1;
        const ed = (hz, t0) => t0 + (Math.floor((t - t0) * 2 * hz + 1e-9) + 1) / (2 * hz);
        if (st.sqw && st.run) w = Math.min(w, ed(st.sqw.hz, st.sqw.t0));
        if (k32()) w = Math.min(w, ed(32768, d.onAt || 0));
        return w;
      };
      d.state = () => { const f = fields(st.tNow), p2 = x => String(x).padStart(2, "0"); return { time: `${f.y}-${p2(f.mo)}-${p2(f.dd)} ${p2(f.h)}:${p2(f.mi)}:${p2(f.s)}`, running: st.run, lost: ds31 ? !!(r[0x0f] & 0x80) : !st.run, sqw: st.sqw ? st.sqw.hz : 0, alarms: st.alarms.slice(), flags: ds31 ? r[0x0f] & 3 : 0, ram: ds31 ? undefined : Array.from(r.slice(8, 16)), writes: d.writes }; };
      sched(st.tNow);
    }
    // ---- PCF8574 / PCF8574A (TI SCPS068): quasi-bidirectional pins. A byte written sets each pin: 0 a strong low, 1 a weak
    // high (100 µA, about 30 kΩ here) that an outside switch can pull down; a read returns the pins as they are. INT (open drain)
    // goes low when an input changes from what was last read or written, and lets go at the next read or write
    function pcf8574() {
      const a8 = (opt.addr || "").toUpperCase() === "A";
      st = { out: 0xff, int: false, seen: 0xff, tNow: d.onAt || 0 };
      const pins = Array.from({ length: 8 }, (_, k) => "P" + k);
      const addr = () => (a8 ? 0x38 : 0x20) | (d.prev.A0 ? 1 : 0) | (d.prev.A1 ? 2 : 0) | (d.prev.A2 ? 4 : 0);
      const level = () => pins.reduce((v, k, i) => ((wiredK(k) ? d.prev[k] : (st.out >> i) & 1) ? v | (1 << i) : v), 0);   // (an open pin: its own weak high)
      const outs = () => {
        let ch = false;
        pins.forEach((k, i) => { if (!wiredK(k)) return; const low = !((st.out >> i) & 1); if (low !== d.pulls.has(k)) { if (low) d.pulls.add(k); else d.pulls.delete(k); ch = true; } });
        if (wiredK("INT") && st.int !== d.pulls.has("INT")) { if (st.int) d.pulls.add("INT"); else d.pulls.delete("INT"); ch = true; }
        if (ch) changed();
      };
      bus = i2c({
        addr, start() {},
        write(b) { d.writes++; st.out = b; st.int = false; st.seen = b; outs(); },
        read() { const v = level(); st.int = false; st.seen = v; outs(); return v; }
      }, pullOf("SDA"));
      d.stamps = () => (d.power ? pins.filter((k, i) => has(k) && (st.out >> i) & 1).map(k => ["g", k, "_vdd", 1 / 30e3]) : []);
      d.onSample = (t, now) => {
        st.tNow = t;
        const v = pins.reduce((x, k, i) => ((wiredK(k) ? now[k] : (st.out >> i) & 1) ? x | (1 << i) : x), 0);
        if (((v ^ st.seen) & st.out) && !st.int) { st.int = true; outs(); }
      };
      d.state = () => ({ addr: addr(), out: st.out, pins: level(), int: st.int });
      outs();
    }
    function pca9685() {
      const r = new Uint8Array(256); r[0] = 0x11; r[1] = 0x04; r[0xfe] = 0x1e; r[2] = 0xe2; r[3] = 0xe4; r[4] = 0xe8; r[5] = 0xe0;
      for (let k = 0; k < 16; k++) r[0x09 + 4 * k] = 0x10;
      st = { r, ptr: 0, t0: d.onAt || 0, writes: 0 };
      const base = 0x40 | ((parseInt(opt.addr || "40", 16) || 0x40) & 0x3f);
      const per = () => (r[0xfe] + 1) * 4096 / 25e6;
      const reg16 = a => r[a] | (r[a + 1] << 8);
      // a channel's level at time t (true: high before inversion)
      const chan = k => { const on = reg16(6 + 4 * k), off = reg16(8 + 4 * k); return { on: on & 4095, off: off & 4095, full: !!(on & 0x1000), none: !!(off & 0x1000) }; };
      const levelAt = (k, t) => {
        if (r[0] & 0x10) return false;
        const c = chan(k); if (c.none) return false; if (c.full) return true;
        const T = per(), n = ((t - st.t0) / T % 1 + 1) % 1 * 4096;
        return c.on <= c.off ? n >= c.on && n < c.off : n >= c.on || n < c.off;
      };
      let first = true;
      bus = i2c({
        addr: () => base,
        start(rd) { first = !rd; },
        write(b, i, t) {
          if (first) { st.ptr = b; first = false; return; }
          const a = st.ptr; d.writes++;
          if (a === 0xfe) { if (r[0] & 0x10) r[0xfe] = Math.max(3, b); else warn("PRE_SCALE was written while it was awake: the PCA9685 only takes it with SLEEP set (MODE1 bit 4)"); }
          else if (a === 0) { const was = r[0]; r[0] = b & 0x7f; if ((was & 0x10) && !(b & 0x10)) st.t0 = t + 500e-6; }
          else if (a >= 0xfa && a <= 0xfd) { for (let k = 0; k < 16; k++) r[6 + 4 * k + (a - 0xfa)] = b; }
          else if (a !== 0xff) r[a] = b;
          if (r[0] & 0x20) st.ptr = a === 0x45 ? 0 : (a + 1) & 255;
          changed();
        },
        read() { const v = r[st.ptr]; if (r[0] & 0x20) st.ptr = st.ptr === 0x45 ? 0 : (st.ptr + 1) & 255; return v; }
      }, pullOf("SDA"));
      const outs = Array.from({ length: 16 }, (_, k) => "PWM" + k).filter(k => wiredK(k));
      d.drives = new Set();
      const apply = t => {
        const oe = !!d.prev.OE, inv = !!(r[1] & 0x10), tp = !!(r[1] & 0x04);
        outs.forEach(k => {
          const n = +k.slice(3); let hi = !oe && levelAt(n, t); if (inv && !oe) hi = !hi;
          const want = hi ? (tp ? "d" : "z") : "p";
          const now = d.drives.has(k) ? "d" : d.pulls.has(k) ? "p" : "z";
          if (want !== now) { d.drives.delete(k); d.pulls.delete(k); if (want === "d") d.drives.add(k); else if (want === "p") d.pulls.add(k); changed(); }
        });
      };
      d.onSample = t => { st.tNow = t; apply(t); };
      // the next edge of any running output
      d.wake = () => {
        if (st.tNow === undefined || (r[0] & 0x10) || !outs.length) return Infinity;
        const T = per(), t = st.tNow, n = ((t - st.t0) / T % 1 + 1) % 1 * 4096, start = t - n / 4096 * T;
        let w = Infinity;
        outs.forEach(k => { const c = chan(+k.slice(3)); if (c.full || c.none) return; [c.on, c.off].forEach(e => { let tt = start + e / 4096 * T; if (tt <= t + 1e-12) tt += T; if (tt < w) w = tt; }); });
        return w === Infinity ? Infinity : w + 1e-9;
      };
      d.state = () => ({ hz: 25e6 / ((r[0xfe] + 1) * 4096), prescale: r[0xfe], sleep: !!(r[0] & 0x10), ai: !!(r[0] & 0x20), ch: Array.from({ length: 16 }, (_, k) => { const c = chan(k); return { on: c.on, off: c.off, full: c.full, none: c.none, us: c.none ? 0 : c.full ? per() * 1e6 : ((c.off - c.on + 4096) % 4096) * per() / 4096 * 1e6 }; }), writes: d.writes });
    }

    // ---- PT2258 ----
    function pt2258() {
      const fresh = () => ({ master: [0, 0], ch: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]], mute: false, cleared: false });
      st = fresh();
      // the command's top nibble: which register (channel index, tens or units)
      const MAP = { 0x8: [0, 0], 0x9: [0, 1], 0x4: [1, 0], 0x5: [1, 1], 0x0: [2, 0], 0x1: [2, 1], 0x2: [3, 0], 0x3: [3, 1], 0x6: [4, 0], 0x7: [4, 1], 0xa: [5, 0], 0xb: [5, 1] };
      let sent = null;
      bus = i2c({
        addr: () => 0x40 | (d.prev.CODE2 ? 2 : 0) | (d.prev.CODE1 ? 4 : 0),
        start() { sent = {}; },
        // a volume wants its tens and its units in the same transmission
        stop() { if (sent && Object.values(sent).some(v => v !== 3)) warn("a volume was sent as its 10 dB code or its 1 dB code alone: the PT2258 wants both in one transmission (tens and units, in either order)"); sent = null; },
        write(b, i, t) {
          d.writes++;
          if (st.bootAt !== undefined && t - st.bootAt < 0.2) warn("it was written to less than 200 ms after its supply came up: the PT2258 is not ready before that (delay(200) before the first Wire call)");
          const hi = b >> 4, lo = b & 15;
          if (b === 0xc0) { st.cleared = true; }
          else if (hi === 0xf) { if ((b & 0xfe) === 0xf8) st.mute = !!(b & 1); }
          else if (hi === 0xd) { st.master[0] = lo & 7; if (sent) sent.m = (sent.m || 0) | 1; } else if (hi === 0xe) { st.master[1] = Math.min(9, lo); if (sent) sent.m = (sent.m || 0) | 2; }
          else if (MAP[hi]) { const [c, u] = MAP[hi]; st.ch[c][u] = u ? Math.min(9, lo) : lo & 7; if (sent) sent[c] = (sent[c] || 0) | (u ? 2 : 1); }
          else return;
          if (b !== 0xc0 && !st.cleared) warn("the sketch sets a volume before it has sent the clear command 0xC0: the PT2258 asks for it first after power-up");
          changed();
        }
      }, pullOf("SDA"));
      const att = c => Math.min(79, st.master[0] * 10 + st.master[1] + st.ch[c][0] * 10 + st.ch[c][1]);
      const gain = c => (st.mute ? dB(-95) : dB(-att(c)));
      // each input 33 kΩ to the reference (half the supply behind 25 kΩ, on REF and its capacitor), each output
      // (600 Ω) that reference plus the gain times the input's swing about it
      d.stamps = () => {
        if (!d.power) return [];
        const o = [], GO = 1 / 600, ref = has("REF") ? "REF" : "_vdd", rk = has("REF") ? 1 : 0.5;
        if (has("DGND")) o.push(["g", "DGND", "_gnd", 100]);
        if (has("REF")) o.push(["g", "REF", "_gnd", 1 / 25e3], ["gm", "REF", "_gnd", "_vdd", "_gnd", 0.5 / 25e3]);
        for (let c = 0; c < 6; c++) {
          const i = "IN" + (c + 1), u = "OUT" + (c + 1), g = gain(c);
          if (has(i)) o.push(["g", i, "_gnd", 1 / 33e3], ["gm", i, "_gnd", ref, "_gnd", rk / 33e3]);
          if (has(u)) { o.push(["g", u, "_gnd", GO], ["gm", u, "_gnd", ref, "_gnd", GO * rk * (has(i) ? 1 - g : 1)]); if (has(i)) o.push(["gm", u, "_gnd", i, "_gnd", GO * g]); }
        }
        return o;
      };
      d.onPower = t => { st.bootAt = t; };
      d.state = () => ({ master: st.master[0] * 10 + st.master[1], att: [0, 1, 2, 3, 4, 5].map(att), mute: st.mute, cleared: st.cleared });
      d.check = () => {
        const vdd = d.vddNow || 0;
        if (d.tNow === undefined || d.tNow < d.onAt + 0.5) return;   // the reference is still coming up
        for (let c = 0; c < 6; c++) { const v = V("OUT" + (c + 1)); if (v !== undefined && has("OUT" + (c + 1)) && has("IN" + (c + 1)) && (v > vdd - 0.4 || v < 0.4)) warn(`OUT${c + 1} reaches ${v.toFixed(1)} V: the real chip clips near its supply and ground (2.5 V rms at most on 9 V)`); }
      };
    }

    // ---- PGA2311 ----
    // PGA2320 (TI SBOS312B): the same chip for ±15 V: inputs 12 kΩ, swing to within 0.86 V of VA±, IA 11 mA
    function pga2311() {
      const big = m.title === "PGA2320", PG = big ? { rin: 12e3, head: 0.86, vlo: 4.5, ia: 11e-3, sup: "±15 V" } : { rin: 10e3, head: 1.25, vlo: 3.2, ia: 8e-3, sup: "±5 V" };
      st = { n: [0, 0], frames: 0 };   // right, left
      sp = spi((n, v, t) => {
        void t;
        if (n !== 16) { warn(`CS rose after ${n} bits: the ${m.title} takes 16 (the right channel's byte, then the left's) and ignores a frame of another length`); return; }
        st.n = [(v >> 8) & 255, v & 255]; st.frames++; d.writes++; changed();
      });
      const gain = k => (st.n[k] === 0 || d.prev.MUTE === 0 ? 0 : dB(31.5 - 0.5 * (255 - st.n[k])));
      d.stamps = () => {
        const o = [];
        [["VINR", "VOUTR", "AGNDR", 0], ["VINL", "VOUTL", "AGNDL", 1]].forEach(([i, u, a, k]) => {
          const ag = has(a) ? a : "_gnd";
          if (has(i)) o.push(["g", i, ag, 1 / PG.rin]);
          if (!has(u)) return;
          const on = d.power && d.analogOk !== false, g = on ? gain(k) : 0;
          // muted by the pin or unpowered: the output is 10 kΩ to ground; else a buffer of about 1 Ω
          if (!on || d.prev.MUTE === 0) { o.push(["g", u, ag, 1 / 10e3]); return; }
          o.push(["g", u, ag, 1]); if (has(i) && g) o.push(["gm", u, ag, i, ag, g]);
        });
        if (d.power && has("VA+") && has("VA-")) o.push(["g", "VA+", "VA-", PG.ia / (big ? 30 : 10)]);
        return o;
      };
      d.state = () => ({ n: st.n.slice(), dB: st.n.map(n => (n ? 31.5 - 0.5 * (255 - n) : null)), mute: d.prev.MUTE === 0, frames: st.frames });
      d.check = () => {
        const vp = V("VA+"), vn = V("VA-");
        const ok = vp !== undefined && vn !== undefined && vp >= PG.vlo && vn <= -PG.vlo;
        if (d.power && (vp === undefined || vn === undefined)) warn(`VA+ and VA− are not both wired: the analogue side needs ${PG.sup}`);
        else if (d.power && !ok) warn(`its analogue supplies are ${vp.toFixed(1)} V and ${vn.toFixed(1)} V: below ±${PG.vlo} V the ${m.title} mutes itself (it wants ${PG.sup})`);
        if (ok !== d.analogOk) { d.analogOk = ok; changed(); }
        if (!ok) return;
        ["VOUTL", "VOUTR", "VINL", "VINR"].forEach(k => { const v = V(k); if (v !== undefined && has(k) && (v > vp - PG.head + 0.05 || v < vn + PG.head - 0.05)) warn(`${k} reaches ${v.toFixed(2)} V: the ${m.title} swings to within ${PG.head} V of its analogue supplies (±${(Math.min(vp, -vn) - PG.head).toFixed(2)} V here) and clips beyond`); });
      };
    }

    // ---- MUSES72320 (Nisshinbo, Ver.2.0) ----
    // Two resistor ladders a channel: the input's 20 kΩ to REF tapped for the attenuation (0 … −111.5 dB in 0.5 dB
    // steps, data 0x10 … 0xEF; other values mute), the tap to the external op-amp's + input (L+), and a 10 kΩ ladder from
    // the op-amp's output (OUT) to REF tapped back to its − input (L−) for the gain (0 … +31.5 dB in 0.5 dB, D14 adds
    // 0.25 dB). 16-bit frames, MSB first, latched at LATCH's rise: D15–D8 data, D7–D4 the register (0 L att, 1 L gain,
    // 2 R att, 3 R gain, 4 link and zero-cross), D3 0, D2–D0 the chip address (ADR2–ADR0). It starts muted.
    function muses72320() {
      st = { att: [0, 0], gain: [0, 0], link: [0, 0], zc: 0, frames: 0, other: 0, adr: 0 };
      const attDb = n => (n >= 0x10 && n <= 0xef ? (0x10 - n) * 0.5 : null);
      const gainDb = v => ((v >> 8) & 63) * 0.5 + ((v >> 14) & 1) * 0.25;
      sp = spi((n, v) => {
        if (n !== 16) { warn(`LATCH rose after ${n} bits: the MUSES72320 takes 16 (data, then the register and the chip address) and ignores a frame of another length`); return; }
        const reg = (v >> 4) & 15, adr = v & 15;
        if (adr !== st.adr) { st.other++; return; }
        st.frames++; d.writes++;
        if (reg === 0) { st.att[0] = (v >> 8) & 255; if (st.link[0]) st.att[1] = st.att[0]; }
        else if (reg === 1) { st.gain[0] = gainDb(v); if (st.link[1]) st.gain[1] = st.gain[0]; }
        else if (reg === 2) { if (!st.link[0]) st.att[1] = (v >> 8) & 255; }
        else if (reg === 3) { if (!st.link[1]) st.gain[1] = gainDb(v); }
        else if (reg === 4) { st.link = [(v >> 15) & 1, (v >> 14) & 1]; st.zc = (v >> 13) & 1; }
        else warn(`a write to register ${reg}: the MUSES72320 has 0–4 (left/right attenuation and gain, then the link and zero-cross bits)`);
        changed();
      });
      d.onSample = (t, now) => { st.adr = (now.ADR2 ? 4 : 0) | (now.ADR1 ? 2 : 0) | (now.ADR0 ? 1 : 0); };
      d.stamps = () => {
        const o = [], on = d.power && d.analogOk !== false;
        [["INL", "LP", "LM", "OUTL", "LREF", 0], ["INR", "RP", "RM", "OUTR", "RREF", 1]].forEach(([i, tp, fb, u, rf, k]) => {
          const ref = has(rf) ? rf : "_gnd", a = attDb(st.att[k]), g = on && a !== null ? dB(a) : 0;
          if (has(i)) o.push(["g", i, ref, 1 / 20e3]);
          // the tap: the ladder's share of the input behind about 1 kΩ
          if (has(tp)) { o.push(["g", tp, ref, 1e-3]); if (has(i) && g) o.push(["gm", tp, ref, i, ref, 1e-3 * g]); }
          // the gain ladder: 10 kΩ on the output, its tap at OUT / gain to the − input
          if (has(u)) o.push(["g", u, ref, 1e-4]);
          if (has(fb)) { o.push(["g", fb, ref, 1e-3]); if (has(u)) o.push(["gm", fb, ref, u, ref, 1e-3 / dB(st.gain[k])]); }
        });
        if (d.power && has("V+") && has("V-")) o.push(["g", "V+", "V-", 2e-3 / 30]);
        return o;
      };
      d.state = () => ({ att: st.att.map(attDb), gain: st.gain.slice(), link: st.link.slice(), zc: st.zc, frames: st.frames, other: st.other, adr: st.adr });
      d.check = () => {
        const vp = V("V+"), vn = V("V-"), ok = vp !== undefined && vn !== undefined && vp >= 8.5 && vn <= -8.5;
        if (d.power && (vp === undefined || vn === undefined)) warn("V+ and V− are not both wired: its ladders' switches need ±8.5 to ±18 V");
        else if (d.power && !ok) warn(`its supplies are ${vp.toFixed(1)} V and ${vn.toFixed(1)} V: the MUSES72320 needs ±8.5 V at least (±15 V typical)`);
        else if (d.power && (vp > 18.5 || vn < -18.5)) warn(`its supplies are ${vp.toFixed(1)} V and ${vn.toFixed(1)} V, over ±18 V (±20 V absolute)`);
        if (ok !== d.analogOk) { d.analogOk = ok; changed(); }
        const dv = V("DVDD"); if (ok && dv !== undefined && dv > 0.8 * vp) warn(`D_VDD is ${dv.toFixed(1)} V, over 0.8 × V+: keep the digital supply below it (10 kΩ in series, as the sheet asks)`);
      };
    }

    // ---- outputs that run by time alone (the RF synthesisers below): each { k: pin, f: Hz, t0: start, kind: "sq" | "sin",
    // v: [low, high] or [middle, peak], r: ohms, n: samples a period for a sine, ph: delay in s, inv }, the pin a voltage behind r
    // that changes only at an edge (a square's) or at a sample (a sine's: the steps a DDS's DAC takes, n a period), so the
    // circuit is solved at each of them; a run with a fast clock is a long one
    function runOuts(list) {
      st.lv = st.lv || {};
      const idx = (o, t) => { const step = o.kind === "sq" ? 0.5 / o.f : 1 / (o.n * o.f), x = (t - o.t0 - (o.ph || 0)) / step; return x < 0 ? -1 : Math.floor(x + 1e-6); };
      const valOf = (o, k) => {
        if (k < 0) return o.kind === "sq" ? o.v[o.inv ? 1 : 0] : o.v[0];
        if (o.kind === "sq") return o.v[(k % 2 === 0) !== !!o.inv ? 1 : 0];
        return o.v[0] + o.v[1] * Math.sin(2 * Math.PI * (k + 0.5) / o.n + (o.phase || 0));
      };
      const apply = t => { list().forEach(o => { const v = o.f > 0 ? valOf(o, idx(o, t)) : o.v[0]; if (st.lv[o.k] !== v) { st.lv[o.k] = v; changed(); } }); };
      d.tick = t => { st.tNow = t; apply(t); };
      d.wake = () => {
        if (st.tNow === undefined) return Infinity;
        let w = Infinity;
        list().forEach(o => { if (!(o.f > 0)) return; const step = o.kind === "sq" ? 0.5 / o.f : 1 / (o.n * o.f), k = idx(o, st.tNow), next = o.t0 + (o.ph || 0) + (k + 1) * step; if (next < w) w = next; });
        return w === Infinity ? Infinity : w * (1 + 1e-12) + 1e-15;
      };
      // each output a Thevenin source: r to ground and a current of v/r from the supply's share
      return () => {
        const o = [], vdd = d.vddNow || 0;
        list().forEach(q => {
          if (!has(q.k)) return;
          o.push(["g", q.k, "_gnd", 1 / q.r]);
          const v = st.lv[q.k] || 0;
          if (d.power && v && vdd > 0.5) o.push(["gm", q.k, "_gnd", "_vdd", "_gnd", Math.round(v / vdd * 1e6) / 1e6 / q.r]);
        });
        return o;
      };
    }

    // ---- Si5351A (Skyworks AN619): registers 0 (status), 3 (output enable, 1 = off), 16–18 CLKx control (bit 7 power down, 5 PLL B,
    // 4 invert, 3–2 source: 3 its multisynth, 0 the crystal; 1–0 drive 2/4/6/8 mA), 26–33 PLL A and 34–41 PLL B (P1, P2, P3),
    // 42–65 multisynth 0–2 (P1–P3, R divider and divide-by-4 in the third byte), 165–167 phase offsets, 177 PLL reset, 183 crystal load ----
    function si5351() {
      const r = new Uint8Array(256);
      for (let k = 16; k < 24; k++) r[k] = 0x80;
      r[183] = 0xd2;
      st = { ptr: 0, t0: [0, 0, 0], key: ["", "", ""], reads: 0 };
      const xtal = (+opt.xtal || 25) * 1e6;
      const params = b => { const p3 = ((r[b + 5] >> 4) << 16) | (r[b] << 8) | r[b + 1], p1 = ((r[b + 2] & 3) << 16) | (r[b + 3] << 8) | r[b + 4], p2 = ((r[b + 5] & 15) << 16) | (r[b + 6] << 8) | r[b + 7]; return { p1, p2, p3 }; };
      const ratio = b => { const { p1, p2, p3 } = params(b); return (p1 + 512 + (p3 ? p2 / p3 : 0)) / 128; };
      const vco = k => xtal * ratio(26 + 8 * k);
      const out = n => {
        const c = r[16 + n], src = (c >> 2) & 3;
        if (c & 0x80 || (r[3] >> n) & 1 || (src !== 3 && src !== 0)) return { f: 0 };
        if (src === 0) return { f: xtal, inv: (c >> 4) & 1, drive: c & 3 };
        const b = 42 + 8 * n, by4 = ((r[b + 2] >> 2) & 3) === 3, rdiv = 1 << ((r[b + 2] >> 4) & 7), pll = (c >> 5) & 1, fv = vco(pll), div = by4 ? 4 : ratio(b);
        return { f: div > 0 ? fv / div / rdiv : 0, inv: (c >> 4) & 1, drive: c & 3, vco: fv, div, pll, ph: r[165 + n] & 0x7f };
      };
      const outs = () => [0, 1, 2].map(n => {
        const o = out(n), vo = Math.max(0, Math.min(3.3, (d.vddNow || 0) - 0.15)), R = 50 * 4 / ((o.drive || 3) + 1);
        // a new frequency or turned on: the output starts again from its rising edge
        const key = `${o.f}|${o.inv}|${o.ph}`;
        if (key !== st.key[n]) { st.key[n] = key; st.t0[n] = st.tNow || 0; }
        return { k: "CLK" + n, f: d.power ? o.f : 0, t0: st.t0[n], kind: "sq", v: [0, vo], r: R, inv: o.inv, ph: o.vco ? (o.ph || 0) / (4 * o.vco) : 0 };
      });
      d.stamps = runOuts(outs);
      bus = i2c({
        addr: () => 0x60,
        start() { st.first = true; },
        write(b) {
          if (st.first) { st.ptr = b; st.first = false; return; }
          const a = st.ptr; st.ptr = (st.ptr + 1) & 255;
          if (a === 0 || a === 1) return;
          if (a === 177) { d.writes++; return; }
          r[a] = b; d.writes++; changed();
        },
        read() { st.reads++; const a = st.ptr; st.ptr = (st.ptr + 1) & 255; if (a !== 0) return r[a]; const va = vco(0), vb = vco(1), lol = v => v < 600e6 || v > 900e6; return (lol(va) ? 0x20 : 0) | (lol(vb) ? 0x40 : 0); }
      }, pullOf("SDA"));
      // (a state the library passes through while it sets the chip up is no fault: only one that lasts 1 ms)
      st.bad = [null, null, null];
      d.check = () => {
        [0, 1, 2].forEach(n => {
          const o = out(n), t = st.tNow || 0, bad = !!o.f && !!o.vco && (o.vco < 600e6 || o.vco > 900e6 || (o.div !== 4 && (o.div < 8 || o.div > 2048)));
          if (!bad) { st.bad[n] = null; return; }
          if (st.bad[n] === null) st.bad[n] = t;
          if (t - st.bad[n] < 1e-3) return;
          if (o.vco < 600e6 || o.vco > 900e6) warn(`CLK${n}: PLL ${"AB"[o.pll]} runs at ${(o.vco / 1e6).toFixed(1)} MHz, outside the VCO's 600–900 MHz: the chip does not lock there`);
          if (o.div !== 4 && (o.div < 8 || o.div > 2048)) warn(`CLK${n}: its multisynth divides by ${o.div.toFixed(3)}; the Si5351 takes 8 to 2048 (or 4 with MSx_DIVBY4)`);
        });
      };
      d.state = () => ({ out: [0, 1, 2].map(n => { const o = out(n); return { f: d.power ? o.f : 0, vco: o.vco || 0, div: o.div || 0, drive: [2, 4, 6, 8][o.drive || 0], on: !!o.f && d.power }; }), xtal, writes: d.writes, reads: st.reads });
    }

    // ---- AD9850 (Analog Devices, rev. H) on its module: RESET, then a word loaded in parallel with D0 D1 D2 = 1 1 0 (the module's straps)
    // puts it into serial mode; then 40 bits on DATA (D7), LSB first, each on a W_CLK rise: the 32-bit tuning word, two control bits
    // (0), power-down, and the 5-bit phase (11.25° steps); FQ_UD's rise loads them. f = word × 125 MHz / 2³². The module's outputs:
    // ZOUT1 and ZOUT2 the sine and its complement after its 70 MHz low-pass (about 1 V peak to peak), QOUT1 and QOUT2 its comparator's
    // square and its complement ----
    function ad9850() {
      st = { serial: false, word: 0, phase: 0, pd: false, t0: 0, key: "", resets: 0, frames: 0 };
      const clk = (+opt.ref || 125) * 1e6;
      const q = spi((n, v) => {
        if (!st.serial) { if (n >= 1) { st.serial = true; d.writes++; } return; }
        // 8 bits alone: the control byte W32–W39 (the sheet's serial power-down sequence)
        if (n === 8) { const w = k => Math.floor(v / Math.pow(2, 7 - k)) % 2; st.pd = !!w(2); st.frames++; d.writes++; changed(); return; }
        if (n !== 40) { if (n) warn(`FQ_UD rose after ${n} bits: the AD9850 takes 40 in serial mode (32 of frequency, 8 of control and phase), or 8 (the control byte alone)`); return; }
        let b = []; for (let i = 0; i < 40; i++) b.push(Math.floor(v / Math.pow(2, 39 - i)) % 2);
        // bit i of the frame is W(i): the LSB came first
        let w = 0; for (let i = 0; i < 32; i++) w += b[i] * Math.pow(2, i);
        if (b[32] || b[33]) warn("control bits W32/W33 set: they are the factory's test modes; keep them 0");
        st.word = w; st.pd = !!b[34]; st.phase = b[35] * 1 + b[36] * 2 + b[37] * 4 + b[38] * 8 + b[39] * 16;
        // (the library sends the phase byte LSB first too: its bits 3–7 carry the phase, as W35–W39)
        st.frames++; d.writes++; changed();
      });
      const f = () => (st.pd || !d.power ? 0 : st.word * clk / 4294967296);
      const outs = () => {
        const fo = f(), key = `${fo}|${st.phase}`;
        if (key !== st.key) { st.key = key; st.t0 = st.tNow || 0; }
        // the module's 70 MHz elliptic low-pass and the DAC's sinc roll-off
        const sinc = fo > 0 ? Math.abs(Math.sin(Math.PI * fo / clk) / (Math.PI * fo / clk)) : 1, lpf = fo > 70e6 ? 0.01 : 1, a = 0.5 * sinc * lpf, n = Math.max(4, Math.min(32, Math.floor(clk / Math.max(fo, 1)))), ph = st.phase * Math.PI / 16;
        const vq = Math.max(0, (d.vddNow || 0) - 0.2);
        return [{ k: "ZOUT1", f: fo, t0: st.t0, kind: "sin", v: [0.5, a], n, r: 50, phase: ph }, { k: "ZOUT2", f: fo, t0: st.t0, kind: "sin", v: [0.5, -a], n, r: 50, phase: ph },
          { k: "QOUT1", f: fo, t0: st.t0, kind: "sq", v: [0, vq], r: 50, ph: 0 }, { k: "QOUT2", f: fo, t0: st.t0, kind: "sq", v: [0, vq], r: 50, inv: 1 }];
      };
      d.stamps = runOuts(outs);
      d.onSample = (t, now) => {
        if (now.RESET && !d.prev.RESET) { st.serial = false; st.word = 0; st.phase = 0; st.pd = false; st.resets++; q.reset(); changed(); }
        if (!now.RESET) q.sample(now.FQ_UD, now.W_CLK, now.DATA, t);
      };
      d.state = () => ({ f: f(), word: st.word, phase: st.phase * 11.25, pd: st.pd, serial: st.serial, frames: st.frames, ref: clk });
    }

    // ---- ADF4351 (Analog Devices, rev. A) on its module: 32-bit words on DATA, MSB first, clocked on CLK's rise, loaded when LE rises; the
    // low 3 bits pick the register. R0 INT (bits 30–15) and FRAC (14–3); R1 prescaler (27) and MOD (14–3); R2 MUXOUT (28–26), doubler (25),
    // RDIV2 (24), R counter (23–14); R4 feedback (23), RF divider (22–20), RF output on (5), power (4–3: −4, −1, +2, +5 dBm); R5 LD pin
    // (23–22). fPFD = REFin × (1 + D) / (R × (1 + T)); the VCO runs at fPFD × (INT + FRAC/MOD) (× the divider with divided feedback),
    // 2.2–4.4 GHz; RF out = VCO / divider. The module's RFOUTA± come out through DC blocks: a sine of the set power into 50 Ω ----
    function adf4351() {
      const R = [0, 0x8008011, 0x4e42, 0x4b3, 0xbc803c, 0x580005];
      st = { t0: 0, key: "", frames: 0, lockAt: Infinity, wrote: new Set() };
      const ref = (+opt.ref || 25) * 1e6;
      const q = spi((n, v) => {
        if (n !== 32) { if (n) warn(`LE rose after ${n} bits: the ADF4351 takes 32-bit words`); return; }
        const reg = v % 8; R[reg] = v; st.frames++; d.writes++; st.wrote.add(reg);
        // R0 starts the VCO's band select: locked some 200 µs later
        if (reg === 0) st.lockAt = (st.tNow || 0) + 200e-6;
        changed();
      });
      const bits = (w, hi, lo) => Math.floor(w / Math.pow(2, lo)) % Math.pow(2, hi - lo + 1);
      const calc = () => {
        const INT = bits(R[0], 30, 15), FRAC = bits(R[0], 14, 3), MOD = bits(R[1], 14, 3) || 1, pre = bits(R[1], 27, 27);
        const D = bits(R[2], 25, 25), T = bits(R[2], 24, 24), Rc = bits(R[2], 23, 14) || 1, mux = bits(R[2], 28, 26), pdn = bits(R[2], 5, 5);
        const fb = bits(R[4], 23, 23), dv = 1 << bits(R[4], 22, 20), rfOn = bits(R[4], 5, 5), pwr = bits(R[4], 4, 3), vcoPd = bits(R[4], 11, 11), ld = bits(R[5], 23, 22);
        const pfd = ref * (1 + D) / (Rc * (1 + T)), n = INT + FRAC / MOD, vco = fb ? pfd * n : pfd * n * dv, rf = vco / dv;
        const ok = INT >= (pre ? 75 : 23) && vco >= 2.2e9 && vco <= 4.4e9 && pfd <= (FRAC ? 32e6 : 45e6);
        return { INT, FRAC, MOD, pfd, vco, rf, dv, rfOn, pwr, dbm: [-4, -1, 2, 5][pwr], mux, ld, ok, pdn, vcoPd };
      };
      const on = () => d.power && (!wiredK("CE") || d.prev.CE) && st.wrote.has(0);
      const locked = () => { const c = calc(); return on() && c.ok && !c.pdn && !c.vcoPd && (st.tNow || 0) >= st.lockAt; };
      const outs = () => {
        const c = calc(), live = locked() && c.rfOn && (!wiredK("PDRF") || d.prev.PDRF), fo = live ? c.rf : 0, key = `${fo}|${c.pwr}`;
        if (key !== st.key) { st.key = key; st.t0 = st.tNow || 0; }
        // the set power into 50 Ω: an open-circuit peak of twice the loaded one, behind 50 Ω
        // (the 16 steps a period take its fundamental 0.6 % below their peak: made up here, as no DAC makes this one)
        const a = 2 * Math.sqrt(2 * 50 * 1e-3 * Math.pow(10, c.dbm / 10)) * (Math.PI / 16) / Math.sin(Math.PI / 16);
        return [{ k: "RFOUTA+", f: fo, t0: st.t0, kind: "sin", v: [0, a], n: 16, r: 50 }, { k: "RFOUTA-", f: fo, t0: st.t0, kind: "sin", v: [0, -a], n: 16, r: 50 }];
      };
      const runs = runOuts(outs);
      d.stamps = () => {
        const o = runs(), c = calc(), lk = locked();
        // LD as R5 sets it (digital lock detect), MUXOUT as R2 does (DVDD, DGND, digital lock detect; others left open)
        const ldHi = c.ld === 3 || (c.ld === 1 && lk), mx = c.mux === 1 ? 1 : c.mux === 2 ? 0 : c.mux === 6 ? (lk ? 1 : 0) : null;
        if (has("LD")) { o.push(["g", "LD", "_gnd", 1 / 1e3]); if (ldHi && d.power) o.push(["gm", "LD", "_gnd", "_vdd", "_gnd", Math.min(1, 3.3 / Math.max(d.vddNow || 3.3, 0.5)) / 1e3]); }
        if (has("MUXOUT") && mx !== null) { o.push(["g", "MUXOUT", "_gnd", 1 / 1e3]); if (mx && d.power) o.push(["gm", "MUXOUT", "_gnd", "_vdd", "_gnd", Math.min(1, 3.3 / Math.max(d.vddNow || 3.3, 0.5)) / 1e3]); }
        return o;
      };
      const tick0 = d.tick;
      d.tick = t => { const was = locked(); tick0(t); if (locked() !== was) changed(); };
      const wake0 = d.wake;
      d.wake = () => Math.min(wake0(), st.lockAt > (st.tNow || 0) ? st.lockAt * (1 + 1e-12) + 1e-15 : Infinity);
      d.onSample = (t, now) => { q.sample(now.LE, now.CLK, now.DATA, t); if (now.CE !== d.prev.CE || now.PDRF !== d.prev.PDRF) changed(); };
      d.check = () => { const c = calc(); if (!st.wrote.has(0)) return; if (c.vco < 2.2e9 || c.vco > 4.4e9) warn(`its VCO would run at ${(c.vco / 1e6).toFixed(1)} MHz, outside 2200–4400 MHz: pick the RF divider so it falls inside`); if (c.pfd > (c.FRAC ? 32e6 : 45e6)) warn(`its phase detector runs at ${(c.pfd / 1e6).toFixed(2)} MHz, over the ${c.FRAC ? 32 : 45} MHz it takes ${c.FRAC ? "in fractional mode" : "in integer mode"}`); if (c.INT < (bits(R[1], 27, 27) ? 75 : 23)) warn(`INT is ${c.INT}, below the ${bits(R[1], 27, 27) ? 75 : 23} its prescaler allows`); };
      d.state = () => { const c = calc(); return { f: locked() && c.rfOn ? c.rf : 0, set: st.wrote.has(0) ? c.rf : 0, vco: c.vco, pfd: c.pfd, INT: c.INT, FRAC: c.FRAC, MOD: c.MOD, dv: c.dv, dbm: c.dbm, rfOn: !!c.rfOn, locked: locked(), frames: st.frames, ref }; };
    }

    // ---- FM receivers (R3c part 2b): the stations on the air are the part's own list (opt.stations: "MHz/tone Hz[/level 0–15]",
    // comma separated), each a tone; a station within ±50 kHz of the tuned frequency comes out as its tone on LOUT and ROUT
    // (the level the sheet gives at 22.5 kHz deviation), its strength falling to nothing 100 kHz off ----
    function stationsOf(s, def) {
      return String(s === undefined || s === "" ? def || "88.3/250, 100.0/1000, 104.5/440" : s).split(/[,;]+/).map(x => x.trim()).filter(Boolean)
        .map(x => { const [f, tone, lev] = x.split("/").map(Number); return { f: f * 1e6, tone: tone > 0 ? tone : 1000, lev: isFinite(lev) ? Math.max(0, Math.min(15, lev)) : 12 }; })
        .filter(s => s.f > 0);
    }
    let STATIONS = null, STA_DEF = "";
    // the strongest station heard at f: { s, lev (0–15), df }, its strength falling to nothing w off (100 kHz on FM, 10 kHz on AM)
    const heard = (f, w = 100e3) => { let best = null; (STATIONS = STATIONS || stationsOf(opt.stations, STA_DEF)).forEach(s => { const df = f - s.f, lev = s.lev * Math.max(0, 1 - Math.abs(df) / w); if (lev > 0 && (!best || lev > best.lev)) best = { s, lev, df }; }); return best || { s: null, lev: 0, df: 0 }; };
    // seek from f by step in dir (+1/−1) for a station of level ≥ th inside [lo, hi]; wrap or stop at the band's end
    const seekFrom = (f, step, dir, lo, hi, th, wrap, w) => {
      const n = Math.round((hi - lo) / step) + 1; let k = Math.round((f - lo) / step);
      for (let i = 1; i <= n; i++) {
        k += dir;
        if (k < 0 || k >= n) { if (!wrap) return { f: k < 0 ? lo : hi, found: false, steps: i }; k = k < 0 ? n - 1 : 0; }
        const fk = lo + k * step, h = heard(fk, w);
        if (h.s && h.lev >= th && Math.abs(h.df) < step / 2 + 1) return { f: fk, found: true, steps: i };
      }
      return { f, found: false, steps: n };
    };
    // the audio outputs: the tuned station's tone, a sine of rms volts a on the DC level mid, each side muted on its own
    const audioOuts = (fn, r) => {
      st.ak = st.ak || {};
      return () => ["LOUT", "ROUT"].map((k, i) => {
        const o = fn(i), key = `${o.f}|${o.a}`;
        if (key !== st.ak[k]) { st.ak[k] = key; st.at = st.at || {}; st.at[k] = o.t0 !== undefined ? o.t0 : st.tNow || 0; }
        return { k, f: o.a > 0 ? o.f : 0, t0: st.at[k], kind: "sin", v: [o.mid, o.a * Math.SQRT2], n: 24, r: o.r || r };
      });
    };

    // ---- TEA5767 (NXP, rev. 05) on its module: I²C at 0x60, five bytes written from the first each time (no register pointer):
    // 1 MUTE, SM (search), PLL13–8; 2 PLL7–0; 3 SUD (search up), SSL (search level 1–3: 5, 7, 10), HLSI, MS (mono), MR, ML (mute
    // right/left), SWP1; 4 SWP2, STBY, BL (Japan band), XTAL, SMUTE, HCC, SNC, SI; 5 PLLREF, DTC. The reference is 32.768 kHz
    // (XTAL 1), 13 MHz (XTAL 0) or 6.5 MHz (PLLREF 1); the tuned frequency PLL × fref / 4 ∓ 225 kHz (high or low side injection).
    // Five bytes read: RF (ready) BLF (band limit) PLL13–8; PLL7–0; STEREO IF counter; LEV (level, 0–15) CI; 0. Audio 75 mV rms
    // (60–90) on 0.85 V at 22.5 kHz deviation; ready 2 ms after a preset, a search 0.1 ms a 100 kHz step longer ----
    function tea5767() {
      const w = [0, 0, 0, 0, 0];
      st = { w, n: 0, readyAt: Infinity, blf: false, writes: 0, reads: 0, tunedAt: 0 };
      const fref = () => (w[4] & 0x80 ? 6.5e6 : w[3] & 0x10 ? 32768 : 13e6);
      const pll = () => ((w[0] & 0x3f) << 8) | w[1];
      const fOf = p => p * fref() / 4 + (w[2] & 0x10 ? -225e3 : 225e3);
      const pllOf = f => Math.round(4 * (f + (w[2] & 0x10 ? 225e3 : -225e3)) / fref());
      const band = () => (w[3] & 0x20 ? [76e6, 91e6] : [87.5e6, 108e6]);
      const on = () => d.power && !(w[3] & 0x40) && st.n > 0;
      const apply = t => {
        st.blf = false;
        if (w[0] & 0x40) {
          // search mode: from the PLL's frequency, 100 kHz steps up (SUD) or down, to a station at the SSL level or the band's end
          const th = [0, 5, 7, 10][(w[2] >> 5) & 3], [lo, hi] = band();
          if (!th) warn("search mode with SSL = 00: the sheet does not allow it (set the search stop level to 01, 10 or 11)");
          const r = seekFrom(fOf(pll()), 100e3, w[2] & 0x80 ? 1 : -1, lo, hi, th || 5, false);
          const p = pllOf(r.f); w[0] = (w[0] & 0xc0) | ((p >> 8) & 0x3f); w[1] = p & 255; st.blf = !r.found;
          st.readyAt = t + 2e-3 + r.steps * 1e-4;
        } else st.readyAt = t + 2e-3;
        st.tunedAt = st.readyAt; changed();
      };
      const now = () => st.tNow || 0;
      const rx = t => { const ok = on() && t >= st.readyAt, f = fOf(pll()), h = ok ? heard(f) : { s: null, lev: 0, df: 0 }; return { ok, f, h }; };
      d.stamps = runOuts(audioOuts(i => {
        const { h } = rx(now()), mute = (w[0] & 0x80) || (i ? w[2] & 4 : w[2] & 2);
        return { f: h.s ? h.s.tone : 0, a: on() && h.s && !mute && Math.abs(h.df) < 50e3 ? 0.075 : 0, mid: on() ? 0.85 : 0, t0: st.tunedAt, r: 1000 };
      }, 1000));
      const wake0 = d.wake;
      d.wake = () => Math.min(wake0(), st.readyAt > now() && st.readyAt < Infinity ? st.readyAt * (1 + 1e-12) + 1e-15 : Infinity);
      bus = i2c({
        addr: () => 0x60,
        start(rd) { if (!rd) st.got = 0; },
        write(b, i) { if (i < 5) { w[i] = b; st.got = i + 1; } },
        stop(t) { if (st.got) { st.n++; st.writes++; d.writes++; st.got = 0; apply(t); } },
        read(i, t) {
          st.reads++;
          const { ok, h } = rx(t), p = pll();
          if (i === 0) return (ok ? 0x80 : 0) | (ok && st.blf ? 0x40 : 0) | ((p >> 8) & 0x3f);
          if (i === 1) return p & 255;
          // the IF counter: 0x37 (55) on a station, 0x31–0x3E being the sheet's "tuned" window; nothing off one
          if (i === 2) return (ok && h.s && Math.abs(h.df) < 50e3 && !(w[2] & 8) ? 0x80 : 0) | (ok && h.s ? Math.max(0, Math.min(127, 0x37 + Math.round(h.df / 12.5e3))) : 0);
          if (i === 3) return (Math.round(ok ? h.lev : 0) & 15) << 4;
          return 0;
        }
      }, pullOf("SDA"));
      d.check = () => {
        if (!st.n) return;
        const [lo, hi] = band(), f = fOf(pll());
        if (f < lo - 50e3 || f > hi + 50e3) warn(`tuned to ${(f / 1e6).toFixed(2)} MHz, outside the ${w[3] & 0x20 ? "Japanese" : "US/European"} band (${lo / 1e6}–${hi / 1e6} MHz)`);
        if (!(w[3] & 0x10) && !(w[4] & 0x80)) warn("byte 4 has XTAL = 0 with PLLREF = 0: that is the 13 MHz reference, but the module has a 32.768 kHz crystal (set XTAL, 0x10 in byte 4)");
      };
      d.state = () => { const { ok, f, h } = rx(now()); return { f: st.n ? f : 0, ready: ok, station: ok && h.s ? h.s.f : 0, level: ok ? Math.round(h.lev) : 0, tone: ok && h.s ? h.s.tone : 0, mute: !!(w[0] & 0x80), standby: !!(w[3] & 0x40), writes: st.writes, reads: st.reads }; };
    }

    // ---- RDA5807M (RDA Microelectronics, rev. 1.0) on its module: I²C at 0x10 (sequential: writes from register 02h, reads from 0Ah,
    // two bytes a register, high first) and 0x11 (random access: a register number, then its words). 02h DHIZ 15, DMUTE 14, MONO 13,
    // BASS 12, SEEKUP 9, SEEK 8, SKMODE 7, SOFT_RESET 1, ENABLE 0; 03h CHAN 15–6, TUNE 4, BAND 3–2 (87–108, 76–91, 76–108, 65–76 MHz),
    // SPACE 1–0 (100, 200, 50, 25 kHz); 05h SEEKTH 11–8, VOLUME 3–0 (0 mutes); 0Ah STC 14, SF 13, ST 10, READCHAN 9–0; 0Bh RSSI 15–9,
    // FM_TRUE 8, FM_READY 7. Audio 360 mV rms at volume 15 on 1.05 V, 2 dB a step below; a tune done in 2 ms, a seek 0.1 ms a step longer ----
    function rda5807() {
      const R = new Uint16Array(64);
      const reset = () => { R.fill(0); R[0] = 0x5804; R[5] = 0x880f; R[0x0c] = R[0x0d] = R[0x0e] = R[0x0f] = 0x5804; };
      reset();
      st = { ptr: 0, seq: false, first: true, hi: -1, doneAt: Infinity, seeking: false, sf: false, chan: 0, writes: 0, reads: 0, tunedAt: 0, on: false };
      const BANDS = [[87e6, 108e6], [76e6, 91e6], [76e6, 108e6], [65e6, 76e6]], SPACES = [100e3, 200e3, 50e3, 25e3];
      const lo = () => BANDS[(R[3] >> 2) & 3][0], hi = () => BANDS[(R[3] >> 2) & 3][1], sp = () => SPACES[R[3] & 3];
      const now = () => st.tNow || 0;
      const settle = t => {
        if (t < st.doneAt) return;
        st.doneAt = Infinity;
        st.seeking = false; R[2] &= ~0x100; R[3] &= ~0x10;
        R[0x0a] |= 0x4000; changed();
      };
      const fNow = () => lo() + st.chan * sp();
      const enabled = () => d.power && (R[2] & 1);
      const reg = (a, v, t) => {
        if (a === 0 || a >= 0x0a) return;
        const was = R[a]; R[a] = v; st.writes++; d.writes++;
        if (a === 2) {
          if (v & 2) { reset(); st.doneAt = Infinity; st.seeking = false; st.chan = 0; changed(); return; }
          if ((v & 1) && !(was & 1)) st.on = true;
          if (!(v & 1)) { st.doneAt = Infinity; st.seeking = false; }
          // a seek starts as SEEK is written 1 while none is running
          if ((v & 0x100) && (v & 1) && !st.seeking) {
            const th = (R[5] >> 8) & 15, r = seekFrom(fNow(), sp(), v & 0x200 ? 1 : -1, lo(), hi(), th, !(v & 0x80));
            st.seeking = true; R[0x0a] &= ~0x6000; st.sf = !r.found; if (st.sf) R[0x0a] |= 0x2000;
            st.chan = Math.round((r.f - lo()) / sp()); st.doneAt = t + 2e-3 + r.steps * 1e-4; st.tunedAt = st.doneAt;
          } else if (!(v & 0x100) && st.seeking) { st.seeking = false; st.doneAt = Infinity; R[0x0a] |= 0x4000; }
          else if (st.seeking) R[2] |= 0x100;
        }
        if (a === 3 && (v & 0x10) && (R[2] & 1)) {
          st.chan = v >> 6; R[0x0a] &= ~0x6000; st.sf = false; st.doneAt = t + 2e-3; st.tunedAt = st.doneAt;
          const f = fNow(); if (f > hi() + 1) warn(`CHAN ${v >> 6} gives ${(f / 1e6).toFixed(2)} MHz, past the band's top (${hi() / 1e6} MHz)`);
        }
        changed();
      };
      const status = (a, t) => {
        settle(t);
        const ok = enabled() && !(R[2] & 0x100) && !(R[3] & 0x10) && t >= st.tunedAt, h = ok ? heard(fNow()) : { s: null, lev: 0, df: 0 };
        if (a === 0x0a) return (R[0x0a] & 0x6000) | (ok && h.s && h.lev >= 6 && !(R[2] & 0x2000) ? 0x400 : 0) | (st.chan & 0x3ff);
        // RSSI: 7 bits, log; a station at level 15 about 75
        if (a === 0x0b) { const rssi = ok ? Math.round(h.lev * 5) : 0; return (rssi << 9) | (ok && h.s && h.lev >= ((R[5] >> 8) & 15) ? 0x100 : 0) | (ok ? 0x80 : 0); }
        return R[a];
      };
      d.stamps = runOuts(audioOuts(() => {
        const t = now(); settle(t);
        const ok = enabled() && t >= st.tunedAt && !(R[2] & 0x100), h = ok ? heard(fNow()) : { s: null, lev: 0, df: 0 }, vol = R[5] & 15;
        const hiz = !(R[2] & 0x8000) || !enabled() || vol === 0;
        const a = ok && h.s && (R[2] & 0x4000) && Math.abs(h.df) < 50e3 ? 0.36 * Math.pow(10, -2 * (15 - vol) / 20) : 0;
        return { f: h.s ? h.s.tone : 0, a: hiz ? 0 : a, mid: hiz ? 0 : 1.05, t0: st.tunedAt, r: hiz ? 1e9 : 20 };
      }, 20));
      const wake0 = d.wake;
      d.wake = () => Math.min(wake0(), st.doneAt > now() && st.doneAt < Infinity ? st.doneAt * (1 + 1e-12) + 1e-15 : Infinity);
      const word = (a, i, t) => { const v = status(a, t); return i & 1 ? v & 255 : v >> 8; };
      // 0x10: sequential (writes from 02h, reads from 0Ah)
      const pp = pullPair();
      const seq = i2c({
        addr: () => 0x10,
        start(rd) { st.sq = { a: rd ? 0x0a : 2, hi: -1 }; },
        write(b, i, t) { const q = st.sq; if (q.hi < 0) { q.hi = b; return; } reg(q.a, (q.hi << 8) | b, t); q.a = (q.a + 1) & 63; q.hi = -1; },
        read(i, t) { st.reads++; const a = (0x0a + (i >> 1)) & 63; return word(a, i, t); }
      }, pp[0]);
      // 0x11: random access (a register number, then words; a read goes on from the last number written)
      const ra = i2c({
        addr: () => 0x11,
        start(rd) { st.rq = st.rq || { a: 0 }; st.rq.first = !rd; st.rq.hi = -1; st.rq.i0 = 0; },
        write(b, i, t) { const q = st.rq; if (q.first) { q.a = b & 63; q.first = false; return; } if (q.hi < 0) { q.hi = b; return; } reg(q.a, (q.hi << 8) | b, t); q.a = (q.a + 1) & 63; q.hi = -1; },
        read(i, t) { st.reads++; const q = st.rq, a = (q.a + (i >> 1)) & 63; return word(a, i, t); }
      }, pp[1]);
      bus = i2cPair(seq, ra);
      d.check = () => {
        const f = fNow();
        if (st.on && (R[2] & 1) && (f < lo() - 1 || f > hi() + 1)) warn(`tuned to ${(f / 1e6).toFixed(2)} MHz, outside band ${(R[3] >> 2) & 3} (${lo() / 1e6}–${hi() / 1e6} MHz)`);
      };
      d.state = () => { const t = now(); settle(t); const ok = enabled() && t >= st.tunedAt && !(R[2] & 0x100), h = ok ? heard(fNow()) : { s: null, lev: 0, df: 0 }; return { f: enabled() ? fNow() : 0, ready: ok, station: ok && h.s ? h.s.f : 0, rssi: ok ? Math.round(h.lev * 5) : 0, tone: ok && h.s ? h.s.tone : 0, volume: R[5] & 15, mute: !(R[2] & 0x4000), enabled: !!enabled(), writes: st.writes, reads: st.reads }; };
    }

    // ---- Si4735-D60 (Skyworks/Silicon Labs, rev. 1.2; commands and properties per AN332) in SSOP-24: I²C at 0x11 (SEN low) or 0x63,
    // held in reset while RST is low. Commands are a byte and its arguments; the reply is read back from the status byte on
    // (CTS 7, ERR 6, RSQINT 3, STCINT 0). POWER_UP (0x01: FUNC 0 FM, 1 AM/SW/LW), GET_REV, POWER_DOWN, SET_/GET_PROPERTY,
    // GET_INT_STATUS, FM_/AM_TUNE_FREQ (10 kHz / 1 kHz units), FM_/AM_SEEK_START (up, wrap), FM_/AM_TUNE_STATUS, FM_/AM_RSQ_STATUS.
    // Properties: RX_VOLUME (0x4000, 0–63, 1 dB a step, 0 mutes), RX_HARD_MUTE (0x4001), the seek band, spacing and RSSI/SNR thresholds
    // (0x1400–0x1404, 0x3400–0x3404). Audio at volume 63: 80 mV rms on FM (22.5 kHz deviation), 60 mV rms on AM (m = 0.3); the
    // sheet gives no DC level for LOUT/ROUT: taken as half the supply. Faster than the real chip so runs stay short: CTS 0.3 ms after
    // a command (2 ms after POWER_UP, 110 ms at most on the sheet), STC 10 ms after a tune, a seek 0.5 ms a channel longer (at most 90 ms; the sheet allows 60 ms a channel) ----
    function si4735() {
      STA_DEF = "88.3/250, 100.0/1000, 104.5/440, 0.999/400, 7.2/600";
      const PROPS0 = { 0x4000: 63, 0x4001: 0, 0x1100: 1, 0x1400: 8750, 0x1401: 10790, 0x1402: 10, 0x1403: 3, 0x1404: 20, 0x3400: 520, 0x3401: 1710, 0x3402: 10, 0x3403: 5, 0x3404: 25, 0x3102: 1 };
      st = { on: false, fm: true, f: 8750, props: Object.assign({}, PROPS0), ctsAt: 0, stcAt: Infinity, stc: false, err: false, bltf: false, resp: [0x80], cmd: [], tunedAt: Infinity, cmds: 0, reads: 0, rst: false, last: "" };
      const now = () => st.tNow || 0;
      const hz = () => (st.fm ? st.f * 10e3 : st.f * 1e3), wid = () => (st.fm ? 100e3 : 10e3);
      const status = t => (t >= st.ctsAt ? 0x80 : 0) | (st.err ? 0x40 : 0) | (st.stc || t >= st.stcAt ? 1 : 0);
      const settle = t => { if (t >= st.stcAt) { st.stc = true; st.stcAt = Infinity; } };
      const metrics = t => {
        settle(t);
        const ok = st.on && st.stc && t >= st.tunedAt, h = ok ? heard(hz(), wid()) : { s: null, lev: 0, df: 0 };
        // RSSI dBµV: level × 5 (a level-12 station 60); SNR: RSSI − 10
        const rssi = Math.round(h.lev * 5), snr = Math.max(0, rssi - 10), P = st.props, valid = !!h.s && rssi >= P[st.fm ? 0x1404 : 0x3404] && snr >= P[st.fm ? 0x1403 : 0x3403];
        return { ok, h, rssi, snr, valid };
      };
      const word = v => [(v >> 8) & 255, v & 255];
      const run = (c, t) => {
        const op = c[0], a = c.slice(1), P = st.props; st.cmds++; d.writes++; st.err = false; st.resp = null;
        const busy = dt => { st.ctsAt = t + dt; };
        if (op !== 0x01 && !st.on) { st.err = true; busy(3e-4); st.last = `0x${op.toString(16)} before POWER_UP`; return; }
        switch (op) {
          case 0x01: {
            if (st.on) { st.err = true; break; }
            const func = (a[0] || 0) & 15;
            if (func !== 0 && func !== 1) { st.err = true; warn(`POWER_UP with FUNC ${func}: this model receives FM (0) and AM/SW/LW (1)`); break; }
            if ((a[1] & 15) !== 5) warn(`POWER_UP with OPMODE 0x${(a[1] || 0).toString(16)}: only the analogue outputs (0x05) are simulated`);
            st.on = true; st.fm = func === 0; st.props = Object.assign({}, PROPS0); st.f = st.fm ? 8750 : 520; st.stc = false; st.stcAt = Infinity; st.tunedAt = Infinity; busy(2e-3); changed(); return;
          }
          case 0x10: st.resp = [0, 35, 0x36, 0x30, 0, 0, 0x36, 0x30, 0x44]; break;
          case 0x11: st.on = false; st.stc = false; st.stcAt = Infinity; changed(); break;
          case 0x12: { const p = (a[1] << 8) | a[2], v = (a[3] << 8) | a[4]; if (p === 0x4000 && v > 63) { st.err = true; break; } P[p] = v; changed(); break; }
          case 0x13: { const p = (a[1] << 8) | a[2]; st.resp = [0, 0, ...word(P[p] || 0)]; break; }
          case 0x14: break;
          case 0x20: case 0x40: {
            const fm = op === 0x20, f = (a[1] << 8) | a[2];
            if (fm !== st.fm) { st.err = true; break; }
            if (fm ? f < 6400 || f > 10800 : f < 149 || f > 23000) { st.err = true; warn(`${fm ? "FM" : "AM"}_TUNE_FREQ ${f}: outside ${fm ? "6400–10800 (64–108 MHz in 10 kHz)" : "149–23000 kHz"}`); break; }
            st.f = f; st.stc = false; st.bltf = false; st.stcAt = t + 10e-3; st.tunedAt = st.stcAt; changed(); break;
          }
          case 0x21: case 0x41: {
            if ((op === 0x21) !== st.fm) { st.err = true; break; }
            const fm = st.fm, unit = fm ? 10e3 : 1e3, lo = P[fm ? 0x1400 : 0x3400] * unit, hi = P[fm ? 0x1401 : 0x3401] * unit, sp = P[fm ? 0x1402 : 0x3402] * unit;
            const th = P[fm ? 0x1404 : 0x3404] / 5, r = seekFrom(hz(), sp, a[0] & 8 ? 1 : -1, lo, hi, th, !!(a[0] & 4), wid());
            st.f = Math.round(r.f / unit); st.bltf = !r.found; st.stc = false; st.stcAt = t + 10e-3 + Math.min(80e-3, r.steps * 0.5e-3); st.tunedAt = st.stcAt; changed(); break;
          }
          case 0x22: case 0x42: {
            settle(t); const m = metrics(t), f = word(st.f);
            st.resp = [0, (st.bltf ? 0x80 : 0) | (m.valid ? 1 : 0), f[0], f[1], m.rssi, m.snr, 0, op === 0x22 ? 0 : 0, 0];
            if (a[0] & 1) st.stc = false;
            if (a[0] & 2) st.stcAt = Infinity;
            break;
          }
          case 0x23: case 0x43: {
            const m = metrics(t), stereo = st.fm && m.valid;
            st.resp = [0, 0, m.valid ? 1 : 0, stereo ? 0x80 | 100 : 0, m.rssi, m.snr, 0, 0];
            break;
          }
          default: st.err = true; st.last = `command 0x${op.toString(16).toUpperCase()}`;
        }
        busy(3e-4);
      };
      d.stamps = runOuts(audioOuts(i => {
        const t = now(), m = metrics(t), P = st.props, vol = P[0x4000] & 63, vdd = d.vddNow || 0, mute = (P[0x4001] >> (i ? 0 : 1)) & 1;
        const a = st.on && m.h.s && Math.abs(m.h.df) < wid() / 2 && vol && !mute ? (st.fm ? 0.08 : 0.06) * Math.pow(10, -(63 - vol) / 20) : 0;
        return { f: m.h.s ? m.h.s.tone : 0, a, mid: st.on ? vdd / 2 : 0, t0: st.tunedAt, r: st.on ? 600 : 1e9 };
      }, 600));
      const wake0 = d.wake;
      d.wake = () => { const t = now(), w = [st.stcAt, st.ctsAt].filter(x => x > t && x < Infinity); return Math.min(wake0(), w.length ? Math.min(...w) * (1 + 1e-12) + 1e-15 : Infinity); };
      bus = i2c({
        addr: () => (st.rst ? -1 : d.prev.SEN ? 0x63 : 0x11),
        start(rd) { if (!rd) st.cmd = []; },
        write(b) { st.cmd.push(b); },
        stop(t) { if (st.cmd.length) { const c = st.cmd; st.cmd = []; run(c, t); } },
        read(i, t) { st.reads++; settle(t); if (i === 0) return status(t); return st.resp && t >= st.ctsAt ? st.resp[i] || 0 : 0; }
      }, pullOf("SDA"));
      d.onSample = (t, now) => {
        const r = !now.RST;
        if (r !== st.rst) { st.rst = r; if (r) { st.on = false; st.stc = false; st.stcAt = Infinity; st.tunedAt = Infinity; bus.reset(); } changed(); }
      };
      d.check = () => { if (st.last) { warn(`${st.last}: the chip answered with ERR (not a command this model knows, or the chip was not powered up)`); st.last = ""; } };
      d.state = () => { const t = now(), m = metrics(t); return { on: st.on, mode: st.fm ? "FM" : "AM", f: st.on ? hz() : 0, station: m.ok && m.h.s && Math.abs(m.h.df) < wid() / 2 ? m.h.s.f : 0, tone: m.h.s ? m.h.s.tone : 0, rssi: m.rssi, snr: m.snr, volume: st.props[0x4000], reset: st.rst, cmds: st.cmds, reads: st.reads }; };
    }

    // ---- MCP4131 ----
    function mcp4131() {
      const rab = { 502: 5e3, 103: 10e3, 503: 50e3, 104: 100e3 }[opt.r || "103"] || 10e3, RW = 75;
      st = { n: 64, frames: 0 };
      const set = n => { n = Math.max(0, Math.min(128, n)); if (n !== st.n) { st.n = n; changed(); } };
      sp = spi((n, v) => {
        d.writes++; st.frames++;
        if (n === 16) {
          const ad = (v >> 12) & 15, cmd = (v >> 10) & 3, data = v & 0x1ff;
          if (ad === 0 && cmd === 0) set(data > 128 ? 128 : data);
          else if (ad === 0 && cmd === 3) { /* a read: the answer on SDO is not simulated */ }
          else if (ad === 4 && cmd === 0) st.tcon = data;
          else if (cmd !== 3) warn(`a write to address ${ad}: the MCP4131 has its wiper at 0 and the terminal control at 4`);
        } else if (n === 8) {
          const ad = (v >> 4) & 15, cmd = (v >> 2) & 3;
          if (ad === 0 && cmd === 1) set(st.n + 1); else if (ad === 0 && cmd === 2) set(st.n - 1);
          else warn(`an 8-bit command 0x${v.toString(16).toUpperCase()}: only increment (0x04) and decrement (0x08) are that short; a write is 16 bits (0x00, then the step)`);
        } else warn(`CS rose after ${n} bits: the MCP4131 takes 16 bits (a write) or 8 (one step up or down)`);
      });
      // A to an inner tap to B, the wiper's 75 Ω from the tap to W (step 0: the wiper at B)
      d.stamps = () => {
        const a = has("P0A"), w = has("P0W"), b = has("P0B"), tap = has("_tap") ? "_tap" : null, o = [];
        if (!tap) return o;
        const ra = Math.max(1, rab * (128 - st.n) / 128), rb = Math.max(1, rab * st.n / 128);
        if (a) o.push(["g", "P0A", tap, 1 / ra]); if (b) o.push(["g", tap, "P0B", 1 / rb]); if (w) o.push(["g", tap, "P0W", 1 / RW]);
        return o;
      };
      d.state = () => ({ n: st.n, rab, rwb: rab * st.n / 128 + RW, raw: rab * (128 - st.n) / 128 + RW, frames: st.frames });
      d.check = () => {
        const vdd = d.vddNow || 0;
        ["P0A", "P0W", "P0B"].forEach(k => { const v = V(k); if (v !== undefined && has(k) && (v > vdd + 0.3 || v < -0.3)) warn(`${k} is at ${v.toFixed(2)} V: the resistor's pins must stay between VSS and VDD (0 … ${vdd.toFixed(1)} V), so a signal needs a bias of half the supply`); });
      };
    }

    // ---- a stepper motor ----
    // No bus: it reads its coils' currents (the coils themselves are resistors in the circuit) and its
    // rotor follows the field they make, as fast as its inertia and its top speed let it. Angles here are
    // electrical: a full step is a quarter turn of the field. opt: uni (five wires, A and C on one winding,
    // B and D on the other, COM their middle), r (ohms a coil), i0 (rated amperes), per (full steps a turn),
    // top (full steps a second at most), acc (full steps a second, each second)
    function stepper() {
      const uni = !!opt.uni, R = +opt.r || 50, I0 = +opt.i0 || 0.1, per = +opt.per || 2048, Q = Math.PI / 2;
      const wmax = (+opt.top || 550) * Q, a0 = (+opt.acc || 80000) * Q, h = 0.02 / wmax;
      // (its torque, and with it its acceleration, goes with the coils' current up to the rated one)
      let amax = a0;
      const pull = () => Math.min(+opt.top || 550, 0.97 * Math.sqrt(2 * amax / Q));
      st = { cmd: 0, phi: 0, w: 0, on: false, zeroed: false, zero: 0, tLast: null, lost: 0, peak: 0, cur: 0, rate: 0, tCh: 0, cRef: 0, zeroT: 0, flips: 0, fdir: 1 };
      const slip = () => {
        // more than two full steps behind: the rotor falls back to the next place the field holds it
        while (Math.abs(st.cmd - st.phi) > Math.PI) {
          { const sg = Math.sign(st.cmd - st.phi); st.cmd -= sg * 2 * Math.PI; st.lost += 4 * sg; }
          // out of step it stalls: it must find the field again from rest
          const rest = Math.abs(st.w) < 0.6 * wmax; st.w = 0; st.stall = true;
          if (st.cancel) continue;   // (coils switched in the wrong order: said already)
          if (!st.lostAt) st.lostAt = { rest, pull: Math.round(pull() / 10) * 10 };
          warn(st.lostAt.rest ? `it lost steps: from rest it follows about ${st.lostAt.pull} full steps a second at most${amax < 0.9 * a0 ? " with this current in its coils" : ""}. Step slower, or speed up gradually (AccelStepper's setAcceleration)`
            : `it lost steps: it turns at about ${+opt.top || 550} full steps a second at most (${Math.round((+opt.top || 550) * 60 / per * 10) / 10} turns a minute). Step slower`);
        }
      };
      const firstStep = () => { const dv = st.cmd - st.first.from; if (Math.abs(dv) <= Q + 0.01) st.zero -= dv; st.first = null; };
      // the field's own speed now (electrical rad/s, signed): its last full step's rate while steps keep coming
      const fieldSpeed = t => (!st.stall && st.rate > 0 && t - st.tCh < 1.5 / st.rate ? st.rate * Q * st.fdir : 0);
      // the rotor from t0 for dt: it runs with the field and makes up what it is behind, within its top speed
      // and its acceleration (the law that brings it to rest on its place: v² = 2·a·distance)
      const advance = (dt, t0) => {
        if (!(dt > 0)) return;
        if (!st.on) { st.w = 0; return; }
        let left = dt, n = 0, t = t0;
        while (left > 0) {
          const e = st.cmd - st.phi, ff = fieldSpeed(t);
          if (e === 0) {
            st.stall = false;
            if (ff === 0 && st.w !== 0) {
              // the field stopped at once under a running rotor: it runs on, and past half a turn of the field it stays there
              const over = st.w * st.w / (2 * amax), k = over > Math.PI ? Math.ceil((over - Math.PI) / (2 * Math.PI)) : 0, sg = Math.sign(st.w);
              if (k) { st.phi += sg * k * 2 * Math.PI; st.cmd = st.phi; st.lost -= 4 * k * sg; warn(`it ran on past its place: stopped at once from about ${Math.round(Math.abs(st.w) / Q / 10) * 10} full steps a second. Slow down gradually (AccelStepper's setAcceleration)`); }
              st.w = 0;
            } else st.w = ff;
            // (nothing moves until the field does: the next look is at its next step, or when it has stopped)
            if (ff === 0) return;
            const wait = Math.max(h, st.tCh + 1.5 / st.rate - t); left -= wait; t += wait; continue;
          }
          const k = Math.min(h, left); left -= k; t += k;
          const want = Math.max(-wmax, Math.min(wmax, ff + Math.sign(e) * Math.sqrt(2 * amax * Math.abs(e))));
          const dw = want - st.w, lim = amax * k;
          st.w += Math.abs(dw) > lim ? Math.sign(dw) * lim : dw;
          const step = st.w * k;
          if (Math.abs(e) <= Math.abs(step) + 1e-9 && Math.sign(step) === Math.sign(e) && Math.abs(st.w - ff) <= 4 * lim + 1e-6 * wmax) { st.phi = st.cmd; st.w = ff; }
          else st.phi += step;
          if (++n > 4e6) break;
        }
      };
      d.onSample = t => {
        const v = k => { const u = V ? V(k) : undefined; return u === undefined ? 0 : u; }, pair = (a, b) => (has(a) && has(b) ? (v(a) - v(b)) / R : 0);
        let x, y, pk;
        if (uni) {
          const a = pair("COM", "A"), b = pair("COM", "B"), c = pair("COM", "C"), e = pair("COM", "D");
          x = a - c; y = b - e; pk = Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(e));
          st.opp = (Math.min(a, c) > 0.05 * I0 || Math.min(b, e) > 0.05 * I0);
          if (Math.min(a, b, c, e) < -0.3 * I0) warn("current runs backwards through a coil: the red wire (the coils' middle) goes to the motor supply's plus, the four others to the driver's outputs");
        } else { x = pair("A+", "A-"); y = pair("B+", "B-"); pk = Math.max(Math.abs(x), Math.abs(y)); }
        st.cur = pk; if (pk > st.peak) st.peak = pk;
        if (pk > 1.3 * I0) warn(`a coil carries ${pk.toFixed(2)} A, over the ${I0} A it is rated for: it overheats.${uni ? " Its coils want 5 V" : " Set the driver's current limit to the motor's rating, or use a driver that limits the current"}`);
        const dt = st.tLast === null ? 0 : t - st.tLast; st.tLast = t;
        if (st.first && st.first !== true && t - st.first.t > 2e-4) firstStep();
        advance(dt, t - dt);
        const mag = Math.hypot(x, y), on = mag > 0.05 * I0;
        if (on) amax = a0 * Math.min(1, mag / I0);
        if (!on) {
          if (st.on) { st.on = false; st.cmd = st.phi; st.w = 0; }
          if (st.opp) st.cancel = true;
          if (st.opp) warn("two opposite coils are on together and cancel: the coils are switched in the wrong order. With the Stepper library and a ULN2003 board write Stepper(steps, IN1, IN3, IN2, IN4)");
          return;
        }
        // (pins are written one after another: for 0.2 ms after the coils come on, the field is compared with
        // where the rotor stood, not with a state that lasted a few microseconds on the way)
        const fresh = st.on && st.onT !== undefined && t - st.onT < 2e-4;
        const th = Math.atan2(y, x), ref = st.on && !fresh ? st.cmd : st.phi;
        // where it is first energised is its zero (the pins of a first step are written one after another:
        // the place the field has come to 0.2 ms later counts)
        if (!st.zeroed || (st.zeroT > 0 && t - st.zeroT < 2e-4)) { if (!st.zeroed) st.zeroT = t; st.zeroed = true; st.zero = th; st.cmd = st.phi = th; st.on = true; st.tCh = t; st.cRef = th; st.first = true; return; }
        const next = th + 2 * Math.PI * Math.round((ref - th) / (2 * Math.PI));
        if (Math.abs(next - ref) > Math.PI - 0.2) {
          // the field turned over at once: the rotor cannot tell which way to go
          st.flips++; st.cancel = true; if (!st.on || fresh) { st.cmd = st.phi; st.w = 0; st.on = true; }
          warn(uni ? "its field jumps half a turn at once, so it only buzzes: the coils are switched in the wrong order. With the Stepper library and a ULN2003 board write Stepper(steps, IN1, IN3, IN2, IN4)"
            : "its field jumps half a turn at once, so it only buzzes: the coils are switched in the wrong order (a coil's two wires belong to one pair of outputs)");
          return;
        }
        // its first step counts as a step when that step is what energised it: the zero is where it would
        // have stood before (a step's pins are written one after another: where the field is 0.2 ms on counts)
        if (st.first === true && st.on && st.zeroT > 0 && Math.abs(next - ref) > 0.1) st.first = { from: ref, t };
        else if (st.first === true && st.on && Math.abs(next - ref) > 0.1) st.first = null;
        // the field's rate, over a full step or more
        if (!st.on) { st.cRef = next; st.tCh = t; st.onT = t; }
        else if (Math.abs(next - st.cRef) >= Q - 1e-6) { if (t > st.tCh + 1e-6) { st.rate = Math.abs(next - st.cRef) / Q / (t - st.tCh); st.fdir = Math.sign(next - st.cRef); } st.cRef = next; st.tCh = t; }
        st.cmd = next; st.on = true;
        slip();
      };
      d.state = () => {
        if (st.first && st.first !== true) firstStep();
        const steps = (st.phi - st.zero) / Q, target = (st.cmd - st.zero) / Q;
        // (its speed: the field's while it follows it, as the rotor's own swings a little about that between steps)
        const ff = st.on && st.tLast !== null ? fieldSpeed(st.tLast) : 0;
        return { steps, target, per, angle: steps / per * 360, holding: st.on, moving: Math.abs(st.w) > 1e-9 || Math.abs(st.cmd - st.phi) > 1e-9, lost: Math.abs(st.lost), cur: st.cur, peak: st.peak, i0: I0, uni, flips: st.flips, driven: st.zeroed, speed: (ff !== 0 ? ff : st.w) / Q, rate: st.rate };
      };
    }

    // ---- a STEP/DIR stepper driver module (A4988, DRV8825) ----
    // The translator counts STEP's rising edges into a place in the electrical turn (32nds of a full step,
    // home at 45°); the two bridges push the place's sine and cosine of the current limit through the
    // coils. A real one chops the supply to hold that current: here each output pair is a source of the
    // voltage the current needs across the coil it finds (measured at each look), up to the motor supply.
    function stepdrv() {
      const drv = m.title === "DRV8825", tmc = /^TMC/.test(m.title), Q = tmc ? 256 : 32, TURN = 4 * Q, open = new Set(opt.open || []), K = d.keep || (d.keep = { r: [0, 0], e: [0, 0], m: [false, false] });
      const ilim = Math.min(m.imax, Math.max(0.02, +opt.ilim || 1)), rs = m.rs, vmK = m.vdd === "VMOT" ? "_vdd" : "VMOT";
      const DEF = { EN: 0, MS1: 0, MS2: 0, MS3: 0, STEP: 0, DIR: 0, SLP: drv || tmc ? 0 : 1, RST: 0 };
      // a TMC22xx: PDN_UART (low or open: the current drops to IHOLD = 16/31 at standstill), SPREAD (TMC2209), DIAG and INDEX
      const PDN = m.title === "TMC2209" ? "RST" : "MS3", HOLD = 17 / 32, T_STILL = Math.pow(2, 20) / 12e6 + 0.44, T_RAMP = 0.33;
      const COILS = [["1A", "1B"], ["2A", "2B"]];
      st = { idx: Q / 2, scale: 1, ilim, vio: 0, tStep: 0, err: false, pos: 0, pulses: 0, asleep: 0, mode: 1, active: false, why: "", tRise: null, want: [0, 0], sat: false, vm: 0 };
      const drive = () => {
        // what each pair of outputs is asked for, and the voltage that takes
        const th = st.idx * 2 * Math.PI / TURN, I = st.ilim * st.scale, want = st.active ? [I * Math.cos(th), I * Math.sin(th)] : [0, 0];
        let ch = false, sat = false;
        want.forEach((i, j) => {
          // (a coil not yet measured: a twentieth of the supply shows its resistance at the next look)
          const full = K.m[j] ? i * (K.r[j] + rs) : Math.sign(i) * Math.min(0.05 * st.vm, Math.abs(i) * 50), e = st.active ? Math.max(-st.vm, Math.min(st.vm, full)) : 0;
          if (K.m[j] && Math.abs(full) > st.vm + 1e-9 && K.r[j] < 1e8) sat = true;
          if (Math.abs(e - K.e[j]) > 1e-4 * Math.max(1, st.vm) || (e === 0) !== (K.e[j] === 0)) { K.e[j] = e; ch = true; }
        });
        if (st.active !== K.on) { K.on = st.active; ch = true; }
        const ix = tmc && st.active && st.idx === 0, er = tmc && !!st.err;
        if (ix !== !!K.ix || er !== !!K.er) { K.ix = ix; K.er = er; ch = true; }
        st.want = want; st.sat = sat;
        if (ch) changed();
      };
      d.onSample = (t, now) => {
        const L = k => (open.has(k) ? DEF[k] : now[k]) ? 1 : 0;
        const vm = (V && V(vmK)) || 0; st.vm = Math.max(0, vm);
        // the coils as the last solution has them (not inside a library's transfer: no solution since)
        if (!d.virtual && K.on) COILS.forEach(([p, q], j) => {
          const e = K.e[j]; if (Math.abs(e) < 2e-3 * Math.max(1, st.vm) || !has(p) || !has(q)) return;
          const vp = V(p), vq = V(q), hi = e > 0 ? vp : vq, i = (Math.abs(e) - hi) * 2 / rs, vc = Math.abs(vp - vq);
          const r = i > 1e-7 ? Math.min(1e9, Math.max(0, vc / i)) : 1e9;
          if (Math.abs(r - K.r[j]) > 0.01 * K.r[j] + 1e-3 || !K.m[j]) K.r[j] = r;
          K.m[j] = true;
        });
        const code = L("MS1") | (L("MS2") << 1) | (L("MS3") << 2);
        const mode = tmc ? (m.title === "TMC2209" ? [8, 32, 64, 16] : [8, 2, 4, 16])[code & 3] : drv ? [1, 2, 4, 8, 16, 32, 32, 32][code] : { 0: 1, 1: 2, 2: 4, 3: 8, 7: 16 }[code];
        if (!mode) warn("MS1, MS2 and MS3 are set to a combination the A4988 does not list: full step is MS1–MS3 low, sixteenth step all three high");
        st.mode = mode || 1;
        const rst = tmc ? 1 : L("RST"), slp = tmc ? 1 : L("SLP"), awake = rst && slp;
        if (!rst) st.idx = Q / 2;
        const P = d.prev;
        if (P.STEP !== undefined && now.STEP && !P.STEP && !open.has("STEP")) {
          st.tRise = t;
          if (!awake) st.asleep++;
          else {
            const s = Q / st.mode, dir = L("DIR") ? 1 : -1, was = st.idx, H = Q / 2;
            // full step: the places 45° off the coils' axes; else the multiples of the step
            let n = s === Q ? (dir > 0 ? Math.floor((was - H) / Q + 1 + 1e-9) : Math.ceil((was - H) / Q - 1 - 1e-9)) * Q + H : (dir > 0 ? Math.floor(was / s + 1 + 1e-9) : Math.ceil(was / s - 1 - 1e-9)) * s;
            st.pos += n - was; st.idx = ((n % TURN) + TURN) % TURN; st.pulses++; st.tStep = t;
          }
        } else if (P.STEP && !now.STEP && st.tRise !== null && t - st.tRise < m.tStep * 0.99) warn(`a STEP pulse of ${((t - st.tRise) * 1e6).toFixed(1)} µs: it wants ${m.tStep * 1e6} µs or more, and a real one may miss such a step. Hold STEP high longer (AccelStepper: setMinPulseWidth(3))`);
        const uv = st.vm < (tmc ? 4.2 : m.vm[0] * 0.9);
        st.why = !rst && !slp ? (drv ? "RST and SLP are low: it sleeps. Wire both to the logic supply (3.3 V or 5 V)" : "RST and SLP are low: it sleeps")
          : !rst ? (open.has("RST") && !drv ? "RST is left open: join it to SLP beside it (SLP has a pull-up on the module)" : "RST is low: it is held in reset")
            : !slp ? "SLP is low: it sleeps" : tmc && st.err ? "it found a short on an output and switched its bridges off: take EN high and low again to restart" : L("EN") ? "EN is high: the outputs are off (low enables them)" : uv ? `VMOT is ${st.vm.toFixed(1)} V: under ${m.vm[0]} V its outputs stay off` : "";
        st.active = !st.why;
        if (tmc) {
          // VREF: the trimmer's wiper (its voltage set here, behind 5 kΩ), or what drives the pin: peak current = VREF ÷ opt.vref, flat above 2.5 V
          st.vio = d.vddNow || 0;
          if (opt.vrefWired && has("VREF") && !d.virtual) { const vr = V("VREF") || 0, i = Math.min(m.imax, Math.max(0, Math.min(2.5, vr)) / (+opt.vref || 1)); if (Math.abs(i - st.ilim) > 1e-3) st.ilim = i; }
          // EN high clears the error latch; at standstill (no step for 2^20 clocks, then TPOWERDOWN) the current ramps to IHOLD
          if (L("EN")) st.err = false;
          const still = t - st.tStep - T_STILL;
          st.scale = L(PDN) || !st.active || still <= 0 ? 1 : Math.max(HOLD, 1 - (1 - HOLD) * still / T_RAMP);
          if (open.has("EN")) warn("EN is left open: the module has no pull resistor on it. Wire it to GND (outputs on) or to a pin of the sketch board");
          // the short detector (1.3 µs, then off until EN is cycled): an output pulled 2.5 V down while high, 2 V up while low, or a coil of next to nothing
          if (!d.virtual && K.on && st.vm > 6) COILS.forEach(([p, q], j) => {
            const e = K.e[j]; if (Math.abs(e) < 1e-3 || !has(p) || !has(q)) return;
            // (here the high output stands at the voltage the current needs, not at VMOT: an output 2.5 V under it is shorted to ground)
            const vh = V(e > 0 ? p : q), vl = V(e > 0 ? q : p), want = Math.abs(e);
            if (want - vh > 2.5 || vl > 2 || (K.m[j] && K.r[j] < 0.05)) { st.err = true; warn(`a short on its outputs (${e > 0 ? p : q}): it switched its bridges off. DIAG goes high until EN is taken high`); }
          });
        }
        if (st.asleep) warn(`${st.why || "it was asleep or in reset"}: STEP pulses came that it did not count`);
        if (st.vm > m.vm[1] + 0.05) warn(`VMOT is ${st.vm.toFixed(1)} V, over its ${m.vm[1]} V`);
        st.lastT = t;
        drive();
      };
      // the standstill current ramp, in steps of a twentieth of it
      d.wake = () => {
        if (!tmc || !st.active || L0(PDN)) return Infinity;
        const t1 = st.tStep + T_STILL; if (st.scale > HOLD + 1e-9) return st.lastT === undefined || st.lastT < t1 ? t1 + 1e-6 : st.lastT + T_RAMP / 20;
        return Infinity;
      };
      const L0 = k => (open.has(k) ? DEF[k] : d.prev[k]) ? 1 : 0;
      d.stamps = () => {
        const o = [];
        // DIAG (high on an error) and INDEX (high for a step at the coil B sine's rising zero), pushed to VIO
        if (tmc && has("VREF") && st.vio > 1) o.push(["g", "VREF", "_gnd", 1 / 5000], ["gm", "VREF", "_gnd", "_vdd", "_gnd", ilim * (+opt.vref || 1) / st.vio / 5000]);
        if (tmc) [["DIAG", K.er], ["INDEX", K.ix]].forEach(([k, hi]) => { if (has(k)) o.push(["g", k, hi ? "_vdd" : "_gnd", 1 / 100]); });
        COILS.forEach(([p, q], j) => {
          const e = K.e[j], g = K.on ? 2 / rs : 1e-6;
          if (has(p)) o.push(["g", p, "_gnd", g]); if (has(q)) o.push(["g", q, "_gnd", g]);
          if (K.on && e && st.vm > 0.1 && has(e > 0 ? p : q)) o.push(["gm", e > 0 ? p : q, "_gnd", vmK, "_gnd", Math.abs(e) / st.vm * g]);
        });
        // what the bridges take from the motor supply: the coils' power (a chopper passes it on, less its loss)
        if (K.on && st.vm > 0.1) { let p = 0; COILS.forEach((c, j) => { if (K.r[j] < 1e8) p += K.e[j] * K.e[j] / (K.r[j] + rs); }); if (p > 0) o.push(["g", vmK, "_gnd", p / (st.vm * st.vm)]); }
        return o;
      };
      d.state = () => ({ mode: st.mode, idx: st.idx, steps: st.pos / Q, scale: st.scale, err: !!st.err, pulses: st.pulses, ignored: st.asleep, active: st.active, why: st.why, ilim: st.ilim, ia: K.on && K.r[0] < 1e8 ? K.e[0] / (K.r[0] + rs) : 0, ib: K.on && K.r[1] < 1e8 ? K.e[1] / (K.r[1] + rs) : 0, vm: st.vm, sat: st.sat, open: [K.r[0] >= 1e8, K.r[1] >= 1e8], r: K.r.slice() });
    }

    // (called again at each power-up: the chip starts from its power-on state)
    // ---- a brushed DC motor, and the motorised potentiometer it turns ----
    // In the circuit the motor is its winding's resistance in series with a capacitor that stands for the
    // rotor's inertia: the capacitor's voltage is the voltage the turning makes (k times the speed). This
    // model reads that voltage, counts the turns, and for a motorised pot moves the wiper with them.
    //   opt: k (V for each rad/s of the motor), ratio (gearbox), r (winding, Ω), v0 (rated V),
    //        pot: { r, taper, gangs, pos (0…1 at the start), e0 (V made at the rated speed), travel (s end to end at that speed) }
    function motor() {
      const k = +opt.k || 0.01, ratio = +opt.ratio || 1, R = +opt.r || 10, v0 = +opt.v0 || 6, pot = opt.pot || null;
      const K = d.keep || (d.keep = {});
      if (pot && K.pos === undefined) { K.pos = Math.max(0, Math.min(1, +pot.pos || 0)); K.q = Math.round(K.pos * 500) / 500; }
      if (pot && opt.lim && K.endE === undefined) { K.endE = K.pos >= 1 - 1e-6; K.endR = K.pos <= 1e-6; }
      // (kept through the rounds a moving wiper asks for: the average, the peak and the angle go on)
      const fresh = () => ({ ang: 0, w: 0, tLast: null, i: 0, peak: 0, v: 0, va: 0, slip: false, moved: 0, first: undefined, over: null, said: false });
      st = K.st || (K.st = fresh());
      const law = f => (pot.taper === "log" ? (Math.pow(10, 2 * f) - 1) / 99 : f);
      d.onSample = t => {
        const v = key => { const u = V ? V(key) : undefined; return u === undefined ? 0 : u; };
        // (a run begun again starts afresh; nothing said yet in this run: nothing counts as said)
        if (st.tLast !== null && t < st.tLast - 1e-12) Object.assign(st, fresh());
        if (!d.warnings.length) st.said = false;
        const emf = has("X") && has("M-") ? v("X") - v("M-") : 0, w = emf / k, dt = st.tLast === null ? 0 : t - st.tLast;
        st.tLast = t;
        if (dt > 0) {
          const mid = (st.w + w) / 2;
          st.ang += mid * dt / ratio;
          if (pot) {
            const was = K.pos, to = was + mid * k / pot.e0 * dt / pot.travel;
            K.pos = Math.max(0, Math.min(1, to));
            // (at an end the clutch slips: the motor turns on, the wiper stays; a linear actuator's limit switch opens)
            if (to !== K.pos && Math.abs(mid * k) > 0.05 * pot.e0) st.slip = true; else if (Math.abs(K.pos - was) > 0) st.slip = false;
            if (opt.lim) { const e = K.pos >= 1 - 1e-6, r = K.pos <= 1e-6; if (e !== !!K.endE || r !== !!K.endR) { K.endE = e; K.endR = r; changed(); } }
            st.moved += Math.abs(K.pos - was);
            const q = Math.round(K.pos * 500) / 500;
            if (q !== K.q) { K.q = q; changed(); }
          }
        }
        st.w = w;
        if (!d.virtual) {
          // (its voltage averaged over 30 ms: PWM's pulses count by what they come to)
          if (dt > 0) st.va += (st.v - st.va) * (1 - Math.exp(-dt / 0.03));
          st.v = has("M+") && has("M-") ? v("M+") - v("M-") : 0;
          if (st.first === undefined) { st.first = false; st.va = st.v; }
          st.i = has("M+") && has("X") ? (v("M+") - v("X")) / R : 0;
          if (Math.abs(st.i) > st.peak) st.peak = Math.abs(st.i);
          // (said 0.15 s after it went over, when the average has caught up with what is across the motor)
          if (Math.abs(st.va) <= 1.5 * v0 + 0.2) st.over = null; else if (st.over === null || st.over === undefined) st.over = t;
          if (st.over !== null && st.over !== undefined && t - st.over > 0.15 && !st.said) { st.said = true; warn(pot ? `its motor has ${Math.abs(st.va).toFixed(1)} V across it: it is made for ${v0} V. Feed the bridge from less, or pulse the input that is high (analogWrite) with the other one low` : `it has ${Math.abs(st.va).toFixed(1)} V across it: it is a ${v0} V motor and wears out fast`); }
        }
      };
      // a gear motor's Hall encoder: two sensors a quarter of a cycle apart on the motor's own shaft (ppr cycles a
      // turn), each output pulled up to VCC on the encoder's board (10 kΩ) and pulled low by its sensor; A leads
      // B when it turns clockwise. Its sensors want 3 V or more on VCC
      const enc = opt.enc || null;
      if (enc) {
        K.q = K.q === undefined ? 0 : K.q;
        const quarter = () => Math.floor(st.ang * ratio / (2 * Math.PI) * enc.ppr * 4 + 1e-9);
        const encSample = () => {
          const vcc = (V && has("VCC") && has("GND") ? (V("VCC") || 0) - (V("GND") || 0) : 0), on = vcc > 3;
          const q = on ? ((quarter() % 4) + 4) % 4 : -1;
          if (q !== K.q || on !== K.on) { if (on && K.on && K.q >= 0) st.edges = (st.edges || 0) + 1; K.q = q; K.on = on; changed(); }
          st.vcc = vcc;
        };
        const was = d.onSample; d.onSample = t => { was(t); encSample(); };
        // (the next edge: where the motor's shaft reaches the next quarter of a cycle at its speed now)
        d.wake = () => {
          if (st.tLast === null || Math.abs(st.w) < 1e-6) return Infinity;
          const x = st.ang * ratio / (2 * Math.PI) * enc.ppr * 4, nx = st.w > 0 ? Math.floor(x + 1e-9) + 1 : Math.ceil(x - 1e-9) - 1;
          return st.tLast + Math.abs(nx - x) / (Math.abs(st.w) / (2 * Math.PI) * enc.ppr * 4) + 1e-9;
        };
      }
      d.stamps = () => {
        if (enc) {
          const o = [], lowA = K.on && (K.q === 0 || K.q === 1), lowB = K.on && (K.q === 1 || K.q === 2);
          if (has("VCC") && has("GND")) o.push(["g", "VCC", "GND", K.on ? 0.01 / Math.max(3, st.vcc || 5) * 1 : 1e-9]);
          [["A", lowA], ["B", lowB]].forEach(([k, low]) => { if (!has(k)) return; if (has("VCC")) o.push(["g", k, "VCC", 1e-4]); if (has("GND")) o.push(["g", k, "GND", low ? 1 / 50 : 1e-9]); });
          return o;
        }
        if (!pot) return [];
        const o = [];
        // a linear actuator's two limit switches in series in its motor's lead: PIN–N1 opens fully out, N1–M+ fully in
        if (opt.lim) { if (has("PIN") && has("N1")) o.push(["g", "PIN", "N1", K.endE ? 1e-9 : 1e3]); if (has("N1") && has("M+")) o.push(["g", "N1", "M+", K.endR ? 1e-9 : 1e3]); }
        const f = law(K.q), ra = Math.max(pot.r * f, 0.1), rb = Math.max(pot.r * (1 - f), 0.1);
        [["1", "W", "2"], ["1b", "Wb", "2b"]].slice(0, pot.gangs === 2 ? 2 : 1).forEach(([a, w, b]) => {
          if (has(a) && has(w)) o.push(["g", a, w, 1 / ra]); if (has(w) && has(b)) o.push(["g", w, b, 1 / rb]);
        });
        return o;
      };
      d.state = () => ({ rpm: st.w / ratio * 30 / Math.PI, turns: st.ang / (2 * Math.PI), angle: st.ang * 180 / Math.PI, i: st.i, peak: st.peak, v: st.v, va: st.va, pos: pot ? K.pos : null, slip: st.slip, moved: st.moved, v0, endE: !!K.endE, endR: !!K.endR, w: st.w,
        enc: enc ? { ppr: enc.ppr, ratio, edges: st.edges || 0, count: Math.floor(st.ang * ratio / (2 * Math.PI) * enc.ppr * 4 + 1e-9), on: !!K.on, hz: Math.abs(st.w) / (2 * Math.PI) * enc.ppr } : null });
    }

    // ---- the L298N dual H-bridge module ----
    // Each of the four outputs follows its input while its bridge is enabled: high is the motor supply less
    // about 1.2 V, low is ground through about 0.6 Ω (the chip's saturation voltages: about 2 V lost in all at
    // 1 A); with the enable low the output is open, and of a bridge's two open outputs the lower one is held
    // near ground, as the chip's diodes hold it while a motor runs on. IN1, IN2 and ENA are bridge A (OUT1, OUT2), IN3, IN4 and
    // ENB bridge B. The module's jumpers hold ENA and ENB high when nothing is wired to them.
    function l298n() {
      const open = new Set(opt.open || []), RH = 0.3, RL = 0.6, RC = 100, VD = 1.2, IMAX = 2;
      const INS = ["ENA", "IN1", "IN2", "IN3", "IN4", "ENB"], OUTS = ["OUT1", "OUT2", "OUT3", "OUT4"], DEF = { ENA: 1, ENB: 1, IN1: 0, IN2: 0, IN3: 0, IN4: 0 };
      const K = d.keep || (d.keep = { o: ["z", "z", "z", "z"], vs: 0 });
      const fresh = () => ({ lv: {}, vs: 0, v5: 0, why: "", i: [0, 0, 0, 0], peak: [0, 0], ov: [null, null], said: {}, tLast: null, hi: { ENA: 0, ENB: 0 }, tot: 0, edges: { ENA: 0, ENB: 0 } });
      st = K.st || (K.st = fresh());
      d.onSample = t => {
        // (a run begun again starts afresh; nothing said yet in this run: nothing counts as said)
        if (st.tLast !== null && t < st.tLast - 1e-12) Object.assign(st, fresh());
        if (!d.warnings.length) st.said = {};
        const v = key => { const u = V && has(key) ? V(key) : undefined; return u === undefined ? 0 : u; };
        const vs = Math.max(0, v("VS")), v5 = v("5V");
        // the inputs: high above 2.3 V, low under 1.5 V, as they were between
        INS.forEach(key => {
          if (open.has(key) || !has(key)) { st.lv[key] = DEF[key]; return; }
          const u = v(key), was = st.lv[key];
          const now = u > 2.3 ? 1 : u < 1.5 ? 0 : was === undefined ? 0 : was;
          if ((key === "ENA" || key === "ENB") && was !== undefined && now !== was) st.edges[key]++;
          st.lv[key] = now;
        });
        const dt = st.tLast === null ? 0 : t - st.tLast; st.tLast = t;
        if (dt > 0) { st.tot += dt; if (st.lv.ENA) st.hi.ENA += dt; if (st.lv.ENB) st.hi.ENB += dt; }
        st.vs = vs; st.v5 = v5;
        st.why = v5 < 4 ? (opt.reg ? (vs < 6.5 ? `its motor supply is ${vs.toFixed(1)} V: the module's 5 V regulator wants 7 V or more to feed the chip's logic` : "its logic has no 5 V")
          : "its logic has no 5 V: with the regulator's jumper off, feed the 5V pin from the board's 5 V pin") : vs < 2.5 ? "no motor supply on its 12V terminal" : "";
        const o = OUTS.map((key, j) => { const en = j < 2 ? st.lv.ENA : st.lv.ENB; return st.why || !en ? "z" : st.lv["IN" + (j + 1)] ? "h" : "l"; });
        // (the currents first, by the outputs as the last solution had them)
        if (!d.virtual) OUTS.forEach((key, j) => { st.i[j] = !has(key) ? 0 : K.o[j] === "h" ? (K.vs - VD - v(key)) / RH : K.o[j] === "l" || K.o[j] === "c" ? -v(key) / (K.o[j] === "l" ? RL : RC) : 0; });
        // an open bridge: its lower output is the one the diodes hold
        [0, 2].forEach(j => {
          if (o[j] !== "z" || o[j + 1] !== "z") return;
          const was = K.o[j] === "c" ? j : K.o[j + 1] === "c" ? j + 1 : -1, a = v(OUTS[j]), b = v(OUTS[j + 1]);
          const low = was < 0 ? (K.o[j] === "l" || (K.o[j] !== "h" && a <= b) ? j : j + 1) : (v(OUTS[was === j ? j + 1 : j]) < -0.3 ? (was === j ? j + 1 : j) : was);
          o[low] = "c";
        });
        let ch = false;
        o.forEach((x, j) => { if (x !== K.o[j]) { K.o[j] = x; ch = true; } });
        if (Math.abs(vs - K.vs) > 0.01 * Math.max(1, K.vs)) { K.vs = vs; ch = true; }
        if (ch) changed();
        // (peaks and overloads only as time goes on: in the rounds at one instant the outputs are still settling)
        if (!d.virtual && dt > 0) {
          [0, 1].forEach(b => {
            const i = Math.max(Math.abs(st.i[2 * b]), Math.abs(st.i[2 * b + 1]));
            if (i > st.peak[b]) st.peak[b] = i;
            // (over its 2 A for good, or over the 2.5 A it stands for the instant of a start or a turn-round; each said once)
            // (an episode ends when the current has stayed under for 5 ms: PWM's gaps and a stepper's steps do not end it)
            const ov = st.ov[b];
            if (i > IMAX * 1.02) {
              if (!ov) st.ov[b] = { t: t, last: t, i: i }; else { ov.last = t; if (i > ov.i) ov.i = i; }
              if (ov && t - ov.t > 0.1 && !st.said["over" + b]) { st.said["over" + b] = true; warn(`bridge ${"AB"[b]} carries ${ov.i.toFixed(1)} A: over the ${IMAX} A a bridge of the L298N stands. The load is too heavy for it`); }
            } else if (ov && t - ov.last > 0.005) {
              if (ov.i > 2.5 && !st.said["over" + b] && !st.said["inst" + b]) { st.said["inst" + b] = true; warn(`bridge ${"AB"[b]} carried ${ov.i.toFixed(1)} A for ${Math.max(1, Math.round((ov.last - ov.t) * 1000))} ms: over the 2.5 A a bridge of the L298N stands even for an instant. A motor takes its stalled current at each start and nearly twice that when it is turned round at full speed: a smaller motor, a lower supply or a stop before the turn-round keeps it under`); }
              st.ov[b] = null;
            }
          });
        }
        if (!d.virtual) {
          if (st.said.vs) { /* said */ } else if (vs > 35.5) { st.said.vs = true; warn(`its motor supply is ${vs.toFixed(1)} V, over the module's 35 V`); }
          else if (opt.reg && vs > 12.6) { st.said.vs = true; warn(`its motor supply is ${vs.toFixed(1)} V with the 5 V regulator's jumper on: over 12 V take the jumper off (the regulator overheats) and feed the 5V pin from the board`); }
        }
      };
      d.stamps = () => {
        const o = [];
        OUTS.forEach((key, j) => {
          if (!has(key)) return;
          if (K.o[j] === "h" && has("VS") && K.vs > 1.3) { o.push(["g", key, "VS", 1 / RH]); o.push(["gm", "VS", key, "VS", "_gnd", VD / (RH * K.vs)]); }
          else if (K.o[j] === "l" || K.o[j] === "c") o.push(["g", key, "_gnd", 1 / (K.o[j] === "l" ? RL : RC)]);
          else o.push(["g", key, "_gnd", 1e-7]);
        });
        return o;
      };
      d.state = () => {
        const br = b => {
          const en = b ? st.lv.ENB : st.lv.ENA, a = st.lv["IN" + (2 * b + 1)], c = st.lv["IN" + (2 * b + 2)], key = b ? "ENB" : "ENA";
          return { en: !!en, a: !!a, b: !!c, mode: st.why ? "off" : !en ? "coast" : a === c ? "brake" : a ? "forward" : "backward", i: Math.max(Math.abs(st.i[2 * b]), Math.abs(st.i[2 * b + 1])), peak: st.peak[b],
            duty: st.tot > 0 ? st.hi[key] / st.tot : en ? 1 : 0, pwm: st.edges[key] > 3, jumper: open.has(key) };
        };
        return { vs: st.vs, v5: st.v5, why: st.why, on: !st.why, A: br(0), B: br(1) };
      };
    }

    // ---- motor driver ICs (cad-components.js MOTOR_DRIVERS): DC motor bridges ----
    // Each output is high (an upper transistor to the motor supply), low (a lower one to ground or to the bridge's sense
    // pin) or open, as the maker's truth table has it for the inputs' levels; an open bridge's lower output is held near
    // ground, as the diodes hold it while a motor runs on. The transistors are their on-resistances (and, for the old
    // bipolar chips, their saturation knee). On top: the undervoltage lockout, the overcurrent trip or limit, the current
    // regulation (a sense pin's 0.2 V, a DRV8871's ILIM resistor), the current-sense outputs, nFAULT and DIAG, sleep, and
    // the junction temperature its losses would make. Not simulated: switching times, dead time, the charge pumps.
    function mdrv() {
      const fmtT = x => (x >= 1e-3 ? `${+(x * 1e3).toFixed(2)} ms` : `${Math.round(x * 1e6)} µs`);
      const s = opt.s || {}, open = new Set(opt.open || []), RC = 100, IREF = 10e-6, lg = s.logic;
      const HS = s.hs || { r: 0.3 }, LS = s.ls || { r: 0.3 }, vdh = HS.vd || 0, vdl = LS.vd || 0;
      // the bridges: [inputs…, outputs…] by the truth table's kind
      const LAYOUT = {
        l293: [["EN12", "A1", "A2", "Y1", "Y2"], ["EN34", "A3", "A4", "Y3", "Y4"]],
        l298: [["ENA", "IN1", "IN2", "OUT1", "OUT2"], ["ENB", "IN3", "IN4", "OUT3", "OUT4"]],
        l6203: [["EN", "IN1", "IN2", "OUT1", "OUT2"]],
        tb6612: [["AIN1", "AIN2", "PWMA", "AO1", "AO2"], ["BIN1", "BIN2", "PWMB", "BO1", "BO2"]],
        in2: has("AIN1") ? [["AIN1", "AIN2", "AOUT1", "AOUT2"], ["BIN1", "BIN2", "BOUT1", "BOUT2"]] : [["IN1", "IN2", "OUT1", "OUT2"]],
        bts: [["INH", "IN", "OUT"]],
        vnh: [["INA", "INB", "PWM", "ENA", "ENB", "OUTA", "OUTB"]]
      }[lg] || [];
      const nOut = { l293: 2, l298: 2, l6203: 2, tb6612: 2, in2: 2, bts: 1, vnh: 2 }[lg] || 2;
      const BR = LAYOUT.map(r => ({ ins: r.slice(0, r.length - nOut), outs: r.slice(r.length - nOut) }));
      const OUTS = BR.flatMap(b => b.outs), INS = [...new Set(BR.flatMap(b => b.ins).concat(s.sleep ? [s.sleep] : [], has("STBY") ? ["STBY"] : [], s.csDis ? [s.csDis] : []))];
      const RET = o => (s.sense && s.sense[o] && has(s.sense[o]) ? s.sense[o] : "_gnd");
      // TTL inputs of the bipolar chips float high; the others have pull-downs (or are open drain pulled up outside)
      const FLOAT = lg === "l293" || lg === "l298" ? 1 : 0;
      const K = d.keep || (d.keep = { o: Object.fromEntries(OUTS.map(k => [k, "z"])), vs: 0, vl: 0, fault: false, latch: {}, cs: null, sleep: false, vref: 0 });
      const fresh = () => ({ lv: {}, vs: 0, vl: 0, why: "", i: {}, peak: {}, ov: {}, said: {}, tLast: null, tot: 0, hi: {}, edges: {}, hold: {}, retry: {}, chop: {}, chops: 0, trips: 0, low0: null, pe: 0, pd: 0, fault: false, latch: {}, inPrev: {} });
      st = K.st || (K.st = fresh());
      const v = key => { const u = V && has(key) ? V(key) : undefined; return u === undefined ? 0 : u; };
      d.onSample = t => {
        if (st.tLast !== null && t < st.tLast - 1e-12) { Object.assign(st, fresh()); K.latch = {}; }
        if (!d.warnings.length) st.said = {};
        const vs = Math.max(0, v(s.vs)), vl = s.vlog ? Math.max(0, v(s.vlog)) : 5;
        const dt = st.tLast === null ? 0 : t - st.tLast; st.tLast = t;
        // the inputs' levels, with the hysteresis between the two thresholds
        INS.forEach(key => {
          if (!has(key) || open.has(key)) { st.lv[key] = FLOAT; return; }
          const sl = key === s.sleep, rel = s.rel ? vl : 1;
          const hi = (sl && s.sleepVih) || (key === "INH" && s.vihInh) || s.vih, lo = (sl && s.sleepVil) || s.vil;
          const u = v(key), was = st.lv[key], now = u > hi * rel ? 1 : u < lo * rel ? 0 : was === undefined ? 0 : was;
          if (was !== undefined && now !== was) st.edges[key] = (st.edges[key] || 0) + 1;
          st.lv[key] = now;
        });
        const L = st.lv;
        if (dt > 0) { st.tot += dt; INS.forEach(k => { if (L[k]) st.hi[k] = (st.hi[k] || 0) + dt; }); }
        // undervoltage (with its hysteresis), the logic supply, the overvoltage lockout
        const uvOn = s.uvOn || s.uv || 0, uvd = K.vs > 0 && st.why === "" ? s.uv || 0 : uvOn;
        st.vs = vs; st.vl = vl;
        st.why = vs < Math.max(1, uvd) ? (vs < 0.5 ? `no motor supply on ${s.vs}` : `its supply ${s.vs} is ${vs.toFixed(1)} V: under the ${uvOn} V it starts at`)
          : s.vlog && vl < (st.why === "" && s.uvLog ? s.uvLog : s.vlogMin) ? `its logic supply ${s.vlog} is ${vl.toFixed(1)} V: it wants ${s.vlogMin} V or more` : "";
        if (s.ov && vs > s.ov && !st.why) st.ovl = true; else st.ovl = false;
        // asleep: the sleep pin low, STBY low, INH low, or (DRV8871) both inputs low for a millisecond
        let sleep = (s.sleep && !L[s.sleep]) || (has("STBY") && !L.STBY) || (lg === "bts" && !L.INH);
        if (s.tsleep) { const any = L.IN1 || L.IN2; if (any) st.low0 = null; else if (st.low0 === null) st.low0 = t; if (st.low0 !== null && t - st.low0 >= s.tsleep) sleep = true; }
        // what the truth table asks
        const o = {};
        BR.forEach(b => {
          const I = b.ins.map(k => L[k]);
          let x = ["z", "z"];
          if (lg === "l293" || lg === "l298" || lg === "l6203") x = I[0] ? [I[1] ? "h" : "l", I[2] ? "h" : "l"] : ["z", "z"];
          else if (lg === "tb6612") x = I[0] && I[1] ? ["l", "l"] : I[0] || I[1] ? (I[2] ? (I[0] ? ["h", "l"] : ["l", "h"]) : ["l", "l"]) : ["z", "z"];
          else if (lg === "in2") x = I[0] && I[1] ? ["l", "l"] : I[0] ? ["h", "l"] : I[1] ? ["l", "h"] : ["z", "z"];
          else if (lg === "bts") x = [I[0] ? (I[1] ? "h" : "l") : "z"];
          else if (lg === "vnh") x = [I[3] ? (I[0] ? "h" : I[2] ? "l" : "z") : "z", I[4] ? (I[1] ? "h" : I[2] ? "l" : "z") : "z"];
          if (sleep) x = x.map(() => "z");
          b.outs.forEach((k, n) => { o[k] = x[n]; });
        });
        // the overvoltage lockout of the BTS7960 / VNH: the BTS turns the upper switch on, the VNH everything off
        if (st.ovl) OUTS.forEach(k => { o[k] = lg === "bts" ? "h" : "z"; });
        if (st.why) OUTS.forEach(k => { o[k] = "z"; });
        // (the currents by the outputs as the last solution had them)
        if (!d.virtual) OUTS.forEach(k => {
          const w = K.o[k], u = v(k), r = RET(k), vr = r === "_gnd" ? 0 : v(r);
          st.i[k] = !has(k) ? 0 : w === "h" ? (K.vs - vdh - u) / HS.r : w === "l" ? -(u - vr - vdl) / LS.r : w === "c" ? -u / RC : 0;
        });
        // protection: the overcurrent trip (off for a while, or latched until its input toggles), the BTS's switched
        // current limit, current regulation (the bridge brakes for its off time)
        st.fault = false;
        if (!st.why) BR.forEach((b, j) => {
          const iMax = Math.max(...b.outs.map(k => Math.abs(st.i[k] || 0)));
          if (s.ocp) {
            if (st.retry[j] && t < st.retry[j]) { b.outs.forEach(k => { o[k] = "z"; }); st.fault = true; }
            else if (!d.virtual && dt > 0 && iMax > s.ocp && b.outs.some(k => K.o[k] !== "z")) { st.retry[j] = t + s.tRetry; st.trips++; b.outs.forEach(k => { o[k] = "z"; }); st.fault = true; if (!st.said["ocp" + j]) { st.said["ocp" + j] = true; warn(`${b.outs.join(" and ")} carried ${iMax.toFixed(1)} A: over its ${s.ocp} A overcurrent trip, so it turns the bridge off and tries again ${fmtT(s.tRetry)} later`); } }
          }
          if (lg === "bts") {
            const k = b.outs[0], i = st.i[k] || 0;
            if (st.hold[k] && t < st.hold[k].until) { o[k] = st.hold[k].to; st.fault = true; }
            else if (!d.virtual && dt > 0 && ((K.o[k] === "h" && i > s.ilimHs) || (K.o[k] === "l" && -i > s.ilimLs))) {
              const hsTrip = K.o[k] === "h"; st.hold[k] = { until: t + s.tcl, to: hsTrip ? "l" : "h" }; o[k] = st.hold[k].to; st.fault = true; st.trips++;
              if (!st.said.cl) { st.said.cl = true; warn(`the ${hsTrip ? "upper" : "lower"} switch carried ${Math.abs(i).toFixed(0)} A: at its ${hsTrip ? s.ilimHs : s.ilimLs} A current limit it hands the current to the other switch for ${fmtT(s.tcl)} and IS reports the fault`); }
            }
          }
          if (s.latch) b.outs.forEach((k, n) => {
            const inp = n ? "INB" : "INA", rise = L[inp] && !st.inPrev[inp];
            if (K.latch[k] && rise) K.latch[k] = false;
            if (!K.latch[k] && !d.virtual && dt > 0) {
              const i = st.i[k] || 0;
              if ((K.o[k] === "h" && i > s.ilimHs) || (s.ilimLs && K.o[k] === "l" && -i > s.ilimLs)) {
                K.latch[k] = true; st.trips++;
                if (!st.said["lat" + k]) { st.said["lat" + k] = true; warn(`${k} carried ${Math.abs(i).toFixed(0)} A: past its ${K.o[k] === "h" ? s.ilimHs : s.ilimLs} A limit the half bridge latches off and pulls its DIAG low until ${inp} goes low and high again`); }
              }
            }
            if (K.latch[k]) { o[k] = "z"; st.fault = true; }
          });
          // current regulation: past the trip point the bridge brakes (slow decay) for its off time
          if (s.chop && b.outs.length === 2 && o[b.outs[0]] !== "z" && o[b.outs[0]] !== o[b.outs[1]]) {
            if (st.chop[j] && t < st.chop[j]) { b.outs.forEach(k => { o[k] = "l"; }); }
            else if (!d.virtual && dt > 0) {
              let over = false;
              if (s.chop === "sense") { const r = RET(b.outs[0]); over = r !== "_gnd" && v(r) > s.vtrip; }
              else if (s.chop === "ilim" && has("ILIM")) { const vi = v("ILIM"); const trip = vi > 0.05 ? 64e3 * IREF / vi : Infinity; over = iMax > trip; st.itrip = trip; }
              if (over) { st.chop[j] = t + s.toff; st.chops++; b.outs.forEach(k => { o[k] = "l"; }); }
            }
          }
        });
        BR.forEach(b => b.ins.forEach(k => { st.inPrev[k] = L[k]; }));
        // an open bridge: its lower output is the one the diodes hold
        BR.forEach(b => {
          if (b.outs.length !== 2) return;
          const [p, q] = b.outs;
          if (o[p] !== "z" || o[q] !== "z") return;
          const was = K.o[p] === "c" ? p : K.o[q] === "c" ? q : null, a = v(p), c = v(q);
          const low = was === null ? (K.o[p] === "l" || (K.o[p] !== "h" && a <= c) ? p : q) : (v(was === p ? q : p) < -0.3 ? (was === p ? q : p) : was);
          o[low] = "c";
        });
        // the current-sense output's source: the output whose upper switch carries the motor's current
        let cs = null;
        if (s.cs && !st.why && !(s.csDis && L[s.csDis])) {
          if (lg === "bts") cs = o.OUT === "h" ? "OUT" : null;
          else { const hsOn = OUTS.filter(k => o[k] === "h"); if (hsOn.length === 1 && OUTS.some(k => o[k] === "l")) cs = hsOn[0]; }
        }
        const sl = sleep && !st.why, vref = s.logic === "l6203" ? Math.max(0, Math.min(13.5, vs - 1.5)) : 0;
        let ch = false;
        OUTS.forEach(k => { if (o[k] !== K.o[k]) { K.o[k] = o[k]; ch = true; } });
        if (Math.abs(vs - K.vs) > 0.01 * Math.max(1, K.vs)) { K.vs = vs; ch = true; }
        if (Math.abs(vl - K.vl) > 0.01 * Math.max(1, K.vl)) { K.vl = vl; ch = true; }
        if (st.fault !== K.fault || cs !== K.cs || sl !== K.sleep || Math.abs(vref - K.vref) > 0.05) { K.fault = st.fault; K.cs = cs; K.sleep = sl; K.vref = vref; ch = true; }
        if (ch) changed();
        // losses and the junction temperature they would make (an average over the run), overloads, limits said once
        if (!d.virtual && dt > 0) {
          let p = vs * (sl ? s.isleep || 0 : s.iq || 0) + (s.vlog ? vl * (s.iqLog || 0) : 0);
          OUTS.forEach(k => { const i = Math.abs(st.i[k] || 0), w = K.o[k]; if (w === "h") p += i * i * HS.r + vdh * i; else if (w === "l") p += i * i * LS.r + vdl * i; });
          st.pe += p * dt; st.pd = st.pe / st.tot;
          OUTS.forEach(k => {
            const i = Math.abs(st.i[k] || 0);
            if (i > (st.peak[k] || 0)) st.peak[k] = i;
            const ov = st.ov[k];
            if (i > s.imax * 1.02) { if (!ov) st.ov[k] = { t, last: t, i }; else { ov.last = t; if (i > ov.i) ov.i = i; }
              if (ov && t - ov.t > 0.1 && !st.said["over" + k]) { st.said["over" + k] = true; warn(`${k} carries ${ov.i.toFixed(1)} A: over the ${s.imax} A an output stands for long. The load is too heavy for it`); } }
            else if (ov && t - ov.last > 0.005) { if (ov.i > s.ipk && !st.said["over" + k] && !st.said["pk" + k]) { st.said["pk" + k] = true; warn(`${k} carried ${ov.i.toFixed(1)} A for ${Math.max(1, Math.round((ov.last - ov.t) * 1000))} ms: over its ${s.ipk} A peak. A motor takes its stalled current at every start and nearly twice that when it is turned round at full speed`); } st.ov[k] = null; }
          });
          if (!st.said.vs && vs > s.vmax * 1.01) { st.said.vs = true; warn(`its supply ${s.vs} is ${vs.toFixed(1)} V, over the ${s.vmax} V it is rated for`); }
          if (!st.said.vmin && s.vmin && vs > 1 && vs < s.vmin * 0.98 && !st.why && st.tot > 1e-3) { st.said.vmin = true; warn(`its supply is ${vs.toFixed(1)} V: it is made for ${s.vmin} V or more (the upper transistors' gate drive runs short)`); }
          if (!st.said.tj && st.tot > 0.05 && 25 + st.pd * s.rth > s.tsd) { st.said.tj = true; warn(`it loses ${st.pd.toFixed(2)} W: in still air (${s.rth} K/W) its junction would reach ${Math.round(25 + st.pd * s.rth)} °C, past its ${s.tsd} °C shutdown${s.rthc ? ". Bolt it to a heatsink" : ". Give it more copper, or a lighter load"}`); }
          // (an open input of the bipolar chips floats high: said; the others are pulled down inside and read low, as meant)
          if (FLOAT) INS.forEach(k => { if (!has(k) || !open.has(k) || st.said["open" + k] || st.why) return; st.said["open" + k] = true; warn(`${k} is not connected: a TTL input left open reads high. Tie it to ground or drive it`); });
        }
        st.cs = cs;
      };
      d.stamps = () => {
        const out = [];
        OUTS.forEach(k => {
          if (!has(k)) return;
          const w = K.o[k], r = RET(k);
          if (w === "h" && has(s.vs) && K.vs > vdh + 0.1) { out.push(["g", k, s.vs, 1 / HS.r]); if (vdh) out.push(["gm", s.vs, k, s.vs, "_gnd", vdh / (HS.r * K.vs)]); }
          else if (w === "l") { out.push(["g", k, r, 1 / LS.r]); if (vdl && K.vs > 0.5) out.push(["gm", k, r, s.vs, "_gnd", vdl / (LS.r * K.vs)]); }
          else if (w === "c") out.push(["g", k, "_gnd", 1 / RC]);
          else out.push(["g", k, "_gnd", 1e-7]);
        });
        // what it takes from its supplies (asleep: its sleep current)
        if (has(s.vs) && K.vs > 0.5) out.push(["g", s.vs, "_gnd", (K.sleep ? s.isleep || 1e-9 : s.iq || 1e-9) / K.vs]);
        if (s.vlog && has(s.vlog) && K.vl > 0.5) out.push(["g", s.vlog, "_gnd", (K.sleep ? s.isleep || 1e-9 : s.iqLog || 1e-9) / K.vl]);
        // nFAULT and the VNH's DIAG pins pulled low on a fault
        if (s.fault && has(s.fault) && K.fault) out.push(["g", s.fault, "_gnd", 1 / 50]);
        if (s.latch) [["OUTA", "ENA"], ["OUTB", "ENB"]].forEach(([o, e]) => { if (K.latch[o] && has(e)) out.push(["g", e, "_gnd", 1 / 100]); });
        // the current sense: a current into the CS / IS pin in proportion to the upper switch's (its voltage across it);
        // the BTS's IS reports a fault with 4.5 mA
        if (s.cs && has(s.cs) && has("REF")) {
          if (lg === "bts" && K.fault) out.push(["gm", s.cs, "_gnd", "REF", "_gnd", s.ifault]);
          else if (K.cs && has(K.cs)) out.push(["gm", s.cs, "_gnd", s.vs, K.cs, 1 / (HS.r * s.k)]);
        }
        // the ILIM pin's reference current (its resistor's voltage sets the trip point); the L6203's own 13.5 V on VREF
        if (s.chop === "ilim" && has("ILIM") && has("REF")) out.push(["gm", "ILIM", "_gnd", "REF", "_gnd", IREF]);
        if (has("VREF") && has("REF")) { out.push(["g", "VREF", "_gnd", 1 / 100]); if (K.vref > 0) out.push(["gm", "VREF", "_gnd", "REF", "_gnd", K.vref / 100]); }
        return out;
      };
      d.state = () => {
        const br = BR.map(b => {
          const os = b.outs.map(k => K.o[k]), i = Math.max(...b.outs.map(k => Math.abs(st.i[k] || 0))), pk = Math.max(...b.outs.map(k => st.peak[k] || 0));
          const en = b.ins.find(k => /^(EN|PWM|INH|ENA)/.test(k)), duty = en && st.tot > 0 ? (st.hi[en] || 0) / st.tot : null, pwm = !!(en && (st.edges[en] || 0) > 3);
          const m = st.why ? "off" : os.length === 1 ? (os[0] === "h" ? "high" : os[0] === "l" ? "low" : "off") : os[0] === "h" && os[1] === "l" ? "forward" : os[0] === "l" && os[1] === "h" ? "reverse"
            : os[0] === os[1] && os[0] !== "z" && os[0] !== "c" ? "brake" : os.every(x => x === "z" || x === "c") ? "coast" : "half";
          return { outs: b.outs, o: os, mode: m, i, peak: pk, duty, pwm, en };
        });
        return { on: !st.why, why: st.why, vs: st.vs, vl: st.vl, sleep: K.sleep, fault: st.fault || K.fault, bridges: br, pd: st.pd, tj: 25 + st.pd * (s.rth || 0), chops: st.chops, trips: st.trips, itrip: st.itrip, cs: st.cs, ov: !!st.ovl };
      };
    }


    // ---- a brushless DC motor (three phases in star, trapezoidal back-EMF, Hall sensors) ----
    // In the circuit each phase is its inductance and resistance from its terminal to the star point N; the rotor's
    // speed is the voltage of node W (rad/s) across a capacitor of the rotor's inertia. This model stamps what
    // depends on where the rotor is: each phase's back-EMF (ke · f(θ) · ω, as a current e/R beside its resistance),
    // and the torque into W (ke · f(θ) · i of each phase), with f the trapezoid (flat ±1 for 120°, 60° from one to
    // the other) at the electrical angle θ, which it integrates from W. f is updated every 7.5° on its slopes.
    // The Hall sensors (open collector to H−) are low for half of each electrical turn, 120° apart: sensor U from
    // where phase U's back-EMF reaches its positive flat (30° past its zero crossing), so the classic six steps
    // (phase k high while its sensor is low and the next one's is not, low the other way round) follow the flats.
    //   opt: ke (V per rad/s, a phase), r (Ω a phase), pp (pole pairs), hall
    function bldc() {
      const ke = +opt.ke || 0.01, R = +opt.r || 1, pp = +opt.pp || 4, Q = 7.5;
      const K = d.keep || (d.keep = { f: [0, -1, 1], h: [1, 0, 1] });
      const fresh = () => ({ th: 0, w: 0, tLast: null, i: [0, 0, 0], peak: 0, turns: 0, said: {}, hz: 0, edges: 0 });
      st = K.st || (K.st = fresh());
      const trap = x => { x = ((x % 360) + 360) % 360; return x < 30 ? x / 30 : x < 150 ? 1 : x < 210 ? 1 - (x - 150) / 30 : x < 330 ? -1 : -1 + (x - 330) / 30; };
      // the shape on its slopes in steps of Q (the middle of each step)
      const fq = x => { x = ((x % 360) + 360) % 360; const k = Math.floor(x / Q); return trap(k * Q + Q / 2); };
      const A = ["aU", "aV", "aW"];
      const update = () => {
        const x = st.th * 180 / Math.PI;
        const f = [0, 1, 2].map(k => fq(x - 120 * k)), h = [0, 1, 2].map(k => ((((x - 120 * k - 30) % 360) + 360) % 360) < 180 ? 1 : 0);
        let ch = false;
        f.forEach((v, k) => { if (v !== K.f[k]) { K.f[k] = v; ch = true; } });
        h.forEach((v, k) => { if (v !== K.h[k]) { K.h[k] = v; ch = true; st.edges++; } });
        if (ch) changed();
      };
      d.onSample = t => {
        if (st.tLast !== null && t < st.tLast - 1e-12) Object.assign(st, fresh());
        if (!d.warnings.length) st.said = {};
        const v = k => { const u = V && has(k) ? V(k) : undefined; return u === undefined ? 0 : u; };
        const w = v("Wm"), dt = st.tLast === null ? 0 : t - st.tLast; st.tLast = t;
        if (dt > 0) st.th += pp * (st.w + w) / 2 * dt;
        st.w = w;
        update();
        if (!d.virtual) {
          [0, 1, 2].forEach(k => { st.i[k] = (v(A[k]) - v("N") - ke * K.f[k] * w) / R; });
          const pk = Math.max(...st.i.map(Math.abs)); if (pk > st.peak) st.peak = pk;
          if (opt.imax && pk > 1.5 * opt.imax && !st.said.i && t > 1e-3) { st.said.i = true; warn(`a phase carries ${pk.toFixed(1)} A, over 1.5 times its rated ${opt.imax} A: limit the driver's current`); }
          if (opt.hall && has("H+")) { const vh = v("H+") - v("H-"); if (vh > 0.5 && vh < 3.5 && !st.said.h) { st.said.h = true; warn(`its Hall sensors have ${vh.toFixed(1)} V: they want 4.5–24 V (5 V from the driver or the board)`); } }
        }
      };
      // (the next change: the next step on a slope, or the next Hall edge, at the speed now)
      d.wake = () => {
        if (st.tLast === null || Math.abs(st.w) < 1e-3) return Infinity;
        const x = st.th * 180 / Math.PI, nx = st.w > 0 ? (Math.floor(x / Q + 1e-9) + 1) * Q : (Math.ceil(x / Q - 1e-9) - 1) * Q;
        return st.tLast + Math.abs(nx - x) * Math.PI / 180 / (pp * Math.abs(st.w)) + 1e-9;
      };
      d.stamps = () => {
        const o = [];
        [0, 1, 2].forEach(k => {
          const f = K.f[k]; if (!f) return;
          o.push(["gm", A[k], "N", "Wm", "_gnd", ke * f / R]);
          o.push(["gm", "Wm", "_gnd", A[k], "N", ke * f / R]);
          o.push(["gm", "Wm", "_gnd", "Wm", "_gnd", -ke * ke * f * f / R]);
        });
        if (opt.hall) ["HU", "HV", "HW"].forEach((k, j) => { if (has(k) && has("H-")) o.push(["g", k, "H-", has("H+") && (V ? (V("H+") || 0) - (V("H-") || 0) : 0) > 3.5 && K.h[j] ? 1 / 50 : 1e-9]); });
        return o;
      };
      d.state = () => ({ rpm: st.w * 30 / Math.PI, angle: st.th / pp * 180 / Math.PI, turns: st.th / pp / (2 * Math.PI), i: st.i.slice(), peak: st.peak, hall: K.h.slice(), edges: st.edges, eHz: Math.abs(st.w) * pp / (2 * Math.PI) });
    }

    // ---- a small AC motor (shaded-pole, capacitor-run, synchronous) ----
    // Each winding is its resistance, then its magnetising inductance to the common, and beside that inductance the
    // rotor's share: a conductance g(s) = R2·s / (R2² + (s·X2)²) (the rotor branch R2/s + jX2 seen as a conductance),
    // which this model stamps at the slip s the rotor has. The torque is the power that conductance takes, over the
    // field's synchronous speed, times how much of the field turns: for two windings that is measured from their
    // fluxes (a capacitor in the auxiliary winding's lead makes it turn; without one it only pulses and the motor
    // hums at its stalled current); a shaded-pole motor's shading rings turn a fixed share of it. A synchronous motor
    // (its rotor a permanent magnet) locks to the field's speed when it can pull its load in.
    //   opt: f (Hz, rated), pp (pole pairs), r2, x2 (rotor branch, Ω), j (inertia as a time: s to synchronous speed
    //        at rated torque), tr (rated torque at the shaft, N·m), shade (share of a turning field, one winding),
    //        sync, load (share of rated torque), two (two windings), ratio (gearbox)
    function acmotor() {
      const f0 = +opt.f || 50, pp = +opt.pp || 1, r2 = +opt.r2 || 100, x2 = +opt.x2 || 50, tr = +opt.tr || 0.01, ratio = +opt.ratio || 1;
      const K = d.keep || (d.keep = { g: [0, 0] });
      const fresh = () => ({ w: 0, ang: 0, tLast: null, lm: 0, la: 0, cross: 0, sq: 0, pm: 0, pa: 0, eta: 0, s: 1, said: {}, im: 0, ia: 0, irms: 0, i2: 0, locked: false, hum: 0, f: f0, lastZ: null, per: 0, vrms2: 0 });
      st = K.st || (K.st = fresh());
      const ws = () => 2 * Math.PI * (st.f || f0) / pp;
      const gOf = s => { const a = Math.abs(s); return r2 * a / (r2 * r2 + a * a * x2 * x2); };
      const J = tr / ratio * (+opt.j || 0.3) / (2 * Math.PI * f0 / pp);   // (at the motor's shaft) up to synchronous speed in about opt.j seconds at rated torque
      d.onSample = t => {
        if (st.tLast !== null && t < st.tLast - 1e-12) Object.assign(st, fresh());
        if (!d.warnings.length) st.said = {};
        const v = k => { const u = V && has(k) ? V(k) : undefined; return u === undefined ? 0 : u; };
        const dt = st.tLast === null ? 0 : t - st.tLast; st.tLast = t;
        const vm = v("xM") - v("C"), va = opt.two ? v("xA") - v("C") : 0;
        if (dt > 0) {
          // fluxes (high-passed over 0.2 s: no drift), the field's turning share over about two cycles
          const hp = Math.exp(-dt / 0.2), a = 1 - Math.exp(-dt / (2 / f0));
          const lm0 = st.lm, la0 = st.la;
          st.lm = st.lm * hp + vm * dt; st.la = st.la * hp + va * dt;
          const cr = st.lm * (st.la - la0) / dt - st.la * (st.lm - lm0) / dt, sq = st.lm * st.lm + st.la * st.la;
          st.cross += (cr - st.cross) * a; st.sq += (sq - st.sq) * a;
          st.pm += (K.g[0] * vm * vm - st.pm) * a; st.pa += (K.g[1] * va * va - st.pa) * a;
          st.vrms2 += (vm * vm - st.vrms2) * a;
          // the supply's frequency from the zero crossings of the main winding's voltage
          if (st.lastV !== undefined && st.lastV < 0 && vm >= 0) { if (st.lastZ !== null) { const per = t - st.lastZ; if (per > 1 / 500 && per < 1 / 5) st.f = 1 / per; } st.lastZ = t; }
          st.lastV = vm;
          // (two windings: the share of the field that turns, from M toward A; one: its shading's share, and once it
          // runs the single winding's own pull grows with the speed, as an induction motor's backward field fades)
          const sh = opt.shade || 0, eta = opt.two ? (st.sq > 1e-12 ? -Math.max(-1, Math.min(1, st.cross / (2 * Math.PI * st.f * st.sq))) : 0)
            : (Math.sqrt(st.vrms2) > 1 ? (st.w >= 0 ? 1 : -1) * (opt.sync ? sh : sh + (1 - sh) * Math.min(1, Math.abs(st.w) / ws())) : 0);
          st.eta = eta;
          const W = ws(), pg = st.pm + st.pa, T = eta * pg / W * (st.s < 0 ? -1 : 1), tl = (+opt.load || 0) * tr / ratio * (opt.fan ? Math.sign(st.w) * (st.w / (opt.wr || W)) ** 2 : Math.tanh(st.w / (0.02 * W))), tf = 0.05 * tr / ratio * st.w / W;
          if (opt.sync) {
            // a magnet rotor: pulled into step when the field's torque can bring the load along, else it only buzzes
            const can = Math.abs(eta) * pg / W > 0.6 * Math.abs(tl) + 0.02 * tr / ratio && Math.sqrt(st.vrms2) > 0.5 * (+opt.v || 0);
            const target = can ? Math.sign(eta || 1) * W : 0;
            st.w += (target - st.w) * (1 - Math.exp(-dt / (+opt.j || 0.05)));
            st.locked = can && Math.abs(st.w - target) < 0.02 * W;
          } else {
            st.w += (T - tl - tf) / J * dt;
            if (Math.abs(st.w) > 1.02 * W) st.w = Math.sign(st.w) * 1.02 * W;
          }
          st.ang += st.w * dt;
          st.hum = Math.abs(eta) < 0.05 && Math.sqrt(st.vrms2) > 0.5 * (+opt.v || 0) && Math.abs(st.w) < 0.05 * W ? st.hum + dt : 0;
        }
        const s = opt.sync ? null : 1 - Math.abs(st.w) / ws();
        st.s = s === null ? 0 : s;
        const g = opt.sync ? [+opt.gs || 0, opt.two ? +opt.gs || 0 : 0] : [gOf(st.s), opt.two ? gOf(st.s) : 0];
        let ch = false;
        // (changed by more than 2 % of itself or of its value at 5 % slip: near synchronous speed it barely moves)
        const gRef = opt.sync ? 0 : gOf(0.05);
        g.forEach((x, k) => { if (Math.abs(x - K.g[k]) > 0.02 * Math.max(K.g[k], gRef, 1e-12)) { K.g[k] = x; ch = true; } });
        if (ch) changed();
        if (!d.virtual) {
          st.im = (v(opt.two ? "M" : "1") - v("xM")) / (+opt.r1 || 1);
          if (dt > 0) st.i2 += (st.im * st.im - st.i2) * (1 - Math.exp(-dt / (2 / f0)));
          st.irms = Math.sqrt(st.i2);
          if (st.hum > 0.3 && !st.said.hum) { st.said.hum = true; warn(opt.two ? "it hums and does not start: its field only pulses. The capacitor between M and A (with the line on C and M) makes the auxiliary winding's current lead and the field turn" : "it hums and does not start"); }
          const vr = Math.sqrt(st.vrms2);
          if (vr > 1.15 * (+opt.v || 1e9) && !st.said.v && t > 0.1) { st.said.v = true; warn(`its winding has ${vr.toFixed(0)} V rms across it: it is made for ${opt.v} V`); }
          if (opt.f && Math.abs(st.f - f0) > 0.15 * f0 && !st.said.f && t > 0.2) { st.said.f = true; warn(`the supply is ${st.f.toFixed(0)} Hz and it is made for ${f0} Hz: ${opt.sync ? "it turns at a speed in step with the supply's frequency" : "its speed and current change with it"}`); }
        }
      };
      d.stamps = () => {
        const o = [];
        if (K.g[0] > 0 && has("xM") && has("C")) o.push(["g", "xM", "C", K.g[0]]);
        if (opt.two && K.g[1] > 0 && has("xA") && has("C")) o.push(["g", "xA", "C", K.g[1]]);
        return o;
      };
      d.state = () => ({ rpm: st.w / ratio * 30 / Math.PI, angle: st.ang / ratio * 180 / Math.PI, turns: st.ang / ratio / (2 * Math.PI), slip: st.s, sync: (st.f || f0) * 60 / pp / ratio, eta: st.eta, irms: st.irms, locked: st.locked, f: st.f, vrms: Math.sqrt(st.vrms2), pin: st.pm + st.pa });
    }

    // ---- a solenoid (push-pull, open frame): the plunger pulled in while the coil's current holds it ----
    //   opt: r (Ω), ipull (A that pulls it in against its spring), irel (A under which it lets go), tin, tout (s to travel)
    function solenoid() {
      const R = +opt.r || 10, ip = +opt.ipull || 0.5, ir = +opt.irel || 0.15, tin = +opt.tin || 0.02, tout = +opt.tout || 0.03;
      const fresh = () => ({ pos: 0, tLast: null, i: 0, peak: 0, ins: 0, said: {}, hot: 0 });
      const K = d.keep || (d.keep = {});
      st = K.st || (K.st = fresh());
      d.onSample = t => {
        if (st.tLast !== null && t < st.tLast - 1e-12) Object.assign(st, fresh());
        if (!d.warnings.length) st.said = {};
        const v = k => { const u = V && has(k) ? V(k) : undefined; return u === undefined ? 0 : u; };
        const dt = st.tLast === null ? 0 : t - st.tLast; st.tLast = t;
        st.i = (v("1") - v("x")) / R;
        const a = Math.abs(st.i); if (a > st.peak) st.peak = a;
        if (dt > 0) {
          const was = st.pos;
          if (a >= ip || (st.pos > 0.5 && a > ir)) st.pos = Math.min(1, st.pos + dt / tin); else if (a < ir || st.pos < 1) st.pos = a < ir ? Math.max(0, st.pos - dt / tout) : st.pos;
          if (was < 1 && st.pos >= 1) st.ins++;
          // its duty: a 100 % rated coil may stay on, else it heats (here: over a minute at the full current)
          st.hot = Math.max(0, st.hot + dt * ((a / ip) * (a / ip) - (opt.duty || 1)) / 60);
          if (st.hot > 1 && !st.said.hot) { st.said.hot = true; warn(`it has been on for long at ${a.toFixed(2)} A: it is rated for ${Math.round((opt.duty || 1) * 100)} % of the time, so it overheats. Drop its current once it has pulled in (a PWM hold, or a resistor in series)`); }
        }
      };
      d.state = () => ({ pos: st.pos, i: st.i, peak: st.peak, pulls: st.ins, held: st.pos >= 1 });
    }

    // ---- a PC fan (its brushless motor and the driver chip inside it) ----
    // Its speed follows its supply above the voltage it starts at, and with a fourth wire the duty of the PWM
    // signal there (the fan pulls PWM up itself: left open it runs at full speed); it comes up to speed with its
    // time constant. What it takes from its supply grows with its speed (the air it moves) and is highest while
    // it speeds up (its driver's current limit). The tach output (open collector) goes low twice a turn.
    //   opt: v (rated V), i (A at full speed), rpm (at v), min (turns a minute at the lowest PWM), vstart (V it
    //        starts at), tm (s), stop0 (stops at 0 % PWM), tach (has a tach wire), pwm (has a PWM wire)
    function fan() {
      const v0 = +opt.v || 12, i0 = +opt.i || 0.1, rpm0 = +opt.rpm || 2000, rmin = +opt.min || 0.2 * rpm0, vs = +opt.vstart || 0.4 * v0, tm = +opt.tm || 1;
      const K = d.keep || (d.keep = { low: false, g: 0 });
      const fresh = () => ({ rpm: 0, ang: 0, tLast: null, v: 0, i: 0, peak: 0, duty: 1, hi: 0, tot: 0, lvl: 1, edges: 0, pulses: 0, run: false, said: {}, target: 0, pwmSeen: false });
      st = K.st || (K.st = fresh());
      const target = v => {
        if (v < (st.run ? 0.75 * vs : vs)) return 0;
        // above where it starts its speed rises nearly in step with the voltage
        const f = Math.min(1.25, (v - 0.6 * vs) / (v0 - 0.6 * vs));
        if (!opt.pwm || !st.pwmSeen) return rpm0 * f;
        const dd = st.duty;
        if (dd < 0.05 && opt.stop0) return 0;
        return f * (dd <= 0.2 ? rmin : rmin + (rpm0 - rmin) * (dd - 0.2) / 0.8);
      };
      const draw = (v, rpm, acc) => {
        // the driver's few milliamps, the air's load (as the square of the speed), more while it speeds up
        const x = rpm / rpm0, run = i0 * (0.08 + 0.92 * x * x) * Math.max(0.3, v / v0);
        return v < 1 ? 0 : acc ? Math.max(run, 1.4 * i0 * Math.min(1, v / v0)) : run;
      };
      d.onSample = t => {
        if (st.tLast !== null && t < st.tLast - 1e-12) Object.assign(st, fresh());
        if (!d.warnings.length) st.said = {};
        const vv = k => { const u = V && has(k) ? V(k) : undefined; return u === undefined ? 0 : u; };
        const v = vv("V+") - vv("GND"), dt = st.tLast === null ? 0 : t - st.tLast;
        st.tLast = t; st.v = v;
        if (opt.pwm && has("PWM")) {
          const lvl = vv("PWM") - vv("GND") > 1.6 ? 1 : vv("PWM") - vv("GND") < 0.8 ? 0 : st.lvl;
          // (the duty: averaged over 20 ms, each stretch at the level it had; a steady level counts at once)
          if (dt > 0) { const a = 1 - Math.exp(-dt / 0.02); st.duty += (st.lvl - st.duty) * a; }
          if (lvl !== st.lvl) { st.edges++; if (st.edges > 4) st.pwmSeen = true; }
          st.lvl = lvl;
          if (!st.pwmSeen) st.duty = lvl;
          if (!st.pwmSeen && lvl === 0) st.pwmSeen = true;
        }
        const want = target(v); st.target = want;
        const acc = want > st.rpm + 0.02 * rpm0;
        if (dt > 0) {
          const a = 1 - Math.exp(-dt / tm), was = st.rpm;
          st.rpm += (want - st.rpm) * a;
          st.ang += (was + st.rpm) / 2 / 60 * dt * 360;
          st.run = st.rpm > 0.1 * rmin;
        }
        // the tach: low for the first and third quarter of each turn (two pulses a turn)
        if (opt.tach) {
          const q = Math.floor(st.ang / 90), low = st.rpm > 1 && (q & 1) === 0;
          if (low !== K.low) { K.low = low; if (low) st.pulses++; changed(); }
        }
        if (!d.virtual) {
          st.i = draw(v, st.rpm, acc);
          if (st.i > st.peak) st.peak = st.i;
          const g = v > 0.5 ? st.i / v : 0;
          if (Math.abs(g - K.g) > 0.01 * K.g + 1e-7) { K.g = g; changed(); }
          if (v > 1.2 * v0 + 0.3 && !st.said.over) { st.said.over = true; warn(`it has ${v.toFixed(1)} V across it: it is a ${v0} V fan`); }
          if (v < -0.5 && !st.said.rev) { st.said.rev = true; warn("its supply is the wrong way round: a fan's driver does not run backwards (and may be damaged)"); }
          if (v > 0.5 && v < vs && st.rpm < 1 && t > 0.2 && !st.said.low) { st.said.low = true; warn(`${v.toFixed(1)} V is under the ${vs} V it starts at: it stands still`); }
        }
      };
      // (the next tach edge: a quarter of a turn on from where it is)
      d.wake = () => { if (!opt.tach || st.rpm < 1 || st.tLast === null) return Infinity; const left = 90 - (st.ang % 90); return st.tLast + left / (st.rpm / 60 * 360) + 1e-9; };
      d.stamps = () => {
        const o = [];
        if (has("V+") && has("GND") && K.g > 0) o.push(["g", "V+", "GND", K.g]);
        if (opt.tach && has("TACH") && has("GND")) o.push(["g", "TACH", "GND", K.low ? 1 / 50 : 1e-9]);
        return o;
      };
      d.state = () => ({ rpm: st.rpm, target: st.target, angle: st.ang, v: st.v, i: st.i, peak: st.peak, duty: opt.pwm && st.pwmSeen ? st.duty : null, pulses: st.pulses, hz: st.rpm / 30, low: K.low });
    }


    // ---- a sensorless three-phase BLDC driver (DRV10983; TI SLVSCP6H) ----
    // Its outputs U, V, W are each a source behind one switch's on-resistance (0.125 Ω: 0.25 Ω high + low), at the
    // sine-with-third-harmonic voltages of a 180° drive: the line-to-line voltage is a sine of peak U (U = VCC at 100 %),
    // one phase at a time held at ground. Where the drive stands in its turn (θ) comes from its start sequence:
    // align (or, for IPD, a short align: the inductive position sense is not simulated), then open loop (the angle
    // turned at A1·t + A2·t²/2 Hz with OpenLCurr through the motor), then closed loop: the back-EMF estimated from the
    // outputs' voltages less Rm × their currents (the chip measures its currents; here they are its sources' currents),
    // its angle by a Clarke transform, the drive put at that angle plus the advance time. The speed command (SPEED
    // analogue or PWM, or SpdCtrl over I²C) sets U, held under the acceleration current limit (Rm, Kt as programmed)
    // and ramped at ClsLpAccel. Also: the lock detects (current, abnormal speed, open-loop stuck, closed-loop stuck,
    // no motor) with their 5 s retry, overcurrent, UVLO, thermal shutdown, standby, FG, the regulators (averaged),
    // the I²C registers 0x00–0x03, 0x10–0x1E and the EEPROM image 0x20–0x2B.
    //   opt.ee: the 12 EEPROM bytes 0x20…0x2B; opt.linear: the regulator in linear mode (a resistor on SW)
    function drv10983() {
      const ESC = opt.esc || null, RDS = ESC ? ESC.rds : 0.125, G = 1 / RDS, RTH = ESC ? ESC.rth : 36.1, OC = ESC ? ESC.oc : 3.5, GREG = ESC ? 20 : 2, EE0 = [0x4a, 0x4e, 0x2a, 0x00, 0x98, 0xe4, 0x7a, 0xf4, 0x69, 0xb9, 0xad, 0x0c];
      const ee = (Array.isArray(opt.ee) && opt.ee.length === 12 ? opt.ee : EE0).map(x => x & 255);
      const K = d.keep || (d.keep = { v: [0, 0, 0], on: false, fg: 1, g: 0, vreg: 0, v33: 0, v18: 0 });
      const OUT = ["U", "V", "W"], TW = 2 * Math.PI / 3, S3 = Math.sqrt(3);
      const reg = new Array(0x30).fill(0);
      const fresh = () => ({ phase: "wait", tPh: 0, th: 0, fol: 0, U: 0, f: 0, thE: null, e: 0, i: [0, 0, 0], ipk: 0, cmd: 0, vcc: 0, lockUntil: 0, fault: 0, status: 0, tLast: null,
        tLow: null, tHigh: null, duty: 0, pwmSeen: false, stby: false, tZero: null, slowT: null, overT: null, pd: 0, tj: 25, hot: false, uvlo: true, next: Infinity, said: {}, ktc: 0, handT: null, ocT: null, fgEdges: 0, fgCnt: 0, dir: 1 });
      st = fresh();
      for (let k = 0; k < 12; k++) reg[0x20 + k] = ee[k];
      const eeprom = ee.slice();
      let ptr = 0, prog = 0, spd8 = 0;
      // the EEPROM image, decoded
      const P = () => (ESC ? Object.assign(P0(), ESC.p) : P0());
      const P0 = () => {
        const r = k => reg[0x20 + k], code = (b, w) => (b & 15) << ((b >> 4) & 7) ;
        return {
          rm: code(r(0) & 0x7f) * 0.00967, kt: code(r(1) & 0x7f) / 1090, tadv: 2.5e-6 * code(r(2) & 0x7f), advMd: !!(r(2) & 0x80),
          isd: !!(r(3) & 8), iol: [0.2, 0.4, 0.8, 1.6][r(4) >> 6], olRate: [6, 3, 1.5, 0.7, 0.34, 0.16, 0.07, 0.023][(r(4) >> 3) & 7], brake: [0, 2.7, 1.3, 0.67, 0.33, 0.16, 0.08, 0.04][r(4) & 7],
          a2: [57, 29, 14, 6.9, 3.3, 1.6, 0.66, 0.22][(r(5) >> 3) & 7], a1: [76, 38, 19, 9.2, 4.5, 2.1, 0.9, 0.3][r(5) & 7],
          thr: (n => (n & 16 ? ((n & 15) + 1) * 12.8 : (n & 15) * 0.8))(r(6) >> 3), align: [5.3, 2.7, 1.3, 0.67, 0.33, 0.16, 0.08, 0.04][r(6) & 7],
          lockEn: ((r(7) >> 4) & 15) | (r(10) & 8 ? 16 : 0) | (r(9) & 0x80 ? 32 : 0), avs: !!(r(7) & 4),
          swi: (r(8) >> 4) * 0.2, hwi: (((r(8) >> 1) & 7) + 1) * 0.4, clRate: [Infinity, 48, 48, 0.77, 0.37, 0.19, 0.091, 0.045][(r(9) >> 4) & 7],
          ipd: (r(10) >> 4) !== 0, ipdClk: [12, 24, 47, 95][r(10) & 3], vreg: r(10) & 4 ? 3.3 : 5, fgol: r(11) >> 6, fgcyc: (r(11) >> 4) & 3, pwm: !!(r(11) & 2), olOnly: !!(r(11) & 1)
        };
      };
      let p = P();
      const v = k => { const u = V && has(k) ? V(k) : undefined; return u === undefined ? 0 : u; };
      const lock = (bit, t, why) => {
        st.fault |= 1 << bit;
        // (FaultCode shows it even when that detect is off; only an enabled one stops the motor)
        if (!(p.lockEn & (1 << bit))) return;
        st.phase = "lock"; st.tPh = t; st.lockUntil = t + 5; st.status |= 0x10; st.why = why;
      };
      const start = t => { st.phase = p.brake ? "brake" : "align"; st.tPh = t; st.fault = 0; st.status &= ~0x10; st.why = ""; st.U = 0; st.fol = 0; st.thE = null; st.f = 0; st.ipk = 0; st.handT = null; st.slowT = null; st.overT = null; };
      // the drive at angle th and line-to-line peak U: each phase's voltage, the lowest at ground
      const volts = (th, U) => { const a = OUT.map((x, k) => U / S3 * Math.sin(th - k * TW * st.dir)); const lo = Math.min(...a); return a.map(x => x - lo); };
      d.onSample = (t, now) => {
        if (st.tLast !== null && t < st.tLast - 1e-12) { st = fresh(); p = P(); }
        if (!d.warnings.length) st.said = {};
        const dt = st.tLast === null ? 0 : Math.max(0, t - st.tLast); st.tLast = t;
        const vcc = Math.max(0, d.vddNow || 0); st.vcc = vcc;
        // the currents its outputs gave at the last solution (its own sources: what it measures)
        // (with the source voltages that solution was made with: the stamps' own)
        const vs0 = K.vs || [0, 0, 0];
        if (!d.virtual) OUT.forEach((k, j) => { st.i[j] = K.onS && has(k) ? (vs0[j] - v(k)) * G : 0; });
        const ipk = Math.max(...st.i.map(Math.abs)); if (ipk > st.ipk) st.ipk = ipk;
        // supply: UVLO 7.1 / 7.4 V
        const UV = ESC ? ESC.uv : 7.1;
        if (st.uvlo && vcc >= UV + 0.3) { st.uvlo = false; st.phase = "wait"; st.tPh = t; }
        else if (!st.uvlo && vcc < UV) { st.uvlo = true; }
        // the speed command: I²C (OverRide), SPEED as a voltage, or as a PWM duty
        const ov = !!(reg[1] & 0x80);
        let cmd;
        if (ESC) {
          // the throttle: the servo pulse's width, 1.06 ms (none) to 1.86 ms (full), 50–490 Hz; armed after 0.3 s at zero
          // throttle; no pulse for 0.25 s stops the motor and disarms it (it wants zero throttle again)
          const lvl = now.SPEED ? 1 : 0;
          if (d.prev.SPEED !== undefined && lvl !== (d.prev.SPEED ? 1 : 0)) {
            if (lvl) st.tHigh = t;
            else if (st.tHigh !== null) { const w = t - st.tHigh; if (w > 0.5e-3 && w < 2.6e-3) { st.pw = w; st.tPulse = t; } }
          }
          if (st.tPulse === undefined || st.tPulse === null || t - st.tPulse > 0.25) { st.pw = null; st.armed = false; st.armT = null; }
          const thr = st.pw == null ? 0 : Math.min(1, Math.max(0, (st.pw - 1.06e-3) / 0.8e-3));
          if (!st.armed) { if (st.pw != null && thr <= 0) { if (st.armT == null) st.armT = t; else if (t - st.armT >= 0.3) st.armed = true; } else st.armT = null; }
          if (st.pw != null && st.pw > 2.1e-3 && !st.said.pw) { st.said.pw = true; warn(`its throttle pulse is ${(st.pw * 1e3).toFixed(2)} ms: it wants 1 to 2 ms (1.06 ms none, 1.86 ms full)`); }
          st.thr = thr; cmd = st.armed ? thr : 0;
        } else if (ov) cmd = (((reg[1] & 1) << 8) | reg[0]) / 511;
        else if (p.pwm) {
          const lvl = now.SPEED ? 1 : 0;
          if (d.prev.SPEED !== undefined && lvl !== (d.prev.SPEED ? 1 : 0)) { if (lvl) { if (st.tHigh !== null && st.tLow !== null && st.tLow > st.tHigh) { st.duty = (st.tLow - st.tHigh) / (t - st.tHigh); st.pwmSeen = true; } st.tHigh = t; } else st.tLow = t; }
          // held low (or high) for 60 ms: 0 % (or 100 %)
          const last = lvl ? st.tHigh : st.tLow;
          if (last === null || t - last > 0.06) st.duty = lvl;
          cmd = st.duty;
        } else {
          const vs = v("SPEED");
          if (vs > 4.05 && !st.said.sp) { st.said.sp = true; warn(`SPEED is at ${vs.toFixed(1)} V, over its 4 V absolute maximum: it wants 0 to 3.3 V (V3P3 is its full scale)`); }
          cmd = vs < 0.1 ? 0 : Math.min(1, (vs - 0.1) / (0.9 * (K.v33 || 3.2) - 0.1));
        }
        st.cmd = cmd;
        // standby: no command for 5 ms (analogue) or 60 ms (PWM, I²C); out of it after 700 ms (analogue) or 55 ms
        if (cmd <= 0) { if (st.tZero === null) st.tZero = t; if (!st.stby && t - st.tZero >= (p.pwm || ov || ESC ? 0.06 : 0.005)) { st.stby = true; st.status |= 0x40; } }
        else { st.tZero = null; }
        const dir = now.DIR ? -1 : 1;
        if (st.dirWas !== undefined && dir !== st.dirWas && st.phase !== "wait") start(t);
        st.dirWas = dir; st.dir = dir;
        // the junction: its switches' losses and its own supply, 36.1 °C/W
        const pd = st.i.reduce((s, i) => s + i * i * RDS, 0) + vcc * (opt.linear ? 11e-3 : 3.5e-3);
        st.pd += (pd - st.pd) * Math.min(1, dt / 0.5); st.tj = 25 + st.pd * RTH;
        if (!st.hot && st.tj > 150) { st.hot = true; st.status |= 0x80; } else if (st.hot && st.tj < 140) { st.hot = false; st.status &= ~0x80; }
        // the start sequence and the drive
        let U = 0, th = st.th, run = false;
        const elapsed = t - st.tPh;
        // the back-EMF from the outputs (Clarke): α = E sin θe, β = −E cos θe; its angle, its speed
        const eo = OUT.map((k, j) => v(k) - p.rm * st.i[j]);
        const al = (2 * eo[0] - eo[1] - eo[2]) / 3, be = (eo[1] - eo[2]) / S3 * st.dir;
        const thE = Math.atan2(al, -be);
        if (K.on) {
          st.e += (Math.hypot(al, be) * S3 - st.e) * Math.min(1, dt / 0.01);
          // (a phase-locked loop on it: the back-EMF turned into the loop's own frame and smoothed there over 2 ms, so the
          // inductive spikes after each drive step weigh nothing; the loop's angle moves on smoothly at its speed)
          if (st.thE === null) { st.thd = thE; st.fe = st.phase === "open" ? st.fol : 0; st.ps = 0; st.pc = 1; }
          else if (dt > 0) {
            // (less the motor's inductive drop jωL·i, the inductance taken as tSETTING × Rm: the advance setting is L/R)
            const sd = Math.sin(st.thd), cd = Math.cos(st.thd), w = Math.min(1, dt / 2e-3), wl = 2 * Math.PI * st.fe * p.tadv * p.rm;
            const ia = (2 * st.i[0] - st.i[1] - st.i[2]) / 3, ib = (st.i[1] - st.i[2]) / S3 * st.dir;
            const er = -be + wl * ia, ei = al + wl * ib;
            st.ps += (ei * cd - er * sd - st.ps) * w; st.pc += (ei * sd + er * cd - st.pc) * w;
            const ph = Math.atan2(st.ps, st.pc), WN = 2 * Math.PI * 12;
            st.fe += WN * WN / (2 * Math.PI) * ph * dt;
            st.thd += (2 * Math.PI * st.fe + 1.4 * WN * ph) * dt;
            if (st.thd > Math.PI) st.thd -= 2 * Math.PI; else if (st.thd < -Math.PI) st.thd += 2 * Math.PI;
          }
          st.thE = thE;
        } else { st.thE = null; st.e = 0; st.fe = 0; }
        if (st.uvlo || st.hot) { st.why = st.uvlo ? `VCC is ${vcc.toFixed(1)} V: under its ${UV} V lockout` : "it is too hot (150 °C): it waits to cool to 140 °C"; }
        else if (cmd <= 0 && st.phase !== "lock") { st.phase = "wait"; st.tPh = t; st.why = ESC ? (st.pw == null ? "no throttle signal (servo pulses on SIG)" : !st.armed ? "not armed: it arms after 0.3 s at zero throttle (1 ms pulses)" : "throttle at zero") : st.stby ? "standby: SPEED is at zero" : "no speed command"; }
        else if (st.phase === "wait") { const d0 = st.stby ? (p.pwm || ov || ESC ? 0.055 : 0.7) : 0; if (elapsed >= d0) { st.stby = false; st.status &= ~0x40; start(t); } else st.why = "waking from standby"; }
        if (!st.uvlo && !st.hot) {
          if (st.phase === "lock" && t >= st.lockUntil) start(t);
          const el = t - st.tPh;
          if (st.phase === "brake") { if (el >= p.brake) { st.phase = "align"; st.tPh = t; } else { run = true; U = 0; } }
          if (st.phase === "align") {
            // V in, W out at OpenLCurr through two phases (2 Rm), ramped at OpLCurrRt; IPD: a quarter second
            const tA = p.ipd ? 6 / p.ipdClk : p.align;
            th = Math.PI; U = Math.min(2 * p.iol * p.rm, p.olRate * vcc * el); run = true;
            if (el >= tA) { st.phase = "open"; st.tPh = t; st.fol = 0; st.th = Math.PI; }
          }
          if (st.phase === "open") {
            const e2 = t - st.tPh; st.fol = Math.min(Math.max(p.thr, 0.1), p.a1 * e2 + 0.5 * p.a2 * e2 * e2);
            th = st.th + 2 * Math.PI * st.fol * dt; U = Math.min(S3 * p.iol * p.rm + p.kt * st.fol, vcc, 2 * p.iol * p.rm + p.olRate * vcc * e2); run = true;
            if (st.fol >= p.thr && !p.olOnly) {
              // the hand-off: no back-EMF to be found means a rotor that did not follow (Lock4)
              if (st.e < 0.3 * p.kt * st.fol) lock(4, t, "the rotor did not follow the open-loop start (open-loop stuck lock): more OpenLCurr, slower StAccel, or a lighter load");
              else { st.phase = "closed"; st.tPh = t; st.f = st.fol; st.handT = t; }
            }
            if (st.phase === "open") st.U = U;
          }
          if (st.phase === "closed") {
            run = true;
            st.f = st.fe;
            // (mode 1: the advance shrinks with the voltage over the back-EMF, so it is none unloaded)
            const tadv = p.advMd ? p.tadv * Math.max(0, st.U - p.kt * Math.abs(st.f)) / Math.max(st.U, 1e-3) : p.tadv;
            th = st.thd + 2 * Math.PI * st.f * tadv;
            // the amplitude: the command, ramped, under the acceleration current limit, over the back-EMF (AVS)
            const bemf = p.kt * Math.abs(st.f);
            let want = cmd * vcc;
            if (p.swi > 0) want = Math.min(want, S3 * p.swi * p.rm + bemf);
            if (p.avs) want = Math.max(want, Math.min(bemf, vcc));
            const rise = p.clRate * vcc * dt;
            U = want > st.U ? Math.min(want, st.U + rise) : want; U = Math.min(U, vcc);
            // lock detects: abnormal speed (Kt × speed over the drive for 0.3 s), closed-loop stuck (the speed fell
            // under half the hand-off), no motor (under 140 mA after the hand-off)
            if (bemf > U * 1.05 + 0.2) { if (st.overT === null) st.overT = t; else if (t - st.overT > 0.3) lock(1, t, "abnormal speed (the back-EMF Kt × speed over the drive): the motor is out of step"); } else st.overT = null;
            if (Math.abs(st.f) < p.thr / 2) { if (st.slowT === null) st.slowT = t; else if (t - st.slowT > 0.1) lock(5, t, "the motor stopped in closed loop (closed-loop stuck lock): a locked rotor"); } else st.slowT = null;
            if (st.handT !== null && t - st.handT > 0.05) { if (st.ipk < 0.14) lock(3, t, "no motor: under 140 mA in its phases after the hand-off"); st.handT = null; }
          }
          // lock detection current limit (Lock0) and the phase-to-phase overcurrent (3–4 A: off while it lasts)
          if (run && st.phase !== "lock") {
            if (ipk > p.hwi) lock(0, t, ESC ? `a phase took ${ipk.toFixed(1)} A, over its ${p.hwi.toFixed(0)} A burst limit` : `a phase took ${ipk.toFixed(2)} A, over the lock detection current limit HWiLimitThr (${p.hwi.toFixed(1)} A)`);
            if (ipk > OC) { st.status |= 0x20; st.ocT = t; }
          }
          if (st.ocT !== null && t - st.ocT < 1e-3) run = false; else st.ocT = null;
          if (st.phase === "lock") { run = false; st.why = st.why || "locked"; }
          else if (run) st.why = "";
        }
        st.th = th; st.U = run ? U : 0;
        // (the drive moves in steps of 6° and of 1 % of VCC: the circuit is solved again at each, not at every look)
        const QA = Math.PI / 30, thq = Math.round(th / QA) * QA, Uq = Math.round(U / Math.max(0.05, 0.01 * vcc)) * Math.max(0.05, 0.01 * vcc);
        const vv = run ? volts(thq, Math.min(Uq, vcc)) : [0, 0, 0];
        // FG: low for half of each electrical cycle (FGcycle divides it); high while locked or (FGOLsel) in open loop
        const cyc = th / (2 * Math.PI), div = [1, 1.5, 2, 3][p.fgcyc];
        let fg = 1;
        // (with a little hysteresis: the estimated angle wanders a few degrees)
        const half = x => (((Math.floor(x) % 2) + 2) % 2 ? 0 : 1);
        if (run && (st.phase === "closed" || (st.phase === "open" && p.fgol === 0))) { const a = half(cyc / div * 2 - 0.04), b = half(cyc / div * 2 + 0.04); fg = a === b ? a : K.fg; }
        // the regulators: VREG (5 V or 3.3 V), V3P3 under it, V1P8; VCP at VCC + 5 V
        const on = !st.uvlo, vr = on ? Math.min(p.vreg, Math.max(0, vcc - 0.6)) : 0, v33 = on ? Math.min(3.3, Math.max(0, vr - 0.1)) : 0, v18 = on ? Math.min(1.78, v33) : 0;
        // what VCC gives: the motor's power through the switches, the regulator's load, its own current
        const pm = run ? OUT.reduce((s, k, j) => s + Math.max(0, v(k) * st.i[j]) + st.i[j] * st.i[j] * RDS, 0) : 0;
        const ireg = has("VREG") ? Math.max(0, (vr - v("VREG")) * GREG) : 0, preg = opt.linear ? ireg * vcc : ireg * vr / 0.85;
        const g = vcc > 1 ? (pm + preg + vcc * (st.stby ? (opt.linear ? 9e-3 : 3e-3) : opt.linear ? 11e-3 : 3.5e-3)) / (vcc * vcc) : 0;
        let ch = false;
        vv.forEach((x, j) => { if (Math.abs(x - K.v[j]) > 1e-6) { K.v[j] = x; ch = true; } });
        if (run !== K.on) { K.on = run; ch = true; }
        if (fg !== K.fg) { K.fg = fg; ch = true; st.fgEdges++; }
        [["vreg", vr], ["v33", v33], ["v18", v18]].forEach(([k, x]) => { if (Math.abs(x - K[k]) > 1e-3) { K[k] = x; ch = true; } });
        if (Math.abs(g - K.g) > 0.05 * K.g + 1e-6) { K.g = g; ch = true; }
        if (ch) changed();
        // the next look: every 6° of the drive's turn, and often through the timed stages
        const fr = Math.abs(st.phase === "open" ? st.fol : st.f), toNext = fr > 0.5 ? (QA - Math.abs(th - thq + (th >= thq ? -QA / 2 : QA / 2)) + QA / 2) / (2 * Math.PI * fr) : 2e-3;
        st.next = !run && st.phase !== "wait" && st.phase !== "lock" ? Infinity : st.phase === "lock" ? st.lockUntil : st.phase === "wait" ? (st.stby ? st.tPh + 0.7 : Infinity) : t + Math.max(1e-6, Math.min(2e-3, toNext));
        if (st.phase === "wait" && cmd > 0 && st.stby) st.next = t + 5e-3;
        if (vcc > (ESC ? ESC.vmax : 28) + 0.05 && !st.said.vcc) { st.said.vcc = true; warn(ESC ? `the battery is ${vcc.toFixed(1)} V, over its ${ESC.vmax} V rating (${ESC.cells})` : `VCC is ${vcc.toFixed(1)} V, over its 28 V rating (30 V absolute)`); }
        if (st.tj > 125 && !st.said.tj) { st.said.tj = true; warn(ESC ? `its MOSFETs would reach ${Math.round(st.tj)} °C (${st.pd.toFixed(1)} W): it wants air over it, or a bigger ESC` : `its junction would reach ${Math.round(st.tj)} °C (${st.pd.toFixed(2)} W at 36 °C/W): it shuts down at 150 °C`); }
        if (opt.unwired && !st.said.w) { st.said.w = true; opt.unwired.forEach(w => warn(w)); }
      };
      d.wake = () => st.next;
      d.stamps = () => {
        const o = [], on = K.on && st.vcc > 0.1;
        K.vs = on ? K.v.slice() : [0, 0, 0]; K.onS = on;
        OUT.forEach((k, j) => {
          if (!has(k)) return;
          o.push(["g", k, "_gnd", on ? G : 1e-6]);
          if (on && K.v[j] > 1e-4) o.push(["gm", k, "_gnd", "_vdd", "_gnd", K.v[j] / st.vcc * G]);
        });
        if (K.g > 0) o.push(["g", "_vdd", "_gnd", K.g]);
        // the regulators from its 1 V reference node: VREG behind 0.5 Ω, V3P3 and V1P8 behind 1 Ω, VCP behind 1 kΩ over VCC
        if (has("REF")) {
          if (has("VREG")) o.push(["g", "VREG", "_gnd", GREG], ["gm", "VREG", "_gnd", "REF", "_gnd", GREG * K.vreg]);
          if (has("V3P3")) o.push(["g", "V3P3", "_gnd", 1], ["gm", "V3P3", "_gnd", "REF", "_gnd", K.v33]);
          if (has("V1P8")) o.push(["g", "V1P8", "_gnd", 1], ["gm", "V1P8", "_gnd", "REF", "_gnd", K.v18]);
          if (has("VCP") && K.vreg > 0) o.push(["g", "VCP", "_vdd", 1e-3], ["gm", "VCP", "_vdd", "REF", "_gnd", 5e-3]);
        }
        // FG: open drain, 5 mA at 0.3 V
        if (has("FG")) o.push(["g", "FG", "_gnd", K.fg ? 1e-9 : 1 / 37]);
        return o;
      };
      // I²C at 0x52: a register address, then data (the address steps on); reads from the address set
      const rd = a => {
        const f10 = Math.round(Math.abs(st.f) * 10), per = st.f ? Math.round(1 / Math.abs(st.f) / 10e-6) : 0xffff, kt = Math.round((st.f ? st.e / Math.abs(st.f) : 0) * 2 * 1442);
        const cur = Math.round(1023 + Math.max(...st.i.map(Math.abs)) * 512 / 3);
        switch (a) {
          case 0x10: { const s = st.status; st.status &= ~0x20; return s; }
          case 0x11: return (Math.min(0xffff, f10) >> 8) & 255; case 0x12: return Math.min(0xffff, f10) & 255;
          case 0x13: return (Math.min(0xffff, per) >> 8) & 255; case 0x14: return Math.min(0xffff, per) & 255;
          case 0x15: return (Math.min(0xffff, kt) >> 8) & 255; case 0x16: return Math.min(0xffff, kt) & 255;
          case 0x17: return (Math.min(2047, cur) >> 8) & 7; case 0x18: return Math.min(2047, cur) & 255;
          case 0x1a: return Math.min(255, Math.round(st.vcc * 256 / 30));
          case 0x1b: return Math.min(255, Math.round(st.cmd * 255)); case 0x1c: return Math.min(255, Math.round(st.vcc ? st.U / st.vcc * 255 : 0));
          case 0x1e: return st.fault & 0x3f;
          default: return reg[a] || 0;
        }
      };
      bus = i2c({
        addr: () => 0x52,
        start() {},
        write(b, i, t) {
          if (i === 0) { ptr = b & 0x3f; return; }
          d.writes++;
          const a = ptr; ptr = (ptr + 1) & 0x3f;
          if (a === 0x00) { reg[0] = b; reg[1] = (reg[1] & 0x80) | spd8; }
          // (SpdCtrl[8] waits in a buffer until SpdCtrl[7:0] is written)
          else if (a === 0x01) { reg[1] = (b & 0x80) | (reg[1] & 1); spd8 = b & 1; }
          else if (a === 0x02) { prog = b; reg[2] = b; }
          else if (a === 0x03) {
            reg[3] = b & 0xc0;
            if (b & 0x20) { for (let k = 0; k < 12; k++) reg[0x20 + k] = eeprom[k]; p = P(); }
            if (b & 0x10) {
              if (prog !== 0xb6) warn("eeWrite was set without enProgKey = 0xB6 written to DevCtrl (0x02) just before: the EEPROM was not written");
              else if (st.vcc < 22) warn(`the EEPROM was written with VCC at ${st.vcc.toFixed(1)} V: it wants 22 V or more for that`);
              else { for (let k = 0; k < 12; k++) eeprom[k] = reg[0x20 + k]; }
              prog = 0;
            }
          } else if (a >= 0x20 && a <= 0x2b) {
            if (!(reg[3] & 0x40)) { warn(`a write to 0x${a.toString(16).toUpperCase()} without SIdata (bit 6 of EECtrl, 0x03) set: the register stays as it was`); return; }
            reg[a] = b; p = P();
          }
          void t; changed();
        },
        read(i) { const a = ptr; ptr = (ptr + 1) & 0x3f; return rd(a); }
      }, pullOf("SDA"));
      d.state = () => ({ phase: st.phase, why: st.why || "", armed: !!st.armed, throttle: st.thr || 0, pw: st.pw || 0, on: K.on, U: st.U, duty: st.vcc ? st.U / st.vcc : 0, cmd: st.cmd, f: st.phase === "open" ? st.fol : st.f, rpmE: (st.phase === "open" ? st.fol : st.f) * 60, i: st.i.slice(), ipk: st.ipk, e: st.e,
        fault: st.fault, status: st.status, lockFor: st.phase === "lock" ? Math.max(0, st.lockUntil - (st.tLast || 0)) : 0, tj: st.tj, pd: st.pd, stby: st.stby, vreg: K.vreg, fg: K.fg, fgEdges: st.fgEdges, rm: p.rm, kt: p.kt, thr: p.thr, pwm: p.pwm, reg: reg.slice(0x20, 0x2c), dir: st.dir });
    }
    // ---- HC-05 Bluetooth serial module: what comes in on RXD goes to the phone (its log); what the phone sends (opt.msgs:
    // [{ t, text }]) comes out on TXD. STATE high while a phone is connected (opt.link). EN high at power-up: AT mode at 38400
    // baud, answering the common commands; else data mode at opt.baud (9600 as it leaves the factory)
    function hc05() {
      const K = d.keep || (d.keep = {});
      st = { at: false, log: "", sent: [], line: "", baud: +opt.baud || 9600, msgs: (opt.msgs || []).map(m => ({ t: +m.t || 0, text: String(m.text || "") })).sort((a, b) => a.t - b.t), mi: 0, name: K.name || "HC-05", pin: K.pin || "1234" };
      const atReply = cmd => {
        const c = cmd.trim().toUpperCase();
        if (c === "AT") return "OK";
        if (c === "AT+VERSION?") return "+VERSION:2.0-20100601\r\nOK";
        if (c === "AT+NAME?") return `+NAME:${st.name}\r\nOK`;
        if (c.startsWith("AT+NAME=")) { st.name = K.name = cmd.trim().slice(8); return "OK"; }
        if (c === "AT+PSWD?" || c === "AT+PIN?") return `+PSWD:${st.pin}\r\nOK`;
        if (c.startsWith("AT+PSWD=") || c.startsWith("AT+PIN=")) { st.pin = K.pin = cmd.trim().split("=")[1].replace(/"/g, ""); return "OK"; }
        if (c === "AT+UART?") return `+UART:${st.baud},0,0\r\nOK`;
        if (c.startsWith("AT+UART=")) { const b = parseInt(c.slice(8), 10); if ([4800, 9600, 19200, 38400, 57600, 115200].includes(b)) { st.baud = b; K.baud = b; return "OK"; } return "ERROR:(1D)"; }
        if (c === "AT+ROLE?") return "+ROLE:0\r\nOK";
        if (c === "AT+ADDR?") return "+ADDR:98d3:31:fb1234\r\nOK";
        if (c === "AT+RESET" || c === "AT+ORGL") return "OK";
        return "ERROR:(0)";
      };
      if (K.baud) st.baud = K.baud;
      const u = serial("RXD", "TXD", () => (st.at ? 38400 : st.baud), (b, t) => {
        if (st.at) { const ch = String.fromCharCode(b); st.line += ch; if (ch === "\n") { const r = atReply(st.line); st.line = ""; u.say(r + "\r\n", t); } return; }
        if (!opt.link && opt.link !== undefined) return;
        st.log += String.fromCharCode(b); if (st.log.length > 4000) st.log = st.log.slice(-4000);
      });
      st.u = u;
      d.onPower = () => { st.at = d.prev.EN === 1 || V("EN") > 2; };
      d.onSample = (t, now) => {
        st.tNow = t;
        if (t - (d.onAt || 0) < 1e-3) st.at = now.EN === 1 || (V("EN") || 0) > 2;
        while (!st.at && opt.link !== false && st.mi < st.msgs.length && st.msgs[st.mi].t <= t + 1e-12) { const m = st.msgs[st.mi++]; st.sent.push(m.text); u.say(m.text, t); }
        u.step(t, now.RXD);
        const link = !st.at && opt.link !== false;
        if (link !== st.linked) { st.linked = link; if (link) { d.pulls.delete("STATE"); d.drives.add("STATE"); } else { d.drives.delete("STATE"); d.pulls.add("STATE"); } changed(); }
      };
      d.wake = () => Math.min(u.next(), !st.at && opt.link !== false && st.mi < st.msgs.length ? st.msgs[st.mi].t : Infinity);
      d.state = () => ({ at: st.at, baud: st.at ? 38400 : st.baud, heard: st.log, sent: st.sent.slice(), name: st.name, bytesIn: u.got, bytesOut: u.sent, linked: !!st.linked });
    }
    // ---- u-blox NEO-6M GPS module: NMEA sentences at 9600 baud once a second ($GPRMC, $GPGGA, $GPGSA, $GPGSV, $GPVTG),
    // the fix from opt (lat, lon in degrees, alt m, speed km/h, course °) after opt.ttff seconds (a cold start's half
    // minute is the default 1 s here, so a run sees it); before it, empty fields and status V. The time: opt.utc ("hh:mm:ss") + the run's
    function neo6m() {
      st = { n: 0, last: -1 };
      const u = serial("RX", "TX", 9600, () => {});
      const ck = body => { let x = 0; for (const ch of body) x ^= ch.charCodeAt(0); return "*" + x.toString(16).toUpperCase().padStart(2, "0"); };
      const nmea = body => "$" + body + ck(body) + "\r\n";
      const ll = (v, lat) => { const a = Math.abs(v), dg = Math.floor(a), mn = (a - dg) * 60; return [String(dg).padStart(lat ? 2 : 3, "0") + mn.toFixed(5).padStart(8, "0"), lat ? (v < 0 ? "S" : "N") : (v < 0 ? "W" : "E")]; };
      const p2 = x => String(x).padStart(2, "0");
      const fix = t => t - (d.onAt || 0) >= (opt.ttff === undefined ? 1 : +opt.ttff) && opt.fix !== false;
      const burst = t => {
        const [h0, m0, s0] = String(opt.utc || "12:00:00").split(":").map(x => +x || 0), sec = h0 * 3600 + m0 * 60 + s0 + Math.floor(t - (d.onAt || 0));
        const hh = p2(Math.floor(sec / 3600) % 24), mm = p2(Math.floor(sec / 60) % 60), ss = p2(sec % 60), tm = `${hh}${mm}${ss}.00`, date = String(opt.date || "071226");
        const ok = fix(t), [la, ns] = ll(+opt.lat || 0, true), [lo, ew] = ll(+opt.lon || 0, false), kn = (+opt.speed || 0) / 1.852, crs = (+opt.course || 0).toFixed(2), sats = ok ? Math.max(4, +opt.sats || 8) : 0;
        const out = ok
          ? [`GPRMC,${tm},A,${la},${ns},${lo},${ew},${kn.toFixed(3)},${crs},${date},,,A`, `GPVTG,${crs},T,,M,${kn.toFixed(3)},N,${(+opt.speed || 0).toFixed(3)},K,A`,
             `GPGGA,${tm},${la},${ns},${lo},${ew},1,${p2(sats)},1.01,${(+opt.alt || 0).toFixed(1)},M,46.9,M,,`, `GPGSA,A,3,04,05,09,12,17,20,25,28,,,,,1.86,1.01,1.56`, `GPGSV,2,1,${p2(sats)},04,52,054,38,05,23,304,31,09,15,127,29,12,61,251,40`]
          : [`GPRMC,${tm},V,,,,,,,${date},,,N`, "GPVTG,,,,,,,,,N", `GPGGA,${tm},,,,,0,00,99.99,,,,,,`, "GPGSA,A,1,,,,,,,,,,,,,99.99,99.99,99.99", "GPGSV,1,1,00"];
        out.forEach(b => u.say(nmea(b), t));
        st.n++;
      };
      d.onSample = (t, now) => {
        st.tNow = t;
        const k = Math.floor(t - (d.onAt || 0) + 1e-9);
        if (k !== st.last && t - (d.onAt || 0) >= 0.05) { st.last = k; burst(t); }
        u.step(t, now.RX);
      };
      d.wake = () => { const nx = (d.onAt || 0) + Math.max(0.05, st.last + 1); return Math.min(u.next(), nx); };
      d.state = () => ({ fix: fix(st.tNow || 0), bursts: st.n, bytesOut: u.sent, lat: +opt.lat || 0, lon: +opt.lon || 0 });
    }
    // ---- DFPlayer Mini (YX5200 + the 8002 speaker amplifier): 10-byte frames at 9600 baud, 7E FF 06 CMD ACK PH PL CSH CSL EF
    // (checksum: minus the sum of VER…PL). The card's tracks are tones (opt.tracks: [{ f Hz, len s }]); the speaker outputs
    // (bridge-tied, each side at VCC/2) and the DAC outputs follow the tone node of the track playing ("_t0", "_t1", … built
    // as sine sources by the part), scaled by the volume (0–30, 1 dB a step, 0 silent). BUSY low while a track plays.
    // At power-up and after a reset (0x0C) the card is read for opt.boot s (1.5 by default; 1.5–3 on the real one), then 7E FF 06 3F 00 00 02 … EF
    function dfplayer() {
      const tracks = (opt.tracks && opt.tracks.length ? opt.tracks : [{ f: 440, len: 3 }]).slice(0, 8), n = tracks.length, card = opt.card !== false;
      const boot = opt.boot === undefined ? 1.5 : +opt.boot;
      st = { ready: false, readyAt: (d.onAt || 0) + boot, vol: 30, eq: 0, track: 1, play: 0, pos: 0, from: 0, endAt: Infinity, loop1: false, loopAll: false, sleep: false, dac: true, heard: [], frames: 0, bad: 0,
        keys: { IO1: { down: null, steps: 0 }, IO2: { down: null, steps: 0 } }, adk: {} };
      const rx = [];
      const frame = (cmd, par) => { const b = [0xff, 6, cmd, 0, (par >> 8) & 255, par & 255]; const sum = (-(b.reduce((x, y) => x + y, 0))) & 0xffff; return [0x7e, ...b, sum >> 8, sum & 255, 0xef]; };
      const u = serial("RX", "TX", 9600, (b, t) => {
        if (!rx.length && b !== 0x7e) return;
        rx.push(b);
        if (rx.length === 2 && b !== 0xff || rx.length === 3 && b !== 6) { rx.length = 0; st.bad++; return; }
        if (rx.length < 10) return;
        const f = rx.splice(0, 10);
        if (f[9] !== 0xef) { st.bad++; return; }
        const sum = (-(f.slice(1, 7).reduce((x, y) => x + y, 0))) & 0xffff;
        if (((f[7] << 8) | f[8]) !== sum) { st.bad++; reply(0x40, 4, t); return; }
        st.frames++;
        command(f[3], (f[5] << 8) | f[6], !!f[4], t);
      });
      const reply = (cmd, par, t) => u.send(frame(cmd, par), t);
      const changedOut = () => { if (d.power) changed(); };
      const busy = on => { if (on) { d.drives.delete("BUSY"); d.pulls.add("BUSY"); } else { d.pulls.delete("BUSY"); d.drives.add("BUSY"); } changedOut(); };
      // playing: from the start of a track (or where it was paused)
      const start = (k, t, at = 0) => { st.track = k; st.play = 1; st.pos = at; st.from = t; st.endAt = t + tracks[k - 1].len - at; busy(true); };
      const halt = (t, paused) => { if (st.play === 1) st.pos += t - st.from; st.play = paused ? 2 : 0; if (!paused) st.pos = 0; st.endAt = Infinity; busy(false); };
      const pick = (k, t, ack) => { if (!card) { reply(0x40, 6, t); return; } if (k < 1 || k > n) { reply(0x40, 5, t); return; } void ack; start(k, t); };
      const setVol = v => { st.vol = Math.max(0, Math.min(30, v)); changedOut(); };
      function command(c, par, ack, t) {
        st.heard.push({ t, cmd: c, par }); if (st.heard.length > 200) st.heard.shift();
        if (ack) reply(0x41, 0, t);
        if (c === 0x0c) { st.ready = false; st.readyAt = t + boot; halt(t); st.vol = 30; st.eq = 0; st.loop1 = st.loopAll = false; st.sleep = false; changedOut(); return; }
        if (!st.ready) return;
        if (st.sleep && c !== 0x0b && c !== 0x09 && c < 0x3c) { reply(0x40, 2, t); return; }
        switch (c) {
          case 0x01: pick(st.track % n + 1, t); break;
          case 0x02: pick((st.track + n - 2) % n + 1, t); break;
          case 0x03: case 0x12: case 0x13: pick(par, t); break;
          case 0x0f: pick(par & 255, t); break;
          case 0x14: pick(par & 0xfff, t); break;
          case 0x08: st.loop1 = true; pick(par, t); break;
          case 0x04: setVol(st.vol + 1); break;
          case 0x05: setVol(st.vol - 1); break;
          case 0x06: setVol(par & 255); break;
          case 0x07: st.eq = par % 6; break;
          case 0x09: st.sleep = (par & 255) === 4; if (st.sleep) halt(t); changedOut(); break;
          case 0x0a: st.sleep = true; halt(t); changedOut(); break;
          case 0x0b: st.sleep = false; changedOut(); break;
          case 0x0d: if (st.play === 2) start(st.track, t, st.pos); else if (st.play === 0) pick(st.track, t); break;
          case 0x0e: if (st.play === 1) halt(t, true); break;
          case 0x10: break;
          case 0x11: st.loopAll = !!(par & 255); if (st.loopAll && st.play !== 1) pick(st.track, t); break;
          case 0x15: break;
          case 0x16: halt(t); break;
          case 0x17: st.loopAll = true; pick(1, t); break;
          case 0x18: st.loopAll = true; pick(1 + Math.floor((t * 7919) % n), t); break;
          case 0x19: st.loop1 = (par & 255) === 0; break;
          case 0x1a: st.dac = (par & 255) === 0; changedOut(); break;
          case 0x42: reply(0x42, (card ? 0x0200 : 0) | (st.sleep ? 0 : st.play), t); break;
          case 0x43: reply(0x43, st.vol, t); break;
          case 0x44: reply(0x44, st.eq, t); break;
          case 0x45: reply(0x45, st.loop1 ? 2 : st.loopAll ? 0 : 4, t); break;
          case 0x46: reply(0x46, 8, t); break;
          case 0x47: case 0x49: case 0x4b: case 0x4d: reply(0x40, 6, t); break;
          case 0x48: reply(0x48, card ? n : 0, t); break;
          case 0x4c: reply(0x4c, st.track, t); break;
          case 0x4e: reply(0x4e, card ? n : 0, t); break;
          case 0x4f: reply(0x4f, card ? 1 : 0, t); break;
          default: reply(0x40, 3, t);
        }
      }
      busy(false);
      // IO1 / IO2 (to ground through a button; pulled up on the module): a short press the track before / after, held
      // the volume down / up a step every 0.25 s from 0.8 s. ADKEY1 / ADKEY2 to ground: track 1 / track 5 (when there is one)
      const keyStep = (k, lv, t) => {
        const q = st.keys[k];
        if (!has(k)) return;
        if (lv === 0 && q.down === null) { q.down = t; q.steps = 0; }
        else if (lv === 0 && q.down !== null) { const due = Math.floor((t - q.down - 0.8) / 0.25 + 1e-9) + 1; while (due > q.steps && t - q.down >= 0.8) { q.steps++; setVol(st.vol + (k === "IO2" ? 1 : -1)); } }
        else if (lv === 1 && q.down !== null) { if (t - q.down < 0.8 && st.ready) command(k === "IO2" ? 0x01 : 0x02, 0, false, t); q.down = null; }
      };
      d.onSample = (t, now) => {
        st.tNow = t;
        if (!st.ready && t >= st.readyAt - 1e-12) { st.ready = true; reply(0x3f, card ? 2 : 0, t); }
        while (st.play === 1 && t >= st.endAt - 1e-12) {
          const k = st.track, at = st.endAt;
          reply(0x3d, k, at);
          if (st.loop1) start(k, at); else if (st.loopAll) start(k % n + 1, at); else { st.play = 0; st.pos = 0; st.endAt = Infinity; busy(false); }
        }
        if (st.ready) { keyStep("IO1", now.IO1, t); keyStep("IO2", now.IO2, t); }
        ["ADKEY1", "ADKEY2"].forEach((k, i) => { if (!has(k)) return; const low = (V(k) || 0) < 0.3; if (low && !st.adk[k] && st.ready) pick(i ? 5 : 1, t); st.adk[k] = low; });
        u.step(t, now.RX);
      };
      d.wake = () => {
        const ks = Object.values(st.keys).filter(q => q.down !== null).map(q => q.down + 0.8 + q.steps * 0.25);
        return Math.min(u.next(), st.ready ? Infinity : st.readyAt, st.play === 1 ? st.endAt : Infinity, ...ks);
      };
      // the outputs: each speaker side behind 0.3 Ω at VCC/2 ± the tone (up to 0.45·VCC at volume 30), the DACs behind 100 Ω
      // with up to 0.5 V peak; asleep or unpowered: nothing
      d.stamps = () => {
        if (!d.power || st.sleep) return [];
        const o = [], tk = "_t" + (st.track - 1), on = st.play === 1 && st.vol > 0 && has(tk), a = on ? Math.pow(10, (st.vol - 30) / 20) : 0, G = 1 / 0.3, vdd = d.vddNow || 5;
        [["SPK1", 1], ["SPK2", -1]].forEach(([k, sg]) => { if (!has(k)) return; o.push(["g", k, "_gnd", G], ["gm", k, "_gnd", "_vdd", "_gnd", G / 2]); if (on) o.push(["gm", k, "_gnd", tk, "_gnd", sg * G * 0.45 * vdd * a]); });
        ["DAC_L", "DAC_R"].forEach(k => { if (!has(k) || !st.dac) return; o.push(["g", k, "_gnd", 0.01]); if (on) o.push(["gm", k, "_gnd", tk, "_gnd", 0.01 * 0.5 * a]); });
        return o;
      };
      d.state = () => ({ ready: st.ready, playing: st.play === 1, paused: st.play === 2, track: st.track, vol: st.vol, eq: st.eq, sleep: st.sleep, loop: st.loop1 ? "track" : st.loopAll ? "all" : "", tracks: n, frames: st.frames, bad: st.bad, heard: st.heard.slice(-40), at: st.play === 1 ? st.pos + (st.tNow - st.from) : st.pos });
    }
    // ---- Benewake TF-Luna lidar: with CFG open or high a serial port (RXD in, TXD out) at 115200 baud sending a 9-byte frame
    // 59 59 DistL DistH AmpL AmpH TempL TempH sum 100 times a second (Dist cm, Amp the strength, Temp/8 − 256 °C); Dist
    // is 0 under the Amp threshold (100). Commands 5A Len ID … (its manual's appendix II): version, soft reset, frame rate
    // (0 = on trigger), trigger, format (cm / mm), baud rate, output on/off, save, factory reset. CFG to ground (its I²C
    // mode) is not simulated. The object: opt.dist (mm) + the mouse wheel
    function tfluna() {
      const K = d.keep || (d.keep = { hand: 0, baud: 115200, fps: 100, mm: false, on: true });
      st = { n: 0, last: (d.onAt || 0) - 1 / K.fps, cmds: [], rx: [], ptr: 0, i2c: false };
      const amp = cm => (cm <= 0 ? 30000 : Math.min(30000, Math.round(100 * Math.pow(800 / cm, 2) * ((+opt.refl || 90) / 90))));
      const reading = () => {
        const cm = Math.max(0, (+opt.dist || 0) + K.hand) / 10, a = amp(cm), ok = a >= 100 && cm <= 900;
        const dist = ok ? (K.mm ? Math.round(cm * 10) : Math.round(cm)) : 0, temp = Math.round(((+opt.temp || 30) + 256) * 8);
        return { dist, a, temp };
      };
      const frame = () => { const r = reading(), f = [0x59, 0x59, r.dist & 255, (r.dist >> 8) & 255, r.a & 255, (r.a >> 8) & 255, r.temp & 255, (r.temp >> 8) & 255]; f.push(f.reduce((x, y) => x + y, 0) & 255); return f; };
      const sum = b => b.reduce((x, y) => x + y, 0) & 255;
      const reply = (bytes, t) => { const b = [0x5a, bytes.length + 3, ...bytes]; b.push(sum(b)); u.send(b, t); };
      const command = (c, t) => {
        const id = c[2], le16 = c[3] | (c[4] << 8);
        st.cmds.push({ t, id }); if (st.cmds.length > 50) st.cmds.shift();
        switch (id) {
          case 0x01: reply([0x01, 0x70, 0x32, 0x03], t); break;
          case 0x02: K.fps = 100; reply([0x02, 0], t); break;
          case 0x03: K.fps = Math.min(250, le16); st.last = t; reply([0x03, c[3], c[4]], t); break;
          case 0x04: u.send(frame(), t); st.n++; break;
          case 0x05: K.mm = c[3] === 0x06; reply([0x05, c[3]], t); break;
          case 0x06: { const b = (c[3] | (c[4] << 8) | (c[5] << 16) | (c[6] << 24)) >>> 0; reply([0x06, c[3], c[4], c[5], c[6]], t); if (b >= 9600 && b <= 921600) K.next = b; break; }
          case 0x07: K.on = !!c[3]; reply([0x07, c[3]], t); break;
          case 0x10: Object.assign(K, { baud: 115200, fps: 100, mm: false, on: true }); reply([0x10, 0], t); break;
          case 0x11: reply([0x11, 0], t); break;
          default: warn(`command 0x${id.toString(16).toUpperCase().padStart(2, "0")} is not simulated: it is ignored`);
        }
      };
      const u = serial("RXD", "TXD", () => K.baud, (b, t) => {
        const r = st.rx;
        if (!r.length && b !== 0x5a) return;
        r.push(b);
        if (r.length >= 2 && (r[1] < 4 || r[1] > 12)) { r.length = 0; return; }
        if (r.length >= 2 && r.length === r[1]) { const c = r.splice(0); command(c, t); }
      });
      d.turn = n => { K.hand += n; changed(); };
      d.onSample = (t, now) => {
        st.tNow = t;
        st.i2c = wiredK("CFG") && now.CFG === 0;
        if (st.i2c) { if (!st.saidI2c) { st.saidI2c = true; warn("CFG is grounded: that is its I²C mode, which is not simulated (leave CFG open for the serial port)"); } return; }
        if (K.next && !u.tx) { K.baud = K.next; K.next = 0; }
        if (K.on && K.fps > 0 && t - st.last >= 1 / K.fps - 1e-9 && !u.tx) { st.last += 1 / K.fps; if (t - st.last > 1 / K.fps) st.last = t; u.send(frame(), t); st.n++; }
        u.step(t, now.RXD);
      };
      d.wake = () => Math.min(u.next(), st.i2c || !K.on || !(K.fps > 0) ? Infinity : st.last + 1 / K.fps);
      d.state = () => { const r = reading(); return { mode: st.i2c ? "I²C" : "serial", dist: r.dist, amp: r.a, unit: K.mm ? "mm" : "cm", fps: K.fps, baud: K.baud, frames: st.n, cmds: st.cmds.slice(), on: K.on, object: Math.max(0, (+opt.dist || 0) + K.hand) }; };
    }
    const init = { BME280: bme280, BMP280: bme280, DHT11: dht, DHT22: dht, BH1750: bh1750, AHT20: aht20, SHT31: sht31, CD74HC4067: mux4067, MCP3008: mcp3008, DS3231: rtc, DS1307: rtc, MCP23017: mcp23017, PCF8574: pcf8574, "TF-Luna": tfluna, "DFPlayer Mini": dfplayer, "HC-05": hc05, "NEO-6M": neo6m, AS5048B: as5048b, MPR121: mpr121, HX711: hx711, VL53L0X: vl53, VL53L1X: vl53, "MPU-6050": mpu, "MPU-9250": mpu, "ICM-20948": icm20948, LSM6DSO: lsm6dso, ADXL345: adxl345, QMC5883L: qmc5883l, HMC5883L: hmc5883l, BNO055: bno055, MDRV: mdrv, DRV10983: drv10983, ESC: drv10983, ACMOTOR: acmotor, SOLENOID: solenoid, BLDC: bldc, AS5600: as5600, FAN: fan, MOTOR: motor, L298N: l298n, DS18B20: ds18b20, MCP4725: mcp4725, ADS1115: ads1115, INA219: ina219, PCA9685: pca9685, INA226: ina226, INA3221: ina3221, MAX17048: max17048, BMS: bms, PT2258: pt2258, PGA2311: pga2311, PGA2320: pga2311, MUSES72320: muses72320, MCP4131: mcp4131, Si5351: si5351, AD9850: ad9850, ADF4351: adf4351, TEA5767: tea5767, RDA5807M: rda5807, SI4735: si4735, STEPPER: stepper, A4988: stepdrv, DRV8825: stepdrv, TMC2208: stepdrv, TMC2209: stepdrv }[m.title];
    init();

    d.reset = () => { if (bus) bus.reset(); if (sp) sp.reset(); if (ow) ow.reset(); d.pulls.clear(); d.prev = {}; };
    d.thresholds = vdd => (m.volts ? [m.vil, m.vih] : [m.vil * vdd, m.vih * vdd]);
    d.sample = (lv, t, vdd, volts) => {
      if (volts) V = volts;
      const on = !!m.passive || vdd >= m.vmin * 0.8;
      d.vddNow = vdd;
      if (on !== d.power) { d.power = on; d.onAt = t; if (on) { d.pulls.clear(); init(); } d.reset(); if (on && d.onPower) d.onPower(t); changed(); if (!on) return; }
      if (!on) return;
      if (m.passive) { d.onSample(t); return; }
      if (vdd > m.vabs) warn(`its supply is ${vdd.toFixed(1)} V, over the ${m.vabs} V absolute maximum`);
      else if (vdd > m.vmax + 0.1) warn(`its supply is ${vdd.toFixed(1)} V, above its ${m.vmin}–${m.vmax} V rating`);
      const P = d.prev, g = k => (lv[k] !== undefined ? lv[k] : P[k] !== undefined ? P[k] : k === "MUTE" || k === "CS" || k === "LATCH" ? 1 : 0);
      const now = {}; m.digital.forEach(k => { now[k] = g(k); });
      if (bus) bus.sample(now.SCL, now.SDA, t);
      if (sp) sp.sample(now.CS !== undefined ? now.CS : now.LATCH, now.SCLK !== undefined ? now.SCLK : now.SCK !== undefined ? now.SCK : now.CLOCK, now.SDI !== undefined ? now.SDI : now.DATA, t);
      if (ow) ow.sample(lv.DQ !== undefined ? lv.DQ : P.DQ, t, !d.virtual);
      if (now.MUTE !== P.MUTE && /^PGA23[12]/.test(m.title)) changed();
      if (d.onSample) d.onSample(t, now);
      d.prev = now;
      // (not in the first millisecond after power-up: the circuit has not yet been solved with the chip on)
      if (d.check && !d.virtual && t > d.onAt + 1e-3) d.check();
    };
    // the supply current: a DS18B20 takes 1 mA while it converts
    // (drawn whether or not it counts as powered: a load that switched on and off with the supply would make a module
    // fed only through its pull-ups, with VCC left open, flick on and off for ever; as a conductance it settles)
    d.current = () => (m.passive ? 0 : m.title === "DS18B20" && d.power && d.busyNow && d.tNow !== undefined && d.busyNow(d.tNow) ? 1e-3 : m.idd);
    d.note = t => { d.tNow = t; };
    d.extras = () => ({});
    d.stamps = d.stamps || (() => []);
    d.report = (extra, answered) => {
      void extra;
      const w = d.warnings.slice();
      if (bus && bus.nacks && !bus.acked) {
        const seen = [...bus.seen].filter(a => !(answered && answered.has(a))).map(a => "0x" + a.toString(16).toUpperCase());
        if (seen.length) w.push(`the sketch talks to ${seen.join(", ")}, but this chip answers at 0x${d.i2cAddr().toString(16).toUpperCase()}`);
      }
      return { chip: m.title, final: d.state(d.tNow), frames: [], warnings: w, writes: d.writes, power: d.power };
    };
    d.i2cAddr = () => (bus ? bus.h.addr() : null);
    return d;
  }

  root.TubeChips = { MODELS, make, crc8, romOf, i2c };
})(typeof window !== "undefined" ? window : globalThis);
