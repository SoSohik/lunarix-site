"""Compatibility entrypoint for current cosmetics browser regression.
Mock head on4173, merged-main base on4174. Playwright and Pillow required.
"""
from pathlib import Path
import runpy
runpy.run_path(str(Path(__file__).with_name('browser_client_cosmetics.py')),run_name='__main__')
