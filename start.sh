#!/bin/sh
cd "$(dirname "$0")" && python3 serve.py "${1:-8000}"
