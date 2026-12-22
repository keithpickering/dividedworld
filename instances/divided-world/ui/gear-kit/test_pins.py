"""The pin family's test: `python -I test_pins.py`, with the venv's python that has bpy. Prints PASS or FAIL for each
case and exits 1 on a failure. It builds pins in memory and writes nothing.

A slogan is meant to be a new spec.json and no new code, so what a spec can get wrong must stop the build and say so:
a misspelled shape or layer would else come out as some other pin, and lettering too big for its face would run under
the rim.
"""
import copy
import json
import os
import sys
from types import SimpleNamespace

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
GEAR = os.path.join(os.path.dirname(HERE), 'gear')
sys.path[:0] = [HERE, os.path.join(HERE, 'families'), GEAR]

import bpy  # noqa: E402

import mannequin  # noqa: E402
import materials  # noqa: E402
import pins  # noqa: E402
import place  # noqa: E402

KIT = SimpleNamespace(materials=materials, mannequin=mannequin, place=place)
WORD = {'name': 'word', 'type': 'text', 'text': 'BAN ME', 'font': 'Anton-Regular', 'box': [0, 0, 1.2, 0.5], 'color': '#ffffff'}
PIN = {'shape': 'round', 'size': [1, 1], 'color': '#cc0000', 'layers': [WORD]}
failed = 0


def case(name, ok, detail=''):
    global failed
    failed += not ok
    print(f'{"PASS" if ok else "FAIL"}  {name}{"" if ok else f"  [{detail}]"}')


def built(params):
    """(objects by name, None), or (None, what stopped the build)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        return {o.name: o for o in pins.build(copy.deepcopy(params), KIT)}, None
    except ValueError as e:
        return None, str(e)
    except Exception as e:              # not a plain message: a case that wants one fails
        return {}, f'{type(e).__name__}: {e}'


def refused(name, params, *words):
    made, why = built(params)
    case(f'{name} stops the build, naming it', made is None and all(w in why for w in words), why or 'it was built')


def word(**changes):
    return {**PIN, 'layers': [{**WORD, **changes}]}


def main():
    made, why = built(PIN)
    case('a new slogan needs only its params', {'face', 'rim', 'word', 'pivot'} <= set(made or {}), why)

    refused('a shape the family lacks', {**PIN, 'shape': 'star'}, 'star')
    refused('a layer type it lacks', word(type='txt'), 'word', 'txt')
    refused('a font it lacks', word(font='Comic-Sans'), 'word', 'Comic-Sans')
    refused('a misspelled param', {**PIN, 'colour': '#000000'}, 'colour')
    refused('a misspelled option of a layer', word(boxx=[0, 0, 1, 1]), 'word', 'boxx')
    refused('two layers of one name', {**PIN, 'layers': [WORD, WORD]}, 'word')
    refused('lettering wider than the face', word(box=[0, 0, 2.4, 0.9], stretch=2), 'word', 'rim')
    refused('lettering set too near one edge', word(box=[0.5, 0, 1.2, 0.5]), 'word', 'rim')

    refused('lettering inside the face but under the rim', word(box=[0.41, 0, 1.1, 0.2], stretch=20), 'word', 'rim')
    refused('a wire that reaches the rim', word(wire=0.4), 'word', 'rim')
    refused('a layer named for the pin itself', word(name='rim'), 'rim')
    refused('a layer named as another\'s wire', {**PIN, 'layers': [{**WORD, 'wire': 0.02}, {**WORD, 'name': 'word-wire'}]}, 'word-wire')

    for key in ('size', 'color'):
        refused(f'a pin with no {key}', {k: v for k, v in PIN.items() if k != key}, key)
    refused('a size that is not two numbers', {**PIN, 'size': 1}, 'size')
    refused('layers that are not a list', {**PIN, 'layers': None}, 'layers')
    for key in ('name', 'type', 'color', 'text', 'font', 'box'):
        refused(f'lettering with no {key}', {**PIN, 'layers': [{k: v for k, v in WORD.items() if k != key}]}, key)
    refused('lettering that is blank', word(text=' '), 'word', 'text')
    refused('a color that is none', word(color='white'), 'word', 'white')
    refused('an ink the library lacks', word(ink='chrome'), 'word', 'chrome')
    line = {'name': 'line', 'type': 'stroke', 'color': '#000000', 'points': [[-0.4, 0], [0, 0.1], [0.4, 0]], 'width': 0.1}
    refused('a stroke of one point', {**PIN, 'layers': [{**line, 'points': [[0, 0]]}]}, 'line', 'points')
    refused('a stroke with fewer widths than points', {**PIN, 'layers': [{**line, 'width': [0.05, 0.1]}]}, 'line', 'width')
    refused('a shape of two points', {**PIN, 'layers': [{'name': 'patch', 'type': 'shape', 'color': '#000000', 'points': [[0, 0], [1, 1]]}]}, 'patch', 'points')
    refused('a scribble of no passes', {**PIN, 'layers': [{'name': 'mark', 'type': 'scribble', 'color': '#000000', 'box': [0, 0, 1, 0.3], 'passes': 0}]}, 'mark', 'passes')

    refused('a layer that is not an object', {**PIN, 'layers': ['word']}, 'word')
    for key in ('level', 'wire', 'glow', 'stretch', 'tilt'):
        refused(f'a {key} that is no number', word(**{key: 'a'}), 'word', key)
    refused('a dome that is no number', {**PIN, 'dome': 'a'}, 'dome')
    mark = {'name': 'mark', 'type': 'scribble', 'color': '#000000', 'box': [0, 0, 1, 0.3]}
    refused('a scribble whose width is no number', {**PIN, 'layers': [{**mark, 'width': 'a'}]}, 'mark', 'width')
    refused('a wire round a scribble', {**PIN, 'layers': [{**mark, 'wire': 0.02}]}, 'mark', 'wire')

    # The pins that ship: a color variant turns the face and nothing printed on it.
    for key in sorted(os.listdir(GEAR)):
        path = os.path.join(GEAR, key, 'spec.json')
        if not os.path.isfile(path):
            continue
        with open(path) as f:
            spec = json.load(f)
        if spec.get('family') != 'pins':
            continue
        made, why = built(spec['params'])
        case(f'{key} builds', bool(made), why)
        if made:
            skin = made['face'].data.materials[0]
            shared = [n for n, o in made.items() if n != 'face' and o.type == 'MESH' and skin in o.data.materials[:]]
            case(f'{key}: nothing shares the face\'s material', not shared, shared)
    print(f'{failed} failed' if failed else 'all passed')
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
