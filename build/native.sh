#!/bin/sh
# Native builds (MSVC) of the checking tools: build/native/shot.exe and gibake.exe.
# Runs at Idle priority on one core (build/lowpri.sh).
set -e
. "$(dirname "$0")/lowpri.sh"
cd "$(dirname "$0")/.."
if [ "$(uname)" = Darwin ] || [ "$(uname)" = Linux ]; then
  # clang/gcc: same tool names as on Windows so the other scripts need no change.
  mkdir -p build/native
  F="-O2 -std=c++17 -ffast-math -Isrc -Ithird_party -pthread"
  ${CXX:-c++} $F src/scene.cpp src/render.cpp tools/shot.cpp -o build/native/shot.exe
  ${CXX:-c++} $F src/scene.cpp src/render.cpp tools/gibake.cpp -o build/native/gibake.exe
  echo "built build/native/{shot,gibake}.exe"; exit 0
fi
VS="$("/c/Program Files (x86)/Microsoft Visual Studio/Installer/vswhere.exe" -latest -products '*' -property installationPath)"
ARCH="${ARCH:-$( [ "$PROCESSOR_ARCHITECTURE" = ARM64 ] && echo arm64 || echo x64 )}"
mkdir -p build/native/gb
cat > build/native/build.bat <<BAT
@call "$VS\\VC\\Auxiliary\\Build\\vcvarsall.bat" $ARCH >nul
cl /nologo /utf-8 /O2 /EHsc /std:c++17 /fp:fast /Isrc /Ithird_party src\\scene.cpp src\\render.cpp tools\\shot.cpp /Fobuild\\native\\ /Fe:build\\native\\shot.exe || exit /b 1
cl /nologo /utf-8 /O2 /EHsc /std:c++17 /fp:fast /Isrc /Ithird_party src\\scene.cpp src\\render.cpp tools\\gibake.cpp /Fobuild\\native\\gb\\ /Fe:build\\native\\gibake.exe || exit /b 1
BAT
cmd //c build\\native\\build.bat
