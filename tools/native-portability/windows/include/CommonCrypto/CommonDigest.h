#pragma once
#include <windows.h>
#include <bcrypt.h>
#include <cstdlib>

using CC_LONG = ULONG;
constexpr unsigned CC_SHA256_DIGEST_LENGTH = 32;

// Adapter for the shared layout code; fail closed if CNG cannot hash.
inline unsigned char* CC_SHA256(const void* data, CC_LONG size, unsigned char* output) {
    BCRYPT_ALG_HANDLE algorithm = nullptr;
    if (BCryptOpenAlgorithmProvider(&algorithm, BCRYPT_SHA256_ALGORITHM, nullptr, 0) < 0)
        std::exit(5);
    const auto status = BCryptHash(algorithm, nullptr, 0,
        reinterpret_cast<PUCHAR>(const_cast<void*>(data)), size, output, CC_SHA256_DIGEST_LENGTH);
    BCryptCloseAlgorithmProvider(algorithm, 0);
    if (status < 0) std::exit(5);
    return output;
}
