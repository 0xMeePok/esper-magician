// See near.h and near_core.h.
#include "near.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/semphr.h"
#include "link_core.h"
#include "link_radio.h"
#include "nvs.h"

static const char *TAG = "near";

#define PAIR_MS 60000       // how long a board looks for one to pair with
#define OFFER_EVERY_MS 250  // and says so meanwhile
#define BEACON_MS 1000      // how often each paired board says "I'm here"
#define JITTER_MS 200       // plus up to this, so two boards don't keep talking over each other
#define THEIRS_US (5 * 1000000LL) // what a board says it hears counts for this long
#define NVS_SPACE "near"
#define BLUE 0x041F
#define ENTRY_LEN (LINK_MAC_LEN + 3) // in a presence frame: mac, heard, ref, ref_ver

static const uint8_t BROADCAST[LINK_MAC_LEN] = {0xff, 0xff, 0xff, 0xff, 0xff, 0xff};

// A paired board, as kept in NVS.
typedef struct {
    uint8_t mac[LINK_MAC_LEN];
    uint8_t key[LINK_KEY_LEN];
    char name[NEAR_NAME_LEN];
    int8_t ref;      // dBm the two hear each other at 1 m apart, 0 until calibrated
    uint8_t ref_ver; // which calibration it is: both boards take the newer one
} friend_t;

// What this board has heard from it since starting.
typedef struct {
    int q;           // how strongly this board hears it, smoothed (near_smooth), 0 for nothing yet
    int theirs;      // how strongly it says it hears this board, dBm, 0 for nothing
    int64_t theirs_us;
    int64_t seen_us; // its last frame, 0 for never
    bool have_seq;
    uint32_t nonce, seq;
    near_zone_t zone;
    int cm;
    int antenna;     // dB its antenna is weaker than a DevKit's, as it says (BOARD_ANTENNA_DB)
} friend_state_t;

static SemaphoreHandle_t s_lock;
static friend_t s_friends[NEAR_MAX];
static friend_state_t s_state[NEAR_MAX];
static int s_count;
static char s_name[NEAR_NAME_LEN];

// Looking for a board to pair with.
static struct {
    bool active;
    int64_t until_us, offered_us;
    link_keypair_t keys;
} s_pair;

// Answering a board that's looking, until it says they're paired.
static struct {
    bool active;
    uint8_t mac[LINK_MAC_LEN];
    uint8_t key[LINK_KEY_LEN];
    char name[NEAR_NAME_LEN];
    int64_t at_us;
} s_join;

static int64_t s_far_logged_us;
// The board this one last paired with, and when: its offers carry on for the
// rest of its minute, and answering them would only pair the two again.
static uint8_t s_last_paired[LINK_MAC_LEN];
static int64_t s_last_paired_us;
static uint32_t s_beacon_seq;
static int64_t s_beacon_us;
static uint8_t s_frame[LINK_FRAME_MAX]; // a presence frame being built (the link task only)

// near_zone_t, as the website reads it (src/near/nearCore.ts ZONES).
static const char *const ZONE_WORDS[] = {"unseen", "away", "far40", "far30", "far20", "far10", "room", "close", "here"};

// ---- Kept in NVS ----

static void save(void)
{
    nvs_handle_t h;
    if (nvs_open(NVS_SPACE, NVS_READWRITE, &h) != ESP_OK) {
        ESP_LOGW(TAG, "can't save the paired boards");
        return;
    }
    if (s_count) {
        nvs_set_blob(h, "friends", s_friends, sizeof(friend_t) * (size_t)s_count);
    } else {
        nvs_erase_key(h, "friends");
    }
    nvs_set_blob(h, "name", s_name, sizeof(s_name));
    nvs_commit(h);
    nvs_close(h);
}

static int find(const uint8_t mac[LINK_MAC_LEN])
{
    for (int i = 0; i < s_count; i++) {
        if (memcmp(s_friends[i].mac, mac, LINK_MAC_LEN) == 0) {
            return i;
        }
    }
    return -1;
}

void near_start(void)
{
    s_lock = xSemaphoreCreateMutex();
    link_default_name(link_radio_mac(), s_name);
    nvs_handle_t h;
    if (nvs_open(NVS_SPACE, NVS_READONLY, &h) == ESP_OK) {
        size_t len = sizeof(s_friends);
        if (nvs_get_blob(h, "friends", s_friends, &len) == ESP_OK && len % sizeof(friend_t) == 0) {
            s_count = (int)(len / sizeof(friend_t));
        }
        char name[NEAR_NAME_LEN];
        len = sizeof(name);
        if (nvs_get_blob(h, "name", name, &len) == ESP_OK && len == sizeof(name) && name[0]) {
            memcpy(s_name, name, sizeof(s_name));
        }
        nvs_close(h);
    }
    s_name[NEAR_NAME_LEN - 1] = '\0';
    for (int i = 0; i < s_count; i++) {
        s_friends[i].name[NEAR_NAME_LEN - 1] = '\0';
        link_radio_peer(s_friends[i].mac);
    }
    if (s_count) {
        ESP_LOGI(TAG, "%s is paired with %d board%s", s_name, s_count, s_count == 1 ? "" : "s");
    }
}

const char *near_name(void)
{
    return s_name;
}

// ---- How near ----

// Works out a board's zone and distance from what's been heard. Hold s_lock.
static void update(int i, int64_t now)
{
    friend_state_t *st = &s_state[i];
    near_zone_t before = st->zone;
    if (!st->seen_us) {
        st->zone = NEAR_UNSEEN;
    } else if (now - st->seen_us > NEAR_AWAY_MS * 1000LL) {
        st->zone = NEAR_AWAY;
        st->q = 0; // start afresh when it's back
        st->theirs = 0;
    } else {
        int theirs = now - st->theirs_us <= THEIRS_US ? st->theirs : 0;
        // Until the pair is calibrated, a weak antenna at either end makes 1 m read weaker.
        int ref = s_friends[i].ref ? s_friends[i].ref : near_default_ref(link_radio_antenna_db(), st->antenna);
        st->cm = near_distance_cm(ref, near_shared(st->q, theirs));
        st->zone = near_zone_for(st->cm, st->zone);
    }
    if (st->zone != before && before != NEAR_UNSEEN) {
        near_item_t item = {.zone = (uint8_t)st->zone, .cm = (uint16_t)st->cm};
        char label[8];
        near_label(&item, label);
        ESP_LOGI(TAG, "%s: %s", s_friends[i].name, label);
    }
}

// ---- Pairing ----

static void add_friend(const uint8_t mac[LINK_MAC_LEN], const uint8_t key[LINK_KEY_LEN], const char *name)
{
    xSemaphoreTake(s_lock, portMAX_DELAY);
    int i = find(mac);
    if (i < 0) {
        i = s_count++;
    }
    memset(&s_friends[i], 0, sizeof(friend_t));
    memcpy(s_friends[i].mac, mac, LINK_MAC_LEN);
    memcpy(s_friends[i].key, key, LINK_KEY_LEN);
    link_put_text((uint8_t *)s_friends[i].name, NEAR_NAME_LEN, name);
    memset(&s_state[i], 0, sizeof(friend_state_t));
    save();
    xSemaphoreGive(s_lock);
    link_radio_peer(mac);
    char text[18];
    link_mac_text(mac, text);
    ESP_LOGI(TAG, "paired with %s", name);
    ESP_LOGI(TAG, "@paired %s %s", text, name);
}

// A board nearby is looking for one to pair with.
static void on_offer(const uint8_t mac[LINK_MAC_LEN], int rssi, const link_frame_t *f)
{
    if (f->payload_len < LINK_PUB_LEN + NEAR_NAME_LEN) {
        return;
    }
    char name[NEAR_NAME_LEN + 1];
    link_get_text(f->payload + LINK_PUB_LEN, NEAR_NAME_LEN - 1, name);
    int64_t now = esp_timer_get_time();
    int near = link_near_rssi(f, LINK_PUB_LEN + NEAR_NAME_LEN);
    if (rssi < near) {
        if (now - s_far_logged_us > 3000000) {
            s_far_logged_us = now;
            ESP_LOGI(TAG, "%s wants to pair (heard at %d dBm, needs %d): hold this board right next to it", name, rssi,
                     near);
        }
        return;
    }
    // Both looking: the one with the higher address answers, so they pair once.
    if (s_pair.active && memcmp(link_radio_mac(), mac, LINK_MAC_LEN) < 0) {
        return;
    }
    if (s_join.active && memcmp(s_join.mac, mac, LINK_MAC_LEN) == 0 && now - s_join.at_us < 1000000) {
        return; // answered it a moment ago
    }
    if (s_last_paired_us && memcmp(s_last_paired, mac, LINK_MAC_LEN) == 0 && now - s_last_paired_us < 10000000) {
        return; // just paired with it
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    int i = find(mac);
    // Paired already and hearing each other: nothing to do (it would only change the key).
    // If it forgot this board, its frames stop checking out, and pairing again fixes that.
    bool current = i >= 0 && s_state[i].seen_us && now - s_state[i].seen_us < NEAR_AWAY_MS * 1000LL;
    bool full = i < 0 && s_count >= NEAR_MAX;
    xSemaphoreGive(s_lock);
    if (current) {
        return;
    }
    if (full) {
        ESP_LOGW(TAG, "paired with %d boards already: forget one to pair with %s", NEAR_MAX, name);
        return;
    }
    link_keypair_t k;
    uint8_t secret[32];
    if (!link_keypair_new(&k)) {
        return;
    }
    bool ok = link_keypair_secret(&k, f->payload, secret);
    if (ok) {
        link_derive_key(secret, mac, link_radio_mac(), f->payload, k.pub, s_join.key);
    }
    uint8_t p[LINK_PUB_LEN + NEAR_NAME_LEN + 1];
    memcpy(p, k.pub, LINK_PUB_LEN);
    link_keypair_drop(&k);
    memset(secret, 0, sizeof(secret));
    if (!ok) {
        return;
    }
    link_put_text(p + LINK_PUB_LEN, NEAR_NAME_LEN, s_name);
    p[LINK_PUB_LEN + NEAR_NAME_LEN] = link_radio_antenna_db();
    s_join.active = true;
    memcpy(s_join.mac, mac, LINK_MAC_LEN);
    memcpy(s_join.name, name, NEAR_NAME_LEN);
    s_join.name[NEAR_NAME_LEN - 1] = '\0';
    s_join.at_us = now;
    link_radio_peer(mac);
    link_radio_send(mac, s_join.key, LINK_PAIR_ACCEPT, 0, link_radio_nonce(), p, sizeof(p));
    ESP_LOGI(TAG, "pairing with %s (%d dBm)", name, rssi);
}

// A board answered this one's offer.
static void on_accept(const uint8_t mac[LINK_MAC_LEN], int rssi, const uint8_t *data, size_t len,
                      const link_frame_t *f)
{
    if (!s_pair.active || f->payload_len < LINK_PUB_LEN + NEAR_NAME_LEN) {
        return;
    }
    int near = link_near_rssi(f, LINK_PUB_LEN + NEAR_NAME_LEN) - 10;
    if (rssi < near) {
        int64_t now = esp_timer_get_time();
        if (now - s_far_logged_us > 3000000) {
            s_far_logged_us = now;
            ESP_LOGI(TAG, "a board answered (heard at %d dBm, needs %d): hold it right next to this one", rssi, near);
        }
        return;
    }
    uint8_t secret[32], key[LINK_KEY_LEN];
    if (!link_keypair_secret(&s_pair.keys, f->payload, secret)) {
        return;
    }
    link_derive_key(secret, link_radio_mac(), mac, s_pair.keys.pub, f->payload, key);
    memset(secret, 0, sizeof(secret));
    if (!link_verify(key, mac, link_radio_mac(), data, len)) {
        ESP_LOGW(TAG, "a board answered with the wrong key");
        return;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    bool full = find(mac) < 0 && s_count >= NEAR_MAX;
    xSemaphoreGive(s_lock);
    if (full) {
        ESP_LOGW(TAG, "paired with %d boards already: forget one to pair with another", NEAR_MAX);
        return;
    }
    char name[NEAR_NAME_LEN + 1];
    link_get_text(f->payload + LINK_PUB_LEN, NEAR_NAME_LEN - 1, name);
    add_friend(mac, key, name);
    uint8_t p[NEAR_NAME_LEN];
    link_put_text(p, NEAR_NAME_LEN, s_name);
    link_radio_send(mac, key, LINK_PAIR_DONE, 1, f->nonce, p, sizeof(p));
}

// The board that was looking says they're paired.
static void on_done(const uint8_t mac[LINK_MAC_LEN], const uint8_t *data, size_t len, const link_frame_t *f)
{
    if (!s_join.active || memcmp(mac, s_join.mac, LINK_MAC_LEN) != 0 ||
        !link_verify(s_join.key, mac, link_radio_mac(), data, len) || f->nonce != link_radio_nonce() || f->seq != 1) {
        return;
    }
    char name[NEAR_NAME_LEN + 1];
    if (f->payload_len >= NEAR_NAME_LEN) {
        link_get_text(f->payload, NEAR_NAME_LEN - 1, name);
    } else {
        memcpy(name, s_join.name, NEAR_NAME_LEN);
        name[NEAR_NAME_LEN] = '\0';
    }
    add_friend(mac, s_join.key, name);
    memset(&s_join, 0, sizeof(s_join));
    memcpy(s_last_paired, mac, LINK_MAC_LEN);
    s_last_paired_us = esp_timer_get_time();
    link_radio_flash(BLUE);
}

// ---- Presence ----

// "I'm here": this board's name (its field's last byte, always NUL for a name,
// carries this board's antenna allowance), then for each paired board how strongly this
// one hears it and the pair's calibration, then a tag for each of them, made
// with the key that pair shares, over everything before the tags.
static void beacon(int64_t now)
{
    if (!s_count || now < s_beacon_us) {
        return;
    }
    s_beacon_us = now + (BEACON_MS + (int64_t)(esp_random() % JITTER_MS)) * 1000;
    xSemaphoreTake(s_lock, portMAX_DELAY);
    int n = s_count;
    uint8_t p[1 + NEAR_NAME_LEN + NEAR_MAX * ENTRY_LEN];
    p[0] = (uint8_t)n;
    link_put_text(p + 1, NEAR_NAME_LEN, s_name);
    p[NEAR_NAME_LEN] = link_radio_antenna_db();
    for (int i = 0; i < n; i++) {
        uint8_t *e = p + 1 + NEAR_NAME_LEN + i * ENTRY_LEN;
        memcpy(e, s_friends[i].mac, LINK_MAC_LEN);
        bool heard = s_state[i].q && s_state[i].zone >= NEAR_HEARD;
        e[6] = (uint8_t)(int8_t)(heard ? near_dbm(s_state[i].q) : 0);
        e[7] = (uint8_t)s_friends[i].ref;
        e[8] = s_friends[i].ref_ver;
    }
    size_t body = link_frame_build(s_frame, LINK_PRESENCE, ++s_beacon_seq, link_radio_nonce(), p,
                                   1 + NEAR_NAME_LEN + (size_t)n * ENTRY_LEN);
    for (int i = 0; i < n; i++) {
        link_tag(s_friends[i].key, link_radio_mac(), s_friends[i].mac, s_frame, body,
                 s_frame + body + (size_t)i * LINK_TAG_LEN);
    }
    xSemaphoreGive(s_lock);
    link_radio_send_raw(BROADCAST, s_frame, body + (size_t)n * LINK_TAG_LEN);
}

static void on_presence(const uint8_t mac[LINK_MAC_LEN], int rssi, const uint8_t *data, size_t len,
                        const link_frame_t *f)
{
    if (f->payload_len < 1 + NEAR_NAME_LEN) {
        return;
    }
    int n = f->payload[0];
    size_t body = LINK_HEADER_LEN + 1 + NEAR_NAME_LEN + (size_t)n * ENTRY_LEN;
    if (n > NEAR_MAX || len < body + (size_t)n * LINK_TAG_LEN) {
        return;
    }
    // This board's entry, if it's one of the sender's boards.
    int k = -1;
    for (int j = 0; j < n && k < 0; j++) {
        if (memcmp(f->payload + 1 + NEAR_NAME_LEN + j * ENTRY_LEN, link_radio_mac(), LINK_MAC_LEN) == 0) {
            k = j;
        }
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    int i = find(mac);
    if (k < 0 || i < 0) {
        xSemaphoreGive(s_lock);
        return;
    }
    uint8_t tag[LINK_TAG_LEN];
    link_tag(s_friends[i].key, mac, link_radio_mac(), data, body, tag);
    friend_state_t *st = &s_state[i];
    // Signed by it, and newer than the last one (an old frame played back is dropped).
    if (!link_tag_equal(tag, data + body + (size_t)k * LINK_TAG_LEN) ||
        (st->have_seq && f->nonce == st->nonce && f->seq <= st->seq)) {
        xSemaphoreGive(s_lock);
        return;
    }
    st->have_seq = true;
    st->nonce = f->nonce;
    st->seq = f->seq;
    int64_t now = esp_timer_get_time();
    const uint8_t *e = f->payload + 1 + NEAR_NAME_LEN + k * ENTRY_LEN;
    bool changed = false;
    char name[NEAR_NAME_LEN + 1];
    link_get_text(f->payload + 1, NEAR_NAME_LEN - 1, name);
    if (name[0] && strcmp(name, s_friends[i].name) != 0) {
        link_put_text((uint8_t *)s_friends[i].name, NEAR_NAME_LEN, name); // it was renamed
        changed = true;
    }
    if (e[8] > s_friends[i].ref_ver) {
        s_friends[i].ref = (int8_t)e[7]; // calibrated on the other board: take it too
        s_friends[i].ref_ver = e[8];
        changed = true;
    }
    if (changed) {
        save();
    }
    st->antenna = f->payload[NEAR_NAME_LEN] > 40 ? 40 : f->payload[NEAR_NAME_LEN]; // 0 from older firmware
    st->q = near_smooth(st->q, rssi);
    st->theirs = (int8_t)e[6];
    st->theirs_us = now;
    st->seen_us = now;
    update(i, now);
    xSemaphoreGive(s_lock);
}

void near_frame(const uint8_t mac[LINK_MAC_LEN], int rssi, const uint8_t *data, size_t len, const link_frame_t *f)
{
    switch (f->type) {
    case LINK_PAIR:
        on_offer(mac, rssi, f);
        break;
    case LINK_PAIR_ACCEPT:
        on_accept(mac, rssi, data, len, f);
        break;
    case LINK_PAIR_DONE:
        on_done(mac, data, len, f);
        break;
    case LINK_PRESENCE:
        on_presence(mac, rssi, data, len, f);
        break;
    default:
        break;
    }
}

static void stop_pairing(void)
{
    if (s_pair.active) {
        s_pair.active = false;
        link_keypair_drop(&s_pair.keys);
        ESP_LOGI(TAG, "stopped looking for a board to pair with");
    }
    ESP_LOGI(TAG, "@pairing 0");
}

void near_tick(void)
{
    if (!s_lock) {
        return;
    }
    int64_t now = esp_timer_get_time();
    if (s_pair.active) {
        if (now >= s_pair.until_us) {
            stop_pairing();
        } else if (now - s_pair.offered_us >= OFFER_EVERY_MS * 1000) {
            s_pair.offered_us = now;
            uint8_t p[LINK_PUB_LEN + NEAR_NAME_LEN + 1];
            memcpy(p, s_pair.keys.pub, LINK_PUB_LEN);
            link_put_text(p + LINK_PUB_LEN, NEAR_NAME_LEN, s_name);
            p[LINK_PUB_LEN + NEAR_NAME_LEN] = link_radio_antenna_db();
            link_radio_send(BROADCAST, NULL, LINK_PAIR, 0, link_radio_nonce(), p, sizeof(p));
        }
    }
    beacon(now);
    xSemaphoreTake(s_lock, portMAX_DELAY);
    for (int i = 0; i < s_count; i++) {
        update(i, now);
    }
    xSemaphoreGive(s_lock);
}

// ---- The screen ----

void near_view(near_view_t *out)
{
    memset(out, 0, sizeof(*out));
    if (!s_lock) {
        return;
    }
    xSemaphoreTake(s_lock, portMAX_DELAY);
    memcpy(out->own, s_name, NEAR_NAME_LEN);
    out->pairing = s_pair.active;
    out->count = s_count;
    for (int i = 0; i < s_count; i++) {
        memcpy(out->items[i].name, s_friends[i].name, NEAR_NAME_LEN);
        out->items[i].zone = (uint8_t)s_state[i].zone;
        out->items[i].cm = (uint16_t)(s_state[i].zone >= NEAR_HEARD ? s_state[i].cm : 0);
    }
    xSemaphoreGive(s_lock);
}

// ---- Commands from the website ----

static void say_me(void)
{
    char mac[18];
    link_mac_text(link_radio_mac(), mac);
    ESP_LOGI(TAG, "@near-me %s %d %s", mac, s_pair.active ? 1 : 0, s_name);
}

static void report(void)
{
    say_me();
    int64_t now = esp_timer_get_time();
    xSemaphoreTake(s_lock, portMAX_DELAY);
    for (int i = 0; i < s_count; i++) {
        update(i, now);
        const friend_state_t *st = &s_state[i];
        char mac[18], cm[12] = "-", mine[12] = "-", theirs[12] = "-", seen[24] = "-", ref[12] = "-";
        link_mac_text(s_friends[i].mac, mac);
        bool heard = st->zone >= NEAR_HEARD;
        if (heard) {
            snprintf(cm, sizeof(cm), "%d", st->cm);
        }
        if (heard && st->q) {
            snprintf(mine, sizeof(mine), "%d", near_dbm(st->q));
        }
        if (heard && st->theirs && now - st->theirs_us <= THEIRS_US) {
            snprintf(theirs, sizeof(theirs), "%d", st->theirs);
        }
        if (st->seen_us) {
            snprintf(seen, sizeof(seen), "%lld", (long long)((now - st->seen_us) / 1000000));
        }
        if (s_friends[i].ref) {
            snprintf(ref, sizeof(ref), "%d", s_friends[i].ref);
        }
        ESP_LOGI(TAG, "@near %s %s %s %s %s %s %s %s", mac, ZONE_WORDS[st->zone], cm, mine, theirs, seen, ref,
                 s_friends[i].name);
    }
    xSemaphoreGive(s_lock);
    ESP_LOGI(TAG, "@near-list");
}

static bool take(const char **text, const char *word)
{
    size_t n = strlen(word);
    if (strncmp(*text, word, n) != 0 || ((*text)[n] != ' ' && (*text)[n] != '\0')) {
        return false;
    }
    *text += n;
    while (**text == ' ') {
        (*text)++;
    }
    return true;
}

static void say_mac(const char *event, const uint8_t mac[LINK_MAC_LEN], const char *rest)
{
    char text[18];
    link_mac_text(mac, text);
    ESP_LOGI(TAG, "@%s %s%s%s", event, text, rest ? " " : "", rest ? rest : "");
}

void near_serial_line(const char *line)
{
    const char *rest = line + 4; // past "near"
    while (*rest == ' ') {
        rest++;
    }
    if (!s_lock) {
        ESP_LOGI(TAG, "@off");
        return;
    }
    uint8_t mac[LINK_MAC_LEN] = {0};
    if (*rest == '?' || *rest == '\0') {
        report();
    } else if (take(&rest, "pair")) {
        if (take(&rest, "stop")) {
            stop_pairing();
            return;
        }
        if (!s_pair.active && !link_keypair_new(&s_pair.keys)) {
            ESP_LOGI(TAG, "@pairing 0");
            return;
        }
        s_pair.until_us = esp_timer_get_time() + PAIR_MS * 1000LL;
        s_pair.offered_us = 0;
        s_pair.active = true;
        ESP_LOGI(TAG, "looking for a board to pair with for %d s: hold it right next to this one", PAIR_MS / 1000);
        ESP_LOGI(TAG, "@pairing %d", PAIR_MS / 1000);
    } else if (take(&rest, "name")) {
        if (*rest) {
            xSemaphoreTake(s_lock, portMAX_DELAY);
            link_put_text((uint8_t *)s_name, NEAR_NAME_LEN, rest);
            save();
            xSemaphoreGive(s_lock);
        }
        say_me();
    } else if (take(&rest, "forget")) {
        if (!link_mac_parse(rest, mac)) {
            ESP_LOGI(TAG, "@near-fail - lost");
            return;
        }
        xSemaphoreTake(s_lock, portMAX_DELAY);
        int i = find(mac);
        if (i >= 0) {
            ESP_LOGI(TAG, "forgot %s", s_friends[i].name);
            for (int j = i; j + 1 < s_count; j++) {
                s_friends[j] = s_friends[j + 1];
                s_state[j] = s_state[j + 1];
            }
            s_count--;
            save();
        }
        xSemaphoreGive(s_lock);
        say_mac("near-ok", mac, NULL);
    } else if (take(&rest, "calibrate")) {
        if (!link_mac_parse(rest, mac)) {
            ESP_LOGI(TAG, "@near-fail - lost");
            return;
        }
        int64_t now = esp_timer_get_time();
        xSemaphoreTake(s_lock, portMAX_DELAY);
        int i = find(mac);
        bool ok = false;
        if (i >= 0) {
            update(i, now);
            const friend_state_t *st = &s_state[i];
            int theirs = now - st->theirs_us <= THEIRS_US ? st->theirs : 0;
            int reading = near_shared(st->q, theirs);
            if (st->zone >= NEAR_HEARD && reading) {
                // What they hear each other at now counts as 1 m from here on, on both boards.
                s_friends[i].ref = (int8_t)reading;
                s_friends[i].ref_ver++;
                save();
                ok = true;
                ESP_LOGI(TAG, "%s: %d dBm is 1 m from now on", s_friends[i].name, reading);
            }
        }
        xSemaphoreGive(s_lock);
        say_mac(ok ? "near-ok" : "near-fail", mac, ok ? NULL : "unseen");
    } else {
        ESP_LOGW(TAG, "unknown: %s", line);
    }
}
