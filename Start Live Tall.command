#!/bin/bash
# Double-click on a Mac for a stream in phone shape. The same as Start Live, with the tall page.
cd "$(dirname "$0")" || exit 1
exec /bin/bash "./Start Live.command" tall
