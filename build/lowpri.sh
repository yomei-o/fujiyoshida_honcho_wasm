# Source from a build script: this shell (and every compiler, node or test it starts) runs at
# Idle priority on ONE core, so the laptop never goes near 100% CPU.
#   CORES=<affinity mask> (default 1)  PRIORITY=Idle|BelowNormal|Normal
PRIORITY="${PRIORITY:-Idle}"; CORES="${CORES:-1}"
if [ -r "/proc/$$/winpid" ]; then
  powershell.exe -NoProfile -Command "\$p=Get-Process -Id $(cat /proc/$$/winpid); \$p.PriorityClass='$PRIORITY'; \$p.ProcessorAffinity=[IntPtr]$CORES" >/dev/null 2>&1 || true
fi
if [ "$(uname)" = Darwin ]; then renice -n 15 $$ >/dev/null 2>&1 || true; fi
