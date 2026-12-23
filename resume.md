# 引き継ぎメモ（2026-12-23 時点）

富士吉田 本町通りの WASM（CPU ソフトウェアラスタライザ、Canvas2D 出力、WebGL なし）。
目標は「本物の写真のように美しく」。オーナーの評価は「かなりリアル」まで来ていて、今は細部を写真に寄せる段階。

## 現在の状態

2026-12-23 にやったこと（古い順）:
- ちらつき対策（姉妹リポジトリから移植）: TAA の履歴を画素の中心から取る、静止中は履歴を捨てず最大 31/32 で平均、
  走る車の影の画素だけは近傍で挟む。スレッドプールの競合修正。ラスタライズの平面を倍精度で（予防）。
- 望遠の最初の画面で呼吸の揺れが大きすぎたので、静止時の揺れを (画角/70)^2 倍に。
- 昼の富士山: 等高線状の横縞（5 m DEM の段差）を、等高線方向の曲率だけで谷・尾根を判定して解消。
  雪は放射状の細い筋、東面に日・西面が青い影。続けて下半分を青灰に落ち着かせた（2 回）。
- 昼の道路を暖かい中間の灰色に、昼の日陰を少し明るく暖かく。
- アーケードの白い提灯を小さく・少なく・軒の下へ（2 回）。最初の視点の右の家並みを 2 階建てまでに、
  濃い色の張り出し看板（架空の屋号）を 55 m 先に。
- 建物を 2 階建て中心に（左側に空と富士山の左裾が見えるように）。
- 富士山の雪の冠を約 3,000 m まで広く。冠より下は静かな青灰。
- 昼の空: 雲なし（CLOUDS=0）、淡い冬の青。
- 車線の中央に暗い帯、昼の道路をもう一段暗く。電線を大きくたるませ、電柱を少し暗く。
- 壁の茶色み（コンクリート素材の黄土色＋暖色の日陰）を抜いて明るいクリーム・淡い灰色に。
- 望遠ではレンズのたる型歪みと色ずれを (画角/70)^2 倍に（電線の赤・青の縁が消え、絵がくっきり）。

富士山の大きさは写真と一致を確認済み（空との境の線を重ねて、山頂の高さと裾の位置が 10 px 以内）。
DEM は 1:1、画角 16.5°（写真の縦横比）/ ページは 16:9 で 20.5°。

ちらつきの数値（最初の視点、粒状ノイズなし、フレーム間差の平均）: 静止 4.07 → 0.29、ページと同じ揺れあり 3.80 → 0.48。

## 参照写真

ファイルは `.cache/ref/`（gitignore 済み。git にも docs にも入れない）。出典は `.cache/ref/SOURCES.txt` にも同じ内容。

- `c_day.jpg` 「Honcho Street with Mount Fuji in the daytime, Fujiyoshida, 2016」DimiTalen, **CC0**
  https://commons.wikimedia.org/wiki/File:Honcho_Street_with_Mount_Fuji_in_the_daytime,_Fujiyoshida,_2016.jpg
- `c_dusk.jpg` 「Honcho Street with Mount Fuji in the evening, Fujiyoshida, 2016」DimiTalen, **CC0**
  https://commons.wikimedia.org/wiki/File:Honcho_Street_with_Mount_Fuji_in_the_evening,_Fujiyoshida,_2016.jpg
  （2 枚とも広角で富士山は雲の中。街並み・光・色の参考）
- `c_hikawa.jpg` 「山梨街頭-日川時計店 - Flickr - 迷惘的人生」**CC BY-SA 2.0**
  https://commons.wikimedia.org/wiki/File:%E5%B1%B1%E6%A2%A8%E8%A1%97%E9%A0%AD-%E6%97%A5%E5%B7%9D%E6%99%82%E8%A8%88%E5%BA%97_-_Flickr_-_%E8%BF%B7%E6%83%98%E7%9A%84%E4%BA%BA%E7%94%9F.jpg
- `r4.jpg`: 望遠で富士山が通りの先を埋める定番の構図。最初の視点の比較に使っている主な参照。
  **出所・ライセンス不明**（2026-12-22 のセッションで取得、記録なし）。作業用のみ、公開しない。
- リンクのみ（ダウンロードしていない）: https://hiddenjapan-gems.com/honmachi-2chome-fuji-photo-spot/ ,
  https://fujiyoshida.net/en/see-and-do/410 , https://www.locationscout.net/japan/50017-street-with-view-on-mount-fuji-fujiyoshida
- 自宅の機械では `.cache/ref` が無いので、上の Commons から取り直す（1280px サムネイルで十分）。

## 道具

- ビルド: `EMSDK=/Users/otani.yomei/claude/emsdk sh build/web.sh`（docs/ を全部）。エンジンだけなら `build/wasm.sh`。
- ジオメトリや材質を変えたら `sh build/gi.sh`（約 1 分。.cache/scene.bin も作り直す）。
- 富士山のテクスチャ: `cd bake && node fujidem.mjs ../.cache/dem`（約 5 分。GSI DEM のタイルが .cache/dem と .cache/dem5 に必要）。
- 確認: `cd bake && CHROME=~/Library/Caches/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-mac-arm64/chrome-headless-shell node check.mjs`
  （pageerror 0 件を確認。システムの Chrome は使わない）。
- ネイティブの撮影: `sh build/native.sh` の後 `build/native/shot.exe .cache/scene.bin docs out.png x z yaw pitch W H`
  - 最初の視点: `1.2 590 -0.0035 0.104`、写真の縦横比なら `KC_HFOV=16.5` で 1280x911。昼は `KC_DAY=1`（空文字でも昼になるので夕方は unset）。
  - `FRAMES=n`（続けて n 枚書き出し、ちらつき比較）、`SWAY=fps`（ページと同じ揺れ）、`KC_NOTAA=1`、`KC_NOPOST=1`。
- `.cache/cmp2.sh 名前`: 昼と夕方の最初の視点を参照写真と横に並べる（出力先はスクリプト内の O= を書き換える）。

## 残り（優先順）

1. **富士山の左の肩**: 写真より少し凸に張り出して見える（輪郭を重ねると山頂の左 100〜150 px で
   20 px ほど高い）。撮影地点の位置（本町二丁目付近）か向きの 0.5° の回転を見直すと合うかもしれない
   （bake/fujidem.mjs の O と turn）。
2. **右手前と左の家並みの作り込み**: 写真は右に赤白の日よけと大きな張り出し看板、左は低い家並みに
   縞の日よけが遠くまで続き、窓・看板・設備が細かい。こちらは箱の側面が大きく平ら。
   窓の並び（上の階の正面パネル）を斜めから見たときのモアレも、歩くとちらつく可能性がある。
3. 白い提灯: まだ目立つという指摘があれば、さらに減らす／もっと軒の奥へ。
4. 電柱の機器（変圧器、腕金の碍子、太いケーブルの束の垂れ）を写真並みに。
5. 夕方: CC0 の夕方写真と比べると、写真は道路がもっと暗く、街灯の明かりが主役。
6. 遠くの道路はまだやや明るい（自動露出が道路で決まるため、アスファルトを暗くしても戻る）。
   露出の測り方（富士山以外の平均）を見直す手もある。

## 注意

- 人は出さない。実在のロゴ・店名は使わない。
- クレジット（国土地理院、Poly Haven、Sketchfab の車 CC BY 4.0）は README とページに残す。
- コミットメッセージは日本語、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。force push しない。
