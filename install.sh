#!/bin/sh
# Installs the Mailora command line in your own folder, without administrator rights.
#
#   curl -fsSL https://raw.githubusercontent.com/Arquitechfr/mailora-public/main/install.sh | sh
#
# It reads the latest version and its signature from Mailora, downloads the
# archive from GitHub, checks both with the keys below, and writes:
#   ~/.local/share/mailora/cli   the program
#   ~/.local/bin/mailora         the command
# To remove it: delete both, and run "mailora logout" first to forget the key.
set -eu

MANIFEST="${MAILORA_UPDATE_URL:-https://api.mailora.me/api/desktop/public-repo}"
DATA="${MAILORA_DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/mailora}"
BIN="${MAILORA_BIN_DIR:-$HOME/.local/bin}"
# Keys that may sign a version. Their private halves are not on the servers of Mailora.
KEYS="MCowBQYDK2VwAyEAcIGseA3Dt9D+bhkA8f2YitLpwtXGb8YtACgaT0cT+PA= MCowBQYDK2VwAyEAgH5WcJhETJQICQZwEZ9rtU+Lr9C/Q0/0asu+Q9xBFik="

fail() {
  echo "Mailora: $1" >&2
  exit 1
}

main() {
  command -v node >/dev/null 2>&1 || fail "Node.js 20.12 or later is needed: https://nodejs.org"
  node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 20 || (a === 20 && b >= 12) ? 0 : 1)' ||
    fail "Node.js $(node -p process.versions.node) is too old, 20.12 or later is needed: https://nodejs.org"
  command -v curl >/dev/null 2>&1 || fail "curl is needed."
  command -v tar >/dev/null 2>&1 || fail "tar is needed."

  mkdir -p "$DATA" "$BIN"
  work=$(mktemp -d "$DATA/install.XXXXXX")
  trap 'rm -rf "$work"' EXIT INT TERM

  curl -fsSL "$MANIFEST" -o "$work/manifest.json" || fail "cannot reach Mailora. Check your connection."
  # Prints "version url sha256 signature" once each of them has the expected shape.
  release=$(node -e '
    const { cli } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    if (!cli || !/^\d+\.\d+\.\d+$/.test(cli.version) || !/^https?:\/\/[^\s"]+$/.test(cli.url) || !/^[0-9a-f]{64}$/i.test(cli.sha256)) process.exit(1);
    console.log(cli.version, cli.url, cli.sha256.toLowerCase(), /^[A-Za-z0-9+\/]{86}==$/.test(cli.signature) ? cli.signature : "none");
  ' "$work/manifest.json") || fail "no version is available for now. Try again later."
  # shellcheck disable=SC2086 # four words, checked above
  set -- $release
  # The version and the fingerprint must be signed: a stolen server alone cannot change what you install.
  node -e '
    const { createPublicKey, verify } = require("crypto");
    const [version, sha256, signature, ...keys] = process.argv.slice(1);
    const signed = (key) => verify(null, Buffer.from(`mailora-cli ${version} ${sha256}`), createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" }), Buffer.from(signature, "base64"));
    process.exit(keys.some(signed) ? 0 : 1);
  ' "$1" "$3" "$4" $KEYS || fail "version $1 is not signed by Mailora. Nothing was installed."

  echo "Downloading Mailora $1…"
  curl -fsSL "$2" -o "$work/mailora.tgz" || fail "the download failed. Try again."
  found=$(node -e 'console.log(require("crypto").createHash("sha256").update(require("fs").readFileSync(process.argv[1])).digest("hex"))' "$work/mailora.tgz")
  [ "$found" = "$3" ] || fail "the file received is not the one Mailora published. Nothing was installed."

  tar -xzf "$work/mailora.tgz" -C "$work"
  MAILORA_NO_UPDATE=1 node "$work/package/dist/mailora.mjs" --version >/dev/null || fail "version $1 does not start on this computer. Nothing was changed."
  rm -rf "$DATA/cli"
  mv "$work/package" "$DATA/cli"
  printf '#!/bin/sh\nexec node "%s/cli/dist/mailora.mjs" "$@"\n' "$DATA" >"$work/mailora"
  chmod 755 "$work/mailora"
  mv "$work/mailora" "$BIN/mailora"

  echo "Mailora $1 is installed in $BIN/mailora."
  case ":$PATH:" in
    *":$BIN:"*) echo 'Type "mailora" to open it.' ;;
    *)
      echo "Add this line to your shell profile, then open a new terminal and type \"mailora\":"
      echo "  export PATH=\"$BIN:\$PATH\""
      ;;
  esac
}

# Called last: a download cut in the middle runs nothing.
main
