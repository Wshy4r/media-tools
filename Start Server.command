#!/bin/zsh

cd -- "${0:A:h}" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! command -v python3 >/dev/null 2>&1; then
    echo "Python 3 is required to start Media Tools."
    read "?Press Return to close."
    exit 1
fi

echo "Starting Media Tools. Once the server is running, open:"
echo "http://localhost:8001/index.html"
echo "Keep this window open. Press Control-C to stop the server."
echo
python3 -u server.py 8001
server_status=$?
if (( server_status != 0 && server_status != 130 )); then
    echo
    echo "The server stopped with an error (see above)."
    read "?Press Return to close."
fi
exit "$server_status"
