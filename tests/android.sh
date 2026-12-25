#!/bin/bash
# Runs inside the emulator job: the finished app starts, and an old one updates itself from GitHub.
set -eu
mkdir -p test-out
APP=io.github.kitsunexe.kamarkos
LIVE=$(curl -sSf --retry 6 --retry-all-errors --retry-delay 5 https://raw.githubusercontent.com/kitsunexe/kamarkos-adventure/main/game/version.json | jq -r .version)
begin() { adb logcat -c; adb shell am start -W -n $APP/.MainActivity; }
wait_for() { for _ in $(seq 45); do adb logcat -d -s Kamarkos AndroidRuntime > test-out/$2.log; grep -q "$1" test-out/$2.log && return 0; sleep 2; done; cat test-out/$2.log; echo "missing: $1"; exit 1; }
shot() { adb exec-out screencap -p > test-out/$1.png; }

# On a slow emulator Android reports an uninstall only after the next install, and then restarts or closes the new app.
settle() { timeout 90 adb shell am wait-for-broadcast-idle >/dev/null || echo 'broadcasts are still running'; }

# over the first public app: works only while key and version code fit
curl -sSLf --retry 6 --retry-all-errors --retry-delay 5 -o /tmp/first.apk https://github.com/kitsunexe/kamarkos-adventure/releases/download/v1.0.0/KamarkosAdventure.apk
# why the app is gone, if it is
why() { [ $? = 0 ] && return; echo '--- failed'; adb shell dumpsys activity exit-info $APP | head -40; adb logcat -d -b crash | tail -40; adb logcat -d | grep -iE 'kamarkos|lowmemory|am_kill|am_proc_died|webview' | tail -60; }
trap why EXIT
# Google's services restart in a fresh emulator, and Android then closes every app that read a font from them. The game needs none of them.
adb shell pm disable-user --user 0 com.google.android.gms; settle
adb install /tmp/first.apk
adb install -r release/KamarkosAdventure.apk
begin; wait_for 'start game' finished; sleep 15; shot finished
adb shell input keyevent 4; sleep 1; shot back
adb uninstall $APP; settle

adb install android/app/build/outputs/apk/github/debug/app-github-debug.apk; settle
begin; wait_for "start game $LIVE" update; sleep 12; shot update
node tests/android-page.mjs
sleep 4; shot save; adb shell dumpsys activity activities > test-out/activities.txt
grep -q 'documentsui' test-out/activities.txt || { echo 'no save dialog'; exit 1; }
adb shell am force-stop com.google.android.documentsui || true
adb shell svc wifi disable; adb shell svc data disable; sleep 3
adb shell am force-stop $APP
begin; wait_for "start game $LIVE" offline; sleep 10; shot offline
node tests/android-page.mjs saved
# the widget: takes the numbers when the game goes to the background, shows them, and a tap brings the game back
top() { adb shell dumpsys activity activities | grep -m1 -E 'topResumedActivity|ResumedActivity'; }
adb shell input keyevent 3; sleep 3
adb shell appwidget grantbind --package $APP --user 0
adb shell am start -W -n $APP/.WidgetTest; sleep 5; shot widget
adb shell uiautomator dump /sdcard/ui.xml; adb pull /sdcard/ui.xml test-out/widget.xml
grep -q '12:34' test-out/widget.xml || { echo 'no record in the widget'; exit 1; }
read -r x y < <(node -e "const m = require('fs').readFileSync('test-out/widget.xml', 'utf8').match(/12:34[^>]*bounds=.\[(\d+),(\d+)\]\[(\d+),(\d+)\]/).slice(1).map(Number); console.log((m[0] + m[2]) >> 1, m[1] - 60)")
adb shell input tap $x $y; sleep 5
top | grep -q MainActivity || { top; echo 'the widget does not start the game'; exit 1; }
! grep -h 'E Kamarkos\|FATAL' test-out/*.log
# small pictures in the log, for a look without downloading anything
sudo apt-get install -y -qq imagemagick >/dev/null 2>&1 || true
convert test-out/finished.png test-out/back.png test-out/save.png test-out/offline.png test-out/widget.png -resize 760x -append -quality 60 test-out/all.jpg && echo "PICTURE $(base64 -w0 test-out/all.jpg)"
