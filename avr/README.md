# The AVR toolchain of the Code tab's Build

Made by `scripts/avr-toolchain.mjs`; do not edit by hand.

- `tools/`: GCC 7's C++ compiler proper (`cc1plus`) and GNU binutils' assembler, linker and objcopy for AVR,
  compiled to WebAssembly. They are taken unchanged from the npm package `@horang-corp/avr-gcc-wasm@0.2.0`
  (https://github.com/horang-corp/avr-gcc-wasm). GCC and binutils are free software under the GNU GPL version 3 or
  later; their sources are at https://gcc.gnu.org and https://www.gnu.org/software/binutils/, the build scripts in
  that repository. See `tools/THIRD_PARTY_NOTICES.md`.
- `headers.pack`, `avr5.pack`, `avr6.pack`, `avr25.pack`: avr-libc 2.0.0 (BSD-style licence, https://github.com/avrdudes/avr-libc)
  and libgcc (GPL 3 with the GCC Runtime Library Exception), from Ubuntu's `avr-libc` and `gcc-avr` packages.
- the boards' packs: the Arduino AVR core 1.8.7 and its libraries (LGPL 2.1 or later,
  https://github.com/arduino/ArduinoCore-avr), Servo 1.3.0, LiquidCrystal 1.0.7, Stepper 1.1.3 (LGPL 2.1 or later,
  https://github.com/arduino-libraries), compiled with avr-gcc 7.3.0.
- `tiny8.pack`, `tiny1.pack`: ATTinyCore 1.5.2 and its libraries (LGPL 2.1 or later,
  https://github.com/SpenceKonde/ATTinyCore), for the ATtiny85 on its internal clock at 8 MHz and at 1 MHz.

A program built with these links the Arduino core and avr-libc, as one built by the Arduino IDE does.
