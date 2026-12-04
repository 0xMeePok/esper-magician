// Spin the Bottle on the screen (media kind 8): bottle_core.c plays and draws
// it; this reads the gyro for it, takes the website's spins and picks, and
// redraws when the picture changes.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "esp_partition.h"

esp_err_t bottle_screen_open(const esp_partition_t *part, uint32_t offset, uint32_t length);
esp_err_t bottle_screen_show(uint32_t *delay_ms);
esp_err_t bottle_screen_next(uint32_t *delay_ms);
void bottle_screen_close(void);

// True while it's showing (so the website's "bottle" commands have something to do).
bool bottle_showing(void);

// From the website ("bottle spin", "bottle truth", "bottle dare"), from any
// task: taken on the next frame.
void bottle_request_spin(void);
void bottle_request_choose(bool dare);
