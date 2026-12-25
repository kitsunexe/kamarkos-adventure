#!/bin/bash
# Runs inside the emulator job: the edition for Google Play, installed from its app bundle.
set -eu
mkdir -p test-out
APP=io.github.kitsunexe.kamarkos
HAVE=$(jq -r .version game/version.json)
shot() { adb exec-out screencap -p > test-out/$1.png; }
begin() { adb logcat -c; adb shell am start -W -n $APP/.MainActivity; for _ in $(seq 45); do adb logcat -d -s Kamarkos AndroidRuntime > test-out/$1.log; grep -q "start game $HAVE" test-out/$1.log && return 0; sleep 2; done; cat test-out/$1.log; echo 'the game does not start'; exit 1; }
windows() { adb shell dumpsys window windows | grep -cE "^ *Window #.*$APP/"; } # 2 while the note is open
screen() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null; adb pull /sdcard/ui.xml test-out/$1.xml >/dev/null; }
picture() { command -v convert >/dev/null || sudo apt-get install -y -qq imagemagick >/dev/null 2>&1; convert "$@" -resize 760x -append -quality 60 test-out/all.jpg && echo "PICTURE $(base64 -w0 test-out/all.jpg)"; }
why() { [ $? = 0 ] && return; echo '--- failed'; cat test-out/*.xml || true; echo; picture test-out/play-*.png; adb shell dumpsys activity exit-info $APP | head -40; adb logcat -d -b crash | tail -40; adb logcat -d | grep -iE 'kamarkos|webview' | tail -60; }
trap why EXIT
adb shell pm disable-user --user 0 com.google.android.gms; timeout 90 adb shell am wait-for-broadcast-idle >/dev/null || true
adb shell settings put secure immersive_mode_confirmations confirmed # Android's own note about full screen
adb install /tmp/play/universal.apk
adb shell dumpsys package $APP > test-out/package.txt
! grep -q 'android.permission.INTERNET' test-out/package.txt || { echo 'it may go online'; exit 1; }
begin play-first; sleep 12; shot play-first; screen first
[ "$(windows)" = 2 ] && grep -qi 'privacy policy' test-out/first.xml || { echo 'no privacy policy at the first start'; exit 1; }
read -r x y < <(node -e "const m = require('fs').readFileSync('test-out/first.xml', 'utf8').match(/text=.play.[^>]*bounds=.\[(\d+),(\d+)\]\[(\d+),(\d+)\]/i).slice(1).map(Number); console.log((m[0] + m[2]) >> 1, (m[1] + m[3]) >> 1)")
adb shell input tap $x $y; sleep 3; shot play-title
adb shell dumpsys shortcut > test-out/shortcut.txt; grep -q 'dat=https://github.com' test-out/shortcut.txt || { grep -A20 $APP test-out/shortcut.txt | head -60; echo 'no shortcut to the privacy policy'; exit 1; }
node tests/android-page.mjs
sleep 4; adb shell am force-stop com.google.android.documentsui || true
adb shell am force-stop $APP
begin play-again; sleep 10; shot play-again
[ "$(windows)" = 1 ] || { windows; echo 'the note comes again'; exit 1; }
node tests/android-page.mjs saved
! grep -h 'E Kamarkos\|FATAL' test-out/play-*.log
picture test-out/play-first.png test-out/play-title.png test-out/play-again.png
