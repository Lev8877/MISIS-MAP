import argparse
from pathlib import Path
import sys

import uvicorn


parser = argparse.ArgumentParser()
parser.add_argument("--port", type=int, default=8020)
args = parser.parse_args()
sys.path.insert(0, str(Path(__file__).parent / "backend"))
uvicorn.run("main:app", host="127.0.0.1", port=args.port)
