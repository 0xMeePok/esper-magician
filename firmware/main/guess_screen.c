// See guess_screen.h.
#include "guess_screen.h"
#include <stdio.h>
#include <stdlib.h>
#include "esp_check.h"
#include "esp_log.h"
#include "esp_random.h"
#include "esp_timer.h"
#include "guess_core.h"
#include "imu.h"
#include "screen.h"

static const char *TAG = "guess";

#define BAND_ROWS 40 // picture rows drawn at a time
#define TICK_MS 40   // how often it reads the gyro and moves the game on

static uint8_t *s_payload;
static guess_deck_t *s_deck;
static guess_t *s_game;
static uint16_t *s_band;
static int64_t s_start_us;
static uint32_t s_key;
static guess_phase_t s_phase;
static int s_pick;

void guess_screen_close(void)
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

static uint32_t now_ms(void)
{
    return (uint32_t)((esp_timer_get_time() - s_start_us) / 1000);
}

// A deck's name or word, for the log: "%.*s" with this.
static const char *text_at(uint16_t at, int *len)
{
    *len = s_deck->data[at];
    return (const char *)s_deck->data + at + 1;
}

static void log_deck(void)
{
    int k = s_game->pick;
    ESP_LOGI(TAG, "deck %d of %d: %.*s", k + 1, s_deck->decks, s_deck->name_len[k],
             (const char *)s_deck->data + s_deck->name_at[k]);
}

esp_err_t guess_screen_open(const esp_partition_t *part, uint32_t offset, uint32_t length)
{
    guess_screen_close();
    ESP_RETURN_ON_FALSE(length >= 9 && length <= GUESS_MAX_BYTES, ESP_ERR_INVALID_SIZE, TAG, "wrong size");
    s_payload = malloc(length);
    s_deck = malloc(sizeof(guess_deck_t));
    s_game = malloc(sizeof(guess_t));
    s_band = malloc(BAND_ROWS * GUESS_W * sizeof(uint16_t));
    if (!s_payload || !s_deck || !s_game || !s_band) {
        guess_screen_close();
        ESP_LOGE(TAG, "no memory");
        return ESP_ERR_NO_MEM;
    }
    esp_err_t err = esp_partition_read(part, offset, s_payload, length);
    if (err != ESP_OK || !guess_parse(s_payload, length, s_deck)) {
        guess_screen_close();
        ESP_LOGW(TAG, "not the guessing game");
        return err != ESP_OK ? err : ESP_ERR_INVALID_STATE;
    }
    guess_init(s_game, s_deck, esp_random());
    s_start_us = esp_timer_get_time();
    s_phase = GUESS_MENU;
    s_pick = 0;
    int words = 0;
    for (int k = 0; k < s_deck->decks; k++) {
        words += s_deck->count[k];
    }
    ESP_LOGI(TAG, "Forehead: %d decks, %d words, %d s a round, held with the pins on the %s", s_deck->decks, words,
             s_deck->seconds, s_deck->turn == 3 ? "left" : "right");
    if (!imu_ready()) {
        ESP_LOGW(TAG, "no gyro board: it can't tell when it's tipped, so no round can start");
    }
    log_deck();
    return ESP_OK;
}

static esp_err_t draw(uint32_t now)
{
    for (int y = 0; y < GUESS_H; y += BAND_ROWS) {
        int rows = GUESS_H - y < BAND_ROWS ? GUESS_H - y : BAND_ROWS;
        guess_place_t at = guess_place(s_deck->turn, y, rows);
        guess_render(s_game, now, y, rows, s_band + at.start, at.row_step, at.x_step);
        ESP_RETURN_ON_ERROR(screen_draw(at.x, at.y, at.w, at.h, s_band), TAG, "draw");
    }
    return ESP_OK;
}

esp_err_t guess_screen_show(uint32_t *delay_ms)
{
    ESP_RETURN_ON_FALSE(s_game, ESP_ERR_INVALID_STATE, TAG, "not open");
    uint32_t now = now_ms();
    s_key = guess_key(s_game, now);
    ESP_RETURN_ON_ERROR(draw(now), TAG, "draw");
    *delay_ms = TICK_MS;
    return ESP_OK;
}

// What happened, for the website (and anyone watching the log).
static void log_changes(void)
{
    guess_t *g = s_game;
    if (g->phase == GUESS_MENU && g->pick != s_pick) {
        log_deck();
    }
    s_pick = g->pick;
    if (g->phase == s_phase) {
        return;
    }
    int len;
    const char *text;
    switch (g->phase) {
    case GUESS_COUNTDOWN:
        ESP_LOGI(TAG, "get ready");
        break;
    case GUESS_PLAY:
        if (s_phase == GUESS_COUNTDOWN) {
            ESP_LOGI(TAG, "round: %.*s, %d s", s_deck->name_len[g->pick], (const char *)s_deck->data + s_deck->name_at[g->pick],
                     s_deck->seconds);
        }
        break;
    case GUESS_GOT:
    case GUESS_PASSED:
        text = text_at(s_deck->word_at[s_deck->first[g->pick] + g->word], &len);
        ESP_LOGI(TAG, "%s %.*s (got %d, passed %d)", g->phase == GUESS_GOT ? "got" : "passed", len, text, g->got_n,
                 g->passed_n);
        break;
    case GUESS_SCORE:
        ESP_LOGI(TAG, "round over: got %d, passed %d", g->got_n, g->passed_n);
        break;
    default:
        break;
    }
    s_phase = g->phase;
}

esp_err_t guess_screen_next(uint32_t *delay_ms)
{
    ESP_RETURN_ON_FALSE(s_game, ESP_ERR_INVALID_STATE, TAG, "not open");
    uint32_t now = now_ms();
    // Between frames, so the screen's lines are quiet (imu.c). Which way it
    // faces, and how far it's tilted in its own plane, standing as it's held.
    imu_poll();
    imu_sample_t sample;
    int facing = imu_read(&sample) ? imu_facing(sample.accel) : IMU_NO_FACING;
    int tilt = 0;
    int32_t up[3];
    imu_tilt_t t;
    imu_upright(IMU_FOREHEAD, s_deck->turn, up);
    if (facing != IMU_NO_FACING && imu_tilt(sample.accel, up, s_deck->turn, &t)) {
        tilt = t.roll;
    }
    guess_tick(s_game, now, facing == IMU_NO_FACING ? GUESS_NO_FACING : facing, tilt);
    log_changes();
    uint32_t key = guess_key(s_game, now);
    if (key != s_key) {
        s_key = key;
        ESP_RETURN_ON_ERROR(draw(now), TAG, "draw");
    }
    *delay_ms = TICK_MS;
    return ESP_OK;
}
