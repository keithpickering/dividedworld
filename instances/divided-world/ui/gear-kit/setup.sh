#!/bin/sh
# Makes the Blender environment the gear kit and the rig run in, in a directory outside the repository:
#
#     sh instances/divided-world/ui/gear-kit/setup.sh <directory>
#
# bpy 5.3.0 is built for Python 3.13 alone: it uses python3 if that is 3.13, else python3.13.
# It installs Mesa's EGL if headless Eevee would not find it and the shell is root, makes a venv in <directory>,
# installs bpy 5.3.0 with pillow and numpy into it, and prints the venv's python as its last line. Everything else it
# says goes to stderr, so `py=$(sh setup.sh <directory> | tail -n 1)` works.
set -eu

die() {
  echo "setup.sh: $1" >&2
  exit 1
}

if [ "$#" -ne 1 ] || [ -z "$1" ]; then
  die 'usage: sh setup.sh <directory outside the repository>'
fi

here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(git -C "$here" rev-parse --show-toplevel 2>/dev/null) || repo=$(cd "$here/../../../.." && pwd -P)
repo=$(realpath -m -- "$repo")
# -m follows the symlinks of the part that exists and keeps the rest, so a path not yet made is judged by where it lands.
target=$(realpath -m -- "$1")
case "$target/" in
  "$repo/"*) die "$target is inside the repository ($repo); a venv goes outside it" ;;
esac

python=
for name in python3 python3.13; do
  if "$name" -c 'import sys; raise SystemExit(sys.version_info[:2] != (3, 13))' 2>/dev/null; then
    python=$name
    break
  fi
done
[ -n "$python" ] || die 'bpy 5.3.0 needs Python 3.13, and neither python3 nor python3.13 here is one; install it'

if ! { ldconfig -p | grep -q 'libEGL\.so\.1' && ldconfig -p | grep -q 'libEGL_mesa\.so'; }; then
  if [ "$(id -u)" -eq 0 ]; then
    {
      apt-get update
      DEBIAN_FRONTEND=noninteractive apt-get install -y libegl1 libegl-mesa0 libgl1-mesa-dri libgbm1
    } >&2
  else
    echo "setup.sh: Mesa's EGL is missing and this shell is not root; as root, run:" >&2
    echo '  apt-get install -y libegl1 libegl-mesa0 libgl1-mesa-dri libgbm1' >&2
  fi
fi

"$python" -m venv "$target" >&2
"$target/bin/pip" install -q bpy==5.3.0 pillow numpy >&2
echo "$target/bin/python"
