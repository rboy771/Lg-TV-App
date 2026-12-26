#!/bin/sh
set -eu
cd "$(dirname "$0")"
d=$(mktemp -d)
mkdir "$d/profile"
cp ../app/* mock.js fastfocus.js "$d/"
cd "$d"
sed 's@<script src="early.js">@<script src="mock.js"></script><script src="early.js">@;s@</body>@<script src="fastfocus.js"></script></body>@' index.html > fastfocus.html
firefox --headless --no-remote --profile "$d/profile" --window-size 1080,230 --screenshot "$d/focus-result.png" "file://$d/fastfocus.html"
echo "$d/focus-result.png"
