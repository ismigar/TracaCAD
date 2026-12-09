#ifndef TRACACAD_LINUX_COMMON_DIGEST_H
#define TRACACAD_LINUX_COMMON_DIGEST_H

// Narrow compatibility for the one CommonCrypto call made by layout_views.cpp.
// Resolved to the operating system's OpenSSL libcrypto on Linux.
#include <cstdint>
#include <openssl/sha.h>

using CC_LONG = std::uint32_t;
constexpr auto CC_SHA256_DIGEST_LENGTH = SHA256_DIGEST_LENGTH;

inline unsigned char* CC_SHA256(const void* data, CC_LONG size, unsigned char* out) {
    return SHA256(static_cast<const unsigned char*>(data), size, out);
}
#endif
