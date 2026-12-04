// Short text commands from the website over USB, one per line:
//   shots N        set the shot counter to N (0..999)
//   shots drink N  pour another drink (0 beer, 1 tequila, 2 cognac, 3 blue cocktail)
//   shots turn N   stand it another way up (quarter turns, see shots_core.h)
//   shots place N  where it goes: which tilts count (0 flat, 1 forehead, 2 left, 3 right of your head)
//   shots?         say the count, drink and way up in the log
//   bottle spin    spin the bottle (Spin the Bottle, bottle_core.h)
//   bottle truth   a truth, when it asks (or another)
//   bottle dare    a dare, when it asks (or another)
//   imu ...        the gyro board, if there is one (imu.h)
//   time MS OFF    the time now (milliseconds since 1970, UTC) and the
//                  clock's minutes ahead of UTC, for the digital clock
//   link ...       several screens run from this one (link.h)
//   near ...       proximity between paired boards (near.h)
// The answers are log lines ("shots: count N", "shots: drink beer, turn 0, place flat").
#pragma once

#include <stdint.h>
#include "esp_err.h"

// Listens on the USB serial port. With Wi-Fi on, network.c listens instead
// (for Improv) and hands every byte to serial_cmd_feed().
esp_err_t serial_cmd_start(void);

void serial_cmd_feed(uint8_t byte);

// Runs one command line as if it came over USB (a linked board's hub sends
// them over the radio). Never a "link" command.
void serial_cmd_run(const char *line);
