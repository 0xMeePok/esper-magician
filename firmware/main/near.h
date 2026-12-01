// Proximity between paired boards (with ESPER_LINK). Two boards pair once,
// held side by side; after that each one sends a short signed "I'm here"
// frame every second, with how well it hears each of its boards, so both show
// how far apart they are (near_core.h). Nothing stays connected: a board out
// of range just isn't heard until it comes back.
//
// The website drives it with "near ..." lines over USB, and the board answers
// with log lines starting "near: @":
//
//   near ?                  -> @near-me MAC PAIRING NAME, then for each paired board
//                              @near MAC ZONE CM MINE THEIRS SEEN REF NAME, then @near-list
//   near pair / near pair stop   look for a board to pair with for a minute -> @pairing S,
//                              @paired MAC NAME, @pairing 0
//   near name TEXT          this board's name, shown to the boards it pairs with -> @near-me ...
//   near forget MAC         -> @near-ok MAC
//   near calibrate MAC      the two boards are 1 m apart now -> @near-ok MAC | @near-fail MAC unseen
//
//   ZONE: here, close, room, far10 (10-20 m), far20, far30, far40 (40 m or
//   more), away or unseen. CM: the distance (- when not heard). MINE: dBm this
//   board hears it at, smoothed. THEIRS: what it says it hears this board at.
//   SEEN: seconds since it was last heard. REF: dBm at 1 m once calibrated.
//   PAIRING: 1 while looking for a board to pair with.
#pragma once

#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"
#include "link_core.h"
#include "near_core.h"

// Loads this board's name and paired boards. link_start() calls it.
void near_start(void);

// This board's name: "ESPER-F5C0" until it's given one.
const char *near_name(void);

// A "near ..." line from the website.
void near_serial_line(const char *line);

// What the proximity screen shows now.
void near_view(near_view_t *out);

// From the radio link's task: a pairing or presence frame, and the regular tick.
void near_frame(const uint8_t mac[LINK_MAC_LEN], int rssi, const uint8_t *data, size_t len, const link_frame_t *f);
void near_tick(void);

// The proximity screen in the media partition (media kind 6), like the clock.
#include "esp_partition.h"
esp_err_t near_screen_open(const esp_partition_t *part, uint32_t offset, uint32_t length);
esp_err_t near_screen_show(uint32_t *delay_ms);
esp_err_t near_screen_next(uint32_t *delay_ms);
void near_screen_close(void);
