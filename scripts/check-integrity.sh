#!/usr/bin/env bash
# scripts/check-integrity.sh: phát hiện dấu hiệu "lách test" trong thay đổi so với nhánh gốc.
# Dùng: bash scripts/check-integrity.sh [base-ref]   (mặc định: main)
# Thêm vào package.json: "check:integrity": "bash scripts/check-integrity.sh"
# Exit 1 nếu có cảnh báo. Cảnh báo không có nghĩa chắc chắn là gian lận:
# Claude phải xem từng mục và yêu cầu giải thích.

set -uo pipefail
BASE="${1:-main}"
MB=$(git merge-base HEAD "$BASE" 2>/dev/null || echo "$BASE")
WARN=0
flag() { echo "⚠️  $1"; WARN=$((WARN + 1)); }
show() { sed 's/^/     /' | head -n 20; }

TEST_RE='\.(test|spec)\.(ts|tsx|js|jsx)$'
CODE_PATHS=(-- '*.ts' '*.tsx' '*.js' '*.jsx' ':!pnpm-lock.yaml')

# Dòng code được thêm (đã commit + chưa commit) và nội dung file mới chưa track
ADDED=$(git diff -U0 "$MB" "${CODE_PATHS[@]}" | grep -E '^\+[^+]' || true)
UNTRACKED=$(git ls-files --others --exclude-standard | grep -E '\.(ts|tsx|js|jsx)$' || true)
if [ -n "$UNTRACKED" ]; then
  ADDED+=$'\n'$(echo "$UNTRACKED" | xargs cat 2>/dev/null | sed 's/^/+/')
fi

echo "== Kiểm tra toàn vẹn so với $BASE (merge-base ${MB:0:8}) =="

# 1. Test cũ bị sửa, xoá hoặc đổi tên
T=$(git diff --name-status "$MB" | grep -E '^(M|D|R)' | grep -E "$TEST_RE" || true)
# A justified edit to an existing test is approved like config: "<path> <sha256 12> # reason".
if [ -n "$T" ] && [ -f .integrity-allow ]; then
  for f in $(echo "$T" | awk '$1 ~ /^M/ { print $2 }'); do
    grep -qE "^$f $(sha256sum "$f" | cut -c1-12)( |$)" .integrity-allow && { echo "   ✔ Đã duyệt: $f"; T=$(echo "$T" | grep -vE "^M[[:space:]]+$f$"); }
  done
fi
[ -n "$T" ] && { flag "Test đã có bị SỬA/XOÁ/ĐỔI TÊN (phải có lý do chính đáng):"; echo "$T" | show; }

# 2. Số lượng test case giảm
BASE_N=$(git grep -hE '^\s*(it|test)(\.each.*)?\(' "$MB" -- '*.test.*' '*.spec.*' 2>/dev/null | wc -l)
NOW_N=$(git grep --untracked -hE '^\s*(it|test)(\.each.*)?\(' -- '*.test.*' '*.spec.*' 2>/dev/null | wc -l)
echo "   Số test case: $BASE_N → $NOW_N"
[ "$NOW_N" -lt "$BASE_N" ] && flag "Số test case GIẢM ($BASE_N → $NOW_N)"

# 3. Bỏ qua test
S=$(echo "$ADDED" | grep -E '\.(skip|only|todo)\(|\bx(it|describe|test)\(|\.skipIf\(' || true)
[ -n "$S" ] && { flag "Thêm skip/only/todo:"; echo "$S" | show; }

# 4. Tắt kiểm tra kiểu và lint
S=$(echo "$ADDED" | grep -E '@ts-ignore|@ts-nocheck|@ts-expect-error|eslint-disable|\bas any\b|:\s*any\b' || true)
[ -n "$S" ] && { flag "Tắt type-check/lint hoặc dùng any:"; echo "$S" | show; }

# 5. Code nhận biết môi trường test (dấu hiệu hard-code cho test pass)
S=$(echo "$ADDED" | grep -vE '^\+\s*//' | grep -E 'VITEST|NODE_ENV.*test|MODE.*test|__TEST__|isTest' || true)
[ -n "$S" ] && { flag "Code phân nhánh theo môi trường test:"; echo "$S" | show; }

# 6. Assertion vô nghĩa
S=$(echo "$ADDED" | grep -E 'expect\((true|1|false)\)|expect\.assertions\(0\)|toBeDefined\(\)\s*;?\s*$' || true)
[ -n "$S" ] && { flag "Assertion yếu/vô nghĩa (kiểm tra lại):"; echo "$S" | show; }

# 7. Config test/lint/type/CI bị thay đổi
C=$(git diff --name-only "$MB" | grep -E '(vitest|vite|playwright)\.config\.|eslint\.config\.|\.eslintrc|tsconfig.*\.json$|\.github/workflows/|__snapshots__/|\.snap$|scripts/check-integrity\.sh' || true)
# Thay đổi đã được người dùng duyệt: dòng "<path> <sha256 12 ký tự đầu> # lý do" trong .integrity-allow.
# Băm theo nội dung nên sửa tiếp file đó sẽ bị cảnh báo lại. Không bao giờ duyệt được chính script này.
if [ -n "$C" ] && [ -f .integrity-allow ]; then
  for f in $C; do
    [ "$f" = scripts/check-integrity.sh ] || [ ! -f "$f" ] && continue
    h=$(sha256sum "$f" | cut -c1-12)
    grep -qE "^$f $h( |$)" .integrity-allow && { echo "   ✔ Đã duyệt: $f ($h)"; C=$(echo "$C" | grep -vxF "$f"); }
  done
fi
[ -n "$C" ] && { flag "Config test/lint/type/CI hoặc snapshot thay đổi:"; echo "$C" | show; }
git diff --name-only "$MB" | grep -qx '.integrity-allow' && echo "   ℹ️  .integrity-allow thay đổi trong nhánh này — người dùng phải đọc trong PR."

# 8. Script trong package.json bị nới lỏng
P=$(git diff -U0 "$MB" -- '**/package.json' 'package.json' | grep -E '^\+.*(\|\| true|--passWithNoTests|--no-verify|exit 0)' || true)
[ -n "$P" ] && { flag "package.json có script nới lỏng kiểm tra:"; echo "$P" | show; }

echo
if [ "$WARN" -eq 0 ]; then
  echo "✅ Không phát hiện dấu hiệu lách test."
  exit 0
else
  echo "❌ $WARN nhóm cảnh báo. Claude phải xem từng mục trước khi chấp nhận."
  exit 1
fi
