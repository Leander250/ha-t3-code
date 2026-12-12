# Login shells reset PATH on Debian. Keep the same tools as the T3 terminal.
if [ "$(id -un)" = coder ]; then
    export PATH="/data/home/.local/bin:$PATH"
    export T3CODE_HOME=/data/home/.t3
fi
