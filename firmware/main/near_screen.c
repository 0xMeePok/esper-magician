// The proximity screen (media kind 6): this board's paired boards on a radar
// and in a list, drawn by near_core.c and redrawn when anything on it changes.
#include <stdlib.h>
#include <string.h>
#include "esp_check.h"
#include "esp_log.h"
#include "near.h"
#include "near_core.h"
#include "screen.h"

static const char *TAG = "near";

#define BAND_ROWS 40
#define CHECK_MS 250 // how often it looks for a change

static bool s_open;
static uint16_t *s_band;
static near_view_t s_shown;

void near_screen_close(void)
{
    free(s_band);
    s_band = NULL;
    s_open = false;
}

esp_err_t near_screen_open(const esp_partition_t *part, uint32_t offset, uint32_t length)
{
    near_screen_close();
    uint8_t payload[NEAR_PAYLOAD_BYTES];
    ESP_RETURN_ON_FALSE(length >= sizeof(payload), ESP_ERR_INVALID_SIZE, TAG, "too short");
    ESP_RETURN_ON_ERROR(esp_partition_read(part, offset, payload, sizeof(payload)), TAG, "read");
    ESP_RETURN_ON_FALSE(near_parse(payload, sizeof(payload)) == 0, ESP_ERR_INVALID_STATE, TAG, "not the proximity screen");
    s_band = malloc(BAND_ROWS * NEAR_W * sizeof(uint16_t));
    ESP_RETURN_ON_FALSE(s_band, ESP_ERR_NO_MEM, TAG, "no memory");
    s_open = true;
    return ESP_OK;
}

static esp_err_t draw(const near_view_t *v)
{
    for (int y = 0; y < NEAR_H; y += BAND_ROWS) {
        int rows = NEAR_H - y < BAND_ROWS ? NEAR_H - y : BAND_ROWS;
        near_render(v, y, rows, s_band);
        ESP_RETURN_ON_ERROR(screen_draw(0, y, NEAR_W, rows, s_band), TAG, "draw");
    }
    return ESP_OK;
}

esp_err_t near_screen_show(uint32_t *delay_ms)
{
    ESP_RETURN_ON_FALSE(s_open, ESP_ERR_INVALID_STATE, TAG, "not open");
    near_view(&s_shown);
    ESP_RETURN_ON_ERROR(draw(&s_shown), TAG, "draw");
    ESP_LOGI(TAG, "drew proximity screen %dx%d: %d paired", NEAR_W, NEAR_H, s_shown.count);
    *delay_ms = CHECK_MS;
    return ESP_OK;
}

esp_err_t near_screen_next(uint32_t *delay_ms)
{
    ESP_RETURN_ON_FALSE(s_open, ESP_ERR_INVALID_STATE, TAG, "not open");
    near_view_t v;
    near_view(&v);
    if (memcmp(&v, &s_shown, sizeof(v)) != 0) {
        s_shown = v;
        ESP_RETURN_ON_ERROR(draw(&s_shown), TAG, "draw");
    }
    *delay_ms = CHECK_MS;
    return ESP_OK;
}
