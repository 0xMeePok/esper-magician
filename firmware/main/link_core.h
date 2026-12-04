// The radio link between boards (link.c), without any ESP-IDF calls, so it
// can be tested on a computer (firmware/test/link_host.c).
//
// One board, the hub, is plugged into the website over USB. The boards it
// has added (its children) take pictures, firmware and commands from it over
// ESP-NOW: short Wi-Fi frames sent straight from board to board, with no
// router. Every frame after adding is signed with a key only the two boards
// share, worked out with X25519 when the child is added, so no other board can
// tell a child what to show.
//
// A frame:
//   0  'E' 'L'         marks the frame as ours
//   2  version         LINK_VERSION
//   3  type            link_type_t
//   4  seq             u32, little-endian
//   8  nonce           u32, little-endian
//   12 payload         depends on the type
//   .. tag             LINK_TAG_LEN bytes of HMAC-SHA256 over the sender's
//                      and receiver's MAC addresses and the frame (every type
//                      but LINK_OFFER)
//
// Replays: a child picks a random `nonce` each time it starts. Commands from
// the hub carry it and a `seq` that only goes up, so an old frame recorded
// and played back again is refused. A ping carries a random nonce of the
// hub's, which the child's status echoes, so the hub knows the status is new.
#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define LINK_VERSION 1
#define LINK_MAC_LEN 6
#define LINK_KEY_LEN 32
#define LINK_PUB_LEN 32
#define LINK_TAG_LEN 16
#define LINK_HEADER_LEN 12
// ESP-NOW v2 carries up to 1470 bytes in a frame.
#define LINK_FRAME_MAX 1470
#define LINK_PAYLOAD_MAX (LINK_FRAME_MAX - LINK_HEADER_LEN - LINK_TAG_LEN)
// Bytes of a picture or firmware in one LINK_DATA frame (after its offset).
#define LINK_DATA_MAX 1024
// Names are kept NUL-padded in fields this long (the last byte stays NUL).
#define LINK_NAME_LEN 24
#define LINK_WORD_LEN 12 // board id ("devkit-30") and version ("1.9.0") fields
#define LINK_TEXT_MAX 96 // a command or note line

typedef enum {
    LINK_OFFER = 1, // hub -> anyone, while adding: pub[32] name[24] antenna(1). Not signed.
    LINK_ACCEPT,    // child -> hub: pub[32] board[12] version[12] w(2) h(2) antenna(1); nonce = the child's
    LINK_BOUND,     // hub -> child: name[24]; seq 1. Adding is done.
    LINK_PING,      // hub -> child: empty; nonce = a fresh random one of the hub's
    LINK_STATUS,    // child -> hub: see link_status_t; nonce = the ping's
    LINK_BEGIN,     // hub -> child: what(1) total(4) crc32(4)
    LINK_DATA,      // hub -> child: offset(4) bytes
    LINK_END,       // hub -> child: empty. Check what came and use it.
    LINK_ACK,       // child -> hub: code(1) value(4); seq = the frame answered
    LINK_CMD,       // hub -> child: one of the USB commands (serial_cmd.h), as text
    LINK_UNBIND,    // hub -> child: forget this hub
    LINK_TIME_ASK,  // child -> hub: the clock needs the time
    LINK_TIME,      // hub -> child: epoch_ms(8) offset_min(2, signed)
    LINK_NOTE,      // child -> hub: a line for the website, such as "shots: count 4"
    // Proximity between paired boards (near.c):
    LINK_PAIR,        // a board pairing -> anyone: pub[32] name[24] antenna(1). Not signed.
    LINK_PAIR_ACCEPT, // -> the board pairing: pub[32] name[24] antenna(1); nonce = the sender's
    LINK_PAIR_DONE,   // the board pairing -> it: name[24]; seq 1. They're paired.
    LINK_PRESENCE,    // a paired board -> anyone, every second: "I'm here, and this is how
                      // well I hear each of my boards". Signed for each of them in turn
                      // (see near.c), not with one tag at the end.
} link_type_t;

// What a LINK_BEGIN sends.
typedef enum { LINK_WHAT_MEDIA = 1, LINK_WHAT_FIRMWARE = 2 } link_what_t;

// LINK_ACK codes.
typedef enum {
    LINK_ACK_OK = 0,
    LINK_ACK_BUSY,     // another transfer is running
    LINK_ACK_TOO_BIG,  // it won't fit
    LINK_ACK_GAP,      // a piece is missing: value is how much arrived
    LINK_ACK_DAMAGED,  // the whole didn't check out (CRC, or not a valid picture or firmware)
    LINK_ACK_FAILED,   // the flash couldn't be written
    LINK_ACK_NO_TRANSFER,
} link_ack_t;

typedef struct {
    uint8_t type;
    uint32_t seq;
    uint32_t nonce;
    const uint8_t *payload;
    size_t payload_len;
} link_frame_t;

// ---- SHA-256 and HMAC ----

typedef struct {
    uint32_t h[8];
    uint64_t bytes;
    uint8_t block[64];
    size_t used;
} link_sha256_t;

void link_sha256_init(link_sha256_t *s);
void link_sha256_update(link_sha256_t *s, const void *data, size_t len);
void link_sha256_final(link_sha256_t *s, uint8_t out[32]);
void link_sha256(const void *data, size_t len, uint8_t out[32]);

typedef struct {
    link_sha256_t inner;
    uint8_t outer_key[64];
} link_hmac_t;

void link_hmac_init(link_hmac_t *m, const uint8_t *key, size_t key_len);
void link_hmac_update(link_hmac_t *m, const void *data, size_t len);
void link_hmac_final(link_hmac_t *m, uint8_t out[32]);

// ---- Keys and frames ----

// The key two boards share from their X25519 secret: SHA-256 over a label,
// the secret, both MAC addresses and both public keys.
void link_derive_key(const uint8_t secret[32], const uint8_t hub_mac[LINK_MAC_LEN],
                     const uint8_t child_mac[LINK_MAC_LEN], const uint8_t hub_pub[LINK_PUB_LEN],
                     const uint8_t child_pub[LINK_PUB_LEN], uint8_t key[LINK_KEY_LEN]);

// Writes the header and payload into `out` (LINK_FRAME_MAX bytes) and returns
// the length so far, or 0 when the payload is too long.
size_t link_frame_build(uint8_t *out, uint8_t type, uint32_t seq, uint32_t nonce, const void *payload,
                        size_t payload_len);

// Appends the tag for a frame going from `from` to `to`. Returns the new length.
size_t link_sign(const uint8_t key[LINK_KEY_LEN], const uint8_t from[LINK_MAC_LEN],
                 const uint8_t to[LINK_MAC_LEN], uint8_t *frame, size_t len);

// Reads a frame's header. False when it isn't one of ours. For signed types
// the payload stops before the tag; check it with link_verify().
bool link_frame_parse(const uint8_t *frame, size_t len, link_frame_t *out);

// The tag for `len` bytes of a frame going from `from` to `to`.
void link_tag(const uint8_t key[LINK_KEY_LEN], const uint8_t from[LINK_MAC_LEN], const uint8_t to[LINK_MAC_LEN],
              const uint8_t *frame, size_t len, uint8_t tag[LINK_TAG_LEN]);

// Compares two tags in the same time whatever they hold.
bool link_tag_equal(const uint8_t a[LINK_TAG_LEN], const uint8_t b[LINK_TAG_LEN]);

// True when the frame's tag is right for this key and these addresses.
bool link_verify(const uint8_t key[LINK_KEY_LEN], const uint8_t from[LINK_MAC_LEN],
                 const uint8_t to[LINK_MAC_LEN], const uint8_t *frame, size_t len);

// How a command's seq compares with the last one taken: new (run it), the
// same again (a resend: answer as before, don't run it twice) or older (drop).
typedef enum { LINK_SEQ_NEW, LINK_SEQ_AGAIN, LINK_SEQ_OLD } link_seq_t;
link_seq_t link_seq_check(uint32_t last, uint32_t seq);

// ---- Small helpers ----

void link_put_u16(uint8_t *p, uint16_t v);
void link_put_u32(uint8_t *p, uint32_t v);
void link_put_u64(uint8_t *p, uint64_t v);
uint16_t link_get_u16(const uint8_t *p);
uint32_t link_get_u32(const uint8_t *p);
uint64_t link_get_u64(const uint8_t *p);

// Copies `text` into a NUL-padded field of `size` bytes, cut short if need be
// (never in the middle of a UTF-8 character).
void link_put_text(uint8_t *field, size_t size, const char *text);
// Reads such a field back into `out` (at least `size` + 1 bytes).
void link_get_text(const uint8_t *field, size_t size, char *out);

// "24:6f:28:aa:bb:cc".
void link_mac_text(const uint8_t mac[LINK_MAC_LEN], char out[18]);
bool link_mac_parse(const char *text, uint8_t mac[LINK_MAC_LEN]);

// A board's name before it is given one: "ESPER-BBCC", from the end of its MAC.
void link_default_name(const uint8_t mac[LINK_MAC_LEN], char out[LINK_NAME_LEN]);
