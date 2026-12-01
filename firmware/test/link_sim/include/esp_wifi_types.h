#pragma once
#include <stdint.h>
typedef struct { uint8_t ssid[33]; int8_t rssi; } wifi_ap_record_t;
typedef struct { signed rssi : 8; } wifi_pkt_rx_ctrl_t;
typedef int wifi_tx_info_t;
