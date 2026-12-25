// Talks to the page inside the debug app: is it running, does a save survive, does "save as file" reach Android?
import { execSync } from 'node:child_process';
const pid = execSync('adb shell pidof io.github.kitsunexe.kamarkos').toString().trim();
execSync(`adb forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
const [tab] = await (await fetch('http://127.0.0.1:9333/json')).json();
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const js = (expression) => new Promise((r) => {
  const n = ++id;
  ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id == n) r(d.result.result.value); });
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression, returnByValue: true, userGesture: true } }));
});
const s = await js('({ state: st, title: document.title, w: innerWidth, h: innerHeight, dpr: devicePixelRatio, save: localStorage.getItem("test"), secure: isSecureContext, pads: !!navigator.getGamepads() })');
console.log(s);
if (!['start', 'title'].includes(s.state) || !s.secure) throw new Error('the game is not running');
if (process.argv[2] == 'saved') { if (s.save != 'kept') throw new Error('the save is lost'); await js('sv.st.runs = 3; sv.st.wins = 1; best = 754; 0'); }
else await js(`localStorage.setItem('test', 'kept'); { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['hello'], { type: 'text/plain' })); a.download = 'x.txt'; a.click(); }`);
process.exit(0);
