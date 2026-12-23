# 引き継ぎメモ（2026-12-23 夜 時点）

**状態: ほぼ完成**（オーナーが完成扱いを検討中。下の「残り」は任意の仕上げ）。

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

2026-12-23 夜（2e46e4c）:
- 建物の側面（妻壁）に側面用の外装を 4 種類（モルタル＋小窓・換気フード、小口タイル＋窓の列、波板＋錆、横羽目板）。
  本町通りの建物・空き地の奥の家・横丁の建物の裏と両端に貼った。手前の建物より高く出た側面には室外機（架台・配管カバー）、
  竪樋、メーター、ときどき架空の看板。追加分は scene/shops.js の別の乱数 rnd2() で作り、通りの並び（rnd()）は変えていない。
- **バグ修正**: 1 階の店先（ガラスの店内・シャッターなど）が建物本体の箱に 0.4 m 埋もれて見えていなかった
  （1 階が平らなコンクリートの壁に見えていた）。本体を 1 階だけ店先の面まで下げた。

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

## 残り（任意の仕上げ、優先順）

1. 夕方: CC0 の夕方写真は道路がもっと暗く、街灯と灯った看板・店先が主役。今の夕方はまだ空と富士山が明るい
   （店先が見えるようになったので、店の明かりは前より効くはず）。
2. 遠くの道路がやや明るい: 自動露出が道路で決まる。遠くの道路を測光から外すか、重みを下げる。
3. 富士山の左の肩が写真より約 20 px 高い（山頂の左 100〜150 px）。撮影位置か向き 0.5° を
   bake/fujidem.mjs の O と turn で見直す。山頂の高さと右側の一致は崩さないこと。
4. 電柱の機器（変圧器、碍子、太いケーブルの束、各戸への引込線、電柱の看板）を写真並みに。
5. 通り側の細部: 小さな看板、シャッター・巻き上げ戸の比率、正面の室外機と配管をもう少し。
   店先のテクスチャは昼に少し派手（棚の商品の色が鮮やか）なので、落ち着かせてもよい。
6. モアレ: ミップは長い方の軸で選ぶので、斜めから見た窓の模様のエイリアスはほぼ出ない。ミップの境目の段差対策として
   「狭い三線形」（render.cpp の sampleTex で、段の中央 60 % だけ 2 レベルを混ぜる）を試したが、
   検証の前に打ち切って戻した。やるなら速度とちらつき（FRAMES/SWAY）を測ってから。
7. 白い提灯: まだ多いと言われたら、さらに減らす。

## 注意

- 人は出さない。実在のロゴ・店名は使わない。
- クレジット（国土地理院、Poly Haven、Sketchfab の車 CC BY 4.0）は README とページに残す。
- コミットメッセージは日本語、末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`。force push しない。
