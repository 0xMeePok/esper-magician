#pragma once
#include "FreeRTOS.h"
typedef void (*TaskFunction_t)(void *);
BaseType_t xTaskCreate(TaskFunction_t fn, const char *name, uint32_t stack, void *arg, int prio, void *handle);
void vTaskDelay(TickType_t ticks);
TickType_t xTaskGetTickCount(void);
