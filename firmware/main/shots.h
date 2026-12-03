// The shot counter on the screen (drawn by shots_core.c): counts tips from the
// gyro board the way its placement says, keeps the count, drink, way up and
// placement through a power cut, and takes new ones over USB.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "esp_partition.h"

// Opens the shot counter stored at `offset` (`length` bytes, CRC `crc`). The
// count, drink, way up and placement carry on from where they were, unless
// this is a newly sent counter: then it starts from what was sent with it.
esp_err_t shots_open(const esp_partition_t *part, uint32_t offset, uint32_t length, uint32_t crc);

// Draws the whole screen and starts the liquid moving. `delay_ms` gets how
// long until the next frame.
esp_err_t shots_show(uint32_t *delay_ms);

// Reads the gyro board, moves the liquid on and draws the next frame.
esp_err_t shots_next(uint32_t *delay_ms);

void shots_close(void);

// True while the shot counter is on the screen.
bool shots_showing(void);

// From the USB commands (any task): set the count, the drink (0 beer, 1
// tequila, 2 cognac, 3 blue cocktail), the way up (quarter turns, as in
// shots_core.h) or the placement (0 lying flat, 1 on your forehead, 2 on the
// left side of your head, 3 on the right side: imu_core.h), or report them in the log.
void shots_request_count(int count);
void shots_request_drink(int drink);
void shots_request_turn(int turn);
void shots_request_place(int place);
void shots_request_report(void);
