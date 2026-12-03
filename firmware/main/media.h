// The picture, GIF or text design in the "media" partition: checking it,
// drawing it, and replacing it with one sent over Wi-Fi.
//
// Drawing and writing both use the screen and the partition, so callers hold
// media_lock() around them.
#pragma once

#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"

// Finds the partition. Call once at start-up.
esp_err_t media_init(void);

void media_lock(void);
void media_unlock(void);

// Reads and checks what's stored. ESP_OK when there is a picture to show;
// ESP_ERR_NOT_FOUND when nothing has been sent yet; another error when it is
// damaged or made for a different screen.
esp_err_t media_load(void);

// The same for the `index`-th picture of a playlist (0 is the first).
// ESP_ERR_NOT_FOUND when there are fewer pictures than that.
esp_err_t media_load_at(int index);

// How many pictures are stored one after another (see media_format.h).
int media_count(void);

// The backlight brightness the loaded picture asks for, in percent: a
// design's own setting, or 100.
int media_brightness(void);

// True when the loaded picture is an animation (a GIF, or a design).
bool media_is_animated(void);

// The board's button, for what's loaded if it uses it itself (the guessing
// game): true if it took it, else the main loop steps through the pictures.
bool media_button(void);

// Draws the loaded picture, or the first frame of an animation, centred on
// the background colour. For an animation, `delay_ms` gets how long to show
// the first frame; for a still picture it is 0.
esp_err_t media_show(uint32_t *delay_ms);

// Draws the next animation frame (for a design, whatever has moved) and says
// how long until the next one.
esp_err_t media_next_frame(uint32_t *delay_ms);

// Size of the partition, header included.
uint32_t media_capacity(void);

// Replacing the stored picture. The header is written last, so a transfer
// that stops half way leaves "nothing sent" rather than a damaged picture.
esp_err_t media_write_begin(uint32_t total);
esp_err_t media_write(const uint8_t *data, uint32_t len);
// Writes the header and checks the result with media_load().
esp_err_t media_write_end(void);
// Gives up part way: what's stored reads as "nothing sent".
void media_write_abort(void);

// What the first stored picture is, without loading it: its kind
// (media_format.h), CRC and length. False when nothing usable is stored.
bool media_stored(uint8_t *kind, uint32_t *crc32, uint32_t *length);

// Draws the stored picture again from the start (after something else drew
// over the screen).
void media_redraw(void);

// Set after a new picture has been written; cleared when read.
bool media_take_changed(void);
// The same, without clearing it.
bool media_has_changed(void);
