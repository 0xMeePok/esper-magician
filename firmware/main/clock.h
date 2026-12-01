// The digital clock on the screen (drawn by clock_core.c). It keeps time while
// powered, once the website has told it the time over USB; after a power cut
// it shows dashes and asks to be set again.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#include "esp_partition.h"

esp_err_t clock_open(const esp_partition_t *part, uint32_t offset, uint32_t length);
esp_err_t clock_show(uint32_t *delay_ms);
esp_err_t clock_next(uint32_t *delay_ms);
void clock_close(void);

// From the USB commands (any task): the time now, in milliseconds since 1970
// (UTC), and how many minutes ahead of UTC the clock should run.
void clock_set_time(int64_t epoch_ms, int offset_min);

// The time now (milliseconds since 1970, UTC) and the minutes ahead of UTC.
// False when it hasn't been told.
bool clock_time_now(int64_t *epoch_ms, int *offset_min);
