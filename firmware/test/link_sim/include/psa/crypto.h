#pragma once
#include <stddef.h>
#include <stdint.h>
// Stand-in key exchange with the same shape as X25519: both sides get the same
// secret. Not secure: only for testing the link's steps.
typedef int32_t psa_status_t;
typedef uint32_t psa_key_id_t;
typedef struct { int unused; } psa_key_attributes_t;
#define PSA_SUCCESS 0
#define PSA_KEY_ATTRIBUTES_INIT {0}
#define PSA_KEY_TYPE_ECC_KEY_PAIR(x) 0
#define PSA_ECC_FAMILY_MONTGOMERY 0
#define PSA_KEY_USAGE_DERIVE 0
#define PSA_ALG_ECDH 0
static inline void psa_set_key_type(psa_key_attributes_t *a, int t) { (void)a; (void)t; }
static inline void psa_set_key_bits(psa_key_attributes_t *a, int b) { (void)a; (void)b; }
static inline void psa_set_key_usage_flags(psa_key_attributes_t *a, int u) { (void)a; (void)u; }
static inline void psa_set_key_algorithm(psa_key_attributes_t *a, int g) { (void)a; (void)g; }
psa_status_t psa_crypto_init(void);
psa_status_t psa_generate_key(const psa_key_attributes_t *a, psa_key_id_t *id);
psa_status_t psa_export_public_key(psa_key_id_t id, uint8_t *out, size_t size, size_t *len);
psa_status_t psa_raw_key_agreement(int alg, psa_key_id_t id, const uint8_t *peer, size_t peer_len, uint8_t *out, size_t size, size_t *len);
psa_status_t psa_destroy_key(psa_key_id_t id);
