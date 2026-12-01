// Several screens run from one (ESPER_LINK). The board plugged into the
// website over USB is the hub: it adds other boards (its children) when they
// are held right next to it, then passes them pictures, firmware and commands
// over ESP-NOW, Wi-Fi frames sent straight from board to board with no
// router. A child obeys only its own hub (frames are signed, see
// link_core.h), and remembers it after a restart.
//
// The website drives the hub with "link ..." lines over USB, and the hub
// answers with log lines starting "link: @":
//
//   link ?                         -> @me, then @child for each child, then @list
//   link ping                      the same, after asking each child how it is
//   link add / link add stop       look for boards to add for a minute -> @adding S,
//                                  @added MAC BOARD VERSION NAME, @adding 0
//   link name MAC NAME             -> @ok MAC
//   link forget MAC                the child forgets this hub too -> @ok MAC
//   link leave                     (on a child) forget its hub -> @me
//   link cmd MAC|all LINE          one of the USB commands on a child -> @ok MAC | @fail MAC WHY
//   link update MAC                copy this hub's own firmware to a child of the same
//                                  board -> @ready MAC TOTAL, @ack MAC SENT..., @done MAC | @fail MAC WHY
//   link send MAC media|firmware TOTAL CRC   -> @ready MAC TOTAL | @fail MAC WHY
//   link data OFFSET N CRC         then N raw bytes -> @ack MAC RECEIVED | @again MAC RECEIVED
//   link end                       -> @done MAC | @fail MAC WHY
//   link cancel                    stop the transfer
//
//   @me MAC ROLE BOARD VERSION HUB_MAC|- HUB_NAME|-   ROLE: hub, child or free
//   @child MAC on|off RSSI BOARD VERSION KIND CRC LENGTH NAME   (- for what isn't known)
//   @note MAC TEXT                 a child's line for the website ("shots: count 4")
//   WHY: off (didn't answer), busy, too-big, damaged, lost (the transfer was
//   interrupted), failed (its flash), other-board, child (a child can't add boards)
#pragma once

#include <stddef.h>
#include <stdint.h>
#include "esp_err.h"

// Starts the radio and the link. NVS must be ready.
esp_err_t link_start(void);

// A "link ..." line from the website. Returns how many raw bytes follow it
// (after "link data"), or 0.
size_t link_serial_line(const char *line);

// The raw bytes after "link data", as they come.
void link_serial_data(const uint8_t *data, size_t len);

// They stopped coming part way.
void link_serial_data_stalled(void);

// On a child: asks the hub for the time (clock.c).
void link_ask_time(void);

// On a child: a line for the website, through the hub (shots.c).
void link_note(const char *text);
