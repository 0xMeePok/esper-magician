// The shot counter on the screen (drawn by shots_core.c): reads the tilt
// switch, keeps the count, drink and way up through a power cut, and takes
// new ones over USB.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "esp_partition.h"

// Opens the shot counter stored at `offset` (`length` bytes, CRC `crc`). The
// count, drink and way up carry on from where they were, unless this is a
// newly sent counter: then it starts from what was sent with it.
esp_err_t shots_open(const esp_partition_t *part, uint32_t offset, uint32_t length, uint32_t crc);

// Draws the whole screen and starts the liquid moving. `delay_ms` gets how
// long until the next frame.
esp_err_t shots_show(uint32_t *delay_ms);

// Reads the tilt switch, moves the liquid on and draws the next frame.
esp_err_t shots_next(uint32_t *delay_ms);

void shots_close(void);

// True while the shot counter is on the screen.
bool shots_showing(void);

// From the USB commands (any task): set the count, the drink (0 beer, 1
// tequila, 2 cognac, 3 blue cocktail) or the way up (quarter turns, as in
// shots_core.h), or report them in the log.
void shots_request_count(int count);
void shots_request_drink(int drink);
void shots_request_turn(int turn);
void shots_request_report(void);
