"""run from the pi folder:  python3 -m pytest tests   (no robot needed: these use the mock parts)"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
