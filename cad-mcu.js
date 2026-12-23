/* The Code tab under the schematic (Analyze ▾ → Code): the sketch of a microcontroller board on the sheet
   (mcu-boards.js, mcu-sketch.js), with what the simulation made of it.
     left   the editor: line numbers, colours, the line of a problem marked; the sketch is kept in the part
            (params.code) as it is typed, checked when the typing pauses
     under  the problems, each a link to its line
     right  the serial monitor: what the sketch printed in the last Transient run
   ▶ Run sketch runs the Transient analysis for the time set here (the Transient tab's stop time).
   McuState holds what the last run left on each board's pins: the drawing lights the on-board LED from it. */
(function (root) {
  "use strict";

  // what the last run left on the pins: { compId: { key: 0…1 } }
  const state = new Map();
  root.McuState = {
    // a lamp wired to the supply (low: true) is lit by a pin driven low
    level: (id, key, low) => { const m = state.get(id), q = m && m[key]; return !q ? 0 : low ? (q.on ? 1 - q.v : 0) : q.v; },
    set(id, pins) { const m = {}; (pins || []).forEach(p => { const on = !!p.pwm || p.mode >= 3; m[p.key] = { v: p.pwm ? p.pwm.duty : on ? p.level : 0, on, pwm: !!p.pwm, pull: p.mode === 1 || p.mode === 2 }; }); state.set(id, m); },
    clear: () => state.clear(),
    // each pin's state for the drawing's dots, while they are shown (Run live, Animate): { key: { v, on, pwm, pull } }
    shown: () => false,
    pins: id => (root.McuState.shown() ? state.get(id) || null : null)
  };

  const EXAMPLES = [
    { id: "blink", name: "Blink", arch: "any", code: null },
    { id: "fade", name: "Fade an LED (PWM)", arch: "avr", code: `// Fade: an LED on pin 9 (through 220 ohm to ground) grows bright and dim
const int LED = 9;
int level = 0;
int step = 5;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  analogWrite(LED, level);
  level += step;
  if (level <= 0 || level >= 255) step = -step;
  delay(30);
}
` },
    { id: "button", name: "Button and LED", arch: "avr", code: `// Button: a push button from pin 2 to ground switches the on-board LED
const int BUTTON = 2;

void setup() {
  pinMode(BUTTON, INPUT_PULLUP);   // HIGH until the button pulls it to ground
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  if (digitalRead(BUTTON) == LOW) digitalWrite(LED_BUILTIN, HIGH);
  else digitalWrite(LED_BUILTIN, LOW);
}
` },
    { id: "analog", name: "Read a voltage, print it", v5: true, arch: "avr", code: `// A voltage on A0 (0 to 5 V), printed ten times a second
void setup() {
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(A0);            // 0 to 1023
  float volts = raw * 5.0 / 1023.0;
  Serial.print("A0 = ");
  Serial.print(volts, 2);
  Serial.println(" V");
  delay(100);
}
` },
    { id: "fan", name: "Fan speed from a temperature sensor", arch: "avr", code: `// A fan on pin 9 (through a MOSFET) runs faster as the voltage
// of the temperature sensor's divider on A0 rises
const int SENSOR = A0;
const int FAN = 9;

void setup() {
  pinMode(FAN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int raw = analogRead(SENSOR);
  int speed = map(raw, 300, 700, 0, 255);   // below 300 off, above 700 full
  speed = constrain(speed, 0, 255);
  if (speed > 0 && speed < 60) speed = 60;  // a fan needs a minimum to turn
  analogWrite(FAN, speed);
  Serial.print(raw);
  Serial.print(" -> ");
  Serial.println(speed);
  delay(200);
}
` },
    { id: "softstart", name: "Soft start: delay relay for an amplifier", arch: "avr", code: `// Soft start: the inrush resistor is bridged 2 s after switch-on,
// the speaker relay closes 3 s later, when the supply has settled
const int BYPASS = 7;    // relay across the inrush resistor (via a transistor)
const int SPEAKER = 8;   // speaker relay (via a transistor)

void setup() {
  pinMode(BYPASS, OUTPUT);
  pinMode(SPEAKER, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  delay(2000);
  digitalWrite(BYPASS, HIGH);
  delay(3000);
  digitalWrite(SPEAKER, HIGH);
  digitalWrite(LED_BUILTIN, HIGH);   // ready
}

void loop() {
}
` },
    { id: "bias", name: "Bias monitor for a power tube", only: ["uno", "nano", "promini5"], arch: "avr", code: `// Bias monitor: the voltage over a 10 ohm cathode resistor on A0, as milliamps.
// The LED on pin 4 lights when the current leaves 30 to 45 mA.
const int SENSE = A0;
const int WARN = 4;
const float R_CATHODE = 10.0;

void setup() {
  pinMode(WARN, OUTPUT);
  analogReference(INTERNAL);   // 1.1 V full scale: 0.11 mA a step
  Serial.begin(9600);
}

void loop() {
  long sum = 0;
  for (int i = 0; i < 16; i++) sum += analogRead(SENSE);
  float volts = (sum / 16.0) * 1.1 / 1023.0;
  float mA = volts / R_CATHODE * 1000.0;
  Serial.print("Bias ");
  Serial.print(mA, 1);
  Serial.println(" mA");
  digitalWrite(WARN, mA < 30.0 || mA > 45.0);
  delay(250);
}
` },
    { id: "dcprot", name: "Speaker DC protection", v5: true, arch: "avr", code: `// DC protection: A0 reads the amplifier's output through 47k, with 22k to 5 V,
// 41.2k to ground and 10 uF to ground: 2.5 V with no DC, 0.23 V per volt of DC.
// More than about 1.3 V of DC for 100 ms opens the speaker relay on pin 8,
// and it stays open until reset.
const int SENSE = A0;
const int RELAY = 8;
const int LIMIT = 60;          // steps from the middle (512): 0.3 V at the pin
unsigned long since = 0;
bool tripped = false;

void setup() {
  pinMode(RELAY, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  delay(1500);                 // let the amplifier settle
  digitalWrite(RELAY, HIGH);
}

void loop() {
  int offset = analogRead(SENSE) - 512;
  if (abs(offset) < LIMIT) since = millis();
  if (!tripped && millis() - since > 100) {
    tripped = true;
    digitalWrite(RELAY, LOW);
    digitalWrite(LED_BUILTIN, HIGH);
  }
  delay(5);
}
` },
    { id: "tach", name: "Frequency meter (interrupt on pin 2)", arch: "avr", code: `// Frequency meter: every rising edge on pin 2 calls onPulse();
// twice a second loop() prints how many came
volatile unsigned long pulses = 0;

void onPulse() {
  pulses++;
}

void setup() {
  Serial.begin(9600);
  pinMode(2, INPUT);
  attachInterrupt(digitalPinToInterrupt(2), onPulse, RISING);
}

void loop() {
  delay(500);
  noInterrupts();                  // read and clear in one piece
  unsigned long n = pulses;
  pulses = 0;
  interrupts();
  Serial.print(n * 2);
  Serial.println(" Hz");
}
` },
    { id: "tick", name: "Timer 1 interrupt: a 1 kHz tick", only: ["uno", "nano", "promini5"], arch: "avr", code: `// Timer 1 calls its routine 1000 times a second (16 MHz / 64 / 250),
// whatever loop() is doing: the LED turns over every half second
volatile unsigned int ms = 0;

ISR(TIMER1_COMPA_vect) {
  ms++;
  if (ms >= 500) {
    ms = 0;
    PINB = _BV(PINB5);             // toggles pin 13
  }
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  noInterrupts();
  TCCR1A = 0;
  TCCR1B = _BV(WGM12) | _BV(CS11) | _BV(CS10);   // CTC, prescaler 64
  OCR1A = 249;
  TIMSK1 = _BV(OCIE1A);
  interrupts();
}

void loop() {
  delay(1000);                     // the timer does the work
}
` },
    { id: "servo", name: "Servo sweep", arch: "avr", code: `// Servo: its signal wire on pin 9; the pulse goes from 0.544 ms (0 degrees)
// to 2.4 ms (180 degrees), fifty times a second
#include <Servo.h>

Servo arm;

void setup() {
  arm.attach(9);
}

void loop() {
  for (int angle = 0; angle <= 180; angle += 30) {
    arm.write(angle);
    delay(200);
  }
}
` },
    { id: "shift595", name: "74HC595: eight LEDs from three pins", arch: "avr", code: `// 74HC595 shift register: DS on pin 11, SHCP (clock) on 12, STCP (latch) on 8;
// MR to 5 V, OE to ground, an LED with 470 ohm on each of Q0-Q7. A light runs along them.
const int DATA = 11, CLOCK = 12, LATCH = 8;

void show(byte value) {
  digitalWrite(LATCH, LOW);
  shiftOut(DATA, CLOCK, MSBFIRST, value);   // the first bit sent ends on Q7
  digitalWrite(LATCH, HIGH);                // the outputs change here
}

void setup() {
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(LATCH, OUTPUT);
}

void loop() {
  for (int i = 0; i < 8; i++) {
    show(1 << i);
    delay(100);
  }
}
` },
    { id: "irremote", name: "IR remote control: volume and mute", arch: "any", code: `// IR remote control: a VS1838B or TSOP38238 receiver, its OUT on pin 2, VS on 5 V
// (on 3.3 V with a 3.3 V board), GND on ground. Put a Remote control on the sheet too (Sensors &
// actuators): the key set in its fields is pressed in a run; in Run live click its keys.
// Every key prints what it sent; on the 21-key handset + and − step a volume
// (hold one and it goes on stepping) and EQ mutes.
#include <IRremote.hpp>

const int IR_PIN = 2;
int volume = 10;
bool muted = false;

void setup() {
  Serial.begin(115200);
  IrReceiver.begin(IR_PIN);
  Serial.println("Ready");
}

void loop() {
  if (IrReceiver.decode()) {
    IrReceiver.printIRResultShort(&Serial);
    if (IrReceiver.decodedIRData.protocol == NEC) {
      bool repeat = (IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT) != 0;
      switch (IrReceiver.decodedIRData.command) {
        case 0x15: if (volume < 30) volume++; break;     // +
        case 0x07: if (volume > 0) volume--; break;      // −
        case 0x09: if (!repeat) muted = !muted; break;   // EQ: once a press
      }
      Serial.print("Volume ");
      Serial.print(volume);
      Serial.println(muted ? " (muted)" : "");
    }
    IrReceiver.resume();   // ready for the next key
  }
}
` },
    { id: "encoder", name: "Rotary encoder: count the detents", arch: "avr", code: `// Rotary encoder (EC11, KY-040): A on pin 2, B on pin 3, its common C to ground;
// the knob's switch from pin 4 to ground. Each detent prints the new count.
// Set how the encoder turns in its fields, or turn it by clicking it in Run live.
const int PIN_A = 2, PIN_B = 3, PIN_SW = 4;
volatile int count = 0;
int shown = 0;

void onTurn() {                 // A has just closed: B still open means clockwise
  if (digitalRead(PIN_B) == HIGH) count++;
  else count--;
}

void setup() {
  pinMode(PIN_A, INPUT_PULLUP);
  pinMode(PIN_B, INPUT_PULLUP);
  pinMode(PIN_SW, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_A), onTurn, FALLING);
  Serial.begin(9600);
}

void loop() {
  noInterrupts();
  int now = count;
  interrupts();
  if (now != shown) {
    shown = now;
    Serial.println(shown);
  }
  if (digitalRead(PIN_SW) == LOW) {
    Serial.println("pressed");
    while (digitalRead(PIN_SW) == LOW) delay(5);
  }
}
` },
    { id: "ntc", name: "NTC thermometer", arch: "avr", code: `// NTC thermometer: a 10 k B3950 sensor from A0 to ground, 10 k from A0 to the supply.
// Change the sensor's temperature in its fields and run again.
const float R_FIXED = 10000.0, R25 = 10000.0, BETA = 3950.0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  int v = analogRead(A0);
  float r = R_FIXED * v / (1023.0 - v);                            // the sensor's resistance
  float t = 1.0 / (log(r / R25) / BETA + 1.0 / 298.15) - 273.15;   // the B equation
  Serial.print(t, 1);
  Serial.println(" C");
  delay(500);
}
` },
    { id: "acs712", name: "ACS712: measure a current", v5: true, arch: "avr", code: `// ACS712 current sensor (the 5 A one: 185 mV for each ampere): VCC on 5 V, GND to ground,
// OUT on A0. The current to measure goes in at IP+ and out at IP-, in series with the load.
// With no current OUT is half the supply: 512 on the converter.
// For the 20 A part set SENS to 0.100, for the 30 A one to 0.066.
const float SENS = 0.185;    // volts per ampere
float zero = 512.0;

float readOut() {            // the mean of 64 readings: one step alone is 26 mA
  long sum = 0;
  for (int k = 0; k < 64; k++) sum += analogRead(A0);
  return sum / 64.0;
}

void setup() {
  Serial.begin(9600);
  // zero = readOut();       // if the load is off at start: takes out the sensor's zero error
}

void loop() {
  float amps = (readOut() - zero) * 5.0 / 1024.0 / SENS;
  Serial.print(amps, 2);
  Serial.println(" A");
  delay(500);
}
` },
    { id: "stepper", name: "Stepper motor 28BYJ-48: a turn there and back", arch: "avr", code: `// 28BYJ-48 stepper motor on its ULN2003 board: IN1, IN2, IN3, IN4 on pins 8, 9, 10, 11;
// the board's + and - on 5 V and ground (better a supply of its own, grounds joined).
// The library wants the pins in the order of the coils: IN1, IN3, IN2, IN4.
#include <Stepper.h>

const int STEPS = 2048;              // full steps for one turn of the shaft
Stepper motor(STEPS, 8, 10, 9, 11);

void setup() {
  Serial.begin(9600);
  motor.setSpeed(12);                // turns a minute: this motor manages about 15
}

void loop() {
  motor.step(STEPS / 4);             // a quarter turn one way
  Serial.println("there");
  delay(300);
  motor.step(-STEPS / 4);            // and back
  Serial.println("back");
  delay(300);
}
` },
    { id: "a4988", name: "A4988 driver: a NEMA 17 with ramps (AccelStepper)", arch: "avr", code: `// A4988 (or DRV8825) stepper driver: STEP on pin 3, DIR on pin 2; VDD on 5 V, RST joined
// to SLP, VMOT on 12 V with 100 uF across it, the motor's coils on 1A 1B and 2A 2B.
// AccelStepper speeds the motor up and slows it down, so it loses no steps.
#include <AccelStepper.h>

AccelStepper motor(AccelStepper::DRIVER, 3, 2);   // STEP, DIR

void setup() {
  Serial.begin(9600);
  motor.setMaxSpeed(1000);           // steps a second
  motor.setAcceleration(2000);       // steps a second, each second
  motor.moveTo(400);                 // two turns of a 200-step motor
}

void loop() {
  if (motor.distanceToGo() == 0) {   // there: print the place, turn round
    Serial.println(motor.currentPosition());
    motor.moveTo(-motor.currentPosition());
  }
  motor.run();                       // call it as often as you can
}
` },
    { id: "l298n", name: "L298N: a DC motor both ways, speed by PWM", arch: "avr", code: `// L298N motor driver: ENA on pin 9 (take its jumper off), IN1 on pin 8, IN2 on pin 7;
// the motor on OUT1 and OUT2, 9 V on the module's 12V terminal, its GND also to the board's GND.
const int ENA = 9, IN1 = 8, IN2 = 7;

void run(int speed) {                // -255 … 255: the sign is the direction, 0 brakes
  digitalWrite(IN1, speed > 0);
  digitalWrite(IN2, speed < 0);      // both low with ENA high: the motor is braked
  analogWrite(ENA, speed == 0 ? 255 : abs(speed));
}

void setup() {
  pinMode(ENA, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  Serial.println("forward");
  run(255);
  delay(600);
  Serial.println("slower");
  run(110);                          // under about 40 a small motor does not start
  delay(600);
  Serial.println("stop");            // before the turn-round: turned round at full speed
  run(0);                            // a motor takes nearly twice its starting current
  delay(600);
  Serial.println("back");
  run(-255);
  delay(600);
  Serial.println("stop");
  run(0);
  delay(600);
}
` },
    { id: "motorpot", name: "Motorised pot: the volume knob to a set place", arch: "avr", code: `// Motorised volume pot on an L298N: IN1 on pin 9, IN2 on pin 10 (both PWM pins), the ENA
// jumper left on, the pot's motor on OUT1 and OUT2, 9 V on the module. The pot's second track
// tells where the knob stands: its ends on 5 V and GND, its wiper on A0 (a linear pot; an
// audio one reads bent).
const int UP = 9, DOWN = 10;
const int SPEED = 150;               // of 255: about 4.3 V for the 4.5 V motor from 9 V
int target = 700;                    // of 1023

void setup() {
  pinMode(UP, OUTPUT);
  pinMode(DOWN, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int now = analogRead(A0);
  if (now < target - 8) {            // too low: turn up
    digitalWrite(DOWN, LOW);
    analogWrite(UP, SPEED);
  } else if (now > target + 8) {     // too high: turn down
    digitalWrite(UP, LOW);
    analogWrite(DOWN, SPEED);
  } else {                           // there: both low, the motor braked
    digitalWrite(UP, LOW);
    digitalWrite(DOWN, LOW);
    Serial.println(now);
    delay(500);
    target = target == 700 ? 300 : 700;
  }
  delay(5);
}
` },
    { id: "melody", name: "Buzzer: a short tune with tone()", arch: "avr", code: `// A passive buzzer on pin 8 through 100 ohm plays a short tune.
// (An active buzzer needs no tone(): digitalWrite(pin, HIGH) makes it sound.)
const int BUZZER = 8;
const int notes[] = { 262, 196, 196, 220, 196, 0, 247, 262 };   // C4 G3 G3 A3 G3 - B3 C4
const int lengths[] = { 4, 8, 8, 4, 4, 4, 4, 4 };               // 4: a quarter note, 8: an eighth

void setup() {
  for (int i = 0; i < 8; i++) {
    int ms = 1000 / lengths[i];
    if (notes[i] > 0) tone(BUZZER, notes[i], ms);
    delay(ms * 1.3);            // a short gap between the notes
    noTone(BUZZER);
  }
}

void loop() {}
` },
    { id: "ds18b20", name: "DS18B20: temperature on one wire", arch: "avr", code: `// DS18B20 thermometer: its data pin on pin 2 with 4.7 k to 5 V, VDD to 5 V, GND to ground.
// Several sensors can share the pin. Change the sensor's temperature in its fields and run again.
#include <OneWire.h>
#include <DallasTemperature.h>

OneWire bus(2);
DallasTemperature sensors(&bus);

void setup() {
  Serial.begin(9600);
  sensors.begin();
  Serial.print(sensors.getDeviceCount());
  Serial.println(" sensor(s)");
}

void loop() {
  sensors.requestTemperatures();            // 750 ms at 12 bits
  float t = sensors.getTempCByIndex(0);
  if (t == DEVICE_DISCONNECTED_C) Serial.println("no sensor");
  else { Serial.print(t, 2); Serial.println(" C"); }
  delay(250);
}
` },
    { id: "pga2311", name: "PGA2311: volume from a rotary encoder", arch: "avr", spi: true, code: `// Volume control: a PGA2311 on SPI (CS on 10; SCLK and SDI on the board's SCK and MOSI, 13 and 11 on an UNO), a rotary encoder
// on 2 (A) and 3 (B), its common to ground. Each detent is 1 dB; it starts at -20 dB.
#include <SPI.h>

const int CS = 10, ENC_A = 2, ENC_B = 3;
volatile int turned = 0;
float volume = -20.0;                        // dB, +31.5 down to -95.5

void onTurn() { if (digitalRead(ENC_B) == HIGH) turned++; else turned--; }

void setVolume(float dB) {
  int n = 255 - (int)((31.5 - dB) * 2 + 0.5);          // N = 255 is +31.5 dB, each step 0.5 dB
  if (n < 1) n = 0;                                    // 0 mutes
  digitalWrite(CS, LOW);
  SPI.transfer(n);                                     // right channel
  SPI.transfer(n);                                     // left channel
  digitalWrite(CS, HIGH);
  Serial.print(dB, 1);
  Serial.println(" dB");
}

void setup() {
  Serial.begin(9600);
  pinMode(CS, OUTPUT); digitalWrite(CS, HIGH);
  pinMode(ENC_A, INPUT_PULLUP); pinMode(ENC_B, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(ENC_A), onTurn, FALLING);
  SPI.begin();
  setVolume(volume);
}

void loop() {
  noInterrupts(); int n = turned; turned = 0; interrupts();
  if (n != 0) {
    volume = constrain(volume + n, -95.5, 31.5);
    setVolume(volume);
  }
}
` },
    { id: "pt2258", name: "PT2258: six-channel volume over I2C", arch: "avr", code: `// PT2258 volume control on I2C (SDA and SCL: A4 and A5 on an UNO; 4.7 k pull-ups to 5 V), CODE1 and CODE2 to
// ground: address 0x40 (the datasheet's 0x80). Its supply is 9 V; couple the audio through capacitors.
#include <Wire.h>

const byte PT2258 = 0x40;

// attenuation of all six channels, 0 to 79 dB: the tens and the units in one transmission
void setVolume(int dB) {
  dB = constrain(dB, 0, 79);
  Wire.beginTransmission(PT2258);
  Wire.write(0xD0 | (dB / 10));
  Wire.write(0xE0 | (dB % 10));
  Wire.endTransmission();
}

void setMute(bool on) {
  Wire.beginTransmission(PT2258);
  Wire.write(on ? 0xF9 : 0xF8);
  Wire.endTransmission();
}

void setup() {
  Serial.begin(9600);
  Wire.begin();
  delay(300);                                // the chip needs 200 ms after power-up
  Wire.beginTransmission(PT2258);
  Wire.write(0xC0);                          // clear its registers first
  Serial.println(Wire.endTransmission() == 0 ? "PT2258 found" : "no answer");
  setVolume(20);
  setMute(false);
  Serial.println("-20 dB");
}

void loop() {}
` },
    { id: "mcp4131", name: "MCP4131: a pot the sketch turns", arch: "avr", spi: true, code: `// MCP4131 digital potentiometer on SPI (CS on 10; SCK and SDI on the board's SCK and MOSI, 13 and 11 on an UNO):
// 129 steps from B (0) to A (128).
// With A to 5 V and B to ground the wiper is a voltage the sketch sets; here it steps up a quarter at a time.
#include <SPI.h>

const int CS = 10;

void setWiper(int n) {
  digitalWrite(CS, LOW);
  SPI.transfer(0x00);                        // write to the wiper
  SPI.transfer(n);                           // 0 ... 128
  digitalWrite(CS, HIGH);
}

void setup() {
  Serial.begin(9600);
  pinMode(CS, OUTPUT); digitalWrite(CS, HIGH);
  SPI.begin();
}

void loop() {
  for (int n = 0; n <= 128; n += 32) {
    setWiper(n);
    delay(50);
    Serial.print(n);
    Serial.print(" -> ");
    Serial.println(analogRead(A0) * 5.0 / 1023.0, 2);   // the wiper, wired to A0
    delay(150);
  }
}
` },
    { id: "ina219", name: "INA219: voltage, current and power", arch: "avr", code: `// INA219 current monitor on I2C (SDA and SCL: A4 and A5 on an UNO): its VIN+ from the supply, VIN- to the load.
#include <Wire.h>
#include <Adafruit_INA219.h>

Adafruit_INA219 ina;

void setup() {
  Serial.begin(9600);
  if (!ina.begin()) Serial.println("no INA219");
}

void loop() {
  Serial.print(ina.getBusVoltage_V(), 2);
  Serial.print(" V  ");
  Serial.print(ina.getCurrent_mA(), 0);
  Serial.print(" mA  ");
  Serial.print(ina.getPower_mW(), 0);
  Serial.println(" mW");
  delay(500);
}
` },
    { id: "adcdac", name: "MCP4725 and ADS1115: a voltage out and read back", arch: "avr", code: `// MCP4725 DAC (0x60) and ADS1115 ADC (0x48) on I2C (SDA and SCL: A4 and A5 on an UNO): the DAC's output wired to
// the ADC's A0. The DAC steps through quarters of the supply; the ADC reads each back in 16 bits.
#include <Wire.h>
#include <Adafruit_MCP4725.h>
#include <Adafruit_ADS1X15.h>

Adafruit_MCP4725 dac;
Adafruit_ADS1115 ads;

void setup() {
  Serial.begin(9600);
  if (!dac.begin(0x60)) Serial.println("no MCP4725");
  if (!ads.begin()) Serial.println("no ADS1115");
  ads.setGain(GAIN_TWOTHIRDS);               // +/-6.144 V: 0.1875 mV a count
}

void loop() {
  for (int code = 0; code <= 4095; code += 1023) {
    dac.setVoltage(code, false);
    delay(10);
    int16_t counts = ads.readADC_SingleEnded(0);
    Serial.print(code);
    Serial.print(" -> ");
    Serial.print(ads.computeVolts(counts), 3);
    Serial.println(" V");
    delay(100);
  }
}
` },
    { id: "boots", name: "EEPROM: count the starts", arch: "avr", code: `// The EEPROM keeps its bytes without power: this counts how often
// the board has started (in the simulation it lives through a reset)
#include <EEPROM.h>

void setup() {
  Serial.begin(9600);
  byte starts = EEPROM.read(0);
  if (starts == 255) starts = 0;   // an erased byte reads 255
  starts++;
  EEPROM.update(0, starts);
  Serial.print("Start number ");
  Serial.println(starts);
}

void loop() {
}
` },
    { id: "sleep", name: "Sleep: wake by the watchdog, battery life", only: ["uno", "nano", "promini5", "promini3", "atmega328p", "atmega328p8"], arch: "avr", code: `// A battery sensor: read A0, print it, then sleep for 8 s in power-down.
// The watchdog wakes the chip (its interrupt, not its reset). Asleep the
// ATmega328P takes a few microamperes; the Serial monitor's Sleep line gives
// the average current and how long each battery of the circuit lasts.
// millis() stands still while the chip sleeps: count the wakes instead.
#include <avr/sleep.h>
#include <avr/wdt.h>

volatile unsigned int wakes = 0;

ISR(WDT_vect) {
  wakes++;
}

void sleep8s() {
  ADCSRA &= ~(1 << ADEN);               // the converter off: it takes 0.3 mA
  MCUSR &= ~(1 << WDRF);
  WDTCSR |= (1 << WDCE) | (1 << WDE);   // unlock the watchdog's settings
  WDTCSR = (1 << WDIE) | (1 << WDP3) | (1 << WDP0);   // interrupt every 8 s
  set_sleep_mode(SLEEP_MODE_PWR_DOWN);
  sleep_enable();
  sleep_bod_disable();                  // the brown-out detector off in sleep
  sleep_cpu();                          // asleep here until the watchdog
  sleep_disable();
  ADCSRA |= (1 << ADEN);
}

void setup() {
  Serial.begin(9600);
}

void loop() {
  Serial.print(wakes);
  Serial.print(": ");
  Serial.println(analogRead(A0));
  Serial.flush();                       // let the last byte out before sleeping
  sleep8s();
}
` },
    { id: "sleeptiny", name: "ATtiny85: blink from a coin cell, asleep between", only: ["attiny85", "attiny85_1"], arch: "avr", code: `// ATtiny85 on a CR2032: an LED on PB0 (through 1 k to ground) flashes for
// 20 ms, then the chip sleeps for 2 s in power-down with the watchdog as its
// alarm clock. Run for 7 s or more: the Sleep line of the Serial monitor
// gives the average current and the life of the cell.
#include <avr/sleep.h>
#include <avr/wdt.h>

const int LED = 0;

ISR(WDT_vect) {
}

void setup() {
  pinMode(LED, OUTPUT);
  ADCSRA &= ~(1 << ADEN);               // the converter off for good
}

void loop() {
  digitalWrite(LED, HIGH);
  delay(20);
  digitalWrite(LED, LOW);
  WDTCR = (1 << WDIE) | (1 << WDP2) | (1 << WDP1) | (1 << WDP0);   // 2 s
  set_sleep_mode(SLEEP_MODE_PWR_DOWN);
  sleep_enable();
  sleep_bod_disable();
  sleep_cpu();
  sleep_disable();
}
` },
    { id: "ledc", name: "ESP32: fade an LED (LEDC PWM)", arch: "esp32", not: ["xiaoc3"], code: `// ESP32: an LED on GPIO 18 (through 220 ohm to ground) fades,
// with 5 kHz, 10 bit PWM
const int LED = 18;

void setup() {
  ledcAttach(LED, 5000, 10);   // pin, frequency, bits
}

void loop() {
  for (int duty = 0; duty <= 1023; duty += 16) { ledcWrite(LED, duty); delay(10); }
  for (int duty = 1023; duty >= 0; duty -= 16) { ledcWrite(LED, duty); delay(10); }
}
` },
    { id: "espadc", name: "ESP32: read a voltage, set the DAC", only: ["esp32", "wroom32e"], arch: "esp32", code: `// ESP32: the voltage on GPIO 34 (0 to 3.1 V) printed, and repeated on the DAC of GPIO 25
void setup() {
  Serial.begin(115200);
}

void loop() {
  int raw = analogRead(34);              // 0 to 4095
  int mV = analogReadMilliVolts(34);
  dacWrite(25, raw / 16);                // 0 to 255
  Serial.printf("raw %d, %d mV\\n", raw, mV);
  delay(100);
}
` },
    { id: "esptimer", name: "ESP32: hardware timer interrupt", arch: "esp32", code: `// ESP32: a hardware timer calls onTimer() every 10 ms; loop() prints the count
hw_timer_t *timer = NULL;
volatile unsigned long ticks = 0;

void IRAM_ATTR onTimer() {
  ticks++;
}

void setup() {
  Serial.begin(115200);
  timer = timerBegin(1000000);             // counts microseconds
  timerAttachInterrupt(timer, &onTimer);
  timerAlarm(timer, 10000, true, 0);       // every 10000 counts, again and again
}

void loop() {
  delay(250);
  Serial.println(ticks);
}
` },
    { id: "deepsleep", name: "ESP32: deep sleep, wake by its timer", arch: "esp32", code: `// ESP32 deep sleep: the chip counts its starts, prints and sleeps for 5 s. Waking is a
// restart: the sketch runs from setup() again, and only the variables marked
// RTC_DATA_ATTR keep their values. On a DevKit board the regulator, the USB
// chip and the lamp go on taking current: the Sleep line shows how much.
RTC_DATA_ATTR int boots = 0;

void setup() {
  Serial.begin(115200);
  boots++;
  Serial.printf("start %d, woken by %s\\n", boots,
    esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TIMER ? "the timer" : "power");
  Serial.flush();
  esp_sleep_enable_timer_wakeup(5 * 1000000ULL);   // microseconds
  esp_deep_sleep_start();
}

void loop() {
}
` },
    { id: "webled", name: "ESP32: a web page that switches the lamp", arch: "esp32", code: `// ESP32 web server: a page with two links that switch the board's lamp.
// The simulation has a network of its own: any name and password join it, and the
// page shows beside the sketch (Web page). With Run live its links work.
#include <WiFi.h>
#include <WebServer.h>

const char* ssid = "MyNetwork";
const char* password = "MyPassword";
WebServer server(80);
bool lampOn = false;

void showPage() {
  String page = "<!DOCTYPE html><html><head><title>Lamp</title></head><body>";
  page += "<h1>The lamp is ";
  page += lampOn ? "ON" : "OFF";
  page += "</h1><p><a href=\\"/on\\">Switch on</a> | <a href=\\"/off\\">Switch off</a></p>";
  page += "</body></html>";
  server.send(200, "text/html", page);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(100);
    Serial.print(".");
  }
  Serial.println();
  Serial.print("Open http://");
  Serial.println(WiFi.localIP());
  server.on("/", showPage);
  server.on("/on", []() { lampOn = true; digitalWrite(LED_BUILTIN, HIGH); showPage(); });
  server.on("/off", []() { lampOn = false; digitalWrite(LED_BUILTIN, LOW); showPage(); });
  server.onNotFound([]() { server.send(404, "text/plain", "No such page"); });
  server.begin();
}

void loop() {
  server.handleClient();
}
` },
    { id: "webap", name: "ESP32: its own network, a page that reads a pin", arch: "esp32", code: `// ESP32 as an access point: the board makes its own network (no router), and its
// page asks for the reading again every second by a script. The page's text is kept
// whole in a raw string. With Run live the number follows the pin.
#include <WiFi.h>
#include <WebServer.h>

WebServer server(80);
const int SENSOR = 34;                 // an input-only pin with the converter

const char PAGE[] PROGMEM = R"rawliteral(
<!DOCTYPE html><html><head><title>Reading</title>
<style>body { font-family: sans-serif; } #v { font-size: 3em; }</style></head>
<body><h1>Pin 34</h1><p><span id="v">?</span> V</p>
<script>
function ask() {
  fetch('/volts').then(r => r.text()).then(t => { document.getElementById('v').textContent = t; });
}
ask(); setInterval(ask, 1000);
</script></body></html>
)rawliteral";

void setup() {
  Serial.begin(115200);
  WiFi.softAP("Reading", "12345678");
  Serial.print("Join Reading and open http://");
  Serial.println(WiFi.softAPIP());
  server.on("/", []() { server.send_P(200, "text/html", PAGE); });
  server.on("/volts", []() { server.send(200, "text/plain", String(analogRead(SENSOR) * 3.3 / 4095, 2)); });
  server.begin();
}

void loop() {
  server.handleClient();
}
` },
    { id: "e82web", name: "ESP8266: a web page that switches the lamp", arch: "esp8266", code: `// ESP8266 web server: a page with a button (a form) that switches the board's
// lamp. The lamp on these boards lights when its pin is LOW. The simulation has a
// network of its own, and the page shows beside the sketch (Web page).
#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>

ESP8266WebServer server(80);
bool lampOn = false;

void showPage() {
  String page = "<!DOCTYPE html><html><body><h1>The lamp is ";
  page += lampOn ? "ON" : "OFF";
  page += "</h1><form action=\\"/set\\" method=\\"POST\\">";
  page += "<input type=\\"hidden\\" name=\\"lamp\\" value=\\"";
  page += lampOn ? "0" : "1";
  page += "\\"><input type=\\"submit\\" value=\\"";
  page += lampOn ? "Switch off" : "Switch on";
  page += "\\"></form></body></html>";
  server.send(200, "text/html", page);
}

void setLamp() {
  lampOn = server.arg("lamp") == "1";
  digitalWrite(LED_BUILTIN, lampOn ? LOW : HIGH);
  server.sendHeader("Location", "/");
  server.send(303);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);
  WiFi.begin("MyNetwork", "MyPassword");
  while (WiFi.status() != WL_CONNECTED) {
    delay(100);
  }
  Serial.println();
  Serial.print("Open http://");
  Serial.println(WiFi.localIP());
  server.on("/", showPage);
  server.on("/set", HTTP_POST, setLamp);
  server.begin();
}

void loop() {
  server.handleClient();
}
` },
    { id: "r4dac", name: "UNO R4: a sine wave from the DAC", arch: "renesas", code: `// UNO R4: pin A0 is a true analogue output. A 50 Hz sine wave, 0.5 to 4.5 V,
// from 12-bit steps; A1 reads it back with the 14-bit converter
void setup() {
  Serial.begin(115200);
  analogWriteResolution(12);             // 0 to 4095
  analogReadResolution(14);              // 0 to 16383
}

void loop() {
  float angle = TWO_PI * (micros() % 20000) / 20000.0;
  analogWrite(DAC, 2048 + (int)(1638 * sin(angle)));
  delayMicroseconds(500);
  static unsigned long last = 0;
  if (millis() - last >= 5) {
    last = millis();
    Serial.println(analogRead(A1) * 5.0 / 16384, 3);
  }
}
` },
    { id: "picofade", name: "Pico: fade an LED, read a voltage", arch: "rp2040", not: ["xiaorp2040"], code: `// Raspberry Pi Pico: an LED on GP15 (through 330 ohm to ground) fades,
// 20 kHz PWM in 1000 steps; GP26 (A0) reads a voltage of 0 to 3.3 V
const int LED = 15;

void setup() {
  Serial.begin(115200);
  analogWriteFreq(20000);
  analogWriteRange(1000);
  analogReadResolution(12);              // 0 to 4095
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  for (int duty = 0; duty <= 1000; duty += 50) {
    analogWrite(LED, duty);
    delay(10);
  }
  digitalWrite(LED_BUILTIN, !digitalRead(LED_BUILTIN));
  Serial.print(analogRead(A0) * 3.3 / 4096, 3);
  Serial.println(" V");
}
` },
    { id: "e82button", name: "ESP8266: button, LED and the analogue input", arch: "esp8266", code: `// ESP8266: a push button from D5 to ground switches an LED on D6
// (through 330 ohm to ground); the on-board LED is lit when its pin is LOW.
// A0 reads 0 to 3.2 V: the board's only analogue input
volatile bool pressed = false;

void IRAM_ATTR onButton() {
  pressed = true;
}

void setup() {
  Serial.begin(115200);
  pinMode(D5, INPUT_PULLUP);
  pinMode(D6, OUTPUT);
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, HIGH);       // off
  attachInterrupt(digitalPinToInterrupt(D5), onButton, FALLING);
}

void loop() {
  if (pressed) {
    pressed = false;
    digitalWrite(D6, !digitalRead(D6));
    digitalWrite(LED_BUILTIN, !digitalRead(D6));
    Serial.print("A0: ");
    Serial.print(analogRead(A0) * 3.2 / 1024, 2);
    Serial.println(" V");
  }
  delay(20);
}
` },
    { id: "e82sleep", name: "ESP8266: deep sleep (D0 joined to RST)", arch: "esp8266", code: `// ESP8266 deep sleep: at the end of the time the chip pulls D0 (GPIO16) low.
// That wakes it only when D0 is joined to RST: without the wire it sleeps for
// ever. Waking is a restart from setup().
void setup() {
  Serial.begin(115200);
  Serial.println();
  Serial.print("A0 reads ");
  Serial.println(analogRead(A0));
  Serial.flush();
  ESP.deepSleep(5e6);                   // microseconds
}

void loop() {
}
` },
    { id: "lcd1602", name: "LCD 16×2: show a voltage", arch: "avr", code: `// LCD 16x2 (HD44780) on the 4-bit bus: RS on 12, E on 11, D4-D7 on 5, 4, 3, 2;
// R/W to ground, contrast (V0) from a 10k pot. Line 1 a title, line 2 the voltage on A0.
#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2);

void setup() {
  lcd.begin(16, 2);
  lcd.print("Bias monitor");
}

void loop() {
  float v = analogRead(A0) * 5.0 / 1023.0;
  lcd.setCursor(0, 1);
  lcd.print(v, 2);
  lcd.print(" V   ");
  delay(200);
}
` },
    { id: "lcdi2c", name: "LCD with I²C backpack: B+ meter", arch: "avr", code: `// LCD 16x2 on a PCF8574 backpack at 0x27: SDA on A4, SCL on A5.
// A0 reads B+ through a 1M / 10k divider (101:1); the display shows it in volts.
#include <Wire.h>
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  lcd.init();
  lcd.backlight();
  lcd.print("B+ supply");
}

void loop() {
  float v = analogRead(A0) * 5.0 / 1023.0 * 101.0;
  lcd.setCursor(0, 1);
  lcd.print(v, 0);
  lcd.print(" V    ");
  delay(250);
}
` },
    { id: "oled", name: "OLED 128×64: level bar", arch: "avr", code: `// OLED 0.96" (SSD1306) at 0x3C: SDA on A4, SCL on A5. A bar as long as
// the voltage on A0, with the number over it.
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
}

void loop() {
  int raw = analogRead(A0);
  display.clearDisplay();
  display.setTextSize(2);
  display.setCursor(0, 0);
  display.print(raw * 5.0 / 1023.0, 2);
  display.print(" V");
  display.drawRect(0, 40, 128, 16, SSD1306_WHITE);
  display.fillRect(2, 42, map(raw, 0, 1023, 0, 124), 12, SSD1306_WHITE);
  display.display();
  delay(100);
}
` },
    { id: "u8g2", name: "ESP32: OLED with U8g2", arch: "esp32", code: `// ESP32 and an OLED 0.96" (SSD1306) at 0x3C: SDA on GPIO 21, SCL on GPIO 22.
// U8g2's full buffer: draw, then sendBuffer() sends the whole frame.
#include <U8g2lib.h>

U8G2_SSD1306_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE);
int n = 0;

void setup() {
  u8g2.begin();
}

void loop() {
  u8g2.clearBuffer();
  u8g2.setFont(u8g2_font_ncenB14_tr);
  u8g2.drawStr(0, 20, "ESP32");
  u8g2.setFont(u8g2_font_6x10_tf);
  u8g2.setCursor(0, 40);
  u8g2.print("count ");
  u8g2.print(n++);
  u8g2.drawFrame(0, 48, 128, 16);
  u8g2.drawBox(2, 50, n % 124, 12);
  u8g2.sendBuffer();
  delay(100);
}
` }
  ];
  // an example is offered for the boards it is written for and builds on: the UNO's sketches also on the UNO R4
  // (only: the boards a sketch's own numbers hold for; v5: it reckons with a 5 V supply; spi: it needs the SPI pins,
  // which the Leonardo has on its ICSP header only)
  // an eight-leg chip has few pins: an example is offered for it only when a short dry run meets no pin it lacks
  const TINY_RUNS = new Map();
  function tinyRuns(x, B) {
    const key = x.id + "|" + B.id;
    if (TINY_RUNS.has(key)) return TINY_RUNS.get(key);
    let ok = false;
    try {
      const c = root.McuSketch.compile(x.code, B);
      if (c.ok) {
        let t = 0, soft = 0;
        const host = { mode() {}, write() {}, latch() {}, pwm() {}, dac() {}, read: () => (Math.floor(t * 200) % 2), volts: () => B.elec.vcc * 0.3, vcc: () => B.elec.vcc, aref: () => B.elec.vcc };
        const r = c.start(host);
        for (let k = 0; k < 2e4 && t < 0.5 && !r.error; k++) { if (r.poll(t)) soft = t; if (t >= soft) { const w = r.step(t, 1e-4); if (w === Infinity) break; soft = Math.max(w, t); } t = Math.max(t, Math.min(soft, r.alarm, t + 1e-3)); }
        ok = !r.error;
      }
    } catch (e) { ok = false; }
    TINY_RUNS.set(key, ok);
    return ok;
  }
  const exampleFits = (x, B) => (x.arch === "any" || x.arch === B.arch || (x.arch === "avr" && B.arch === "renesas")) && (!x.only || x.only.includes(B.id)) && (!x.not || !x.not.includes(B.id)) && (x.code !== null || B.consts.LED_BUILTIN !== undefined) && (!x.v5 || B.elec.vcc > 4) && (!x.spi || B.pinOf(B.consts.SCK) !== null)
    && (x.code === null || root.McuSketch.compile(x.code, B).ok) && (!B.tiny || x.code === null || tinyRuns(x, B));

  // ---- colours: one pass over the text, a span per token ----
  const KW = new Set("void int long short char float double bool boolean byte word unsigned signed const static volatile struct enum typedef if else for while do switch case default break continue return true false sizeof String uint8_t int8_t uint16_t int16_t uint32_t int32_t uint64_t int64_t size_t Servo Preferences hw_timer_t HIGH LOW INPUT OUTPUT INPUT_PULLUP INPUT_PULLDOWN LED_BUILTIN RISING FALLING CHANGE".split(" "));
  const FN = /^(setup|loop|pinMode|digitalWrite|digitalRead|analogRead|analogWrite|analogWriteFreq|analogWriteRange|analogWriteResolution|analogReadResolution|analogReference|delay|delayMicroseconds|millis|micros|map|constrain|min|max|abs|random|randomSeed|tone|noTone|ledcAttach|ledcWrite|ledcSetup|ledcAttachPin|dacWrite|analogReadMilliVolts|Serial|attachInterrupt|detachInterrupt|digitalPinToInterrupt|interrupts|noInterrupts|pulseIn|shiftOut|shiftIn|ISR|EEPROM|timerBegin|timerAttachInterrupt|timerAlarm|bitRead|bitSet|bitClear|bitWrite)$/;
  const TOK = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|(\bR"([^()\\\s"]{0,16})\([\s\S]*?(?:\)\3"|(?![\s\S]))|"(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?)|(^[ \t]*#[^\n]*)|(\b(?:0[xX][0-9a-fA-F]+|0[bB][01]+|\d+\.?\d*(?:[eE][-+]?\d+)?)[uUlLfF]*\b)|([A-Za-z_]\w*)/gm;
  const escH = s => String(s).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
  function highlight(src) {
    let out = "", last = 0, m;
    TOK.lastIndex = 0;
    while ((m = TOK.exec(src))) {
      out += escH(src.slice(last, m.index)); last = m.index + m[0].length;
      const cls = m[1] ? "c" : m[2] ? "s" : m[4] ? "p" : m[5] ? "n" : KW.has(m[6]) ? "k" : FN.test(m[6]) ? "f" : "";
      out += cls ? `<span class="cd-${cls}">${escH(m[0])}</span>` : escH(m[0]);
      if (!m[0].length) TOK.lastIndex++;
    }
    return out + escH(src.slice(last));
  }

  function CadMcu(cad) {
    const { S, aiParts, aiSettings, buildNetlist, circuitIssues, commit, desig, netName, parseEng, render, setStatus, showDock, startPlacing, topo, transient, workerUrl } = cad;
    const KEY = "tubecad_code";
    const opts = { times: false };
    try { Object.assign(opts, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* no storage */ }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(opts)); } catch (e) { /* no storage */ } };
    // M.id: the board shown; problems: the check's; run: what the last Transient made of this board; stale: the
    // sketch (or the circuit) changed since; fromHere: that run was started here (its pins go to the plot)
    // the debugger's state: each board's breakpoints (lines) and watch list; the shown board's place in its sketch (st)
    const DB = { bps: new Map(), watch: new Map(), all: new Map(), open: false, shut: false, st: null, any: false, settled: false, wait: false, asked: "", prev: new Map(), vals: null, seen: "", at: 0, armed: false };
    const M = { id: null, problems: [], run: null, runError: null, stale: false, fromHere: false, built: false, undo: null };
    let checkTimer = null, commitTimer = null, typed = false;
    const $ = id => document.getElementById(id);
    const boards = () => S.comps.filter(c => c.type === "mcu");
    const current = () => { const list = boards(); return list.find(c => c.id === M.id) || list[0] || null; };
    const boardOf = c => McuBoards.get(c.params.board);
    const ownName = c => String(c.params.name || "").trim();
    const nameOf = c => `${desig(c) || "board"} · ${ownName(c) ? `${ownName(c)} (${boardOf(c).name})` : boardOf(c).name}`;
    // the named nets on the board's pins a sketch can use: [{ key, net }] (a supply or ground net is not a pin's name)
    function netsOf(c) {
      const T = topo(), B = boardOf(c), out = [];
      B.pins.forEach(p => { if (p.n === undefined) return; const net = T.pinNet.get(c.id + ":" + p.key); if (net === undefined || (net === 0 && T.hasGround)) return; const name = netName(net, T); if (name) out.push({ key: p.key, net: name }); });
      return out;
    }
    const constsOf = c => McuComplete.netConsts(boardOf(c), netsOf(c), String(c.params.code || ""));

    // ---- exact AVR mode (mcu-avr.js): the board runs its built program in an emulator, not the interpreted sketch ----
    // The program (a .hex) is kept in the part with what it was built from, so the circuit's file runs as it is.
    const canExact = c => typeof McuAvr !== "undefined" && McuAvr.can(c.params.board);
    const exactAsked = c => canExact(c) && McuAvr.wants(c.params);          // what the Simulation runs choice shows
    const exactOf = c => exactAsked(c) && !McuAvr.hold.has(c.id);           // what the next run does
    const hexKey = c => McuAvr.key(c.params.board, String(c.params.code || ""), c.params.libs);
    // (dbg: the debugger's map of the program, made with it since 3.317.0; a program without one is built again)
    const hexFresh = c => !!c.params.hex && c.params.hexFor === hexKey(c) && c.params.dbg !== undefined;
    const EX = { busy: false, failed: new Map(), noTool: false };      // failed: board id → the sketch (hexKey) whose build failed; noTool: the compiler could not be reached
    // every board runs its sketch in the interpreter while the compiler cannot be reached: the built program comes
    // back by itself when it can
    function holdSync() {
      if (typeof McuAvr === "undefined") return;
      McuAvr.hold.clear();
      boards().forEach(b => { if (canExact(b) && EX.noTool) McuAvr.hold.add(b.id); });
    }

    // ---- the check: the sketch compiled for its board (mcu-sketch.js), and what the last run said ----
    function check() {
      const c = current(); M.problems = [];
      if (!c) return;
      if (exactOf(c)) {
        // the real compiler judges the sketch: its errors from the last build, a note while the program is behind the sketch
        const res = BD.res && BD.resFor === c.id && BD.sig === buildSig(c) ? BD.res : null;
        if (res) res.errors.forEach(e => M.problems.push({ kind: e.kind === "error" ? "err" : "warn", line: e.line || 0, msg: e.text }));
        if (!(res && !res.ok) && !hexFresh(c)) M.problems.push({ kind: "warn", line: 0, msg: c.params.hex ? "The sketch has changed since its program was built: a run from this tab builds it again first" : "The program is not built yet: a run from this tab builds it first" });
        try { M.plan = pinPlan(c); } catch (e) { M.plan = { issues: [], rows: [] }; }
        // what the pins and the memory say about the built program: a pin that cannot do what the program asks of
        // it, a stack close to the variables; and a pin's name that the wiring contradicts
        if (!(res && !res.ok)) {
          constsOf(c).forEach(o => { if (o.mismatch !== null) M.problems.push({ kind: "warn", line: o.at, msg: `${o.name} is ${o.mismatch} here, but net ${o.net} is wired to ${boardOf(c).pinName(o.key)} (${o.expr}): write ${o.expr} here` }); });
          M.plan.issues.forEach(q => { if (q.level === "bad" || q.memory) M.problems.push({ kind: "warn", line: q.line, msg: q.msg, pin: q.pin }); });
        }
        const run = M.run;
        if (run && !M.stale) {
          if (run.error) M.problems.push({ kind: "err", line: run.error.line || 0, msg: `the program stopped in the run: ${run.error.msg}` });
          run.warnings.forEach(w => { if (!M.problems.some(q => w.endsWith(q.msg))) M.problems.push({ kind: "warn", line: 0, msg: w }); });
        }
        return;
      }
      const r = McuSketch.compile(String(c.params.code || ""), boardOf(c));
      r.errors.forEach(e => M.problems.push({ kind: "err", line: e.line || 0, msg: e.msg }));
      r.warnings.forEach(w => M.problems.push({ kind: "warn", line: w.line || 0, msg: w.msg }));
      constsOf(c).forEach(o => { if (o.mismatch !== null) M.problems.push({ kind: "warn", line: o.at, msg: `${o.name} is ${o.mismatch} here, but net ${o.net} is wired to ${boardOf(c).pinName(o.key)} (${o.expr}): write ${o.expr} here` }); });
      // the pin planner's conflicts (a pin that cannot do what the sketch asks, a timer two things need)
      M.plan = pinPlan(c);
      if (r.ok) M.plan.issues.forEach(q => { if (q.level === "bad") M.problems.push({ kind: "warn", line: q.line, msg: q.msg, pin: q.pin }); });
      const run = M.run;
      if (run && !M.stale && r.ok) {
        if (run.error) M.problems.push({ kind: "err", line: run.error.line || 0, msg: `the sketch stopped here in the run: ${run.error.msg}` });
        run.warnings.forEach(w => { if (!M.problems.some(p => w.endsWith(p.msg))) M.problems.push({ kind: "warn", line: 0, msg: w }); });
      }
    }
    function showProblems() {
      const ul = $("cd-problems"), st = $("cd-status"); if (!ul) return;
      showPins();
      const errs = M.problems.filter(p => p.kind === "err").length, warns = M.problems.length - errs;
      ul.innerHTML = M.problems.map((p, k) => `<li><button type="button" class="cd-prob ${p.kind}" data-k="${k}" title="${p.line ? "Go to this line" : ""}"><span class="cd-tag">${p.kind === "err" ? "Error" : "Note"}</span>${p.line ? `<span class="cd-ln">line ${p.line}</span>` : ""}<span>${escH(p.msg)}</span></button></li>`).join("");
      ul.hidden = !M.problems.length;
      const n = (k, w) => `${k} ${w}${k === 1 ? "" : "s"}`;
      st.className = errs ? "cd-st bad" : warns ? "cd-st warn" : "cd-st ok";
      const cx = current(), exact = !!cx && exactOf(cx);
      st.textContent = errs ? `${n(errs, "error")}${warns ? `, ${n(warns, "note")}` : ""}: the sketch ${exact ? "does not build" : "cannot run yet"}` : (exact ? "Runs the built program (exact AVR)" : "Ready to run") + (warns ? ` · ${n(warns, "note")}` : exact ? "" : " · no problems found");
      paint();
    }

    // ---- the editor ----
    function paint() {
      const ta = $("cd-text"); if (!ta) return;
      const src = ta.value, lines = src.split("\n"), bad = new Map();
      M.problems.forEach(p => { if (p.line > 0 && (p.kind === "err" || !bad.has(p.line))) bad.set(p.line, p.kind); });
      const html = highlight(src).split("\n");
      $("cd-hl").innerHTML = html.map((h, i) => `<span class="cd-line${bad.has(i + 1) ? " " + bad.get(i + 1) : ""}">${h || " "}</span>`).join("\n") + "\n";
      const bp = new Set(bpsOf(M.id));
      $("cd-gutter").innerHTML = lines.map((_, i) => `<span class="${bad.has(i + 1) ? bad.get(i + 1) : ""}${bp.has(i + 1) ? " bp" : ""}">${i + 1}</span>`).join("\n");
      markLine();
      scroll();
    }
    function scroll() {
      const ta = $("cd-text"), hl = $("cd-hl"), g = $("cd-gutter");
      hl.style.transform = `translate(${-ta.scrollLeft}px, ${-ta.scrollTop}px)`; g.style.transform = `translateY(${-ta.scrollTop}px)`;
    }
    function gotoLine(n) {
      const ta = $("cd-text"), lines = ta.value.split("\n");
      n = Math.max(1, Math.min(lines.length, n));
      let a = 0; for (let i = 0; i < n - 1; i++) a += lines[i].length + 1;
      ta.focus(); ta.setSelectionRange(a, a + lines[n - 1].length);
      const lh = parseFloat(getComputedStyle(ta).lineHeight) || 17;
      ta.scrollTop = Math.max(0, (n - 4) * lh); scroll();
    }
    // the typed text into the part: at once (a run started now takes it), an undo step when the typing pauses
    function onInput(quiet) {
      const c = current(), ta = $("cd-text"); if (!c) return;
      if (quiet === true) closeComp(); else if (opts.complete !== false) showComp(false); else closeComp();
      bpShift(c.id, String(c.params.code || ""), ta.value);
      c.params.code = ta.value; typed = true; M.undo = null;
      if (M.run || M.runError) M.stale = true;
      paint();
      $("cd-saved").textContent = "";
      clearTimeout(checkTimer); checkTimer = setTimeout(() => { check(); showProblems(); showSerial(); showBuild(); }, 600);
      clearTimeout(commitTimer); commitTimer = setTimeout(flush, 1200);
    }
    function flush() {
      clearTimeout(commitTimer); commitTimer = null;
      if (!typed) return;
      typed = false; commit();
      const el = $("cd-saved"); if (el) el.textContent = "Kept in the circuit";
    }
    // ---- completion: what fits at the caret, in a list under it ----
    const CP = { res: null, k: 0, cw: 0, over: -1 };
    function caretXY(ta, pos) {
      const before = ta.value.slice(0, pos), line = before.split("\n").length - 1, col = before.length - (before.lastIndexOf("\n") + 1), cs = getComputedStyle(ta);
      if (!CP.cw) { const cv = document.createElement("canvas").getContext("2d"); cv.font = cs.font || `${cs.fontSize} ${cs.fontFamily}`; CP.cw = cv.measureText("M".repeat(20)).width / 20 || 7.2; }
      const lh = parseFloat(cs.lineHeight) || 17;
      return { x: parseFloat(cs.paddingLeft) + col * CP.cw - ta.scrollLeft, y: parseFloat(cs.paddingTop) + (line + 1) * lh - ta.scrollTop, lh };
    }
    function closeComp() {
      const box = $("cd-comp"), ta = $("cd-text"); CP.res = null;
      if (box && !box.hidden) { box.hidden = true; box.innerHTML = ""; ta.removeAttribute("aria-activedescendant"); ta.setAttribute("aria-expanded", "false"); }
    }
    function showComp(forced) {
      const ta = $("cd-text"), box = $("cd-comp"), c = current(); if (!c || !box) return;
      if (ta.selectionStart !== ta.selectionEnd) { closeComp(); return; }
      const res = McuComplete.list(boardOf(c), ta.value, ta.selectionStart, netsOf(c), { forced });
      if (!res) { closeComp(); if (forced) setStatus("idle", "Nothing to complete here"); return; }
      CP.res = res; CP.k = 0; CP.forced = !!forced;
      const KIND = { fn: "ƒ", method: "ƒ", net: "⏚", pin: "●", const: "#", key: "·", own: "x", snip: "…", obj: "○", header: "h" };
      box.innerHTML = `<ul role="listbox" id="cd-comp-list" aria-label="Completions">${res.items.map((it, k) => `<li role="option" id="cd-comp-${k}" data-k="${k}" class="cd-ci k-${it.kind}" aria-selected="${k === 0}"><span class="cd-ck" aria-hidden="true">${KIND[it.kind] || ""}</span><span class="cd-cl">${escH(it.label)}</span><span class="cd-cd">${escH(it.detail)}</span></li>`).join("")}</ul><div class="cd-cdoc" id="cd-comp-doc"></div>`;
      box.hidden = false; ta.setAttribute("aria-expanded", "true");
      const xy = caretXY(ta, res.from), area = ta.parentElement, w = box.offsetWidth, h = box.offsetHeight;
      box.style.left = Math.max(0, Math.min(xy.x, area.clientWidth - w - 4)) + "px";
      box.style.top = (xy.y + h > area.clientHeight - 2 && xy.y - xy.lh - h > 0 ? xy.y - xy.lh - h : xy.y) + "px";
      markComp();
    }
    function markComp() {
      const res = CP.res; if (!res) return;
      const ta = $("cd-text"), it = res.items[CP.k];
      $("cd-comp").querySelectorAll(".cd-ci").forEach((li, k) => { li.setAttribute("aria-selected", String(k === CP.k)); if (k === CP.k) li.scrollIntoView({ block: "nearest" }); });
      ta.setAttribute("aria-activedescendant", "cd-comp-" + CP.k);
      $("cd-comp-doc").textContent = it.doc || (it.kind === "snip" ? it.detail : ""); $("cd-comp-doc").hidden = !$("cd-comp-doc").textContent;
    }
    function takeComp(k) {
      const res = CP.res, ta = $("cd-text"); if (!res) return;
      const o = McuComplete.apply(ta.value, res, res.items[k === undefined ? CP.k : k]);
      closeComp(); ta.focus(); ta.setRangeText(o.code.slice(res.from, o.code.length - (ta.value.length - res.to)), res.from, res.to, "end"); ta.setSelectionRange(o.caret, o.caret);
      onInput(true);
      if (ta.value[o.caret] === ")" && ta.value[o.caret - 1] === "(") CP.over = o.caret;
    }
    function onKey(e) {
      const ta = e.target;
      if ((e.ctrlKey || e.metaKey) && (e.key === " " || e.code === "Space")) { e.preventDefault(); showComp(true); return; }
      if (CP.res) {
        const n = CP.res.items.length;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); CP.k = (CP.k + (e.key === "ArrowDown" ? 1 : n - 1)) % n; markComp(); return; }
        if (e.key === "PageDown" || e.key === "PageUp") { e.preventDefault(); CP.k = Math.max(0, Math.min(n - 1, CP.k + (e.key === "PageDown" ? 8 : -8))); markComp(); return; }
        if ((e.key === "Enter" || e.key === "Tab") && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); takeComp(); return; }
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeComp(); return; }
        if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Home" || e.key === "End") closeComp();
      }
      // the ")" completion wrote is typed over, not doubled
      if (e.key === ")" && CP.over >= 0 && ta.selectionStart === ta.selectionEnd && ta.value[ta.selectionStart] === ")" && ta.selectionStart >= CP.over && !/\n/.test(ta.value.slice(CP.over, ta.selectionStart))) { e.preventDefault(); ta.setSelectionRange(ta.selectionStart + 1, ta.selectionStart + 1); CP.over = -1; return; }
      if (e.key === "Escape") { ta.dataset.free = "1"; $("cd-keys").textContent = "Tab now leaves the editor"; return; }
      if (e.key === "Tab" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (ta.dataset.free) return;   // after Esc, Tab moves on (no keyboard trap)
        e.preventDefault();
        const v = ta.value, a = ta.selectionStart, b = ta.selectionEnd, ls = v.lastIndexOf("\n", a - 1) + 1;
        if (a === b && !e.shiftKey) { ta.setRangeText("  ", a, b, "end"); }
        else {
          const block = v.slice(ls, b), out = e.shiftKey ? block.replace(/^ {1,2}/gm, "") : block.replace(/^/gm, "  ");
          ta.setRangeText(out, ls, b, "select");
        }
        onInput(true); return;
      }
      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) {
        // the new line starts where this one does, two further in after a {
        const v = ta.value, a = ta.selectionStart, ls = v.lastIndexOf("\n", a - 1) + 1, line = v.slice(ls, a), ind = /^[ \t]*/.exec(line)[0] + (/\{\s*$/.test(line) ? "  " : "");
        e.preventDefault(); ta.setRangeText("\n" + ind, a, ta.selectionEnd, "end"); onInput(true); return;
      }
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.stopPropagation(); runSketch(); return; }
      if (e.key === "}" ) {
        const v = ta.value, a = ta.selectionStart, ls = v.lastIndexOf("\n", a - 1) + 1;
        if (/^ {2,}$/.test(v.slice(ls, a))) { e.preventDefault(); ta.setRangeText("}", a - 2, ta.selectionEnd, "end"); onInput(); }
      }
    }

    // ---- the serial monitor ----
    function showSerial() { const has = showText(); showPlot(!!has); showWeb(); }
    // the monitor's text and notes; true when a run's output is shown (the plotter can take its place)
    function showText() {
      const pre = $("cd-serial"), note = $("cd-serial-note"), baud = $("cd-baud"); if (!pre) return false;
      const hid = $("cd-hid"); if (hid) hid.hidden = true;
      const c = current(), run = M.run, busy = !!(S.tran && S.tran.job);
      const say = (html, cls) => { note.innerHTML = html; note.className = "cd-note" + (cls ? " " + cls : ""); note.hidden = !html; };
      pre.setAttribute("aria-busy", String(busy));
      baud.textContent = run && run.baud ? `${run.baud} baud` : "";
      $("btn-cd-copy").hidden = !(run && run.serial.length);
      $("cd-times-wrap").hidden = !(run && run.serial.length);
      if (!c) { pre.textContent = ""; say(""); return; }
      if (RB.on) return realText(pre, say, baud);
      if (busy && M.fromHere) { pre.textContent = ""; say(`Running… ${Math.floor((S.tran.progress || 0) * 100)} %`); return; }
      if (L.starting) { pre.textContent = ""; say("Starting the live run…"); return; }
      if (M.runError) { pre.textContent = ""; say(`The run did not finish: ${escH(M.runError)} <button type="button" class="btn" data-act="run">Run again</button>`, "bad"); return; }
      if (!run) { pre.textContent = ""; say("Nothing yet. ▶ Run sketch runs the sketch with the circuit for the time set above; what it prints with Serial.print() appears here. <a href=\"help.html#sim-mcu\" target=\"_blank\" rel=\"noopener\">How it works</a>"); return; }
      let text = "";
      const all = opts.who === "all" && boards().length > 1 ? (L.on && L.last && L.last.mcu) || (lastResult && lastResult.mcu) : null;
      if (all) {
        // every board's lines in the order they were printed, each with its board in front
        const rows = []; boards().forEach(b => { const r = b.id === c.id ? run : all[b.id]; if (r) r.serial.forEach(q => rows.push({ t: q.t, s: q.s, who: desig(b) })); });
        rows.sort((a, b) => a.t - b.t);
        rows.forEach(q => q.s.replace(/\n$/, "").split("\n").forEach(ln => { text += `${opts.times ? `[${q.t.toFixed(3)} s] ` : ""}${q.who}: ${ln}\n`; }));
      } else if (opts.times) { let open = false; run.serial.forEach(q => q.s.split(/(?<=\n)/).forEach((ln, i) => { text += (open && i === 0 ? "" : `[${q.t.toFixed(3)} s] `) + ln; open = !ln.endsWith("\n"); })); }
      else text = run.serial.map(q => q.s).join("");
      pre.textContent = text;
      // a Leonardo or a Micro as a keyboard and a mouse: what the computer got, under what was printed
      const keys = run.hid && run.hid.length && root.McuAvr ? root.McuAvr.hidText(run.hid, opts.times) : "";
      if (hid) { hid.hidden = !keys; $("cd-hid-log").textContent = keys; }
      const notes = [];
      if (L.on) notes.push(`Live: ${L.t.toFixed(1)} s${L.speed < 0.9 ? `, at ${L.speed < 0.095 ? L.speed.toFixed(2) : L.speed.toFixed(1)} of real time (the circuit takes longer to work out than it runs)` : ""}. Click a switch or a button on the sheet, turn a pot, type to the sketch below.`);
      else if (L.why) notes.push(`Run live stopped at ${L.t.toFixed(1)} s: ${escH(L.why)}.`);
      else if (M.stale) notes.push(`From the run before your last change. <button type="button" class="btn" data-act="run">Run again</button>`);
      if (!run.powered && !run.serial.length) notes.push(boardOf(c).power.usb ? "The board had no supply in this run, so the sketch did not start: power it from USB (Powered from, in the inspector), or feed its VIN or 5V pin." : "The board had no supply in this run, so the sketch did not start: feed its supply pins from the circuit (this board has no USB).");
      else if (run.boot) notes.push(`The board did not start its sketch: ${escH(run.boot)}.`);
      else if (!run.ok) notes.push("The sketch has errors, so it did not run.");
      else if (run.error) notes.push(`The sketch stopped at line ${run.error.line}: ${escH(run.error.msg)}.`);
      else if (!run.serial.length && !keys) notes.push(run.baud ? "The sketch printed nothing in this run." : "The sketch has no Serial.begin(), so it prints nothing.");
      const ids = l => l.map(id => { const b = S.comps.find(k => k.id === id); return b ? desig(b) : id; }).join(", ");
      const B0 = boardOf(c);
      ((run.uart && run.uart.ports) || []).forEach(q => {
        const pn = k => (k ? B0.pinName(k) : "");
        if (q.port === 0) {
          if (q.to.length) notes.push(`Its TX pin is wired to the RX pin of ${ids(q.to)}: what this sketch prints, ${q.to.length > 1 ? "they read" : "that board reads"}.`);
          if (q.from.length) notes.push(`Its RX pin is wired to the TX pin of ${ids(q.from)}: Serial.read() takes what ${q.from.length > 1 ? "they print" : "that board prints"}.`);
        }
        if (q.wire) notes.push(`${q.name} read ${q.wire} byte${q.wire > 1 ? "s" : ""} from the wire on ${pn(q.rx)}, bit by bit at ${q.baud} baud.`);
        if (q.port === 0) return;
        if (q.begun) {
          if (q.to.length) notes.push(`${q.name} sends on ${pn(q.tx)} to ${ids(q.to)}.`);
          if (q.from.length) notes.push(`${q.name} hears ${ids(q.from)} on ${pn(q.rx)}.`);
        } else if (q.to.length || q.from.length) {
          notes.push(B0.usbSerial ? `On this board Serial is the USB port only. Pins ${pn(q.rx)} and ${pn(q.tx)}, wired to ${ids([...new Set(q.to.concat(q.from))])}, are ${q.name}: use ${q.name}.begin() and ${q.name}.print() to talk over them.`
            : `Pins ${[pn(q.rx), pn(q.tx)].filter(Boolean).join(" and ")}, wired to ${ids([...new Set(q.to.concat(q.from))])}, are ${q.name}, which this sketch has not begun.`);
        }
      });
      if (run.doubt && !run.boot) notes.push(`The real board may not start: ${escH(run.doubt)}.`);
      if (run.ok && run.powered && !run.error && !run.boot) notes.push(`${run.loops ? `loop() ran ${run.loops.toLocaleString("en-US")} time${run.loops === 1 ? "" : "s"}` : run.setup ? "loop() was still in its first pass when the run ended" : "setup() was still running when the run ended"}${restarts(run)}. <button type="button" class="btn" data-act="plot">Show the waveforms</button>`);
      if (run.ok && run.powered && !run.boot) sleepNotes(run, L.on ? null : lastResult).forEach(q => notes.push(q));
      if (run.web && run.web.up && !run.boot) { const w = run.web; notes.push(`WiFi: ${w.sta ? `joined "${escH(w.ssid)}"` : `its own network "${escH(w.ap)}"`}, the board is at ${escH(w.ip)}${w.server ? (w.listening ? `. <button type="button" class="btn" data-act="web">Show its web page</button>` : ". Its server has not begun yet.") : ""}`); }
      say(notes.join("<br>"), M.stale && !L.on ? "warn" : "");
      if (!L.on || pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40 || !L.scrolled) pre.scrollTop = pre.scrollHeight;
      L.scrolled = true;
      return true;
    }

    // ---- the serial plotter: the numbers the sketch prints, as curves over the run's time (serial-plot.js) ----
    // PL.hidden: the curves switched off in the legend; cursor: the time read out (pointer or arrow keys)
    const PL = { data: null, geo: null, hidden: new Set(), cursor: null, keys: false, names: "" };
    const PL_COLORS = ["#00e5ff", "#ffb300", "#c792ea", "#3fb950", "#ff6b81", "#82aaff", "#f78c6c", "#c3e88d"];
    function showPlot(has) {
      const btn = $("btn-cd-plot"), box = $("cd-plot"); if (!btn) return;
      const on = !!opts.plot && has, run = M.run;
      btn.setAttribute("aria-pressed", String(!!opts.plot)); btn.classList.toggle("active", !!opts.plot);
      $("cd-serial").hidden = on; box.hidden = !on; $("cd-ser-box").classList.toggle("plotting", on); $("cd-plot-span").hidden = !on;
      $("btn-cd-copy").textContent = on ? "Copy numbers" : "Copy output";
      $("btn-cd-copy").title = on ? "Copy the plotted numbers as a table (CSV): a row a time, a column a curve" : "Copy everything the sketch printed";
      if (!on) { PL.data = null; return; }
      $("cd-times-wrap").hidden = true;
      const rows = RB.on ? RB.rows : run.serial;
      const data = PL.data = SerialPlot.parse(rows, { end: !L.on && !RB.on });
      $("btn-cd-copy").hidden = !data.series.length;
      const empty = $("cd-plot-empty"), chart = $("cd-plot-chart"), legend = $("cd-plot-legend"), none = !data.series.length;
      empty.hidden = !none; chart.hidden = none; legend.hidden = none; $("cd-plot-span").hidden = none; $("cd-plot-read").hidden = none;
      if (none) {
        PL.names = ""; legend.innerHTML = "";
        const left = data.skipped ? ` ${data.skipped.toLocaleString("en-US")} line${data.skipped === 1 ? "" : "s"} printed in this run ${data.skipped === 1 ? "has" : "have"} no numbers the plotter can read (the first: “${escH(data.sample)}”).` : "";
        empty.innerHTML = `<span>No numbers to plot${rows.length ? "" : " yet"}.</span>${left ? ` <span>${left.trim()}</span>` : ""} <span>The plotter draws lines such as these, each printed with Serial.println():</span> <code>512</code> <code>512,300</code> <code>Temp:23.5,Hum:40</code> <a href="help.html#sim-mcu" target="_blank" rel="noopener">How it works</a>`;
        return;
      }
      // the legend is brought up to date in place: a key replaced under the pointer would lose the click on it
      const names = data.series.map(q => q.name).join("\n");
      if (names !== PL.names) {
        PL.names = names; [...PL.hidden].forEach(n => { if (!data.series.some(q => q.name === n)) PL.hidden.delete(n); });
        legend.innerHTML = data.series.map((q, k) => `<button type="button" class="sp-key" data-k="${k}"><i style="background:${PL_COLORS[k % PL_COLORS.length]}" aria-hidden="true"></i><span></span> <b></b></button>`).join("");
        data.series.forEach((q, k) => { legend.children[k].children[1].textContent = q.name; });
      }
      data.series.forEach((q, k) => {
        const el = legend.children[k], off = PL.hidden.has(q.name), last = q.y[q.y.length - 1], txt = `${SerialPlot.fmt(last)}${q.unit && last !== null ? ` ${q.unit}` : ""}`;
        if (el.children[2].textContent !== txt) el.children[2].textContent = txt;
        el.setAttribute("aria-pressed", String(!off)); el.title = off ? `Show the curve ${q.name}` : `Hide the curve ${q.name}: the scale then fits the others`;
      });
      drawPlot();
    }
    function drawPlot() {
      const chart = $("cd-plot-chart"), data = PL.data; if (!chart || !data || chart.hidden) return;
      const colors = {}; data.series.forEach((q, k) => { colors[q.name] = PL_COLORS[k % PL_COLORS.length]; });
      const span = +opts.plotSpan || 0, w = chart.clientWidth, h = chart.clientHeight; if (w < 40 || h < 40) return;
      PL.geo = SerialPlot.svg(data, { w, h, colors, hidden: PL.hidden, span, end: L.on ? Math.max(L.t, data.last) : null, cursor: PL.cursor });
      chart.innerHTML = PL.geo.svg;
      const read = $("cd-plot-read"); let txt, more = "";
      if (PL.cursor !== null && PL.cursor >= PL.geo.t0 && PL.cursor <= PL.geo.t1) {
        const at = SerialPlot.near(data, PL.cursor).filter(p => !PL.hidden.has(p.name) && p.t !== null);
        txt = `At ${PL.cursor.toFixed(3)} s: ` + at.map(p => { const q = data.series.find(k => k.name === p.name); return `${p.name} ${SerialPlot.fmt(p.y)}${q.unit && p.y !== null ? ` ${q.unit}` : ""}`; }).join(" · ");
      } else {
        txt = `${data.lines.toLocaleString("en-US")} line${data.lines === 1 ? "" : "s"} plotted, ${PL.geo.t0.toFixed(2)} to ${PL.geo.t1.toFixed(2)} s`
          + (data.skipped ? `; ${data.skipped.toLocaleString("en-US")} without numbers left out` : "") + (PL.hidden.size ? `; ${PL.hidden.size} hidden` : "");
        if (data.skipped) more = `The first line left out: “${data.sample}”`;
      }
      if (read.textContent !== txt) { read.textContent = txt; read.title = more || txt; }
    }
    // every time a shown curve has a point at, in order: what the arrow keys step through
    function plotTimes() {
      const g = PL.geo, set = new Set(); if (!PL.data || !g) return [];
      PL.data.series.forEach(q => { if (!PL.hidden.has(q.name)) q.t.forEach(t => { if (t >= g.t0 && t <= g.t1) set.add(t); }); });
      return [...set].sort((a, b) => a - b);
    }
    function plotWire() {
      const chart = $("cd-plot-chart");
      $("btn-cd-plot").addEventListener("click", () => { opts.plot = !opts.plot; if (opts.plot) opts.web = false; save(); PL.cursor = null; syncTools(); showSerial(); });
      initWeb();
      $("cd-plot-span").value = String(+opts.plotSpan || 0);
      $("cd-plot-span").addEventListener("change", e => { opts.plotSpan = +e.target.value; save(); PL.cursor = null; drawPlot(); });
      $("cd-plot-legend").addEventListener("click", e => {
        const b = e.target.closest(".sp-key"); if (!b || !PL.data) return;
        const q = PL.data.series[+b.dataset.k]; if (!q) return;
        if (PL.hidden.has(q.name)) PL.hidden.delete(q.name); else PL.hidden.add(q.name);
        showSerial();
      });
      const snap = t => { const ts = plotTimes(); if (!ts.length) return null; let best = ts[0]; ts.forEach(x => { if (Math.abs(x - t) < Math.abs(best - t)) best = x; }); return best; };
      chart.addEventListener("pointermove", e => {
        const g = PL.geo; if (!g) return;
        const x = e.clientX - chart.getBoundingClientRect().left, t = g.t0 + (x - g.L) / (g.w - g.L - g.R) * (g.t1 - g.t0);
        const c = x < g.L - 4 || x > g.w - g.R + 4 ? null : snap(t);
        if (c !== PL.cursor) { PL.cursor = c; PL.keys = false; drawPlot(); }
      });
      chart.addEventListener("pointerleave", () => { if (PL.cursor !== null && !PL.keys) { PL.cursor = null; drawPlot(); } });
      chart.addEventListener("keydown", e => {
        const ts = plotTimes(); if (!ts.length) return;
        let i = PL.cursor === null ? -1 : ts.findIndex(t => t >= PL.cursor - 1e-12);
        if (e.key === "ArrowRight") i = i < 0 ? ts.length - 1 : Math.min(ts.length - 1, i + (e.shiftKey ? 10 : 1));
        else if (e.key === "ArrowLeft") i = i < 0 ? ts.length - 1 : Math.max(0, i - (e.shiftKey ? 10 : 1));
        else if (e.key === "Home") i = 0; else if (e.key === "End") i = ts.length - 1;
        else if (e.key === "Escape" && PL.cursor !== null) { e.preventDefault(); e.stopPropagation(); PL.cursor = null; PL.keys = false; drawPlot(); return; }
        else return;
        e.preventDefault(); PL.cursor = ts[i]; PL.keys = true; drawPlot();
      });
      if (window.ResizeObserver) new ResizeObserver(() => { if (!$("cd-plot").hidden) drawPlot(); }).observe(chart);
    }

    // ---- the web page: what the sketch's web server (mcu-libs.js net) gives a browser ----
    // The sketch's answers come with the run's report (run.web.log). The page is shown in a sandboxed frame with no
    // origin of its own: its scripts run, but reach neither this app nor its storage. A small script put in front
    // of the page hands its links, forms, fetch() and XMLHttpRequest to this window, which asks the sketch while
    // Run live is on. Addresses outside the board lead nowhere (the made-up network has no Internet).
    const WB = { seq: 0, shown: null, token: "", told: new Set(), timer: 0, hops: 0, asked: "", note: "", noteCls: "" };
    const WEB_BASE = "http://board.invalid";
    const hasServer = c => !!c && /\b(WebServer|ESP8266WebServer|WiFiServer|NetworkServer)\b/.test(String(c.params.code || ""));
    const webOf = () => (M.run && M.run.web) || null;
    // the names the board answers to: a link written with one of them stays on the board
    const webHosts = () => { const w = webOf(), l = ["192.168.1.50", "192.168.4.1"]; if (w && w.ip) l.push(w.ip); if (w && w.mdns) l.push(String(w.mdns).toLowerCase() + ".local"); return [...new Set(l)]; };
    const bridge = (token, path, hosts) => `<base href="${WEB_BASE}/"><script>(function(){var T=${JSON.stringify(token)},B=${JSON.stringify(WEB_BASE)},P=${JSON.stringify(path)},O=B,H=${JSON.stringify(hosts || [])};
function abs(u){try{var a=new URL(u,B+P);if(a.origin!==O&&/^https?:$/.test(a.protocol)&&H.indexOf(a.hostname.toLowerCase())>=0)a=new URL(a.pathname+a.search+a.hash,B);return a}catch(e){return null}}
function send(m){m.tubecadWeb=T;parent.postMessage(m,"*")}
function go(method,u,body,type){var a=abs(u);if(!a)return;if(a.origin!==O){send({kind:"ext",url:a.href});return}send({kind:"nav",method:method,url:a.pathname+a.search,body:body||"",type:type||""})}
document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a||e.defaultPrevented)return;var h=a.getAttribute("href");if(!h||h.charAt(0)==="#"||/^javascript:/i.test(h))return;e.preventDefault();go("GET",h)},false);
document.addEventListener("submit",function(e){if(e.defaultPrevented)return;var f=e.target;e.preventDefault();var F=new FormData(f,e.submitter||undefined),d=new URLSearchParams(F).toString(),m=(f.getAttribute("method")||"GET").toUpperCase(),u=f.getAttribute("action")||P,pl=/text\\/plain/i.test(f.getAttribute("enctype")||"");if(m==="GET"){var a=abs(u);if(a){a.search=d;go("GET",a.href)}}else if(pl){var t="";F.forEach(function(v,k){t+=k+"="+v+"\\r\\n"});go("POST",u,t,"text/plain")}else go("POST",u,d)},false);
var wait={},n=0;
addEventListener("message",function(e){var d=e.data;if(!d||d.tubecadWeb!==T||!wait[d.rid])return;var w=wait[d.rid];delete wait[d.rid];w(d)});
function ask(method,u,body,cb,type){var a=abs(u);if(!a||a.origin!==O){setTimeout(function(){cb({status:0,body:"",type:""})},0);return}var rid=++n;wait[rid]=cb;send({kind:"xhr",rid:rid,method:method,url:a.pathname+a.search,body:body==null?"":String(body),type:type||""})}
window.fetch=function(u,o){o=o||{};if(u&&u.url)u=u.url;return new Promise(function(res,rej){var ct="";try{ct=new Headers(o.headers||{}).get("content-type")||""}catch(e){}if(!ct&&o.body&&typeof o.body==="string"&&!/^[^=&\\s]+=/.test(o.body))ct="text/plain";ask(String(o.method||"GET").toUpperCase(),String(u),o.body,function(d){if(!d.status){rej(new TypeError("Failed to fetch"));return}res(new Response(d.status===204||d.status===304?null:d.body,{status:d.status,headers:{"Content-Type":d.type||"text/plain"}}))},ct)})};
function X(){this.readyState=0;this.status=0;this.statusText="";this.responseText="";this.response="";this.responseType="";this.timeout=0;this.onreadystatechange=null;this.onload=null;this.onerror=null;this.onloadend=null;this._h={}}
X.prototype.open=function(m,u){this._m=String(m).toUpperCase();this._u=u;this.readyState=1};
X.prototype.setRequestHeader=function(k,v){if(/^content-type$/i.test(k))this._ct=String(v)};X.prototype.overrideMimeType=function(){};X.prototype.abort=function(){};
X.prototype.getResponseHeader=function(k){return /^content-type$/i.test(k)?this._t||null:null};X.prototype.getAllResponseHeaders=function(){return this._t?"content-type: "+this._t+"\\r\\n":""};
X.prototype.addEventListener=function(k,f){(this._h[k]=this._h[k]||[]).push(f)};X.prototype.removeEventListener=function(k,f){this._h[k]=(this._h[k]||[]).filter(function(g){return g!==f})};
X.prototype.send=function(b){var x=this;ask(x._m,x._u,b,function(d){x.status=d.status;x.statusText=d.status===200?"OK":"";x._t=d.type;x.responseText=d.body||"";x.response=x.responseType==="json"?(function(){try{return JSON.parse(d.body)}catch(e){return null}})():x.responseText;x.readyState=4;var ok=!!d.status,ev={target:x,currentTarget:x,type:ok?"load":"error"};
[["onreadystatechange","readystatechange"],[ok?"onload":"onerror",ok?"load":"error"],["onloadend","loadend"]].forEach(function(q){try{if(x[q[0]])x[q[0]](ev);(x._h[q[1]]||[]).forEach(function(f){f.call(x,ev)})}catch(err){setTimeout(function(){throw err},0)}})},x._ct||"")};
X.UNSENT=0;X.OPENED=1;X.HEADERS_RECEIVED=2;X.LOADING=3;X.DONE=4;X.prototype.UNSENT=0;X.prototype.OPENED=1;X.prototype.DONE=4;
window.XMLHttpRequest=X;
function pics(){[].forEach.call(document.querySelectorAll("img[src]"),function(i){var h=i.getAttribute("src");if(!h||/^data:/i.test(h)||i._asked)return;var a=abs(h);if(!a||a.origin!==O)return;i._asked=1;ask("GET",h,"",function(d){if(d.status===200)i.src="data:"+((d.type||"image/svg+xml").split(";")[0])+";charset=utf-8,"+encodeURIComponent(d.body)})})}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",pics);else pics();
})();</scr` + `ipt>`;
    const webSay = (html, cls) => { const el = $("cd-web-status"); if (el.innerHTML !== html) el.innerHTML = html; el.className = "cd-note" + (cls ? " " + cls : ""); };
    const HTTP_WORDS = { 200: "OK", 201: "Created", 204: "No Content", 301: "Moved Permanently", 302: "Found", 303: "See Other", 304: "Not Modified", 307: "Temporary Redirect", 400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 500: "Internal Server Error", 503: "Service Unavailable" };
    const bytesText = n => (n < 1000 ? `${n} byte${n === 1 ? "" : "s"}` : `${(n / 1000).toFixed(n < 10000 ? 1 : 0)} kB`);
    // a request to the sketch from the page or its address bar; kind "nav" (a page to show) or "xhr" (the page's script asks)
    function webAsk(kind, method, url, body, rid, type) {
      const c = current(); if (!c) return false;
      if (!L.on) {
        if (kind === "xhr") return false;
        WB.note = `<span>The page answers while the circuit runs: start it and open ${escH(url)} again.</span> <button type="button" class="btn" data-act="live">▶ Run live</button>`; WB.noteCls = "warn"; showWeb(); return false;
      }
      const id = (kind === "xhr" ? "x" : "n") + (++WB.seq) + (kind === "xhr" ? ":" + rid : "");
      if (kind === "nav") { WB.asked = id; WB.note = `Asking for ${escH(url)}…`; WB.noteCls = ""; clearTimeout(WB.timer); $("cd-web-url").value = url; showWeb(); }
      post({ op: "http", id: c.id, q: { id, method, url, body: body || "", type: body ? (type && /^[\w.+/-]+(;[^\n]{0,40})?$/.test(type) ? type : "application/x-www-form-urlencoded") : "" } });
      return true;
    }
    // the page of one answer into the frame
    function webRender(e) {
      const f = $("cd-web-view"), type = String(e.type || "").toLowerCase();
      WB.token = Math.random().toString(36).slice(2) + Date.now().toString(36); WB.from = WB.seq;   // answers to the page before stay away from this one
      clearTimeout(WB.timer);
      const path = e.url.split("?")[0];
      let body = e.body || "", doc;
      if (e.error && !body) doc = "";
      else if (/html/.test(type) || (!type && /<\s*(html|body|h1|p|a|div)\b/i.test(body))) {
        // a page that asks to be loaded again (meta refresh): done here, in the run's time
        const m = /<meta[^>]+http-equiv\s*=\s*["']?refresh["']?[^>]*>/i.exec(body);
        if (m) {
          const c = /content\s*=\s*["']?\s*(\d+(?:\.\d+)?)\s*(?:[;,]\s*url\s*=\s*['"]?([^"'>\s]+))?/i.exec(m[0]);
          body = body.replace(m[0], "");
          if (c && L.on) { const tok = WB.token, to = c[2] ? (() => { try { const u = new URL(c[2], WEB_BASE + path); return u.origin === WEB_BASE ? u.pathname + u.search : null; } catch (x) { return null; } })() : e.url; if (to) WB.timer = setTimeout(() => { if (WB.token === tok && L.on && opts.web && !$("cd-pane").hidden) webAsk("nav", "GET", to); }, Math.max(0.5, +c[1]) * 1000); }
        }
        const br = bridge(WB.token, path, webHosts()), h = /<head[^>]*>/i.exec(body);
        doc = h ? body.slice(0, h.index + h[0].length) + br + body.slice(h.index + h[0].length) : br + body;
      } else doc = `<pre style="font:13px/1.45 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word;margin:8px">${escH(body)}</pre>`;
      f.srcdoc = `<!doctype html>${doc}`;
    }
    function showWeb() {
      const btn = $("btn-cd-web"), box = $("cd-web"); if (!btn) return;
      const c = current(), w = webOf(), can = !!w || hasServer(c);
      btn.hidden = !can;
      const on = !!opts.web && can;
      btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("active", on);
      $("cd-ser-box").classList.toggle("webbing", on); box.hidden = !on;
      const head = document.querySelector("#cd-ser-box .cd-side-head b"); if (head) head.textContent = on ? "Web page" : "Serial monitor";
      $("cd-ser-box").setAttribute("aria-label", on ? "Web page" : "Serial monitor");
      if (!on) { clearTimeout(WB.timer); return; }
      // the monitor's own controls make way
      ["cd-baud", "cd-times-wrap", "btn-cd-copy", "cd-who", "cd-plot-span"].forEach(id => { const el = $(id); if (el) { if (id === "cd-baud") el.textContent = ""; else el.hidden = true; } });
      $("cd-web-host").textContent = `http://${w && w.ip ? w.ip : "192.168.1.50"}${w && w.port && w.port !== 80 ? ":" + w.port : ""}`;
      const log = w ? w.log : [];
      // the page's own requests: each answer back to its script, once
      log.forEach(e => { const m = /^x(\d+):(\d+)$/.exec(String(e.id)); if (!m || WB.told.has(e.id)) return; if (+m[1] <= (WB.from || 0)) return; WB.told.add(e.id); const f = $("cd-web-view"); if (f.contentWindow) f.contentWindow.postMessage({ tubecadWeb: WB.token, rid: +m[2], status: e.status, type: e.type || "", body: e.body || "" }, "*"); });
      const pages = log.filter(e => !/^x\d+:/.test(String(e.id))), e = pages[pages.length - 1] || null;
      // a live run: the first page is asked for as soon as the server listens
      if (L.on && w && w.up && w.listening && !pages.length && WB.auto !== L.gen) { WB.auto = L.gen; WB.hops = 0; webAsk("nav", "GET", "/"); return; }
      const key = e ? `${e.id}@${e.t}` : null;
      if (key !== WB.shown) {
        WB.shown = key;
        if (e) {
          // a redirect is followed, as a browser does (while the run goes on)
          const redirect = e.status >= 301 && e.status <= 308 && e.status !== 304 && e.location;
          if (redirect && L.on && WB.hops < 5) { WB.hops++; let to = null; try { const u = new URL(e.location, WEB_BASE + e.url.split("?")[0]); to = u.origin === WEB_BASE ? u.pathname + u.search : null; } catch (x) { to = null; } if (to) { webAsk("nav", "GET", to); return; } }
          WB.hops = 0; WB.note = ""; $("cd-web-url").value = e.url;
          webRender(e);
        } else $("cd-web-view").srcdoc = "";
      }
      const scr = e && /<script\b/i.test(e.body || "");
      if (WB.note) webSay(WB.note, WB.noteCls);
      else if (e && e.error) webSay(`No page for ${escH(e.url)}: ${escH(e.error)}.`, "bad");
      else if (e) webSay(`<span>${escH(e.method)} ${escH(e.url)} at ${fmtT(e.t)}: ${e.status} ${HTTP_WORDS[e.status] || ""} · ${escH((e.type || "no type").split(";")[0])} · ${bytesText((e.body || "").length)} · answered in ${fmtT(Math.max(0, e.tr - e.t))}${e.status >= 301 && e.status <= 308 && e.location ? ` · it sends the browser on to ${escH(e.location)}` : ""}${L.on ? "" : "."}</span>${L.on ? "" : ` <span>Its links and forms ask the sketch while the circuit runs:</span> <button type="button" class="btn" data-act="live">▶ Run live</button>`}${scr && !L.on ? " <span>The page's script asks the sketch then, too.</span>" : ""}`, e.status >= 400 ? "warn" : "");
      else if (!M.run) webSay(`Nothing yet. ▶ Run sketch shows the first page the sketch's server gives; with ▶ Run live the page's links, buttons and forms work. <a href="help.html#sim-mcu-web" target="_blank" rel="noopener">How it works</a>`);
      else if (!w) webSay(M.run.error ? "The sketch stopped before its server answered." : "The sketch has not started its WiFi in this run.", "warn");
      else if (!w.up) webSay(w.wifi ? "The board has not joined the network yet." : "The sketch has not called WiFi.begin(name, password) or WiFi.softAP(name), so the board is on no network.", "warn");
      else if (!w.listening) webSay("The board is on the network, but its server has not begun: call server.begin() in setup().", "warn");
      else webSay(L.on ? `The server listens at ${escH(w.ip)}${w.mdns ? ` (${escH(w.mdns)}.local)` : ""}. Press Open to ask for the page.` : "The server listens, but no page was asked for in this run.");
    }
    const fmtT = t => (t < 1e-3 ? `${Math.round(t * 1e6)} µs` : t < 1 ? `${+(t * 1e3).toPrecision(3)} ms` : `${+t.toFixed(2)} s`);
    function initWeb() {
      $("btn-cd-web").addEventListener("click", () => { opts.web = !opts.web; if (opts.web) opts.plot = false; save(); syncTools(); showSerial(); });
      $("cd-web-form").addEventListener("submit", e => { e.preventDefault(); let u = $("cd-web-url").value.trim() || "/"; u = u.replace(/^https?:\/\/[^/]*/i, ""); if (u[0] !== "/") u = "/" + u; WB.hops = 0; webAsk("nav", "GET", u); });
      $("cd-web-status").addEventListener("click", e => { const a = e.target.closest("[data-act=live]"); if (a && !L.on && !L.starting) { WB.note = ""; toggleLive(); } });
      window.addEventListener("message", e => {
        const f = $("cd-web-view"), d = e.data;
        if (!f || e.source !== f.contentWindow || !d || d.tubecadWeb !== WB.token) return;
        if (d.kind === "nav") { WB.hops = 0; webAsk("nav", String(d.method || "GET").toUpperCase(), String(d.url || "/").slice(0, 2000), String(d.body || "").slice(0, 20000), 0, String(d.type || "")); }
        else if (d.kind === "xhr") { if (!webAsk("xhr", String(d.method || "GET").toUpperCase(), String(d.url || "/").slice(0, 2000), String(d.body || "").slice(0, 20000), d.rid | 0, String(d.type || ""))) { /* nothing runs: the request stays without an answer, as with a board switched off */ } }
        else if (d.kind === "ext") { WB.note = `That link leaves the board (${escH(String(d.url).slice(0, 120))}): the simulated network has no Internet behind it.`; WB.noteCls = "warn"; showWeb(); }
      });
    }

    // ---- test scripts (mcu-test.js): what a hand does on the bench and what should follow, run as one Transient ----
    // The script is kept with the board (params.test). TS.rows: the last run's verdicts; stale: the sketch,
    // the circuit or the script changed since.
    const TS = { open: false, rows: null, errors: [], stale: false, pending: null, tRun: 0, error: "" };
    // the Build pane: the sketch compiled for the real board (mcu-build.js in a worker), its .hex, the upload
    const BD = { open: false, busy: false, step: null, res: null, sig: "", err: "", up: null, worker: null, seq: 0, wait: new Map(), lib: { q: "", items: null, busy: false, err: "", count: 0, date: 0, latest: {}, said: "" } };
    const LIB = CadLib.LIB;
    const partBy = name => { const n = String(name).toUpperCase(); return S.comps.find(k => (desig(k) || "").toUpperCase() === n) || null; };
    const kindOf = c => (LIB[c.type] ? LIB[c.type].name : c.type).replace(/\s*\(.*$/, "").toLowerCase();
    const listOf = (types, max) => { const l = S.comps.filter(k => types(k) && desig(k)).map(k => desig(k)); return l.length ? l.slice(0, max || 8).join(", ") + (l.length > (max || 8) ? "…" : "") : ""; };
    const isSwitch = k => !!(LIB[k.type] && LIB[k.type].flip && k.params && k.params.pos !== undefined);
    const gangOf = c => { const i = String(c.label || "").lastIndexOf("."); return i > 0 ? c.label.slice(0, i) : null; };
    const setPos = (c, pos) => { const g = gangOf(c); S.comps.forEach(k => { if (k === c || (g && k.type === c.type && gangOf(k) === g)) k.params.pos = pos; }); };
    // one step done to the parts' settings, as the sheet does it in Run live: an error in words, or null
    function testAct(a, out) {
      if (a.kind === "send") {
        const b = a.board ? partBy(a.board) : current();
        if (!b || b.type !== "mcu") return `No board ${a.board} on the sheet${boards().length ? ": the boards are " + boards().map(desig).join(", ") : ""}`;
        out.serial.push({ id: b.id, text: a.text }); return null;
      }
      if (a.kind === "http") {
        const b = a.board ? partBy(a.board) : current();
        if (!b || b.type !== "mcu") return `No board ${a.board} on the sheet${boards().length ? ": the boards are " + boards().map(desig).join(", ") : ""}`;
        if (!hasServer(b)) return `${desig(b)}'s sketch starts no web server: a page comes from WebServer or WiFiServer on an ESP32 or ESP8266 board`;
        out.http.push({ id: b.id, q: { id: "t" + a.line, method: a.method, url: a.url, body: a.body || "" } }); return null;
      }
      const c = partBy(a.part);
      if (!c) { const can = listOf(k => k.type === "pot" || k.type === "encoder" || k.type === "irremote" || isSwitch(k)); return `No part ${a.part} on the sheet${can ? `. The ones a test can move: ${can}` : ""}`; }
      const P = c.params, T = c.type;
      if (a.kind === "press" || a.kind === "release") {
        const down = a.kind === "press";
        if (T === "irremote") {
          if (!down) { P.down = ""; return null; }
          const keys = CadLib.irKeys(c), q = a.key ? keys.find(k => k.name.toUpperCase() === a.key.toUpperCase()) : null;
          if (!q) return `${a.key ? `${a.part} has no key ${a.key}` : `Say which key of ${a.part} to press`}: ${keys.slice(0, 12).map(k => k.name).join(", ")}${keys.length > 12 ? "…" : ""}`;
          P.down = q.name; return null;
        }
        if (a.key) return `${a.part} is a ${kindOf(c)}: only a remote control has keys to name`;
        if (T === "encoder") { P.down = down ? "yes" : "no"; return null; }
        if (T === "spst") { setPos(c, down ? "on" : "off"); return null; }
        return `${a.part} is a ${kindOf(c)}: ${a.kind} works on a push button or a switch (on–off), an encoder's knob and a remote control's key`;
      }
      // set / turn
      if (T === "pot") { if (a.frac === undefined) return `${a.part} is a pot: set it to a place on its track, 0 to 100 %`; P.pos = Math.round(a.frac * 1e4) / 1e4; return null; }
      if (T === "encoder") { if (!a.clicks) return `${a.part} is an encoder: turn it by detents (turn ${a.part} 2 right)`; P.pos = (+P.pos || 0) + a.clicks; return null; }
      if (isSwitch(c)) {
        const two = P.pos === "on" || P.pos === "off" ? ["off", "on"] : P.pos === "A" || P.pos === "B" ? ["A", "B"] : null;
        if (a.on !== undefined) { if (!two) return `${a.part} has numbered ways: set it to one of them (set ${a.part} to 2)`; setPos(c, two[a.on ? 1 : 0]); return null; }
        const w = String(a.word || "").toUpperCase();
        if (two) { const hit = two.find(x => x.toUpperCase() === w); if (!hit) return `${a.part} is a ${kindOf(c)}: set it ${two[0] === "off" ? "on or off" : "to A or B (off is A, on is B)"}`; setPos(c, hit); return null; }
        const ways = Math.min(Math.max(Math.round(+P.ways) || 4, 2), 12), n = parseInt(w, 10);
        if (!(n >= 1 && n <= ways) || String(n) !== w) return `${a.part} has ways 1 to ${ways}`;
        setPos(c, String(n)); return null;
      }
      return `${a.part} is a ${kindOf(c)}: a test can set a switch or a pot and turn an encoder`;
    }
    // what a live run takes on the way, from one netlist to the next: the list, or null when the circuit itself differs
    function nlDiff(old, els) {
      if (els.length !== old.length || els.some((e, k) => sigOf(e) !== sigOf(old[k]))) return null;
      const list = [];
      els.forEach((e, k) => {
        if (e.kind === "R" && e.r !== old[k].r) list.push({ id: e.id, r: e.r });
        if (e.live && old[k].live) { const q = { id: e.id }; if (e.live.pos !== old[k].live.pos) q.turn = e.live.pos - old[k].live.pos; if (e.live.down !== old[k].live.down) q.press = e.live.down ? 1 : 0; if (q.turn || q.press !== undefined) list.push(q);
          (e.live.ir || []).forEach((s, n) => { const o = (old[k].live.ir || [])[n]; if (JSON.stringify(s || null) !== JSON.stringify(o || null)) { if (o && s) list.push({ id: e.id, ir: null }); list.push({ id: e.id, ir: s || null }); } }); }
      });
      return list;
    }
    // the script's steps as the run's events: { events, errors: [{ line, msg }] }. The parts' settings are
    // moved step by step and put back: the sheet stays as it was.
    function testEvents(steps) {
      const acts = McuTest.actions(steps), events = [], errors = [];
      const keep = S.comps.map(k => [k, Object.assign({}, k.params)]);
      try {
        let prev = buildNetlist().elements;
        for (let i = 0; i < acts.length;) {
          const t = acts[i].t, ev = { t, list: [], serial: [], http: [] };
          for (; i < acts.length && acts[i].t === t; i++) { const msg = testAct(acts[i], ev); if (msg && !errors.some(e => e.line === acts[i].line)) errors.push({ line: acts[i].line, msg }); }
          const els = buildNetlist().elements, list = nlDiff(prev, els);
          if (list === null) { errors.push({ line: acts[i - 1].line, msg: "This step changes the circuit itself, not a control's place: a test can press, switch and turn what a hand can" }); break; }
          ev.list = list; prev = els;
          if (ev.list.length || ev.serial.length || ev.http.length) events.push(ev);
        }
      } finally { keep.forEach(([k, p]) => { k.params = p; }); }
      return { events, errors };
    }
    // why the sketch started again in the run: its supply, the watchdog, a deep sleep's end, its own restart
    function restarts(run) {
      if (run.resets <= 1) return "";
      const n = { watchdog: 0, wake: 0, restart: 0 }; (run.events || []).forEach(e => { if (n[e.s] !== undefined) n[e.s]++; });
      const drop = run.resets - 1 - n.watchdog - n.wake - n.restart, x = k => `${k} time${k === 1 ? "" : "s"}`, out = [];
      if (n.wake) out.push(`the chip woke from deep sleep ${x(n.wake)} (the sketch starts again from setup() each time)`);
      if (n.watchdog) out.push(`the watchdog restarted the board ${x(n.watchdog)}`);
      if (n.restart) out.push(`the sketch restarted the board ${x(n.restart)}`);
      if (drop > 0) out.push(`the board restarted ${x(drop)} (its supply dropped)`);
      return ", " + out.join(", ");
    }
    // The sleep of the run: the share of the time asleep, the board's own current asleep and awake, its average;
    // and for each battery of the circuit its average current over whole sleep-and-wake cycles, as a life
    const SLEEP_NAMES = { idle: "idle", adc: "ADC noise reduction", standby: "standby", save: "power-save", down: "power-down", light: "light sleep", deep: "deep sleep" };
    const lifeText = h => (h < 1 ? `${Math.round(h * 60)} min` : h < 48 ? `${h < 10 ? h.toFixed(1) : Math.round(h)} h` : h < 24 * 60 ? `${Math.round(h / 24)} days` : h < 24 * 365 * 2 ? `${Math.round(h / 24 / 30.4)} months` : `${(h / 24 / 365).toFixed(1)} years`);
    const amps = i => (i >= 0.1 ? `${i.toFixed(2)} A` : i >= 1e-4 ? `${+(i * 1e3).toPrecision(2)} mA` : `${+(i * 1e6).toPrecision(2)} µA`);
    function sleepNotes(run, result) {
      const p = run.power; if (!p) return [];
      const modes = Object.keys(p.t).filter(k => k !== "run" && k !== "off" && p.t[k] > 0);
      if (!modes.length) return [];
      const on = modes.reduce((q, k) => q + p.t[k], 0) + (p.t.run || 0), slept = on - (p.t.run || 0);
      const avg = (modes.reduce((q, k) => q + p.t[k] * (p.amps[k] || 0), 0) + (p.t.run || 0) * (p.amps.run || 0)) / on;
      const main = modes.slice().sort((a, b) => p.t[b] - p.t[a])[0], share = 100 * slept / on;
      const out = [`Sleep: ${share >= 99.95 ? ">99.9" : share >= 10 ? share.toFixed(1) : share.toPrecision(2)} % of the time (${modes.map(k => SLEEP_NAMES[k] || k).join(", ")}). The board takes ${amps(p.amps[main])} asleep, ${amps(p.amps.run || 0)} awake, ${amps(avg)} on average.${p.rest > 2 * (p.amps[main] - p.rest) && p.rest >= 5e-4 ? ` Asleep, ${amps(p.rest)} of it goes to the board's other parts (regulator, USB chip, lamp), which never sleep.` : ""}`];
      if (!result || !transient.evalTrace) return out;
      const whole = p.starts.length >= 2, a = whole ? p.starts[0] : 0, b = whole ? p.starts[p.starts.length - 1] : Infinity;
      const t = result.t, lib = window.CadLib;
      S.comps.filter(k => k.type === "battery").slice(0, 3).forEach(g => {
        const v = transient.evalTrace(`I(${desig(g)})`); if (!v || !v.y || !t || t.length < 2) return;
        let sum = 0, dur = 0;
        for (let i = 1; i < t.length; i++) { if (t[i - 1] < a || t[i] > b) continue; sum += (v.y[i] + v.y[i - 1]) / 2 * (t[i] - t[i - 1]); dur += t[i] - t[i - 1]; }
        if (!(dur > 0)) return;
        const i = Math.abs(sum / dur), m = lib.BATTERIES[g.params.model] || lib.BATTERIES.PP3, mah = m.mah * Math.min(1, Math.max(0, +g.params.charge));
        if (!(i > 1e-9)) return;
        const h = mah / 1000 / i;
        out.push(`${desig(g)} (${escH(m.use)}, ${Math.round(mah)} mAh left): ${amps(i)} on average${whole ? ` over ${p.starts.length - 1} sleep${p.starts.length === 2 ? "" : "s"}` : ""}, about ${lifeText(h)}${h > 24 * 365 * 5 ? " by its capacity (self-discharge ends it sooner)" : ""}.${whole || !p.timed ? "" : " The run holds less than two sleeps: run for longer than two of them for the whole cycle's average."}`);
      });
      return out;
    }
    // a check's signal in the run: what McuTest.judge reads ({ t, y, step, unit, names }, { serial }, or { error })
    function testProbe(s, r) {
      const t = Array.from(r.t);
      if (s.what === "serial") {
        const b = s.board ? partBy(s.board) : current();
        if (!b || b.type !== "mcu" || !r.mcu || !r.mcu[b.id]) return { error: `No board ${s.board || ""} in this run`.replace("  ", " ") };
        return { serial: r.mcu[b.id].serial };
      }
      if (s.what === "page") {
        const b = s.board ? partBy(s.board) : current();
        if (!b || b.type !== "mcu" || !r.mcu || !r.mcu[b.id]) return { error: `No board ${s.board || ""} in this run`.replace("  ", " ") };
        const w = r.mcu[b.id].web;
        if (!w) return { error: `${desig(b)}'s sketch has no web server to ask` };
        return { web: w.log.filter(e => !/^x\d+:/.test(String(e.id))).slice().sort((x, y) => x.tr - y.tr), listening: w.listening };
      }
      if (s.what === "value") {
        const v = transient.evalTrace(s.expr);
        if (!v || !v.y) return { error: `${s.expr} cannot be read: ${(v && v.error) || "no such trace"}. Use what the Transient tab plots: V(net), I(R1), V(A)-V(B)` };
        return { t, y: Array.from(v.y), unit: v.unit || "" };
      }
      const q = testSubject(s);
      if (q.error) return q;
      const name = s.name, c = q.c;
      if (q.kind === "relay") {
        const key = r.latch && Object.keys(r.latch).find(k => k === c.id || k.startsWith(c.id + "#"));
        if (!key) return { error: `${name}'s state is not in this run` };
        return { t, y: Array.from(r.latch[key]), step: true, names: ["off", "on"] };
      }
      if (q.kind === "light") {
        const e = TS.netlist && TS.netlist.elements.find(x => x.id === c.id + "#rs");
        if (!e) return { error: `${name}'s current is not in this run` };
        const va = e.nodes[0] ? r.nodes[e.nodes[0]] : null, vb = e.nodes[1] ? r.nodes[e.nodes[1]] : null, n = t.length, y = new Array(n);
        const th = c.type === "neon" ? 2e-5 : c.type === "buzzer" ? (m => (m.active ? m.i / 3 : m.c ? 2e-5 : 2e-3))(CadLib.buzzerModel(c)) : 5e-4;
        // lit: its current averaged over the 20 ms before (a PWM's brightness is its average)
        const I = i => Math.abs(((va ? va[i] : 0) - (vb ? vb[i] : 0)) / e.r);
        let a = 0, sum = 0;
        for (let i = 0; i < n; i++) {
          if (i > 0) sum += (I(i) + I(i - 1)) / 2 * (t[i] - t[i - 1]);
          while (a < i && t[a + 1] <= t[i] - 0.02) { sum -= (I(a + 1) + I(a)) / 2 * (t[a + 1] - t[a]); a++; }
          y[i] = (t[i] > t[a] ? sum / (t[i] - t[a]) : I(i)) > th ? 1 : 0;
        }
        return { t, y, step: true, names: c.type === "buzzer" ? ["silent", "sounding"] : ["dark", "lit"] };
      }
      if (q.kind === "pin") {
        // the pin's voltage where it is wired (what a logic probe would show), else its own record
        const b = q.b, B = boardOf(b), v = transient.evalTrace(`${desig(b)}.${q.pin.key}`), half = (B.elec.vcc || 5) / 2;
        if (v && v.y) return { t, y: Array.from(v.y, x => (x > half ? 1 : 0)), names: ["low", "high"] };
        const d = transient.evalTrace(`D(${desig(b)}:${q.pin.key})`);
        if (d && d.sig) return { t: Array.from(d.sig.t), y: Array.from(d.sig.v, x => (x === 0 ? 0 : 1)), step: true, names: ["low", "high"] };
        return { error: `Pin ${q.pin.key} of ${desig(b)} is neither wired nor driven in this run` };
      }
      // a named net: high or low against half the board's supply
      const v = transient.evalTrace(`V(${name})`);
      if (v && v.y) { const cb = current(), half = cb ? (boardOf(cb).elec.vcc || 5) / 2 : 2.5; return { t, y: Array.from(v.y, x => (x > half ? 1 : 0)), names: ["low", "high"] }; }
      return { error: `${name} cannot be read in this run` };
    }
    // what an "expect NAME on/off/high/low/lit/dark" is about: { kind: relay | light | pin | net, c, b, pin } or { error }
    function testSubject(s) {
      const name = s.name, c = partBy(name);
      if (c && (c.type === "relay" || c.type === "delayrelay")) return { kind: "relay", c };
      if (c && (c.type === "led" || c.type === "vactrol" || c.type === "neon" || c.type === "buzzer")) return { kind: "light", c };
      if (c && isSwitch(c)) return { error: `${name} is a ${kindOf(c)}: a test sets it; check what it switches (a pin, a relay, a voltage)` };
      // a pin: D13, 13, A0, IO4, with its board in front when there are several (A2:D5)
      const pm = /^(?:([^:.]+)[:.])?(\w+)$/.exec(name), b = pm && pm[1] ? partBy(pm[1]) : current();
      if (pm && b && b.type === "mcu") {
        const B = boardOf(b), w = pm[2].toUpperCase(), pin = B.pins.find(k => k.key.toUpperCase() === w) || B.pins.find(k => k.key.toUpperCase() === "D" + w || k.key.toUpperCase() === "IO" + w || k.key.toUpperCase() === "GP" + w) || B.pins.find(k => String(k.label || "").replace(/^~/, "").toUpperCase() === w);
        if (pin) return { kind: "pin", b, pin };
      }
      if (c) return { error: `${name} is a ${kindOf(c)}: a test can check a relay (on, off), an LED or a buzzer (lit, dark), a board's pin (high, low), a voltage or a current, and the text on Serial` };
      if ((transient.netNames() || []).some(n => String(n && n.name !== undefined ? n.name : n).toUpperCase() === name.toUpperCase())) return { kind: "net" };
      const can = [listOf(k => k.type === "relay" || k.type === "delayrelay", 4), listOf(k => k.type === "led" || k.type === "buzzer", 4)].filter(Boolean).join(", ");
      return { error: `Nothing called ${name} on the sheet${can ? `. Here a test can check ${can}, a board's pins and the named nets` : ""}` };
    }
    function runTest() {
      const c = current(); if (!c) return;
      if (S.tran && S.tran.job) { transient.stop(); return; }
      if (L.on || L.starting) stopLive();
      testFlush();
      const P = McuTest.parse(c.params.test || "");
      TS.errors = P.errors.slice(); TS.rows = null; TS.error = "";
      if (!P.steps.length && !P.errors.length) { TS.error = "The script is empty: write a step a line, or press Write a starter"; showTest(); const ta = $("cd-test-text"); if (ta) ta.focus(); return; }
      {
        // every line that cannot be run is said at once: the ones that do not read, and the ones that name what is not there
        const ev = testEvents(P.steps); TS.errors = TS.errors.concat(ev.errors); TS.events = ev.events;
        // what a check names must be on the sheet before the run is spent on it
        P.steps.forEach(q => {
          if (q.kind !== "expect") return; let msg = "";
          if (q.what === "state") msg = testSubject(q).error || "";
          else if ((q.what === "serial" || q.what === "page") && q.board) { const b = partBy(q.board); if (!b || b.type !== "mcu") msg = `No board ${q.board} on the sheet: the boards are ${boards().map(desig).join(", ")}`; }
          if (msg) TS.errors.push({ line: q.line, msg });
        });
        TS.errors.sort((a, b) => a.line - b.line);
      }
      if (TS.errors.length) { showTest(); testGoto(TS.errors[0].line); setStatus("error", `Test: line ${TS.errors[0].line} of the script cannot be run: ${TS.errors[0].msg}`); return; }
      if (!ready(c)) return;
      // as long as the script's last time (and a little, so that a check at the very end has its point); with no time in it, the time of Run for
      const st = $("cd-stop"), free = parseEng(st ? st.value.trim() : transient.opts.stop), tStop = P.tEnd > 0 ? P.tEnd * (1 + 1e-6) : free > 0 ? free : 1;
      TS.pending = { steps: P.steps, id: c.id, tStop }; TS.netlist = buildNetlist(); TS.stale = false;
      M.fromHere = true; M.runError = null; L.why = "";
      transient.runScript({ tStop, events: TS.events, tag: "test" });
      showTest(); showSerial(); syncTools();
    }
    // the run a test started has ended: its verdicts
    function testDone(result, error) {
      const p = TS.pending; TS.pending = null; if (!p) return;
      if (!result || !result.ok) { TS.error = `The run did not finish: ${error || "the transient failed"}`; TS.rows = null; showTest(); return; }
      const tRun = result.t.length ? result.t[result.t.length - 1] : 0;
      TS.rows = McuTest.judge(p.steps, s => testProbe(s, result), tRun * (1 + 1e-9)); TS.tRun = tRun;
      const checks = TS.rows.filter(q => q.kind === "expect"), bad = TS.rows.filter(q => q.ok === false);
      setStatus(bad.length ? "error" : "ok", !checks.length ? `Test: the steps ran for ${McuTest.fmtT(tRun)}; there is no check in the script` : bad.length ? `Test: ${bad.length} of ${checks.length} check${checks.length === 1 ? "" : "s"} failed` : `Test: ${checks.length === 1 ? "the check" : `all ${checks.length} checks`} passed`);
      showTest();
    }
    let testTimer = null;
    function testFlush() { clearTimeout(testTimer); testTimer = null; const c = current(), ta = $("cd-test-text"); if (c && ta && TS.dirty) { TS.dirty = false; if ((c.params.test || "") !== ta.value) { c.params.test = ta.value; commit(); } } }
    function testGoto(line) {
      const ta = $("cd-test-text"); if (!ta) return;
      const ls = ta.value.split("\n"); let a = 0; for (let i = 0; i < line - 1 && i < ls.length; i++) a += ls[i].length + 1;
      ta.focus(); ta.setSelectionRange(a, a + (ls[line - 1] || "").length);
    }
    // a first script for this circuit: its controls moved, the things a test can check named (as notes to switch on)
    function testStarter(c) {
      const d = k => desig(k), out = [`# What a hand does and what should follow, a step a line. Times count from the start.`];
      const btn = S.comps.find(k => k.type === "spst" && (k.params.kind === "no" || k.params.kind === "nc") && d(k)), sw = S.comps.find(k => isSwitch(k) && k !== btn && d(k)), pot = S.comps.find(k => k.type === "pot" && d(k));
      let t = 1;
      if (btn) { out.push(`at ${t} s: press ${d(btn)} for 0.2 s`); t += 1; }
      if (sw) { const two = sw.params.pos === "on" || sw.params.pos === "off"; out.push(`at ${t} s: set ${d(sw)} ${two ? (sw.params.pos === "on" ? "off" : "on") : sw.params.pos === "A" ? "B" : sw.params.pos === "B" ? "A" : "to 2"}`); t += 1; }
      if (pot) { out.push(`at ${t} s: set ${d(pot)} to ${+pot.params.pos > 0.5 ? 20 : 80} %`); t += 1; }
      if (/Serial\.(read|available|parse)/.test(String(c.params.code || ""))) { out.push(`at ${t} s: send "hello"`); t += 1; }
      out.push("", "# Checks: take the # away from the ones you want, and set what you expect.");
      S.comps.filter(k => (k.type === "relay" || k.type === "delayrelay") && d(k)).slice(0, 3).forEach(k => out.push(`# by ${t} s: expect ${d(k)} on`));
      S.comps.filter(k => k.type === "led" && d(k)).slice(0, 3).forEach(k => out.push(`# by ${t} s: expect ${d(k)} lit`));
      const used = (M.plan && M.plan.rows ? M.plan.rows.filter(q => q.used && q.wired) : []).slice(0, 2);
      used.forEach(q => out.push(`# at ${t} s: expect ${q.key} high`));
      const net = netsOf(c)[0]; if (net) out.push(`# at ${t} s: expect V(${net.net}) > 2.5 V`);
      if (/Serial\.print/.test(String(c.params.code || ""))) out.push(`# by ${t} s: expect serial "text the sketch prints"`);
      if (hasServer(c)) out.push(`# at 2 s: open /`, `# by 3 s: expect page "text of the page"`);
      if (out.length === 3) out.push(`# at 1 s: expect D13 high`);
      return out.join("\n") + "\n";
    }
    function showTest() {
      const box = $("cd-test"), btn = $("btn-cd-test"), c = current(); if (!box) return;
      if (btn) { btn.classList.toggle("active", TS.open); btn.setAttribute("aria-pressed", String(TS.open)); const bad = TS.rows && !TS.stale ? TS.rows.filter(q => q.ok === false).length : 0; btn.textContent = bad ? `Test script · ${bad}` : "Test script"; btn.classList.toggle("cd-pn-has", !!bad); toolsMark(); }
      const side = AIH.open ? "ai" : PN.open ? "pins" : TS.open ? "test" : BD.open ? "build" : "serial";
      box.hidden = side !== "test"; $("cd-ser-box").hidden = side !== "serial"; showBuild();
      if (box.hidden || !c) return;
      const ta = $("cd-test-text"), busy = !!TS.pending && !!(S.tran && S.tran.job);
      if (TS.shown !== c.id || (!TS.dirty && ta.value !== (c.params.test || ""))) { ta.value = c.params.test || ""; TS.shown = c.id; }
      $("cd-test-board").textContent = `${desig(c)} · ${boardOf(c).name}`;
      $("btn-cd-test-run").textContent = busy ? "■ Stop" : "▶ Run test";
      $("btn-cd-test-start").hidden = !!ta.value.trim();
      box.setAttribute("aria-busy", String(busy));
      const st = $("cd-test-status"), out = $("cd-test-out"), errs = $("cd-test-errs");
      errs.hidden = !TS.errors.length;
      errs.innerHTML = TS.errors.map(e => `<li class="bad"><button type="button" class="cd-t-row" data-tl="${e.line}" title="Go to this line of the script"><span class="cd-t-mark bad" aria-hidden="true">✗</span><span><b>Line ${e.line}</b> <span class="cd-t-got">${escH(e.msg)}</span></span></button></li>`).join("");
      ta.setAttribute("aria-invalid", String(!!TS.errors.length));
      let cls = "", msg = "";
      if (busy) msg = `Running… ${Math.floor((S.tran.progress || 0) * 100)} %`;
      else if (TS.errors.length) { cls = "bad"; msg = `${TS.errors.length} line${TS.errors.length === 1 ? "" : "s"} of the script cannot be run`; }
      else if (TS.error) { cls = "bad"; msg = TS.error; }
      else if (TS.rows) {
        const checks = TS.rows.filter(q => q.kind === "expect"), bad = TS.rows.filter(q => q.ok === false).length;
        cls = TS.stale ? "warn" : bad ? "bad" : checks.length ? "ok" : "warn";
        msg = (!checks.length ? `The steps ran for ${McuTest.fmtT(TS.tRun)}. There is no check in the script: add an expect line to have the run judged` : (bad ? `${bad} of ${checks.length} check${checks.length === 1 ? "" : "s"} failed` : checks.length === 1 ? "The check passed" : `All ${checks.length} checks passed`) + `, in a run of ${McuTest.fmtT(TS.tRun)}`) + (TS.stale ? ". From the run before your last change" : "");
      } else msg = ta.value.trim() ? "Not run yet" : "";
      st.className = "cd-st cd-pn-st " + cls; st.textContent = msg; st.hidden = !msg;
      const mark = q => (q.ok === null ? `<span class="cd-t-mark" aria-hidden="true">·</span>` : q.ok ? `<span class="cd-t-mark ok" aria-hidden="true">✓</span><span class="sr-only">Passed: </span>` : `<span class="cd-t-mark bad" aria-hidden="true">✗</span><span class="sr-only">Failed: </span>`);
      out.hidden = !TS.rows || !!TS.errors.length || busy;
      out.classList.toggle("stale", !!TS.stale);
      out.innerHTML = (TS.rows || []).map(q => `<li class="${q.ok === null ? "act" : q.ok ? "ok" : "bad"}"><button type="button" class="cd-t-row" data-tl="${q.line}"${q.kind === "expect" ? ` data-t="${q.when !== undefined ? q.when : q.t}"` : ""} title="${q.kind === "expect" ? "Show this moment in the Transient tab" : "Go to this line of the script"}">${mark(q)}<span><span class="cd-t-text">${escH(q.text)}</span>${q.got ? ` <span class="cd-t-got">${escH(q.got)}${q.note && q.ok ? ` (${q.note})` : ""}</span>` : ""}</span></button></li>`).join("");
      $("cd-test-help").hidden = !!(TS.rows && !TS.errors.length);
    }
    function toggleTest(on) {
      build(); TS.open = on === undefined ? !TS.open : on;
      if (TS.open) { AIH.open = false; PN.open = false; BD.open = false; flush(); }
      else testFlush();
      showProblems(); aiShow(); showTest();
      if (TS.open) $("cd-test-text").focus(); else { const b = $("btn-cd-tools") || $("btn-cd-test"); if (b) b.focus(); }
    }
    function testWire() {
      const ta = $("cd-test-text");
      ta.addEventListener("input", () => { TS.dirty = true; if (TS.errors.length) { TS.errors = []; } if (TS.rows && !TS.stale) TS.stale = true; if (!ta.value.trim()) TS.rows = null; TS.error = ""; clearTimeout(testTimer); testTimer = setTimeout(testFlush, 1200); showTest(); });
      ta.addEventListener("blur", testFlush);
      ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runTest(); } });
      $("btn-cd-test-run").addEventListener("click", runTest);
      $("btn-cd-test-close").addEventListener("click", () => toggleTest(false));
      $("btn-cd-test-start").addEventListener("click", () => { const c = current(); if (!c) return; ta.value = testStarter(c); TS.dirty = true; testFlush(); showTest(); ta.focus(); setStatus("ok", "A starter script is written: change its times and take the # from the checks you want"); });
      const click = e => {
        const b = e.target.closest("[data-tl]"); if (!b) return;
        if (b.dataset.t !== undefined && lastResult) { const t = +b.dataset.t, w = Math.max(lastResult.tStop / 20, 1e-3); showDock("transient"); transient.zoomTo(Math.max(0, t - w), Math.min(lastResult.tStop, t + w)); }
        else testGoto(+b.dataset.tl);
      };
      $("cd-test-errs").addEventListener("click", click); $("cd-test-out").addEventListener("click", click);
    }

    // ---- the tools and the whole tab ----
    // a tab per board: its designator and name, a dot when its sketch has errors
    const sketchOk = b => (exactOf(b) ? EX.failed.get(b.id) !== hexKey(b) : McuSketch.compile(String(b.params.code || ""), boardOf(b)).ok);
    function showTabs() {
      const el = $("cd-tabs"), c = current(), list = boards(); if (!el) return;
      // each tab is brought up to date in place: a tab replaced under the pointer would lose the click on it
      const have = [...el.children], same = have.length === list.length && list.every((b, k) => have[k].dataset.id === b.id);
      if (!same) el.innerHTML = list.map(b => `<button type="button" role="tab" class="cd-tab" id="cd-tab-${b.id}" data-id="${b.id}" aria-controls="cd-text"></button>`).join("");
      list.forEach((b, k) => {
        const t = el.children[k], on = b === c, bad = !sketchOk(b), html = `${escH(nameOf(b))}${bad ? `<span class="cd-dot" aria-hidden="true"></span><span class="sr-only">, has errors</span>` : ""}`;
        if (t.dataset.html !== html) { t.dataset.html = html; t.innerHTML = html; }
        t.classList.toggle("active", on); t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; t.title = `${boardOf(b).name}${bad ? ": its sketch has errors" : ""}`;
      });
      el.hidden = !list.length;
    }
    // ---- Build: the real compiler, the .hex file, the upload over USB ----
    const fmtN = n => String(n).replace(/\B(?=(\d{3})+$)/g, ",");
    const libsOf = c => Array.isArray(c.params.libs) ? c.params.libs : [];
    const buildSig = c => `${c.params.board}\n${libsOf(c).map(l => l.n + "@" + l.v).join(",")}\n${c.params.code || ""}`;
    const buildFresh = c => !!(BD.res && BD.sig === buildSig(c));
    const BD_STEP = { fetch: "Fetching the compiler", compile: "Compiling", assemble: "Assembling", link: "Linking with the Arduino core", hex: "Writing the program" };
    const stepText = s => s.step === "library" ? `Compiling ${s.name}: file ${s.done + 1} of ${s.total} (once; the browser keeps it)` : s.step === "add" ? `Fetching ${s.name}` + (s.header ? `, which brings ${s.header}` : "") + "…" : s.step === "find" ? `Looking for the library that brings ${s.header}…` : s.step === "index" ? "Fetching the list of Arduino libraries (5.6 MB, once a week)…" : (BD_STEP[s.step] || "Building") + "…";
    function showBuild() {
      const box = $("cd-build"), btn = $("btn-cd-build"), c = current(); if (!box) return;
      showUpChip();
      if (btn) { btn.classList.toggle("active", BD.open); btn.setAttribute("aria-pressed", String(BD.open)); toolsMark(); }
      box.hidden = AIH.open || PN.open || TS.open || !BD.open;
      if (box.hidden || !c) return;
      const B = boardOf(c), target = McuBuild.targetOf(c.params.board), st = $("cd-bd-status"), bar = $("cd-bd-bar"), errs = $("cd-bd-errs"), sz = $("cd-bd-sizes"), help = $("cd-bd-help"), ups = $("cd-bd-up-status");
      $("cd-bd-board").textContent = `${desig(c)} · ${B.name}`;
      box.setAttribute("aria-busy", String(BD.busy || !!(BD.up && BD.up.busy)));
      $("btn-cd-bd-run").textContent = BD.busy ? "Building…" : "Build";
      const res = BD.res && BD.resFor === c.id ? BD.res : null, stale = !!res && BD.sig !== buildSig(c);
      let cls = "", msg = "";
      if (!target) { cls = "warn"; msg = `Build works for the boards with an AVR chip: UNO R3, Nano, Pro Mini, Mega 2560, Leonardo, Micro and the bare ATmega328P and ATtiny85. For the ${B.short || B.name}: Save sketch, and build it in the Arduino IDE`; }
      else if (BD.busy) { const s = BD.step || { step: "fetch" }; msg = s.step === "fetch" && s.total ? `Fetching the compiler: ${(s.done / 1048576).toFixed(1)} of ${(s.total / 1048576).toFixed(1)} MB (once; the browser keeps it)` : stepText(s); }
      else if (BD.err) { cls = "bad"; msg = BD.err; }
      else if (res && !res.ok) { const n = res.errors.filter(e => e.kind === "error").length; cls = stale ? "warn" : "bad"; msg = (res.errors.some(e => e.fit) ? "The program does not fit the board" : `${n} error${n === 1 ? "" : "s"}: the sketch does not build`) + (stale ? ". From before your last change" : ""); }
      else if (res) { cls = stale ? "warn" : "ok"; msg = stale ? "Built before your last change: build again" : `Built for the ${B.short || B.name}${res.libs.length ? ` with ${res.libs.join(", ")}` : ""}`; }
      const add = $("cd-bd-added"), got = res && !BD.busy && res.added && res.added.length ? res.added : null;
      add.hidden = !got; if (got) add.textContent = `Added to this sketch: ${got.map(a => `${a.name} ${a.version} (for ${a.header})`).join(", ")}`;
      showLibs(c, target);
      st.className = "cd-st cd-pn-st " + cls; st.textContent = msg; st.hidden = !msg;
      const s = BD.step, up = BD.up;
      bar.hidden = !(BD.busy && s && s.step === "fetch" && s.total) && !(up && up.busy && up.total);
      if (!bar.hidden) { bar.value = up && up.busy && up.total ? up.done / up.total : s.done / s.total; }
      const list = res && !BD.busy ? res.errors : [];
      errs.hidden = !list.length;
      errs.innerHTML = list.map(e => `<li class="${e.kind === "error" ? "bad" : "act"}"><button type="button" class="cd-t-row" data-bl="${e.line || 0}"${e.line ? ` title="Go to this line of the sketch"` : ""}><span class="cd-t-mark ${e.kind === "error" ? "bad" : ""}" aria-hidden="true">${e.kind === "error" ? "✗" : "·"}</span><span>${e.line ? `<b>Line ${e.line}</b> ` : ""}<span class="cd-t-got">${escH(e.text)}</span>${e.note ? ` <span class="muted">${escH(e.note)}</span>` : ""}</span></button></li>`).join("");
      sz.hidden = !(res && res.flash && !BD.busy);
      if (!sz.hidden) {
        const row = (name, v, max, more) => `<dt>${name}</dt><dd><meter min="0" max="${max}" high="${Math.round(max * 0.9)}" value="${Math.min(v, max)}" aria-label="${name}"></meter> <span>${fmtN(v)} of ${fmtN(max)} bytes (${Math.round(100 * v / max)} %)${more}</span></dd>`;
        sz.innerHTML = row("Program", res.flash, res.flashMax, "") + row("Variables", res.ram, res.ramMax, res.ram <= res.ramMax ? `, ${fmtN(res.ramMax - res.ram)} left for the stack` : "");
      }
      const nano = c.params.board === "nano"; $("cd-bd-old-wrap").hidden = !nano; if (nano) $("cd-bd-old").checked = !!opts.oldBoot;
      const ub = $("btn-cd-bd-up"), pick = !!(up && up.pick);
      if (ub.dataset.pick !== String(pick)) { ub.dataset.pick = String(pick); ub.textContent = pick ? "Choose bootloader port…" : "Upload…"; ub.classList.toggle("primary", pick); }
      ups.hidden = !up; if (up) { ups.className = "cd-st cd-pn-st " + (up.err ? "bad" : up.ok ? "ok" : up.note || up.pick ? "warn" : ""); ups.textContent = up.err || up.ok || up.note || up.text || "";
        // a way out in the message itself: the sheet's board set to the one that is plugged in
        if (up.fix && up.fix.board) { const b = document.createElement("button"); b.type = "button"; b.className = "btn"; b.dataset.fixBoard = up.fix.board; b.textContent = `Set the sheet's board to the ${(McuBoards.get(up.fix.board).short || McuBoards.get(up.fix.board).name)}`; ups.append(" ", b); } }
      help.hidden = !target || !!res || BD.busy;
      if (!help.hidden) help.textContent = "Build compiles the sketch with avr-gcc, the compiler the Arduino IDE uses, and links it with the Arduino core: the program that comes out is the one a real board runs. Wire, SPI, EEPROM, SoftwareSerial, Servo, LiquidCrystal and Stepper are built in; any other library of the Arduino list is fetched when the sketch includes it, or from Libraries below. The run on the sheet does not need a build.";
    }
    // ---- Libraries: the Arduino IDE's list, searched and added to this board's sketch ----
    function showLibs(c, target) {
      const box = $("cd-bd-libs"), L = BD.lib; box.hidden = !target; $("btn-cd-bd-libs").hidden = !target; if (!target) return;
      const own = libsOf(c), ul = $("cd-bd-lib-own"), res = $("cd-bd-lib-res"), st = $("cd-bd-lib-st");
      $("cd-bd-lib-n").textContent = own.length ? `${own.length} added` : "none added";
      ul.hidden = !own.length;
      ul.innerHTML = own.map((l, i) => { const nw = L.latest[l.n]; return `<li><span class="cd-lib-name"><b>${escH(l.n)}</b> ${escH(l.v)}</span>${nw && nw.v !== l.v ? `<button type="button" class="btn" data-lib-up="${i}" title="Take version ${escH(nw.v)} from the Arduino list">Update to ${escH(nw.v)}</button>` : ""}<button type="button" class="btn" data-lib-rm="${i}" aria-label="Remove ${escH(l.n)} from this sketch" title="Take this library out of the sketch's build">Remove</button></li>`; }).join("");
      $("cd-bd-lib-auto").checked = opts.autoLib !== false;
      $("btn-cd-bd-lib-find").textContent = L.busy ? "Finding…" : "Find";
      let cls = "", msg = "";
      if (L.err) { cls = "bad"; msg = L.err; }
      else if (L.busy) msg = L.count ? "" : "Fetching the list of Arduino libraries (5.6 MB, once a week)…";
      else if (L.said) { cls = "ok"; msg = L.said; }
      else if (L.items && !L.items.length) { cls = "warn"; msg = `No library of the Arduino list for AVR boards matches "${L.q}". Try one word of its name, or the name of the chip or the sensor`; }
      st.className = "cd-st cd-pn-st " + cls; st.textContent = msg; st.hidden = !msg;
      const items = L.items || []; res.hidden = !items.length;
      res.innerHTML = items.map((l, i) => { const has = own.find(o => o.n === l.n); return `<li><span class="cd-lib-name"><b>${escH(l.n)}</b> ${escH(l.v)}${l.a ? ` <span class="muted">${escH(l.a)}</span>` : ""}<span class="cd-lib-what">${escH(l.s)}</span></span>${has ? `<span class="muted">${has.v === l.v ? "Added" : "Added, " + escH(has.v)}</span>` : `<button type="button" class="btn" data-lib-add="${i}" aria-label="Add ${escH(l.n)} to this sketch">Add</button>`}</li>`; }).join("");
      $("cd-bd-lib-foot").textContent = L.count ? `${fmtN(L.count)} libraries for AVR boards in the Arduino list of ${new Date(L.date).toLocaleDateString()}` : "";
      $("btn-cd-bd-lib-fresh").hidden = !L.count;
    }
    const askWorker = msg => new Promise(res => { const w = buildWorker(), seq = ++BD.seq; BD.wait.set(seq, res); w.postMessage(Object.assign({ seq, base: new URL(".", location.href).href, v: w.v }, msg)); });
    async function findLibs(fresh) {
      const c = current(), L = BD.lib; if (!c || L.busy) return;
      const q = $("cd-bd-lib-q").value.trim(); if (!q && !fresh && L.count) { L.items = null; L.q = ""; L.said = ""; showBuild(); return; }
      L.busy = true; L.err = ""; L.said = ""; showBuild();
      const m = await askWorker({ op: "search", q, fresh: !!fresh, names: libsOf(c).map(l => l.n) });
      L.busy = false;
      if (m.error) { L.err = `The list of Arduino libraries could not be fetched: ${m.error}. Check the connection and find again`; showBuild(); return; }
      L.q = q; L.items = q ? m.result.items : null; L.count = m.result.count; L.date = m.result.date;
      m.result.latest.forEach(l => { if (l) L.latest[l.n] = l; });
      if (fresh) L.said = "The list is fresh now";
      showBuild();
    }
    function setLibs(c, list, said) { c.params.libs = list; if (!list.length) delete c.params.libs; BD.lib.said = said || ""; commit(); showBuild(); }
    function libClick(e) {
      const c = current(), b = e.target.closest("button"); if (!c || !b) return;
      const own = libsOf(c).slice(), L = BD.lib, pick = l => ({ n: l.n, v: l.v, u: l.u, k: l.k });
      if (b.dataset.libAdd !== undefined) { const l = L.items[+b.dataset.libAdd]; if (!l) return; L.latest[l.n] = l; own.push(pick(l)); setLibs(c, own, `${l.n} ${l.v} is in this sketch's build now; it is fetched at the next Build`); $("cd-bd-lib-q").focus(); }
      else if (b.dataset.libRm !== undefined) { const [l] = own.splice(+b.dataset.libRm, 1); setLibs(c, own, `${l.n} is out of this sketch's build`); $("cd-bd-lib-q").focus(); }
      else if (b.dataset.libUp !== undefined) { const i = +b.dataset.libUp, l = L.latest[own[i].n]; if (!l) return; own[i] = pick(l); setLibs(c, own, `${l.n} is version ${l.v} now`); }
    }
    function toggleBuild(on) {
      build(); BD.open = on === undefined ? !BD.open : on;
      if (BD.open) { AIH.open = false; PN.open = false; TS.open = false; flush(); }
      showProblems(); aiShow(); showTest();
      if (BD.open) $("btn-cd-bd-run").focus(); else { const b = $("btn-cd-tools") || $("btn-cd-build"); if (b) b.focus(); }
    }
    function buildWorker() {
      if (BD.worker) return BD.worker;
      const v = workerUrl.includes("?") ? "?" + workerUrl.split("?")[1] : "";
      const w = BD.worker = new Worker("mcu-build-worker.js" + v, { type: "module" }); w.v = v;
      w.onmessage = ev => { const m = ev.data, q = BD.wait.get(m.seq); if (!q) return; if (m.step) { BD.step = m.step; showBuild(); return; } BD.wait.delete(m.seq); q(m); };
      w.onerror = ev => { BD.wait.forEach(q => q({ error: `the compiler could not be started${ev && ev.message ? ": " + ev.message : ""}` })); BD.wait.clear(); BD.worker = null; };
      return w;
    }
    // the sketch built for its board: the result, or null when it could not be tried
    async function runBuild(of) {
      const c = of || current(); if (!c || BD.busy) return null;
      const target = McuBuild.targetOf(c.params.board); if (!target) { showBuild(); return null; }
      flush();
      BD.busy = true; BD.step = { step: "fetch" }; BD.err = ""; if (!(BD.up && BD.up.busy)) BD.up = null; const sig = buildSig(c), id = c.id; showBuild();
      const w = buildWorker(), seq = ++BD.seq;
      const m = await new Promise(res => { BD.wait.set(seq, res); w.postMessage({ seq, code: String(c.params.code || ""), target, base: new URL(".", location.href).href, v: w.v, libs: libsOf(c), auto: opts.autoLib !== false }); });
      BD.busy = false;
      if (m.error) { BD.err = `The build could not run: ${m.error}. Check the connection and build again`; BD.res = null; showBuild(); return null; }
      // what the build fetched for a missing #include stays with the sketch (and in the circuit's file)
      if (m.result.added && m.result.added.length && current() === c) { c.params.libs = libsOf(c).concat(m.result.added.filter(a => !libsOf(c).some(l => l.n === a.name)).map(a => ({ n: a.entry.n, v: a.entry.v, u: a.entry.u, k: a.entry.k }))); commit(); }
      if (EX.noTool) { EX.noTool = false; holdSync(); }
      BD.res = m.result; BD.sig = current() === c ? buildSig(c) : sig; BD.resFor = id; BD.lib.said = ""; showBuild();
      // exact AVR mode: the program goes into the part, and is what the simulation runs from now on
      if (exactOf(c)) { if (m.result.ok) { keepHex(c, m.result); EX.failed.delete(c.id); } else EX.failed.set(c.id, hexKey(c)); if (current() === c) { check(); showProblems(); } showTabs(); }
      setStatus(m.result.ok ? "ok" : "warn", m.result.ok ? `Built: ${fmtN(m.result.flash)} bytes of program for the ${boardOf(c).short || boardOf(c).name}` : "The sketch does not build: see the Build pane");
      return m.result;
    }
    const builtFor = async c => (buildFresh(c) && BD.resFor === c.id ? BD.res : await runBuild());
    function keepHex(c, res) {
      const k = hexKey(c); if (c.params.hex === res.hex && c.params.hexFor === k) return;
      c.params.hex = res.hex; c.params.sym = res.sym || {}; c.params.dbg = res.dbg || null; c.params.hexFor = k; commit();
    }
    // before a run from this tab: every board in exact mode has the program of its sketch as it is now (built here if not)
    async function exactReady() {
      holdSync();
      const list = boards().filter(b => exactOf(b) && !hexFresh(b)); if (!list.length) return true;
      if (EX.busy || BD.busy) return false;
      EX.busy = true;
      try {
        for (const b of list) {
          setStatus("busy", `${desig(b)}: building the sketch for the exact run…`);
          const res = await runBuild(b);
          if (!res) {
            // no compiler (offline, a blocked download): this run is the interpreter's, and it says so
            EX.noTool = true; holdSync(); sync(true);
            setStatus("warn", `The build could not run, so the interpreter runs the sketches this time: ${BD.err || "check the connection"}`);
            return true;
          }
          if (!res.ok) {
            if (b !== current()) pick(b.id);
            toggleBuild(true);
            setStatus("error", `${desig(b)}: the sketch does not build, so its board has no program to run: see the Build pane`);
            return false;
          }
        }
      } finally { EX.busy = false; }
      return true;
    }
    // the choice of what the simulation runs on this board
    async function setExact(on) {
      const c = current(); if (!c || !canExact(c)) return;
      flush();
      // the app's own default leaves no mark in the part; a choice against it does
      const dflt = McuAvr.wants({});
      if (on === dflt) delete c.params.exact; else c.params.exact = on;
      if (!on) { delete c.params.hex; delete c.params.sym; delete c.params.dbg; delete c.params.hexFor; }
      holdSync();
      commit(); M.stale = !!M.run;
      if (L.on || L.starting) stopLive();
      sync(true);
      if (!on) { setStatus("ok", `${desig(c)} runs its sketch in the interpreter again`); return; }
      if (!exactOf(c)) { setStatus("ok", `${desig(c)} runs its built program once the build can run again`); return; }
      if (hexFresh(c)) { setStatus("ok", `${desig(c)} runs its built program (exact AVR)`); return; }
      if (await exactReady()) setStatus("ok", `${desig(c)} runs its built program (exact AVR): ${fmtN(BD.res && BD.resFor === c.id ? BD.res.flash : 0)} bytes, built just now`);
      sync(true);
    }
    async function saveHex() {
      const c = current(); if (!c) return;
      const res = await builtFor(c); if (!res || !res.ok) return;
      const name = `${(c.params.file ? c.params.file.replace(/\.\w+$/, "") : desig(c) || "sketch").replace(/[^\w.-]+/g, "_")}.hex`;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([res.hex], { type: "text/plain" })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      BD.up = { ok: `Saved ${name}` }; showBuild();
    }
    // ---- the serial monitor of the real board (Web Serial): what the board on the USB port prints, in place of the run's ----
    // RB.rows as a run's serial lines ({ t, s }), so the text, the times and the plotter take them as they are
    const RB = { on: false, port: null, reader: null, rows: [], size: 0, t0: 0, err: "", baud: 0, name: "", raf: 0 };
    const sketchBaud = c => { const m = /\bSerial\s*\.\s*begin\s*\(\s*(\d+)/.exec(String((c && c.params.code) || "")); return m ? +m[1] : 9600; };
    function realText(pre, say, baud) {
      let text = "";
      if (opts.times) { let open = false; RB.rows.forEach(q => q.s.split(/(?<=\n)/).forEach((ln, i) => { text += (open && i === 0 ? "" : `[${q.t.toFixed(3)} s] `) + ln; open = !ln.endsWith("\n"); })); }
      else text = RB.rows.map(q => q.s).join("");
      const atEnd = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 40;
      pre.textContent = text; if (atEnd) pre.scrollTop = pre.scrollHeight;
      baud.textContent = RB.port ? `${RB.baud} baud` : "";
      $("btn-cd-copy").hidden = !RB.rows.length; $("cd-times-wrap").hidden = !RB.rows.length;
      if (RB.err) say(`${escH(RB.err)}`, "bad");
      else if (!RB.port) say("Opening the real board's port…");
      else say(`The real board${RB.name ? `: ${escH(RB.name)}` : ""}, at ${fmtN(RB.baud)} baud. ${RB.rows.length ? "" : /\bSerial\s*\.\s*begin\s*\(/.test(String((current() && current().params.code) || "")) ? "Nothing received yet: the board restarts when its port is opened, and it must print at this speed. " : "Nothing received yet: this sketch has no Serial.begin(), so a board running it prints nothing. "}Press Real board again for the simulation's output.`);
      return true;
    }
    const realShow = () => { if (RB.raf) return; RB.raf = requestAnimationFrame(() => { RB.raf = 0; showSerial(); }); };
    async function realStart() {
      const c = current(), sr = serialNow(); if (!c) return;
      RB.err = ""; RB.rows = []; RB.size = 0;
      if (!sr) { RB.on = true; RB.err = "This browser cannot reach a USB serial port. Chrome and Edge on a computer can"; syncTools(); showSerial(); return; }
      let p = await knownPort();
      if (!p) try { p = await sr.requestPort(); BD.port = p; } catch (e) { RB.on = false; syncTools(); showSerial(); return; }
      RB.on = true; RB.baud = +$("cd-real-baud").value || sketchBaud(c);
      let usb = null; try { usb = McuFlash.usbBoard(p.getInfo ? p.getInfo() : null); } catch (e) { usb = null; }
      RB.name = (usb && usb.name ? usb.name.replace(/^an? /, "") : "");
      syncTools(); showSerial(); showPort();
      try { await p.open({ baudRate: RB.baud, bufferSize: 4096 }); }
      catch (e) { RB.err = "The port could not be opened: another program holds it (the Arduino IDE's serial monitor?), or the board was pulled. Close that, then press Real board twice"; syncTools(); showSerial(); return; }
      RB.port = p; RB.t0 = performance.now();
      const dec = new TextDecoder(), reader = RB.reader = p.readable.getReader();
      syncTools(); showSerial();
      (async () => {
        try {
          for (;;) {
            const { value, done } = await reader.read(); if (done) break;
            if (!value || !value.length) continue;
            const str = dec.decode(value, { stream: true }); RB.rows.push({ t: (performance.now() - RB.t0) / 1000, s: str }); RB.size += str.length;
            while (RB.size > 400000 && RB.rows.length > 1) RB.size -= RB.rows.shift().s.length;      // a long session keeps its last part
            realShow();
          }
        } catch (e) { if (RB.reader === reader) RB.err = "The real board's port was closed: the cable was pulled, or the board restarted on another port. Press Real board twice to open it again"; }
        if (RB.reader === reader) { RB.reader = null; RB.port = null; if (!RB.err) RB.err = "The real board's port was closed. Press Real board twice to open it again"; try { reader.releaseLock(); await p.close(); } catch (e) { /* gone already */ } syncTools(); showSerial(); }
      })();
    }
    // keep: the monitor stays on the real board (an upload borrows the port and gives it back)
    async function realStop(keep) {
      const r = RB.reader, p = RB.port; RB.reader = null; RB.port = null;
      try { if (r) { await r.cancel(); r.releaseLock(); } } catch (e) { /* closed already */ }
      try { if (p) await p.close(); } catch (e) { /* closed already */ }
      if (!keep) { RB.on = false; RB.err = ""; }
    }
    async function realSend(text) {
      const p = RB.port; if (!p || !p.writable) return;
      try { const w = p.writable.getWriter(); await w.write(new TextEncoder().encode(text)); w.releaseLock(); }
      catch (e) { setStatus("warn", "The text did not reach the real board: its port is closed"); }
    }
    // Tools ▾ says what its list holds: a tool that is open, and how many notes the pin planner and the test have
    function toolsMark() {
      const b = $("btn-cd-tools"); if (!b) return;
      const its = ["btn-cd-pins", "btn-cd-test", "btn-cd-build"].map($).filter(Boolean), n = its.reduce((a, el) => a + (+(/· (\d+)$/.exec(el.textContent) || [0, 0])[1]), 0);
      b.textContent = n ? `Tools · ${n} ▾` : "Tools ▾"; b.classList.toggle("active", its.some(el => el.classList.contains("active"))); b.classList.toggle("cd-pn-has", its.some(el => el.classList.contains("cd-pn-has")));
    }
    // the upload's progress beside the Upload… button: the Build panel need not be open for it (the serial monitor stays in view)
    function showUpChip() {
      const el = $("cd-up-chip"), up = BD.up; if (!el) return;
      clearTimeout(BD.chipT);
      if (!up || !up.upload || up.chipDone) { el.hidden = true; el.textContent = ""; return; }
      const short = up.busy ? up.text : up.ok ? up.ok.replace(/\. The board runs the sketch now.*$/, "") : up.err ? "Not uploaded: see Build" : "Not uploaded yet: see Build";
      el.hidden = false; el.className = "cd-chip " + (up.err ? "bad" : up.ok ? "ok" : up.busy ? "" : "warn"); el.textContent = short; el.title = up.err || up.ok || up.note || up.text || "";
      // a success goes away by itself; what needs the user stays
      if (up.ok) BD.chipT = setTimeout(() => { up.chipDone = true; if (BD.up === up) { el.hidden = true; el.textContent = ""; } }, 12000);
    }
    // ---- the board on the USB port, shown before Upload is pressed ----
    // A browser shows a page only the ports the user has chosen for it once; those it keeps, and they are listed
    // here whenever they are plugged in. The window that holds the panel asks (it may be the panel's own window).
    const serialNow = () => { const b = $("btn-cd-bd-up"); return ((((b && b.ownerDocument) || document).defaultView || window).navigator || navigator).serial || navigator.serial || null; };
    const PORT_CHIP = new WeakMap();      // port → the chip its bootloader named (a clone's bridge does not say)
    async function knownPort() {
      const sr = serialNow(); if (!sr || !sr.getPorts) return null;
      let l = []; try { l = await sr.getPorts(); } catch (e) { return null; }
      return BD.port && l.includes(BD.port) ? BD.port : l.length === 1 ? l[0] : null;
    }
    async function showPort() {
      const b = $("btn-cd-port"); if (!b) return;
      const sr = serialNow(), c = current(); if (!sr || !sr.getPorts || !c || !McuBuild.targetOf(c.params.board)) { b.hidden = true; return; }
      const port = await knownPort(); b.hidden = false; b.classList.remove("warn");
      if (!port) { b.textContent = "Port…"; b.title = "No board is known on a USB port. Choose the board's port once, here or with Upload…: the browser remembers it, and the board is named here whenever it is plugged in"; return; }
      let usb = null; try { usb = McuFlash.usbBoard(port.getInfo ? port.getInfo() : null); } catch (e) { usb = null; }
      const B = boardOf(c), chip = PORT_CHIP.get(port) || "", name = [usb && usb.name ? usb.name.replace(/^an? /, "") : "a serial port", chip].filter(Boolean).join(", ");
      const other = usb && usb.boards && !usb.boards.includes(c.params.board) || !!chip && !!B.chip && chip !== B.chip;
      b.textContent = `On USB: ${name}${other ? ` (the sheet has the ${B.short || B.name})` : ""}`; b.classList.toggle("warn", !!other);
      b.title = `${other ? "Another board is plugged in than the one on the sheet. " : ""}Upload… writes to this port${usb && usb.id ? ` (USB ${usb.id})` : ""}. ${usb && usb.bridge && !chip ? "A clone's USB bridge does not say which board it is: the first upload reads the chip. " : ""}Press to choose another port`;
    }
    async function choosePort() {
      const sr = serialNow(); if (!sr) return;
      try { BD.port = await sr.requestPort(); } catch (e) { /* the list was closed */ }
      showPort();
    }
    async function upload() {
      const c = current(); if (!c || (BD.up && BD.up.busy && !BD.pick)) return;
      // what Upload says sits right under its button, and both are brought into view: the question for a port needs the two
      const nmOf = b => b.short || b.name;
      const B = boardOf(c), say = up => { up.upload = true; BD.up = up; if ((up.err || up.note || up.pick) && !BD.open) toggleBuild(true); showBuild(); const st = $("cd-bd-up-status"); if (!st.hidden && st.scrollIntoView) { st.scrollIntoView({ block: "nearest" }); $("btn-cd-bd-up").scrollIntoView({ block: "nearest" }); } };
      if (!McuBuild.targetOf(c.params.board)) { if (!BD.open) toggleBuild(true); showBuild(); return; }
      // the panel may be in a window of its own: the port is asked for by the window the click was in
      const serial = ((($("btn-cd-bd-up").ownerDocument || document).defaultView || window).navigator || navigator).serial || navigator.serial;
      if (!serial) { say({ err: "This browser cannot reach a USB serial port. Chrome and Edge on a computer can. Or: Save .hex, and upload it with avrdude" }); return; }
      // a chip with no bootloader and no USB of its own (the bare ATmega and ATtiny): built, then told how it is written
      const noBoot = r => say({ err: `The ${B.short || B.name} has no bootloader: it is written through its SPI pins by a programmer. Save .hex, and write it with avrdude and a USBasp or an Arduino as ISP (avrdude -c usbasp -p ${r.mcu} -U flash:w:sketch.hex)` });
      let res = null;
      if (/^at(mega|tiny)/.test(c.params.board)) { res = await builtFor(c); if (!res || !res.ok) return; if (!res.upload) { noBoot(res); return; } }
      // a click while the Leonardo waits in its bootloader: the browser's port list, for the bootloader's port
      if (BD.pick) { const give = BD.pick; serial.requestPort().then(p => give(p), () => {}); return; }
      // one press builds and uploads: the port is asked for first, while the browser still counts the click (a build can take longer than that)
      // the port the browser already knows for this page is taken as it is (the Port button beside Upload… names it)
      let port = await knownPort();
      if (!port) try { port = await serial.requestPort(); BD.port = port; showPort(); }
      catch (e) {
        if (!(e && e.name === "SecurityError")) { say({ note: "No port was chosen: nothing was written" }); return; }
        const r = await builtFor(c); if (r && r.ok) say({ note: "The program is built. Press Upload again to choose the board's port" }); return;
      }
      // which board is on the port: a board with its own USB chip names itself; a clone's bridge names only the bridge
      let usb = null; try { usb = McuFlash.usbBoard(port.getInfo ? port.getInfo() : null); } catch (e) { usb = null; }
      const shortOf = id => { const b = McuBoards.get(id); return b ? b.short || b.name : id; }, onPort = usb && usb.name ? `${usb.name} (USB ${usb.id})` : "";
      if (usb && usb.boards && !usb.boards.includes(c.params.board)) {
        const key = `${usb.id}>${c.params.board}`;
        if (BD.anyway !== key) {
          BD.anyway = key;
          say({ err: `On this port is ${/^an? /.test(usb.name) ? usb.name : "the " + usb.name} (USB ${usb.id}), and the board on the sheet is the ${nmOf(B)}. Nothing was written. ${usb.boards.length ? "" : "This app uploads to the UNO R3, Nano, Pro Mini, Mega 2560, Leonardo and Micro. "}To write to this port anyway, press Upload… again; for another port, use the port button beside it`, fix: usb.boards.length ? { board: usb.boards[0] } : null });
          return;
        }
      }
      BD.anyway = null;
      if (!res) {
        say({ busy: true, text: "Building the sketch…" });
        res = await builtFor(c); if (!res || !res.ok) { say({ note: "The sketch did not build, so nothing was written: its errors are above" }); return; }
        if (!res.upload) { noBoot(res); return; }
      }
      const proto = res.upload.protocol, cat = proto === "avr109", nm = B.short || B.name;
      const chip = Object.assign({}, McuFlash.CHIPS[res.mcu], { flash: res.flashMax, name: B.chip || res.mcu }), baud = c.params.board === "nano" && opts.oldBoot ? res.upload.old : res.upload.speed;
      const step = q => {
        if (q.step === "reset" || q.step === "sync") say({ busy: true, text: cat ? "Asking the board's bootloader…" : "Resetting the board and asking its bootloader…" });
        else if (q.step === "write") say({ busy: true, text: `Writing: page ${q.done} of ${q.total}`, done: q.done, total: q.total * 2 });
        else if (q.step === "verify") say({ busy: true, text: `Reading back: page ${q.done} of ${q.total}`, done: q.total + q.done, total: q.total * 2 });
      };
      let p = null, moved = false;
      try {
        if (cat) {
          // the Leonardo and the Micro: restart into the bootloader, which comes up as another USB port
          say({ busy: true, text: `Restarting the ${nm} into its bootloader…` });
          const boot = await McuFlash.bootPort(serial, port, {
            pick: () => new Promise(give => { BD.pick = give; say({ busy: true, pick: true, text: `The ${nm} is in its bootloader for 8 seconds, on another port than its sketch has. Press “Choose bootloader port” and pick the new port in the list. The browser remembers it for the next uploads` }); })
          });
          BD.pick = null; moved = boot !== port; port = boot;
        }
        say({ busy: true, text: "Opening the port…" });
        if (RB.port) await realStop(true);                          // the monitor of the real board lets go of the port for the upload
        p = await McuFlash.open(port, baud);
        if (cat) await new Promise(r => setTimeout(r, 300));       // the new USB port needs a moment
        const done = await (proto === "stk500v2" ? McuFlash.stk500v2 : cat ? McuFlash.avr109 : McuFlash.stk500)(p, McuFlash.parseHex(res.hex), chip, step);
        if (done.sig) PORT_CHIP.set(port, McuFlash.chipOf(done.sig).name); BD.port = port; showPort();
        const chipName = done.sig ? McuFlash.chipOf(done.sig).name : "", found = [onPort, chipName].filter(Boolean).join(", ");
        say({ ok: `Uploaded and read back: ${fmtN(done.bytes)} bytes. The board runs the sketch now${found ? `. On the port: ${found}` : ""}` });
      } catch (e) {
        BD.pick = null;
        const why = e && e.why, m = String(e && e.message || e);
        const isA = (q, tail) => { const bs = q.boards.filter(id => id !== c.params.board); return `${q.name || "an unknown chip"} (${q.sig})${bs.length ? `: ${bs.length > 1 ? "one of " : "the "}${bs.map(shortOf).join(", ")}` : ""}${tail || ""}`; };
        const one = q => { const bs = q.boards.filter(id => id !== c.params.board); return bs.length === 1 ? { board: bs[0] } : null; };
        if (why === "signature" && e.sig) { const q = McuFlash.chipOf(e.sig); PORT_CHIP.set(port, q.name); showPort(); say({ err: `The board on the port has an ${isA(q)}, and the board on the sheet is the ${nm} (${chip.name}). Nothing was written${one(q) ? "" : ". Set the board on the sheet to the one plugged in (its Board field), then upload again"}`, fix: one(q) }); return; }
        if (why === "nosync" && !cat) {
          // nobody answered as the sheet's board would: is it another board?
          if (p) { await p.close(); p = null; }
          say({ busy: true, text: "No answer as the sheet's board: asking which board this is…" });
          let got = null; try { got = await McuFlash.probe(port, { proto, baud }); } catch (e2) { got = null; }
          if (got) {
            PORT_CHIP.set(port, got.chip.name); showPort();
            const same = got.chip.boards.includes(c.params.board), spd = `${fmtN(got.baud)} baud`;
            // a Nano whose bootloader is the other one: the tick is set as the board answered, and the upload goes again by itself, once
            if (same && c.params.board === "nano" && !BD.again) {
              opts.oldBoot = got.baud === 57600; save(); BD.again = true; BD.port = port;
              if (p) { await p.close(); p = null; }
              say({ busy: true, text: `This Nano has the ${opts.oldBoot ? "old" : "new"} bootloader (it answers at ${spd}): noted below, uploading again…` });
              BD.up = null; setTimeout(() => upload().finally(() => { BD.again = false; }), 0);
              return;
            }
            say({ err: same && c.params.board === "nano" && got.baud === 57600 ? `The board on the port is a Nano with the old bootloader (ATmega328P at ${spd}). Tick the old bootloader below and upload again. Nothing was written`
              : same && got.baud === 115200 && c.params.board === "nano" ? `The board on the port is a Nano with the new bootloader (ATmega328P at ${spd}). Clear the old bootloader tick below and upload again. Nothing was written`
              : same ? `The board on the port has the ${nm}'s chip (${got.chip.name}) but its bootloader answers at ${spd}, not at ${fmtN(baud)}: ${got.baud === 57600 ? "it is a Nano with the old bootloader or a Pro Mini" : "it is a UNO or a Nano with the new bootloader"}. Set that board on the sheet (its Board field) and upload again. Nothing was written`
                : `The board on the port has an ${isA(got.chip)}, and the board on the sheet is the ${nm} (${chip.name}). Nothing was written${one(got.chip) ? "" : ". Set the board on the sheet to the one plugged in (its Board field), then upload again"}`, fix: same ? null : one(got.chip) });
            return;
          }
        }
        say({ err: why === "noboot" ? `${m}. Press Upload again: at “Choose bootloader port” pick the port that has just appeared`
          : why === "nosync" && cat ? (moved ? `The ${nm}'s bootloader went back to the sketch before the upload began (it waits 8 seconds). Press Upload again: the browser knows its port now`
            : `The ${nm} did not go to its bootloader. Press its reset button twice quickly, then Upload within 8 seconds and choose the port that appears`)
            : why === "nosync" ? `The board does not answer at ${fmtN(baud)} baud. Is it the right port${c.params.board === "nano" ? "? An older Nano or a clone: tick the old bootloader below and upload again" : ", and the right board on the sheet?"}`
              : e && e.name === "InvalidStateError" || /open/i.test(m) && !why ? "The port could not be opened: another program holds it (the Arduino IDE's serial monitor?). Close that and upload again"
                : why ? m : `The upload stopped: ${m}. Check the cable and upload again` });
      } finally { if (p) await p.close(); if (RB.on && !RB.port) realStart(); }
    }
    function buildWire() {
      const tb = $("btn-cd-build"); if (tb) tb.addEventListener("click", () => toggleBuild());
      // Upload beside Build: the way to the real board is not hidden inside the Build panel
      const tu = $("btn-cd-upload"); if (tu) tu.addEventListener("click", () => upload());
      const tp = $("btn-cd-port"); if (tp) tp.addEventListener("click", choosePort);
      $("cd-bd-up-status").addEventListener("click", e => {
        const b = e.target.closest("[data-fix-board]"), c = current(); if (!b || !c) return;
        const to = McuBoards.get(b.dataset.fixBoard); c.params.board = to.id; S.topo = null; commit(); if (cad.updateInspector) cad.updateInspector();
        BD.anyway = null; BD.up = { note: `The board on the sheet is the ${to.short || to.name} now${S.wires.length ? ": its pins may sit elsewhere, so look at the wiring" : ""}. Press Upload… to write the sketch to it` };
        open(c); showBuild(); showPort(); $("btn-cd-bd-up").focus();
      });
      // a board plugged in or pulled out: the browser says so for the ports it knows
      if (navigator.serial && navigator.serial.addEventListener) { navigator.serial.addEventListener("connect", () => showPort()); navigator.serial.addEventListener("disconnect", () => showPort()); }
      $("btn-cd-bd-close").addEventListener("click", () => toggleBuild(false));
      $("btn-cd-bd-run").addEventListener("click", () => runBuild());
      $("btn-cd-bd-hex").addEventListener("click", saveHex);
      $("btn-cd-bd-up").addEventListener("click", upload);
      $("cd-bd-old").addEventListener("change", e => { opts.oldBoot = e.target.checked; save(); });
      $("btn-cd-bd-libs").addEventListener("click", () => { const d = $("cd-bd-libs"); if (d.hidden) return; d.open = !d.open; $("btn-cd-bd-libs").setAttribute("aria-expanded", String(d.open)); if (d.open) { d.scrollIntoView({ block: "start" }); $("cd-bd-lib-q").focus(); } });
      $("cd-bd-libs").addEventListener("click", libClick);
      $("cd-bd-lib-form").addEventListener("submit", e => { e.preventDefault(); findLibs(false); });
      $("btn-cd-bd-lib-fresh").addEventListener("click", () => findLibs(true));
      $("cd-bd-lib-auto").addEventListener("change", e => { opts.autoLib = e.target.checked; save(); });
      $("cd-bd-libs").addEventListener("toggle", e => { $("btn-cd-bd-libs").setAttribute("aria-expanded", String(e.target.open)); $("btn-cd-bd-libs").classList.toggle("active", e.target.open); });
      $("cd-bd-errs").addEventListener("click", e => { const r = e.target.closest("[data-bl]"); if (r && +r.dataset.bl) gotoLine(+r.dataset.bl); });
    }
    function syncTools() {
      const ex = $("cd-example"), st = $("cd-stop"), c = current(), list = boards();
      showPort();
      showTabs(); showTest();
      const who = $("cd-who"); if (who) { who.hidden = list.length < 2 || !!opts.plot; who.value = opts.who === "all" ? "all" : "one"; }
      if (ex && c) {
        const B = boardOf(c), others = list.filter(b => b !== c && String(b.params.code || "").trim());
        const html = `<option value="">Choose a sketch…</option>` + EXAMPLES.filter(x => exampleFits(x, B)).map(x => `<option value="${x.id}">${escH(x.name)}</option>`).join("")
          + (others.length ? `<optgroup label="${window.I18n && window.I18n.lang === "ru" ? window.I18n.ru("Copy from another board") : "Copy from another board"}">${others.map(b => `<option value="board:${b.id}">${escH(nameOf(b))}</option>`).join("")}</optgroup>` : "");
        if (ex.innerHTML !== html) ex.innerHTML = html;
      }
      if (st && document.activeElement !== st) st.value = transient.opts.stop;
      const run = $("btn-cd-run"), busy = !!(S.tran && S.tran.job);
      if (run) run.textContent = busy ? `■ Stop · ${Math.floor((S.tran.progress || 0) * 100)} %` : "▶ Run sketch";
      const lv = $("btn-cd-live");
      if (lv) { lv.textContent = L.on || L.starting ? "■ Stop live" : "▶ Run live"; lv.classList.toggle("active", L.on); lv.setAttribute("aria-pressed", String(L.on)); }
      const send = $("cd-send"), sb = $("btn-cd-send"), hint = $("cd-send-hint");
      const rb = $("btn-cd-real"), rbd = $("cd-real-baud");
      if (rb) { rb.classList.toggle("active", RB.on); rb.setAttribute("aria-pressed", String(RB.on)); rb.hidden = !c || !serialNow(); rbd.hidden = !RB.on; }
      if (send && RB.on) { send.disabled = !RB.port; sb.disabled = !RB.port; hint.textContent = RB.port ? "Enter sends to the real board" : "The real board's port is not open"; }
      else if (send) { send.disabled = !L.on; sb.disabled = !L.on; hint.textContent = L.on ? (list.length > 1 && c ? `Enter sends to ${desig(c)}` : "Enter sends") : "Works while Run live is on"; }
      document.querySelectorAll('.bom-tools[data-for="code"] .cd-need').forEach(el => { el.hidden = !c; });
      const xw = $("cd-exact-wrap"), xs = $("cd-exact");
      if (xw && c) { xw.hidden = !canExact(c); if (document.activeElement !== xs) xs.value = exactAsked(c) ? "1" : ""; xs.disabled = EX.busy; }
      showDebug();
    }
    function build() {
      const host = $("cd-pane"); if (!host || M.built) return;
      M.built = true;
      host.innerHTML = `<div class="bom-empty" id="cd-empty" hidden><p>This sheet has no microcontroller board yet. Place one, wire its pins, and its sketch is written and run here. <a href="help.html#sim-mcu" target="_blank" rel="noopener">How it works</a></p>
          <p><button type="button" class="btn primary" data-add="uno">Add an Arduino UNO R3</button> <button type="button" class="btn" data-add="nano">Add an Arduino Nano</button> <button type="button" class="btn" data-add="esp32">Add an ESP32-DevKitC</button></p></div>
        <div class="cd-main" id="cd-main">
          <div class="cd-edit">
            <div id="cd-tabs" class="cd-tabs" role="tablist" aria-label="Boards on this sheet"></div>
            <div class="cd-code"><div class="cd-gutter-box" aria-hidden="true" title="Click a line's number to set a breakpoint there: under Run live the sketch stops before that line (F9 in the editor)"><pre id="cd-gutter"></pre></div>
              <div class="cd-area"><pre id="cd-hl" aria-hidden="true"></pre><textarea id="cd-text" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" aria-label="Sketch" aria-describedby="cd-status cd-keys" role="combobox" aria-multiline="true" aria-haspopup="listbox" aria-expanded="false" aria-controls="cd-comp-list" aria-autocomplete="list"></textarea><div id="cd-comp" class="cd-comp" hidden></div></div></div>
            <div id="cd-dbg-bar" class="cd-dbg-bar" role="toolbar" aria-label="Debugger" hidden>
              <button type="button" class="btn" id="btn-cd-dbg-go" data-mode="pause">‖ Pause</button>
              <button type="button" class="btn" data-step="over" id="btn-cd-dbg-over" title="Run the line the sketch stands at and stop at the next one; a function it calls runs whole (F10). While the sketch runs: stop at its next line">Step over</button>
              <button type="button" class="btn" data-step="into" id="btn-cd-dbg-into" title="Run one line and stop at the next, going into a function of the sketch it calls (F11)">Step into</button>
              <button type="button" class="btn" data-step="out" id="btn-cd-dbg-out" title="Run to the end of this function and stop where it was called (Shift+F11)">Step out</button>
              <button type="button" class="btn toggle" id="btn-cd-dbg-vars" aria-expanded="false" aria-controls="cd-dbg" title="The sketch's variables: a watch list of your own, the ones in reach where the sketch stands, the globals and the calls">Variables</button>
              <span id="cd-dbg-status" class="cd-st" role="status" aria-live="polite"></span>
            </div>
            <div class="cd-foot"><span id="cd-status" class="cd-st" role="status" aria-live="polite"></span><span id="cd-saved" class="muted" role="status" aria-live="polite"></span><span id="cd-undo"></span><span id="cd-keys" class="muted">Tab indents · Ctrl+Space completes · Esc, then Tab leaves the editor · Ctrl+Enter runs</span></div>
            <ul id="cd-problems" class="cd-problems" aria-label="Problems in the sketch" hidden></ul>
          </div>
          <div class="cd-side">
           <div class="cd-box" id="cd-ser-box" role="region" aria-label="Serial monitor">
            <div class="cd-side-head"><b>Serial monitor</b><select id="cd-who" class="tol-sel" title="Whose output is shown: the board in the editor, or every board's in the order it was printed" aria-label="Whose output" hidden><option value="one">This board</option><option value="all">All boards</option></select><span id="cd-baud" class="muted"></span>
              <button type="button" class="btn toggle" id="btn-cd-plot" aria-pressed="false" title="Serial plotter: the numbers the sketch prints, drawn as curves over the run's time. Press again for the text">Plotter</button>
              <button type="button" class="btn toggle" id="btn-cd-web" aria-pressed="false" title="The page the sketch's web server gives a browser. With Run live on, its links, buttons and forms ask the sketch. Press again for the text" hidden>Web page</button>
              <button type="button" class="btn toggle" id="btn-cd-real" aria-pressed="false" title="The serial monitor of the real board: what the board on the USB port prints, in place of the simulation's output, and what you type goes to it (Chrome, Edge). The plotter draws it too. Press again for the simulation">Real board</button>
              <select id="cd-real-baud" class="tol-sel" title="The speed of the real board's serial port: the one in the sketch's Serial.begin(), unless you choose another" aria-label="Speed of the real board's port" hidden><option value="">Sketch's speed</option>${[300, 1200, 2400, 4800, 9600, 19200, 38400, 57600, 74880, 115200, 230400, 250000, 500000, 1000000].map(b => `<option value="${b}">${b.toLocaleString("en-US")} baud</option>`).join("")}</select><span class="cd-grow"></span>
              <select id="cd-plot-span" class="tol-sel" title="How much of the run the plot shows" aria-label="Time shown" hidden><option value="0">Whole run</option><option value="10">Last 10 s</option><option value="2">Last 2 s</option></select>
              <label id="cd-times-wrap" title="The simulation's time in front of each line" hidden><input type="checkbox" id="cd-times"> Time of each line</label>
              <button type="button" class="btn" id="btn-cd-copy" title="Copy everything the sketch printed" hidden>Copy output</button></div>
            <div id="cd-serial-note" class="cd-note" role="status" aria-live="polite"></div>
            <pre id="cd-serial" role="log" aria-label="What the sketch printed" tabindex="0"></pre>
            <div id="cd-hid" hidden><div class="cd-hid-head"><b>As a USB keyboard and mouse</b> <span class="muted">what the computer on the board's USB cable got</span></div><pre id="cd-hid-log" role="log" aria-label="What the board typed and did with the mouse on the computer" tabindex="0"></pre></div>
            <div id="cd-plot" hidden>
              <div id="cd-plot-empty" class="cd-note" hidden></div>
              <div id="cd-plot-legend" role="group" aria-label="Curves: press one to hide or show it"></div>
              <div id="cd-plot-chart" tabindex="0" role="group" aria-label="Plot of the printed numbers. Left and right arrows step through the points, Esc lets go" aria-describedby="cd-plot-read"></div>
              <div id="cd-plot-read" class="muted" role="status" aria-live="polite"></div>
            </div>
            <div id="cd-web" hidden>
              <form id="cd-web-form" class="cd-web-bar" autocomplete="off">
                <label for="cd-web-url" id="cd-web-host">http://192.168.1.50</label><input type="text" id="cd-web-url" value="/" spellcheck="false" autocapitalize="off" aria-describedby="cd-web-status">
                <button type="submit" class="btn" id="btn-cd-web-go" title="Ask the sketch's web server for this address (Run live has to be on)">Open</button>
              </form>
              <div id="cd-web-status" class="cd-note" role="status" aria-live="polite"></div>
              <iframe id="cd-web-view" title="The page the sketch serves" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer"></iframe>
            </div>
            <form id="cd-send-form" class="cd-send" autocomplete="off">
              <label for="cd-send">To the sketch</label><input type="text" id="cd-send" aria-describedby="cd-send-hint" spellcheck="false" autocapitalize="off" disabled>
              <select id="cd-eol" class="tol-sel" title="What is sent after the text" aria-label="Line ending"><option value="nl">Newline</option><option value="">No line ending</option><option value="cr">Carriage return</option><option value="crnl">Both NL and CR</option></select>
              <button type="submit" class="btn" id="btn-cd-send" disabled>Send</button><span id="cd-send-hint" class="muted"></span>
            </form>
           </div>
           <div class="cd-box" id="cd-test" role="region" aria-label="Test script" hidden>
            <div class="cd-side-head"><b>Test script</b><span id="cd-test-board" class="muted"></span><span class="cd-grow"></span>
              <button type="button" class="btn primary" id="btn-cd-test-run" title="Run the circuit with the sketch for as long as the script's last time, doing its steps on the way, then judge its checks (Ctrl+Enter in the script)">▶ Run test</button>
              <button type="button" class="btn" id="btn-cd-test-close" title="Close the test script and show the serial monitor again">Serial monitor</button></div>
            <div id="cd-test-status" class="cd-st" role="status" aria-live="polite" hidden></div>
            <label for="cd-test-text" class="cd-t-label">Steps and checks, one a line</label>
            <textarea id="cd-test-text" spellcheck="false" autocapitalize="off" autocomplete="off" wrap="off" rows="6" aria-describedby="cd-test-help cd-test-errs"></textarea>
            <ul id="cd-test-errs" class="cd-t-out" aria-label="Lines of the script that cannot be run" hidden></ul>
            <ol id="cd-test-out" class="cd-t-out" aria-label="What each line did" hidden></ol>
            <div id="cd-test-help" class="cd-note">A test does what a hand would on the bench and says what should follow: <code>at 2 s: press SB1 for 0.2 s</code> <code>by 5 s: expect K1 on</code> <code>at 5 s: expect V(OUT) &gt; 2.5 V</code> <code>by 6 s: expect serial "Done"</code> <button type="button" class="btn" id="btn-cd-test-start" title="Write a first script for this circuit: its button, switch and pot moved, and the things a test can check here as notes to switch on">Write a starter</button> <a href="help.html#sim-mcu-test" target="_blank" rel="noopener">Every step and check</a></div>
           </div>
           <div class="cd-box" id="cd-build" role="region" aria-label="Build" hidden>
            <div class="cd-side-head"><b>Build</b><span id="cd-bd-board" class="muted"></span><span class="cd-grow"></span>
              <button type="button" class="btn primary" id="btn-cd-bd-run" title="Compile the sketch for this board with the Arduino IDE's compiler (avr-gcc), here in the browser">Build</button>
              <button type="button" class="btn" id="btn-cd-bd-hex" title="Save the built program as an Intel HEX file, for avrdude or another programmer">Save .hex</button>
              <button type="button" class="btn" id="btn-cd-bd-up" title="Write the built program to the board on a USB port, as the Arduino IDE's Upload does (Chrome or Edge)">Upload…</button>
              <button type="button" class="btn" id="btn-cd-bd-libs" aria-expanded="false" aria-controls="cd-bd-libs" title="The Arduino libraries of this sketch: find one in the Arduino IDE's list, add it, take it out">Libraries</button>
              <button type="button" class="btn" id="btn-cd-bd-close" title="Close Build and show the serial monitor again">Serial monitor</button></div>
            <div id="cd-bd-up-status" class="cd-st" role="status" aria-live="polite" hidden></div>
            <div id="cd-bd-status" class="cd-st" role="status" aria-live="polite" hidden></div>
            <div id="cd-bd-added" class="cd-st cd-pn-st ok" role="status" aria-live="polite" hidden></div>
            <progress id="cd-bd-bar" max="1" value="0" aria-label="Progress" hidden></progress>
            <dl id="cd-bd-sizes" hidden></dl>
            <ul id="cd-bd-errs" class="cd-t-out" aria-label="What the compiler found" hidden></ul>
            <label id="cd-bd-old-wrap" class="cd-bd-opt" hidden><input type="checkbox" id="cd-bd-old"> <span>This Nano has the old bootloader (57600 baud)</span></label>
            <div id="cd-bd-help" class="cd-note"></div>
            <details id="cd-bd-libs" class="cd-bd-libs">
              <summary><b>Libraries</b> <span id="cd-bd-lib-n" class="muted"></span></summary>
              <ul id="cd-bd-lib-own" class="cd-lib-list" aria-label="Libraries added to this sketch" hidden></ul>
              <form id="cd-bd-lib-form" class="cd-lib-find" role="search">
                <label for="cd-bd-lib-q">Find in the Arduino list</label>
                <input type="search" id="cd-bd-lib-q" spellcheck="false" autocomplete="off" placeholder="DHT, NeoPixel, OLED…">
                <button type="submit" class="btn" id="btn-cd-bd-lib-find">Find</button>
              </form>
              <div id="cd-bd-lib-st" class="cd-st" role="status" aria-live="polite" hidden></div>
              <ul id="cd-bd-lib-res" class="cd-lib-list" aria-label="Libraries found" hidden></ul>
              <label class="cd-bd-opt"><input type="checkbox" id="cd-bd-lib-auto"> <span>Fetch a library when the sketch includes a file none has</span></label>
              <div class="cd-lib-foot"><span id="cd-bd-lib-foot" class="muted"></span> <button type="button" class="btn" id="btn-cd-bd-lib-fresh" title="Fetch the Arduino list again now (it is fetched again by itself after a week)" hidden>Fetch the list again</button></div>
            </details>
           </div>
           <div class="cd-box" id="cd-pins" role="region" aria-label="Pins" hidden>
            <div class="cd-side-head"><b>Pins</b><span id="cd-pn-board" class="muted"></span><span class="cd-grow"></span>
              <button type="button" class="btn" id="btn-cd-pn-close" title="Close the pin planner and show the serial monitor again">Serial monitor</button></div>
            <div id="cd-pn-status" class="cd-st" role="status" aria-live="polite"></div>
            <div class="cd-pn-find"><label for="cd-pn-job">Find a free pin for</label>
              <select id="cd-pn-job" class="tol-sel"><option value="">Choose a job…</option>${Object.keys(McuPins.JOBS).map(k => `<option value="${k}">${McuPins.JOBS[k]}</option>`).join("")}</select>
              <label title="Also the pins that are neither wired nor used by the sketch, with what each can do"><input type="checkbox" id="cd-pn-all"> Show every pin</label>
              <div id="cd-pn-found" role="status" aria-live="polite"></div></div>
            <div class="cd-pn-body" tabindex="0" role="group" aria-label="Conflicts and the board's pins">
              <ul id="cd-pn-issues" class="cd-problems cd-pn-issues" aria-label="Pin conflicts" hidden></ul>
              <div class="cd-pn-scroll">
                <table class="cd-pn-table"><thead><tr><th scope="col">Board pin</th><th scope="col">Can do</th><th scope="col">Wired to</th><th scope="col">Used by the sketch as</th></tr></thead><tbody id="cd-pn-rows"></tbody></table></div>
            </div>
           </div>
           <div class="cd-box" id="cd-ai" role="region" aria-label="AI helper" hidden>
            <div class="cd-side-head"><b>AI helper</b><button type="button" class="btn link" id="cd-ai-who" title="The AI provider and model in use: change them in AI settings"></button><span class="cd-grow"></span>
              <button type="button" class="btn" id="btn-cd-ai-close" title="Close the AI helper and show the serial monitor again">Serial monitor</button></div>
            <div class="cd-ai-body" id="cd-ai-body">
              <form id="cd-ai-form" autocomplete="off" hidden>
                <label for="cd-ai-text" id="cd-ai-ask"></label>
                <textarea id="cd-ai-text" rows="3" aria-describedby="cd-ai-need"></textarea>
                <div class="cd-ai-row"><button type="submit" class="btn primary" id="btn-cd-ai-go"></button><span class="muted">Ctrl+Enter sends</span></div>
                <div id="cd-ai-need" class="cd-note bad" role="alert" hidden></div>
              </form>
              <div id="cd-ai-status" class="cd-note" role="status" aria-live="polite" hidden></div>
              <div id="cd-ai-out"></div>
              <details id="cd-ai-seen"><summary>What the AI sees</summary><pre id="cd-ai-ctx" tabindex="0"></pre></details>
            </div>
           </div>
           <div class="cd-box cd-dbg" id="cd-dbg" role="region" aria-label="Variables" hidden>
            <form id="cd-dbg-form" class="cd-side-head cd-dbg-add" autocomplete="off"><b>Variables</b><label for="cd-dbg-expr">Watch</label><input type="text" id="cd-dbg-expr" spellcheck="false" autocapitalize="off" placeholder="count, buf[2], pt.x" aria-describedby="cd-dbg-err">
              <button type="submit" class="btn" id="btn-cd-dbg-add" title="Keep this variable on the list: its value shows while the sketch runs and at every stop">Add to the list</button><span class="cd-grow"></span><button type="button" class="btn" id="btn-cd-dbg-close" title="Hide the variables (the Variables button under the editor shows them again)">Hide variables</button><span id="cd-dbg-err" class="cd-note bad" role="alert" hidden></span></form>
            <div class="cd-dbg-body" tabindex="0" role="group" aria-label="The sketch's variables and their values"><table class="cd-dbg-table"><tbody id="cd-dbg-rows"></tbody></table></div>
           </div>
          </div>
        </div>`;
      const ta = $("cd-text");
      ta.addEventListener("input", onInput);
      ta.addEventListener("keydown", onKey);
      ta.addEventListener("scroll", () => { scroll(); closeComp(); });
      ta.addEventListener("mousedown", () => { closeComp(); CP.over = -1; });
      $("cd-comp").addEventListener("mousedown", e => { e.preventDefault(); const li = e.target.closest(".cd-ci"); if (li) takeComp(+li.dataset.k); });
      ta.addEventListener("focus", () => { delete ta.dataset.free; $("cd-keys").textContent = "Tab indents · Ctrl+Space completes · Esc, then Tab leaves the editor · Ctrl+Enter runs"; });
      ta.addEventListener("blur", () => { closeComp(); flush(); });
      $("cd-tabs").addEventListener("keydown", e => {
        const tabs = [...$("cd-tabs").querySelectorAll(".cd-tab")], k = tabs.indexOf(document.activeElement); if (k < 0) return;
        const to = e.key === "ArrowRight" ? (k + 1) % tabs.length : e.key === "ArrowLeft" ? (k + tabs.length - 1) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
        if (to < 0) return;
        e.preventDefault(); pick(tabs[to].dataset.id); sync(true); const t = $("cd-tabs").querySelector(".cd-tab.active"); if (t) t.focus();
      });
      host.addEventListener("click", e => {
        const tab = e.target.closest(".cd-tab"); if (tab) { if (tab.dataset.id !== M.id) { pick(tab.dataset.id); sync(true); } return; }
        const p = e.target.closest(".cd-prob"); if (p) { const q = M.problems[+p.dataset.k]; if (q && q.line) gotoLine(q.line); return; }
        const a = e.target.closest("[data-act]"); if (a) { if (a.dataset.act === "run") runSketch(); else if (a.dataset.act === "plot") showDock("transient"); else if (a.dataset.act === "web") { const b = $("btn-cd-web"); if (b && !b.hidden && !opts.web) b.click(); } else if (a.dataset.act === "consts") { $("cd-undo").innerHTML = ""; addConsts(); } else if (a.dataset.act === "undo" && M.undo) undoExample(); return; }
        const add = e.target.closest("[data-add]"); if (add) { startPlacing("mcu", { board: add.dataset.add }); setStatus("idle", "Click on the sheet to place the board"); }
      });
      $("cd-send-form").addEventListener("submit", e => { e.preventDefault(); sendSerial(); });
      $("btn-cd-real").addEventListener("click", () => { if (RB.on) realStop().then(() => { syncTools(); showSerial(); }); else realStart(); });
      $("cd-real-baud").addEventListener("change", () => { if (RB.on) realStop(true).then(() => realStart()); });
      $("cd-pins").addEventListener("click", pinsClick);
      $("btn-cd-pn-close").addEventListener("click", () => togglePins(false));
      $("cd-pn-job").addEventListener("change", e => { PN.job = e.target.value; showFound(); });
      $("cd-pn-all").addEventListener("change", e => { PN.all = e.target.checked; opts.pinsAll = PN.all; save(); showPins(); });
      $("cd-ai").addEventListener("click", aiClick);
      $("cd-ai").addEventListener("change", e => { if (e.target.id === "cd-ai-auto") { AIH.auto = e.target.checked; opts.aiAuto = AIH.auto; save(); } });
      $("cd-ai-form").addEventListener("submit", aiSubmit);
      $("cd-ai-text").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("cd-ai-form").requestSubmit(); } });
      $("cd-ai-who").addEventListener("click", aiSettings);
      $("btn-cd-ai-close").addEventListener("click", aiClose);
      $("cd-ai-seen").addEventListener("toggle", aiShow);
      $("cd-eol").value = opts.eol === undefined ? "nl" : opts.eol;
      $("cd-eol").addEventListener("change", e => { opts.eol = e.target.value; save(); });
      $("cd-who").addEventListener("change", e => { opts.who = e.target.value; save(); showSerial(); });
      $("cd-times").checked = opts.times;
      $("cd-times").addEventListener("change", e => { opts.times = e.target.checked; save(); showSerial(); });
      plotWire(); testWire(); buildWire(); dbgWire();
      const tb = $("btn-cd-test"); if (tb) tb.addEventListener("click", () => toggleTest());
      $("btn-cd-copy").addEventListener("click", () => {
        const plot = !$("cd-plot").hidden && PL.data, text = plot ? SerialPlot.csv(PL.data) : $("cd-serial").textContent;
        (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => setStatus("ok", plot ? "The plotted numbers are copied as a table (CSV)" : "Serial output copied"), () => setStatus("warn", "The browser did not allow copying: select the text and press Ctrl+C"));
      });
    }
    // the tab drawn again: after an edit elsewhere (undo, another file, the board deleted) the editor follows
    function sync(force) {
      const host = $("cd-pane"); if (!host) return;
      syncTools();
      if (host.hidden) return;
      build();
      const sel = S.sel && S.sel.comps && S.sel.comps.size === 1 ? S.comps.find(k => S.sel.comps.has(k.id)) : null;
      if (M.keep && (M.keep.id !== M.id || M.keep.sel !== (sel ? sel.id : null))) M.keep = null;
      if (sel && sel.type === "mcu" && sel.id !== M.id && document.activeElement !== $("cd-text") && !M.keep) pick(sel.id);
      const c = current();
      $("cd-empty").hidden = !!c; $("cd-main").hidden = !c;
      if (!c) { M.id = null; return; }
      if (M.id !== c.id) { M.id = c.id; M.run = null; M.runError = null; M.stale = false; force = true; }
      const ta = $("cd-text"), code = String(c.params.code || "");
      if (ta.value !== code || force) {
        if (ta.value !== code) ta.value = code;
        check(); showProblems(); showSerial();
      }
      if (M.restore === c.id) { const v = views.get(c.id); M.restore = null; if (v) { ta.setSelectionRange(Math.min(v.a, code.length), Math.min(v.b, code.length)); ta.scrollTop = v.top; ta.scrollLeft = v.left; scroll(); } }
      if (M.outlined !== editing()) { M.outlined = editing(); render(); }
      // the wiring changed under an open planner: it follows
      if (PN.open && pinSig(c) !== PN.sig) { check(); showProblems(); }
      syncTools();
    }
    // each board's place in its sketch (caret, scroll) is kept while another board is shown
    const views = new Map();
    function pick(id) {
      const ta = $("cd-text"); if (ta && M.id && M.id !== id) views.set(M.id, { a: ta.selectionStart, b: ta.selectionEnd, top: ta.scrollTop, left: ta.scrollLeft });
      flush(); closeComp(); M.id = id; M.run = lastOf(id); M.runError = null; M.stale = false; M.undo = null; const u = $("cd-undo"); if (u) u.innerHTML = "";
      M.restore = id;
    }
    // the board whose sketch is on screen (the sheet outlines it), or null
    const editing = () => { const h = $("cd-pane"), c = h && !h.hidden && M.built ? current() : null; return c && boards().length > 1 ? c.id : null; };
    let lastResult = null;
    const lastOf = id => (lastResult && lastResult.mcu && lastResult.mcu[id]) || null;

    function loadExample(id) {
      const from = /^board:/.test(id) ? S.comps.find(k => k.id === id.slice(6)) : null;
      const c = current(), x = from ? { name: `copy of ${nameOf(from)}`, code: String(from.params.code || ""), copy: true } : EXAMPLES.find(q => q.id === id); if (!c || !x) return;
      flush();
      const was = String(c.params.code || ""), code = x.code || CadLib.MCU_BLINK;
      if (was === code) return;
      c.params.code = code; M.stale = !!M.run; commit(); sync(true);
      // the sketch that was there comes back with one press (and with Ctrl+Z on the sheet)
      M.undo = { id: c.id, code: was };
      $("cd-undo").innerHTML = `${x.copy ? `Sketch copied from ${escH(nameOf(from))}` : `Example “${escH(x.name)}” loaded`}. <button type="button" class="btn" data-act="undo">Bring my sketch back</button>`;
      setStatus("ok", x.copy ? `${desig(c)}: sketch copied from ${desig(from)} (Ctrl+Z brings the old one back)` : `${desig(c)}: example “${x.name}” loaded (Ctrl+Z brings the sketch back)`);
    }
    function undoExample() {
      const u = M.undo, c = u && S.comps.find(k => k.id === u.id); M.undo = null; $("cd-undo").innerHTML = "";
      if (!c) return;
      c.params.code = u.code; commit(); sync(true); $("cd-text").focus();
    }
    function openFile(file) {
      const c = current(); if (!c || !file) return;
      if (file.size > 400000) { setStatus("error", `${file.name} is too large for a sketch (400 kB at most)`); return; }
      file.text().then(text => {
        flush();
        const was = String(c.params.code || "");
        c.params.code = text.replace(/\r\n?/g, "\n"); c.params.file = file.name; M.stale = !!M.run; commit(); sync(true);
        M.undo = { id: c.id, code: was };
        $("cd-undo").innerHTML = `${escH(file.name)} opened. <button type="button" class="btn" data-act="undo">Bring my sketch back</button>`;
        setStatus("ok", `${desig(c)}: sketch ${file.name} opened`);
      }, () => setStatus("error", `${file.name} could not be read`));
    }
    function saveFile() {
      const c = current(); if (!c) return;
      flush();
      const name = c.params.file && /\.(ino|cpp|c|txt)$/i.test(c.params.file) ? c.params.file : `${(desig(c) || "sketch").replace(/[^\w.-]+/g, "_")}.ino`;
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([String(c.params.code || "")], { type: "text/plain;charset=utf-8" }));
      a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setStatus("ok", `Saved ${name}`);
    }
    // the sketch checked before a run: with an error nothing runs, the first one is shown (the button stays pressable, it says why)
    function ready(c) {
      flush(); check(); showProblems();
      const bad = exactOf(c) ? null : M.problems.find(p => p.kind === "err");
      if (bad) { if (bad.line) gotoLine(bad.line); else { const b = document.querySelector(".cd-prob.err"); if (b) b.focus(); } setStatus("error", `${desig(c)}: the sketch has an error${bad.line ? ` on line ${bad.line}` : ""}: ${bad.msg}`); return false; }
      return true;
    }
    async function runSketch() {
      const c = current(); if (!c) return;
      if (S.tran && S.tran.job) { transient.stop(); return; }
      if (L.on || L.starting) stopLive();
      if (!ready(c)) return;
      if (!(await exactReady()) || current() !== c) return;
      const st = $("cd-stop"), v = st ? st.value.trim() : transient.opts.stop;
      if (!(parseEng(v) > 0)) { if (st) { st.setAttribute("aria-invalid", "true"); st.focus(); } setStatus("error", "Run for: type how long the sketch should run, in seconds (3, 500m, 0.2)"); return; }
      if (st) st.removeAttribute("aria-invalid");
      M.fromHere = true; M.runError = null; L.why = "";
      transient.setMode("tran"); transient.runFor(v);
      showSerial(); syncTools();
    }
    // a Transient run ended (cad-transient.js): what each board did
    function onTransient(result, error) {
      if (L.on || L.starting) stopLive("a Transient run took over");
      lastResult = result && result.ok ? result : null;
      root.McuState.clear();
      if (lastResult && lastResult.mcu) Object.keys(lastResult.mcu).forEach(id => root.McuState.set(id, lastResult.mcu[id].pins));
      const c = current();
      if (c) {
        M.run = lastOf(c.id); M.runError = lastResult ? null : (boards().length ? error || "the transient failed" : null); M.stale = false;
        // (the pins the sketch used go to the plot as logic lanes: cad-transient.js does it for every run)
      }
      M.fromHere = false;
      if (TS.pending) testDone(result, error); else if (TS.rows && !TS.stale) { TS.stale = true; showTest(); }
      check(); if (M.built) { showProblems(); showSerial(); syncTools(); }
      render();
      aiAfterRun();
    }
    // a simulation ended (the operating point, the steady state): the boards' pins as the sketch holds them
    // there light the lamps and the pin dots (not while a live run shows its own)
    function onSim(r) {
      if (L.on || L.starting || !r || !r.mcu) return;
      Object.keys(r.mcu).forEach(id => root.McuState.set(id, r.mcu[id].pins));
    }
    function progress() { if (M.built && !$("cd-pane").hidden) { showSerial(); syncTools(); } }
    // the circuit changed: the run shown is of the circuit before
    function changed() {
      // the tabs (a board added, named or deleted), the editor (an undo) and the constants' check follow the sheet
      if (M.built && !$("cd-pane").hidden) { sync(); clearTimeout(checkTimer); checkTimer = setTimeout(() => { check(); showProblems(); }, 300); }
      if (L.on) { liveChanged(); return; }
      if ((M.run || M.runError) && !M.stale) { M.stale = true; if (M.built) showSerial(); }
      if (TS.rows && !TS.stale && !TS.pending) { TS.stale = true; if (M.built) showTest(); }
    }

    // ---- Run live: the transient going on in a worker of its own, close to real time, until it is stopped ----
    // (sim-worker.js "live"; the engine's transientLive). The sheet shows it as it goes: the boards' pins and
    // lamps (McuState), the LEDs and relays (S.live, read by cad-anim.js), and a switch, button or pot moved on
    // the sheet changes its resistance in the running circuit. The Transient tab draws the last seconds.
    const LIVE_WIN = 5, LIVE_POINTS = 60000, LIVE_CHARS = 200000;
    const L = { on: false, starting: false, worker: null, seq: 0, wait: new Map(), t: 0, speed: 1, wall0: 0, chunks: [], dig: new Map(), ser: new Map(), hid: new Map(), web: new Map(), last: null, netlist: null, sig: null, list: null, T: null, glow: [], plotAt: 0, serAt: 0, scrolled: false, gen: 0 };
    S.live = { on: false, leds: new Map(), relays: new Map(), parts: new Map(), disp: new Map() };
    root.McuState.shown = () => L.on || !!(S.anim && S.anim.on);
    const post = msg => new Promise(res => { const seq = ++L.seq; L.wait.set(seq, res); L.worker.postMessage(Object.assign({ kind: "live", seq }, msg)); });
    // an element as it is apart from a resistor's value: what must stay the same while the run goes on
    // (a resistor's value and an encoder's place are what a live run takes on the way: not part of the circuit's identity)
    const sigOf = e => JSON.stringify(e.kind === "R" ? Object.assign({}, e, { r: 0 }) : e.live ? Object.assign({}, e, { live: 0, p: Object.assign({}, e.p, { down: false }) }) : e);
    async function startLive() {
      const c = current(); if (!c || L.on || L.starting) return;
      if (S.tran && S.tran.job) transient.stop();
      if (!ready(c)) return;
      if (!(await exactReady()) || current() !== c || L.on || L.starting) return;
      if (typeof Worker === "undefined") { setStatus("error", "Run live needs a browser with web workers"); return; }
      const T = topo();
      if (!T.hasGround) { setStatus("error", "Run live: add a ground symbol to the circuit first"); return; }
      const netlist = buildNetlist(), step = transient.opts.step ? parseEng(transient.opts.step) : 0, gen = ++L.gen;
      try { L.worker = new Worker(workerUrl); } catch (e) { setStatus("error", "Run live could not start its worker"); return; }
      L.worker.onmessage = e => { const res = L.wait.get(e.data.seq); if (res) { L.wait.delete(e.data.seq); res(e.data.result); } };
      L.worker.onerror = e => { if (e && e.preventDefault) e.preventDefault(); stopLive("the engine stopped" + (e && e.message ? ": " + e.message : ""), true); };
      Object.assign(L, { starting: true, t: 0, speed: 1, points: 0, traced: false, chunks: [], dig: new Map(), ser: new Map(), hid: new Map(), web: new Map(), last: null, netlist, sig: netlist.elements.map(sigOf), list: transient.netNames(), T, plotAt: 0, serAt: 0, scrolled: false });
      // what lights by its current: each LED's (neon's) sense resistor
      L.glow = [];
      S.comps.forEach(k => { const e = (k.type === "led" || k.type === "vactrol" || k.type === "neon" || k.type === "buzzer") && netlist.elements.find(x => x.id === k.id + "#rs"); if (e) L.glow.push({ id: k.id, a: e.nodes[0], b: e.nodes[1], r: e.r, abs: k.type === "neon" || k.type === "buzzer" }); });
      M.run = null; M.runError = null; M.stale = false; L.why = "";
      setStatus("busy", "Run live: starting…"); showSerial(); syncTools();
      post({ op: "start", netlist, options: { tStop: 1, maxStep: step > 0 ? step : undefined, uic: transient.opts.start === "zero", currents: true, maxValues: 6e5, debug: dbgArm() } }).then(r => {
        if (gen !== L.gen) return;
        L.starting = false;
        if (!r.ok) { stopLive(r.error || "the circuit could not start", true); return; }
        L.on = true; S.live.on = true; L.wall0 = performance.now();
        setStatus("ok", "Run live: the circuit runs until you stop it. Click a switch or a button, turn a pot, type to the sketch.");
        syncTools(); liveLoop(gen);
      });
    }
    function liveLoop(gen) {
      if (gen !== L.gen || !L.on) return;
      // a sketch stands at a stop and the circuit has settled: the loop waits for the debugger (dbgGo)
      if (DB.settled) { DB.wait = true; return; }
      const now = performance.now(), want = DB.any ? L.t + 2e-3 : (now - L.wall0) / 1000;
      if (want <= L.t + 2e-3 && !DB.any) { setTimeout(() => liveLoop(gen), 12); return; }
      const t0 = L.t;
      post({ op: "run", until: want, wallMs: 40 }).then(r => {
        if (gen !== L.gen) return;
        const wall = (performance.now() - now) / 1000;
        liveTake(r);
        if (!L.on) return;
        // behind the clock: the run owes no more than a fifth of a second (it goes on slower than real time)
        const lag = (performance.now() - L.wall0) / 1000 - L.t;
        if (lag > 0.2) L.wall0 += (lag - 0.2) * 1000;
        if (wall > 0.01) L.speed += 0.2 * (Math.min(1, (L.t - t0) / wall) - L.speed);
        liveLoop(gen);
      });
    }
    // a piece of the run: the boards, the lights, the plot's window
    function liveTake(r) {
      if (r.t && r.t.length) {
        L.t = r.time; L.last = r;
        L.chunks.push(r);
        // the window: the last LIVE_WIN seconds, less where a fast PWM makes them more points than the plot can redraw
        L.points += r.t.length;
        while (L.chunks.length > 1 && (L.chunks[0].t[L.chunks[0].t.length - 1] < L.t - LIVE_WIN || L.points > LIVE_POINTS)) L.points -= L.chunks.shift().t.length;
        (r.digital || []).forEach(d => {
          let q = L.dig.get(d.name); if (!q) L.dig.set(d.name, q = { t: [], v: [] });
          for (let i = 0; i < d.t.length; i++) if (!q.t.length || d.t[i] > q.t[q.t.length - 1]) { q.t.push(d.t[i]); q.v.push(d.v[i]); }
          let k = 0; while (k + 1 < q.t.length && q.t[k + 1] <= L.t - LIVE_WIN) k++;
          if (k) { q.t.splice(0, k); q.v.splice(0, k); }
        });
        // each light's current, averaged over the piece (a PWM's brightness is its average)
        const t = r.t, span = t[t.length - 1] - t[0];
        L.glow.forEach(g => {
          const va = g.a ? r.nodes[g.a] : null, vb = g.b ? r.nodes[g.b] : null, at = i => { const v = ((va ? va[i] : 0) - (vb ? vb[i] : 0)) / g.r; return g.abs ? Math.abs(v) : v; };
          let sum = 0; for (let i = 1; i < t.length; i++) sum += (at(i) + at(i - 1)) / 2 * (t[i] - t[i - 1]);
          S.live.leds.set(g.id, span > 0 ? sum / span : at(t.length - 1));
        });
        Object.keys(r.parts || {}).forEach(id => S.live.parts.set(id, r.parts[id]));
        // the displays and bus chips as they are now (the inspector and the screen follow the run)
        Object.keys(r.disp || {}).forEach(id => S.live.disp.set(id, r.disp[id]));
        Object.keys(r.latches || {}).forEach(id => { const h = id.indexOf("#"); S.live.relays.set(h < 0 ? id : id.slice(0, h), r.latches[id] > 0.5); });
      }
      if (r.mcu) Object.keys(r.mcu).forEach(id => {
        const rep = r.mcu[id]; let acc = L.ser.get(id); if (!acc) L.ser.set(id, acc = { list: [], size: 0 });
        rep.serial.forEach(q => { acc.list.push(q); acc.size += q.s.length; });
        while (acc.size > LIVE_CHARS && acc.list.length > 1) acc.size -= acc.list.shift().s.length;
        root.McuState.set(id, rep.pins);
        rep.serial = acc.list;
        if (rep.hid) { let hl = L.hid.get(id); if (!hl) L.hid.set(id, hl = []); rep.hid.forEach(q => hl.push(q)); if (hl.length > 4000) hl.splice(0, hl.length - 4000); rep.hid = hl; }
        // what the web server answered so far (the run hands out each answer once)
        if (rep.web) { let wl = L.web.get(id); if (!wl) L.web.set(id, wl = []); rep.web.log.forEach(q => wl.push(q)); if (wl.length > 80) wl.splice(0, wl.length - 80); rep.web.log = wl; }
      });
      const c = current();
      if (c && r.mcu && r.mcu[c.id]) M.run = r.mcu[c.id];
      if (r.time !== undefined && r.time > L.t) L.t = r.time;
      dbgTake(r);
      // the pins the sketch drives go to the plot, as logic traces (once they are known)
      if (c && M.run && !L.traced && M.run.setup && L.t > 0.05) {
        L.traced = true;
        transient.addLogic(M.run.pins.filter(p => p.used).slice(0, 8).map(p => `D(${desig(c)}:${p.key})`));
      }
      if (r.ok === false) { stopLive(r.error || "the run failed", true); return; }
      const now = performance.now();
      if (M.built && !$("cd-pane").hidden && now - L.serAt > 120) { L.serAt = now; showSerial(); }
      const tp = $("tr-pane");
      if (tp && !tp.hidden && now - L.plotAt > 250) { L.plotAt = now; transient.live(liveResult(), L.list, L.T); }
      render();
    }
    // the window's pieces as one run, for the Transient tab
    function liveResult() {
      const cs = L.chunks, n = cs.reduce((q, c) => q + c.t.length, 0), first = cs[0];
      const cat = (pick, F) => { const a = new F(n); let o = 0; cs.forEach(c => { a.set(pick(c), o); o += c.t.length; }); return a; };
      const currents = {};
      Object.keys(first.currents).forEach(id => { currents[id] = cat(c => c.currents[id], Float32Array); });
      const mcu = {};
      if (L.last && L.last.mcu) Object.keys(L.last.mcu).forEach(id => { mcu[id] = L.last.mcu[id]; });
      const t = cat(c => c.t, Float64Array);
      return { ok: true, t, nodes: first.nodes.map((a, k) => (a ? cat(c => c.nodes[k], Float32Array) : null)), currents, points: n,
        pinI: first.pinI ? { ids: first.pinI.ids, vals: first.pinI.vals.map((_, k) => cat(c => c.pinI.vals[k], Float32Array)) } : null,
        digital: [...L.dig].map(([name, q]) => ({ name, t: Float64Array.from(q.t), v: Uint8Array.from(q.v) })), mcu,
        steps: n, rejected: 0, tStop: L.t, tStart: t[0], elapsedMs: 0 };
    }
    // why: said in the status line when the run stopped by itself; bad: it failed
    function stopLive(why, bad) {
      const was = L.on || L.starting;
      L.gen++; L.on = false; L.starting = false; S.live.on = false; S.live.leds.clear(); S.live.relays.clear(); S.live.parts.clear(); S.live.disp.clear();
      if (L.worker) { L.worker.onmessage = L.worker.onerror = null; L.worker.terminate(); L.worker = null; }
      L.wait.clear(); dbgOff();
      if (!was) return;
      if (L.chunks.length) { const res = liveResult(); lastResult = res; transient.live(res, L.list, L.T); transient.liveEnd(); }
      L.chunks = [];
      if (bad) M.runError = why; else L.why = why || "";
      setStatus(bad ? "error" : "ok", `Run live stopped at ${L.t.toFixed(1)} s${why ? ": " + why : ""}`);
      check(); if (M.built) { showProblems(); showSerial(); syncTools(); }
      render();
    }
    // ---- the debugger (Run live): breakpoints, pause, steps, the variables ----
    // A live run's sketches are debug builds (mcu-sketch.js): a board's sketch stops at a line, goes on a step at a
    // time, and says what its variables hold. The circuit's time stands while a sketch does.
    // (a board that runs its built program stops where the compiler says a line starts; before the program is built,
    // where the interpreter would)
    function dbgStops(c) {
      if (exactOf(c) && hexFresh(c) && c.params.dbg && c.params.dbg.lines) { const L = c.params.dbg.lines, out = new Set(); for (let k = 1; k < L.length; k += 2) if (L[k] > 0) out.add(L[k]); return [...out].sort((a, b) => a - b); }
      return dbgStopsI(c);
    }
    function dbgStopsI(c) { try { const r = McuSketch.compile(String(c.params.code || ""), boardOf(c), { debug: true }); return r.ok ? r.stops : null; } catch (e) { return null; } }
    const bpsOf = id => DB.bps.get(id) || [];
    // a breakpoint goes to the first line at or after the asked one where a statement starts (null: there is none)
    const bpSnap = (stops, line) => { if (!stops) return line; const s = stops.find(l => l >= line); return s === undefined ? null : s; };
    function dbgSend(id, cmd) { return L.on || L.starting ? post({ op: "debug", id, cmd }) : Promise.resolve(null); }
    function toggleBp(line) {
      const c = current(); if (!c || !(line > 0)) return;
      const have = bpsOf(c.id);
      let to = line, said;
      if (have.includes(line)) { DB.bps.set(c.id, have.filter(l => l !== line)); said = `Breakpoint taken off line ${line}`; }
      else {
        to = bpSnap(dbgStops(c), line);
        if (to === null) { setStatus("warn", `No statement of the sketch starts at line ${line} or after it: a breakpoint needs one`); return; }
        if (have.includes(to)) { setStatus("ok", `Line ${to} already has a breakpoint (the next statement after line ${line} starts there)`); return; }
        DB.bps.set(c.id, have.concat(to).sort((a, b) => a - b));
        said = to === line ? `Breakpoint on line ${to}: under Run live the sketch stops before it runs this line` : `Breakpoint on line ${to}, where the next statement starts`;
      }
      setStatus("ok", said);
      if (L.on) dbgSend(c.id, { bps: bpsOf(c.id) });
      paint();
    }
    // the sketch was edited: the breakpoints stay with their lines (the lines below the change move with it)
    function bpShift(id, was, now) {
      const have = bpsOf(id); if (!have.length || was === now) return;
      const a = was.split("\n"), b = now.split("\n"), d = b.length - a.length; if (!d) return;
      let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
      let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
      const out = new Set();
      have.forEach(l => { const k = l - 1; if (k < i) out.add(l); else if (k >= a.length - j) out.add(l + d); else if (k < b.length - j) out.add(l); });
      DB.bps.set(id, [...out].sort((x, y) => x - y));
    }
    // a run starts: each board's breakpoints, on lines where its sketch can stop; they go with the run's start, so that
    // one in setup() holds ({ id: { bps } } for the boards whose debugger is in use)
    function dbgArm() {
      const out = {};
      boards().forEach(b => {
        const stops = dbgStops(b), have = bpsOf(b.id);
        if (stops && have.length) DB.bps.set(b.id, [...new Set(have.map(l => bpSnap(stops, l)).filter(l => l !== null))].sort((x, y) => x - y));
        if (bpsOf(b.id).length || DB.open || (DB.watch.get(b.id) || []).length) out[b.id] = { bps: bpsOf(b.id) };
      });
      Object.assign(DB, { st: null, any: false, settled: false, wait: false, asked: "", prev: new Map(), vals: null, seen: "", armed: false, all: new Map() });
      if (M.built) { paint(); showDebug(); }
      return out;
    }
    function dbgOff() { Object.assign(DB, { st: null, any: false, settled: false, wait: false, asked: "", armed: false, all: new Map() }); if (M.built) { markLine(); showDebug(); } }
    // Pause, Continue, a step: mode "pause" | "run" | "over" | "into" | "out"
    function dbgGo(mode) {
      const c = current(); if (!c || !L.on) return;
      const gen = L.gen, st = DB.st, stopped = !!(st && st.halted);
      if (mode === "pause") { if (stopped) return; DB.asked = "pause"; dbgSend(c.id, { go: "pause" }); showDebug(); return; }
      if (mode === "run" && !stopped && !DB.any) return;
      // (another board that stood at a stop goes on with this one: the time is the circuit's, one for all)
      DB.all.forEach((d, id) => { if (id !== c.id && d && d.halted) { d.halted = false; dbgSend(id, { go: "run" }); } });
      DB.asked = mode; dbgSend(c.id, { go: mode });
      DB.seen = "";
      if (stopped) { st.halted = false; st.at = false; }
      DB.any = false; DB.settled = false; L.wall0 = performance.now() - L.t * 1000;
      showDebug(); markLine();
      if (DB.wait) { DB.wait = false; liveLoop(gen); }
    }
    // a piece of the run came: where each sketch stands
    function dbgTake(r) {
      if (!r.mcu) return;
      const ids = Object.keys(r.mcu), halted = ids.filter(id => r.mcu[id].debug && r.mcu[id].debug.halted);
      let c = current();
      // a board that stopped while another's sketch is shown comes forward
      if (halted.length && c && !halted.includes(c.id) && !DB.any && M.built && !$("cd-pane").hidden) {
        // (it stays in front though another board is the one selected on the sheet, until the selection changes)
        const sel = S.sel && S.sel.comps && S.sel.comps.size === 1 ? [...S.sel.comps][0] : null;
        pick(halted[0]); M.keep = { id: halted[0], sel }; sync(true); c = current();
      }
      ids.forEach(id => DB.all.set(id, r.mcu[id].debug || null));
      const was = DB.st, st = c && r.mcu[c.id] ? r.mcu[c.id].debug : null;
      DB.any = halted.length > 0; DB.settled = !!r.halted; DB.st = st;
      if (!M.built) return;
      const stopNow = !!(st && st.halted) && !(was && was.halted && was.line === st.line && was.t === st.t);
      if (stopNow) {
        DB.asked = "";
        if (!DB.open && !DB.shut) { DB.open = true; }
        setStatus("ok", `${desig(c)}: the sketch ${st.paused ? "is paused" : "stopped"} at line ${st.line}. The circuit's time stands until you continue or step`);
      }
      const now = performance.now();
      if (stopNow || !!(st && st.halted) !== !!(was && was.halted) || now - DB.at > 200) { DB.at = now; showDebug(); markLine(stopNow); }
    }
    // the line the sketch stands at, in the editor and its gutter (reveal: scrolled into view)
    function markLine(reveal) {
      const hl = $("cd-hl"), g = $("cd-gutter"); if (!hl || !g) return;
      const st = L.on ? DB.st : null, line = st && st.on && st.line > 0 ? st.line : 0, cls = line ? (st.halted ? "stop" : "now") : "";
      [hl, g].forEach(box => {
        const old = box.querySelector(".stop, .now"); if (old) old.classList.remove("stop", "now");
        const el = line ? box.children[line - 1] : null; if (el) el.classList.add(cls);
      });
      if (reveal && line) {
        const ta = $("cd-text"), lh = parseFloat(getComputedStyle(ta).lineHeight) || 17, y = (line - 1) * lh;
        if (y < ta.scrollTop + lh || y > ta.scrollTop + ta.clientHeight - 3 * lh) { ta.scrollTop = Math.max(0, y - ta.clientHeight / 3); scroll(); }
      }
    }
    // a value as the debugger says it (mcu-sketch.js debugState) in the sketch's own writing
    function dbgText(v, row, deep) {
      if (v === null || v === undefined) return "?";
      if (typeof v === "boolean") return String(v);
      if (typeof v === "number") {
        if (row && row.kind === "f") return Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(7));
        if (row && row.kind === "i" && row.bits === 8 && /char/.test(row.type || "") && v >= 32 && v < 127) return `${v} '${String.fromCharCode(v)}'`;
        return String(v);
      }
      if (typeof v === "string") return JSON.stringify(v);
      if (v.s !== undefined) return JSON.stringify(v.s);
      if (v.a) {
        if (row && row.of === "i8" && /char/.test(row.type || "")) { const z = v.a.indexOf(0), s = String.fromCharCode(...v.a.slice(0, z < 0 ? v.a.length : z).map(x => x & 255)); return JSON.stringify(s); }
        const max = deep ? 4 : 16, list = v.a.slice(0, max).map(x => dbgText(x, null, 1)).join(", ");
        return `{${list}${v.n > Math.min(max, v.a.length) ? ", …" : ""}}${v.n > max ? ` (${v.n})` : ""}`;
      }
      if (v.o) return `{${Object.keys(v.o).map(k => `${k}: ${dbgText(v.o[k], null, 1)}`).join(", ")}}`;
      return v.x ? `(${v.x})` : "?";
    }
    const WATCH_RE = /^([A-Za-z_]\w*)((?:\s*\[\s*(?:\d+|[A-Za-z_]\w*)\s*\]|\s*\.\s*[A-Za-z_]\w*)*)$/;
    // a watched name, a[i] or s.field in the state st: { text } or { miss: why }
    function dbgWatch(expr, st) {
      const m = WATCH_RE.exec(expr.trim()); if (!m) return { miss: "only a name, a[i] and s.field can be watched" };
      if (!st || !st.on) return { miss: "the sketch is not running" };
      const find = name => (st.locals || []).find(q => q.name === name) || st.globals.find(q => q.name === name);
      const row = find(m[1]); if (!row) return { miss: st.locals ? "not in reach at this line" : "not a global (a local shows when the sketch stands in its function)" };
      let v = row.v, top = true; const steps = m[2].match(/\[\s*\w+\s*\]|\.\s*\w+/g) || [];
      for (const s of steps) {
        top = false;
        if (v === null || v === undefined) return { miss: "no value" };
        if (s[0] === ".") { const f = s.slice(1).trim(); if (!v.o || !(f in v.o)) return { miss: `no field ${f} here` }; v = v.o[f]; continue; }
        let k = s.slice(1, -1).trim();
        if (!/^\d+$/.test(k)) { const q = find(k); if (!q || typeof q.v !== "number") return { miss: `${k} is not a number in reach` }; k = q.v; }
        k = +k;
        const text = typeof v === "string" ? v : v.s !== undefined ? v.s : null;
        if (text !== null) { if (k < 0 || k > text.length) return { miss: `the text has ${text.length} characters` }; const ch = k < text.length ? text.charCodeAt(k) : 0; v = ch; if (ch >= 32 && ch < 127) return steps.indexOf(s) === steps.length - 1 ? { text: `${ch} '${String.fromCharCode(ch)}'` } : { miss: "a character has no parts" }; continue; }
        if (!v.a) return { miss: "not an array" };
        if (k < 0 || k >= v.n) return { miss: `the array has ${v.n} items (0 to ${v.n - 1})` };
        if (k >= v.a.length) return { miss: `only the first ${v.a.length} items are read` };
        v = v.a[k];
        if (steps.length === 1 && row.of === "i8" && /char/.test(row.type || "")) return { text: dbgText(v, { kind: "i", bits: 8, type: "char" }) };
      }
      return { text: dbgText(v, top ? row : null) };
    }
    function showDebug() {
      const bar = $("cd-dbg-bar"), box = $("cd-dbg"); if (!bar) return;
      const c = current(), live = L.on || L.starting;
      if (live && c && DB.all.has(c.id)) DB.st = DB.all.get(c.id);
      const st = live ? DB.st : null, stopped = !!(st && st.halted);
      // (a new stop is the first one drawn after a go: a stop is reported twice, before and after the circuit settles)
      if (stopped && !DB.seen) { DB.seen = "1"; DB.prev = DB.vals || new Map(); }
      bar.hidden = !live || !c;
      const go = $("btn-cd-dbg-go");
      go.textContent = stopped ? "▶ Continue" : "‖ Pause"; go.dataset.mode = stopped ? "run" : "pause";
      go.title = stopped ? "Let the sketch run on, to the next breakpoint (F8)" : "Stop the sketch where it is, with the circuit's time (F8)";
      const s = $("cd-dbg-status"), run = M.run;
      const text = !live ? "" : L.starting ? "Starting…" : run && run.error && run.exact && !run.error.line ? `The program stopped: ${run.error.msg}` : run && run.error ? `The sketch stopped with an error at line ${run.error.line}`
        : stopped ? `${st.paused ? "Paused" : "Stopped"} at line ${st.line} in ${st.fn}() · ${st.t.toFixed(3)} s`
          : DB.asked === "pause" ? "Pausing…" : st && !st.on ? "The sketch is not running: its board has no supply" : DB.asked && DB.asked !== "run" ? "Running to the step's end…" : "Running";
      if (s.textContent !== text) s.textContent = text;
      s.className = "cd-st" + (stopped ? " warn" : "");
      const vb = $("btn-cd-dbg-vars"); vb.setAttribute("aria-expanded", String(DB.open)); vb.classList.toggle("active", DB.open);
      box.hidden = !DB.open || !live || !c;
      if (box.hidden) return;
      // the rows: the watch list, the names in reach where the sketch stands, the globals, the calls
      const watch = DB.watch.get(c.id) || [], rows = [], key = [];
      const chg = (name, text) => { const p = DB.prev.get(name); return stopped && p !== undefined && p !== text ? " chg" : ""; };
      const head = (t, note) => rows.push(`<tr class="cd-dbg-h"><th scope="colgroup" colspan="3">${escH(t)}${note ? ` <span class="muted">${escH(note)}</span>` : ""}</th></tr>`);
      if (watch.length) {
        head("Watch");
        watch.forEach((x, k) => { const w = dbgWatch(x, st), t = w.text !== undefined ? w.text : ""; key.push(["w:" + x, t]);
          rows.push(`<tr><th scope="row">${escH(x)}</th><td class="${w.miss ? "muted" : "cd-dbg-v" + chg("w:" + x, t)}">${escH(w.miss ? w.miss : t)}</td><td><button type="button" class="btn link" data-unwatch="${k}" title="Take ${escH(x)} off the watch list" aria-label="Take ${escH(x)} off the watch list">✕</button></td></tr>`); });
      }
      const list = (vars, pre) => vars.forEach(q => { const t = dbgText(q.v, q); key.push([pre + q.name, t]);
        rows.push(`<tr><th scope="row">${escH(q.name)}</th><td class="cd-dbg-v${chg(pre + q.name, t)}">${escH(t)}</td><td class="muted">${escH(q.type || "")}</td></tr>`); });
      if (st && st.on) {
        if (st.locals && st.locals.length) { head(`In ${st.fn}()`); list(st.locals, "l:"); }
        else if (!st.locals && stopped) head(`In ${st.fn}()`, "its variables show after a step");
        if (st.globals.length) { head("Global"); list(st.globals, "g:"); }
        if (st.stack.length > 1) {
          head("Calls");
          st.stack.slice().reverse().forEach((f, k, all) => { const from = k < all.length - 1 ? f.from : 0;
            rows.push(`<tr><th scope="row">${escH(f.fn)}()</th><td colspan="2">${from ? `<button type="button" class="btn link" data-line="${from}" title="Go to line ${from}">called at line ${from}</button>` : ""}</td></tr>`); });
        }
      } else if (!watch.length || !st) rows.push(`<tr><td colspan="3" class="muted">${L.starting ? "Starting…" : st ? "The sketch is not running: its board has no supply" : "The values show from the sketch's next line on"}</td></tr>`);
      const html = rows.join("");
      const tb = $("cd-dbg-rows"); if (tb.dataset.html !== html) { tb.dataset.html = html; tb.innerHTML = html; }
      // what a value was at the last stop: the ones a step changed are marked
      if (stopped) DB.vals = new Map(key);
      // a watch list or the panel asked for while the debugger was off: it is switched on for this board
      if (L.on && !st && !DB.armed) { DB.armed = true; dbgSend(c.id, { bps: bpsOf(c.id) }); }
    }
    function dbgAddWatch(text) {
      const c = current(), err = $("cd-dbg-err"), inp = $("cd-dbg-expr"); if (!c) return;
      const x = text.trim().replace(/\s+/g, "");
      const bad = !x ? "Type a variable's name first: count, buf[2] or pt.x" : !WATCH_RE.test(x) ? "Only a name, a[i] and s.field can be watched: count, buf[2], pt.x" : (DB.watch.get(c.id) || []).includes(x) ? `${x} is already on the list` : "";
      err.hidden = !bad; err.textContent = bad; if (bad) { inp.setAttribute("aria-invalid", "true"); inp.focus(); return; }
      inp.removeAttribute("aria-invalid"); inp.value = "";
      DB.watch.set(c.id, (DB.watch.get(c.id) || []).concat(x)); DB.armed = false; showDebug();
    }
    function dbgWire() {
      $("cd-dbg-bar").addEventListener("click", e => {
        const b = e.target.closest("button"); if (!b) return;
        if (b.id === "btn-cd-dbg-go") dbgGo(b.dataset.mode);
        else if (b.dataset.step) dbgGo(b.dataset.step);
        else if (b.id === "btn-cd-dbg-vars") { DB.open = !DB.open; DB.shut = !DB.open; DB.armed = false; showDebug(); }
      });
      $("cd-dbg-form").addEventListener("submit", e => { e.preventDefault(); dbgAddWatch($("cd-dbg-expr").value); });
      $("cd-dbg-expr").addEventListener("input", e => { if (e.target.hasAttribute("aria-invalid")) { e.target.removeAttribute("aria-invalid"); $("cd-dbg-err").hidden = true; } });
      $("cd-dbg").addEventListener("click", e => {
        if (e.target.closest("#btn-cd-dbg-close")) { DB.open = false; DB.shut = true; showDebug(); $("btn-cd-dbg-vars").focus(); return; }
        const u = e.target.closest("[data-unwatch]"), c = current();
        const ln = e.target.closest("[data-line]"); if (ln) { gotoLine(+ln.dataset.line); return; }
        if (u && c) { const w = (DB.watch.get(c.id) || []).slice(); w.splice(+u.dataset.unwatch, 1); DB.watch.set(c.id, w); showDebug(); $("cd-dbg-expr").focus(); }
      });
      // a line's number in the gutter: its breakpoint on and off
      $("cd-gutter").parentNode.addEventListener("mousedown", e => {
        const sp = e.target.closest("#cd-gutter > span"); if (!sp) return;
        e.preventDefault(); toggleBp([...sp.parentNode.children].indexOf(sp) + 1);
      });
      // (the debugger's keys work wherever the focus is while the Code tab shows a live run: the Run live button
      // that started it is outside the pane)
      document.addEventListener("keydown", e => {
        if (e.ctrlKey || e.metaKey || e.altKey || $("cd-pane").hidden || !$("cd-pane").getClientRects().length) return;
        if (e.key === "F9" && e.target.id === "cd-text") { e.preventDefault(); const ta = e.target; toggleBp(ta.value.slice(0, ta.selectionStart).split("\n").length); return; }
        if (!L.on || document.querySelector("dialog[open], .modal:not([hidden])")) return;
        const mode = e.key === "F8" ? ($("btn-cd-dbg-go").dataset.mode || "pause") : e.key === "F10" ? "over" : e.key === "F11" ? (e.shiftKey ? "out" : "into") : "";
        if (mode) { e.preventDefault(); dbgGo(mode); }
      });
    }
    // the circuit changed while it runs: a resistor's new value goes into the run (a switch, a button, a pot);
    // anything else is another circuit, and the run stops
    function liveChanged() {
      if (!L.on) return;
      const nl = buildNetlist(), els = nl.elements, old = L.netlist.elements;
      if (els.length !== old.length || els.some((e, k) => sigOf(e) !== L.sig[k])) { stopLive("the circuit or the sketch changed. Press ▶ Run live to run the new one"); M.stale = false; if (M.built) showSerial(); return; }
      const list = [];
      els.forEach((e, k) => {
        if (e.kind === "R" && e.r !== old[k].r) list.push({ id: e.id, r: e.r });
        // an encoder turned by so many detents, its knob pressed or let go
        if (e.live && old[k].live) { const q = { id: e.id }; if (e.live.pos !== old[k].live.pos) q.turn = e.live.pos - old[k].live.pos; if (e.live.down !== old[k].live.down) q.press = e.live.down ? 1 : 0; if (q.turn || q.press !== undefined) list.push(q);
          // a remote control's key pressed or let go: the receiver sees it
          (e.live.ir || []).forEach((s, n) => { const o = (old[k].live.ir || [])[n]; if (JSON.stringify(s || null) !== JSON.stringify(o || null)) { if (o && s) list.push({ id: e.id, ir: null }); list.push({ id: e.id, ir: s || null }); } }); }
      });
      if (list.length) { L.netlist = nl; post({ op: "patch", list }); }
    }
    function sendSerial() {
      const c = current(), el = $("cd-send"); if (!c || !el || !(L.on || RB.port)) return;
      const eol = { nl: "\n", cr: "\r", crnl: "\r\n" }[$("cd-eol").value] || "", text = el.value + eol;
      if (!text) return;
      if (RB.on) { realSend(text); el.value = ""; el.focus(); return; }
      post({ op: "serial", id: c.id, text }).then(r => { if (r && r.ok === false) setStatus("warn", `${desig(c)}: the sketch is not running, so the text was not taken`); });
      el.value = ""; el.focus();
    }
    // Sketch from circuit: what is wired to the board's pins, written as a sketch to fill in (mcu-skeleton.js)
    // The supply nets by name: every supply symbol's, and a sheet connector's when its name is a supply's (5V,
    // 3V3, VCC, +12V). A connector called RELAY or SDA is a signal that goes on elsewhere on the sheets, so the
    // parts on it are wired to the pin like any others (a module placed from Module… is joined this way)
    const SUPPLY_NAME = /^[+\-\u2212]|^(B\+|HT|VIN|VBUS|VSYS|RAW|V(CC|DD|EE|SS|BAT))\b|^\d+V\d*$|\d\s*V$/i;
    function supplyNets() {
      const out = new Set();
      S.comps.forEach(k => { if (k.type !== "rail" && k.type !== "offsheet") return; const n = String((k.params && k.params.name) || "").trim(); if (n && (k.type === "rail" || SUPPLY_NAME.test(n))) out.add(n); });
      return out;
    }
    function circuitOf(c) {
      const data = aiParts(), byId = new Map(S.comps.map(k => [k.id, k]));
      const info = k => (k.type === "resistor" ? { r: parseEng(k.params.r) } : k.type === "thermistor" ? (m => ({ r25: m.r25, b: m.b }))(CadLib.ntcSensor(k)) : k.type === "acs712" ? { sens: CadLib.acsModel(k).sens }
        : k.type === "stepper" ? { per: CadLib.stepperModel(k).per } : k.type === "buzzer" ? { active: !!CadLib.buzzerModel(k).active } : k.type === "lcd" ? (m => (m ? { kind: m.kind, ctl: m.ctl, cols: m.cols, rows: m.rows, w: m.w, h: m.h, n: m.n, title: m.title } : undefined))(CadLib.lcdModel(k)) : undefined);
      return { own: c.id, ref: desig(c), rails: supplyNets(), named: netsOf(c), parts: data.parts.filter(p => byId.has(p.id)).map(p => { const k = byId.get(p.id); return { id: p.id, ref: p.ref, type: k.type, params: k.params, info: info(k), pins: p.pins }; }) };
    }
    const skeletonOf = c => McuSkeleton.make(boardOf(c), circuitOf(c));
    // Pin names (the button under a placed module, and the API): a constant for each named net on the board's pins, written under the sketch's header
    function addConsts() {
      const c = current(); if (!c) return;
      flush();
      const list = constsOf(c), was = String(c.params.code || "");
      if (!list.length) { setStatus("warn", `${desig(c)}: none of its pins is on a named net. Put a net label on a wire to a pin (double-click the wire), and its name becomes a constant here`); return; }
      const out = McuComplete.insertConsts(was, list);
      if (!out.added && !out.fixed) { setStatus("ok", `${desig(c)}: the sketch already has a constant for each of its ${list.length} named net${list.length === 1 ? "" : "s"}`); return; }
      c.params.code = out.code; M.stale = !!M.run; commit(); sync(true);
      M.undo = { id: c.id, code: was };
      const n = (k, w) => `${k} pin constant${k === 1 ? "" : "s"} ${w}`, said = [out.added ? n(out.added, "written") : "", out.fixed ? n(out.fixed, "set to the wiring") : ""].filter(Boolean).join(", ");
      $("cd-undo").innerHTML = `${said}. <button type="button" class="btn" data-act="undo">${out.added ? "Take them out" : "Take it back"}</button>`;
      setStatus("ok", `${desig(c)}: ${said} (${list.filter(o => !o.declared || o.mismatch !== null).map(o => `${o.name} = ${o.expr}`).join(", ")})`);
      gotoLine(out.at);
    }
    // ---- the pin planner: every pin of the board, what it can do, what is wired to it, what the sketch uses it
    // for, and where these do not fit (mcu-pins.js) ----
    const PN = { open: false, job: "", all: !!opts.pinsAll, sig: "" };
    // what the circuit wires to each pin: Map(key → { net, parts }); a supply or ground net is told by its name alone
    function wiredOf(c) {
      const B = boardOf(c), T = topo(), data = aiParts(), rails = supplyNets(), own = data.parts.find(p => p.id === c.id), nets = new Map(own ? own.pins.map(q => [q.id, q.net]) : []), m = new Map();
      B.pins.forEach(p => {
        if (p.n === undefined || !T.pinConnected.get(c.id + ":" + p.key)) return;
        const net = nets.get(p.key) || "", supply = net === "GND" || rails.has(net);
        m.set(p.key, { net: net || "a wire", parts: supply || !net ? [] : data.parts.filter(o => o.id !== c.id && o.pins.some(q => q.net === net)).map(o => o.ref) });
      });
      return m;
    }
    // (a board that runs its built program: what the program itself does with the pins, from a dry run of it, with
    //  the reading of the sketch's text added; a program built before 3.321.0 has no map of the core's functions)
    function builtUses(c) {
      if (!exactOf(c) || !hexFresh(c) || !c.params.sym || c.params.sym.$ramTop === undefined) return null;
      try { return McuAvr.uses({ hex: c.params.hex, sym: c.params.sym, dbg: c.params.dbg }, boardOf(c)); } catch (e) { return null; }
    }
    const pinPlan = c => McuPins.plan(boardOf(c), wiredOf(c), String(c.params.code || ""), { built: builtUses(c) });
    const pinSig = c => c.id + "|" + c.params.board + "|" + [...wiredOf(c)].map(([k, w]) => `${k}:${w.net}:${w.parts.join(",")}`).join(";");
    const PN_TAG = { bad: "Conflict", warn: "Check", info: "Note" };
    function showPins() {
      const box = $("cd-pins"), btn = $("btn-cd-pins"), c = current(), P = c ? M.plan : null;
      if (btn) {
        const n = P ? P.bad + P.warn : 0;
        btn.textContent = n ? `Pins · ${n}` : "Pins"; btn.classList.toggle("active", PN.open); btn.setAttribute("aria-pressed", String(PN.open));
        btn.classList.toggle("cd-pn-has", !!(P && P.bad)); toolsMark();
      }
      if (!box) return;
      const side = AIH.open ? "ai" : PN.open ? "pins" : TS.open ? "test" : BD.open ? "build" : "serial";
      box.hidden = side !== "pins"; $("cd-ser-box").hidden = side !== "serial"; $("cd-ai").hidden = side !== "ai"; $("cd-test").hidden = side !== "test";
      if (box.hidden || !P) return;
      PN.sig = pinSig(c);
      const B = P.board, n = (k, one, many) => `${k} ${k === 1 ? one : many}`, inUse = P.rows.filter(r => r.used || r.wired).length;
      $("cd-pn-board").textContent = `${desig(c)} · ${B.name}`;
      const st = $("cd-pn-status"), parts = [P.bad ? n(P.bad, "conflict", "conflicts") : "", P.warn ? n(P.warn, "thing to check", "things to check") : "", P.info ? n(P.info, "note", "notes") : ""].filter(Boolean);
      st.className = "cd-st cd-pn-st " + (P.bad ? "bad" : P.warn ? "warn" : "ok");
      st.textContent = (parts.length ? parts.join(", ") : "No conflicts found") + ` · ${n(inUse, "pin", "pins")} in use of ${P.rows.length}`
        + (P.sketch === "error" && exactOf(c) ? " · only the wiring is shown until the sketch is built (Run sketch builds it): the last column then says what the program does with each pin" : P.sketch === "error" ? ` · the sketch has an error${P.error && P.error.line ? ` in line ${P.error.line}` : ""}, so only the wiring is shown` : P.sketch === "empty" ? " · no sketch yet, so only the wiring is shown" : "")
        + (P.from === "built" ? " · the last column is what the built program does" : exactOf(c) && P.sketch === "ok" ? " · read from the sketch's text: after a build it is what the program does" : "");
      $("cd-pn-issues").innerHTML = P.issues.map((q, k) => `<li><button type="button" class="cd-prob ${q.level === "bad" ? "err" : q.level}" data-pn="${k}" title="${q.line ? "Go to this line" : q.pin ? "Show this pin in the table" : ""}"><span class="cd-tag">${PN_TAG[q.level]}</span>${q.line ? `<span class="cd-ln">line ${q.line}</span>` : ""}<span>${escH(q.msg)}</span></button></li>`).join("");
      $("cd-pn-issues").hidden = !P.issues.length;
      const rows = PN.all ? P.rows : P.rows.filter(r => r.used || r.wired);
      $("cd-pn-all").checked = PN.all;
      $("cd-pn-rows").innerHTML = rows.length ? rows.map(r => `<tr data-key="${r.key}" class="${r.level ? "cd-pn-" + r.level : ""}${r.free ? " cd-pn-free" : ""}"><th scope="row">${escH(r.name)}${r.level ? ` <span class="cd-pn-mark">${PN_TAG[r.level]}</span>` : ""}</th>`
        + `<td title="${escH(r.note)}">${escH(r.can.concat(r.timer ? [r.timer] : []).join(", ")) || "—"}</td><td>${r.wired ? escH(r.parts.length ? r.parts.join(", ") + (/^N\d+$|^a wire$/.test(r.net) ? "" : ` (${r.net})`) : r.net) : `<span class="muted">—</span>`}</td>`
        + `<td>${r.used ? (r.line ? `<button type="button" class="btn link" data-line="${r.line}" title="Go to line ${r.line}">${escH(r.roles.join(", "))}</button>` : escH(r.roles.join(", "))) : `<span class="muted">—</span>`}</td></tr>`).join("")
        : `<tr><td colspan="4" class="muted">No pin is wired or used by the sketch yet. Tick Show every pin to see what each one can do.</td></tr>`;
      showFound();
    }
    function showFound() {
      const out = $("cd-pn-found"), sel = $("cd-pn-job"), c = current(), P = M.plan; if (!out || !c || !P) return;
      sel.value = PN.job;
      if (!PN.job) { out.innerHTML = ""; return; }
      const B = P.board, list = McuPins.find(P, PN.job), good = list.filter(x => x.ok).slice(0, 8), rest = list.filter(x => !x.ok).slice(0, 5);
      const chip = x => { const e = x.keys.length === 1 ? McuComplete.pinExpr(B, x.keys[0]) : null; return e === null ? `<span class="cd-pn-chip">${escH(x.name)}</span>` : `<button type="button" class="btn cd-pn-chip" data-put="${escH(e)}" title="Write ${escH(e)} at the caret in the sketch">${escH(x.name)}</button>`; };
      const why = x => (x.why ? ` <span class="muted">(${escH(x.why)})</span>` : "");
      out.innerHTML = !list.length ? `<span class="cd-note warn">No free pin of the ${escH(B.short || B.name)} can do this: every one that could is wired or used by the sketch.</span>`
        : (good.length ? `<div>${good.map(x => chip(x) + why(x)).join(" ")}</div>` : `<div class="cd-note warn">No plain free pin is left.</div>`) + (rest.length ? `<div class="cd-pn-rest">With a catch: ${rest.map(x => chip(x) + why(x)).join(" ")}</div>` : "");
    }
    function togglePins(on) {
      build(); PN.open = on === undefined ? !PN.open : on;
      if (PN.open) { AIH.open = false; TS.open = false; BD.open = false; flush(); check(); }
      showProblems(); aiShow(); showTest();
      if (PN.open) $("cd-pn-job").focus(); else { const b = $("btn-cd-tools") || $("btn-cd-pins"); if (b) b.focus(); }
    }
    function pinsClick(e) {
      const q = e.target.closest("[data-pn]"), P = M.plan;
      if (q && P) { const it = P.issues[+q.dataset.pn]; if (it && it.line) gotoLine(it.line); else if (it && it.pin) { if (!PN.all && !P.rows.some(r => r.key === it.pin && (r.used || r.wired))) { PN.all = true; showPins(); } const tr = $("cd-pn-rows").querySelector(`tr[data-key="${it.pin}"]`); if (tr) { tr.scrollIntoView({ block: "nearest" }); tr.classList.add("cd-pn-flash"); setTimeout(() => tr.classList.remove("cd-pn-flash"), 1200); } } return; }
      const ln = e.target.closest("[data-line]"); if (ln) { gotoLine(+ln.dataset.line); return; }
      const put = e.target.closest("[data-put]");
      if (put) { const ta = $("cd-text"), v = put.dataset.put; ta.focus(); ta.setRangeText(v, ta.selectionStart, ta.selectionEnd, "end"); onInput(true); setStatus("ok", `${v} written at the caret in the sketch (${put.textContent})`); }
    }

    // ---- the AI code helper: writes, explains, fixes and changes the sketch, knowing what is on each pin ----
    const AIH = { open: false, action: null, busy: null, ans: null, err: "", last: null, round: 0, wait: false, auto: opts.aiAuto !== false };
    const uiLang = () => (document.documentElement.lang === "ru" ? "ru" : "en");
    function aiContext(c, action) {
      let sk = null; try { sk = skeletonOf(c); } catch (e) { sk = null; }
      const B = boardOf(c), data = aiParts(), own = data.parts.find(p => p.id === c.id), nets = new Map(own ? own.pins.map(q => [q.id, q.net]) : []);
      const pins = B.pins.filter(p => p.n !== undefined && nets.get(p.key) && nets.get(p.key) !== "GND" && data.parts.some(o => o.id !== c.id && o.pins.some(q => q.net === nets.get(p.key)))).map(p => ({ key: p.key, name: B.pinName(p.key), net: nets.get(p.key) }));
      const run = M.run && !M.stale ? M.run : null, st = S.sim.stress && S.sim.stress.get(c.id);
      const ran = !run ? "" : !run.powered ? "the board had no supply, so the sketch did not start" : run.boot ? `the board did not start: ${run.boot}` : run.error ? `the sketch stopped at line ${run.error.line}: ${run.error.msg}` : `it ran; loop() ran ${run.loops} time${run.loops === 1 ? "" : "s"}`;
      return McuAi.context({ ref: desig(c), board: B, power: B.power.usb && c.params.power !== "ext" ? "powered from USB" : "powered from the circuit", wiring: McuAi.wiring(own ? own.ref : desig(c), pins, data.parts, data.rails), rails: data.volts,
        exact: canExact(c) && !!exactOf(c), found: sk ? [...new Set(sk.found.map(f => `${f.pin ? f.pin + ": " : ""}${f.what}`))] : [], unknown: sk ? sk.unknown : [],
        skeleton: action === "write" && sk && sk.pins ? sk.code : "",
        consts: constsOf(c), code: String(c.params.code || ""), problems: M.problems, run: ran, serial: run ? run.serial.map(q => q.s).join("") : "",
        checks: [st && st.note ? `${desig(c)}: ${st.note}` : ""].concat(circuitIssues().map(String)).filter(Boolean).slice(0, 12),
        others: boards().filter(b => b !== c).map(b => `${desig(b)} ${boardOf(b).name}${ownName(b) ? ` (${ownName(b)})` : ""}`) });
    }
    function aiShow() {
      const box = $("cd-ai"), ser = $("cd-ser-box"); if (!box) return;
      const pn = $("cd-pins");
      box.hidden = !AIH.open; ser.hidden = AIH.open || PN.open || TS.open || BD.open; if (pn) pn.hidden = AIH.open || !PN.open; $("cd-test").hidden = AIH.open || PN.open || !TS.open; { const bb = $("cd-build"); if (bb) bb.hidden = AIH.open || PN.open || TS.open || !BD.open; }
      if (!AIH.open) return;
      const c = current(), cfg = AiClient.load(), ready = AiClient.ready(cfg), A = AIH.action ? McuAi.ACTIONS[AIH.action] : null;
      $("cd-ai-who").textContent = ready ? AiClient.label(cfg) : "No API key";
      const form = $("cd-ai-form"); form.hidden = !(A && A.needs) || !!AIH.busy;
      if (A && A.needs) { $("cd-ai-ask").textContent = AIH.action === "write" && AIH.wired ? A.askWired : A.ask; $("btn-cd-ai-go").textContent = A.go; }
      const st = $("cd-ai-status"), say = (html, cls) => { st.innerHTML = html; st.className = "cd-note" + (cls ? " " + cls : ""); st.hidden = !html; };
      if (!ready) say(`The AI helper uses your own AI key (Claude, ChatGPT, Gemini or another model). <button type="button" class="btn" data-ai="settings">AI settings…</button>`, "warn");
      else if (AIH.busy) say(`${escH(AIH.busy.what)} · asking ${escH(AiClient.label(cfg))}… <span id="cd-ai-t">${Math.round((Date.now() - AIH.busy.t0) / 1000)} s</span> <button type="button" class="btn" data-ai="stop">Stop</button>`);
      else if (AIH.err) say(`${escH(AIH.err)} <button type="button" class="btn" data-ai="again">Try again</button>`, "bad");
      else say(AIH.note || "");
      const out = $("cd-ai-out"), a = AIH.ans;
      if (AIH.busy) out.innerHTML = AIH.busy.partial ? `<div class="cd-ai-text">${escH(McuAi.parse(AIH.busy.partial).notes)}</div>` : "";
      else if (!a) out.innerHTML = !A ? `<p class="cd-note">Choose what to do in the AI menu above the editor: write a sketch from a description, explain it, fix what the check or the last run reports, check it against the wiring, or change it by command.</p>` : "";
      else {
        let html = a.notes ? `<div class="cd-ai-text">${escH(a.notes)}</div>` : "";
        if (a.mended) html += `<p class="cd-note">The first answer did not compile (line ${a.mended.line}: ${escH(a.mended.msg)}), so it was sent back; this is the second.</p>`;
        if (a.cut) html += `<p class="cd-note warn">The answer was cut off before its code ended, so there is nothing to put in. <button type="button" class="btn" data-ai="again">Try again</button></p>`;
        else if (a.fragment) html += `<p class="cd-note warn">The answer has only a piece of code, not a whole sketch, so the app cannot put it in for you.</p>`;
        if (a.code && a.same) html += `<p class="cd-note">The sketch it gives is the one you have: nothing to change.</p>`;
        else if (a.code && !a.done) {
          const n = McuAi.stats(a.rows);
          html += `<div class="cd-ai-diffhead"><b>Changes to the sketch</b> <span class="cd-plus">+${n.added}</span> <span class="cd-minus">−${n.removed}</span> lines${a.problems.length ? ` · <span class="cd-st bad">it has ${a.problems.length} error${a.problems.length === 1 ? "" : "s"}: ${escH(a.problems[0].msg)}${a.problems[0].line ? ` (line ${a.problems[0].line})` : ""}</span>` : ""}</div>`
            + `<div class="cd-diff" role="group" aria-label="Changes to the sketch" tabindex="0">${McuAi.hunks(a.rows).map(r => (r.gap ? `<div class="cd-dg">… ${r.gap} line${r.gap === 1 ? "" : "s"} the same</div>` : `<div class="cd-dl ${r.t === "+" ? "add" : r.t === "-" ? "del" : ""}"><span class="cd-dn">${r.t === "+" ? r.b : r.a}</span><span class="cd-ds" aria-hidden="true">${r.t === " " ? " " : r.t === "+" ? "+" : "−"}</span><span class="sr-only">${r.t === "+" ? "added: " : r.t === "-" ? "removed: " : ""}</span><span class="cd-dt">${escH(r.s) || " "}</span></div>`)).join("")}</div>`
            + `<div class="cd-ai-row"><button type="button" class="btn primary" data-ai="accept">Accept changes</button><button type="button" class="btn" data-ai="discard">Discard</button>`
            + `<label title="After you accept, the sketch is run once with the circuit; if it stops or a check is raised, that is sent back to the AI for one more try"><input type="checkbox" id="cd-ai-auto"${AIH.auto ? " checked" : ""}> Run it and send back what fails</label></div>`;
        } else if (a.done) html += `<p class="cd-note">${escH(a.done)}</p>`;
        out.innerHTML = html;
      }
      if (c && !$("cd-ai-seen").open) $("cd-ai-ctx").textContent = ""; else if (c) $("cd-ai-ctx").textContent = AIH.seen || aiContext(c);
    }
    function aiOpen(action) {
      const c = current(); if (!c) return;
      flush(); check();
      if (AIH.busy) { PN.open = false; AIH.open = true; showPins(); aiShow(); setStatus("warn", "The AI helper is still answering: stop it first, or wait"); return; }
      PN.open = false; BD.open = false; showPins();
      AIH.open = true; AIH.action = action; AIH.ans = null; AIH.err = ""; AIH.note = ""; AIH.round = 0; AIH.wait = false; AIH.seen = "";
      const A = McuAi.ACTIONS[action];
      // Write code… reads the wiring: with parts on the board's pins the description may be left empty
      AIH.wired = false; if (action === "write") { try { const sk = skeletonOf(c); AIH.wired = !!(sk && sk.pins); } catch (e) { AIH.wired = false; } }
      aiShow();
      if (!AiClient.ready(AiClient.load())) { $("cd-ai-status").querySelector("button").focus(); return; }
      if (A.needs) { const t = $("cd-ai-text"); t.value = ""; $("cd-ai-need").hidden = true; t.removeAttribute("aria-invalid"); t.focus(); return; }
      const ta = $("cd-text"), sel = action === "explain" && ta.selectionEnd > ta.selectionStart ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : "";
      if (action === "fix" && !M.problems.length && !(M.run && !M.stale && (M.run.error || M.run.boot)) && !(S.sim.stress && S.sim.stress.get(c.id) && S.sim.stress.get(c.id).note)) { AIH.note = "Nothing to fix: the check finds no problem in the sketch, and the last run raised none. Run the sketch first if it has not run since your last change."; aiShow(); return; }
      aiSend(action, { selection: sel });
    }
    async function aiSend(action, extra) {
      const c = current(); if (!c || AIH.busy) return;
      const cfg = AiClient.load(); if (!AiClient.ready(cfg)) { aiShow(); return; }
      const isExact = canExact(c) && !!exactOf(c), ctx = aiContext(c, action), req = McuAi.request(action, ctx, Object.assign({ lang: uiLang(), exact: isExact }, extra)), ctl = typeof AbortController === "function" ? new AbortController() : null;
      AIH.seen = ctx; AIH.last = { action, extra, id: c.id }; AIH.err = ""; AIH.note = ""; AIH.ans = null;
      AIH.busy = { what: McuAi.ACTIONS[action].busy, ctl, t0: Date.now(), partial: "" };
      const tick = setInterval(() => { const el = $("cd-ai-t"); if (el && AIH.busy) el.textContent = Math.round((Date.now() - AIH.busy.t0) / 1000) + " s"; }, 1000);
      let paint = 0;
      req.onText = t => { if (!AIH.busy) return; AIH.busy.partial = t; if (!paint) paint = setTimeout(() => { paint = 0; if (AIH.busy) { const o = $("cd-ai-out"); if (o) o.innerHTML = `<div class="cd-ai-text">${escH(McuAi.parse(AIH.busy.partial).notes)}</div>`; } }, 250); };
      aiShow(); setStatus("busy", `${AIH.busy.what} · asking ${AiClient.label(cfg)}…`);
      const was = String(c.params.code || ""); let again = null;
      try {
        const text = await AiClient.chat(cfg, req, null, ctl && ctl.signal), a = McuAi.parse(text);
        if (a.code) {
          a.rows = McuAi.diff(was, a.code); a.same = a.code.trim() === was.trim();
          // the compiler that will run it judges it: the real one for a board that runs its built program
          if (isExact) {
            AIH.busy.what = "Building the answer to check it"; AIH.busy.partial = ""; aiShow();
            const res = await draftBuild(c, a.code);
            a.problems = res && !res.ok ? res.errors.filter(q => q.kind === "error").map(q => ({ line: q.line || 0, msg: q.text })) : [];
            if (res && !res.ok && !a.problems.length) a.problems = [{ line: 0, msg: "the build failed" }];
            a.built = !!res;
          } else a.problems = McuSketch.compile(a.code, boardOf(c)).errors;
        }
        a.from = was; a.id = c.id; AIH.ans = a;
        // a sketch the app's compiler refuses goes back once, before it is shown
        if (a.code && a.problems.length && !(extra && extra.draft)) again = { draft: a.code, failed: a.problems.slice(0, 6).map(q => `- line ${q.line}: ${q.msg}`).join("\n"), first: a.problems[0] };
        else if (extra && extra.draft && a.code) a.mended = extra.first;
        setStatus("ok", `${McuAi.ACTIONS[action].label.replace("…", "")}: answered by ${AiClient.label(cfg)} in ${((Date.now() - AIH.busy.t0) / 1000).toFixed(1)} s`);
      } catch (e) {
        if (e.name === "AbortError") { AIH.note = "Stopped."; setStatus("idle", "AI helper: stopped"); }
        else { AIH.err = e.message || "the request failed"; setStatus("error", `AI helper: ${AIH.err}`); }
      } finally { clearInterval(tick); clearTimeout(paint); AIH.busy = null; aiShow(); const f = $("cd-ai-out").querySelector("[data-ai=accept]") || $("cd-ai-status").querySelector("button"); if (f && AIH.open && !again) f.focus(); }
      if (again) { AIH.ans = null; aiSend("fix", again); }
    }
    // an answer's sketch built without touching the board's own program: the compiler's verdict (null: no build could run)
    async function draftBuild(c, code) {
      const target = McuBuild.targetOf(c.params.board); if (!target || BD.busy) return null;
      BD.busy = true;
      try {
        const w = buildWorker(), seq = ++BD.seq;
        const m = await new Promise(res => { BD.wait.set(seq, res); w.postMessage({ seq, code: String(code), target, base: new URL(".", location.href).href, v: w.v, libs: libsOf(c), auto: opts.autoLib !== false }); });
        return m.error ? null : m.result;
      } catch (e) { return null; } finally { BD.busy = false; }
    }
    function aiAccept() {
      const a = AIH.ans, c = a && S.comps.find(k => k.id === a.id); if (!a || !a.code || !c) return;
      if (String(c.params.code || "") !== a.from) { AIH.ans.done = "The sketch was edited after this answer came, so the changes were not put in. Ask again."; aiShow(); return; }
      pick(c.id); c.params.code = a.code; M.stale = !!M.run; commit(); sync(true);
      M.undo = { id: c.id, code: a.from };
      $("cd-undo").innerHTML = `The AI's changes are in. <button type="button" class="btn" data-act="undo">Take them back</button>`;
      const auto = AIH.auto && !a.problems.length;
      a.done = `The changes are in the sketch (Ctrl+Z, or “Take them back” under the editor, undoes them).${auto ? " Running it once with the circuit…" : ""}`;
      setStatus("ok", `${desig(c)}: the AI's changes are in the sketch`);
      aiShow();
      if (auto) { AIH.wait = true; runSketch(); }
    }
    // the run after an accepted change: what stopped it or was raised goes back once
    function aiAfterRun() {
      if (!AIH.wait) return; AIH.wait = false;
      const c = current(), a = AIH.ans; if (!c || !a || a.id !== c.id) return;
      const run = M.run, st = S.sim.stress && S.sim.stress.get(c.id), fails = [];
      if (M.runError) fails.push(`the run did not finish: ${M.runError}`);
      if (run && run.error) fails.push(`the sketch stopped at line ${run.error.line}: ${run.error.msg}`);
      if (run && run.boot) fails.push(`the board did not start: ${run.boot}`);
      M.problems.filter(p => p.kind === "err").forEach(p => fails.push(`error${p.line ? ` at line ${p.line}` : ""}: ${p.msg}`));
      if (st && st.note) fails.push(`check on the board: ${st.note}`);
      if (!fails.length) { a.done = `The changes are in the sketch, and it ran once with the circuit: no error, no check raised${run && run.serial.length ? "; what it printed is in the serial monitor" : ""}.`; aiShow(); return; }
      if (AIH.round >= 1) { a.done = `The changes are in the sketch, but the run still raises: ${fails.join("; ")}. Use Fix errors to go on, or take the changes back.`; aiShow(); return; }
      AIH.round++; AIH.action = "fix";
      aiSend("fix", { failed: fails.map(f => "- " + f).join("\n") });
    }
    function aiClick(e) {
      const b = e.target.closest("[data-ai]"); if (!b) return;
      const k = b.dataset.ai;
      if (k === "settings") aiSettings();
      else if (k === "stop") { if (AIH.busy && AIH.busy.ctl) AIH.busy.ctl.abort(); }
      else if (k === "again") { if (AIH.last) aiSend(AIH.last.action, AIH.last.extra); }
      else if (k === "accept") aiAccept();
      else if (k === "discard") { AIH.ans.done = "Discarded: the sketch is as it was."; AIH.ans.code = null; aiShow(); $("cd-text").focus(); }
    }
    function aiSubmit(e) {
      e.preventDefault();
      const t = $("cd-ai-text"), need = $("cd-ai-need"), v = t.value.trim();
      if (!v && AIH.action === "write" && AIH.wired) { need.hidden = true; t.removeAttribute("aria-invalid"); aiSend(AIH.action, { wired: true }); return; }
      if (!v) { need.textContent = AIH.action === "write" ? "Say what the board should do, for example: close the relay on pin 7 thirty seconds after power-up. (Nothing is wired to the board's pins yet, so there is no circuit to write from.)" : "Say what to change, for example: debounce the button."; need.hidden = false; t.setAttribute("aria-invalid", "true"); t.focus(); return; }
      need.hidden = true; t.removeAttribute("aria-invalid");
      aiSend(AIH.action, AIH.action === "write" && AIH.wired ? { text: v, wired: true } : { text: v });
    }
    function aiClose() { AIH.open = false; aiShow(); const ta = $("cd-text"); if (ta) ta.focus(); }
    const toggleLive = () => { if (L.on || L.starting) stopLive(); else startLive(); };

    function init() {
      const ex = $("cd-example"), st = $("cd-stop"), file = $("cd-file");
      const pp = $("btn-cd-pins"); if (pp) pp.addEventListener("click", () => togglePins());
      const am = $("cd-ai-wrap"); if (am) { if (root.UiKit) UiKit.menus(am.closest(".bom-tools") || am);
        // a choice in a menu's list (the example, how the simulation runs) closes its menu
        ["cd-example", "cd-exact"].forEach(id => { const el = $(id), m = el && el.closest(".menu"); if (m) el.addEventListener("change", () => { m.querySelector(".menu-list").hidden = true; m.querySelector(":scope > .btn").setAttribute("aria-expanded", "false"); }); }); am.addEventListener("click", e => { const it = e.target.closest("[data-ai-act]"); if (it) { build(); aiOpen(it.dataset.aiAct); } }); }
      if (ex) ex.addEventListener("change", () => { const v = ex.value; ex.value = ""; if (v) loadExample(v); });
      if (st) st.addEventListener("change", () => { const v = st.value.trim(); if (parseEng(v) > 0) { st.removeAttribute("aria-invalid"); transient.opts.stop = v; transient.opts.stopSet = true; const t = $("tr-stop"); if (t) t.value = v; } else st.setAttribute("aria-invalid", "true"); });
      const bo = $("btn-cd-open"), bs = $("btn-cd-save"), br = $("btn-cd-run");
      if (bo && file) { bo.addEventListener("click", () => file.click()); file.addEventListener("change", () => { openFile(file.files[0]); file.value = ""; }); }
      if (bs) bs.addEventListener("click", saveFile);
      if (br) br.addEventListener("click", runSketch);
      const bl = $("btn-cd-live"); if (bl) bl.addEventListener("click", toggleLive);
      const xs = $("cd-exact"); if (xs) xs.addEventListener("change", () => setExact(xs.value === "1"));
      // Settings change what a board with no choice of its own runs
      let dfl = typeof McuAvr !== "undefined" && McuAvr.wants({});
      if (typeof CadSettings !== "undefined") CadSettings.onChange(() => { const now = typeof McuAvr !== "undefined" && McuAvr.wants({}); if (now === dfl) return; dfl = now; M.stale = !!M.run; if (L.on || L.starting) stopLive(); if ($("cd-exact")) sync(true); });
      sync();
    }
    // the inspector's Edit code button: the tab, on this board
    function open(c) { if (c) pick(c.id); showDock("code"); sync(true); const ta = $("cd-text"); if (ta) ta.focus(); }
    // a line under the editor from elsewhere in the app (a module that was placed), with a way to its pin names
    function note(text) { const u = $("cd-undo"); if (u) u.innerHTML = `${escH(text)} <button type="button" class="btn" data-act="consts" title="Write a constant for each named net on this board's pins into the sketch">Write the pin names</button>`; }
    return { init, render: sync, open, editing, note, netsOf, trace: expr => transient.evalTrace(expr), addConsts, ai: AIH, aiOpen, aiContext, onTransient, onSim, progress, changed, startLive, stopLive, live: L, check: () => { check(); return M.problems; }, pins: PN, pinPlan, togglePins, skeletonOf, problems: () => M.problems, runSketch, loadExample, current, examples: EXAMPLES, state: M, plot: PL, test: TS, runTest, toggleTest, testStarter };
  }
  CadMcu.highlight = highlight; CadMcu.EXAMPLES = EXAMPLES; CadMcu.exampleFits = exampleFits;
  root.CadMcu = CadMcu;
})(typeof window !== "undefined" ? window : globalThis);
