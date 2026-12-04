// See bottle_screen.h.
#include "bottle_screen.h"
#include <stdlib.h>
#include "esp_check.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "bottle_core.h"
#include "imu.h"
#include "screen.h"

static const char *TAG = "bottle";

#define BAND_ROWS 40 // picture rows drawn at a time
#define TICK_MS 33   // how often it reads the gyro and moves the game on

static uint8_t *s_payload;
static bottle_deck_t *s_deck;
static bottle_t *s_game;
static uint16_t *s_band;
static int64_t s_start_us;
static uint32_t s_key;
static bottle_phase_t s_phase;
static volatile bool s_request_spin;
static volatile int s_request_choose = -1; // 0 truth, 1 dare

void bottle_screen_close(void)
{
    free(s_payload);
    free(s_deck);
    free(s_game);
    free(s_band);
    s_payload = NULL;
    s_deck = NULL;
    s_game = NULL;
    s_band = NULL;
}

bool bottle_showing(void)
{
    return s_game != NULL;
}

void bottle_request_spin(void)
{
    s_request_spin = true;
}

void bottle_request_choose(bool dare)
{
    s_request_choose = dare ? 1 : 0;
}

static uint32_t now_ms(void)
{
    return (uint32_t)((esp_timer_get_time() - s_start_us) / 1000);
}

esp_err_t bottle_screen_open(const esp_partition_t *part, uint32_t offset, uint32_t length)
{
    bottle_screen_close();
    ESP_RETURN_ON_FALSE(length >= 8 && length <= BOTTLE_MAX_BYTES, ESP_ERR_INVALID_SIZE, TAG, "wrong size");
    s_payload = malloc(length);
    s_deck = malloc(sizeof(bottle_deck_t));
    s_game = malloc(sizeof(bottle_t));
    s_band = malloc(BAND_ROWS * BOTTLE_W * sizeof(uint16_t));
    if (!s_payload || !s_deck || !s_game || !s_band) {
        bottle_screen_close();
        ESP_LOGE(TAG, "no memory");
        return ESP_ERR_NO_MEM;
    }
    esp_err_t err = esp_partition_read(part, offset, s_payload, length);
    if (err != ESP_OK || !bottle_parse(s_payload, length, s_deck)) {
        bottle_screen_close();
        ESP_LOGW(TAG, "not Spin the Bottle");
        return err != ESP_OK ? err : ESP_ERR_INVALID_STATE;
    }
    bottle_init(s_game, s_deck, esp_random());
    s_start_us = esp_timer_get_time();
    s_phase = BOTTLE_READY;
    s_request_spin = false;
    s_request_choose = -1;
    ESP_LOGI(TAG, "Spin the Bottle: %d truths, %d dares, %d slices", s_deck->truths, s_deck->dares, s_deck->slices);
    if (!imu_ready()) {
        ESP_LOGW(TAG, "no gyro board: spin it and pick from the website");
    }
    return ESP_OK;
}

static esp_err_t draw(uint32_t now)
{
    for (int y = 0; y < BOTTLE_H; y += BAND_ROWS) {
        int rows = BOTTLE_H - y < BAND_ROWS ? BOTTLE_H - y : BAND_ROWS;
        bottle_render(s_game, now, y, rows, s_band);
        ESP_RETURN_ON_ERROR(screen_draw(0, y, BOTTLE_W, rows, s_band), TAG, "draw");
    }
    return ESP_OK;
}

esp_err_t bottle_screen_show(uint32_t *delay_ms)
{
    ESP_RETURN_ON_FALSE(s_game, ESP_ERR_INVALID_STATE, TAG, "not open");
    uint32_t now = now_ms();
    s_key = bottle_key(s_game, now);
    ESP_RETURN_ON_ERROR(draw(now), TAG, "draw");
    *delay_ms = TICK_MS;
    return ESP_OK;
}

// What happened, for the website (and anyone watching the log).
static void log_changes(uint32_t now)
{
    bottle_t *b = s_game;
    if (b->phase == s_phase && b->phase != BOTTLE_TRUTH && b->phase != BOTTLE_DARE) {
        return;
    }
    int len;
    const uint8_t *text;
    switch (b->phase) {
    case BOTTLE_SPIN:
        if (s_phase != BOTTLE_SPIN) {
            ESP_LOGI(TAG, "spinning (%d)", b->spins);
        }
        break;
    case BOTTLE_POINT: {
        int slice = bottle_slice(b, now);
        if (slice >= 0) {
            uint8_t name[BOTTLE_MAX_NAME];
            int n = bottle_name(b, slice, name);
            ESP_LOGI(TAG, "stopped, pointing %d degrees, at %.*s", bottle_angle(b, now) * 360 / BOTTLE_TURN, n,
                     (const char *)name);
        } else {
            ESP_LOGI(TAG, "stopped, pointing %d degrees", bottle_angle(b, now) * 360 / BOTTLE_TURN);
        }
        break;
    }
    case BOTTLE_CHOOSE:
        ESP_LOGI(TAG, "truth or dare?");
        break;
    case BOTTLE_TRUTH:
    case BOTTLE_DARE:
        if (b->since != now) {
            break; // dealt earlier
        }
        text = bottle_prompt(b, &len);
        ESP_LOGI(TAG, "%s: %.*s", b->phase == BOTTLE_DARE ? "dare" : "truth", len, (const char *)text);
        break;
    default:
        break;
    }
    s_phase = b->phase;
}

esp_err_t bottle_screen_next(uint32_t *delay_ms)
{
    ESP_RETURN_ON_FALSE(s_game, ESP_ERR_INVALID_STATE, TAG, "not open");
    uint32_t now = now_ms();
    if (s_request_spin) {
        s_request_spin = false;
        bottle_spin(s_game, now, 50, 0);
    }
    int choose = s_request_choose;
    if (choose >= 0) {
        s_request_choose = -1;
        bottle_choose(s_game, now, choose == 1);
    }
    // Between frames, so the screen's lines are quiet (imu.c). How fast it's
    // turning on the table, and how far its top edge has dipped (away from
    // whoever reads it) or risen (towards them).
    imu_poll();
    imu_sample_t sample;
    int spin = BOTTLE_NO_READING;
    int tilt = 0;
    if (imu_read(&sample)) {
        spin = sample.gyro[2] * 10 / IMU_TENTH_DPS;
        int32_t up[3];
        imu_tilt_t t;
        imu_upright(IMU_FLAT, 0, up);
        if (imu_tilt(sample.accel, up, 0, &t)) {
            tilt = t.pitch;
        }
    }
    bottle_tick(s_game, now, spin, tilt);
    log_changes(now);
    uint32_t key = bottle_key(s_game, now);
    if (key != s_key) {
        s_key = key;
        ESP_RETURN_ON_ERROR(draw(now), TAG, "draw");
    }
    *delay_ms = TICK_MS;
    return ESP_OK;
}
