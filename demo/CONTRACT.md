# デモ版の約束ごと（全エージェント共通）

ブラウザだけで動くペアスケートのゲーム。ビルド不要、ES Modules、`python3 -m http.server 8000` で `http://localhost:8000/` を開いて遊ぶ。

## 絶対の決まり
- **実在の選手の名前・顔・写真は使わない**（選手の愛称も画面に出さない）。スケーターはオリジナル。プレイヤーの顔だけを自分のキャラに貼る。
- 外部 CDN を使わない。three.js は `./vendor/three/three.module.js`（importmap で `three`）、アドオンは `three/addons/...`（`./vendor/three/addons/` に postprocessing, shaders, environments, utils, geometries, objects がある）。three r187。
- 画面の文字は日本語。爽快感・テンポ重視、もっさりさせない。
- 音は `sounds/` の実録音（出典は `sounds/CREDITS.md`）。BGM もファイルが無いときだけ Web Audio 生成で代用。

## 流れ
起動 → 写真を撮る → スケーターになる（役を選ぶ）→ 演技構成をつくる（7 要素）→ 実演（タイミング・スタミナ・確率で成功/失敗）→ 点数発表 → 学びのフェーズ → もう一度

## ファイルと担当
| ファイル | 担当 | 役割 |
|---|---|---|
| `index.html`, `style.css`, `main.js`, `youcam.js` | A | 画面の流れ、カメラ、構成づくり UI、実演中の UI（タイミングリング・スタミナ・得点）、結果・学び画面 |
| `scene.js` | B | three.js の 3D（リンク・飾り・スケーター 2 人・演技アニメ・カメラ・演出） |
| `data.js`, `game.js`, `audio.js` | C | 要素データ、判定・採点・講評・学び、効果音と BGM |

## 公開する関数（この名前と形を必ず守る）

### data.js
```js
export const ELEMENTS = [ // 12 個前後
  { id:'3Tw3', name:'トリプルツイスト', type:'twist', bv:5.80, rate:0.80, stamina:14, desc:'女性を投げ上げ空中で3回転' },
  // type は 'jump'|'throw'|'twist'|'lift'|'spin'|'deathspiral'|'step' のどれか
  // rate = 万全のときの成功率(0-1)、stamina = 消費(0-100 の満タンから引く)
];
export const PROGRAM_SIZE = 7;
export const PCS_FACTOR = 1.33;
```

### game.js
```js
export function judgeTiming(errorMs) // → { grade:'perfect'|'great'|'good'|'miss', goeBonus:number(-2..+2) }
export function resolveElement(el, { grade, stamina, rng=Math.random })
  // → { success:boolean, fall:boolean, goe:int(-5..+5), bv, goeScore, total, staminaAfter }
export function computeScores(log)
  // log = { elements:[{el, result}], beatErrorsMs:number[], stops:int }
  // → { rows:[{id,name,bv,goe,goeScore,total,fall}], tes, pcs:{ss,co,pr,sum,factor,total}, deductions, total }
export function commentary(scores, log) // → string[] 3〜5 文、ジャッジ/解説の口調（後で Adaption の学習モデルに差し替える前提の関数）
export function lessonsFor(scores, log) // → [{ elementId, title, steps:string[] }] 初心者向け、苦手だった要素から
```

### audio.js
```js
export async function initAudio()      // ユーザー操作の中で呼ぶ。ファイルを読み込む
export function play(name)             // 'jump'|'land'|'fall'|'spin'|'applause'|'applause_long'|'cheer'|'gasp'|'perfect'|'good'|'miss'|'click'|'select'|'move'|'shutter'|'fanfare'|'tick'
export function startGlide(); export function stopGlide()   // 滑走音のループ
export function startBGM(bpm=96)       // sounds/bgm.ogg(mp3) の実録音ワルツ（約185BPM・3拍子・拍の表 bgm.json）。無いときだけ Web Audio 生成のワルツ（bpm 引数はそのとき用）
export function stopBGM()
export function beatInfo()             // → { bpm, beatSec, nextBeatTime(秒, performance.now()/1000 基準), beatIndex }
export function setMuted(bool)
```

### scene.js
```js
export function createScene(canvas) // → api
api.setFace(imageOrCanvas)          // プレイヤー側の顔に貼る
api.setRole('lifter'|'flyer')      // プレイヤーが持ち上げる側か、跳ぶ側か
api.setMode('title'|'select'|'perform'|'result')  // カメラと演出のプリセット
api.playElement(type, { success, fall }) // → Promise（約 2〜3.5 秒の演技アニメ、終わったら resolve）
api.glide(seconds)                  // → Promise 2 人が並んで滑る（要素の間）
api.celebrate()                     // 紙吹雪・ライト
api.dispose()
```
- 描画ループと画面サイズ変更は scene.js の中で持つ。

## 音のファイル（sounds/）
glide.ogg（ループ）, bgm.ogg/bgm.mp3/bgm.json, gasp.mp3, applause_long.mp3, select.mp3, jump_1..3.mp3, land_1..3.mp3, spin.mp3, fall.mp3, applause.mp3, cheer.mp3, perfect.mp3, good.mp3, miss.mp3, click.mp3, move.mp3, shutter.mp3, fanfare.mp3, tick.mp3

## 実演の 1 要素の流れ（main.js が回す）
1. `scene.glide(1.5)` の間、拍に合わせてビートマーカーが流れ、タップでずれ(ms)を `beatErrorsMs` に記録（表現の点）
2. 要素名を出し、縮むリングが的に重なる瞬間にタップ（Space / クリック / タッチ）→ `judgeTiming`
3. `resolveElement` → 効果音 → `scene.playElement(type, result)` → 得点がポップ
4. スタミナを減らす。0 に近いほど失敗しやすい（game.js 側で）
