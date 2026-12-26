#!/bin/sh
set -eu
cd "$(dirname "$0")"
p=usr/palm
id=com.roomremote.alpine
mkdir -p build/DEBIAN build/$p/applications/$id build/$p/packages/$id
cp app/* build/$p/applications/$id/
python3 pack-startup.py build/$p/applications/$id
printf '{"id":"%s","version":"2.5.0","app":"%s","vendor":"Room Remote","loc_name":"Alpine"}\n' "$id" "$id" > build/$p/packages/$id/packageinfo.json
cat > build/DEBIAN/control <<CTRL
Package: $id
Version: 2.5.0
Architecture: all
Maintainer: Room Remote <local@localhost>
Description: Alpine living room launcher
webOS-Package-Format-Version: 2
CTRL
dpkg-deb --root-owner-group -Zgzip -z3 --build build Alpine.ipk
