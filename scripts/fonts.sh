#!/bin/sh
# 重新生成 src/ui/fonts/。界面文案里出现新的汉字后运行一次；需要 npm、python3 和 pip install fonttools brotli。
set -e
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(cd "$tmp" && npm pack --silent @fontsource/noto-serif-sc@5.3.2 @fontsource/ma-shan-zheng@5.3.2 >/dev/null && for f in *.tgz; do mkdir "${f%.tgz}" && tar xzf "$f" -C "${f%.tgz}"; done)
# 牌面只用到这些字；毛笔字体收进界面源码里出现过的全部字
pyftsubset "$tmp"/*noto-serif-sc*/package/files/noto-serif-sc-chinese-simplified-900-normal.woff2 --text='一二三四五六七八九萬東南西北中發春夏秋冬梅蘭竹菊东' --flavor=woff2 --output-file=src/ui/fonts/tiles.woff2
cat index.html docs/*.md src/ui/*.js src/engine/*.js src/ai/styles.js src/solo/*.js > "$tmp/text.txt"
pyftsubset "$tmp"/*ma-shan-zheng*/package/files/ma-shan-zheng-chinese-simplified-400-normal.woff2 --text-file="$tmp/text.txt" --flavor=woff2 --output-file=src/ui/fonts/brush.woff2
cat "$tmp"/*noto-serif-sc*/package/LICENSE > src/ui/fonts/LICENSE-NotoSerifSC.txt
cat "$tmp"/*ma-shan-zheng*/package/LICENSE > src/ui/fonts/LICENSE-MaShanZheng.txt
ls -l src/ui/fonts
