"""Buduje pliki .icuewidget (plaski ZIP zawartosci folderu widgetu) do katalogu dist/.

Uzycie:  python build.py
Sprawdza tez podstawowe zasady iCUE: poprawny manifest.json, naglowek <head>
w scislym XML i tylko ASCII, brak inline <style>/<script> w <head>, brak 'use strict'.
Oficjalny walidator: npm install -g icuewidget-cli && icuewidget validate <folder>
"""
import json
import os
import re
import sys
import zipfile
import xml.etree.ElementTree as ET

HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, "dist")
REQUIRED = ["author", "id", "name", "description", "version", "min_framework_version",
            "min_app_version", "os", "supported_devices"]


def check(folder):
    errs = []
    man = json.load(open(os.path.join(folder, "manifest.json"), encoding="utf-8"))
    errs += [f"manifest: brak pola '{k}'" for k in REQUIRED if k not in man]
    html = open(os.path.join(folder, "index.html"), encoding="utf-8").read()
    head = re.search(r"<head>.*?</head>", html, re.S)
    if not head:
        return man, errs + ["index.html: brak <head>"]
    head = head.group(0)
    if any(ord(c) > 127 for c in head):
        errs.append("<head> zawiera znaki spoza ASCII")
    try:
        ET.fromstring(head)
    except ET.ParseError as e:
        errs.append(f"<head> nie jest poprawnym XML: {e}")
    if "<style" in head:
        errs.append("<head> zawiera <style>")
    for m in re.finditer(r"<script([^>]*)>", head):
        if 'id="x-icue-groups"' not in m.group(1):
            errs.append("<head> zawiera <script> inny niz x-icue-groups")
    groups = re.search(r'<script type="application/json" id="x-icue-groups">(.*?)</script>', head, re.S)
    props = set(re.findall(r'name="x-icue-property" content="([A-Za-z0-9]+)"', head))
    if groups:
        for g in json.loads(groups.group(1)):
            if not g.get("properties"):
                errs.append(f"grupa '{g.get('title')}' bez wlasciwosci")
            errs += [f"grupa odwoluje sie do nieistniejacej wlasciwosci '{p}'" for p in g["properties"] if p not in props]
    for f in os.listdir(folder):
        if f.endswith(".js") and "use strict" in open(os.path.join(folder, f), encoding="utf-8").read():
            errs.append(f"{f}: 'use strict' psuje wstrzykiwanie ustawien iCUE")
    if not os.path.exists(os.path.join(folder, man.get("preview_icon", "resources/icon.svg"))):
        errs.append("brak ikony preview_icon")
    return man, errs


def package(folder, name):
    os.makedirs(DIST, exist_ok=True)
    out = os.path.join(DIST, name + ".icuewidget")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for root, _, files in os.walk(folder):
            for f in sorted(files):
                if f.startswith(".") or f.endswith((".tmp", ".pyc")):
                    continue
                full = os.path.join(root, f)
                z.write(full, os.path.relpath(full, folder).replace(os.sep, "/"))
    return out


if __name__ == "__main__":
    ok = True
    for d in sorted(os.listdir(HERE)):
        folder = os.path.join(HERE, d)
        if not os.path.isfile(os.path.join(folder, "manifest.json")):
            continue
        man, errs = check(folder)
        if errs:
            ok = False
            print(f"[BLAD] {d}:\n  - " + "\n  - ".join(errs))
            continue
        out = package(folder, d)
        print(f"[OK] {d} v{man['version']} -> {os.path.relpath(out, HERE)}")
    sys.exit(0 if ok else 1)
