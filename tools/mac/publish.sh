#!/usr/bin/env bash
# 只允许从本仓库、相同工作流、相同提交且测试通过的运行中提取成品。
set -euo pipefail
[[ "$VERIFIED_RUN" =~ ^[1-9][0-9]+$ && "$GITHUB_REF" == refs/heads/main ]]
gh api "repos/$GH_REPO/actions/runs/$VERIFIED_RUN" |
  jq -e --arg sha "$GITHUB_SHA" --arg repo "$GH_REPO" '
    .head_sha == $sha and .head_repository.full_name == $repo and
    .path == ".github/workflows/macos.yml" and .conclusion == "success" and
    (.event == "push" or .event == "workflow_dispatch")' >/dev/null

work=$(mktemp -d "$RUNNER_TEMP/mac-publish.XXXXXX")
cd "$work"
gh run download "$VERIFIED_RUN" -n ink-macos-arm64
prefix=Ink-Blog-v1.0.0-macOS-arm64-Bundled
files=("$prefix-Lite.zip" "$prefix-Full.zip" "$prefix-SHA256SUMS.txt")
# macOS 通配符按文件名排列，上传列表先列轻量版。逐行比对完整的摘要和文件名。
export LC_ALL=C
sha256sum "${files[0]}" "${files[1]}" | sort > computed.txt
sort "${files[2]}" | cmp - computed.txt
release="repos/$GH_REPO/releases/tags/v1.0.0"
gh api "$release" > before.json
jq -e '.draft == false and (.body | contains("## 下载与使用"))' before.json >/dev/null

# 重试时跳过已上传且摘要一致的文件，绝不覆盖原附件。
for file in "${files[@]}"; do
  if ! jq -e --arg name "$file" '.assets | any(.name == $name)' before.json >/dev/null; then
    gh release upload v1.0.0 "$file"
  fi
done
gh api "$release" > after.json
for file in "${files[@]}"; do
  digest=$(sha256sum "$file" | cut -d ' ' -f1)
  jq -e --arg name "$file" --arg sha "sha256:$digest" \
    '.assets | any(.name == $name and .digest == $sha)' after.json >/dev/null
done

export prefix
python3 - <<'PY'
from pathlib import Path
import json, os
before = json.loads(Path('before.json').read_text())
after = json.loads(Path('after.json').read_text())
assert before['body'] == after['body']
assert {a['id'] for a in before['assets']} <= {a['id'] for a in after['assets']}
base = 'https://github.com/' + os.environ['GH_REPO']
download = base + '/releases/download/v1.0.0/' + os.environ['prefix']
sha, run = os.environ['GITHUB_SHA'], os.environ['VERIFIED_RUN']
section = f"""## Mac 独立版（Apple 芯片，macOS 13.5 及以上）

[下载轻量版]({download}-Lite.zip) · [下载完整版]({download}-Full.zip) · [SHA-256 校验值]({download}-SHA256SUMS.txt)

选择文件名带 **Bundled** 的 ZIP，解压后双击 **博客创作台.app**。已内置 Node.js 24.24.0 和运行依赖，首次启动会自动解包，可离线写作。完整版另含 Linux AMD64、ARM64 部署镜像。应用采用临时签名，未经 Apple 公证。

两版共用 `~/Library/Application Support/InkBlog/Project-1.0.0`，可在「文章 → 在访达中显示项目」找到原稿。旧项目需要先备份再迁移。[迁移说明]({base}/blob/{sha}/docs/mac.md) · [构建源码]({base}/tree/{sha}) · [成品测试]({base}/actions/runs/{run})

## 早期 Mac 项目包（文件名不含 Bundled）"""
body = after['body'].replace('## 下载与使用', section, 1)
body = body.replace('上面的安装步骤和 SHA256SUMS.txt 适用于 macOS。', '')
Path('notes.md').write_text(body)
PY
gh release edit v1.0.0 --notes-file notes.md
