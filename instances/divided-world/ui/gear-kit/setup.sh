#!/bin/sh
# Makes the Blender environment the gear kit and the rig run in, in a directory outside the repository:
#
#     sh instances/divided-world/ui/gear-kit/setup.sh <directory>
#
# It installs Mesa's EGL if headless Eevee would not find it and the shell is root, makes a venv in <directory>,
# installs bpy 5.3.0 with pillow and numpy into it, and prints the venv's python as its last line. Everything else it
# says goes to stderr, so `py=$(sh setup.sh <directory> | tail -n 1)` works.
set -eu

die() {
  echo "setup.sh: $1" >&2
  exit 1
}

[ "$#" -eq 1 ] && [ -n "$1" ] || die 'usage: sh setup.sh <directory outside the repository>'

here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(git -C "$here" rev-parse --show-toplevel 2>/dev/null) || repo=$(cd "$here/../../../.." && pwd -P)
repo=$(realpath -m -- "$repo")
# -m follows the symlinks of the part that exists and keeps the rest, so a path not yet made is judged by where it lands.
target=$(realpath -m -- "$1")
case "$target/" in
  "$repo/"*) die "$target is inside the repository ($repo); a venv goes outside it" ;;
esac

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

python3 -m venv "$target" >&2
"$target/bin/pip" install -q bpy==5.3.0 pillow numpy >&2
echo "$target/bin/python"
