asdex-parakeet runs vice's recognition model for the app (desktop/app/parakeet.js starts it). The programs are in desktop/app/bin.
asdex-parakeet.cpp is the source of the Windows one. The two for the Mac came with the project and take the same input.

To build it: vice's fork of whisper.cpp (https://github.com/mmp/whisper.cpp, commit 5c45adb0b0a8c347ff81200728787c99aad8955b), CMake and Zig
0.17.1 (pip install ziglang), with "zig cc -target x86_64-windows-gnu" and "zig c++ -target x86_64-windows-gnu" as the compilers:
  cmake -S whisper.cpp -B b -DCMAKE_SYSTEM_NAME=Windows -DCMAKE_SYSTEM_PROCESSOR=x86_64 -DBUILD_SHARED_LIBS=OFF -DGGML_OPENMP=OFF
    -DGGML_NATIVE=OFF -DGGML_SSE42=ON -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON -DGGML_BMI2=ON
    -DWHISPER_BUILD_EXAMPLES=OFF -DWHISPER_BUILD_TESTS=OFF -DCMAKE_BUILD_TYPE=Release
  cmake --build b --target parakeet
  zig c++ -target x86_64-windows-gnu -O2 -std=c++17 -municode -Iwhisper.cpp/include -Iwhisper.cpp/ggml/include asdex-parakeet.cpp
    libparakeet.a ggml.a ggml-cpu.a ggml-base.a -s -o asdex-parakeet-win32-x64.exe
