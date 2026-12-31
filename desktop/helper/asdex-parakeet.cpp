// Speech recognition with a ggml Parakeet model, for Wigwag: asdex-parakeet <model> [threads]
// Loads the model once and says {"ready":true,...}. Then each recording comes in on standard input as "PCM1", the number of samples (32 bits, little
// endian) and the samples (32 bit floats, 16 kHz, one channel), and one line of JSON goes out for it. It ends when its input does.
// Links against the Parakeet code of vice's fork of whisper.cpp (https://github.com/mmp/whisper.cpp, MIT licence).
#include <parakeet.h>
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <algorithm>
#include <exception>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#include <windows.h>
#endif
static std::string esc(const std::string &s) { std::string o; char b[8]; for (unsigned char c : s) { if (c == '"' || c == '\\') { o += '\\'; o += (char)c; } else if (c < 32) { snprintf(b, sizeof b, "\\u%04x", c); o += b; } else o += (char)c; } return o; }
static double now() { return std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now().time_since_epoch()).count(); }
static void quiet(enum ggml_log_level, const char *, void *) {}
static bool get(void *p, size_t n) { return fread(p, 1, n, stdin) == n; }
static std::string hear(parakeet_context *ctx, const std::vector<float> &x, int threads) {
    parakeet_full_params p = parakeet_full_default_params(PARAKEET_SAMPLING_GREEDY); p.n_threads = threads;
    if (parakeet_full(ctx, p, x.data(), (int)x.size()) != 0) throw std::runtime_error("inference failed");
    std::string t; for (int i = 0; i < parakeet_full_n_segments(ctx); i++) { if (i) t += ' '; t += parakeet_full_get_segment_text(ctx, i); } return t;
}
#if (defined(__x86_64__) || defined(_M_X64)) && defined(__GNUC__)
#include <cpuid.h>
static bool modern() {      // AVX2, FMA, F16C and BMI2, and a system that saves their registers: asked of the processor itself
    unsigned a, b, c, d; if (!__get_cpuid(1, &a, &b, &c, &d)) return false; const bool one = (c >> 12 & 1) && (c >> 27 & 1) && (c >> 28 & 1) && (c >> 29 & 1); if (!one) return false;
    unsigned lo, hi; __asm__ volatile("xgetbv" : "=a"(lo), "=d"(hi) : "c"(0)); if ((lo & 6) != 6) return false;
    return __get_cpuid_count(7, 0, &a, &b, &c, &d) && (b >> 5 & 1) && (b >> 8 & 1);
}
#endif
static size_t mread(void *f, void *to, size_t n) { return fread(to, 1, n, (FILE *)f); }
static bool meof(void *f) { return feof((FILE *)f) != 0; }
static void mclose(void *f) { fclose((FILE *)f); }
static int run(FILE *model, int threads) {
    if (!model) { printf("{\"ready\":false,\"error\":\"the model file could not be opened\"}\n"); return 1; }
#if (defined(__x86_64__) || defined(_M_X64)) && defined(__GNUC__)
    if (!modern()) { printf("{\"ready\":false,\"error\":\"this processor is too old for it (it needs AVX2)\"}\n"); return 3; }
#endif
    if (threads < 1) threads = (int)std::max(1u, std::thread::hardware_concurrency());
    const double t0 = now(); parakeet_log_set(quiet, nullptr); parakeet_context *ctx = nullptr;
    try { parakeet_context_params c = parakeet_context_default_params(); c.use_gpu = false; parakeet_model_loader L = {model, mread, meof, mclose}; ctx = parakeet_init_with_params(&L, c); if (ctx) hear(ctx, std::vector<float>(16000, 0.f), threads); }      // run once: the first run is slow
    catch (const std::exception &e) { printf("{\"ready\":false,\"error\":\"%s\"}\n", esc(e.what()).c_str()); return 1; }
    if (!ctx) { printf("{\"ready\":false,\"error\":\"the model did not load\"}\n"); return 1; }
    printf("{\"ready\":true,\"loadMs\":%.0f,\"threads\":%d,\"system\":\"%s\"}\n", now() - t0, threads, esc(parakeet_print_system_info()).c_str());
    char tag[4]; uint32_t n;
    while (get(tag, 4) && get(&n, 4)) {
        if (memcmp(tag, "PCM1", 4) != 0 || n > 16000u * 120) { printf("{\"ok\":false,\"error\":\"bad request\"}\n"); return 2; }
        std::vector<float> x(n); if (n && !get(x.data(), n * sizeof(float))) break; const double t = now();
        try { const std::string s = n ? hear(ctx, x, threads) : ""; printf("{\"ok\":true,\"text\":\"%s\",\"ms\":%.0f}\n", esc(s).c_str(), now() - t); }
        catch (const std::exception &e) { printf("{\"ok\":false,\"error\":\"%s\"}\n", esc(e.what()).c_str()); }
    }
    parakeet_free(ctx); return 0;
}
#ifdef _WIN32
int wmain(int argc, wchar_t **argv) {      // the model's path may have letters outside the system's code page
    _setmode(_fileno(stdin), _O_BINARY); _setmode(_fileno(stdout), _O_BINARY); setvbuf(stdout, nullptr, _IONBF, 0);
    if (argc < 2) { printf("{\"ready\":false,\"error\":\"usage: asdex-parakeet <model> [threads]\"}\n"); return 2; }
    return run(_wfopen(argv[1], L"rb"), argc > 2 ? _wtoi(argv[2]) : 0);
}
#else
int main(int argc, char **argv) {
    setvbuf(stdout, nullptr, _IONBF, 0); if (argc < 2) { printf("{\"ready\":false,\"error\":\"usage: asdex-parakeet <model> [threads]\"}\n"); return 2; }
    return run(fopen(argv[1], "rb"), argc > 2 ? atoi(argv[2]) : 0);
}
#endif
