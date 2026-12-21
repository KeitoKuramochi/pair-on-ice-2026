"""学習した A とゲームを一度に起動する（Mac・Linux・Windows）。止めるときは Ctrl+C
  Mac/Linux:  model/.venv/bin/python model/start.py
  Windows:    model\\.venv\\Scripts\\python model\\start.py
  → http://localhost:8770/
"""
import os, subprocess, sys, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
if not os.path.exists(os.path.join("model", "weights", "base_text", "config.json")):
    sys.exit(f"先に準備: {sys.executable} model/setup.py")

port = os.environ.get("A_PORT", "8771")
serve = subprocess.Popen([sys.executable, os.path.join("model", "serve.py")])
try:
    print("A を読み込み中…（初回は 1〜2 分）")
    while True:
        if serve.poll() is not None:
            sys.exit("A の起動に失敗しました（上のエラーを見てください）")
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=2)
            break
        except Exception:
            time.sleep(2)
    # 声（VOICEVOX）。動いていなければ、入っていれば起動を試み、なければ案内だけ出す（ブラウザの低い声になる）
    def vv_up():
        try:
            urllib.request.urlopen(os.environ.get("VOICEVOX_URL", "http://127.0.0.1:50021") + "/version", timeout=2)
            return True
        except Exception:
            return False
    if not vv_up():
        if sys.platform == "darwin" and os.path.exists("/Applications/VOICEVOX.app"):
            subprocess.run(["open", "-g", "-a", "VOICEVOX"])
            for _ in range(20):
                if vv_up():
                    break
                time.sleep(1.5)
        if not vv_up():
            print("【声】VOICEVOX が動いていません。実況とコーチがブラウザの声（低め）になります。\n"
                  "      https://voicevox.hiroshiba.jp/ を入れて起動してから、ページを読み込み直してください。")
    subprocess.run(["node", os.path.join("demo", "server.mjs")])
except KeyboardInterrupt:
    pass
finally:
    serve.terminate()
