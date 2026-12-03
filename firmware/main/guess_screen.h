// Forehead, the guessing game, on the screen (media kind 7): guess_core.c plays
// and draws it; this reads the gyro and the button for it, and redraws when the
// picture changes.
#pragma once

#include <stdint.h>
#include "esp_err.h"
#include "esp_partition.h"

esp_err_t guess_screen_open(const esp_partition_t *part, uint32_t offset, uint32_t length);
esp_err_t guess_screen_show(uint32_t *delay_ms);
esp_err_t guess_screen_next(uint32_t *delay_ms);
void guess_screen_close(void);

// The board's button, from the main loop: the game takes it on its next tick.
void guess_screen_button(void);
